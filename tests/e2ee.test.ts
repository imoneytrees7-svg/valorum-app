// Testes da criptografia de ponta a ponta da sincronização (D-009).
// Sem rede: fetch e o cliente Supabase são simulados; usa o WebCrypto do Node.
import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encryptDocument,decryptDocument,isEncryptedDocument} from '../src/crypto/docCrypto';
import {createKeyring,openWithPassword,openWithRecoveryCode,rewrapPassword,sameDataKey,validateKeyring,generateDataKey,generateRecoveryCode,normalizeRecoveryCode,KeyringLocked,type Keyring} from '../src/crypto/keyring';
import {E2EE_SYNC} from '../src/crypto/e2eeConfig';
import type {Row} from '../src/offline/store';
Object.defineProperty(globalThis,'navigator',{value:{locks:{request:async(...args:any[])=>args.at(-1)()}},configurable:true});
const {unlock,changeVaultPassword,dataKey,attachDataKey}=await import('../src/auth/vault');
const {establishKeyring,repairKeyring,prepareKeyringForPasswordChange}=await import('../src/auth/keyringFlow');
const {request,syncOne,synchronize,isLegacyRow}=await import('../src/offline/sync');
const {edit,allEntries}=await import('../src/offline/store');
const {supabase}=await import('../src/lib/supabaseClient');

const USER='e2ee-user';
const profile={user_id:USER,email:'e2ee@example.test',username:'e2ee',role:'member',enabled:true,registration_source:'invitation',access_type:'invitation'};
await unlock(profile.email,'senha-1',profile);
supabase.auth.getSession=async()=>({data:{session:{access_token:'test-token',user:{id:USER}}},error:null}) as any;
globalThis.fetch=async()=>{throw Error('rede não deve ser usada');};
const secret={month_key:'2026-03',data:{renda:6600,despesa:'aluguel-secreto'}};
const flip=(b64:string)=>(b64[0]==='A'?'B':'A')+b64.slice(1);

// Cliente Supabase simulado: guarda user_metadata como o servidor faria (jsonb pode reordenar chaves).
function fakeClient(initial?:unknown){
 const state:{metadata:Record<string,unknown>;calls:any[]}={metadata:initial===undefined?{}:{valorum_keyring:initial},calls:[]};
 const reorder=(v:unknown):unknown=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).reverse().map(([k,x])=>[k,reorder(x)])):v;
 const user=()=>({id:USER,user_metadata:structuredClone(state.metadata)});
 const client={auth:{
  getUser:async()=>({data:{user:user()},error:null}),
  updateUser:async(attrs:{password?:string;data?:Record<string,unknown>})=>{state.calls.push(structuredClone(attrs));if(attrs.data)state.metadata={...state.metadata,...reorder(attrs.data) as object};return {data:{user:user()},error:null};},
 }};
 return {client,state,user};
}

await test('flag central de E2EE ligada nesta branch',()=>{assert.equal(E2EE_SYNC,true);});

await test('documento faz ida e volta e não expõe texto claro',async()=>{
 const key=await generateDataKey();
 const sealed=await encryptDocument(key,USER,'months','2026-03',secret);
 assert.deepEqual(Object.keys(sealed).sort(),['ct','iv','valorum_e2ee']);
 assert.equal(sealed.valorum_e2ee,1);assert.ok(isEncryptedDocument(sealed));
 assert.ok(!JSON.stringify(sealed).includes('aluguel-secreto'));assert.ok(!JSON.stringify(sealed).includes('6600'));
 assert.deepEqual(await decryptDocument(key,USER,'months','2026-03',sealed),secret);
 const again=await encryptDocument(key,USER,'months','2026-03',secret);
 assert.notEqual(again.iv,sealed.iv,'IV novo a cada cifragem');
});

