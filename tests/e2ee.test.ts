// Testes da criptografia de ponta a ponta da sincronização (D-009), rodada 2 de T-0011.
// Sem rede: fetch e o cliente Supabase são simulados; usa o WebCrypto do Node.
// Os testes marcados [C1], [C2], [I1], [I2], [I3], [M1]-[M4] cobrem os achados do parecer da rodada 1.
import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encryptDocument,decryptDocument,isEncryptedDocument} from '../src/crypto/docCrypto';
import {createKeyring,openWithPassword,openWithRecoveryCode,rewrapPassword,rewrapRecovery,keyMatchesCheck,validateKeyring,generateDataKey,generateRecoveryCode,normalizeRecoveryCode,sealMigrationState,openMigrationState,KeyringLocked,type Keyring} from '../src/crypto/keyring';
import * as keyringModule from '../src/crypto/keyring';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {toBase64} from '../src/crypto/encoding';
import {E2EE_SYNC} from '../src/crypto/e2eeConfig';
import type {Row} from '../src/offline/store';
import type {RemoteDocument} from '../src/offline/remoteDocuments';
Object.defineProperty(globalThis,'navigator',{value:{locks:{request:async(...args:any[])=>args.at(-1)()}},configurable:true});
const {unlock,dataKey,attachDataKey,e2eeLocal,updateE2eeLocal,legacyAllowed}=await import('../src/auth/vault');
const flow=await import('../src/auth/keyringFlow');
const {establishKeyring,repairKeyring,prepareKeyringForPasswordChange,changeAccountPassword,regenerateRecoveryCode,confirmRecoveryCode,restoreLocalKeyring,adoptServerKeyring,resolveKeyringAtLogin,KeyringConflict}=flow;
const {request,syncOne,synchronize,isLegacyRow,keepDeviceMonth,acceptCloudMonth,RevisionRollback,RECONCILE_CONFIRM_ERROR,RECONCILE_CHANGED}=await import('../src/offline/sync');
const {edit,allEntries,allHistory,change,acceptCloudVersion}=await import('../src/offline/store');
const {supabase}=await import('../src/lib/supabaseClient');

const USER='e2ee-user';
const profile={user_id:USER,email:'e2ee@example.test',username:'e2ee',role:'member',enabled:true,registration_source:'invitation',access_type:'invitation'};
supabase.auth.getSession=async()=>({data:{session:{access_token:'test-token',user:{id:USER}}},error:null}) as any;
globalThis.fetch=async()=>{throw Error('rede não deve ser usada');};
const secret={month_key:'2026-03',data:{renda:6600,despesa:'aluguel-secreto'}};
const flip=(b64:string)=>(b64[0]==='A'?'B':'A')+b64.slice(1);

// Cada "aparelho" é um cofre local novo (outro e-mail, mesmo user_id): marcas locais isoladas.
let devices=0;
async function freshDevice(password='senha-1'){devices++;const p={...profile,email:`e2ee${devices}@example.test`};await unlock(p.email,password,p);return p;}
await freshDevice();

// Servidor simulado: Supabase Auth (user_metadata mesclado como jsonb, que pode reordenar chaves) e a
// tabela valorum_documents via REST (GET/POST/PATCH com guarda de updated_at). Registra toda gravação.
type Stored={payload:any;month_key:string;updated_at:string};
function fakeServer(password='senha-1'){
 const s={metadata:{} as Record<string,any>,calls:[] as any[],docs:new Map<string,Stored>(),writes:[] as {method:string;url:string;record:any}[],password,failUpdate:false,loseResponse:false,failList:false};
 const reorder=(v:unknown):unknown=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).reverse().map(([k,x])=>[k,reorder(x)])):v;
 const user=()=>({id:USER,user_metadata:structuredClone(s.metadata)});
 const client={auth:{
  getUser:async()=>({data:{user:user()},error:null}),
  updateUser:async(attrs:{password?:string;data?:Record<string,unknown>})=>{
   s.calls.push(structuredClone(attrs));
   if(s.failUpdate)return {data:{user:null},error:Error('falha simulada')};
   if(attrs.data)s.metadata={...s.metadata,...reorder(attrs.data) as object};
   if(attrs.password)s.password=attrs.password;
   if(s.loseResponse)return {data:{user:null},error:Error('resposta perdida')};
   return {data:{user:user()},error:null};
  },
  signInWithPassword:async({password}:{email:string;password:string})=>password===s.password?{data:{user:user()},error:null}:{data:{user:null},error:Error('senha errada')},
 }};
 const listDocs=async(_id:string):Promise<RemoteDocument[]>=>{if(s.failList)throw Error('Não foi possível conferir os dados da sua conta na nuvem.');return [...s.docs.entries()].map(([k,v])=>({kind:k.split('/')[0],month_key:v.month_key,payload:v.payload}));};
 const rest=async(input:any,options?:any)=>{
  const url=new URL(String(input)),p=url.searchParams,method=options?.method??'GET';
  const kind=p.get('kind')!.slice(3),month=p.get('month_key')?.slice(3),guard=p.get('updated_at')?.slice(3);
  if(method==='GET')return Response.json([...s.docs.entries()].filter(([k])=>k.startsWith(kind+'/')&&(!month||k===kind+'/'+month)).map(([,v])=>v));
  const record=JSON.parse(String(options.body));s.writes.push({method,url:String(input),record});
  const key=kind+'/'+record.month_key,next={payload:record.payload,month_key:record.month_key,updated_at:record.updated_at};
  if(method==='POST'){if(s.docs.has(key))return new Response('duplicado',{status:409});s.docs.set(key,next);return Response.json([next]);}
  if(method==='PATCH'){const cur=s.docs.get(key);if(!cur||(guard!==undefined&&cur.updated_at!==guard))return Response.json([]);s.docs.set(key,next);return Response.json([next]);}
  throw Error('método inesperado '+method);
 };
 const install=()=>{supabase.auth.getUser=client.auth.getUser as any;supabase.auth.updateUser=client.auth.updateUser as any;globalThis.fetch=rest as any;};
 return {s,client,user,listDocs,install};
}
/** Documento cifrado no formato da sincronização ({rev,row}) com uma chave qualquer. */
const sealedDoc=async(key:CryptoKey,kind:string,month:string,data:unknown,rev=1)=>encryptDocument(key,USER,kind,month,{rev,row:{month_key:month,data}});

// ======================= Primitivas (rodada 1, adaptadas ao keyring v2) =======================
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

await test('[M4] conteúdo que decifra mas não é JSON gera mensagem padronizada, não SyntaxError',async()=>{
 const key=await generateDataKey(),iv=crypto.getRandomValues(new Uint8Array(12));
 const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(`valorum-doc:v1|${USER}|months|2026-03`)},key,new TextEncoder().encode('{não é json'));
 const envelope={valorum_e2ee:1,iv:toBase64(iv),ct:toBase64(new Uint8Array(ct))};
 await assert.rejects(decryptDocument(key,USER,'months','2026-03',envelope),(e:unknown)=>e instanceof Error&&!(e instanceof SyntaxError)&&/conteúdo inválido \(months\/2026-03\).*nada foi sobrescrito/.test(e.message));
});

