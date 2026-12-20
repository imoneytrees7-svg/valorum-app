// Teste de integração da casca da produção 25/10 (App) em jsdom, com cofre real em fake-indexeddb.
// Sem rede: o navegador simulado fica offline, então a sincronização não é chamada.
import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
// DOM, navigator (offline, locks, clipboard) e sessionStorage vêm de tests/setup/dom.mjs (pré-carregado).
const g=globalThis as any;
const dom=g.__dom;
g.fetch=async()=>{throw Error('rede não deve ser usada');};

const React=await import('react');
const act=React.act;
const {createRoot}=await import('react-dom/client');
const {unlock}=await import('../src/auth/vault');
const {allEntries}=await import('../src/offline/store');
const {default:App}=await import('../src/App');
const {default:Overview}=await import('../src/components/Overview');
const {defaultDataForMonth}=await import('../src/lib/types');
const {setMaskedValues}=await import('../src/lib/calc');

const profile={user_id:'shell-user',email:'shell@example.test',username:'ana',role:'member',enabled:true,registration_source:'invitation',access_type:'invitation'};
await unlock(profile.email,'senha-1',profile);

const $=(sel:string)=>document.querySelector(sel) as HTMLElement|null;
const byText=(sel:string,text:string)=>[...document.querySelectorAll(sel)].find(e=>e.textContent?.trim().startsWith(text)) as HTMLElement|undefined;
const click=async(el:Element|null|undefined)=>{assert.ok(el,'elemento ausente');await act(async()=>{(el as HTMLElement).dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));});};
const type=async(el:Element|null,value:string)=>{assert.ok(el);await act(async()=>{const proto=Object.getPrototypeOf(el);Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(el,value);el!.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});};
const settle=async(check:()=>boolean,label:string)=>{for(let i=0;i<200;i++){if(check())return;await act(async()=>{await new Promise(r=>setTimeout(r,25));});}assert.fail('tempo esgotado: '+label);};

const root=createRoot(document.getElementById('root')!);
await act(async()=>{root.render(React.createElement(App,{username:'ana',onSecurity:()=>{},onLock:()=>{}}));});
await settle(()=>!!$('.v-header'),'casca carregada');

test('cabeçalho: saudação, seções disponíveis, offline e rodapé',()=>{
 assert.match($('.v-brand')!.textContent!,/VALORUM Offline(Bom dia|Boa tarde|Boa noite), ana\./);
 assert.deepEqual([...document.querySelectorAll('.v-main-nav button')].map(b=>b.textContent),['Visão geral','Meses','Patrimônio','Cartões','Auditoria']);
 assert.equal($('.v-main-nav [aria-current=page]')!.textContent,'Visão geral');
 assert.equal($('.v-bell')!.getAttribute('aria-label'),'Notificações: 1 não lidas');
 assert.match($('.v-footer')!.textContent!,/Offline · cópia local criptografada/);
 assert.ok($('[aria-label="Mês de referência"]'));assert.ok(byText('.v-context-actions button','Segurança'));
 assert.match($('.v-overview')!.textContent!,/Seu mês começa aquiAdicione suas receitas e despesas/);
});

await test('lançamento rápido registra no mês de referência e desfazer remove só a linha criada',async()=>{
 await click(byText('.v-pill','Registrar receita'));
 assert.equal($('[role=dialog]')!.getAttribute('aria-label'),'Registrar receita');
 await type($('.v-form input[type=number]'),'1500');
 await type($('.v-form input[maxlength="160"]'),'Salário teste');
 await act(async()=>{$('.v-form')!.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));});
 await settle(()=>$('.v-toast')?.textContent?.includes('Receita registrada.')??false,'toast de receita');
 assert.equal($('[role=dialog]'),null);
 const saved=(await allEntries()).find(e=>e.table==='months');
 const added=(saved!.row.data as any).entradas.at(-1);
 assert.equal(added.item,'Salário teste');assert.equal(added.real,1500);assert.match(added.recordedOn,/^\d{4}-\d{2}-\d{2}$/);
 assert.match($('.v-overview')!.textContent!,/Salário teste/);
 await click(byText('.v-toast button','Desfazer'));
 await settle(()=>$('.v-toast')?.textContent?.includes('Lançamento desfeito.')??false,'toast de desfazer');
 const after=(await allEntries()).find(e=>e.key===saved!.key);
 assert.ok(!(after!.row.data as any).entradas.some((i:any)=>i.id===added.id));
 assert.equal((after!.row.data as any).entradas.length,(saved!.row.data as any).entradas.length-1);
});