await test('AAD: trocar month_key, kind ou user_id faz a decifragem falhar',async()=>{
 const key=await generateDataKey();
 const sealed=await encryptDocument(key,USER,'months','2026-03',secret);
 await assert.rejects(decryptDocument(key,USER,'months','2026-04',sealed),/decifrar/);
 await assert.rejects(decryptDocument(key,USER,'biz_months','2026-03',sealed),/decifrar/);
 await assert.rejects(decryptDocument(key,'outro-usuario','months','2026-03',sealed),/decifrar/);
 await assert.rejects(decryptDocument(await generateDataKey(),USER,'months','2026-03',sealed),/decifrar/);
});

await test('ciphertext ou IV adulterados e envelope malformado falham',async()=>{
 const key=await generateDataKey();
 const sealed=await encryptDocument(key,USER,'months','2026-03',secret);
 await assert.rejects(decryptDocument(key,USER,'months','2026-03',{...sealed,ct:flip(sealed.ct)}),/decifrar/);
 await assert.rejects(decryptDocument(key,USER,'months','2026-03',{...sealed,iv:flip(sealed.iv)}),/decifrar/);
 for(const bad of [{...sealed,extra:1},{...sealed,valorum_e2ee:2},{...sealed,iv:'AAAA'},{...sealed,ct:'@@@@'},{valorum_e2ee:1},{...sealed,ct:''}])
  await assert.rejects(decryptDocument(key,USER,'months','2026-03',bad),/formato inválido/);
});

await test('keyring: senha errada falha, código de recuperação abre a mesma DEK',async()=>{
 const {keyring,dataKey:dek,recoveryCode}=await createKeyring(USER,'senha-1');
 assert.match(recoveryCode,/^([0-9A-HJKMNP-TV-Z]{4}-){5}[0-9A-HJKMNP-TV-Z]{4}$/);
 assert.ok(!JSON.stringify(keyring).includes(recoveryCode));
 assert.ok(await sameDataKey(await openWithPassword(keyring,USER,'senha-1'),dek));
 await assert.rejects(openWithPassword(keyring,USER,'senha-2'),KeyringLocked);
 assert.ok(await sameDataKey(await openWithRecoveryCode(keyring,USER,recoveryCode),dek));
 // Digitação tolerante: minúsculas, sem hífen, O→0 e I/L→1 (Crockford).
 const typed=recoveryCode.toLowerCase().replace(/-/g,' ');
 assert.ok(await sameDataKey(await openWithRecoveryCode(keyring,USER,typed),dek));
 await assert.rejects(openWithRecoveryCode(keyring,USER,generateRecoveryCode()),KeyringLocked);
 assert.throws(()=>normalizeRecoveryCode('ABCD-EFGH'),KeyringLocked);
 assert.throws(()=>normalizeRecoveryCode('UUUU-UUUU-UUUU-UUUU-UUUU-UUUU'));
 // AAD do keyring: outra conta ou trocar a cópia pw pela rc não abre.
 await assert.rejects(openWithPassword(keyring,'outro-usuario','senha-1'),KeyringLocked);
 await assert.rejects(openWithPassword({...keyring,pw:keyring.rc},USER,normalizeRecoveryCode(recoveryCode)),KeyringLocked);
 await assert.rejects(openWithPassword({...keyring,pw:{...keyring.pw,wrapped:flip(keyring.pw.wrapped)}},USER,'senha-1'),KeyringLocked);
});

await test('troca de senha re-cifra o keyring e a DEK continua a mesma',async()=>{
 const {keyring,dataKey:dek,recoveryCode}=await createKeyring(USER,'senha-1');
 const next=await rewrapPassword(keyring,USER,dek,'senha-2');
 assert.deepEqual(next.rc,keyring.rc);assert.notEqual(next.pw.wrapped,keyring.pw.wrapped);assert.notEqual(next.pw.salt,keyring.pw.salt);
 assert.ok(await sameDataKey(await openWithPassword(next,USER,'senha-2'),dek));
 await assert.rejects(openWithPassword(next,USER,'senha-1'),KeyringLocked);
 assert.ok(await sameDataKey(await openWithRecoveryCode(next,USER,recoveryCode),dek));
 // Documento cifrado antes da troca continua legível depois (dados não são re-cifrados).
 const sealed=await encryptDocument(dek,USER,'months','2026-03',secret);
 assert.deepEqual(await decryptDocument(await openWithPassword(next,USER,'senha-2'),USER,'months','2026-03',sealed),secret);
});