await test('keyring: senha errada falha, código de recuperação abre a mesma DEK',async()=>{
 const {keyring,dataKey:dek,recoveryCode}=await createKeyring(USER,'senha-1');
 assert.match(recoveryCode,/^([0-9A-HJKMNP-TV-Z]{4}-){5}[0-9A-HJKMNP-TV-Z]{4}$/);
 assert.ok(!JSON.stringify(keyring).includes(recoveryCode));
 assert.ok(await keyMatchesCheck(await openWithPassword(keyring,USER,'senha-1'),USER,keyring));
 assert.ok(await keyMatchesCheck(dek,USER,keyring));
 await assert.rejects(openWithPassword(keyring,USER,'senha-2'),KeyringLocked);
 const byCode=await openWithRecoveryCode(keyring,USER,recoveryCode);
 // A DEK aberta pelo código cifra algo que a DEK original decifra: é a mesma chave.
 assert.deepEqual(await decryptDocument(dek,USER,'months','2026-03',await encryptDocument(byCode,USER,'months','2026-03',secret)),secret);
 const typed=recoveryCode.toLowerCase().replace(/-/g,' ');
 assert.ok(await keyMatchesCheck(await openWithRecoveryCode(keyring,USER,typed),USER,keyring));
 await assert.rejects(openWithRecoveryCode(keyring,USER,generateRecoveryCode()),KeyringLocked);
 assert.throws(()=>normalizeRecoveryCode('ABCD-EFGH'),KeyringLocked);
 assert.throws(()=>normalizeRecoveryCode('UUUU-UUUU-UUUU-UUUU-UUUU-UUUU'));
 await assert.rejects(openWithPassword(keyring,'outro-usuario','senha-1'),KeyringLocked);
 await assert.rejects(openWithPassword({...keyring,pw:keyring.rc},USER,normalizeRecoveryCode(recoveryCode)),KeyringLocked);
 await assert.rejects(openWithPassword({...keyring,pw:{...keyring.pw,wrapped:flip(keyring.pw.wrapped)}},USER,'senha-1'),KeyringLocked);
 // Keyring montado com a cópia pw de outra chave e o check desta: abre mas não confere → recusado.
 const other=await createKeyring(USER,'senha-1');
 await assert.rejects(openWithPassword({...keyring,pw:other.keyring.pw},USER,'senha-1'),/formato inválido/);
});

await test('troca de senha re-cifra o keyring e a DEK continua a mesma',async()=>{
 const {keyring,dataKey:dek,recoveryCode}=await createKeyring(USER,'senha-1');
 const next=await rewrapPassword(keyring,USER,{password:'senha-1'},'senha-2');
 assert.deepEqual(next.rc,keyring.rc);assert.deepEqual(next.check,keyring.check);assert.notEqual(next.pw.wrapped,keyring.pw.wrapped);assert.notEqual(next.pw.salt,keyring.pw.salt);
 assert.ok(await keyMatchesCheck(await openWithPassword(next,USER,'senha-2'),USER,keyring));
 await assert.rejects(openWithPassword(next,USER,'senha-1'),KeyringLocked);
 assert.ok(await keyMatchesCheck(await openWithRecoveryCode(next,USER,recoveryCode),USER,next));
 const sealed=await encryptDocument(dek,USER,'months','2026-03',secret);
 assert.deepEqual(await decryptDocument(await openWithPassword(next,USER,'senha-2'),USER,'months','2026-03',sealed),secret);
 // Novo código de recuperação: o antigo deixa de abrir, o novo abre a mesma DEK.
 const renewed=await rewrapRecovery(next,USER,'senha-2');
 await assert.rejects(openWithRecoveryCode(renewed.keyring,USER,recoveryCode),KeyringLocked);
 assert.ok(await keyMatchesCheck(await openWithRecoveryCode(renewed.keyring,USER,renewed.recoveryCode),USER,keyring));
});

await test('keyring malformado é rejeitado na leitura (inclusive o formato v1 sem check)',async()=>{
 const {keyring}=await createKeyring(USER,'senha-1');
 const {check:_check,...v1}={...keyring,v:1};
 const bad:unknown[]=[null,'texto',[],{},{...keyring,v:1},v1,{...keyring,v:3},{...keyring,kdf:'scrypt'},{...keyring,iterations:1000},{...keyring,iterations:999999999},{...keyring,extra:true},
  {...keyring,pw:{...keyring.pw,salt:'AAAA'}},{...keyring,pw:{...keyring.pw,iv:keyring.pw.salt}},{...keyring,rc:{...keyring.rc,wrapped:'!'.repeat(64)}},{...keyring,rc:{...keyring.rc,more:1}},{v:2,kdf:'PBKDF2-SHA256',iterations:600000,pw:keyring.pw,rc:keyring.rc},
  {...keyring,check:{iv:keyring.check.iv}},{...keyring,check:{...keyring.check,ct:'AAAA'}},{...keyring,check:{...keyring.check,x:1}}];
 for(const value of bad){assert.throws(()=>validateKeyring(value),/formato inválido/);await assert.rejects(openWithPassword(value,USER,'senha-1'),/formato inválido/);}
 assert.doesNotThrow(()=>validateKeyring(JSON.parse(JSON.stringify(keyring))));
});

await test('estado da migração: cifrado com a DEK, ausente = fechado, adulterado = erro',async()=>{
 const dek=await generateDataKey();
 assert.equal(await openMigrationState(dek,USER,await sealMigrationState(dek,USER,true)),true);
 assert.equal(await openMigrationState(dek,USER,await sealMigrationState(dek,USER,false)),false);
 assert.equal(await openMigrationState(dek,USER,undefined),false);
 const open=await sealMigrationState(dek,USER,true);
 await assert.rejects(openMigrationState(await generateDataKey(),USER,open),/adulterado/);
 await assert.rejects(openMigrationState(dek,'outro-usuario',open),/adulterado/);
 await assert.rejects(openMigrationState(dek,USER,{...open,ct:flip(open.ct)}),/adulterado/);
 await assert.rejects(openMigrationState(dek,USER,{legacy_allowed:true}),/adulterado/);
});

// ======================= [I2] DEK não extraível =======================
await test('[I2] a DEK em memória não é extraível e sameDataKey deixou de existir',async()=>{
 await freshDevice();const srv=fakeServer();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 const dek=dataKey()!;
 assert.equal(dek.extractable,false);
 await assert.rejects(crypto.subtle.exportKey('raw',dek));
 assert.equal((await openWithPassword(srv.s.metadata.valorum_keyring,USER,'senha-1')).extractable,false);
 assert.equal((await createKeyring(USER,'senha-1')).dataKey.extractable,false);
 await assert.rejects((async()=>attachDataKey(await generateDataKey(true),USER))(),/não extraível/);
 assert.equal('sameDataKey' in keyringModule,false);
});

