import {useState,type FormEvent} from 'react';
import {supabase} from '../lib/supabaseClient';
import {changeAccountPassword} from './keyringFlow';
import {validateNewPassword} from './passwordPolicy';
// Exibido só dentro da janela "Segurança da conta" (AccessGate), que já tem o botão "Fechar janela".
// O botão "Fechar" próprio foi retirado para não duplicar o fechamento (achado M6 da T-0014);
// onClose continua aceito para não alterar quem chama.
export default function PasswordPanel(_props:{onClose?:()=>void}={}){
 const [current,setCurrent]=useState(''),[password,setPassword]=useState(''),[repeat,setRepeat]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const submit=async(e:FormEvent)=>{e.preventDefault();setBusy(true);setMessage('');try{
  if(!navigator.onLine)throw Error('Conecte-se à internet para alterar a senha.');
  validateNewPassword(password);if(password!==repeat)throw Error('As senhas não coincidem.');
  if(password===current)throw Error('Escolha uma senha diferente da atual.');
  // Reautentica, re-cifra a cópia `pw` da chave de dados (E2EE, D-009) e envia senha + keyring
  // num único updateUser. Lógica em keyringFlow.ts para ser testada sem a interface.
  await changeAccountPassword(supabase,current,password);
  setCurrent('');setPassword('');setRepeat('');setMessage('Senha e cópia local atualizadas. Em outros dispositivos, guarde a senha anterior até atualizar a cópia local deles.');
 }catch(error){setMessage(error instanceof Error?error.message:'Não foi possível alterar a senha.');}finally{setBusy(false);}};
 return <section className="security-form mx-auto my-5 max-w-xl rounded-xl border bg-white p-5" aria-label="Segurança da conta"><h2>Alterar senha</h2><p>Use de 6 a 8 caracteres. Seus lançamentos pendentes e histórico serão preservados.</p><form onSubmit={submit}>
 <label>Senha atual<input type="password" required autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)} disabled={busy}/></label>
 <label>Nova senha<input type="password" required minLength={6} maxLength={8} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label>
 <label>Repita a nova senha<input type="password" required minLength={6} maxLength={8} autoComplete="new-password" value={repeat} onChange={e=>setRepeat(e.target.value)} disabled={busy}/></label>
 <button className="offline-btn" disabled={busy} type="submit">{busy?'Atualizando…':'Salvar nova senha'}</button>
 </form>{message&&<p role="status">{message}</p>}</section>;
}
