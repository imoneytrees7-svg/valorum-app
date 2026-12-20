import useNative from '../mobile/useNative';
import {Capacitor} from '@capacitor/core';
import {openExternal} from '../mobile/platform';
import RecoveryPanel from './RecoveryPanel';
import PasswordPanel from './PasswordPanel';
import {validateNewPassword} from './passwordPolicy';
import BrandLogo from '../components/BrandLogo';
import {useState,type FormEvent} from 'react';
import {supabase} from '../lib/supabaseClient';
import {unlock,relinkVault,VaultPasswordMismatch,type Profile,account,e2eeLocal} from './vault';
import App from '../App';
import AccountPanel from './AccountPanel';
import Dialog from '../components/shell/Dialog';
import {consumeInvitationFragment} from './invitationLink';
import {signupRedirect} from './signupRedirect';
import {resolveKeyringAtLogin,repairKeyring,regenerateRecoveryCode,confirmRecoveryCode,restoreLocalKeyring,adoptServerKeyring,KeyringConflict,type AuthUser} from './keyringFlow';
import {listRemoteDocuments} from '../offline/remoteDocuments';
import {retryBlockedKeyStep,skipBlockedKeyStep} from './keyringGate';
import {RecoveryCodeNotice,RecoveryCodePrompt,RecoveryUnconfirmedPrompt,KeyringRestorePrompt,KeyringBlockedPrompt} from './KeyringPanel';
const initialInvite=consumeInvitationFragment(window.location,window.history);
export default function AccessGate(){
 const [profile,setProfile]=useState<Profile|null>(null),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[username,setUsername]=useState(''),[code,setCode]=useState(initialInvite),[mode,setMode]=useState(initialInvite?'invite':'login'),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[inviteVerified,setInviteVerified]=useState(false),[setup,setSetup]=useState(false),[pending,setPending]=useState(false),[admin,setAdmin]=useState(false),[showPassword,setShowPassword]=useState(false),[security,setSecurity]=useState(false),[recoveryProfile,setRecoveryProfile]=useState<Profile|null>(null),[oldPassword,setOldPassword]=useState('');
 const [recover,setRecover]=useState(false);
 type KeyStep={kind:'show';code:string;profile:Profile}|{kind:'ask'|'unconfirmed';profile:Profile;user:AuthUser}|{kind:'restore';reason:'missing'|'mismatch';profile:Profile;user:AuthUser}|{kind:'blocked';message:string;profile:Profile;user:AuthUser};
 const [keyStep,setKeyStep]=useState<null|KeyStep>(null);
 // E2EE (D-009): abre ou cria a chave de dados antes de liberar o app (e portanto antes de sincronizar).
 // Retorna true quando é preciso uma etapa extra na tela. A senha fica em memória só até essa etapa terminar.
 const keyringStep=async(user:AuthUser,p:Profile,oldPassword?:string)=>{
  const outcome=await resolveKeyringAtLogin(supabase,listRemoteDocuments,user,password,oldPassword);
  if(outcome.kind==='ready')return false;
  if(outcome.kind==='show'){setPassword('');setKeyStep({kind:'show',code:outcome.code,profile:p});return true;}
  if(outcome.kind==='restore'){setKeyStep({kind:'restore',reason:outcome.reason,profile:p,user});return true;}
  // N1: conta sem chave com dados cifrados na nuvem (ou nuvem não conferida): oferece continuar sem sincronizar.
  if(outcome.kind==='blocked'){setKeyStep({kind:'blocked',message:outcome.message,profile:p,user});return true;}
  setKeyStep({kind:outcome.kind,profile:p,user});return true;
 };
 const finishKeyStep=(p:Profile)=>{setPassword('');setProfile(p);setKeyStep(null);};
 // Depois de restaurar/adotar a chave, o código pode continuar não confirmado (I3).
 const afterKeyFix=async(p:Profile,user:AuthUser)=>{if((await e2eeLocal()).recoveryUnconfirmed)setKeyStep({kind:'unconfirmed',profile:p,user});else finishKeyStep(p);};
 useNative(token=>{setCode(token);setMode('invite');setInviteVerified(false);setMessage('');});
 const complete=async()=>{const {data:{user},error}=await supabase.auth.getUser();if(error||!user||!user.email_confirmed_at)throw Error('Confirme seu e-mail antes de continuar.');const r=await supabase.from('valorum_profiles').select('user_id,email,username,role,enabled,registration_source,access_type').eq('user_id',user.id).maybeSingle();if(r.error)throw r.error;if(!r.data){setPending(true);setSetup(false);setMessage('Seu cadastro precisa da aprovação de um convite. Clique em Solicitar acesso.');return;}if(!r.data.enabled)throw Error('Conta sem acesso ativo.');if(!r.data.username){setSetup(true);setPending(false);return;}try{await unlock(user.email!,password,r.data);}catch(error){if(error instanceof VaultPasswordMismatch){setRecoveryProfile(r.data);throw error;}throw error;}if(await keyringStep(user,r.data))return;setPassword('');setProfile(r.data);};
 const submit=async(e:FormEvent)=>{e.preventDefault();setBusy(true);setMessage('');try{
 if(recoveryProfile){const verified=await supabase.auth.signInWithPassword({email:recoveryProfile.email,password});if(verified.error||verified.data.user?.id!==recoveryProfile.user_id)throw Error('Entre novamente com sua senha atual.');await relinkVault(recoveryProfile.email,oldPassword,password,recoveryProfile);const relinked=recoveryProfile,previous=oldPassword;setRecoveryProfile(null);setOldPassword('');if(await keyringStep(verified.data.user!,relinked,previous))return;setProfile(relinked);setPassword('');return;}
 if(!setup&&(mode==='invite'||mode==='request'))validateNewPassword(password);
 if(mode==='offline'){const p=await unlock(email,password);setProfile(p);setPassword('');return;}
 if(setup){const r=await supabase.rpc('valorum_activate',{p_username:username});if(r.error)throw r.error;await complete();return;}
 if(mode==='invite'){if(!inviteVerified){const r=await supabase.auth.verifyOtp({token_hash:code.trim(),type:'invite'});if(r.error)throw r.error;setInviteVerified(true);}const saved=await supabase.auth.updateUser({password});if(saved.error)throw saved.error;setMode('login');await complete();return;}
 if(mode==='request'){const r=await supabase.auth.signUp({email:email.trim(),password,options:{emailRedirectTo:signupRedirect()}});if(r.error)throw r.error;setMode('login');setMessage('Confira seu e-mail para confirmar o cadastro. Depois entre e clique em Solicitar acesso. Se o envio estiver indisponível, peça um código de convite.');return;}
 const r=await supabase.auth.signInWithPassword({email:email.trim(),password});if(r.error)throw r.error;await complete();
 }catch(e){setMessage(e instanceof Error?e.message:'Não foi possível concluir.');}finally{setBusy(false);}};
 const request=async()=>{setBusy(true);try{const {data:{user}}=await supabase.auth.getUser();if(!user||!user.email_confirmed_at)throw Error('Confirme seu e-mail.');const r=await supabase.from('valorum_access_requests').insert({user_id:user.id,email:user.email});if(r.error&&r.error.code!=='23505')throw r.error;const status=await supabase.from('valorum_access_requests').select('status').eq('user_id',user.id).single();if(status.error)throw status.error;setMessage(status.data.status==='approved'?'Pedido aprovado. Clique em Verificar aprovação.':status.data.status==='rejected'?'Pedido não aprovado. Entre em contato com quem convidou você.':'Pedido enviado. Aguarde a confirmação.');}catch(e){setMessage(e instanceof Error?e.message:'Falha ao solicitar acesso.');}finally{setBusy(false);}};
 const lock=()=>{if(confirm('Bloquear a conta? Alterações pendentes ficam criptografadas neste dispositivo.'))location.reload();};
 // Produção 25/10: a barra de conta virou parte da casca do App; o admin ganha o layout "Administração de acessos" e a segurança abre em janela.
 if(profile)return <>{security&&<Dialog title="Segurança da conta" onClose={()=>setSecurity(false)}><PasswordPanel onClose={()=>setSecurity(false)}/></Dialog>}{admin&&account().role==='admin'?<div className="v-admin"><div className="account-bar"><span>VALORUM · Administração de acessos</span><div><button onClick={()=>setAdmin(false)}>Meu dashboard</button><button onClick={lock}>Sair e bloquear</button></div></div><AccountPanel/></div>:<App username={profile.username??undefined} onLock={lock} onSecurity={()=>setSecurity(true)} onAdmin={profile.role==='admin'?()=>{if(Capacitor.isNativePlatform())void openExternal('https://www.valorumdash.com.br');else setAdmin(true);}:undefined}/>}</>;
 if(keyStep)return <main className="access-page"><section className="access-card"><BrandLogo className="valorum-login-logo"/>{
  keyStep.kind==='show'?<RecoveryCodeNotice code={keyStep.code} onDone={()=>{void confirmRecoveryCode().then(()=>finishKeyStep(keyStep.profile),error=>setMessage(error instanceof Error?error.message:'Não foi possível registrar a confirmação.'));}}/>
  :keyStep.kind==='unconfirmed'?<RecoveryUnconfirmedPrompt onGenerate={async()=>{const code=await regenerateRecoveryCode(supabase,password);setPassword('');setKeyStep({kind:'show',code,profile:keyStep.profile});}} onLater={()=>finishKeyStep(keyStep.profile)}/>
  // M-A: "Tentar de novo" relê o usuário (getUser) antes de refazer a etapa de chave; nunca usa o do login.
  :keyStep.kind==='blocked'?<KeyringBlockedPrompt message={keyStep.message} onRetry={()=>retryBlockedKeyStep(supabase,keyStep.profile.user_id,user=>keyringStep(user,keyStep.profile),()=>finishKeyStep(keyStep.profile))} onSkip={()=>skipBlockedKeyStep(()=>finishKeyStep(keyStep.profile))}/>
  :keyStep.kind==='restore'?<KeyringRestorePrompt reason={keyStep.reason} onRestore={async code=>{await restoreLocalKeyring(supabase,listRemoteDocuments,keyStep.user,password,code);await afterKeyFix(keyStep.profile,keyStep.user);}} onAdopt={async()=>{await adoptServerKeyring(listRemoteDocuments,keyStep.user,password);await afterKeyFix(keyStep.profile,keyStep.user);}} onSkip={()=>finishKeyStep(keyStep.profile)}/>
  :<RecoveryCodePrompt onSubmit={async code=>{try{await repairKeyring(supabase,keyStep.user,{recoveryCode:code},password);}catch(error){if(error instanceof KeyringConflict){setKeyStep({kind:'restore',reason:error.reason,profile:keyStep.profile,user:keyStep.user});return;}throw error;}await afterKeyFix(keyStep.profile,keyStep.user);}} onSkip={()=>finishKeyStep(keyStep.profile)}/>
 }{message&&<p role="status" className="access-message">{message}</p>}</section></main>;
 if(recover)return <main className="access-page"><section className="access-card"><BrandLogo className="valorum-login-logo"/><RecoveryPanel onClose={()=>setRecover(false)}/></section></main>;
 return <main className="access-page"><section className="access-card"><h1><BrandLogo className="valorum-login-logo" /></h1><p className="valorum-eyebrow">GESTÃO FINANCEIRA E PATRIMONIAL</p><form onSubmit={submit}>
 {recoveryProfile?<><h2>Atualizar cópia local</h2><p>Seu acesso foi confirmado. Informe a senha anterior usada neste dispositivo para preservar lançamentos e histórico.</p><label>Senha anterior deste dispositivo<input type="password" required autoComplete="off" value={oldPassword} onChange={e=>setOldPassword(e.target.value)}/></label></>:setup?<><h2>Escolha seu nome de usuário</h2><label>Nome de usuário<input required pattern="[a-z0-9_]{3,24}" value={username} onChange={e=>setUsername(e.target.value.toLowerCase())}/></label><small>3 a 24 letras minúsculas, números ou sublinhado.</small></>:<><h2>{mode==='invite'?'Aceitar convite':mode==='request'?'Pedir um convite':mode==='offline'?'Desbloquear cópia offline':'Entrar na sua conta'}</h2>{mode!=='invite'&&<label>E-mail<input type="email" required autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)}/></label>}{mode==='invite'&&!inviteVerified&&<label>Código privado do convite<textarea required value={code} onChange={e=>setCode(e.target.value)}/></label>}<label>{mode==='invite'||mode==='request'?'Crie uma senha (6 a 8 caracteres)':'Senha'}<span className="password-field"><input type={showPassword?'text':'password'} required minLength={mode==='invite'||mode==='request'?6:1} maxLength={mode==='invite'||mode==='request'?8:undefined} autoComplete={mode==='login'?'current-password':'new-password'} value={password} onChange={e=>setPassword(e.target.value)}/><button className="password-toggle" type="button" aria-label={showPassword?'Ocultar senha':'Mostrar senha'} aria-pressed={showPassword} onClick={()=>setShowPassword(v=>!v)}>{showPassword?'Ocultar':'Mostrar'}</button></span></label></>}
 <button disabled={busy} type="submit">{busy?'Aguarde…':recoveryProfile?'Preservar e atualizar cópia local':setup?'Confirmar nome de usuário':pending?'Verificar aprovação':mode==='invite'?'Confirmar convite e criar acesso':mode==='request'?'Cadastrar e confirmar e-mail':mode==='offline'?'Desbloquear':'Entrar'}</button></form>
 {!setup&&!recoveryProfile&&<button className="forgot-password-link" type="button" disabled={busy} onClick={()=>{if(Capacitor.isNativePlatform())void openExternal('https://www.valorumdash.com.br').catch(()=>setMessage('Não foi possível abrir o navegador.'));else setRecover(true);}}>Esqueci minha senha</button>}
 {pending&&<button disabled={busy} onClick={()=>void request()}>Solicitar acesso</button>}
 {message&&<p role="status" className="access-message">{message}</p>}
 {!setup&&!recoveryProfile&&<nav aria-label="Opções de acesso">{[['login','Já tenho conta'],['invite','Tenho um convite'],['request','Solicitar convite'],['offline','Acesso offline']].map(([value,label])=><button key={value} aria-pressed={mode===value} disabled={busy} onClick={()=>{setMode(value);setShowPassword(false);setPending(false);setMessage('');}}>{label}</button>)}</nav>}
 <details className="access-help"><summary>Como funciona o acesso offline?</summary><small>Disponível após o primeiro login neste dispositivo. Sua senha protege a cópia local. Entre com internet para sincronizar.</small></details></section></main>;
}
