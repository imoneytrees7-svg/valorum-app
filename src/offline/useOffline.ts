import { useCallback, useEffect, useRef, useState } from 'react';
import {account} from '../auth/vault';
import { type Entry, type Table, type Row, allEntries, edit, initialize } from './store';
import { synchronize, RevisionRollback, keepDeviceMonth, acceptCloudMonth } from './sync';
export function useOffline() {
  const [entries,setEntries]=useState<Entry[]>([]);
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
  const refresh=useCallback(async()=>setEntries(await allEntries()),[]);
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
  const queueSignature=entries.filter(e=>e.dirty&&e.conflict===undefined).map(e=>`${e.key}:${e.revision}`).join("|");
  useEffect(()=>{
    if(!ready||!online||!auto||!queueSignature) return;
    timer.current=setTimeout(()=>void sync(),1200);return()=>clearTimeout(timer.current);
  },[queueSignature,ready,online,auto,sync]);
  // Each edit is committed locally before displaying the successful value.
  // Retorna true quando gravou (a produção usa o retorno para avisar falhas no lançamento rápido).
  const save=useCallback(async(table:Table,row:Row):Promise<boolean>=>{
    setSaving(n=>n+1);
    try{await edit(table,row);await refresh();setError('');channel.current?.postMessage('refresh');return true;}
    catch{setError('Falha ao salvar neste dispositivo. A última alteração não foi gravada. Exporte um backup e verifique o espaço disponível.');return false;}
    finally{setSaving(n=>n-1);}
  },[refresh]);
  useEffect(()=>{const handler=(e:BeforeUnloadEvent)=>{if(saving){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler);},[saving]);
  // Erros sobem para a tela de reconciliação, que os mostra; em caso de sucesso, sincroniza de novo.
  const reconcile=useCallback(async(choice:'keep'|'cloud',typedMonth='')=>{
    if(!rollback) return;
    if(choice==='keep') await keepDeviceMonth(rollback); else await acceptCloudMonth(rollback,typedMonth);
    setRollback(null);setError('');await refresh();channel.current?.postMessage('refresh');void sync();
  },[rollback,refresh,sync]);
  const toggleAuto=(enabled:boolean)=>{localStorage.setItem('valorum-auto-'+account().user_id,String(enabled));setAuto(enabled);};
  return {entries,ready,error,setError,rollback,reconcile,syncing,saving,online,auto,toggleAuto,lastSync,refresh,sync,save};
}