await test('ocultar valores mascara a tela e guarda a escolha na sessão',async()=>{
 await click($('.v-header-tools [aria-label="Ocultar valores"]'));
 assert.ok($('.v-app.v-private'));assert.match($('.v-overview')!.textContent!,/R\$ ••••••/);
 assert.equal(sessionStorage.getItem('valorum-hide-shell-user'),'true');
 await click($('.v-header-tools [aria-label="Mostrar valores"]'));
 assert.equal($('.v-app.v-private'),null);assert.equal(sessionStorage.getItem('valorum-hide-shell-user'),'false');
});

await test('mais ações copia o resumo do mês',async()=>{
 await click($('[aria-label="Mais ações do mês"]'));
 await click(byText('.v-command-results button','Copiar resumo do mês'));
 await settle(()=>$('.v-toast')?.textContent?.includes('Resumo copiado.')??false,'resumo copiado');
 assert.match(g.__clipboard.text,/^Valorum · .+ \/ \d{4}\nRenda: R\$.+\nDespesas: R\$.+\nSobra: R\$.+$/);
});

await test('busca com Ctrl+K abre a auditoria e grava o hash',async()=>{
 await act(async()=>{window.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'k',ctrlKey:true}));});
 assert.equal($('[role=dialog]')!.getAttribute('aria-label'),'Buscar na Valorum');
 const input=$('[aria-label="Buscar páginas e lançamentos"]');
 await type(input,'auditoria');
 assert.deepEqual([...document.querySelectorAll('.v-command-results button')].map(b=>b.textContent),['Auditoria e projeções']);
 await act(async()=>{input!.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));});
 assert.equal($('[role=dialog]'),null);assert.equal(window.location.hash,'#auditoria');
 assert.equal($('.v-main-nav [aria-current=page]')!.textContent,'Auditoria');
});

