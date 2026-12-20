import {test} from 'node:test';
import assert from 'node:assert/strict';
import {signupRedirectFor,PUBLIC_SITE} from '../src/auth/signupRedirect';
import {registerServiceWorker} from '../src/pwa/registerServiceWorker';

test('redirect do cadastro usa a origem atual na web e o domínio público no app nativo',()=>{
 assert.equal(signupRedirectFor('https://www.valorumdash.com.br',false),'https://www.valorumdash.com.br');
 assert.equal(signupRedirectFor('http://localhost:5173',false),'http://localhost:5173');
 assert.equal(signupRedirectFor('https://localhost',true),PUBLIC_SITE);
 assert.equal(signupRedirectFor('capacitor://localhost',false),PUBLIC_SITE);
 assert.equal(signupRedirectFor('null',false),PUBLIC_SITE);
});

test('service worker é registrado só na web, no load, e falha vira aviso',async()=>{
 const calls:string[]=[];let load:(()=>void)|undefined;
 const env=(native:boolean,has=true)=>({native,hasServiceWorker:has,addLoad:(fn:()=>void)=>{load=fn;},register:(url:string)=>{calls.push(url);return Promise.reject(new Error('x'));},warn:(m:string)=>calls.push('warn:'+m)});
 assert.equal(registerServiceWorker(env(true)),false);assert.equal(load,undefined);
 assert.equal(registerServiceWorker(env(false,false)),false);assert.equal(load,undefined);
 assert.equal(registerServiceWorker(env(false)),true);assert.deepEqual(calls,[]);
 load!();await new Promise(r=>setTimeout(r,0));
 assert.deepEqual(calls,['/sw.js','warn:Cache offline indisponível; mantenha o servidor local aberto.']);
});

import {fmtBRL,setMaskedValues} from '../src/lib/calc';
import {money,portfolioSummary} from '../src/lib/portfolio';
import {defaultDataForMonth,type MonthRecord,type LineItem} from '../src/lib/types';
import {addQuickEntry,removeQuickEntry,buildNotifications,searchTargets,routeFromHash,hashForView,greeting,referenceMonth,defaultEntryDate,monthSummaryText,monthForDate,sectionOf,monthIndex,PERSONAL_SECTIONS,BUSINESS_SECTIONS} from '../src/lib/navigation';

const month=(key:string,label:string,year:number,patch:Partial<MonthRecord['data']>={}):MonthRecord=>({id:key,month_key:key,label,year,active:true,data:{...defaultDataForMonth(key,true),...patch}});
const line=(id:string,item:string,real:number,extra:Partial<LineItem>={}):LineItem=>({id,item,previsto:0,real,...extra});

test('seções principais seguem a ordem e os rótulos da produção',()=>{
 assert.deepEqual(PERSONAL_SECTIONS.map(s=>s[1]),['Visão geral','Meses','Patrimônio','Cartões','Auditoria']);
 assert.deepEqual(BUSINESS_SECTIONS.map(s=>s[0]),['overview','months']);
 assert.equal(sectionOf('overview'),'overview');assert.equal(sectionOf('dashboard'),'months');assert.equal(sectionOf('2027-09'),'months');assert.equal(sectionOf('audit'),'audit');
});

test('rotas por hash: leitura e escrita compatíveis com a produção',()=>{
 assert.deepEqual(routeFromHash('#dashboard'),{view:'overview'});
 assert.deepEqual(routeFromHash('#visao'),{view:'overview'});
 assert.deepEqual(routeFromHash('#auditoria'),{view:'audit'});
 assert.deepEqual(routeFromHash('#patrimonio'),{view:'investments'});
 assert.deepEqual(routeFromHash('#meses'),{view:'dashboard'});
 assert.deepEqual(routeFromHash('#meses/2027-09'),{view:'2027-09',month:'2027-09'});
 assert.deepEqual(routeFromHash('#meses/outubro'),{view:'outubro',month:'outubro'});
 assert.equal(routeFromHash('#meses/2027-13'),null);assert.equal(routeFromHash('#invite=abc'),null);assert.equal(routeFromHash(''),null);
 assert.equal(hashForView('overview'),'dashboard');assert.equal(hashForView('audit'),'auditoria');assert.equal(hashForView('dashboard'),'meses');assert.equal(hashForView('2027-09'),'meses/2027-09');assert.equal(hashForView('cards'),'cartoes');
});

