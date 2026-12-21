// Planejador (T-0023): projeção da meta, média dos 3 meses anteriores e % de ajuste.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultDataForMonth} from '../src/lib/types';
import {projectInstallments} from '../src/lib/installments';
import type {PortfolioData,PortfolioMonth} from '../src/lib/portfolio';
import {adjustment,analyzeHistory,formatMonths,planError,projectPlan,startingWealth,type PlanInput} from '../src/lib/planner';

const near=(a:number,b:number,e=0.01)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const input=(p:Partial<PlanInput>={}):PlanInput=>({goal:2000,contribution:1500,yieldPct:10,months:60,reinvest:true,...p});
const line=(real:number,previsto=0)=>[{id:'x'+real,item:'x',previsto,real}];
const month=(key:string,income:number,fixed=0,variable=0,extra:Partial<PortfolioData>={}):PortfolioMonth=>({id:key,month_key:key,label:key,year:Number(key.slice(0,4)),active:true,data:{...defaultDataForMonth(key,true),investRF:[],investRV:[],parcelamentos:[],entradas:line(income),saidasFixos:line(fixed),saidasVariaveis:line(variable),...extra}});
const stocks=(real:number)=>({investmentBalanceRecorded:true,investRV:[{id:'a',item:'A',previsto:0,real,investment:{assetClass:'stock' as const}}],investRF:[{id:'f',item:'CDB',previsto:0,real:999}]});

test('exemplo do pedido: R$ 2.000/mês, yield 10%, R$ 1.500 por 60 meses com reinvestimento',()=>{
 const r=projectPlan(0,input());
 near(r.wealthNeeded,240000);near(r.finalPosition,116155.61,1);near(r.finalIncome,967.96,0.1);
 near(r.requiredContribution,3099.29,0.1);assert.equal(r.monthsToGoal,103);
 // Aportar o valor necessário chega à meta no último mês do período, e um pouco menos não chega.
 assert.equal(projectPlan(0,input({contribution:r.requiredContribution})).monthsToGoal,60);
 assert.equal(projectPlan(0,input({contribution:r.requiredContribution-1})).monthsToGoal,61);
});
test('sem reinvestimento, saldo inicial, meta já alcançada e meta inalcançável',()=>{
 const r=projectPlan(60000,input({reinvest:false}));
 near(r.finalPosition,150000);near(r.requiredContribution,3000);assert.equal(r.monthsToGoal,120);
 assert.deepEqual([projectPlan(240000,input()).monthsToGoal,projectPlan(240000,input()).requiredContribution],[0,0]);
 assert.equal(projectPlan(0,input({contribution:0})).monthsToGoal,null);
 // Sem aporte, o saldo reinvestido cresce até a meta depois do período.
 assert.ok(projectPlan(100000,input({contribution:0,months:12})).monthsToGoal!>12);
});
test('campos inválidos são recusados',()=>{
 assert.equal(planError(input()),'');
 for(const bad of [{goal:0},{goal:NaN},{contribution:-1},{contribution:NaN},{yieldPct:0},{yieldPct:101},{yieldPct:NaN},{months:0},{months:1.5}])assert.notEqual(planError(input(bad)),'',JSON.stringify(bad));
 assert.throws(()=>projectPlan(0,input({yieldPct:0})),/yield anual/);assert.throws(()=>projectPlan(-1,input()),/Saldo inicial/);
});
test('média usa só os 3 meses anteriores, atravessa a virada do ano e ignora o mês de referência',()=>{
 const all=[month('2028-02',1,1),month('2028-01',6000,3000,900),month('2027-12',5000,3000,600),month('2027-11',4000,3000,300),month('2027-10',99999,1)];
 const h=analyzeHistory(all,'2028-02');
 assert.deepEqual(h.used.map(m=>m.month_key),['2027-11','2027-12','2028-01']);assert.deepEqual(h.skipped,[]);
 near(h.average!.income,5000);near(h.average!.expenses,3600);near(h.average!.variable,600);near(h.average!.surplus,1400);
});
test('mês incompleto sai da média e é informado; sem mês válido não há média',()=>{
 const all=[month('2027-09',0,0),month('2027-10',5000,0),month('2027-11',5000,4000)];
 const h=analyzeHistory(all,'2027-12');
 assert.deepEqual(h.used.map(m=>m.month_key),['2027-11']);assert.deepEqual(h.skipped.map(m=>m.month_key),['2027-09','2027-10']);near(h.average!.surplus,1000);
 assert.equal(analyzeHistory(all.slice(0,2),'2027-12').average,null);assert.equal(analyzeHistory([],'2027-12').average,null);
});
test('ajuste: % dos gastos, dos variáveis e da renda; sobra suficiente, negativa e corte impossível',()=>{
 const avg={income:5000,fixed:3000,variable:600,installments:400,expenses:4000,surplus:1000};
 const a=adjustment(avg,1500);near(a.gap,500);near(a.expenseCut,0.125,1e-9);near(a.variableCut!,500/600,1e-9);near(a.incomeRaise,0.1,1e-9);
 assert.equal(adjustment(avg,1000).gap,0);assert.equal(adjustment(avg,200).expenseCut,0);
 near(adjustment({...avg,income:3500,surplus:-500},1500).gap,2000);
 assert.ok(adjustment(avg,6000).expenseCut>1);assert.equal(adjustment({...avg,variable:0},1500).variableCut,null);
});
test('ponto de partida: último saldo registrado até a referência, só ações e FIIs',()=>{
 const all=[month('2027-10',1,1,0,stocks(5000)),month('2027-11',1,1),month('2027-12',1,1,0,stocks(8000))];
 assert.equal(startingWealth(all,'2027-11').value,5000);assert.equal(startingWealth(all,'2027-11').month!.month_key,'2027-10');
 assert.equal(startingWealth(all,'2027-12').value,8000);assert.deepEqual(startingWealth(all,'2027-09'),{value:0,month:null});
});
test('prazo por extenso',()=>{assert.deepEqual([103,12,1,24,13,0].map(formatMonths),['8 anos e 7 meses','1 ano','1 mês','2 anos','1 ano e 1 mês','0 meses']);});
test('mês só com renda e parcela projetada não entra na média (passa por projectInstallments)',()=>{
 const buy={id:'g',item:'Geladeira',previsto:100,real:100,parcelasRestantes:3,parcelaAtual:1,totalParcelas:3,cardId:'c1',cardPurchase:true};
 const all=projectInstallments([month('2027-09',5000,4000,0,{parcelamentos:[buy]}),month('2027-10',5000),month('2027-11',5000,4000)]);
 const oct=all.find(m=>m.month_key==='2027-10')!;assert.equal(oct.data.parcelamentos[0].real,100);
 const h=analyzeHistory(all,'2027-12');
 assert.deepEqual(h.used.map(m=>m.month_key),['2027-09','2027-11']);assert.deepEqual(h.skipped.map(m=>m.month_key),['2027-10']);near(h.average!.expenses,4100);
 oct.data.parcelamentos[0].pago=true;assert.equal(analyzeHistory(all,'2027-12').used.length,3,'parcela paga conta como gasto registrado');
});
test('yield quase zero é recusado',()=>{assert.match(planError(input({yieldPct:1e-13})),/0,01%/);assert.equal(planError(input({yieldPct:0.01})),'');});
