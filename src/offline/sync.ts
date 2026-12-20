import { TABLES, type Table, type Row, type Entry, allEntries, acceptRemote, change, same, markSynced, entryKey, acceptCloudVersion } from './store';
import {supabase,source,apiKey} from '../lib/supabaseClient';
import {account,dataKey,legacyAllowed,setLegacyAllowed,e2eeLocal,updateE2eeLocal,type E2eeLocal} from '../auth/vault';
import {E2EE_SYNC} from '../crypto/e2eeConfig';
import {encryptDocument,decryptDocument,isEncryptedDocument} from '../crypto/docCrypto';
import {keyMatchesCheck,openMigrationState,sealMigrationState} from '../crypto/keyring';
import {readKeyring,type AuthUser} from '../auth/keyringFlow';
export {source};
const missingKey='A chave de criptografia da conta não está aberta neste aparelho. Entre novamente com internet para sincronizar. Os dados locais estão preservados.';
// Linhas recebidas da nuvem ainda em texto claro (formato anterior à E2EE): devem ser regravadas cifradas.
const legacyRows=new WeakSet<Row>();
export const isLegacyRow=(row:Row)=>legacyRows.has(row);
const isObject=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
// Conteúdo cifrado de cada documento: {rev,row}. `rev` é uma revisão crescente por tipo/mês, dentro do
// envelope (o servidor não a altera); serve para recusar versões antigas devolvidas pelo servidor (M1).
type Sealed={rev:number;row:Row};
async function sealPayload(owner:string,table:Table,monthKey:unknown,body:unknown,local:E2eeLocal){
 if(!E2EE_SYNC)return body;
 const key=dataKey();if(!key)throw Error(missingKey);
 if(typeof monthKey!=='string'||!monthKey)throw Error('Registro sem mês; sincronização interrompida.');
 const rev=(local.seen?.[entryKey(table,monthKey)]??0)+1;
 return encryptDocument(key,owner,table,monthKey,{rev,row:body as Row} satisfies Sealed);
}
// C1: texto claro só é aceito na janela de migração: estado da conta (cifrado com a DEK) aberto E marca
// local de migração concluída ausente E o mês nunca visto cifrado neste aparelho. Fora disso, erro
// explícito antes de qualquer gravação local ou remota.
// `acceptOlder` (só para acceptCloudMonth): aceita UMA revisão menor, exatamente a mostrada na tela, de um
// único mês. Essa revisão não entra em `seenNow`; quem chamou grava a revisão vista junto com a troca local.
type AcceptOlder={where:string;rev:number};
async function openPayload(owner:string,table:Table,r:{payload:unknown;month_key:string;updated_at:string},local:E2eeLocal,seenNow:Map<string,number>,acceptOlder?:AcceptOlder):Promise<Row>{
 const where=entryKey(table,r.month_key);
 if(!isEncryptedDocument(r.payload)){
  if(!isObject(r.payload))throw Error('Registro da nuvem em formato inválido. Sincronização interrompida; nada foi sobrescrito.');
  if(E2EE_SYNC){
   if(!legacyAllowed()||local.migrationDone)throw Error(`Registro em texto claro recebido da nuvem fora da janela de migração (${where}). Ele foi recusado: sincronização interrompida, nada foi gravado neste aparelho nem na nuvem.`);
   if(local.seen?.[where]!==undefined||seenNow.has(where))throw Error(`Registro em texto claro recebido da nuvem para um mês que este aparelho já conhecia cifrado (${where}). Ele foi recusado: sincronização interrompida, nada foi gravado neste aparelho nem na nuvem.`);
  }
  const row={...(r.payload as Row),month_key:r.month_key,updated_at:r.updated_at};legacyRows.add(row);return row;
 }
 const key=dataKey();if(!key)throw Error(missingKey);
 const value=await decryptDocument(key,owner,table,r.month_key,r.payload);
 if(!isObject(value)||Object.keys(value).sort().join()!=='rev,row'||!Number.isSafeInteger(value.rev)||(value.rev as number)<1||!isObject(value.row))throw Error(`Registro cifrado da nuvem com conteúdo inválido (${where}). Sincronização interrompida; nada foi sobrescrito.`);
 const rev=value.rev as number,known=Math.max(local.seen?.[where]??0,seenNow.get(where)??0);
 if(acceptOlder?.where===where){
  if(rev!==acceptOlder.rev)throw Error(RECONCILE_CHANGED);
  return {...(value.row as Row),month_key:r.month_key,updated_at:r.updated_at};
 }
 if(rev<known)throw new RevisionRollback(table,r.month_key,rev,known,r.updated_at);
 seenNow.set(where,Math.max(rev,known));
 return {...(value.row as Row),month_key:r.month_key,updated_at:r.updated_at};
}
/**
 * M1/N3: a nuvem devolveu uma revisão menor que a já vista neste aparelho. Pode ser rollback (ataque)
 * ou um mês apagado e recriado (por exemplo, por um admin ou por uma versão antiga e depois por outro
 * aparelho, que recomeça em `rev 1`). O app não distingue os dois casos sozinho: para e mostra a tela de
 * reconciliação (T-0018), cujo padrão é manter a versão deste aparelho.
 * `remoteUpdatedAt` é a data que o servidor informa; não é autenticada pela criptografia.
 */
