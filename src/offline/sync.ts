import { TABLES, type Table, type Row, type Entry, allEntries, acceptRemote, change, same, markSynced } from './store';
import {supabase,source,apiKey} from '../lib/supabaseClient';
import {account,dataKey} from '../auth/vault';
import {E2EE_SYNC} from '../crypto/e2eeConfig';
import {encryptDocument,decryptDocument,isEncryptedDocument} from '../crypto/docCrypto';
export {source};
const missingKey='A chave de criptografia da conta não está aberta neste aparelho. Entre novamente com internet para sincronizar. Os dados locais estão preservados.';
// Linhas recebidas da nuvem ainda em texto claro (formato anterior à E2EE): devem ser regravadas cifradas.
const legacyRows=new WeakSet<Row>();
export const isLegacyRow=(row:Row)=>legacyRows.has(row);
// O payload é cifrado aqui e decifrado no mapeamento do resultado, para que same/acceptRemote/conflitos
// continuem operando com dados em claro. month_key e updated_at ficam fora do envelope (filtros do servidor).
async function sealPayload(owner:string,table:Table,monthKey:unknown,body:unknown){
 if(!E2EE_SYNC)return body;
 const key=dataKey();if(!key)throw Error(missingKey);
 if(typeof monthKey!=='string'||!monthKey)throw Error('Registro sem mês; sincronização interrompida.');
 return encryptDocument(key,owner,table,monthKey,body);
}
async function openPayload(owner:string,table:Table,r:{payload:unknown;month_key:string;updated_at:string}):Promise<Row>{
 if(!isEncryptedDocument(r.payload)){
  if(typeof r.payload!=='object'||r.payload===null||Array.isArray(r.payload))throw Error('Registro da nuvem em formato inválido. Sincronização interrompida; nada foi sobrescrito.');
  const row={...(r.payload as Row),month_key:r.month_key,updated_at:r.updated_at};legacyRows.add(row);return row;
 }
 const key=dataKey();if(!key)throw Error(missingKey);
 const value=await decryptDocument(key,owner,table,r.month_key,r.payload);
 if(typeof value!=='object'||value===null||Array.isArray(value))throw Error('Registro cifrado da nuvem com conteúdo inválido. Sincronização interrompida; nada foi sobrescrito.');
 return {...(value as Row),month_key:r.month_key,updated_at:r.updated_at};
}
export async function request(table:Table,query:string,method='GET',body?:unknown):Promise<Row[]>{
 const {data:{session}}=await supabase.auth.getSession();
 const owner=account().user_id;
 if(!session||session.user.id!==owner)throw Error('Entre novamente com internet para sincronizar. Os dados locais estão preservados.');
 const params=new URLSearchParams(query);params.set('user_id','eq.'+owner);params.set('kind','eq.'+table);
 if(method==='GET'){params.set('limit','500');params.set('order','month_key.asc');}
 const monthKey=body?(body as Row).month_key??params.get('month_key')?.slice(3):undefined;
 const record=body?{user_id:owner,kind:table,month_key:monthKey,payload:await sealPayload(owner,table,monthKey,body),updated_at:(body as Row).updated_at}:undefined;
 const result:Row[]=[];let offset=0;
 do {
 if(method==='GET')params.set('offset',String(offset));
 const response=await fetch(`${source}/rest/v1/valorum_documents?${params}`,{method,headers:{apikey:apiKey,Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json',Prefer:'return=representation'},...(record?{body:JSON.stringify(record)}:{}),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error(`Sincronização recusada (${response.status}). Dados locais preservados.`);
 const rows=await response.json();
 for(const r of rows as {payload:unknown;month_key:string;updated_at:string}[])result.push(await openPayload(owner,table,r));
 if(method!=='GET'||rows.length<500)break;offset+=500;
 }while(true);
 return result;
}
export async function syncOne(sent: Entry) {
  const query=`month_key=eq.${encodeURIComponent(sent.row.month_key)}`;
  const rows=await request(sent.table,query+'&select=*');
  if(rows.length>1) throw new Error('Mais de um registro para o mesmo mês. Sincronização interrompida.');
  const remote=rows[0]??null;
  if(same(sent.table,sent.row,remote)) { if(remote) await markSynced(sent,remote); return; }
  if(!same(sent.table,sent.base,remote) || (!!sent.base!==!!remote)) {
    await change(sent.key,current=>current?{...current,conflict:remote}:undefined);return;
  }
  // Update only the edited payload, preserving id, year and server metadata.
  const body: Record<string,unknown>={...sent.row,updated_at:new Date().toISOString()};
  if(sent.table==='months'||sent.table==='biz_months') body.data=sent.row.data??{};
  else if(sent.table==='biz_kpis') body.kpis=sent.row.kpis??{};
  else for(const field of ['paid_self_first','lived_three_steps_below','reinvested_dividends']) body[field]=!!sent.row[field];
  let saved: Row[];
  if(remote){
    if(!remote.updated_at) throw new Error('Registro sem versão de atualização; sincronização bloqueada para evitar sobrescrita.');
    saved=await request(sent.table,query+`&updated_at=eq.${encodeURIComponent(remote.updated_at)}&select=*`,'PATCH',body);
    if(saved.length!==1) {const latest=await request(sent.table,query+'&select=*');await change(sent.key,current=>current?{...current,conflict:latest[0]??null}:undefined);return;}
  } else {
    Object.assign(body,{month_key:sent.row.month_key});
    if(sent.table==='months'||sent.table==='biz_months') Object.assign(body,{label:sent.row.label??sent.row.month_key,year:sent.row.year??new Date().getFullYear(),...(sent.table==='months'?{active:!!sent.row.active}:{})});
    saved=await request(sent.table,'select=*','POST',body);
    if(saved.length!==1) throw new Error('Gravação não confirmada pelo servidor.');
  }
  await markSynced(sent,saved[0]);
}
// Migração: regrava cifrado um registro legado, com a mesma guarda de updated_at do PATCH normal.
// Se outro aparelho mudou o registro nesse meio-tempo, nada é gravado e a próxima sincronização tenta de novo.
export async function reencryptLegacy(table:Table,row:Row){
  if(!E2EE_SYNC||!row.updated_at) return false;
  const query=`month_key=eq.${encodeURIComponent(row.month_key)}&updated_at=eq.${encodeURIComponent(row.updated_at)}&select=*`;
  const saved=await request(table,query,'PATCH',{...row,updated_at:new Date().toISOString()});
  if(saved.length!==1) return false;
  await acceptRemote(table,saved[0]);
  return true;
}
let running: Promise<void> | null=null;
export function synchronize(): Promise<void> {
  if(running) return running;
  const run=async()=>{
    for(const entry of await allEntries()) if(entry.dirty && entry.conflict===undefined) await syncOne(entry);
    for(const table of TABLES){
      const rows=await request(table,'select=*');
      for(const row of rows) await acceptRemote(table,row);
      for(const row of rows) if(isLegacyRow(row)) await reencryptLegacy(table,row);
      // Missing cloud records remain local, with an explicit conflict instead of disappearing.
      for(const local of await allEntries()) if(local.table===table && local.base && !rows.some(r=>r.month_key===local.row.month_key))
        await change(local.key,current=>current?{...current,dirty:true,conflict:null}:undefined);
    }
  };
  const task=(async()=>{if(!navigator.locks)throw new Error('Este navegador não suporta sincronização segura. Use Chrome ou Edge atualizado.');await navigator.locks.request('valorum-sync-'+account().user_id,run);})();
  running=task.finally(()=>{running=null;});
  return running;
}
