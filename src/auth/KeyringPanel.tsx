import {useState,type FormEvent} from 'react';
import {normalizeBase32} from '../crypto/encoding';

const warning='Se você perder a senha e também este código, ninguém, nem a Valorum, consegue recuperar os dados guardados na nuvem. Os dados deste aparelho continuam protegidos pela sua senha.';
/** N4: deixa explícito que a senha que protege a chave é a mesma do login e passa pelo serviço de login. */
export const KEY_PASSWORD_NOTE='A chave que abre esses dados é protegida pela mesma senha que você usa para entrar na conta, e essa senha passa pelo nosso serviço de login. Por isso, use uma senha que você não usa em outros serviços.';

/** Exibe o código de recuperação uma única vez e pede a confirmação dos 4 últimos caracteres. */
export function RecoveryCodeNotice({code,onDone}:{code:string;onDone:()=>void}){
 const [typed,setTyped]=useState(''),[copied,setCopied]=useState('');
 const expected=normalizeBase32(code).slice(-4);
 const ok=normalizeBase32(typed)===expected;
 const copy=async()=>{try{await navigator.clipboard.writeText(code);setCopied('Código copiado. Guarde-o em um lugar seguro e apague-o da área de transferência.');}catch{setCopied('Não foi possível copiar. Anote o código à mão.');}};
 const submit=(e:FormEvent)=>{e.preventDefault();if(ok)onDone();};
 return <section aria-labelledby="recovery-code-title"><h2 id="recovery-code-title">Guarde seu código de recuperação</h2>
 <p>Seus dados agora são criptografados neste aparelho antes de irem para a nuvem. Este código é a única forma de recuperar esses dados se você esquecer a senha. Ele aparece só desta vez.</p>
 <p>{KEY_PASSWORD_NOTE}</p>
 <p className="recovery-code" aria-label={'Código de recuperação: '+code.split('').join(' ')} style={{fontFamily:'monospace',fontSize:'1.15rem',letterSpacing:'0.08em',wordBreak:'break-all',userSelect:'all'}}>{code}</p>
 <button type="button" onClick={()=>void copy()}>Copiar código</button>
 {copied&&<p role="status">{copied}</p>}
 <p role="note"><strong>Atenção:</strong> {warning}</p>
 <form onSubmit={submit}><label>Para confirmar que guardou, digite os 4 últimos caracteres do código<input value={typed} onChange={e=>setTyped(e.target.value)} maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-invalid={typed.length>=4&&!ok}/></label>
 {typed.length>=4&&!ok&&<p role="alert">Os caracteres não conferem. Confira o código anotado.</p>}
 <button type="submit" disabled={!ok}>Guardei o código, continuar</button></form></section>;
}

/** I3: o código de recuperação desta conta nunca foi confirmado neste aparelho. Oferece gerar um novo. */
export function RecoveryUnconfirmedPrompt({onGenerate,onLater}:{onGenerate:()=>Promise<void>;onLater:()=>void}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const generate=async()=>{setBusy(true);setMessage('');try{await onGenerate();}catch(error){setMessage(error instanceof Error?error.message:'Não foi possível gerar o código.');}finally{setBusy(false);}};
 return <section aria-labelledby="recovery-unconfirmed-title"><h2 id="recovery-unconfirmed-title">Seu código de recuperação não foi confirmado</h2>
 <p>A criação da chave de criptografia foi interrompida antes de você confirmar que guardou o código de recuperação. Sem esse código, esquecer a senha significa perder os dados da nuvem.</p>
 <p><strong>Recomendado:</strong> gere um código novo agora. O código anterior deixa de valer.</p>
 <button type="button" disabled={busy} onClick={()=>void generate()}>{busy?'Aguarde…':'Gerar novo código de recuperação'}</button>
 {message&&<p role="alert" className="access-message">{message}</p>}
 <p>{warning}</p>
 <button type="button" disabled={busy} onClick={onLater}>Lembrar no próximo acesso</button></section>;
}