export class RevisionRollback extends Error{
 constructor(readonly table:Table,readonly monthKey:string,readonly rev:number,readonly known:number,readonly remoteUpdatedAt?:string){
  super(`A nuvem devolveu uma versão mais antiga de um registro cifrado (${table}/${monthKey}: revisão ${rev}, este aparelho já viu a ${known}). Sincronização interrompida; nada foi sobrescrito. Escolha na área de sincronização o que fazer com esse mês: manter a versão deste aparelho (recomendado) ou aceitar a da nuvem.`);
 }
}
export const RECONCILE_CONFIRM_ERROR='Para aceitar a versão da nuvem, digite o mês exatamente como aparece (por exemplo, 2026-06). Nada foi alterado.';
export const RECONCILE_CHANGED='A versão deste mês mudou desde o aviso (na nuvem ou neste aparelho). Nada foi alterado; sincronize de novo para ver a situação atual.';
/** I-1 (T-0018 rodada 2): o filtro `month_key=eq.` é só um pedido ao servidor; o AAD autentica o mês da linha, não o pedido. */
export const wrongMonth=(table:string,got:unknown,expected:string)=>`A nuvem devolveu um registro de outro mês (${table}/${String(got)}) para um pedido de ${table}/${expected}. Ele foi recusado: nada foi gravado neste aparelho.`;
export const KEEP_WITHOUT_LOCAL='Este aparelho não tem uma versão desse mês para manter. Nada foi alterado.';
function withSyncLock(fn:()=>Promise<void>):Promise<void>{
 if(!navigator.locks)throw new Error('Este navegador não suporta sincronização segura. Use Chrome ou Edge atualizado.');
 return navigator.locks.request('valorum-sync-'+account().user_id,fn).then(()=>undefined);
}
async function assertStillKnown(rb:RevisionRollback){
 if(((await e2eeLocal()).seen?.[entryKey(rb.table,rb.monthKey)]??0)!==rb.known)throw Error(RECONCILE_CHANGED);
}
/**
 * T-0018 (opção padrão): "Manter a versão deste aparelho". Regrava o mês na nuvem com a linha local,
 * cifrada, com `rev = known+1` (sealPayload usa a revisão vista + 1). Nunca aceita a versão antiga. A
 * guarda de `updated_at` troca só a linha que gerou o aviso; se a nuvem mudou, nada é gravado.
 */
export async function keepDeviceMonth(rb:RevisionRollback){
 if(!E2EE_SYNC)throw Error('Criptografia da sincronização desativada.');
 await withSyncLock(async()=>{
  await verifyAccountKey();
  await assertStillKnown(rb);
  const entry=(await allEntries()).find(e=>e.key===entryKey(rb.table,rb.monthKey));
  if(!entry)throw Error(KEEP_WITHOUT_LOCAL);
  if(!rb.remoteUpdatedAt)throw Error(RECONCILE_CHANGED);
  const query=`month_key=eq.${encodeURIComponent(rb.monthKey)}&updated_at=eq.${encodeURIComponent(rb.remoteUpdatedAt)}&select=*`;
  const saved=await request(rb.table,query,'PATCH',bodyFor(rb.table,entry.row));
  if(saved.length!==1)throw Error(RECONCILE_CHANGED);
  if(saved[0].month_key!==rb.monthKey)throw Error(wrongMonth(rb.table,saved[0].month_key,rb.monthKey));
  await markSynced(entry,saved[0]);
 });
}
/**
 * T-0018: "Aceitar a versão da nuvem". Exige digitar o mês. Só aceita a revisão exibida na tela, e só se
 * ela decifrar e autenticar com a chave da conta (decryptDocument). Numa única gravação local, guarda a
 * versão deste aparelho no histórico com a marca do conflito, troca o mês e passa a proteger a partir da
 * revisão aceita. Não grava nada na nuvem.
 */