// ======================= Login, criação e [I3] =======================
await test('login online: primeira vez cria keyring, estado e marca local; depois abre com a senha',async()=>{
 await freshDevice();const srv=fakeServer();
 const first=await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 assert.equal(first.status,'created');
 assert.equal(srv.s.calls.length,1);assert.deepEqual(Object.keys(srv.s.calls[0]),['data']);
 assert.deepEqual(Object.keys(srv.s.calls[0].data).sort(),['valorum_e2ee_state','valorum_keyring']);
 validateKeyring(srv.s.metadata.valorum_keyring);
 assert.equal(await openMigrationState(dataKey()!,USER,srv.s.metadata.valorum_e2ee_state),true,'janela de migração aberta na criação');
 assert.equal(legacyAllowed(),true);
 if(first.status==='created')assert.ok(await keyMatchesCheck(await openWithRecoveryCode(srv.s.metadata.valorum_keyring,USER,first.recoveryCode),USER,srv.s.metadata.valorum_keyring));
 const local=await e2eeLocal();
 assert.equal(local.recoveryUnconfirmed,true);assert.equal(local.keyring?.check.ct,srv.s.metadata.valorum_keyring.check.ct);
 // App fechado na tela do código: no próximo login a marca continua.
 const second=await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 assert.deepEqual(second,{status:'opened',recoveryUnconfirmed:true});assert.equal(srv.s.calls.length,1,'não recria keyring existente');
 await confirmRecoveryCode();
 assert.deepEqual(await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1'),{status:'opened',recoveryUnconfirmed:false});
 await assert.rejects(establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-errada'),KeyringLocked);
 const broken=fakeServer();broken.s.metadata.valorum_keyring={v:1};
 await assert.rejects(establishKeyring(broken.client,broken.listDocs,broken.user(),'senha-1'),/formato inválido/);
 assert.equal(broken.s.calls.length,0);
});

await test('[I3] resposta perdida na criação: marca local fica, mensagem correta, próximo login oferece novo código',async()=>{
 const device=await freshDevice();const srv=fakeServer();
 srv.s.loseResponse=true; // o servidor grava, mas a resposta volta com erro
 await assert.rejects(establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1'),(e:unknown)=>e instanceof Error&&e.message===flow.SAVE_ERROR&&!/tente novamente/.test(e.message));
 assert.ok(srv.s.metadata.valorum_keyring,'o servidor aplicou a gravação');
 assert.equal((await e2eeLocal()).recoveryUnconfirmed,true);
 // Próximo login no mesmo aparelho.
 srv.s.loseResponse=false;await unlock(device.email,'senha-1',device);
 assert.deepEqual(await resolveKeyringAtLogin(srv.client,srv.listDocs,srv.user(),'senha-1'),{kind:'unconfirmed'});
 const oldKeyring=structuredClone(srv.s.metadata.valorum_keyring) as Keyring;
 const code=await regenerateRecoveryCode(srv.client,'senha-1');
 const renewed=srv.s.metadata.valorum_keyring as Keyring;
 assert.notEqual(renewed.rc.wrapped,oldKeyring.rc.wrapped);assert.deepEqual(renewed.pw,oldKeyring.pw);assert.deepEqual(renewed.check,oldKeyring.check);
 assert.ok(await keyMatchesCheck(await openWithRecoveryCode(renewed,USER,code),USER,renewed));
 assert.equal((await e2eeLocal()).recoveryUnconfirmed,true,'só sai depois da confirmação');
 assert.equal((await e2eeLocal()).keyring?.rc.wrapped,renewed.rc.wrapped,'cópia local atualizada');
 await confirmRecoveryCode();
 assert.deepEqual(await resolveKeyringAtLogin(srv.client,srv.listDocs,srv.user(),'senha-1'),{kind:'ready'});
});

await test('[I3] gravação recusada na criação: próximo login restaura a cópia local e pede novo código',async()=>{
 const device=await freshDevice();const srv=fakeServer();
 srv.s.failUpdate=true;
 await assert.rejects(establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1'),(e:unknown)=>e instanceof Error&&e.message===flow.SAVE_ERROR);
 assert.equal(srv.s.metadata.valorum_keyring,undefined);
 srv.s.failUpdate=false;await unlock(device.email,'senha-1',device);
 assert.deepEqual(await resolveKeyringAtLogin(srv.client,srv.listDocs,srv.user(),'senha-1'),{kind:'restore',reason:'missing'});
 await restoreLocalKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 assert.equal(srv.s.metadata.valorum_keyring.check.ct,(await e2eeLocal()).keyring?.check.ct);
 assert.equal(await openMigrationState(dataKey()!,USER,srv.s.metadata.valorum_e2ee_state),true,'estado recriado a partir da marca local');
 assert.equal((await e2eeLocal()).recoveryUnconfirmed,true);
});

await test('criação concorrente: se outro aparelho gravou antes, usa a chave do servidor',async()=>{
 await freshDevice();
 const other=await createKeyring(USER,'senha-1');
 const srv=fakeServer();
 srv.client.auth.updateUser=async attrs=>{srv.s.calls.push(attrs);srv.s.metadata={valorum_keyring:other.keyring};return {data:{user:srv.user()},error:null};};
 const outcome=await establishKeyring(srv.client,srv.listDocs,{id:USER,user_metadata:{}},'senha-1');
 assert.deepEqual(outcome,{status:'opened',recoveryUnconfirmed:false});
 assert.ok(await keyMatchesCheck(dataKey()!,USER,other.keyring));
 assert.equal((await e2eeLocal()).keyring?.check.ct,other.keyring.check.ct);
});

await test('recuperação: senha nova não abre; código abre e re-cifra com a senha nova',async()=>{
 await freshDevice();const srv=fakeServer();
 const first=await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-antiga');
 const code=first.status==='created'?first.recoveryCode:'';
 const keyring0=srv.s.metadata.valorum_keyring;
 await assert.rejects(establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-nova'),KeyringLocked);
 assert.deepEqual(await resolveKeyringAtLogin(srv.client,srv.listDocs,srv.user(),'senha-nova'),{kind:'ask'});
 await assert.rejects(repairKeyring(srv.client,srv.user(),{recoveryCode:generateRecoveryCode()},'senha-nova'),KeyringLocked);
 await repairKeyring(srv.client,srv.user(),{recoveryCode:code},'senha-nova');
 assert.ok(await keyMatchesCheck(await openWithPassword(srv.s.metadata.valorum_keyring,USER,'senha-nova'),USER,keyring0));
 assert.equal((await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-nova')).status,'opened');
 // Quem informou a "senha anterior deste dispositivo" também consegue, via resolveKeyringAtLogin (AccessGate).
 await confirmRecoveryCode();
 assert.deepEqual(await resolveKeyringAtLogin(srv.client,srv.listDocs,srv.user(),'senha-3','senha-nova'),{kind:'ready'});
 assert.ok(await keyMatchesCheck(await openWithPassword(srv.s.metadata.valorum_keyring,USER,'senha-3'),USER,keyring0));
});

// ======================= [C2] Nunca dividir a chave =======================
await test('[C2] sem keyring e com documento cifrado na nuvem: não cria chave, não grava nada',async()=>{
 await freshDevice();const srv=fakeServer();
 srv.s.docs.set('months/2026-01',{payload:await sealedDoc(await generateDataKey(),'months','2026-01',{renda:1}),month_key:'2026-01',updated_at:'2026-01-02T00:00:00Z'});
 await assert.rejects(establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1'),(e:unknown)=>e instanceof Error&&e.message===flow.ENCRYPTED_WITHOUT_KEY);
 // N1 (T-0013): o login não é mais bloqueado; a etapa de chave devolve 'blocked' (ver testes [N1]).
 assert.equal((await resolveKeyringAtLogin(srv.client,srv.listDocs,srv.user(),'senha-1')).kind,'blocked');
 assert.equal(srv.s.calls.length,0,'nenhum updateUser');
 assert.equal(dataKey(),undefined,'nenhuma DEK em memória');
 assert.equal((await e2eeLocal()).keyring,undefined);
 // Um mês novo editado não vai para a nuvem com uma chave nova.
 srv.install();await edit('months',{month_key:'2026-12',data:{renda:2}});
 await assert.rejects(synchronize(),/não está aberta/);
 assert.equal(srv.s.writes.length,0,'nenhum POST/PATCH');
});

await test('[C2] sem keyring e falha ao consultar a nuvem: não cria chave',async()=>{
 await freshDevice();const srv=fakeServer();srv.s.failList=true;
 await assert.rejects(establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1'),/Não foi possível conferir/);
 assert.equal(srv.s.calls.length,0);assert.equal(dataKey(),undefined);
});

await test('[C2] keyring trocado por outro que abre outra DEK é recusado',async()=>{
 const device=await freshDevice();const srv=fakeServer();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');await confirmRecoveryCode();
 const mine=srv.s.metadata.valorum_keyring as Keyring;
 const swapped=await createKeyring(USER,'senha-1'); // abre com a mesma senha, mas é outra DEK
 srv.s.metadata.valorum_keyring=swapped.keyring;const calls=srv.s.calls.length;
 await unlock(device.email,'senha-1',device);
 await assert.rejects(establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1'),(e:unknown)=>e instanceof KeyringConflict&&e.reason==='mismatch');
 assert.equal(dataKey(),undefined,'a DEK trocada não é liberada');
 assert.equal(srv.s.calls.length,calls,'nada gravado');
 assert.equal((await e2eeLocal()).keyring?.check.ct,mine.check.ct,'cópia local intacta');
 assert.deepEqual(await resolveKeyringAtLogin(srv.client,srv.listDocs,srv.user(),'senha-1'),{kind:'restore',reason:'mismatch'});
 // Mesmo vindo pelo código de recuperação do keyring trocado, a troca é recusada.
 await assert.rejects(repairKeyring(srv.client,srv.user(),{recoveryCode:swapped.recoveryCode},'senha-2'),KeyringConflict);
 assert.equal(srv.s.calls.length,calls);
});

await test('[C2] restaurar a cópia local só quando ela abre todos os dados da nuvem; adotar a da conta idem',async()=>{
 const device=await freshDevice();const srv=fakeServer();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');await confirmRecoveryCode();
 const mine=srv.s.metadata.valorum_keyring as Keyring,myKey=dataKey()!;
 srv.s.docs.set('months/2026-02',{payload:await sealedDoc(myKey,'months','2026-02',{renda:3}),month_key:'2026-02',updated_at:'2026-02-02T00:00:00Z'});
 // Keyring apagado da conta: com cópia local, oferece restaurar (sem criar nada).
 delete srv.s.metadata.valorum_keyring;await unlock(device.email,'senha-1',device);
 assert.deepEqual(await resolveKeyringAtLogin(srv.client,srv.listDocs,srv.user(),'senha-1'),{kind:'restore',reason:'missing'});
 const calls=srv.s.calls.length;
 // Se houver documento cifrado com outra chave, restaurar é recusado.
 srv.s.docs.set('months/2026-05',{payload:await sealedDoc(await generateDataKey(),'months','2026-05',{renda:4}),month_key:'2026-05',updated_at:'2026-05-02T00:00:00Z'});
 await assert.rejects(restoreLocalKeyring(srv.client,srv.listDocs,srv.user(),'senha-1'),/não abre todos os dados/);
 assert.equal(srv.s.calls.length,calls);
 srv.s.docs.delete('months/2026-05');
 await restoreLocalKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 assert.equal(srv.s.metadata.valorum_keyring.check.ct,mine.check.ct);assert.ok(await keyMatchesCheck(dataKey()!,USER,mine));
 // Adotar a chave da conta: recusado se os dados da nuvem não abrem com ela.
 const swapped=await createKeyring(USER,'senha-1');srv.s.metadata.valorum_keyring=swapped.keyring;
 await unlock(device.email,'senha-1',device);
 await assert.rejects(adoptServerKeyring(srv.listDocs,srv.user(),'senha-1'),/não abre todos os dados/);
 assert.equal(dataKey(),undefined);
 // Se todos os dados cifrados abrem com a chave da conta (ex.: corrida na criação em que este aparelho nunca gravou), adotar é permitido.
 srv.s.docs.set('months/2026-02',{payload:await sealedDoc(swapped.dataKey,'months','2026-02',{renda:3}),month_key:'2026-02',updated_at:'2026-02-03T00:00:00Z'});
 await adoptServerKeyring(srv.listDocs,srv.user(),'senha-1');
 assert.ok(await keyMatchesCheck(dataKey()!,USER,swapped.keyring));
 assert.equal((await e2eeLocal()).keyring?.check.ct,swapped.keyring.check.ct);
});

// ======================= Troca de senha (M2/M3) =======================
await test('[M2] troca de senha pela função usada no PasswordPanel: senha e keyring no mesmo updateUser',async()=>{
 await freshDevice();const srv=fakeServer();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');await confirmRecoveryCode();
 const dek=dataKey()!,before=srv.s.calls.length,keyring0=srv.s.metadata.valorum_keyring;
 await changeAccountPassword(srv.client,'senha-1','senha-2');
 assert.equal(srv.s.calls.length,before+1,'um único updateUser');
 const last=srv.s.calls.at(-1);
 assert.equal(last.password,'senha-2');assert.ok(last.data.valorum_keyring);
 assert.ok(await keyMatchesCheck(await openWithPassword(srv.s.metadata.valorum_keyring,USER,'senha-2'),USER,keyring0));
 assert.equal(dataKey(),dek,'DEK continua em memória após a troca');
 assert.equal((await e2eeLocal()).keyring?.pw.wrapped,srv.s.metadata.valorum_keyring.pw.wrapped,'cópia local atualizada');
 await assert.rejects(changeAccountPassword(srv.client,'senha-errada','senha-3'),/senha atual/);
 const none=fakeServer();assert.equal(await prepareKeyringForPasswordChange(none.user(),'senha-2','senha-3'),undefined);
});

await test('[M3] keyring que não abre com a senha atual: mensagem indica o código de recuperação',async()=>{
 await freshDevice();const srv=fakeServer();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 // Senha redefinida por e-mail e a pessoa escolheu "Continuar sem sincronizar": a cópia pw segue na senha antiga.
 srv.s.password='senha-9';
 await assert.rejects(changeAccountPassword(srv.client,'senha-9','senha-8'),(e:unknown)=>e instanceof Error&&e.message===flow.LOCKED_FOR_CHANGE&&/código de recuperação/.test(e.message)&&!/Saia e entre de novo para atualizá-la/.test(e.message));
});

// ======================= Sincronização =======================
await test('sincronização envia payload cifrado (com revisão) e decifra a resposta',async()=>{
 await freshDevice();const srv=fakeServer();srv.install();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 await edit('months',{...secret,updated_at:undefined});
 await syncOne((await allEntries()).find(e=>e.key==='months/2026-03')!);
 assert.equal(srv.s.writes.length,1);
 const record=srv.s.writes[0].record;
 assert.deepEqual(Object.keys(record).sort(),['kind','month_key','payload','updated_at','user_id']);
 assert.equal(record.month_key,'2026-03');assert.equal(record.kind,'months');
 assert.ok(isEncryptedDocument(record.payload));
 assert.ok(!JSON.stringify(record).includes('aluguel-secreto'));assert.ok(!JSON.stringify(record).includes('6600'));
 const inner=await decryptDocument(dataKey()!,USER,'months','2026-03',record.payload) as any;
 assert.equal(inner.rev,1);assert.deepEqual(inner.row.data,secret.data);
 const entry=(await allEntries()).find(e=>e.key==='months/2026-03')!;
 assert.equal(entry.dirty,false);assert.deepEqual(entry.row.data,secret.data);
 const rows=await request('months','month_key=eq.2026-03&select=*');
 assert.deepEqual(rows[0].data,secret.data);assert.equal(isLegacyRow(rows[0]),false);
 assert.equal((await e2eeLocal()).seen?.['months/2026-03'],1);
 // Servidor movendo a linha para outro mês: a AAD não confere e a leitura falha.
 globalThis.fetch=async()=>Response.json([{payload:record.payload,month_key:'2026-04',updated_at:record.updated_at}]);
 await assert.rejects(request('months','select=*'),/decifrar/);
});

await test('sem a chave aberta não envia nada (ex.: acesso offline)',async()=>{
 await freshDevice();
 assert.equal(dataKey(),undefined);
 let calls=0;globalThis.fetch=async()=>{calls++;return Response.json([]);};
 await assert.rejects(request('months','select=*','POST',{month_key:'2026-05',data:{}}),/chave de criptografia/);
 assert.equal(calls,0);
});

await test('[C1] registro legado em claro é migrado dentro da janela e a janela se fecha em seguida',async()=>{
 await freshDevice();const srv=fakeServer();srv.install();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 const dek=dataKey()!;
 const legacy:Row={month_key:'2025-12',year:2025,data:{renda:1234,nota:'legado-claro'},updated_at:'2025-12-31T00:00:00Z'};
 srv.s.docs.set('months/2025-12',{payload:legacy,month_key:'2025-12',updated_at:legacy.updated_at!});
 await synchronize();
 const patches=srv.s.writes.filter(w=>w.method==='PATCH');
 assert.equal(patches.length,1);
 assert.match(patches[0].url,/updated_at=eq\.2025-12-31T00%3A00%3A00Z/);
 assert.ok(isEncryptedDocument(patches[0].record.payload));
 assert.ok(!JSON.stringify(patches[0].record).includes('legado-claro'));
 const stored=srv.s.docs.get('months/2025-12')!;
 assert.deepEqual(((await decryptDocument(dek,USER,'months','2025-12',stored.payload)) as any).row.data,legacy.data);
 const local=(await allEntries()).find(e=>e.key==='months/2025-12')!;
 assert.deepEqual(local.row.data,legacy.data);assert.equal(local.dirty,false);assert.equal(local.row.updated_at,stored.updated_at);
 // Sem linhas legadas pendentes: marca local e estado da conta fecham a janela.
 assert.equal((await e2eeLocal()).migrationDone,true);
 assert.equal(await openMigrationState(dek,USER,srv.s.metadata.valorum_e2ee_state),false);
 assert.equal(legacyAllowed(),false);
 await synchronize();assert.equal(srv.s.writes.filter(w=>w.method==='PATCH').length,1,'já cifrado, nenhuma regravação');
});

await test('[C1] texto claro depois da migração é recusado, sem gravação local nem remota',async()=>{
 await freshDevice();const srv=fakeServer();srv.install();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');await confirmRecoveryCode();
 await synchronize(); // conta nova, sem legado: janela fecha
 assert.equal((await e2eeLocal()).migrationDone,true);
 srv.s.docs.set('months/2026-07',{payload:{month_key:'2026-07',data:{renda:999999,nota:'injetado'}},month_key:'2026-07',updated_at:'2026-07-01T00:00:00Z'});
 await edit('months',{month_key:'2026-08',data:{renda:1}}); // mês novo pendente: não pode ir antes da recusa
 const before=JSON.stringify(await allEntries());srv.s.writes.length=0;
 await assert.rejects(synchronize(),/texto claro.*fora da janela de migração \(months\/2026-07\).*nada foi gravado/);
 assert.equal(srv.s.writes.length,0,'nenhum POST/PATCH');
 assert.equal(JSON.stringify(await allEntries()),before,'cofre local inalterado');
 assert.ok(!JSON.stringify(await allEntries()).includes('injetado'));
});

await test('[C1] janela fechada só pela conta (estado ausente) ou só pela marca local também recusa',async()=>{
 // Estado da conta apagado: conta como fechado.
 await freshDevice();let srv=fakeServer();srv.install();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 delete srv.s.metadata.valorum_e2ee_state;
 srv.s.docs.set('months/2026-07',{payload:{month_key:'2026-07',data:{renda:5}},month_key:'2026-07',updated_at:'2026-07-01T00:00:00Z'});
 await assert.rejects(synchronize(),/fora da janela/);assert.equal(srv.s.writes.length,0);
 // Estado da conta aberto (ex.: repetido pelo servidor), mas este aparelho já concluiu a migração.
 await freshDevice();srv=fakeServer();srv.install();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 await updateE2eeLocal(l=>({...l,migrationDone:true}));
 srv.s.docs.set('months/2026-07',{payload:{month_key:'2026-07',data:{renda:5}},month_key:'2026-07',updated_at:'2026-07-01T00:00:00Z'});
 await assert.rejects(synchronize(),/fora da janela/);assert.equal(srv.s.writes.length,0);
});

await test('[C1] dentro da janela, texto claro num mês já visto cifrado é recusado',async()=>{
 await freshDevice();const srv=fakeServer();srv.install();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 assert.equal(legacyAllowed(),true);
 await request('months','select=*','POST',{month_key:'2026-03',data:{renda:10},updated_at:'2026-03-01T00:00:00Z'});
 assert.equal((await e2eeLocal()).seen?.['months/2026-03'],1);
 srv.s.docs.set('months/2026-03',{payload:{month_key:'2026-03',data:{renda:999}},month_key:'2026-03',updated_at:'2026-03-02T00:00:00Z'});
 const before=JSON.stringify(await allEntries());srv.s.writes.length=0;
 await assert.rejects(synchronize(),/texto claro.*já conhecia cifrado \(months\/2026-03\)/);
 assert.equal(srv.s.writes.length,0);assert.equal(JSON.stringify(await allEntries()),before);
});

await test('[M1] versão cifrada mais antiga devolvida pelo servidor (rollback) é recusada',async()=>{
 await freshDevice();const srv=fakeServer();srv.install();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 await edit('months',{month_key:'2026-10',data:{renda:1}});await synchronize();
 const old=structuredClone(srv.s.docs.get('months/2026-10')!);
 await edit('months',{month_key:'2026-10',data:{renda:2}});await synchronize();
 const current=srv.s.docs.get('months/2026-10')!;
 assert.equal(((await decryptDocument(dataKey()!,USER,'months','2026-10',current.payload)) as any).rev,2);
 srv.s.docs.set('months/2026-10',{...old,updated_at:'2099-01-01T00:00:00Z'}); // ciphertext antigo, válido para a AAD
 const before=JSON.stringify(await allEntries());srv.s.writes.length=0;
 await assert.rejects(synchronize(),/versão mais antiga.*revisão 1.*já viu a 2/);
 assert.equal(srv.s.writes.length,0);assert.equal(JSON.stringify(await allEntries()),before);
});

await test('[I1] keyring trocado depois do login: synchronize para antes de qualquer POST/PATCH',async()=>{
 await freshDevice();const srv=fakeServer();srv.install();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 await edit('months',{month_key:'2026-09',data:{renda:5}});
 // Outro aparelho (ou quem tem a sessão) grava outro keyring depois da releitura deste aparelho.
 srv.s.metadata.valorum_keyring=(await createKeyring(USER,'senha-1')).keyring;
 await assert.rejects(synchronize(),/mudou.*Nada foi sincronizado/);
 assert.equal(srv.s.writes.length,0,'nenhum POST/PATCH');
 delete srv.s.metadata.valorum_keyring;
 await assert.rejects(synchronize(),/não foi encontrada na sua conta/);assert.equal(srv.s.writes.length,0);
 supabase.auth.getUser=async()=>{throw TypeError('offline');};
 await assert.rejects(synchronize(),/Não foi possível conferir a chave/);assert.equal(srv.s.writes.length,0);
});

await test('falha ao decifrar registro cifrado interrompe a sincronização sem sobrescrever',async()=>{
 await freshDevice();const srv=fakeServer();srv.install();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 const dek=dataKey()!;
 await edit('months',{month_key:'2026-11',data:{renda:9}}); // pendente: não pode ser enviado antes da falha
 const before=JSON.stringify(await allEntries());
 const sealed=await sealedDoc(dek,'months','2025-12',{renda:1});
 srv.s.docs.set('months/2025-12',{payload:{...sealed,ct:flip(sealed.ct)},month_key:'2025-12',updated_at:'2026-01-01T00:00:00Z'});
 await assert.rejects(synchronize(),/decifrar/);
 assert.equal(srv.s.writes.length,0);assert.equal(JSON.stringify(await allEntries()),before);
 // Documento de outra chave (ex.: keyring recriado em outro lugar) também é erro explícito, antes de gravar o mês novo.
 srv.s.docs.set('months/2025-12',{payload:await sealedDoc(await generateDataKey(),'months','2025-12',{renda:1}),month_key:'2025-12',updated_at:'2026-01-01T00:00:00Z'});
 await assert.rejects(synchronize(),/decifrar/);
 assert.equal(srv.s.writes.length,0);assert.equal(JSON.stringify(await allEntries()),before);
});

await test('conteúdo cifrado fora do formato {rev,row} é recusado',async()=>{
 await freshDevice();const srv=fakeServer();srv.install();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 srv.s.docs.set('months/2026-06',{payload:await encryptDocument(dataKey()!,USER,'months','2026-06',{month_key:'2026-06',data:{}}),month_key:'2026-06',updated_at:'2026-06-01T00:00:00Z'});
 await assert.rejects(synchronize(),/conteúdo inválido \(months\/2026-06\)/);assert.equal(srv.s.writes.length,0);
});

// ======================= T-0013: ajustes N1-N4 do parecer da rodada 2 =======================
await test('[N1] conta sem keyring e com documento cifrado: login liberado sem sincronizar, nada criado',async()=>{
 await freshDevice();const srv=fakeServer();srv.install();
 srv.s.docs.set('months/2026-01',{payload:await sealedDoc(await generateDataKey(),'months','2026-01',{renda:1}),month_key:'2026-01',updated_at:'2026-01-02T00:00:00Z'});
 const outcome:any=await resolveKeyringAtLogin(srv.client,srv.listDocs,srv.user(),'senha-1');
 assert.equal(outcome.kind,'blocked');assert.equal(outcome.reason,'encrypted');
 assert.equal(outcome.message,(flow as any).BLOCKED_ENCRYPTED);
 assert.match(outcome.message,/Continuar sem sincronizar/);assert.match(outcome.message,/código de recuperação/);assert.match(outcome.message,/outro aparelho/);
 assert.equal(srv.s.calls.length,0,'nenhum updateUser (nenhuma chave nova)');
 assert.equal(dataKey(),undefined);assert.equal((await e2eeLocal()).keyring,undefined);
 // Uso local continua; a sincronização fica desativada (nada vai para a nuvem).
 await edit('months',{month_key:'2026-12',data:{renda:2}});
 await assert.rejects(synchronize(),/não está aberta/);assert.equal(srv.s.writes.length,0);
});

await test('[N1] falha ao listar a nuvem: login liberado sem sincronizar; ao tentar de novo com a nuvem ok, cria a chave',async()=>{
 await freshDevice();const srv=fakeServer();srv.s.failList=true;
 const outcome:any=await resolveKeyringAtLogin(srv.client,srv.listDocs,srv.user(),'senha-1');
 assert.equal(outcome.kind,'blocked');assert.equal(outcome.reason,'unverified');
 assert.equal(outcome.message,(flow as any).BLOCKED_UNVERIFIED);assert.match(outcome.message,/Continuar sem sincronizar/);
 assert.equal(srv.s.calls.length,0);assert.equal(dataKey(),undefined);
 srv.s.failList=false;
 assert.equal((await resolveKeyringAtLogin(srv.client,srv.listDocs,srv.user(),'senha-1')).kind,'show');
});

await test('[N1] tela de bloqueio oferece "Continuar sem sincronizar" e "Tentar de novo"',async()=>{
 const panel:any=await import('../src/auth/KeyringPanel');
 assert.equal(typeof panel.KeyringBlockedPrompt,'function','componente KeyringBlockedPrompt existe');
 const html=renderToStaticMarkup(createElement(panel.KeyringBlockedPrompt,{message:(flow as any).BLOCKED_ENCRYPTED,onRetry:async()=>{},onSkip:()=>{}}));
 assert.match(html,/Continuar sem sincronizar/);assert.match(html,/Tentar de novo/);assert.match(html,/código de recuperação/);
});

await test('[N2] restaurar a chave num aparelho que nunca sincronizou não reabre a janela de migração se a nuvem já está toda cifrada',async()=>{
 const device=await freshDevice();const srv=fakeServer();
 srv.s.failUpdate=true; // a criação não chega à conta: o aparelho fica com a cópia local e sem migrationDone
 await assert.rejects(establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1'),(e:unknown)=>e instanceof Error&&e.message===flow.SAVE_ERROR);
 const myKey=await openWithPassword((await e2eeLocal()).keyring!,USER,'senha-1');srv.s.failUpdate=false;
 assert.notEqual((await e2eeLocal()).migrationDone,true,'este aparelho nunca concluiu uma sincronização');
 // A nuvem só tem documentos cifrados (abertos pela chave deste aparelho) e a conta perdeu keyring e estado.
 srv.s.docs.set('months/2026-02',{payload:await sealedDoc(myKey,'months','2026-02',{renda:3}),month_key:'2026-02',updated_at:'2026-02-02T00:00:00Z'});
 await unlock(device.email,'senha-1',device);
 assert.deepEqual(await resolveKeyringAtLogin(srv.client,srv.listDocs,srv.user(),'senha-1'),{kind:'restore',reason:'missing'});
 await restoreLocalKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');
 assert.equal(await openMigrationState(dataKey()!,USER,srv.s.metadata.valorum_e2ee_state),false,'estado gravado com a janela FECHADA');
 assert.equal(legacyAllowed(),false);
 // Com uma linha ainda em texto claro na nuvem, a janela continua aberta (migração não terminou).
 const device2=await freshDevice();const srv2=fakeServer();srv2.s.failUpdate=true;
 await assert.rejects(establishKeyring(srv2.client,srv2.listDocs,srv2.user(),'senha-1'));
 const key2=await openWithPassword((await e2eeLocal()).keyring!,USER,'senha-1');srv2.s.failUpdate=false;
 srv2.s.docs.set('months/2026-02',{payload:await sealedDoc(key2,'months','2026-02',{renda:3}),month_key:'2026-02',updated_at:'2026-02-02T00:00:00Z'});
 srv2.s.docs.set('months/2026-03',{payload:{month_key:'2026-03',data:{renda:4}},month_key:'2026-03',updated_at:'2026-03-02T00:00:00Z'});
 await unlock(device2.email,'senha-1',device2);
 await restoreLocalKeyring(srv2.client,srv2.listDocs,srv2.user(),'senha-1');
 assert.equal(await openMigrationState(dataKey()!,USER,srv2.s.metadata.valorum_e2ee_state),true,'ainda há linha legada: janela aberta');
});

await test('[N3] mês apagado e recriado com rev 1: sincronização para e indica a reconciliação; aceitar só esse mês destrava',async()=>{
 await freshDevice();const srv=fakeServer();srv.install();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');await confirmRecoveryCode();
 for(const renda of [1,2]){await edit('months',{month_key:'2026-08',data:{renda}});await edit('months',{month_key:'2026-09',data:{renda}});await synchronize();}
 assert.equal((await e2eeLocal()).seen?.['months/2026-08'],2);assert.equal((await e2eeLocal()).seen?.['months/2026-09'],2);
 // Um admin apaga 2026-08 e outro aparelho (que nunca viu esse mês) o recria com rev 1, com a mesma chave da conta.
 srv.s.docs.set('months/2026-08',{payload:await sealedDoc(dataKey()!,'months','2026-08',{renda:9}),month_key:'2026-08',updated_at:'2026-12-01T00:00:00Z'});
 srv.s.writes.length=0;const before=JSON.stringify(await allEntries());
 let rb:any;
 await assert.rejects(synchronize(),(e:unknown)=>{rb=e;return e instanceof RevisionRollback&&e.monthKey==='2026-08'&&e.rev===1&&e.known===2&&e.remoteUpdatedAt==='2026-12-01T00:00:00Z'&&/manter a versão deste aparelho/.test(e.message)&&/nada foi sobrescrito/.test(e.message);});
 assert.equal(srv.s.writes.length,0);assert.equal(JSON.stringify(await allEntries()),before);
 // T-0018: a reconciliação passou a ser a tela do app; aceitar a nuvem não grava nada na nuvem e só mexe nesse mês.
 await acceptCloudMonth(rb,'2026-08');
 assert.equal(srv.s.writes.length,0);assert.equal((await e2eeLocal()).seen?.['months/2026-09'],2);
 await synchronize();
 assert.equal((await e2eeLocal()).seen?.['months/2026-08'],1,'volta a proteger a partir da versão recriada');
 assert.deepEqual((await allEntries()).find(e=>e.key==='months/2026-08')!.row.data,{renda:9});
 // Os outros meses continuam protegidos contra rollback.
 const sep=srv.s.docs.get('months/2026-09')!;
 srv.s.docs.set('months/2026-09',{...structuredClone(sep),payload:await sealedDoc(dataKey()!,'months','2026-09',{renda:0},1),updated_at:'2099-01-01T00:00:00Z'});
 await assert.rejects(synchronize(),(e:unknown)=>e instanceof RevisionRollback&&e.monthKey==='2026-09');
});

await test('[N4] tela do código de recuperação diz que a mesma senha do login protege a chave e passa pelo serviço de login',async()=>{
 const panel:any=await import('../src/auth/KeyringPanel');
 const note:string=panel.KEY_PASSWORD_NOTE;
 assert.match(note,/mesma senha que você usa para entrar na conta/);assert.match(note,/passa pelo nosso serviço de login/);
 assert.doesNotMatch(note,/não consegue/,'não promete que a Valorum não consegue ler');
 const html=renderToStaticMarkup(createElement(panel.RecoveryCodeNotice,{code:'ABCD-EFGH-JKMN-PQRS-TVWX-YZ01',onDone:()=>{}}));
 assert.ok(html.includes(note),'texto exibido na tela do código');
});

// ======================= T-0018: M-A, M-B (reconciliação no app), M-C =======================
await test('[M-A] "Tentar de novo" relê o usuário: a chave criada por outro aparelho enquanto a tela estava aberta é aberta, não sobrescrita',async()=>{
 const gate=await import('../src/auth/keyringGate');
 const scenario=async()=>{
  await freshDevice();const srv=fakeServer();srv.s.failList=true;
  const stale=srv.user(); // usuário lido no login: ainda sem keyring
  const outcome:any=await resolveKeyringAtLogin(srv.client,srv.listDocs,stale,'senha-1');
  assert.equal(outcome.kind,'blocked');assert.equal(outcome.reason,'unverified');
  // Outro aparelho cria a chave da conta (ainda sem nenhum documento) enquanto a tela está aberta.
  const other=await createKeyring(USER,'senha-1');
  srv.s.metadata={valorum_keyring:other.keyring,valorum_e2ee_state:await sealMigrationState(other.dataKey,USER,true)};
  srv.s.failList=false;srv.s.calls.length=0;
  const step=async(user:any)=>(await resolveKeyringAtLogin(srv.client,srv.listDocs,user,'senha-1')).kind!=='ready';
  return {srv,stale,other,step};
 };
 // Controle: com o usuário antigo (comportamento anterior), este aparelho grava outra chave por cima.
 {const {srv,stale,other,step}=await scenario();
  assert.equal(await step(stale),true,'cria chave nova e mostra o código');
  assert.ok(srv.s.calls.some(c=>c.data?.valorum_keyring),'gravou um keyring');
  assert.notEqual(srv.s.metadata.valorum_keyring.check.ct,other.keyring.check.ct,'a chave do outro aparelho foi substituída');}
 // Correção: retryBlockedKeyStep relê o usuário (getUser) e abre a chave existente.
 {const {srv,other,step}=await scenario();
  let reads=0;const client={auth:{getUser:async()=>{reads++;return srv.client.auth.getUser();}}};
  let finished=0;
  await gate.retryBlockedKeyStep(client,USER,step,()=>{finished++;});
  assert.equal(reads,1,'releu o usuário uma vez');assert.equal(finished,1,'chave pronta: app liberado');
  assert.equal(srv.s.calls.filter(c=>c.data?.valorum_keyring).length,0,'nenhum keyring gravado');
  assert.equal(srv.s.metadata.valorum_keyring.check.ct,other.keyring.check.ct,'a chave do outro aparelho continua na conta');
  assert.ok(await keyMatchesCheck(dataKey()!,USER,other.keyring),'a DEK em memória é a da conta');}
 // Usuário diferente ou falha ao reler: nada é feito.
 {let called=0;const step=async()=>{called++;return false;};
  await assert.rejects(gate.retryBlockedKeyStep({auth:{getUser:async()=>({data:{user:{id:'outro'}},error:null})}},USER,step,()=>{}),(e:unknown)=>e instanceof Error&&e.message===gate.RETRY_USER_ERROR);
  await assert.rejects(gate.retryBlockedKeyStep({auth:{getUser:async()=>{throw TypeError('offline');}}},USER,step,()=>{}),(e:unknown)=>e instanceof Error&&e.message===gate.RETRY_USER_ERROR);
  await assert.rejects(gate.retryBlockedKeyStep({auth:{getUser:async()=>({data:{user:null},error:Error('sessão')})}},USER,step,()=>{}),(e:unknown)=>e instanceof Error&&e.message===gate.RETRY_USER_ERROR);
  assert.equal(called,0,'a etapa de chave não roda sem usuário conferido');}
});

/** Conta com 2026-08 em rev 2 (renda 2) neste aparelho; depois a nuvem devolve rev 1 (renda 9) com a chave da conta. */
async function rollbackScenario(){
 await freshDevice();const srv=fakeServer();srv.install();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');await confirmRecoveryCode();
 for(const renda of [1,2]){await edit('months',{month_key:'2026-08',data:{renda}});await edit('months',{month_key:'2026-09',data:{renda}});await synchronize();}
 srv.s.docs.set('months/2026-08',{payload:await sealedDoc(dataKey()!,'months','2026-08',{renda:9}),month_key:'2026-08',updated_at:'2026-12-01T00:00:00Z'});
 srv.s.writes.length=0;
 let rb:any;await assert.rejects(synchronize(),(e:unknown)=>{rb=e;return e instanceof RevisionRollback;});
 assert.equal(rb.monthKey,'2026-08');assert.equal(rb.rev,1);assert.equal(rb.known,2);
 return {srv,rb};
}
const snapshot=async()=>JSON.stringify({entries:await allEntries(),history:await allHistory(),seen:(await e2eeLocal()).seen});

await test('[M-B] padrão "Manter a versão deste aparelho": regrava cifrado com rev = known+1 e nunca aceita o rollback',async()=>{
 const {srv,rb}=await rollbackScenario();
 const historyBefore=(await allHistory()).length;
 await keepDeviceMonth(rb);
 assert.equal(srv.s.writes.length,1);assert.equal(srv.s.writes[0].method,'PATCH');
 assert.match(srv.s.writes[0].url,/updated_at=eq\.2026-12-01T00%3A00%3A00Z/,'guarda: troca só a linha que gerou o aviso');
 const stored=srv.s.docs.get('months/2026-08')!;
 assert.ok(isEncryptedDocument(stored.payload),'gravado cifrado');assert.ok(!JSON.stringify(stored.payload).includes('renda'));
 const opened:any=await decryptDocument(dataKey()!,USER,'months','2026-08',stored.payload);
 assert.equal(opened.rev,3,'rev = known + 1');assert.deepEqual(opened.row.data,{renda:2},'valor deste aparelho');
 assert.equal((await e2eeLocal()).seen?.['months/2026-08'],3);
 const entry=(await allEntries()).find(e=>e.key==='months/2026-08')!;
 assert.deepEqual(entry.row.data,{renda:2});assert.equal(entry.dirty,false);
 assert.equal((await allHistory()).length,historyBefore,'nada substituído neste aparelho');
 await synchronize();assert.deepEqual((await allEntries()).find(e=>e.key==='months/2026-08')!.row.data,{renda:2});
 // O rollback antigo continua recusado depois.
 srv.s.docs.set('months/2026-08',{payload:await sealedDoc(dataKey()!,'months','2026-08',{renda:9}),month_key:'2026-08',updated_at:'2026-12-02T00:00:00Z'});
 await assert.rejects(synchronize(),(e:unknown)=>e instanceof RevisionRollback&&e.known===3);
});

await test('[M-B] "Manter" não grava se a nuvem mudou depois do aviso',async()=>{
 const {srv,rb}=await rollbackScenario();
 const changed={payload:await sealedDoc(dataKey()!,'months','2026-08',{renda:7}),month_key:'2026-08',updated_at:'2026-12-05T00:00:00Z'};
 srv.s.docs.set('months/2026-08',changed);
 const before=await snapshot();
 await assert.rejects(keepDeviceMonth(rb),(e:unknown)=>e instanceof Error&&e.message===RECONCILE_CHANGED);
 assert.deepEqual(srv.s.docs.get('months/2026-08'),changed,'nuvem intacta');assert.equal(await snapshot(),before,'aparelho intacto');
});

await test('[M-B] "Aceitar a versão da nuvem": confirmação errada não muda nada',async()=>{
 const {srv,rb}=await rollbackScenario();
 const before=await snapshot();
 for(const typed of ['','2026-8','2026-09','08/2026','2026-08x'])
  await assert.rejects(acceptCloudMonth(rb,typed),(e:unknown)=>e instanceof Error&&e.message===RECONCILE_CONFIRM_ERROR);
 assert.equal(srv.s.writes.length,0);assert.equal(await snapshot(),before);
 await assert.rejects(synchronize(),(e:unknown)=>e instanceof RevisionRollback,'continua protegido');
});

await test('[M-B] "Aceitar a versão da nuvem" com o mês digitado: marca o conflito no histórico e troca o mês, sem gravar na nuvem',async()=>{
 const {srv,rb}=await rollbackScenario();
 await acceptCloudMonth(rb,' 2026-08 ');
 assert.equal(srv.s.writes.length,0,'nada gravado na nuvem');
 const entry=(await allEntries()).find(e=>e.key==='months/2026-08')!;
 assert.deepEqual(entry.row.data,{renda:9});assert.equal(entry.dirty,false);
 const mark=(await allHistory()).at(-1)!;
 assert.equal(mark.key,'months/2026-08');assert.match(mark.reason,/Conflito de revisão: versão da nuvem aceita \(revisão 1; este aparelho já tinha visto a 2\)/);
 assert.deepEqual(mark.row.data,{renda:2},'versão deste aparelho guardada no histórico');
 assert.equal((await e2eeLocal()).seen?.['months/2026-08'],1);assert.equal((await e2eeLocal()).seen?.['months/2026-09'],2);
 await synchronize();
});

await test('[M-B] "Aceitar" só aceita a versão exibida e só se ela abrir com a chave da conta',async()=>{
 const {srv,rb}=await rollbackScenario();
 // Versão trocada por uma cifrada com outra chave: recusada, nada muda.
 srv.s.docs.set('months/2026-08',{payload:await sealedDoc(await generateDataKey(),'months','2026-08',{renda:666}),month_key:'2026-08',updated_at:'2026-12-01T00:00:00Z'});
 const before=await snapshot();
 await assert.rejects(acceptCloudMonth(rb,'2026-08'),/decifrar/);
 assert.equal(await snapshot(),before);
 // Envelope adulterado (ct trocado) também.
 const good=await sealedDoc(dataKey()!,'months','2026-08',{renda:9});
 srv.s.docs.set('months/2026-08',{payload:{...good,ct:flip(good.ct)},month_key:'2026-08',updated_at:'2026-12-01T00:00:00Z'});
 await assert.rejects(acceptCloudMonth(rb,'2026-08'),/decifrar/);assert.equal(await snapshot(),before);
 // A nuvem tem a revisão 1, mas a tela mostrou a 0: não é a versão confirmada pela pessoa, recusada.
 srv.s.docs.set('months/2026-08',{payload:await sealedDoc(dataKey()!,'months','2026-08',{renda:5},1),month_key:'2026-08',updated_at:'2026-12-01T00:00:00Z'});
 const other=new RevisionRollback('months','2026-08',0,2,'2026-12-01T00:00:00Z');
 await assert.rejects(acceptCloudMonth(other,'2026-08'),(e:unknown)=>e instanceof Error&&e.message===RECONCILE_CHANGED);
 assert.equal(await snapshot(),before);assert.equal(srv.s.writes.length,0);
});

await test('[M-B] tela de reconciliação mostra mês, as duas revisões e as datas; "Manter" é a opção principal',async()=>{
 const {RevisionReconcilePrompt}:any=await import('../src/offline/RevisionReconcile');
 const html=renderToStaticMarkup(createElement(RevisionReconcilePrompt,{rollback:{table:'months',monthKey:'2026-06',rev:1,known:4,remoteUpdatedAt:'2026-12-01T10:00:00Z'},localChangedAt:'2026-11-20T08:00:00Z',onKeep:async()=>{},onAccept:async()=>{}}));
 assert.match(html,/2026-06/);assert.match(html,/Revisão na nuvem<\/dt><dd>1</);assert.match(html,/Revisão já vista neste aparelho<\/dt><dd>4</);
 assert.ok(html.includes(new Date('2026-12-01T10:00:00Z').toLocaleString('pt-BR')));assert.ok(html.includes(new Date('2026-11-20T08:00:00Z').toLocaleString('pt-BR')));
 assert.ok(html.indexOf('Manter a versão deste aparelho')<html.indexOf('Aceitar a versão da nuvem'),'manter vem primeiro');
 assert.match(html,/digite o mês \(2026-06\)/);
 assert.match(html,/<button type="button" class="offline-btn" disabled="">Aceitar a versão da nuvem<\/button>/,'aceitar começa desabilitado');
});

// ======================= T-0018 rodada 2: I-1 (linha devolvida amarrada ao mês pedido) e M-1 =======================
await test('[I-1] PoC 1: "Aceitar" 2026-08 com o servidor devolvendo a linha autêntica de 2026-09 é recusado e não rebaixa a proteção de 2026-09',async()=>{
 const {srv,rb}=await rollbackScenario();
 await edit('months',{month_key:'2026-09',data:{renda:555}}); // edição pendente em 2026-09
 const real=globalThis.fetch;
 globalThis.fetch=(async(input:any,options?:any)=>{const p=new URL(String(input)).searchParams;
  if((options?.method??'GET')==='GET'&&p.get('month_key')==='eq.2026-08')return Response.json([srv.s.docs.get('months/2026-09')]);
  return real(input,options);}) as any;
 try{
  const before=await snapshot();
  await assert.rejects(acceptCloudMonth(rb,'2026-08'),/outro mês/);
  assert.equal((await e2eeLocal()).seen?.['months/2026-09'],2,'proteção de 2026-09 intacta');
  assert.equal(await snapshot(),before,'nada mudou neste aparelho');
  assert.deepEqual((await allEntries()).find(e=>e.key==='months/2026-09')!.row.data,{renda:555},'edição pendente preservada');
 }finally{globalThis.fetch=real;}
});

await test('[I-1] PoC 2: "Manter" 2026-08 com a resposta do PATCH trazendo a linha de 2026-09 é recusado e não sobrescreve o mês local',async()=>{
 const {srv,rb}=await rollbackScenario();
 const real=globalThis.fetch;
 globalThis.fetch=(async(input:any,options?:any)=>{const r=await real(input,options);
  if(options?.method==='PATCH')return Response.json([srv.s.docs.get('months/2026-09')]);return r;}) as any;
 try{
  const before=await snapshot();
  await assert.rejects(keepDeviceMonth(rb),/outro mês/);
  const entry=(await allEntries()).find(e=>e.key==='months/2026-08')!;
  assert.equal(entry.row.month_key,'2026-08');assert.deepEqual(entry.row.data,{renda:2},'versão local de 2026-08 preservada');
  assert.equal(await snapshot(),before,'nada mudou neste aparelho');
 }finally{globalThis.fetch=real;}
});

await test('[I-1] sincronização comum também recusa linha de outro mês na resposta de uma consulta por mês (syncOne)',async()=>{
 await freshDevice();const srv=fakeServer();srv.install();
 await establishKeyring(srv.client,srv.listDocs,srv.user(),'senha-1');await confirmRecoveryCode();
 await edit('months',{month_key:'2026-04',data:{renda:1}});await edit('months',{month_key:'2026-05',data:{renda:1}});await synchronize();
 await edit('months',{month_key:'2026-04',data:{renda:3}});
 const real=globalThis.fetch;
 globalThis.fetch=(async(input:any,options?:any)=>{const p=new URL(String(input)).searchParams;
  if((options?.method??'GET')==='GET'&&p.get('month_key')==='eq.2026-04')return Response.json([srv.s.docs.get('months/2026-05')]);
  return real(input,options);}) as any;
 try{
  const entry=(await allEntries()).find(e=>e.key==='months/2026-04')!;
  srv.s.writes.length=0;const before=await snapshot();
  await assert.rejects(syncOne(entry),/outro mês/);
  assert.equal(srv.s.writes.length,0);assert.equal(await snapshot(),before);
 }finally{globalThis.fetch=real;}
});

await test('[M-1] "Aceitar" registra no histórico um conflito pendente do mês, além da versão local',async()=>{
 const {rb}=await rollbackScenario();
 await change('months/2026-08',e=>e?{...e,conflict:{month_key:'2026-08',data:{renda:77}}}:e);
 await acceptCloudMonth(rb,'2026-08');
 const hist=(await allHistory()).filter(h=>h.key==='months/2026-08').slice(-2);
 assert.match(hist[0].reason,/Conflito pendente descartado/);assert.deepEqual(hist[0].row.data,{renda:77});
 assert.match(hist[1].reason,/Conflito de revisão/);assert.deepEqual(hist[1].row.data,{renda:2});
 // acceptCloudVersion confere a chave esperada.
 await assert.rejects(acceptCloudVersion('months',{month_key:'2026-09',data:{}},1,'x','months/2026-08'),/outro mês/);
});

export type {Keyring};
