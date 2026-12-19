import {test} from 'node:test';
import assert from 'node:assert/strict';
import {financialHealth,latestInvestmentSnapshot} from '../src/lib/health';
import {defaultDataForMonth,type MonthRecord} from '../src/lib/types';
function data(income:number,expense:number,investment:number){const d=defaultDataForMonth('2027-08',true);for(const rows of Object.values(d))if(Array.isArray(rows))for(const r of rows)r.real=0;d.entradas[0].real=income;d.saidasFixos[0].real=expense;d.investRF[0].real=investment;return d;}
test('dados vazios ou sem despesas não recebem nota saudável',()=>{assert.equal(financialHealth(data(0,0,0)).score,null);assert.equal(financialHealth(data(5000,0,30000)).score,null);});
test('patrimônio acumulado nunca reduz a sobra e melhora cobertura',()=>{const a=financialHealth(data(6600,3721.11,3006)),b=financialHealth(data(6600,3721.11,30060));assert.ok(Math.abs(a.balance-2878.89)<0.001);assert.equal(b.balance,a.balance);assert.ok(b.score!>a.score!);});
test('patrimônio alto não mascara déficit nem folga insuficiente',()=>{assert.ok(financialHealth(data(1000,1100,100000)).score!<25);assert.ok(financialHealth(data(1000,950,100000)).score!<50);});
test('previsto informativo não duplica parcelas',()=>{const d=data(5000,2500,15000),h=financialHealth(d);assert.equal(h.score,100);d.parcelamentos.push({id:'parcela',item:'Fatura',previsto:900,real:0});assert.equal(financialHealth(d).score,h.score);d.parcelamentos[0].real=900;assert.equal(financialHealth(d).balance,1600);});
test('consolidado usa último saldo, preservando saldo zero confirmado',()=>{const row=(key:string,amount:number):MonthRecord=>({id:key,month_key:key,label:key,year:2027,active:true,data:data(5000,2000,amount)});const a=row('2027-08',3000),b=row('2027-09',4000),c=row('2027-10',0);assert.equal(latestInvestmentSnapshot([b,a,c])?.data.investRF[0].real,4000);c.data.investmentBalanceRecorded=true;assert.equal(latestInvestmentSnapshot([b,a,c])?.data.investRF[0].real,0);});
