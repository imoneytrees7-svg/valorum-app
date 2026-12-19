import {useState,type FormEvent} from 'react';
import {supabase} from '../lib/supabaseClient';
import {account,changeVaultPassword,attachDataKey} from './vault';
import {E2EE_SYNC} from '../crypto/e2eeConfig';
import {prepareKeyringForPasswordChange} from './keyringFlow';
import {validateNewPassword} from './passwordPolicy';
export default function PasswordPanel({onClose}:{onClose:()=>void}){
 const [current,setCurrent]=useState(''),[password,setPassword]=useState(''),[repeat,setRepeat]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const submit=async(e:FormEvent)=>{e.preventDefault();setBusy(true);setMessage('');try{
  if(!navigator.onLine)throw Error('Conecte-se à internet para alterar a senha.');
  validateNewPassword(password);if(password!==repeat)throw Error('As senhas não coincidem.');
  if(password===current)throw Error('Escolha uma senha diferente da atual.');
  const profile=account();
  const signed=await supabase.auth.signInWithPassword({email:profile.email,password:current});
  if(signed.error||signed.data.user?.id!==profile.user_id)throw Error('Não foi possível confirmar sua senha atual.');
  // E2EE (D-009): a chave de dados é re-cifrada com a senha nova e vai no MESMO updateUser da senha.
  // Os documentos na nuvem não são re-cifrados.
  const prepared=E2EE_SYNC?await prepareKeyringForPasswordChange(signed.data.user,current,password):undefined;
  await changeVaultPassword(password,async()=>{const result=await supabase.auth.updateUser(prepared?{password,data:{valorum_keyring:prepared.keyring}}:{password});if(result.error)throw result.error;});
  if(prepared)attachDataKey(prepared.dataKey,profile.user_id);
  setCurrent('');setPassword('');setRepeat('');setMessage('Senha e cópia local atualizadas. Em outros dispositivos, guarde a senha anterior até atualizar a cópia local deles.');
 }catch(error){setMessage(error instanceof Error?error.message:'Não foi possível alterar a senha.');}finally{setBusy(false);}};
 return <section className="security-form mx-auto my-5 max-w-xl rounded-xl border bg-white p-5" aria-label="Segurança da conta"><h2>Alterar senha</h2><p>Use de 6 a 8 caracteres. Seus lançamentos pendentes e histórico serão preservados.</p><form onSubmit={submit}>
 <label>Senha atual<input type="password" required autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)} disabled={busy}/></label>
 <label>Nova senha<input type="password" required minLength={6} maxLength={8} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label>
 <label>Repita a nova senha<input type="password" required minLength={6} maxLength={8} autoComplete="new-password" value={repeat} onChange={e=>setRepeat(e.target.value)} disabled={busy}/></label>
 <button className="offline-btn" disabled={busy} type="submit">{busy?'Atualizando…':'Salvar nova senha'}</button><button className="offline-btn" type="button" disabled={busy} onClick={onClose}>Fechar</button>
 </form>{message&&<p role="status">{message}</p>}</section>;
}