await test('keyring malformado é rejeitado na leitura',async()=>{
 const {keyring}=await createKeyring(USER,'senha-1');
 const bad:unknown[]=[null,'texto',[],{},{...keyring,v:2},{...keyring,kdf:'scrypt'},{...keyring,iterations:1000},{...keyring,iterations:999999999},{...keyring,extra:true},
  {...keyring,pw:{...keyring.pw,salt:'AAAA'}},{...keyring,pw:{...keyring.pw,iv:keyring.pw.salt}},{...keyring,rc:{...keyring.rc,wrapped:'!'.repeat(64)}},{...keyring,rc:{...keyring.rc,more:1}},{v:1,kdf:'PBKDF2-SHA256',iterations:600000,pw:keyring.pw}];
 for(const value of bad){assert.throws(()=>validateKeyring(value),/formato inválido/);await assert.rejects(openWithPassword(value,USER,'senha-1'),/formato inválido/);}
 assert.doesNotThrow(()=>validateKeyring(JSON.parse(JSON.stringify(keyring))));
});

await test('login online: primeira vez cria keyring e código; depois abre com a senha',async()=>{
 const {client,state,user}=fakeClient();
 const first=await establishKeyring(client,user(),'senha-1');
 assert.equal(first.status,'created');
 assert.equal(state.calls.length,1);assert.deepEqual(Object.keys(state.calls[0]),['data']);
 validateKeyring(state.metadata.valorum_keyring);
 const dek=dataKey()!;assert.ok(dek);
 if(first.status==='created')assert.ok(await sameDataKey(await openWithRecoveryCode(state.metadata.valorum_keyring,USER,first.recoveryCode),dek));
 const second=await establishKeyring(client,user(),'senha-1');
 assert.equal(second.status,'opened');assert.equal(state.calls.length,1,'não recria keyring existente');
 assert.ok(await sameDataKey(dataKey()!,dek));
 await assert.rejects(establishKeyring(client,user(),'senha-errada'),KeyringLocked);
 // Keyring malformado na conta: erro explícito, nunca substituído por um novo.
 const broken=fakeClient({v:1});
 await assert.rejects(establishKeyring(broken.client,broken.user(),'senha-1'),/formato inválido/);
 assert.equal(broken.state.calls.length,0);
});

await test('criação concorrente: se outro aparelho gravou antes, usa a chave do servidor',async()=>{
 const other=await createKeyring(USER,'senha-1');
 const {client,state,user}=fakeClient();
 client.auth.updateUser=async attrs=>{state.calls.push(attrs);state.metadata={valorum_keyring:other.keyring};return {data:{user:user()},error:null};};
 const outcome=await establishKeyring(client,{id:USER,user_metadata:{}},'senha-1');
 assert.equal(outcome.status,'opened');
 assert.ok(await sameDataKey(dataKey()!,other.dataKey));
});

await test('recuperação: senha nova não abre; código abre e re-cifra com a senha nova',async()=>{
 const {client,state,user}=fakeClient();
 const first=await establishKeyring(client,user(),'senha-antiga');
 assert.equal(first.status,'created');const code=first.status==='created'?first.recoveryCode:'';
 const dek=dataKey()!;
 // Senha redefinida por e-mail: o keyring continua cifrado com a antiga.
 await assert.rejects(establishKeyring(client,user(),'senha-nova'),KeyringLocked);
 await assert.rejects(repairKeyring(client,user(),{recoveryCode:generateRecoveryCode()},'senha-nova'),KeyringLocked);
 await repairKeyring(client,user(),{recoveryCode:code},'senha-nova');
 assert.ok(await sameDataKey(await openWithPassword(state.metadata.valorum_keyring,USER,'senha-nova'),dek));
 assert.equal((await establishKeyring(client,user(),'senha-nova')).status,'opened');
 // Quem lembra a senha anterior também consegue (fluxo de "senha anterior deste dispositivo").
 await repairKeyring(client,user(),{oldPassword:'senha-nova'},'senha-3');
 assert.ok(await sameDataKey(await openWithPassword(state.metadata.valorum_keyring,USER,'senha-3'),dek));
});