export async function acceptCloudMonth(rb:RevisionRollback,typedMonth:string){
 if(!E2EE_SYNC)throw Error('Criptografia da sincronização desativada.');
 if(typedMonth.trim()!==rb.monthKey)throw Error(RECONCILE_CONFIRM_ERROR);
 await withSyncLock(async()=>{
  await verifyAccountKey();
  await assertStillKnown(rb);
  const where=entryKey(rb.table,rb.monthKey);
  const rows=await request(rb.table,`month_key=eq.${encodeURIComponent(rb.monthKey)}&select=*`,'GET',undefined,{where,rev:rb.rev});
  if(rows.length!==1)throw Error(RECONCILE_CHANGED);
  if(rows[0].month_key!==rb.monthKey)throw Error(wrongMonth(rb.table,rows[0].month_key,rb.monthKey));
  await acceptCloudVersion(rb.table,rows[0],rb.rev,`Conflito de revisão: versão da nuvem aceita (revisão ${rb.rev}; este aparelho já tinha visto a ${rb.known})`,where);
 });
}
async function rememberSeen(seenNow:Map<string,number>){
 if(!seenNow.size)return;
 await updateE2eeLocal(l=>{const seen={...(l.seen??{})};for(const [k,v] of seenNow)seen[k]=Math.max(seen[k]??0,v);return {...l,seen};});
}
export async function request(table:Table,query:string,method='GET',body?:unknown,acceptOlder?:AcceptOlder):Promise<Row[]>{
 const {data:{session}}=await supabase.auth.getSession();
 const owner=account().user_id;
 if(!session||session.user.id!==owner)throw Error('Entre novamente com internet para sincronizar. Os dados locais estão preservados.');
 const local=await e2eeLocal(),seenNow=new Map<string,number>();
 const params=new URLSearchParams(query);params.set('user_id','eq.'+owner);params.set('kind','eq.'+table);
 if(method==='GET'){params.set('limit','500');params.set('order','month_key.asc');}
 const monthKey=body?(body as Row).month_key??params.get('month_key')?.slice(3):undefined;
 const record=body?{user_id:owner,kind:table,month_key:monthKey,payload:await sealPayload(owner,table,monthKey,body,local),updated_at:(body as Row).updated_at}:undefined;
 // I-1: mês esperado na resposta (filtro da consulta ou mês gravado). Linha de outro mês ou de outro tipo é
 // recusada antes de abrir, de lembrar revisões ou de qualquer gravação local.
 const queried=params.get('month_key');
 const expectedMonth=queried!==null?(queried.startsWith('eq.')?queried.slice(3):undefined):(body?monthKey as string|undefined:undefined);
 if(queried!==null&&!queried.startsWith('eq.'))throw Error('Consulta de mês em formato inesperado. Sincronização interrompida.');
 if(acceptOlder&&(expectedMonth===undefined||entryKey(table,expectedMonth)!==acceptOlder.where))throw Error(RECONCILE_CHANGED);
 const result:Row[]=[];let offset=0;
 do {
 if(method==='GET')params.set('offset',String(offset));
 const response=await fetch(`${source}/rest/v1/valorum_documents?${params}`,{method,headers:{apikey:apiKey,Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json',Prefer:'return=representation'},...(record?{body:JSON.stringify(record)}:{}),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error(`Sincronização recusada (${response.status}). Dados locais preservados.`);
 const rows=await response.json();
 for(const r of rows as {payload:unknown;month_key:string;updated_at:string;kind?:unknown}[]){
  if(r?.kind!==undefined&&r.kind!==table)throw Error(`A nuvem devolveu um registro de outro tipo (${String(r.kind)}) para um pedido de ${table}. Ele foi recusado: nada foi gravado neste aparelho.`);
  if(expectedMonth!==undefined&&r?.month_key!==expectedMonth)throw Error(wrongMonth(table,r?.month_key,expectedMonth));
  result.push(await openPayload(owner,table,r,local,seenNow,acceptOlder));
 }
 if(method!=='GET'||rows.length<500)break;offset+=500;
 }while(true);
 await rememberSeen(seenNow);
 return result;
}
// Update only the edited payload, preserving id, year and server metadata.
function bodyFor(table:Table,row:Row){
  const body: Record<string,unknown>={...row,updated_at:new Date().toISOString()};
  if(table==='months'||table==='biz_months') body.data=row.data??{};
  else if(table==='biz_kpis') body.kpis=row.kpis??{};
  else for(const field of ['paid_self_first','lived_three_steps_below','reinvested_dividends']) body[field]=!!row[field];
  return body;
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
  const body=bodyFor(sent.table,sent.row);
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
// I1: no início de cada sincronização, relê a conta e confere que a DEK em memória abre o `check` do
// keyring atual. Também relê o estado da migração. Qualquer divergência para tudo antes de POST/PATCH.
export async function verifyAccountKey(){
  const owner=account().user_id,key=dataKey();
  if(!key)throw Error(missingKey);
  let user:AuthUser;
  try{const r=await supabase.auth.getUser();if(r.error||!r.data.user||r.data.user.id!==owner)throw Error();user=r.data.user;}
  catch{throw Error('Não foi possível conferir a chave de criptografia da conta. Nada foi sincronizado; tente novamente com internet.');}
  const keyring=readKeyring(user);
  if(!keyring)throw Error('A chave de criptografia não foi encontrada na sua conta. Nada foi sincronizado. Saia e entre de novo.');
  if(!(await keyMatchesCheck(key,owner,keyring)))throw Error('A chave de criptografia da conta mudou (por exemplo, em outro aparelho) e não confere com a deste aparelho. Nada foi sincronizado. Saia e entre de novo.');
  setLegacyAllowed(await openMigrationState(key,owner,user.user_metadata?.valorum_e2ee_state));
}
// C1: fecha a janela de migração depois de uma sincronização completa sem linhas legadas pendentes.
// A marca local vem primeiro (o servidor não a altera); depois o estado cifrado da conta.
async function closeLegacyWindow(){
  const owner=account().user_id,key=dataKey();
  if(!(await e2eeLocal()).migrationDone) await updateE2eeLocal(l=>({...l,migrationDone:true}));
  if(!legacyAllowed()||!key) return;
  try{const r=await supabase.auth.updateUser({data:{valorum_e2ee_state:await sealMigrationState(key,owner,false)}});if(!r.error)setLegacyAllowed(false);}
  catch{/* A marca local já fecha a janela neste aparelho; a conta é atualizada na próxima sincronização. */}
}
let running: Promise<void> | null=null;
export function synchronize(): Promise<void> {
  if(running) return running;
  const run=async()=>{
    if(E2EE_SYNC){
      await verifyAccountKey();
      // Leitura e validação de tudo antes de qualquer gravação: um registro adulterado, em texto claro
      // fora da janela, mais antigo que o conhecido ou cifrado com outra chave para tudo sem POST/PATCH.
      for(const table of TABLES) await request(table,'select=*');
    }
    for(const entry of await allEntries()) if(entry.dirty && entry.conflict===undefined) await syncOne(entry);
    let legacyLeft=0;
    for(const table of TABLES){
      const rows=await request(table,'select=*');
      for(const row of rows) await acceptRemote(table,row);
      for(const row of rows) if(isLegacyRow(row) && !(await reencryptLegacy(table,row))) legacyLeft++;
      // Missing cloud records remain local, with an explicit conflict instead of disappearing.
      for(const local of await allEntries()) if(local.table===table && local.base && !rows.some(r=>r.month_key===local.row.month_key))
        await change(local.key,current=>current?{...current,dirty:true,conflict:null}:undefined);
    }
    if(E2EE_SYNC && legacyLeft===0) await closeLegacyWindow();
  };
  const task=(async()=>{if(!navigator.locks)throw new Error('Este navegador não suporta sincronização segura. Use Chrome ou Edge atualizado.');await navigator.locks.request('valorum-sync-'+account().user_id,run);})();
  running=task.finally(()=>{running=null;});
  return running;
}
