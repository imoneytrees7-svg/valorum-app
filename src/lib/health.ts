import {computeSummary} from './calc';
import {calendarMonth} from './calendar';
import type {MonthData,MonthRecord} from './types';
export function hasInvestmentSnapshot(data:MonthData) {
 return data.investmentBalanceRecorded===true||computeSummary(data).totalInvestido!==0;
}
export function latestInvestmentSnapshot(months:MonthRecord[]) {
 return months.filter(m=>hasInvestmentSnapshot(m.data)).sort((a,b)=>{const x=calendarMonth(a.month_key),y=calendarMonth(b.month_key);return (y?y.year*12+y.month:0)-(x?x.year*12+x.month:0);})[0];
}
export function financialHealth(data:MonthData) {
 const summary=computeSummary(data);
 const income=summary.rendaBruta, expenses=summary.totalSaidas;
 const balance=income-expenses;
 const expenseRate=income>0?expenses/income:0;
 const coverage=expenses>0?summary.totalInvestido/expenses:null;
 const clamp=(n:number)=>Math.max(0,Math.min(1,n));
 const hasNegative=[...data.entradas,...data.saidasFixos,...data.saidasVariaveis,...data.parcelamentos,...data.investRF,...data.investRV].some(i=>!Number.isFinite(i.real)||i.real<0);
 const enough=income>0&&expenses>0&&!hasNegative;
 // 80 points for monthly surplus; 20 for accumulated portfolio coverage.
 let score=enough?Math.round(80*clamp(balance/income/0.35)+20*clamp((coverage??0)/6)):null;
 if(score!==null&&balance<0) score=Math.min(score,24);
 else if(score!==null&&balance/income<0.10) score=Math.min(score,49);
 const label=score===null?'Dados insuficientes':score<25?'Crítica':score<50?'Atenção':score<75?'Em equilíbrio':'Saudável';
 return {summary,balance,expenseRate,coverage,score,label,hasNegative};
}