test('saudação por horário, mês de referência e data sugerida',()=>{
 assert.equal(greeting(new Date(2026,9,1,8)),'Bom dia');assert.equal(greeting(new Date(2026,9,1,12)),'Boa tarde');assert.equal(greeting(new Date(2026,9,1,17,59)),'Boa tarde');assert.equal(greeting(new Date(2026,9,1,18)),'Boa noite');
 const months=[month('agosto','Agosto',2026),month('setembro','Setembro',2026),month('outubro','Outubro',2026)];
 const now=new Date(2026,8,15);
 assert.equal(referenceMonth(months,months,'',2026,now)?.month_key,'setembro');
 assert.equal(referenceMonth(months,months,'outubro',2026,now)?.month_key,'outubro');
 assert.equal(referenceMonth(months,months,'',2030,now)?.month_key,'agosto');
 assert.equal(referenceMonth([],months,'',2030,now)?.month_key,'agosto');
 assert.equal(defaultEntryDate('setembro',now),'2026-09-15');assert.equal(defaultEntryDate('2027-09',now),'2027-09-01');assert.equal(defaultEntryDate('x',now),'');
 assert.equal(monthIndex('2027-01'),2027*12+1);assert.equal(monthIndex('janeiro'),2027*12+1);assert.equal(monthIndex('nada'),0);
 assert.equal(monthForDate(months,'2026-10-03')?.month_key,'outubro');assert.equal(monthForDate(months,'2028-01-01'),undefined);
});

test('lançamento rápido grava no bloco certo, no formato da produção, e desfaz só a linha criada',()=>{
 const base=defaultDataForMonth('2027-09',true);
 const income=addQuickEntry(base,{id:'a',description:' Salário ',amount:1234.567,kind:'income',category:'variable',date:'2027-09-05'});
 assert.equal(income.block,'entradas');assert.deepEqual(income.data.entradas.at(-1),{id:'a',item:'Salário',previsto:0,real:1234.57,recordedOn:'2027-09-05'});
 const fixed=addQuickEntry(base,{id:'b',description:'Aluguel',amount:900,kind:'expense',category:'fixed',date:'2027-09-05'});
 assert.equal(fixed.block,'saidasFixos');assert.deepEqual(fixed.data.saidasFixos.at(-1),{id:'b',item:'Aluguel',previsto:0,real:900,recordedOn:'2027-09-05',pago:false});
 const variable=addQuickEntry(base,{id:'c',description:'Mercado',amount:50,kind:'expense',category:'variable',date:'2027-09-05'});
 assert.equal(variable.block,'saidasVariaveis');
 const card=addQuickEntry(base,{id:'d',description:'TV',amount:200,kind:'expense',category:'variable',date:'2027-09-05',cardId:'k1',installments:3});
 assert.equal(card.block,'parcelamentos');assert.deepEqual(card.data.parcelamentos.at(-1),{id:'d',item:'TV',previsto:200,real:0,recordedOn:'2027-09-05',pago:false,cardId:'k1',parcelasRestantes:3,parcelaAtual:1,totalParcelas:3});
 assert.equal(addQuickEntry(income.data,{id:'a',description:'Outro',amount:1,kind:'income',category:'variable',date:'2027-09-05'}).data,income.data,'mesmo id não duplica');
 assert.deepEqual(removeQuickEntry(fixed.data,'saidasFixos','b'),base);
 for(const bad of [{amount:0},{amount:-1},{amount:Number.NaN},{amount:2e12},{description:'  '},{description:'x'.repeat(161)},{date:'05/09/2027'},{id:''}])
  assert.throws(()=>addQuickEntry(base,{id:'z',description:'Ok',amount:10,kind:'expense',category:'variable',date:'2027-09-05',...bad}),/Confira o valor, a descrição e a data\./);
 for(const bad of [{installments:2},{installments:0},{installments:601,cardId:'k'},{installments:1.5,cardId:'k'},{installments:2,cardId:'k',category:'fixed' as const}])
  assert.throws(()=>addQuickEntry(base,{id:'z',description:'Ok',amount:10,kind:'expense',category:'variable',date:'2027-09-05',...bad}),/Parcelamento exige cartão e entre 1 e 600 parcelas\./);
});

