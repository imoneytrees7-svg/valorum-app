// T-0022: defeitos achados no teste funcional em navegador, reproduzidos no App real (jsdom, cofre em fake-indexeddb, offline).
import {test} from 'node:test';
import assert from 'node:assert/strict';
const g=globalThis as any;const dom=g.__dom;
g.fetch=async()=>{throw Error('rede não deve ser usada');};
const React=await import('react');
const act=React.act;
const {createRoot}=await import('react-dom/client');
const {unlock}=await import('../src/auth/vault');
const {allEntries,edit}=await import('../src/offline/store');
const {newCard}=await import('../src/lib/cards');
const {default:App}=await import('../src/App');

const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const $=(sel:string)=>document.querySelector(sel) as HTMLElement|null;
const byText=(sel:string,text:string,from:ParentNode=document)=>[...from.querySelectorAll(sel)].find(e=>e.textContent?.trim().startsWith(text)) as HTMLElement|undefined;
const click=async(el:Element|null|undefined)=>{assert.ok(el,'elemento ausente');await act(async()=>{(el as HTMLElement).dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));});};
const setValue=(el:Element,value:string,event='input')=>{Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value')!.set!.call(el,value);el.dispatchEvent(new dom.window.Event(event,{bubbles:true}));};
const type=async(el:Element|null|undefined,value:string)=>{assert.ok(el);await act(async()=>setValue(el!,value));};
const choose=async(el:Element|null|undefined,value:string)=>{assert.ok(el);await act(async()=>setValue(el!,value,'change'));};
const settle=async(check:()=>boolean|Promise<boolean>,label:string)=>{for(let i=0;i<200;i++){if(await check())return;await act(async()=>{await pause(25);});}assert.fail('tempo esgotado: '+label);};
const stored=async(key:string)=>(await allEntries()).find(e=>e.table==='months'&&e.row.month_key===key)?.row.data as any;
const submit=async()=>{await act(async()=>{$('[role=dialog] .v-form')!.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));});};
const nav=(label:string)=>click(byText('.v-main-nav button',label));
const reference=(key:string)=>choose($('[aria-label="Mês de referência"]'),key);

let root:ReturnType<typeof createRoot>|undefined;let users=0;
/** Abre o App com uma conta nova e os meses informados, em outubro de 2027. */
async function open(months:Record<string,any>={}){
 if(root)await act(async()=>root!.unmount());
 const id='fix-user-'+(++users),email=id+'@example.test';
 await unlock(email,'senha-1',{user_id:id,email,username:'ana',role:'member',enabled:true,registration_source:'invitation',access_type:'invitation'});
 for(const [month_key,data] of Object.entries(months))await edit('months',{month_key,data});
 window.location.hash='';
 root=createRoot($('#root')!);
 await act(async()=>{root!.render(<App username="ana"/>);});
 await settle(()=>!!$('.v-header'),'casca carregada');
 await choose($('[aria-label="Ano do calendário"]'),'2027');await reference('2027-10');
}
test.after(async()=>{if(root)await act(async()=>root!.unmount());});

const card=(id:string,over={})=>({...newCard(id),name:id,limit:1000,...over});

await test('F2: compra rápida com data em outro mês não troca os cartões daquele mês',async()=>{
 const november=[card('Principal',{limit:9000}),card('Novo')];
 await open({'2027-10':{creditCards:[card('Principal')]},'2027-11':{creditCards:november}});
 await nav('Cartões');await click(byText('.v-card-view .v-pill','Registrar compra'));
 await type($('[role=dialog] input[type=number]'),'80');await type($('[role=dialog] input[maxlength="160"]'),'Fone');await type($('[role=dialog] input[type=date]'),'2027-11-05');
 await submit();await settle(()=>!$('[role=dialog]'),'compra registrada');
 const data=await stored('2027-11');
 assert.deepEqual(data.creditCards,november);
 assert.deepEqual(data.parcelamentos.filter((r:any)=>r.item==='Fone').map((r:any)=>[r.cardId,r.previsto]),[['Principal',80]]);
});

