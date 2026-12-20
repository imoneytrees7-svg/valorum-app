import BackupTransfer, {downloadJson as download} from './BackupTransfer';
import { useEffect, useState } from 'react';
import { RefreshCw, History as HistoryIcon, WifiOff, ShieldCheck } from 'lucide-react';
import { type Backup, type Entry, type History, TABLES, allEntries, allHistory, importBackup, validateBackup, edit, resolveConflict } from './store';
import { validateBackupCards } from '../lib/cards';
import { source } from './sync';
import { RevisionReconcilePrompt } from './RevisionReconcile';
import {account} from '../auth/vault';
import {validateBackupInvestments} from '../lib/portfolio';
import type { useOffline } from './useOffline';
type State=ReturnType<typeof useOffline>;
type InstallEvent=Event & { prompt:()=>Promise<void>; userChoice:Promise<{outcome:string}> };
export default function OfflinePanel({state}:{state:State}){
  const [open,setOpen]=useState(false);const [history,setHistory]=useState<History[]>([]);const [imported,setImported]=useState<Backup|null>(null);const [notice,setNotice]=useState('');const [install,setInstall]=useState<InstallEvent|null>(null);
  const conflicts=state.entries.filter(e=>e.conflict!==undefined);const pending=state.entries.filter(e=>e.dirty).length;
  useEffect(()=>{const listener=(e:Event)=>{e.preventDefault();setInstall(e as InstallEvent);};window.addEventListener('beforeinstallprompt',listener);return()=>window.removeEventListener('beforeinstallprompt',listener);},[]);
  const protect=async(action:()=>Promise<void>)=>{try{await action();await state.refresh();}catch(e){state.setError(e instanceof Error?e.message:'Operação não concluída.');}};
  const getBackup=async()=>{
    const entries=await allEntries();const tables=Object.fromEntries(TABLES.map(t=>[t,entries.filter(e=>e.table===t).map(e=>e.row)]));
    return {schemaVersion:1,source,ownerId:account().user_id,exportedAt:new Date().toISOString(),tables,entries,history:await allHistory()};
  };
  const showHistory=async()=>{setHistory((await allHistory()).reverse());setOpen(v=>!v);};
  const restore=async(h:History)=>{const item=state.entries.find(e=>e.key===h.key);if(item){state.toggleAuto(false);await edit(item.table,h.row);setNotice('Versão restaurada localmente. Confira os valores e reative a sincronização quando desejar.');}};
  const resolve=async(e:Entry,choice:'local'|'remote')=>{await resolveConflict(e.key,choice);setNotice(choice==='local'?'Versão local escolhida. Clique em Sincronizar para enviar.':'Versão da nuvem carregada; a anterior permanece no histórico.');};
  return <section className="mb-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Salvamento e sincronização">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2"><ShieldCheck className="text-emerald-600" size={20}/><div><h2 className="font-bold text-sm">VALORUM • Dados e sincronização</h2><p className="text-xs text-slate-500" role="status">{!state.ready?'Abrindo cópia local…':state.saving?'Gravando no dispositivo…':state.syncing?'Sincronizando…':!state.online?'Offline • alterações ficam neste dispositivo':pending?`${pending} registro(s) aguardando sincronização`:'Dados salvos neste dispositivo'}</p></div></div>
      <div className="flex flex-wrap gap-2 text-xs">
        <button className="offline-btn" disabled={!state.ready||state.syncing||!state.online} onClick={()=>void state.sync()}><RefreshCw size={14}/>Sincronizar</button>
        <button className="offline-btn" onClick={()=>void protect(showHistory)}><HistoryIcon size={14}/>Histórico</button>
        {install&&<button className="offline-btn" onClick={()=>void install.prompt()}>Instalar aplicativo</button>}
      </div>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
      <label className="flex items-center gap-2"><input type="checkbox" checked={state.auto} onChange={e=>state.toggleAuto(e.target.checked)}/>Sincronização automática</label>
      <span>{state.online?'Conexão disponível':<span className="flex items-center gap-1"><WifiOff size={13}/>Sem internet</span>}</span>
      {state.lastSync&&<span>Última sincronização: {new Date(state.lastSync).toLocaleString('pt-BR')}</span>}
      <button className="underline" onClick={()=>void protect(async()=>{const ok=await navigator.storage?.persist?.();setNotice(ok?'Armazenamento persistente autorizado.':'O navegador gerencia a retenção local. Mantenha backups exportados.');})}>Proteger armazenamento local</button>
    </div>
    <p className="mt-2 text-[11px] text-slate-400">A cópia local é criptografada neste navegador. O backup padrão é protegido por uma senha escolhida na exportação. Exporte backups antes de limpar os dados do navegador ou trocar de dispositivo.</p>
    {notice&&<p className="mt-2 text-xs text-blue-700" role="status">{notice}</p>}
    {state.error&&<p className="mt-3 rounded bg-rose-50 p-3 text-xs text-rose-800" role="alert">{state.error}</p>}
    <BackupTransfer disabled={!state.ready} getBackup={getBackup} onImport={b=>{validateBackup(b);validateBackupInvestments(b);validateBackupCards(b);if((b as Backup & {ownerId?:string}).ownerId && (b as Backup & {ownerId?:string}).ownerId!==account().user_id)throw Error('Este backup pertence a outra conta.');setImported(b);}}/>
    <details className="mt-3 text-xs"><summary>Exportação legível (avançado)</summary><p>Arquivos JSON legíveis expõem seus dados a quem tiver acesso ao arquivo.</p><button className="offline-btn" onClick={()=>{if(confirm('Exportar dados financeiros sem criptografia? Qualquer pessoa com este arquivo poderá lê-los.'))void protect(async()=>download(await getBackup(),`valorum-backup-legivel-${new Date().toISOString().slice(0,10)}.json`));}}>Exportar JSON sem criptografia</button></details>
    {imported&&<div className="mt-4 rounded-lg bg-amber-50 p-4 text-sm"><p>Restaurar {TABLES.reduce((n,t)=>n+imported.tables[t].length,0)} registros deste backup? Os valores atuais serão guardados no histórico local. A sincronização ficará pausada para você revisar.</p><div className="mt-3 flex gap-3"><button className="offline-btn" onClick={()=>void protect(async()=>{state.toggleAuto(false);await importBackup(imported);setImported(null);setNotice('Backup importado. Revise antes de reativar a sincronização.');})}>Restaurar cópia local</button><button onClick={()=>setImported(null)}>Cancelar</button></div></div>}
    {state.rollback&&<RevisionReconcilePrompt key={`${state.rollback.table}/${state.rollback.monthKey}/${state.rollback.rev}/${state.rollback.known}`} rollback={state.rollback} localChangedAt={state.entries.find(e=>e.table===state.rollback!.table&&e.row.month_key===state.rollback!.monthKey)?.changedAt} onKeep={async()=>{await state.reconcile('keep');setNotice('Versão deste aparelho mantida e gravada na nuvem como revisão nova.');}} onAccept={async typed=>{await state.reconcile('cloud',typed);setNotice('Versão da nuvem aceita. A versão anterior deste aparelho ficou no histórico.');}}/>}
    {conflicts.map(e=><div key={e.key} className="mt-3 rounded bg-amber-50 p-3 text-xs"><b>Alteração em outro dispositivo: {e.key}</b><p className="my-2">As duas versões foram preservadas. Confira antes de escolher.</p><div className="flex flex-wrap gap-2"><button className="offline-btn" onClick={()=>{if(confirm("Baixar versões sem criptografia? O arquivo conterá dados financeiros legíveis."))download({local:e.row,nuvem:e.conflict},`conflito-${e.row.month_key}.json`);}}>Baixar as duas versões</button><button className="offline-btn" onClick={()=>void protect(()=>resolve(e,'remote'))}>Usar versão da nuvem</button><button className="offline-btn" onClick={()=>void protect(()=>resolve(e,'local'))}>Manter edição local</button></div></div>)}
    {open&&<div className="mt-4 border-t pt-3"><h3 className="font-semibold text-sm">Histórico neste dispositivo</h3><p className="text-xs text-slate-500 my-2">Versões anteriores às edições locais. Restaurar pausa a sincronização. Não substitui um backup externo.</p><div className="max-h-60 overflow-auto">{!history.length&&<p className="text-xs">Nenhuma edição local ainda.</p>}{history.slice(0,100).map(h=><div key={h.id} className="flex items-center justify-between gap-3 border-b py-2 text-xs"><span>{h.key} • {new Date(h.at).toLocaleString('pt-BR')} • {h.reason}</span><button className="offline-btn" onClick={()=>void protect(()=>restore(h))}>Restaurar</button></div>)}</div></div>}
  </section>;
}