await test('hash #meses abre o consolidado com o trilho de meses; voltar do Android retorna à visão geral',async()=>{
 await act(async()=>{window.location.hash='#meses';window.dispatchEvent(new dom.window.HashChangeEvent('hashchange'));});
 assert.equal($('.v-main-nav [aria-current=page]')!.textContent,'Meses');
 assert.equal(byText('.v-month-rail button','Consolidado dos meses')!.getAttribute('aria-pressed'),'true');
 const month=document.querySelector('.v-month-rail button') as HTMLElement;
 await click(month);assert.equal(month.getAttribute('aria-pressed'),'true');assert.match(window.location.hash,/^#meses?/);
 await click($('.v-bell'));assert.equal($('[role=dialog]')!.getAttribute('aria-label'),'Notificações');
 assert.match($('.v-alert-list')!.textContent!,/Você está offline/);
 await act(async()=>{window.dispatchEvent(new dom.window.Event('valorum:back'));});
 assert.equal($('[role=dialog]'),null);
 await act(async()=>{window.dispatchEvent(new dom.window.Event('valorum:back'));});
 assert.equal($('.v-main-nav [aria-current=page]')!.textContent,'Visão geral');assert.equal(window.location.hash,'#dashboard');
});

await test('cartões: cadastro com validação, cartão que vira, compra parcelada e pausa',async()=>{
 const submit=async()=>{await act(async()=>{document.querySelector('[role=dialog] .v-form')!.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));});};
 await click(byText('.v-main-nav button','Cartões'));
 assert.equal(window.location.hash,'#cartoes');assert.equal($('.v-main-nav [aria-current=page]')!.textContent,'Cartões');
 assert.match($('.v-empty-state')!.textContent!,/Um lugar para seus cartões/);
 await click(byText('.v-pill','Cadastrar primeiro cartão'));
 assert.equal($('[role=dialog]')!.getAttribute('aria-label'),'Dados do cartão');
 await type($('[role=dialog] input[maxlength="100"]'),'Principal');
 await type($('[role=dialog] input[step=".01"]'),'2000');
 const [closing]=[...document.querySelectorAll('[role=dialog] input[max="31"]')];
 await type(closing,'40');await submit();
 await settle(()=>$('[role=dialog] .v-error')?.textContent==='Dados do cartão inválidos.','fechamento inválido recusado');
 await type(closing,'5');await submit();
 await settle(()=>!!$('.v-credit-card'),'cartão salvo');
 assert.equal($('[role=dialog]'),null);
 assert.match($('.v-card-view')!.textContent!,/FechamentoDia 5VencimentoDia 10/);
 assert.match($('.v-credit-front')!.textContent!,/Principal.*ATIVO/);
 const flip=$('.v-credit-card')!;assert.equal(flip.getAttribute('aria-label'),'Principal. Virar cartão');
 await click(flip);assert.equal(flip.getAttribute('aria-label'),'Principal. Voltar à frente');assert.ok(flip.classList.contains('flipped'));
 await click(byText('.v-card-view .v-pill','Registrar compra'));
 assert.equal($('[role=dialog]')!.getAttribute('aria-label'),'Registrar compra no cartão');
 await type($('[role=dialog] input[type=number]'),'100');
 await type($('[role=dialog] input[maxlength="160"]'),'Notebook');
 await type($('[role=dialog] input[max="600"]'),'3');
 assert.match($('[role=dialog] .v-form')!.textContent!,/Valor da parcela mensal \(R\$\)/);
 assert.match($('[role=dialog] .v-subtle')!.textContent!,/3 parcelas de R\$\u00a0100,00 · Total: R\$\u00a0300,00/);
 await submit();
 await settle(()=>$('.v-toast')?.textContent?.includes('Despesa registrada.')??false,'compra registrada');
 const months=(await allEntries()).filter(e=>e.table==='months'&&(e.row.data as any)?.creditCards);
 assert.equal(months.length,1);
 const data=months[0].row.data as any;
 assert.equal(data.creditCards[0].closingDay,5);
 const row=data.parcelamentos.find((r:any)=>r.item==='Notebook');
 assert.deepEqual([row.cardId,row.previsto,row.real,row.parcelasRestantes,row.totalParcelas,row.pago],[data.creditCards[0].id,100,0,3,3,false]);
 assert.match($('.v-movement-list')!.textContent!,/Notebook3 parcela\(s\) restante\(s\) · Sem confirmação de pagamento/);
 assert.match($('.v-section-amount')!.textContent!,/100,00/);
 await click(byText('.v-card-view .v-pill','Pausar no painel'));
 await settle(()=>!!byText('.v-card-view .v-pill','Retomar no painel'),'cartão pausado');
 assert.ok((byText('.v-card-view .v-pill','Registrar compra') as HTMLButtonElement).disabled);
 assert.match($('.v-credit-front')!.textContent!,/PAUSADO/);
});

test('compras parceladas no mês: seletor de cartão com pausado e cartão removido',async()=>{
 const {default:BudgetBlock}=await import('../src/components/BudgetBlock');
 const cards=[{id:'c1',name:'Principal',last4:'',limit:0,closingDay:1,dueDay:10,paused:false,color:'navy'},{id:'c2',name:'Reserva',last4:'',limit:0,closingDay:1,dueDay:10,paused:true,color:'gold'}];
 const html=renderToStaticMarkup(React.createElement(BudgetBlock,{title:'Compras parceladas',accent:'rose',items:[{id:'a',item:'TV',previsto:100,real:0,cardId:'c1',parcelasRestantes:2},{id:'b',item:'Sofá',previsto:50,real:0,cardId:'velho',parcelasRestantes:1}],onChange:()=>{},showParcelas:true,showPago:true,cards}));
 assert.match(html,/aria-label="Cartão de TV"/);assert.match(html,/Cartão não disponível/);
 assert.match(html,/<option value="c2" disabled="">Reserva \(pausado\)<\/option>/);
 assert.doesNotMatch(renderToStaticMarkup(React.createElement(BudgetBlock,{title:'X',accent:'rose',items:[{id:'a',item:'TV',previsto:1,real:0}],onChange:()=>{},showParcelas:true})),/Cartão de/);
});

