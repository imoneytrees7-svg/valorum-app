// T-0018 (M-C, M-A, M-B): testes de clique com jsdom (já instalado; mesmo padrão de tests/ui.test.tsx).
// Renderiza o AccessGate real e o App real. Sem rede: o cliente Supabase e o fetch são simulados.
import 'fake-indexeddb/auto';
import {JSDOM} from 'jsdom';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://127.0.0.1:47832'});
Object.assign(globalThis,{window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
let online=false;
Object.defineProperty(dom.window.navigator,'onLine',{get:()=>online,configurable:true});
Object.defineProperty(dom.window.HTMLElement.prototype,'scrollIntoView',{value:()=>{}});
// Trava com fila, como a do navegador: sem ela, duas gravações do cofre se atropelam.
const lockQueue=new Map<string,Promise<unknown>>();
Object.defineProperty(dom.window.navigator,'locks',{value:{request:(name:string,...args:any[])=>{const run=(lockQueue.get(name)??Promise.resolve()).catch(()=>{}).then(()=>args.at(-1)());lockQueue.set(name,run);return run;}}});
const {act}=await import('react');
const {createRoot}=await import('react-dom/client');
const {supabase}=await import('../src/lib/supabaseClient');
const {createKeyring,sealMigrationState}=await import('../src/crypto/keyring');
const {encryptDocument,decryptDocument}=await import('../src/crypto/docCrypto');
const {dataKey,updateE2eeLocal,e2eeLocal}=await import('../src/auth/vault');
const {edit}=await import('../src/offline/store');
const {default:AccessGate}=await import('../src/auth/AccessGate');
const {default:App}=await import('../src/App');
const {RevisionReconcilePrompt}=await import('../src/offline/RevisionReconcile');

const USER='gate-user',EMAIL='gate@example.test',PASSWORD='senha-1';
const profile={user_id:USER,email:EMAIL,username:'gate',role:'member',enabled:true,registration_source:'invitation',access_type:'invitation'};
// Servidor simulado: Auth (getUser conta as leituras), perfil e valorum_documents (GET/PATCH com guarda de updated_at).
const srv={metadata:{} as Record<string,any>,getUserCalls:0,keyringWrites:0,docs:new Map<string,{payload:any;month_key:string;updated_at:string}>(),writes:[] as string[]};
const user=()=>({id:USER,email:EMAIL,email_confirmed_at:'2026-01-01T00:00:00Z',user_metadata:structuredClone(srv.metadata)});
Object.assign(supabase.auth,{
 signInWithPassword:async({password}:{password:string})=>password===PASSWORD?{data:{user:user(),session:{}},error:null}:{data:{user:null},error:Error('senha errada')},
 getUser:async()=>{srv.getUserCalls++;return {data:{user:user()},error:null};},
 getSession:async()=>({data:{session:{access_token:'t',user:{id:USER}}},error:null}),
 updateUser:async(attrs:{data?:Record<string,unknown>})=>{if(attrs.data?.valorum_keyring)srv.keyringWrites++;if(attrs.data)srv.metadata={...srv.metadata,...attrs.data};return {data:{user:user()},error:null};},
});
(supabase as any).from=()=>{const q:any={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:profile,error:null})};return q;};
globalThis.fetch=(async(input:any,options?:any)=>{
 const url=new URL(String(input)),p=url.searchParams,method=options?.method??'GET';
 if(!url.pathname.endsWith('/valorum_documents'))throw Error('rede inesperada: '+url.pathname);
 const kind=p.get('kind')?.slice(3),month=p.get('month_key')?.slice(3),guard=p.get('updated_at')?.slice(3);
 if(method==='GET')return Response.json([...srv.docs.entries()].filter(([k])=>(!kind||k.startsWith(kind+'/'))&&(!month||k===kind+'/'+month)).map(([k,v])=>({kind:k.split('/')[0],...v})));
 srv.writes.push(method+' '+url.search);
 const record=JSON.parse(String(options.body)),key=kind+'/'+record.month_key,cur=srv.docs.get(key);
 if(method==='PATCH'){if(!cur||(guard!==undefined&&cur.updated_at!==guard))return Response.json([]);const next={payload:record.payload,month_key:record.month_key,updated_at:record.updated_at};srv.docs.set(key,next);return Response.json([next]);}
 if(method==='POST'){const next={payload:record.payload,month_key:record.month_key,updated_at:record.updated_at};srv.docs.set(key,next);return Response.json([next]);}
 throw Error('método inesperado '+method);
}) as any;

