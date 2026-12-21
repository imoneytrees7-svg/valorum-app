import { calendarMonth } from '../lib/calendar';
export const TABLES = ['months', 'checklist_state', 'biz_months', 'biz_kpis'] as const;
export type Table = typeof TABLES[number];
export type Row = { month_key: string; updated_at?: string; id?: string; [key: string]: unknown };
export type Entry = { key: string; table: Table; row: Row; base: Row | null; dirty: boolean; revision: number; conflict?: Row | null; changedAt: string; /** T-0025: quantas vezes a nuvem trocou o conteúdo deste registro neste aparelho. */ received?: number };
export type History = { id?: number; key: string; row: Row; at: string; reason: string };
export type Backup = { schemaVersion: number; source: string; exportedAt?: string; tables: Record<Table, Row[]>; entries?: Entry[]; history?: History[] };
import {readVault,mutateVault} from '../auth/vault';
import {validateBackupCards} from '../lib/cards';
import {validateBackupInvestments} from '../lib/portfolio';
const now = () => new Date().toISOString();
export const entryKey = (table: Table, month: string) => `${table}/${month}`;
export function payload(table: Table, row: Row | null): unknown {
  if (!row) return null;
  if (table === 'checklist_state') return { paid_self_first: !!row.paid_self_first, lived_three_steps_below: !!row.lived_three_steps_below, reinvested_dividends: !!row.reinvested_dividends };
  if (table === 'biz_kpis') return row.kpis ?? {};
  return row.data ?? {};
}
export function stable(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  return '{' + Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+stable(v)).join(',') + '}';
}
export const same = (table: Table, a: Row | null, b: Row | null) => stable(payload(table,a)) === stable(payload(table,b));

export async function allEntries():Promise<Entry[]>{return (await readVault()).entries;}
export async function allHistory():Promise<History[]>{return (await readVault()).history;}
export async function change(key:string,fn:(current:Entry|undefined)=>Entry|undefined,reason?:string){await mutateVault(s=>{const i=s.entries.findIndex(e=>e.key===key),old=s.entries[i],next=fn(old);if(next){if(reason&&old&&stable(old.row)!==stable(next.row))s.history.push({id:s.history.length+1,key,row:old.row,at:now(),reason});if(i<0)s.entries.push(next);else s.entries[i]=next;}});}
export async function initialize(_seed?:Backup){await mutateVault(s=>{s.initialized=true;});}
/**
 * T-0025: `seen` é o contador `received` do registro que a tela mostrava quando a pessoa editou (0 se não havia
 * registro). Se a nuvem trocou o conteúdo depois disso, a edição partiu de dados velhos: vira conflito, com as duas
 * versões guardadas (um mês ainda vazio na nuvem não tem o que perder), em vez de apagar a mudança do outro aparelho na próxima sincronização.
 */
export async function edit(table:Table,row:Row,seen?:number){const key=entryKey(table,row.month_key);await change(key,old=>{const stale=!!old&&!old.dirty&&stable(payload(table,old.row))!=='{}'&&seen!==undefined&&seen!==(old.received??0)&&!same(table,old.row,{...old.row,...row});return {key,table,row:{...old?.row,...row},base:old?.base??null,dirty:true,revision:(old?.revision??0)+1,changedAt:now(),...(old?.received?{received:old.received}:{}),...(stale?{conflict:old!.row}:old&&'conflict' in old?{conflict:old.conflict}:{})};},'Antes da edição');}
export async function acceptRemote(table:Table,row:Row){const key=entryKey(table,row.month_key);await change(key,old=>{if(old?.dirty){if(same(table,old.base,row))return old;if(same(table,old.row,row))return {...old,row,base:row,dirty:false,conflict:undefined};return {...old,conflict:row};}return {key,table,row,base:row,dirty:false,revision:old?.revision??0,changedAt:old?.changedAt??now(),received:(old?.received??0)+(old&&same(table,old.row,row)?0:1)};},'Antes de receber atualização da nuvem');}
export async function markSynced(sent:Entry,remote:Row){await change(sent.key,current=>current?{...current,base:remote,row:current.revision===sent.revision?remote:current.row,dirty:current.revision!==sent.revision,conflict:undefined}:undefined);}
/**
 * T-0018: troca o mês pela versão da nuvem aceita na reconciliação. Numa única gravação: a versão local vai
 * para o histórico com a marca do conflito (sempre, mesmo sem diferença); um conflito pendente da entrada
 * também vai para o histórico (M-1); o mês é trocado e a revisão aceita passa a ser a vista.
 * I-1: `expectedKey` é a chave do aviso; uma linha de outro mês é recusada sem gravar nada.
 */