test('visão geral: aviso de pagamento pendente e "tudo pago"',()=>{
 const base={id:'2027-09',month_key:'2027-09',label:'Setembro',year:2027,active:true};
 const state={syncing:false,online:true,lastSync:'',sync:async()=>{}};
 const props={months:[],username:'ana',state,masked:false,onMask:()=>{},onOpen:()=>{},onRegister:()=>{},onMore:()=>{}};
 const pending=renderToStaticMarkup(React.createElement(Overview,{...props,month:{...base,data:{...defaultDataForMonth('2027-09',true),entradas:[{id:'e',item:'Salário',previsto:0,real:1000}],saidasFixos:[{id:'f',item:'Aluguel',previsto:0,real:400}]}}}));
 assert.match(pending,/R\$\u00a0400,00 sem marcação de pagamento/);assert.match(pending,/Sobra de setembro/);assert.match(pending,/Salário/);
 const paid=renderToStaticMarkup(React.createElement(Overview,{...props,month:{...base,data:{...defaultDataForMonth('2027-09',true),saidasFixos:[{id:'f',item:'Aluguel',previsto:0,real:400,pago:true}]}}}));
 assert.match(paid,/Tudo marcado como pago/);assert.match(paid,/Acompanhe os próximos compromissos/);
 setMaskedValues(true);try{assert.doesNotMatch(renderToStaticMarkup(React.createElement(Overview,{...props,month:{...base,data:defaultDataForMonth('2027-09',true)}})),/R\$\u00a0/);}finally{setMaskedValues(false);}
});

test('gráfico de distribuição da renda e texto do checklist seguem a produção',async()=>{
 const {default:MonthPieChart}=await import('../src/components/MonthPieChart');
 const {default:Checklist}=await import('../src/components/Checklist');
 const {computeSummary}=await import('../src/lib/calc');
 const data={...defaultDataForMonth('2027-09',true),entradas:[{id:'e',item:'S',previsto:0,real:1000}],saidasFixos:[{id:'f',item:'A',previsto:0,real:300}]};
 const pie=renderToStaticMarkup(React.createElement(MonthPieChart,{summary:computeSummary(data),monthLabel:'Setembro de 2027'}));
 assert.match(pie,/role="img" aria-label="Distribuição da renda mensal"/);assert.match(pie,/Renda do mês/);assert.match(pie,/#0C1A2E/);assert.match(pie,/Sobra do mês \(receitas − despesas\)/);
 const list=renderToStaticMarkup(React.createElement(Checklist,{state:{month_key:'2027-09',paid_self_first:false,lived_three_steps_below:false,reinvested_dividends:false},onChange:()=>{}}));
 assert.match(list,/Reinvesti todos os dividendos e juros que recebi\?/);assert.doesNotMatch(list,/Reeg/);
});

const panel=(title:string)=>[...document.querySelectorAll('.investment-panel')].find(p=>p.querySelector('h2')?.textContent===title) as HTMLElement|undefined;
const choose=async(el:Element|null|undefined,value:string)=>{assert.ok(el);await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype,'value')!.set!.call(el,value);el!.dispatchEvent(new dom.window.Event('change',{bubbles:true}));});};
const submitForm=async(form:Element|null|undefined)=>{assert.ok(form);await act(async()=>{form!.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));});};
const monthRow=async(key:string)=>(await allEntries()).find(e=>e.table==='months'&&e.row.month_key===key)?.row.data as any;

