import {test} from 'node:test';
import assert from 'node:assert/strict';
import {projectInstallments} from '../src/lib/installments';
import {defaultDataForMonth,type MonthRecord} from '../src/lib/types';
const month=(key:string):MonthRecord=>({id:key,month_key:key,label:key,year:Number(key.slice(0,4)),active:true,data:defaultDataForMonth(key,true)});
const source=()=>{const m=month('2027-11');m.data.parcelamentos=[{id:'purchase',item:'Notebook',previsto:100,real:100,pago:true,parcelasRestantes:5}];return m;};
test('5 parcelas geram 4,3,2,1 na virada do ano sem duplicar despesa ou pagamento',()=>{
 const input=source(),before=JSON.stringify(input),out=projectInstallments([input]);
 assert.deepEqual(out.map(m=>m.data.parcelamentos[0].parcelasRestantes),[5,4,3,2,1]);
 assert.equal(out[4].month_key,'2028-03');assert.equal(JSON.stringify(input),before);
 for(const m of out.slice(1)){assert.equal(m.data.parcelamentos[0].real,0);assert.equal(m.data.parcelamentos[0].pago,false);assert.equal(m.data.parcelamentos[0].previsto,100);}
 assert.deepEqual(projectInstallments(out),out);
});
test('edição de uma cópia ancora os meses seguintes; cancelamento não altera passado',()=>{
 const out=projectInstallments([source()]);const copy=out[1].data.parcelamentos[0];out[1].data.parcelamentos[0]={...copy,installmentGenerated:false,parcelasRestantes:2,previsto:80};
 const edited=projectInstallments(out);assert.equal(edited[2].data.parcelamentos[0].parcelasRestantes,1);assert.equal(edited[2].data.parcelamentos[0].previsto,80);assert.equal(edited[3].data.parcelamentos.length,0);
 out[1].data.parcelamentos=[];out[1].data.stoppedInstallments=[copy.installmentSeries!];const stopped=projectInstallments(out);assert.equal(stopped[0].data.parcelamentos.length,1);assert.ok(stopped.slice(1).every(m=>m.data.parcelamentos.length===0));
});
test('lançamento manual futuro prevalece e não duplica; pagamentos registrados são preservados',()=>{
 const m=month('2027-12');m.data.parcelamentos=[{id:'manual',item:'Notebook',previsto:90,real:90,parcelasRestantes:3}];
 const out=projectInstallments([source(),m]);assert.equal(out[1].data.parcelamentos.length,1);assert.equal(out[2].data.parcelamentos[0].previsto,90);
 const saved=projectInstallments([source()]);saved[1].data.parcelamentos[0].real=75;saved[0].data.parcelamentos=[];
 assert.equal(projectInstallments(saved)[1].data.parcelamentos[0].real,75);
});

test('outubro com cinco parcelas atravessa meses preexistentes vazios até fevereiro',()=>{
 const start=month('2026-10');start.data.parcelamentos=[{id:'oct',item:'Compra',previsto:120,real:0,parcelasRestantes:5}];
 const november=month('2026-11');november.data.parcelamentos=[{id:'placeholder',item:'Compra',previsto:0,real:0,parcelasRestantes:0}];
 const out=projectInstallments([start,november,month('2027-03')]);
 assert.deepEqual(out.slice(0,5).map(m=>[m.month_key,m.data.parcelamentos[0].parcelasRestantes]),[['2026-10',5],['2026-11',4],['2026-12',3],['2027-01',2],['2027-02',1]]);
 assert.equal(out[1].data.parcelamentos.length,1);assert.equal(out[5].data.parcelamentos.length,0);
 assert.deepEqual(projectInstallments(out),out);
});