/** N1: a conta não tem chave e há dados cifrados na nuvem, ou a nuvem não pôde ser conferida. Nada foi criado. */
export function KeyringBlockedPrompt({message,onRetry,onSkip}:{message:string;onRetry:()=>Promise<void>;onSkip:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const retry=async()=>{setBusy(true);setError('');try{await onRetry();}catch(e){setError(e instanceof Error?e.message:'Não foi possível tentar de novo.');}finally{setBusy(false);}};
 return <section aria-labelledby="keyring-blocked-title"><h2 id="keyring-blocked-title">Sincronização indisponível nesta conta</h2>
 <p>{message}</p>
 <button type="button" disabled={busy} onClick={()=>void retry()}>{busy?'Aguarde…':'Tentar de novo'}</button>
 {error&&<p role="alert" className="access-message">{error}</p>}
 <button type="button" disabled={busy} onClick={onSkip}>Continuar sem sincronizar</button></section>;
}

/** C2: a chave da conta sumiu ou é outra. Nada foi alterado; a pessoa decide, com confirmação. */
export function KeyringRestorePrompt({reason,onRestore,onAdopt,onSkip}:{reason:'missing'|'mismatch';onRestore:(recoveryCode?:string)=>Promise<void>;onAdopt:()=>Promise<void>;onSkip:()=>void}){
 const [confirmed,setConfirmed]=useState(false),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const run=async(fn:()=>Promise<void>)=>{setBusy(true);setMessage('');try{await fn();}catch(error){setMessage(error instanceof Error?error.message:'Não foi possível concluir.');}finally{setBusy(false);}};
 return <section aria-labelledby="keyring-restore-title"><h2 id="keyring-restore-title">{reason==='missing'?'A chave de criptografia sumiu da sua conta':'A chave de criptografia da conta mudou'}</h2>
 <p>{reason==='missing'?'Sua conta não tem mais a chave que protege os dados da nuvem, mas este aparelho guardou uma cópia dela.':'A chave gravada na sua conta abre dados diferentes dos que este aparelho conhece. Isso pode ser um erro ou uma troca indevida.'} Nada foi alterado e nada foi sincronizado.</p>
 <p>Restaurar grava na conta a cópia deste aparelho. O app só restaura se essa cópia abrir todos os dados cifrados da nuvem.</p>
 <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy}/> Confirmo que quero alterar a chave gravada na minha conta.</label>
 <label>Código de recuperação (opcional: use se a senha atual não abrir a cópia deste aparelho)<input value={code} onChange={e=>setCode(e.target.value)} disabled={busy} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"/></label>
 <button type="button" disabled={busy||!confirmed} onClick={()=>void run(()=>onRestore(code.trim()||undefined))}>Restaurar a chave deste aparelho</button>
 {reason==='mismatch'&&<button type="button" disabled={busy||!confirmed} onClick={()=>void run(onAdopt)}>Usar a chave atual da conta (só se ela abrir todos os dados da nuvem)</button>}
 {message&&<p role="alert" className="access-message">{message}</p>}
 <button type="button" disabled={busy} onClick={onSkip}>Continuar sem sincronizar</button></section>;
}

/** Pede o código de recuperação quando a senha nova não abre a chave de criptografia. */
export function RecoveryCodePrompt({onSubmit,onSkip}:{onSubmit:(code:string)=>Promise<void>;onSkip:()=>void}){
 const [code,setCode]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const submit=async(e:FormEvent)=>{e.preventDefault();setBusy(true);setMessage('');try{await onSubmit(code);}catch(error){setMessage(error instanceof Error?error.message:'Não foi possível usar o código.');}finally{setBusy(false);}};
 return <section aria-labelledby="recovery-prompt-title"><h2 id="recovery-prompt-title">Informe o código de recuperação</h2>
 <p>Sua senha foi redefinida, mas os dados da nuvem continuam cifrados com a chave antiga. Digite o código de recuperação que você guardou (6 grupos de 4 caracteres) para voltar a sincronizar.</p>
 <form onSubmit={submit}><label>Código de recuperação<input required value={code} onChange={e=>setCode(e.target.value)} disabled={busy} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"/></label>
 <button type="submit" disabled={busy}>{busy?'Aguarde…':'Usar código e continuar'}</button></form>
 {message&&<p role="alert" className="access-message">{message}</p>}
 <p>{warning}</p>
 <button type="button" disabled={busy} onClick={onSkip}>Continuar sem sincronizar</button></section>;
}
