import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings,forecast,audit,calcularPatrimonioFinal,loadSettings,normalizeSettings} from '../src/lib/forecast';
import seed from './fixture';
import type {MonthRecord} from '../src/lib/types';
const month=seed.tables.months.find(m=>m.month_key==='setembro') as MonthRecord;
const base={...defaultSettings(month),startMonth:'2026-10',horizon:6};
await test('exclui FGTS da recorrência e preserva parcelas informativas',()=>{const rows=forecast(month,base,false);assert.equal(rows[0].income,4500);assert.equal(rows[0].expenses,3721.11);assert.equal(rows[0].contribution,778.89);assert.equal(rows[5].totalContributions,4673.34);assert.equal(rows[5].assets,7679.34);assert.equal(audit(month,undefined,base).requiredAdjustment,796.11);});
await test('redução de faturas aumenta capacidade sem descontar parcelas duas vezes',()=>{const rows=forecast(month,{...base,variableCutPct:10},true);assert.equal(rows[0].expenses,3539.01);assert.equal(rows[0].contribution,960.99);});
await test('aporte fica limitado à meta e preserva folga de caixa',()=>{const rows=forecast(month,{...base,monthlyContribution:10000,cashBuffer:500},true);assert.equal(rows[0].contribution,278.89);assert.ok(rows[0].cashLeft>=500);});
await test('cenário deficitário não cria aporte negativo nem inventa dívida',()=>{const rows=forecast(month,{...base,cashBuffer:1000,initialAssets:2000},false);assert.equal(rows[0].contribution,0);assert.equal(rows[0].deficit,221.11);assert.equal(rows[5].assets,2000);});
await test('retorno hipotético é aplicado antes do aporte no fim do mês',()=>{const rows=forecast(month,{...base,initialAssets:1000,monthlyReturnPct:1},false);assert.equal(rows[0].assets,1788.89);assert.equal(rows[1].assets,2585.67);});
await test('projeção atravessa dezembro sem usar o ano legado como futuro',()=>{const rows=forecast(month,{...base,startMonth:'2026-12',horizon:3},false);assert.match(rows[0].month,/2026/);assert.match(rows[1].month,/2027/);assert.deepEqual(forecast(month,{...base,startMonth:''},false),[]);});
await test('simular não altera o mês nem os lançamentos futuros',()=>{const before=JSON.stringify(month);forecast(month,{...base,monthlyContribution:1000,fixedCutPct:20},true);assert.equal(JSON.stringify(month),before);});

await test('fórmula solicitada: VP, aporte no fim do mês, juros e período',()=>{
 const args={patrimonioInicial:10000,aporteMensal:500,taxaMensalPct:1,meses:12};
 const expected=10000*1.01**12+500*((1.01**12-1)/0.01);
 assert.ok(Math.abs(calcularPatrimonioFinal(args)-expected)<1e-8);
 assert.equal(calcularPatrimonioFinal({...args,taxaMensalPct:0}),16000);
 assert.equal(calcularPatrimonioFinal({...args,meses:0}),10000);
 assert.equal(calcularPatrimonioFinal({...args,taxaMensalPct:-100}),500);
 assert.ok(Math.abs(calcularPatrimonioFinal({...args,taxaMensalPct:1e-12})-16000)<1e-6);
});
await test('aporte pretendido não aumenta renda; teto da meta e da folga são respeitados',()=>{
 const small=forecast(month,{...base,monthlyContribution:100,initialAssets:1000,horizon:120},true);
 assert.equal(small[0].income,4500);assert.equal(small[0].contribution,100);
 assert.equal(small.length,120);assert.equal(small[119].assets,13000);
 const limited=forecast(month,{...base,monthlyContribution:2000,targetPct:10},true);
 assert.equal(limited[0].contribution,450);
 assert.equal(forecast(month,{...base,monthlyContribution:0},true)[0].contribution,0);
});
await test('cenários antigos não convertem renda extra em aporte; novo período padrão é 12',()=>{
 assert.equal(defaultSettings(month).horizon,12);
 const legacy={...month,data:{...month.data,forecastSettings:{...base,monthlyContribution:undefined,extraIncome:9000,horizon:24}}} as unknown as MonthRecord;
 const loaded=loadSettings(legacy);
 assert.equal(loaded.monthlyContribution,1575);assert.equal(loaded.horizon,24);
 assert.equal('extraIncome' in loaded,false);
 assert.equal(normalizeSettings({...base,horizon:36.7}).horizon,36);
 assert.equal(normalizeSettings({...base,horizon:0}).horizon,1);
 assert.throws(()=>calcularPatrimonioFinal({patrimonioInicial:1,aporteMensal:1,taxaMensalPct:1,meses:1.5}));
});
