import {validateNewPassword} from './passwordPolicy';
// The only persisted financial state is an AES-GCM envelope. Keys stay in memory.
export type Profile={user_id:string;email:string;username:string|null;role:string;enabled:boolean;registration_source:string;access_type:string};
// E2EE (D-009, T-0011 rodada 2): marcas locais que o servidor não consegue alterar, guardadas
// dentro do cofre (cifrado pela senha). keyring: cópia do keyring da conta que este aparelho
// já abriu (contém o `check`, a impressão da DEK). recoveryUnconfirmed: o código de recuperação
// ainda não foi confirmado. migrationDone: este aparelho já concluiu a migração e não aceita
// mais texto claro. seen: por `tipo/mês`, a maior revisão cifrada já vista (recusa texto claro
// e versões mais antigas desse mês).
export type E2eeLocal={keyring?:import('../crypto/keyring').Keyring;recoveryUnconfirmed?:boolean;migrationDone?:boolean;seen?:Record<string,number>};
export type VaultState={profile:Profile;entries:import('../offline/store').Entry[];history:import('../offline/store').History[];initialized?:boolean;legacyImported?:boolean;e2ee?:E2eeLocal};
type Envelope={salt:Uint8Array;iv:Uint8Array;data:ArrayBuffer;pending?:Envelope};
export class VaultPasswordMismatch extends Error {}
const pendingMessage="Há uma troca de senha pendente. Entre com internet usando a senha nova; se ela não funcionar, use a anterior. Seus dados foram preservados.";
// dataKey: chave de dados da E2EE (D-009). Só em memória, NÃO extraível, nunca persistida no cofre.
// legacyAllowed: estado da migração lido da conta (cifrado com a DEK) na abertura e no início de cada sincronização.
let context:{id:string;key:CryptoKey;profile:Profile;dataKey?:CryptoKey;legacyAllowed?:boolean}|null=null;
const encoder=new TextEncoder();
export const account=()=>{if(!context)throw Error('Entre na sua conta.');return context.profile;};
/** Chave de dados da sincronização cifrada, ou undefined se ainda não foi aberta (ex.: acesso offline). */
export const dataKey=()=>context?.dataKey;
/** Janela de migração aberta segundo o estado da conta (a marca local é conferida à parte). */
export const legacyAllowed=()=>!!context?.legacyAllowed;
export function setLegacyAllowed(value:boolean){if(context)context={...context,legacyAllowed:value};}
export function attachDataKey(key:CryptoKey,userId:string,legacy=false){if(!context)throw Error('Entre na sua conta.');if(context.profile.user_id!==userId)throw Error('A chave de criptografia pertence a outro cadastro.');if(key.extractable)throw Error('A chave de dados precisa ser não extraível em memória.');context={...context,dataKey:key,legacyAllowed:legacy};}
/** Marcas locais da E2EE (dentro do cofre cifrado). */
export async function e2eeLocal():Promise<E2eeLocal>{return (await readVault()).e2ee??{};}
export async function updateE2eeLocal(fn:(current:E2eeLocal)=>E2eeLocal){await mutateVault(s=>{s.e2ee=fn({...(s.e2ee??{})});});}
async function database(){return new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('valorum-vaults-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('vaults');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function envelope(id:string):Promise<Envelope|undefined>{const db=await database();return new Promise((resolve,reject)=>{const t=db.transaction('vaults');const r=t.objectStore('vaults').get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);t.oncomplete=()=>db.close();});}
async function persist(id:string,e:Envelope){const db=await database();return new Promise<void>((resolve,reject)=>{const t=db.transaction('vaults','readwrite');t.objectStore('vaults').put(e,id);t.oncomplete=()=>{db.close();resolve();};t.onerror=()=>{db.close();reject(t.error);};});}
async function decrypt(e:Envelope,key:CryptoKey):Promise<VaultState>{return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(e.iv)},key,e.data)));}
async function encrypt(value:VaultState,key:CryptoKey,salt:Uint8Array):Promise<Envelope>{const iv=crypto.getRandomValues(new Uint8Array(12));return {salt,iv,data:await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(value)))};}
async function deriveKey(password:string,salt:Uint8Array){
 const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt:new Uint8Array(salt),iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function openSaved(saved:Envelope,password:string){
 for(const candidate of [saved.pending,saved]){
  if(!candidate)continue;
  const key=await deriveKey(password,candidate.salt);
  try{return {key,state:await decrypt(candidate,key),salt:candidate.salt};}catch{/* Try the other envelope after an interrupted rotation. */}
 }
 throw new VaultPasswordMismatch('A senha de acesso mudou. Informe a senha anterior deste dispositivo para preservar seus dados locais.');
}
export async function unlock(email:string,password:string,profile?:Profile){
 const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(email.trim().toLowerCase()))),b=>b.toString(16).padStart(2,'0')).join('');
 if(!navigator.locks)throw Error('Use Chrome ou Edge com suporte a armazenamento seguro.');
 return navigator.locks.request('valorum-vault-'+id,async()=>{
 const saved=await envelope(id);
 if(saved?.pending&&!profile)throw Error(pendingMessage);
 let salt=saved?.salt??crypto.getRandomValues(new Uint8Array(16));
 let key:CryptoKey,state:VaultState;
 if(saved){const opened=await openSaved(saved,password);key=opened.key;state=opened.state;salt=opened.salt;if(profile&&state.profile.user_id!==profile.user_id)throw Error('A cópia local pertence a outro cadastro.');}
 else {if(!profile)throw Error('Faça o primeiro acesso com internet neste dispositivo.');key=await deriveKey(password,salt);state={profile,entries:[],history:[]};}

 if(profile)state.profile=profile;
 await persist(id,await encrypt(state,key,salt));context={id,key,profile:state.profile};return state.profile;
 });
}
export async function readVault(){if(!context)throw Error('Conta bloqueada.');const c=context,e=await envelope(c.id);if(!e)throw Error('Cópia local indisponível.');if(e.pending)throw Error(pendingMessage);return decrypt(e,c.key);}
export async function mutateVault(fn:(state:VaultState)=>void){if(!context)throw Error('Conta bloqueada.');const c=context;return navigator.locks.request('valorum-vault-'+c.id,async()=>{const e=await envelope(c.id);if(!e)throw Error('Cópia local indisponível.');if(e.pending)throw Error(pendingMessage);const value=await decrypt(e,c.key);fn(value);await persist(c.id,await encrypt(value,c.key,e.salt));});}