await test('troca de senha envia senha e keyring no mesmo updateUser',async()=>{
 await unlock(profile.email,'senha-1',profile);
 const {client,state,user}=fakeClient();
 await establishKeyring(client,user(),'senha-1');const dek=dataKey()!;
 const prepared=await prepareKeyringForPasswordChange(user(),'senha-1','senha-2');
 assert.ok(prepared);
 await changeVaultPassword('senha-2',async()=>{await client.auth.updateUser({password:'senha-2',data:{valorum_keyring:prepared!.keyring}});});
 const last=state.calls.at(-1);
 assert.equal(last.password,'senha-2');assert.ok(last.data.valorum_keyring);
 assert.ok(await sameDataKey(await openWithPassword(state.metadata.valorum_keyring,USER,'senha-2'),dek));
 assert.ok(await sameDataKey(dataKey()!,dek),'DEK continua em memória após a troca');
 await assert.rejects(prepareKeyringForPasswordChange(user(),'senha-errada','senha-3'),/não abre com a senha atual/);
 const none=fakeClient();assert.equal(await prepareKeyringForPasswordChange(none.user(),'senha-2','senha-3'),undefined);
});

// ---- Sincronização com fetch simulado ----
type Stored={payload:any;month_key:string;updated_at:string};
const json=(rows:Stored[])=>Response.json(rows);

await test('sincronização envia payload cifrado e decifra a resposta',async()=>{
 await unlock(profile.email,'senha-2',profile);
 const dek=await generateDataKey();attachDataKey(dek,USER);
 await edit('months',{...secret,updated_at:undefined});
 const sent:any[]=[];
 globalThis.fetch=async(_url,options)=>{
  if(options?.method==='POST'){const record=JSON.parse(String(options.body));sent.push(record);return json([{payload:record.payload,month_key:record.month_key,updated_at:record.updated_at}]);}
  return json([]);
 };
 await syncOne((await allEntries()).find(e=>e.key==='months/2026-03')!);
 assert.equal(sent.length,1);
 const record=sent[0];
 assert.deepEqual(Object.keys(record).sort(),['kind','month_key','payload','updated_at','user_id']);
 assert.equal(record.month_key,'2026-03');assert.equal(record.kind,'months');
 assert.ok(isEncryptedDocument(record.payload));
 assert.ok(!JSON.stringify(record).includes('aluguel-secreto'));assert.ok(!JSON.stringify(record).includes('6600'));
 const entry=(await allEntries()).find(e=>e.key==='months/2026-03')!;
 assert.equal(entry.dirty,false);assert.deepEqual(entry.row.data,secret.data);
 // Leitura: o GET devolve o envelope e request() entrega dados em claro, sem marcar como legado.
 globalThis.fetch=async()=>json([{payload:record.payload,month_key:'2026-03',updated_at:record.updated_at}]);
 const rows=await request('months','month_key=eq.2026-03&select=*');
 assert.deepEqual(rows[0].data,secret.data);assert.equal(isLegacyRow(rows[0]),false);
 // Servidor movendo a linha para outro mês: a AAD não confere e a leitura falha.
 globalThis.fetch=async()=>json([{payload:record.payload,month_key:'2026-04',updated_at:record.updated_at}]);
 await assert.rejects(request('months','select=*'),/decifrar/);
});

await test('sem a chave aberta não envia nada (ex.: acesso offline)',async()=>{
 await unlock(profile.email,'senha-2',profile);
 assert.equal(dataKey(),undefined);
 let calls=0;globalThis.fetch=async()=>{calls++;return json([]);};
 await assert.rejects(request('months','select=*','POST',{month_key:'2026-05',data:{}}),/chave de criptografia/);
 assert.equal(calls,0);
});