test('notificações: offline, conflitos e despesas sem marcação de pagamento',()=>{
 const m=month('2027-09','Setembro',2027,{saidasFixos:[line('f1','Aluguel',900),line('f2','Luz',100,{pago:true}),line('f3','',30)],saidasVariaveis:[line('v1','Zero',0)],parcelamentos:[line('p1','TV',200)]});
 const list=buildNotifications(false,[{key:'months/2027-09',conflict:{month_key:'2027-09'}},{key:'months/2027-10'}],m);
 assert.deepEqual(list.map(n=>n.id),['offline','conflict-months/2027-09','2027-09-f1','2027-09-f3','2027-09-p1']);
 assert.equal(list[2].detail,'R$\u00a0900,00 sem marcação de pagamento');assert.equal(list[3].title,'Despesa pendente');assert.equal(list[1].view,'data');assert.equal(list[2].view,'2027-09');
 assert.deepEqual(buildNotifications(true,[],month('2027-09','Setembro',2027)),[]);
});

test('busca global encontra páginas, meses e lançamentos e respeita seções disponíveis',()=>{
 const months=[month('2027-09','Setembro',2027,{entradas:[line('e1','Salário Empresa',5000),line('e2','Sem valor',0)]})];
 assert.deepEqual(searchTargets(months,'salário'),[{label:'Salário Empresa · Setembro / 2027',view:'2027-09'}]);
 assert.deepEqual(searchTargets(months,'SETEMBRO').map(t=>t.view),['2027-09','2027-09']);
 assert.deepEqual(searchTargets(months,'',v=>v!=='cards'&&v!=='investments').slice(0,4).map(t=>t.label),['Visão geral','Meses e consolidados','Auditoria e projeções','Setembro de 2027']);
 assert.equal(searchTargets(months,'sem valor').length,0);
 const many=[...Array(30)].map((_,i)=>month(`2030-${String(i%12+1).padStart(2,'0')}`,'Mês',2030+i));
 assert.equal(searchTargets(many,'').length,20);
});

test('resumo copiável e ocultação de valores',()=>{
 const m=month('2027-09','Setembro',2027,{entradas:[line('e','S',1000)],saidasFixos:[line('f','A',300)],saidasVariaveis:[line('v','B',100)],parcelamentos:[line('p','C',50)]});
 assert.equal(monthSummaryText(m),'Valorum · Setembro / 2027\nRenda: R$\u00a01.000,00\nDespesas: R$\u00a0450,00\nSobra: R$\u00a0550,00');
 setMaskedValues(true);try{assert.equal(fmtBRL(1234),'R$ ••••••');assert.match(monthSummaryText(m),/Renda: R\$ ••••••/);}finally{setMaskedValues(false);}
 assert.equal(fmtBRL(1234),'R$\u00a01.234,00');
});

test('resumo da carteira para a visão geral: classes e saldo investido arredondado',()=>{
 const data={investRF:[line('r1','CDB',100.105)],investRV:[line('v1','Ações',50,{investment:{assetClass:'stock'}} as Partial<LineItem>),line('v2','FII',25,{investment:{assetClass:'fii'}} as Partial<LineItem>),line('v3','Antigo',10),line('v4','Estranho',5,{investment:{assetClass:'x'}} as Partial<LineItem>)]};
 const s=portfolioSummary(data);
 assert.deepEqual(s.totals,{stock:50,fii:25,fixed:100.105,unclassified:15});assert.equal(s.invested,190.11);
 assert.equal(money(0.1+0.2),0.3);assert.equal(money(-1.005),-1.01);
 assert.throws(()=>money(Number.NaN),/Valor monetário inválido\./);assert.throws(()=>money(1e13),/Valor monetário inválido\./);
});