// The old and new envelopes are durable before the remote password is changed.
// A lost response leaves both copies intact; only an authenticated online unlock
// resolves which password is current. Offline writes are blocked while pending.
export async function changeVaultPassword(newPassword:string,updateRemote:()=>Promise<void>){
 validateNewPassword(newPassword);
 if(!context)throw Error('Entre na sua conta.');const c=context;
 return navigator.locks.request('valorum-sync-'+c.profile.user_id,()=>navigator.locks.request('valorum-vault-'+c.id,async()=>{
  const saved=await envelope(c.id);if(!saved)throw Error('Cópia local indisponível.');if(saved.pending)throw Error(pendingMessage);
  const state=await decrypt(saved,c.key),salt=crypto.getRandomValues(new Uint8Array(16));
  const key=await deriveKey(newPassword,salt),candidate=await encrypt(state,key,salt);
  await persist(c.id,{...saved,pending:candidate});
  try{await updateRemote();await persist(c.id,candidate);context={...(context??c),key};}
  catch{throw Error(pendingMessage);}
 }));
}
// Caller must have just authenticated newPassword with Supabase for this profile.
export async function relinkVault(email:string,oldPassword:string,newPassword:string,profile:Profile){
 const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(email.trim().toLowerCase()))),b=>b.toString(16).padStart(2,'0')).join('');
 return navigator.locks.request('valorum-vault-'+id,async()=>{
  const saved=await envelope(id);if(!saved)throw Error('Cópia local indisponível.');
  const {state}=await openSaved(saved,oldPassword);
  if(state.profile.user_id!==profile.user_id)throw Error('A cópia local pertence a outro cadastro.');
  state.profile=profile;const salt=crypto.getRandomValues(new Uint8Array(16)),key=await deriveKey(newPassword,salt);
  await persist(id,await encrypt(state,key,salt));context={id,key,profile};return profile;
 });
}