await test('registro legado em claro é aceito e regravado cifrado com guarda de updated_at',async()=>{
 await unlock(profile.email,'senha-2',profile);
 const dek=await generateDataKey();attachDataKey(dek,USER);
 const legacy:Row={month_key:'2025-12',year:2025,data:{renda:1234,nota:'legado-claro'},updated_at:'2025-12-31T00:00:00Z'};
 globalThis.fetch=async()=>json([{payload:legacy,month_key:'2025-12',updated_at:legacy.updated_at!}]);
 const rows=await request('months','select=*');
 assert.deepEqual(rows[0].data,legacy.data);assert.equal(isLegacyRow(rows[0]),true);
 const patches:{url:string;record:any}[]=[];
 const server=new Map<string,Stored>([['months/2025-12',{payload:legacy,month_key:'2025-12',updated_at:legacy.updated_at!}]]);
 globalThis.fetch=async(input,options)=>{
  const url=new URL(String(input)),kind=url.searchParams.get('kind')!.slice(3);
  if(options?.method==='PATCH'){
   const record=JSON.parse(String(options.body));patches.push({url:String(input),record});
   const current=server.get(kind+'/'+record.month_key)!;
   if(url.searchParams.get('updated_at')!=='eq.'+current.updated_at)return json([]);
   const next={payload:record.payload,month_key:record.month_key,updated_at:record.updated_at};server.set(kind+'/'+record.month_key,next);return json([next]);
  }
  if(options?.method&&options.method!=='GET')throw Error('método inesperado '+options.method);
  return json([...server.entries()].filter(([k])=>k.startsWith(kind+'/')).map(([,v])=>v));
 };
 await synchronize();
 assert.equal(patches.length,1);
 assert.match(patches[0].url,/updated_at=eq\.2025-12-31T00%3A00%3A00Z/);
 assert.ok(isEncryptedDocument(patches[0].record.payload));
 assert.ok(!JSON.stringify(patches[0].record).includes('legado-claro'));
 const stored=server.get('months/2025-12')!;
 assert.ok(isEncryptedDocument(stored.payload));
 assert.deepEqual((await decryptDocument(dek,USER,'months','2025-12',stored.payload) as Row).data,legacy.data);
 const local=(await allEntries()).find(e=>e.key==='months/2025-12')!;
 assert.deepEqual(local.row.data,legacy.data);assert.equal(local.dirty,false);assert.equal(local.row.updated_at,stored.updated_at);
 // Segunda sincronização: já cifrado, nenhuma regravação.
 await synchronize();assert.equal(patches.length,1);
});

await test('falha ao decifrar registro cifrado interrompe a sincronização sem sobrescrever',async()=>{
 const before=JSON.stringify(await allEntries());
 const dek=dataKey()!;
 const sealed=await encryptDocument(dek,USER,'months','2025-12',{month_key:'2025-12',data:{renda:1}});
 const writes:string[]=[];
 globalThis.fetch=async(input,options)=>{
  if(options?.method&&options.method!=='GET'){writes.push(options.method);return json([]);}
  const kind=new URL(String(input)).searchParams.get('kind');
  return json(kind==='eq.months'?[{payload:{...sealed,ct:flip(sealed.ct)},month_key:'2025-12',updated_at:'2026-01-01T00:00:00Z'}]:[]);
 };
 await assert.rejects(synchronize(),/decifrar/);
 assert.equal(writes.length,0);
 assert.equal(JSON.stringify(await allEntries()),before);
 // Chave diferente (ex.: keyring recriado) também é erro explícito.
 attachDataKey(await generateDataKey(),USER);
 globalThis.fetch=async(input)=>json(new URL(String(input)).searchParams.get('kind')==='eq.months'?[{payload:sealed,month_key:'2025-12',updated_at:'2026-01-01T00:00:00Z'}]:[]);
 await assert.rejects(synchronize(),/decifrar/);
 assert.equal(JSON.stringify(await allEntries()),before);
});

export type {Keyring};