export async function acceptCloudVersion(table:Table,row:Row,rev:number,reason:string,expectedKey:string){const key=entryKey(table,row.month_key);if(key!==expectedKey)throw Error(`A nuvem devolveu um registro de outro mês (${key}) para ${expectedKey}. Ele foi recusado: nada foi gravado neste aparelho.`);await mutateVault(s=>{const i=s.entries.findIndex(e=>e.key===key),old=s.entries[i];if(old&&old.conflict!==undefined)s.history.push({id:s.history.length+1,key,row:old.conflict??{month_key:row.month_key},at:now(),reason:'Conflito pendente descartado ao aceitar a versão da nuvem (versão que aguardava escolha)'});s.history.push({id:s.history.length+1,key,row:old?.row??{month_key:row.month_key},at:now(),reason});const next:Entry={key,table,row,base:row,dirty:false,revision:(old?.revision??0)+1,changedAt:old?.changedAt??now(),received:(old?.received??0)+1};if(i<0)s.entries.push(next);else s.entries[i]=next;s.e2ee={...(s.e2ee??{}),seen:{...(s.e2ee?.seen??{}),[key]:rev}};});}
export async function resolveConflict(key:string,choice:'remote'|'local'){await change(key,old=>{if(!old||old.conflict===undefined)return old;if(choice==='local')return {...old,base:old.conflict,conflict:undefined,revision:old.revision+1};return {...old,row:old.conflict??{month_key:old.row.month_key},base:old.conflict,dirty:false,conflict:undefined,revision:old.revision+1,received:(old.received??0)+1};},'Antes de resolver conflito');}
export function validateBackup(value: unknown): asserts value is Backup {
  const b=value as Backup;
  if(!b || b.schemaVersion!==1 || !b.tables) throw new Error('Backup inválido: formato não reconhecido.');
  for(const table of TABLES){
    if(!Array.isArray(b.tables[table])) throw new Error(`Backup incompleto: ${table}`);
    const seen=new Set<string>();
    for(const row of b.tables[table]) {
      if(!row || typeof row.month_key!=='string' || !row.month_key || seen.has(row.month_key)) throw new Error('Mês inválido ou duplicado no backup.');
      seen.add(row.month_key);
      if(table==='months' && row.data && Object.keys(row.data as object).length){
        for(const block of ['entradas','saidasFixos','saidasVariaveis','parcelamentos','investRF','investRV']){
          const items=(row.data as Record<string,unknown>)[block];
          if(!Array.isArray(items) || items.some(i=>!i || typeof i.id!=='string' || typeof i.item!=='string' || !Number.isFinite(i.real) || !Number.isFinite(i.previsto))) throw new Error('Lançamentos pessoais inválidos.');
        }
      }
      if(table==='biz_months' && row.data && Object.keys(row.data as object).length){
        const data=row.data as Record<string,unknown>;
        for(const block of ['contas','receber','pagar','produtos']) if(!Array.isArray(data[block])) throw new Error('Dados empresariais inválidos.');
      }
    }
  }
}

// T-0021 (T-0016): validação completa do backup — formato, investimentos (Patrimônio) e cartões — como a produção
// faz no import do cofre (am → rm/lu). Fica aqui para valer em todos os caminhos de importação (painel de dados e
// importação legada do admin); o painel também a chama antes de pedir confirmação.
export function validateImport(value:unknown):asserts value is Backup{validateBackup(value);validateBackupInvestments(value);validateBackupCards(value as Backup);}
export async function importBackup(b:Backup){validateImport(b);await mutateVault(s=>{for(const table of TABLES)for(const row of b.tables[table]){const key=entryKey(table,row.month_key),i=s.entries.findIndex(e=>e.key===key),old=s.entries[i];if(old)s.history.push({id:s.history.length+1,key,row:old.row,at:now(),reason:'Antes de importar backup'});const next:Entry={key,table,row,base:old?.base??null,dirty:true,revision:(old?.revision??0)+1,changedAt:now(),received:(old?.received??0)+1};if(i<0)s.entries.push(next);else s.entries[i]=next;}});}
export async function createCalendar(year:number,fromMonth=1){if(!Number.isInteger(year)||year<2026||year>9999)throw Error('Ano inválido.');await mutateVault(s=>{for(let month=fromMonth;month<=12;month++){const monthKey=`${year}-${String(month).padStart(2,'0')}`,meta=calendarMonth(monthKey)!;for(const table of ['months','biz_months'] as const){const key=entryKey(table,monthKey);if(!s.entries.some(e=>e.key===key))s.entries.push({key,table,row:{month_key:monthKey,label:meta.label,year,data:{},...(table==='months'?{active:true}:{})},base:null,dirty:true,revision:1,changedAt:now()});}}});}
