import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {account} from '../auth/vault';
import { type Entry, type Table, type Row, allEntries, edit, entryKey, initialize } from './store';
import { synchronize, RevisionRollback, keepDeviceMonth, acceptCloudMonth } from './sync';
// T-0022 F6: edição já feita na tela e ainda não gravada no cofre, por tabela/mês. `seq` identifica a mais recente.
type Draft={seq:number;table:Table;row:Row};
/** Registros do cofre com as edições em gravação por cima (mesma junção que edit() faz ao gravar). */
function withDrafts(stored:Entry[],drafts:Record<string,Draft>):Entry[]{
  const keys=Object.keys(drafts);if(!keys.length)return stored;
  const merged=stored.map(e=>drafts[e.key]?{...e,dirty:true,row:{...e.row,...drafts[e.key].row}}:e);
  for(const key of keys)if(!stored.some(e=>e.key===key))merged.push({key,table:drafts[key].table,row:drafts[key].row,base:null,dirty:true,revision:0,changedAt:new Date().toISOString()});
  return merged;
}
export function useOffline() {
  const [stored,setStored]=useState<Entry[]>([]);
  // Registros que a tela está mostrando: é deles que parte cada edição (ver edit() em store.ts).
  const shown=useRef(stored);shown.current=stored;
  const [drafts,setDrafts]=useState<Record<string,Draft>>({});
  const entries=useMemo(()=>withDrafts(stored,drafts),[stored,drafts]);
  const draftSeq=useRef(0);
  const reads=useRef({started:0,applied:0});
  const [ready,setReady]=useState(false);
  const [error,setError]=useState('');
  const [syncing,setSyncing]=useState(false);
  // T-0018: aviso de revisão menor vinda da nuvem; leva à tela de reconciliação (sem depender de console).
  const [rollback,setRollback]=useState<RevisionRollback|null>(null);
  const [saving,setSaving]=useState(0);
  const [online,setOnline]=useState(navigator.onLine);
  const [auto,setAuto]=useState(()=>localStorage.getItem('valorum-auto-'+account().user_id)!=='false');
  const [lastSync,setLastSync]=useState(()=>localStorage.getItem('valorum-last-'+account().user_id)??'');
  const timer=useRef<ReturnType<typeof setTimeout>>();
  const channel=useRef<BroadcastChannel>();
  // Leituras simultâneas podem terminar fora de ordem: uma leitura mais antiga não substitui uma mais nova.
  const refresh=useCallback(async()=>{const n=++reads.current.started;const next=await allEntries();if(n>reads.current.applied){reads.current.applied=n;setStored(next);}},[]);
  const sync=useCallback(async()=>{
    if(!navigator.onLine) return;
    setSyncing(true);
    try {await synchronize();const at=new Date().toISOString();setLastSync(at);localStorage.setItem('valorum-last-'+account().user_id,at);setError('');setRollback(null);}
    // T-0022 F5: outra falha (rede, por exemplo) não encerra a pendência; só uma sincronização completa ou a escolha da pessoa.
    catch(e){if(e instanceof RevisionRollback)setRollback(e);setError(e instanceof Error?e.message:'Falha na sincronização.');}
    finally {await refresh();setSyncing(false);channel.current?.postMessage('refresh');}
  },[refresh]);
  useEffect(()=>{
    initialize().then(refresh).then(()=>setReady(true)).catch(()=>setError('Não foi possível abrir o armazenamento local. Nenhuma edição será permitida. Verifique as permissões e o espaço do navegador.'));
    if('BroadcastChannel' in window){channel.current=new BroadcastChannel('valorum-data-'+account().user_id);channel.current.onmessage=()=>void refresh();}
    const on=()=>setOnline(true);const off=()=>setOnline(false);
    window.addEventListener('online',on);window.addEventListener('offline',off);
    return()=>{window.removeEventListener('online',on);window.removeEventListener('offline',off);channel.current?.close();};
  },[refresh]);
  useEffect(()=>{if(ready&&online&&auto) void sync();},[ready,online,auto,sync]);
  useEffect(()=>{
    if(!ready||!online||!auto) return;
    const interval=setInterval(()=>void sync(),60000);
    return()=>clearInterval(interval);
  },[ready,online,auto,sync]);
  const queueSignature=stored.filter(e=>e.dirty&&e.conflict===undefined).map(e=>`${e.key}:${e.revision}`).join("|");
  useEffect(()=>{
    if(!ready||!online||!auto||!queueSignature) return;
    timer.current=setTimeout(()=>void sync(),1200);return()=>clearTimeout(timer.current);
  },[queueSignature,ready,online,auto,sync]);
  // T-0022 F6: a edição aparece na tela na hora (rascunho), para a próxima tecla partir dela e não do último valor gravado.
  // As gravações seguem uma a uma, na ordem (trava do cofre). O rascunho sai quando a gravação mais recente do mês termina:
  // gravou, vale o cofre; falhou, a tela volta ao último valor gravado, com o aviso. "saving" bloqueia a saída até lá.
  // draft=false (formulários com botão de salvar): a tela só mostra o valor depois de gravado, salvo se já houver rascunho do mês.
  // Retorna true quando gravou (a produção usa o retorno para avisar falhas no lançamento rápido).
  const save=useCallback(async(table:Table,row:Row,draft=true):Promise<boolean>=>{
    const key=entryKey(table,row.month_key),seq=++draftSeq.current,seen=shown.current.find(e=>e.key===key)?.received??0;
    setSaving(n=>n+1);setDrafts(d=>draft||d[key]?{...d,[key]:{seq,table,row}}:d);
    try{await edit(table,row,seen);await refresh();setError('');channel.current?.postMessage('refresh');return true;}
    catch{setError('Falha ao salvar neste dispositivo. A última alteração não foi gravada. Exporte um backup e verifique o espaço disponível.');return false;}
    finally{setDrafts(d=>{if(d[key]?.seq!==seq)return d;const rest={...d};delete rest[key];return rest;});setSaving(n=>n-1);}
  },[refresh]);
  useEffect(()=>{const handler=(e:BeforeUnloadEvent)=>{if(saving){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler);},[saving]);
  // Erros sobem para a tela de reconciliação, que os mostra; em caso de sucesso, sincroniza de novo.
  const reconcile=useCallback(async(choice:'keep'|'cloud',typedMonth='')=>{
    if(!rollback) return;
    if(choice==='keep') await keepDeviceMonth(rollback); else await acceptCloudMonth(rollback,typedMonth);
    setRollback(null);setError('');await refresh();channel.current?.postMessage('refresh');void sync();
  },[rollback,refresh,sync]);
  // Avisa as outras abas de uma mudança feita fora de save() (importar, restaurar, escolher versão).
  const announce=useCallback(()=>channel.current?.postMessage('refresh'),[]);
  const toggleAuto=(enabled:boolean)=>{localStorage.setItem('valorum-auto-'+account().user_id,String(enabled));setAuto(enabled);};
  return {entries,ready,error,setError,rollback,reconcile,syncing,saving,online,auto,toggleAuto,lastSync,refresh,announce,sync,save};
}