await test('Patrimônio: seção na barra, caixa, aporte, cadastro de ação e compra gravam no mês com os campos da produção',async()=>{
 await click(byText('.v-main-nav button','Patrimônio'));
 await settle(()=>!!$('.investments'),'módulo Patrimônio');
 assert.equal(window.location.hash,'#patrimonio');assert.equal($('.v-main-nav [aria-current=page]')!.textContent,'Patrimônio');
 assert.deepEqual([...document.querySelectorAll('.investment-tabs button')].map(b=>b.textContent),['Visão geral','Ações','FIIs','Renda fixa','Evolução patrimonial','Planejador','Proventos e alertas']);
 const key=($('.investment-toolbar select') as HTMLSelectElement).value;
 assert.ok(byText('.investments button','Transportar o último saldo anterior'),'sem saldo: oferece transportar');
 assert.ok(panel('Valores anteriores — A classificar'));
 // Caixa de abertura
 await type(panel('Caixa de investimentos')!.querySelector('input'),'1000');
 await submitForm(panel('Caixa de investimentos')!.querySelector('form'));
 await settle(()=>$('.investment-message')?.textContent==='Salvo neste dispositivo. A sincronização segue o status do painel.','caixa salvo');
 assert.equal((await monthRow(key)).investmentCash,1000);
 // Aporte externo de 500 com 0 de custo
 const moves=panel('Movimentações')!;
 await type(moves.querySelectorAll('input[type=number]')[0],'500');
 await submitForm(moves.querySelector('form'));
 await settle(()=>/Aporte · R\$\u00a0500,00/.test(panel('Movimentações')!.textContent!),'aporte listado');
 assert.equal((await monthRow(key)).investmentCash,1500);
 // Cadastro de ação: 10 × 30
 await click(byText('.investment-tabs button','Ações'));
 await click(byText('.investments button','+ Cadastrar investimento'));
 const form=panel('Cadastro da posição')!;
 await type(form.querySelector('input[maxlength="120"]'),'Banco Seguro');
 const nums=form.querySelectorAll('input[type=number]');
 await type(nums[0],'10');await type(nums[1],'28');await type(nums[2],'30');
 await type(form.querySelector('input[type=date]'),'2027-09-01');
 assert.match(form.querySelector('output')!.textContent!,/R\$\u00a0300,00/);
 await submitForm(form);
 await settle(()=>!panel('Cadastro da posição')&&/Banco Seguro/.test($('.investments')!.textContent!),'posição salva');
 let saved=await monthRow(key);
 const pos=saved.investRV.find((i:any)=>i.item==='Banco Seguro');
 assert.equal(pos.real,300);assert.deepEqual([pos.investment.assetClass,pos.investment.quantity,pos.investment.averageCost,pos.investment.price,pos.investment.source],['stock',10,28,30,'Informado pelo usuário']);
 assert.equal(saved.investmentBalanceRecorded,true);assert.equal(saved.investmentOpeningRecorded,false);
 assert.match($('.investments')!.textContent!,/Resultado não realizado: R\$\u00a020,00/);
 // Compra de 5 a 30 pelo caixa
 await click(byText('.investment-tabs button','Visão geral'));
 const ops=panel('Movimentações')!;
 await choose(ops.querySelector('select'),'buy');
 await choose(panel('Movimentações')!.querySelectorAll('select')[1],pos.id);
 const tradeNums=panel('Movimentações')!.querySelectorAll('input[type=number]');
 await type(tradeNums[0],'5');await type(tradeNums[1],'30');
 await submitForm(panel('Movimentações')!.querySelector('form'));
 await settle(()=>/Compra · R\$\u00a0150,00/.test(panel('Movimentações')!.textContent!),'compra listada');
 saved=await monthRow(key);
 assert.equal(saved.investmentCash,1350);assert.equal(saved.investRV.find((i:any)=>i.id===pos.id).investment.quantity,15);
 assert.deepEqual(saved.investmentMovements.map((m:any)=>m.kind),['deposit','buy']);
 // Compra acima do caixa: mensagem da produção, nada gravado
 await type(panel('Movimentações')!.querySelectorAll('input[type=number]')[0],'1000');
 await submitForm(panel('Movimentações')!.querySelector('form'));
 await settle(()=>$('.investment-message')?.textContent==='Caixa insuficiente. Registre o aporte externo antes da compra.','caixa insuficiente');
 assert.equal((await monthRow(key)).investmentMovements.length,2);
 // Evolução e planejador abrem com os dados do mês
 await click(byText('.investment-tabs button','Evolução patrimonial'));
 assert.ok($('[aria-label="Evolução dos saldos de investimentos registrados"]'));assert.match($('.investments')!.textContent!,/Rendimento apuradoNão apurável/);
 await click(byText('.investment-tabs button','Planejador'));
 assert.match($('.investments')!.textContent!,/Planejador de renda e aportes/);
 // Visão geral do app mostra o novo patrimônio
 await click(byText('.v-main-nav button','Visão geral'));
 assert.match($('.v-wealth')!.textContent!,/R\$\u00a0450,00/);
});