const text=()=>document.body.textContent??'';
async function until(check:()=>boolean,what:string,ms=15000){const end=Date.now()+ms;while(!check()){if(Date.now()>end)assert.fail('esperando: '+what+' | tela: '+text().slice(0,300));await act(async()=>{await new Promise(r=>setTimeout(r,25));});}}
const findButton=(label:string)=>[...document.querySelectorAll('button')].find(x=>x.textContent?.trim().startsWith(label)) as HTMLButtonElement|undefined;
const button=(label:string)=>{const b=findButton(label);assert.ok(b,'botão '+label);return b!;};
const click=async(label:string)=>{await act(async()=>{button(label).click();});};
const type=async(input:HTMLInputElement,value:string)=>{await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value')!.set!.call(input,value);input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});};
const fakeEncrypted={valorum_e2ee:1,iv:'AAAAAAAAAAAAAAAA',ct:'AAAA'};
let root:ReturnType<typeof createRoot>|undefined;
async function mount(node:any){if(root)await act(async()=>{root!.unmount();});document.body.innerHTML='<div id="root"></div>';root=createRoot(document.getElementById('root')!);await act(async()=>{root!.render(node);});}
async function loginUntilBlocked(){
 await mount(<AccessGate/>);
 await type(document.querySelector('input[type=email]') as HTMLInputElement,EMAIL);
 await type(document.querySelector('input[autocomplete=current-password]') as HTMLInputElement,PASSWORD);
 await click('Entrar');
 await until(()=>text().includes('Sincronização indisponível nesta conta'),'tela de bloqueio');
}

await test('[M-C] tela de bloqueio: "Continuar sem sincronizar" libera o app sem chave e sem gravar na conta',async()=>{
 srv.docs.set('months/2026-01',{payload:fakeEncrypted,month_key:'2026-01',updated_at:'2026-01-02T00:00:00Z'});
 await loginUntilBlocked();
 await click('Continuar sem sincronizar');
 // Casca da paridade A: a barra de conta virou o cabeçalho do App (.v-header), com saudação e "Sair e bloquear".
 await until(()=>!!document.querySelector('.v-header'),'app liberado');
 assert.match(document.querySelector('.v-header')!.textContent??'',/gate\./);assert.ok(findButton('Sair e bloquear'));
 assert.ok(!text().includes('Sincronização indisponível nesta conta'));
 assert.equal(dataKey(),undefined,'nenhuma chave em memória');
 assert.equal(srv.keyringWrites,0,'nenhuma chave gravada');assert.equal(srv.writes.length,0,'nada enviado');
});

await test('[M-C][M-A] tela de bloqueio: "Tentar de novo" relê o usuário; abre a chave criada por outro aparelho em vez de gravar outra',async()=>{
 await loginUntilBlocked();
 const reads=srv.getUserCalls;
 // 1ª tentativa: nada mudou, continua bloqueado (e o usuário foi relido).
 await click('Tentar de novo');
 await until(()=>srv.getUserCalls===reads+1&&!!findButton('Tentar de novo'),'fim da 1ª tentativa');
 assert.ok(text().includes('Sincronização indisponível nesta conta'));assert.equal(srv.keyringWrites,0);
 // Outro aparelho cria a chave da conta e a nuvem fica sem documentos. Com o usuário antigo (sem chave),
 // este aparelho criaria e gravaria outra chave; com o usuário relido, abre a existente.
 srv.docs.clear();
 const other=await createKeyring(USER,PASSWORD);
 srv.metadata={valorum_keyring:other.keyring,valorum_e2ee_state:await sealMigrationState(other.dataKey,USER,true)};
 (globalThis as any).__otherKey=other.dataKey;
 await click('Tentar de novo');
 await until(()=>!!document.querySelector('.v-header'),'app liberado depois de tentar de novo');
 assert.equal(srv.getUserCalls,reads+2,'releu o usuário a cada tentativa');
 assert.equal(srv.keyringWrites,0,'nenhuma chave gravada por cima');
 assert.ok(!text().includes('Guarde seu código de recuperação'),'não criou chave nova');
 assert.ok(dataKey(),'chave da conta aberta');
 assert.equal((await e2eeLocal()).keyring?.check.ct,other.keyring.check.ct);
});

await test('[M-B] RevisionRollback da sincronização abre a tela de reconciliação no app; "Manter" grava rev = known+1',async()=>{
 const key=(globalThis as any).__otherKey as CryptoKey;
 const seal=(rev:number,renda:number)=>encryptDocument(key,USER,'months','2026-08',{rev,row:{month_key:'2026-08',data:{renda}}});
 await edit('months',{month_key:'2026-08',data:{renda:2}});
 await updateE2eeLocal(l=>({...l,migrationDone:true,seen:{...(l.seen??{}),'months/2026-08':2}}));
 srv.docs.set('months/2026-08',{payload:await seal(1,9),month_key:'2026-08',updated_at:'2026-12-01T00:00:00Z'});
 srv.writes.length=0;online=true;localStorage.setItem('valorum-auto-'+USER,'true');
 await mount(<App/>);
 // Casca da paridade A: o painel de dados abre em janela; o aviso do topo leva até ele pelo botão "Revisar".
 await until(()=>!!document.querySelector('.v-warning')&&text().includes('months/2026-08'),'aviso no topo do app');
 await click('Revisar');
 await until(()=>text().includes('A nuvem devolveu uma versão mais antiga de 2026-08'),'tela de reconciliação');
 assert.match(text(),/Revisão na nuvem1/);assert.match(text(),/Revisão já vista neste aparelho2/);
 assert.equal(srv.writes.length,0,'nada gravado antes da escolha');
 await click('Manter a versão deste aparelho');
 await until(()=>text().includes('Versão deste aparelho mantida'),'aviso de sucesso');
 await until(()=>!text().includes('A nuvem devolveu uma versão mais antiga'),'tela fechada');
 assert.equal(srv.writes.filter(w=>w.startsWith('PATCH')).length,1);
 const opened:any=await decryptDocument(key,USER,'months','2026-08',srv.docs.get('months/2026-08')!.payload);
 assert.equal(opened.rev,3);assert.deepEqual(opened.row.data,{renda:2});
 online=false;await act(async()=>{root!.unmount();});root=undefined;
});

await test('T-0022 F5: o aviso de versão antiga e o botão Revisar ficam depois de salvar outra coisa e de uma falha de rede',async()=>{
 const key=(globalThis as any).__otherKey as CryptoKey;
 await edit('months',{month_key:'2026-09',data:{renda:2}});
 await updateE2eeLocal(l=>({...l,seen:{...(l.seen??{}),'months/2026-09':2}}));
 srv.docs.set('months/2026-09',{payload:await encryptDocument(key,USER,'months','2026-09',{rev:1,row:{month_key:'2026-09',data:{renda:9}}}),month_key:'2026-09',updated_at:'2026-12-01T00:00:00Z'});
 online=true;localStorage.setItem('valorum-auto-'+USER,'false');
 await mount(<App/>);
 await until(()=>!!document.querySelector('.v-sync'),'app aberto');
 const warning=()=>document.querySelector('.v-warning')?.textContent??'';
 const pending=()=>warning().includes('versão mais antiga')&&warning().includes('months/2026-09')&&!!findButton('Revisar');
 const sync=async()=>{await act(async()=>{(document.querySelector('.v-sync') as HTMLButtonElement).click();});};
 await sync();await until(pending,'aviso de versão antiga');
 // Salvar outro lançamento.
 await click('Registrar receita');
 await type(document.querySelector('.v-form input[type=number]') as HTMLInputElement,'10');await type(document.querySelector('.v-form input[maxlength="160"]') as HTMLInputElement,'Outra');
 await act(async()=>{document.querySelector('.v-form')!.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));});
 await until(()=>text().includes('Receita registrada.'),'lançamento salvo');
 assert.ok(pending(),'aviso mantido depois de salvar');
 // Falha de rede numa nova tentativa: mostra a falha e mantém a pendência.
 const real=globalThis.fetch;globalThis.fetch=(async()=>{throw Error('sem resposta do servidor');}) as any;
 try{await sync();await until(()=>warning().includes('sem resposta do servidor'),'falha mostrada');}finally{globalThis.fetch=real;}
 assert.ok(pending(),'aviso mantido depois da falha de rede');
 // O botão leva à tela de reconciliação; resolvida a pendência, o aviso sai.
 await click('Revisar');await until(()=>text().includes('A nuvem devolveu uma versão mais antiga de 2026-09'),'tela de reconciliação');
 await click('Manter a versão deste aparelho');await until(()=>text().includes('Versão deste aparelho mantida'),'mantida');
 await until(()=>!document.querySelector('.v-warning'),'aviso retirado');
 online=false;await act(async()=>{root!.unmount();});root=undefined;
});

