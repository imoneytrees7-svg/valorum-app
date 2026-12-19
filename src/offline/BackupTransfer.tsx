import {useRef,useState,type FormEvent} from 'react';
import {decryptBackup,encryptBackup,isEncryptedBackup} from './backupCrypto';
export {exportJson as downloadJson} from '../mobile/platform';
import {exportJson as downloadJson} from '../mobile/platform';
export default function BackupTransfer({getBackup,onImport,disabled}:{getBackup:()=>Promise<unknown>;onImport:(value:unknown)=>void;disabled:boolean}){
 const [mode,setMode]=useState<'export'|'import'|null>(null),[encrypted,setEncrypted]=useState<unknown>(),[password,setPassword]=useState(''),[repeat,setRepeat]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const file=useRef<HTMLInputElement>(null);
 const close=()=>{setMode(null);setPassword('');setRepeat('');setEncrypted(undefined);};
 const submit=async(e:FormEvent)=>{e.preventDefault();setBusy(true);setMessage('');try{
  if(mode==='export'){
   if(password!==repeat)throw Error('As senhas não coincidem.');
   await downloadJson(await encryptBackup(await getBackup(),password),`valorum-backup-protegido-${new Date().toISOString().slice(0,10)}.json`);
   setMessage('Backup protegido exportado. Guarde a senha: ela será necessária para restaurar este arquivo.');
  }else{onImport(await decryptBackup(encrypted,password));setMessage('Backup desbloqueado. Confira antes de restaurar.');}
  close();
 }catch(e){setMessage(e instanceof Error?e.message:'Não foi possível concluir.');}finally{setBusy(false);}};
 return <div className="backup-transfer">
  <div className="flex flex-wrap gap-2">
   <button className="offline-btn" disabled={disabled||busy} onClick={()=>{close();setMode('export');setMessage('');}}>Exportar backup protegido</button>
   <button className="offline-btn" disabled={disabled||busy} onClick={()=>file.current?.click()}>Importar backup</button>
  </div>
  <input ref={file} hidden type="file" accept=".json,application/json" onChange={e=>{const selected=e.target.files?.[0];e.target.value='';if(!selected)return;close();setBusy(true);setMessage('');void(async()=>{try{
   if(selected.size>42*1024*1024)throw Error('Arquivo maior que o limite de 42 MB.');
   const value:unknown=JSON.parse(await selected.text());
   if(isEncryptedBackup(value)){setEncrypted(value);setMode('import');}
   else {onImport(value);setMessage('Backup antigo sem criptografia. Confira os registros antes de restaurar.');}
  }catch(error){setMessage(error instanceof Error?error.message:'Arquivo inválido.');}finally{setBusy(false);}})();}}/>
  {mode&&<form onSubmit={submit} className="security-form mt-3" aria-label={mode==='export'?'Proteger backup':'Desbloquear backup'}>
   <h3>{mode==='export'?'Proteja seu backup':'Senha do backup'}</h3>
   <p>{mode==='export'?'Escolha uma senha de 12 a 128 caracteres. Ela protege este arquivo e não altera sua senha de acesso.':'Use a senha escolhida quando este arquivo foi exportado.'}</p>
   <label>Senha do backup<input type="password" required minLength={mode==='export'?12:1} maxLength={128} autoComplete={mode==='export'?'new-password':'off'} value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label>
   {mode==='export'&&<label>Repita a senha do backup<input type="password" required minLength={12} maxLength={128} autoComplete="new-password" value={repeat} onChange={e=>setRepeat(e.target.value)} disabled={busy}/></label>}
   <button className="offline-btn" disabled={busy} type="submit">{busy?'Processando…':mode==='export'?'Criptografar e baixar':'Desbloquear arquivo'}</button>
   <button className="offline-btn" disabled={busy} type="button" onClick={close}>Cancelar</button>
  </form>}
  {message&&<p className="mt-2 text-sm" role="status">{message}</p>}
 </div>;
}
