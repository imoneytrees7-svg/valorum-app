import {useEffect,useState,type FormEvent} from 'react';
import {source,apiKey} from '../lib/supabaseClient';
const generic='Se o e-mail estiver cadastrado, você receberá um código';
export default function RecoveryPanel({onClose}:{onClose:()=>void}){
 const [step,setStep]=useState<'request'|'verify'|'reset'|'done'>('request');
 const [email,setEmail]=useState(''),[code,setCode]=useState(''),[challenge,setChallenge]=useState(''),[grant,setGrant]=useState(''),[password,setPassword]=useState(''),[repeat,setRepeat]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[until,setUntil]=useState(0),[now,setNow]=useState(Date.now());
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
 const wait=Math.max(0,Math.ceil((until-now)/1000));
 const checks=[['8 a 128 caracteres',password.length>=8&&password.length<=128],['Letra maiúscula',/[A-Z]/.test(password)],['Letra minúscula',/[a-z]/.test(password)],['Número',/[0-9]/.test(password)],['Símbolo',/[^A-Za-z0-9\s]/.test(password)]] as const;
 const call=async(body:object)=>{const response=await fetch(source+'/functions/v1/valorum-recovery',{method:'POST',headers:{apikey:apiKey,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});const result=await response.json();if(!response.ok)throw Error(result.error||'Não foi possível concluir.');return result;};
 const request=async()=>{const result=await call({action:'request',email});setChallenge(result.challenge);setCode('');setGrant('');setUntil(Date.now()+60000);setStep('verify');setMessage(generic);};
 const run=async(fn:()=>Promise<void>)=>{setBusy(true);setMessage('');try{await fn();}catch(e){setMessage(e instanceof Error?e.message:'Falha de conexão.');}finally{setBusy(false);}};
 const submit=(e:FormEvent)=>{e.preventDefault();void run(async()=>{
 if(step==='request'){await request();return;}
 if(step==='verify'){const result=await call({action:'verify',challenge,code});setGrant(result.grant);setCode('');setStep('reset');setMessage('E-mail confirmado. Escolha sua nova senha.');return;}
 if(!checks.every(([,ok])=>ok)||password!==repeat)throw Error('Confira os critérios e a confirmação da senha.');
 const result=await call({action:'reset',challenge,grant,password});setPassword('');setRepeat('');setGrant('');setStep('done');setMessage(result.message);
 });};
 return <section aria-label="Recuperar acesso"><h2>{step==='request'?'Recuperar acesso':step==='verify'?'Confirme seu e-mail':step==='reset'?'Crie uma nova senha':'Senha atualizada'}</h2>
 {step!=='done'&&<form onSubmit={submit}>
 {step==='request'&&<label>E-mail cadastrado<input type="email" required maxLength={254} autoComplete="email" value={email} disabled={busy} onChange={e=>setEmail(e.target.value)}/></label>}
 {step==='verify'&&<><p>Digite o código enviado ao e-mail cadastrado. Ele expira em 10 minutos.</p><label>Código de 6 dígitos<input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} disabled={busy} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))}/></label></>}
 {step==='reset'&&<><label>Nova senha<input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/></label><ul aria-label="Critérios da senha">{checks.map(([label,ok])=><li key={label}>{ok?'✓':'○'} {label}</li>)}</ul><label>Confirmar nova senha<input type="password" autoComplete="new-password" required maxLength={128} value={repeat} disabled={busy} onChange={e=>setRepeat(e.target.value)}/></label><p>Dados já sincronizados permanecem na nuvem. A cópia offline anterior será preservada e pode exigir sua senha antiga para recuperar alterações não sincronizadas.</p></>}
 <button type="submit" disabled={busy}>{busy?'Aguarde…':step==='request'?'Enviar código':step==='verify'?'Confirmar código':'Redefinir senha'}</button>
 </form>}
 {message&&<p role="status" className="access-message">{message}</p>}
 {step==='verify'&&<button disabled={busy||wait>0} onClick={()=>void run(request)}>{wait>0?'Reenviar em '+wait+'s':'Reenviar código'}</button>}
 <button disabled={busy} onClick={onClose}>Voltar para entrar</button></section>;
}