await test('[M-B] tela de reconciliação: confirmação errada mantém "Aceitar" desabilitado; erros aparecem na tela',async()=>{
 const calls:string[]=[];let failKeep=true;
 await mount(<RevisionReconcilePrompt rollback={{table:'months',monthKey:'2026-06',rev:1,known:4,remoteUpdatedAt:'2026-12-01T00:00:00Z'}} onKeep={async()=>{calls.push('keep');if(failKeep)throw Error('falha simulada ao manter');}} onAccept={async t=>{calls.push('accept:'+t);}}/>);
 const accept=()=>button('Aceitar a versão da nuvem');
 const input=document.querySelector('details input') as HTMLInputElement;
 assert.equal(accept().disabled,true);
 for(const wrong of ['2026-6','2026-07','06/2026']){await type(input,wrong);assert.equal(accept().disabled,true,'desabilitado com '+wrong);if(wrong.length>=7)assert.equal(input.getAttribute('aria-invalid'),'true');}
 await act(async()=>{accept().click();});assert.deepEqual(calls,[],'clique desabilitado não chama nada');
 await click('Manter a versão deste aparelho');
 await until(()=>!!document.querySelector('[role=alert]'),'erro exibido');
 assert.match(document.querySelector('[role=alert]')!.textContent??'',/falha simulada ao manter/);
 await type(input,'2026-06');assert.equal(accept().disabled,false);
 await act(async()=>{accept().click();});
 await until(()=>calls.includes('accept:2026-06'),'aceitar chamado');
 assert.deepEqual(calls,['keep','accept:2026-06']);
 await act(async()=>{root!.unmount();});root=undefined;
});