test('cadastro de posição consulta a B3 por um transporte isolado (servidor falso) e mostra a data-com',async()=>{
 const {default:PositionForm}=await import('../src/components/patrimonio/PositionForm');
 const calls:any[]=[];
 const fake={endpoint:'https://b3.fake/functions/v1/valorum-b3',apiKey:'chave-falsa',accessToken:async()=>'token-falso',
  fetch:(async(url:string,init:any)=>{calls.push({url,headers:init.headers,body:JSON.parse(init.body)});return new Response(JSON.stringify({ticker:'TAEE11',source:'B3',events:[],fetchedAt:'2027-09-10T12:00:00Z',latestDataCom:'2027-08-28'}),{status:200});}) as typeof fetch};
 // jsdom começa com a aba oculta (document.hidden=true); a consulta só roda com a aba visível, como na produção.
 Object.defineProperty(document,'hidden',{value:false,configurable:true});
 const host=document.createElement('div');document.body.appendChild(host);const r2=createRoot(host);
 try{
 await act(async()=>{r2.render(React.createElement(PositionForm,{b3:fake,onSave:()=>{},onCancel:()=>{},initial:{id:'p',item:'',previsto:0,real:0,investment:{assetClass:'stock',ticker:'TAEE11'}}}));});
 assert.match(host.textContent!,/Consultando datas de proventos na B3…|Selecione/);
 for(let i=0;i<80&&!/data-com/.test(host.textContent!);i++)await act(async()=>{await new Promise(r=>setTimeout(r,25));});
 assert.match(host.textContent!,/B3 · Última data-base \(data-com\): 28\/08\/2027/);
 assert.equal(calls.length,1);assert.deepEqual(calls[0].body,{ticker:'TAEE11',assetClass:'stock'});assert.equal(calls[0].headers.Authorization,'Bearer token-falso');assert.equal(calls[0].headers.apikey,'chave-falsa');
 }finally{await act(async()=>r2.unmount());host.remove();}
});

test('correções M4 e M6 da T-0014: rótulos do gráfico fora do círculo central; janela de senha com um só botão de fechar',async()=>{
 const {default:MonthPieChart}=await import('../src/components/MonthPieChart');
 const {default:PasswordPanel}=await import('../src/auth/PasswordPanel');
 const {computeSummary}=await import('../src/lib/calc');
 const data={...defaultDataForMonth('2027-09',true),entradas:[{id:'e',item:'S',previsto:0,real:1000}],saidasFixos:[{id:'f',item:'A',previsto:0,real:300}],saidasVariaveis:[{id:'v',item:'B',previsto:0,real:200}]};
 const pie=renderToStaticMarkup(React.createElement(MonthPieChart,{summary:computeSummary(data),monthLabel:'Setembro de 2027'}));
 const center=pie.indexOf('r="54"');const firstLabel=pie.search(/%<\/text>/);
 assert.ok(center>0&&firstLabel>center,'rótulos depois do círculo central');
 // Cada rótulo fica no raio 67 (entre 54 e 80): distância do centro (100,100).
 const coords=[...pie.matchAll(/<text x="([\d.]+)" y="([\d.]+)" text-anchor="middle" dominant-baseline="central"/g)].map(m=>Math.hypot(Number(m[1])-100,Number(m[2])-100));
 assert.ok(coords.length>=2);for(const r of coords)assert.ok(Math.abs(r-67)<0.01,'raio '+r);
 const panel=renderToStaticMarkup(React.createElement(PasswordPanel,{onClose:()=>{}}));
 assert.doesNotMatch(panel,/>Fechar</);assert.match(panel,/Salvar nova senha/);
});

test.after(async()=>{await act(async()=>root.unmount());});
