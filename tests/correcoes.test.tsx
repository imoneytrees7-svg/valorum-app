// T-0022: defeitos achados no teste funcional em navegador, reproduzidos no App real (jsdom, cofre em fake-indexeddb, offline).
import {test} from 'node:test';
import assert from 'node:assert/strict';
const g=globalThis as any;const dom=g.__dom;
g.fetch=async()=>{throw Error('rede não deve ser usada');};
const React=await import('react');
const act=React.act;
const {createRoot}=await import('react-dom/client');
const {unlock}=await import('../src/auth/vault');
const {allEntries,allHistory,edit}=await import('../src/offline/store');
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

// F6: cofre lento e com fila, como navigator.locks no navegador (o simulado de tests/setup/dom.mjs não tem fila).
const realLocks=navigator.locks;let failWrites=0;
function slowVault(ms:number){
 const queues=new Map<string,Promise<unknown>>();
 (navigator as any).locks={request:(name:string,...args:any[])=>{
  const run=(queues.get(name)??Promise.resolve()).catch(()=>{}).then(async()=>{await pause(ms);if(failWrites>0&&name.startsWith('valorum-vault-')){failWrites--;throw Error('falha simulada de gravação');}return args.at(-1)();});
  queues.set(name,run);return run;
 }};
}
const key=(el:Element,value:string)=>act(()=>setValue(el,value));// uma tecla, sem esperar a gravação
const typeFast=(field:()=>Element,text:string)=>{for(const ch of text)key(field(),(field() as HTMLInputElement).value+ch);};
const saved=()=>settle(()=>!/Salvando/.test(document.body.textContent!),'gravações concluídas');
const field=(title:string,n:number)=>block(title).querySelectorAll('tbody tr:last-child input')[n] as HTMLInputElement;
const leaving=()=>{const e=new dom.window.Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;};

await test('F6: teclas seguidas, campos e blocos diferentes do mesmo mês não se sobrescrevem antes de a gravação terminar',async()=>{
 await open();await nav('Meses');await addRow('Compras parceladas');await addRow('Bloco de Entradas');await saved();
 slowVault(15);
 try{
  const buy='Compras parceladas',income='Bloco de Entradas';
  typeFast(()=>field(buy,0),'Supermercado do bairro');
  assert.equal(field(buy,0).value,'Supermercado do bairro','aparece na hora');
  typeFast(()=>field(buy,1),'150');typeFast(()=>field(buy,2),'75');
  typeFast(()=>field(income,0),'Salário');typeFast(()=>field(income,2),'900');
  assert.equal(leaving(),true,'saída bloqueada com gravação pendente');
  await saved();
  assert.equal(leaving(),false);
  const data=await stored('2027-10');
  const row=data.parcelamentos.at(-1),entry=data.entradas.at(-1);
  assert.deepEqual([row.item,row.previsto,row.real,entry.item,entry.real],['Supermercado do bairro',150,75,'Salário',900]);
  assert.deepEqual([field(buy,0).value,field(buy,1).value,field(buy,2).value,field(income,0).value],['Supermercado do bairro','150','75','Salário']);
  // Ordem: o histórico guarda cada valor anterior na sequência digitada.
  const names=(await allHistory()).map(h=>(h.row.data as any)?.parcelamentos?.at(-1)?.item).filter((n,i,all)=>n&&n!==all[i-1]);
  assert.deepEqual(names,Array.from('Supermercado do bairro',(_,i)=>'Supermercado do bairro'.slice(0,i+1)));
 }finally{(navigator as any).locks=realLocks;}
});

await test('F6: falha ao gravar é avisada e a tela volta ao último valor gravado; a edição seguinte parte dele',async()=>{
 await open();await nav('Meses');await addRow('Compras parceladas');await saved();
 slowVault(15);
 try{
  typeFast(()=>field('Compras parceladas',0),'Ab');await saved();
  failWrites=1;key(field('Compras parceladas',0),'Abc');
  assert.equal(field('Compras parceladas',0).value,'Abc');
  await saved();
  assert.match($('.v-warning')!.textContent!,/A alteração não foi salva/);
  assert.equal(field('Compras parceladas',0).value,'Ab','não fica na tela como se estivesse salva');
  assert.equal((await stored('2027-10')).parcelamentos.at(-1).item,'Ab');
  typeFast(()=>field('Compras parceladas',0),'d');await saved();
  assert.equal((await stored('2027-10')).parcelamentos.at(-1).item,'Abd');assert.equal($('.v-warning'),null);
 }finally{failWrites=0;(navigator as any).locks=realLocks;}
});

await test('F6: desfazer o lançamento rápido não apaga uma edição do mesmo mês ainda em gravação',async()=>{
 await open();await nav('Meses');await addRow('Compras parceladas');await saved();
 await nav('Visão geral');await click(byText('.v-pill','Registrar receita'));
 await type($('.v-form input[type=number]'),'10');await type($('.v-form input[maxlength="160"]'),'Engano');await submit();
 await settle(()=>!!byText('.v-toast button','Desfazer'),'lançamento');
 await nav('Meses');slowVault(15);
 try{
  typeFast(()=>field('Compras parceladas',0),'Mesa');
  await click(byText('.v-toast button','Desfazer'));await settle(()=>$('.v-toast')?.textContent?.includes('Lançamento desfeito.')??false,'desfeito');await saved();
  const data=await stored('2027-10');
  assert.equal(data.parcelamentos.at(-1).item,'Mesa');assert.ok(!data.entradas.some((e:any)=>e.item==='Engano'));
 }finally{(navigator as any).locks=realLocks;}
});

await test('F6: checklist e ambiente empresarial usam a mesma proteção',async()=>{
 await open();await nav('Meses');slowVault(15);
 try{
  for(const label of ['Eu me paguei primeiro','Aceitei viver 3 degraus','Reinvesti todos'])act(()=>{byText('main button',label)!.click();});
  await saved();
  const row=(await allEntries()).find(e=>e.table==='checklist_state')!.row;
  assert.deepEqual([row.paid_self_first,row.lived_three_steps_below,row.reinvested_dividends],[true,true,true]);
  await click(byText('.v-context-env button','Empresarial'));await nav('Meses');
  await click(byText('.v-month-rail button','Outubro'));
  await click(byText('main button','Adicionar conta'));await saved();
  const last=()=>[...document.querySelectorAll('main input[placeholder="Nome da conta..."]')].at(-1)!;
  typeFast(last,'Banco Azul');await saved();
  const biz=(await allEntries()).find(e=>e.table==='biz_months')!.row.data as any;
  assert.equal(biz.contas.at(-1).label,'Banco Azul');
 }finally{(navigator as any).locks=realLocks;}
});