await test('F2: mês sem lista própria continua herdando os cartões depois da compra rápida',async()=>{
 await open({'2027-10':{creditCards:[card('Principal')]}});
 await nav('Cartões');await click(byText('.v-card-view .v-pill','Registrar compra'));
 await type($('[role=dialog] input[type=number]'),'80');await type($('[role=dialog] input[maxlength="160"]'),'Fone');await type($('[role=dialog] input[type=date]'),'2027-11-05');
 await submit();await settle(()=>!$('[role=dialog]'),'compra registrada');
 assert.equal('creditCards' in await stored('2027-11'),false);
});

await test('F2: cartão pausado ou não cadastrado no mês da data é recusado sem perder o que foi digitado',async()=>{
 await open({'2027-09':{creditCards:[]},'2027-10':{creditCards:[card('Principal')]},'2027-11':{creditCards:[card('Principal',{paused:true})]}});
 await nav('Cartões');await click(byText('.v-card-view .v-pill','Registrar compra'));
 const amount=$('[role=dialog] input[type=number]') as HTMLInputElement,description=$('[role=dialog] input[maxlength="160"]') as HTMLInputElement,date=$('[role=dialog] input[type=date]') as HTMLInputElement;
 await type(amount,'80');await type(description,'Fone');await type($('[role=dialog] input[max="600"]'),'3');
 for(const [day,reason] of [['2027-11-05','está pausado em Novembro de 2027'],['2027-09-05','não está cadastrado em Setembro de 2027']]){
  await type(date,day);await submit();
  await settle(()=>$('[role=dialog] .v-error')?.textContent===`O cartão "Principal" ${reason}. Nada foi registrado: escolha outra data ou outro cartão.`,reason);
  assert.deepEqual([amount.value,description.value,date.value,($('[role=dialog] input[max="600"]') as HTMLInputElement).value],['80','Fone',day,'3']);
 }
 assert.ok(!(await allEntries()).some(e=>JSON.stringify(e.row).includes('Fone')),'nada gravado');
 // Corrigida a data, o mesmo formulário registra.
 await type(date,'2027-10-05');await submit();await settle(()=>!$('[role=dialog]'),'compra registrada');
 assert.ok((await stored('2027-10')).parcelamentos.some((r:any)=>r.item==='Fone'&&r.parcelasRestantes===3));
});

const block=(title:string)=>[...document.querySelectorAll('main div.bg-white')].filter(d=>byText('h3',title,d)).at(-1)!;
const addRow=async(title:string)=>{const n=block(title).querySelectorAll('tbody tr').length;await click(byText('button','Adicionar linha',block(title)));await settle(()=>block(title).querySelectorAll('tbody tr').length>=Math.max(1,n)&&!!block(title).querySelector('tbody tr:last-child input'),'linha nova');};

await test('F4: editar Compras parceladas não prende a lista de cartões no mês',async()=>{
 await open();
 // Novembro editado antes de existir qualquer cartão.
 await reference('2027-11');await nav('Meses');await addRow('Compras parceladas');
 await settle(async()=>!!(await stored('2027-11')),'mês gravado');
 assert.equal('creditCards' in await stored('2027-11'),false);
 // Cartão criado em outubro vale em novembro.
 await reference('2027-10');await nav('Cartões');await click(byText('.v-pill','Cadastrar primeiro cartão'));
 await type($('[role=dialog] input[maxlength="100"]'),'Verde');await submit();await settle(()=>!$('[role=dialog]')&&!!$('.v-credit-card'),'cartão salvo');
 await reference('2027-11');await settle(()=>!!byText('.v-card-tabs button','Verde'),'cartão herdado em novembro');
});

await test('F4: mês com lista própria mantém a lista ao editar Compras parceladas',async()=>{
 const own=[card('Principal',{limit:9000})];
 await open({'2027-10':{creditCards:[card('Principal')]},'2027-11':{creditCards:own}});
 await reference('2027-11');await nav('Meses');await addRow('Compras parceladas');
 await settle(async()=>!!(await stored('2027-11')).parcelamentos,'mês gravado');
 assert.deepEqual((await stored('2027-11')).creditCards,own);
});
