import {calendarMonth} from './calendar';
import {defaultDataForMonth,type MonthRecord,type LineItem} from './types';
const ordinal=(key:string)=>{const m=calendarMonth(key);return m?m.year*12+m.month-1:0;};
const count=(row:LineItem)=>Math.max(0,Math.min(600,Math.trunc(row.parcelasRestantes||0)));
const name=(row:LineItem)=>row.item.trim().toLocaleLowerCase('pt-BR');
/** Forecasts are derived from saved anchors; never copy paid/actual amounts forward. */
export function projectInstallments(input:MonthRecord[]):MonthRecord[]{
 const byDate=new Map(input.map(m=>[ordinal(m.month_key),{...m,data:{...m.data,parcelamentos:[...m.data.parcelamentos]}}]));
 for(const m of input)for(const row of m.data.parcelamentos){
  if(row.installmentGenerated)continue;
  for(let step=1;step<count(row);step++){
   const n=ordinal(m.month_key)+step;
   if(byDate.has(n))continue;
   const year=Math.floor(n/12),key=`${year}-${String(n%12+1).padStart(2,'0')}`,meta=calendarMonth(key)!;
   byDate.set(n,{id:key,month_key:key,label:meta.label,year,active:true,data:defaultDataForMonth(key,true)});
  }
 }
 const active=new Map<string,{row:LineItem;start:number}>();
 return [...byDate].sort(([a],[b])=>a-b).map(([n,m])=>{
  const stored=m.data.parcelamentos;
  for(const key of m.data.stoppedInstallments??[])active.delete(key);
  const manual=stored.filter(r=>!r.installmentGenerated).filter(row=>{
   // A blank pre-existing row must not stop an active schedule with the same name.
   const placeholder=count(row)===0&&!row.installmentSeries&&!row.previsto&&!row.real&&!row.pago;
   return !(placeholder&&name(row)&&[...active.values()].some(a=>name(a.row)===name(row)&&count(a.row)>(n-a.start)));
  });
  for(const row of manual){
   const key=row.installmentSeries??`${m.month_key}:${row.id}`;
   // Existing manual entries take precedence over inferred copies with the same description.
   for(const [id,a] of active)if(id===key||(name(row)&&name(row)===name(a.row)))active.delete(id);
   if(count(row)>0)active.set(key,{row:{...row,installmentSeries:key},start:n});
  }
  const copies:LineItem[]=[];
  for(const [key,a] of active){
   const remaining=count(a.row)-(n-a.start);
   if(remaining<=0){active.delete(key);continue;}
   if(a.start===n)continue;
   const saved=stored.find(r=>r.installmentGenerated&&r.installmentSeries===key);
   copies.push({...a.row,id:`installment:${key}:${m.month_key}`,installmentSeries:key,installmentGenerated:true,parcelasRestantes:remaining,parcelaAtual:(a.row.parcelaAtual||0)+(n-a.start),real:saved?.real??0,pago:saved?.pago??false});
  }
  const recorded=stored.filter(r=>r.installmentGenerated&&(r.real!==0||r.pago)&&!copies.some(c=>c.installmentSeries===r.installmentSeries));
  return {...m,data:{...m.data,parcelamentos:[...manual,...copies,...recorded]}};
 });
}
