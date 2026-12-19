import {calendarMonth} from './calendar';
import { computeSummary } from './calc';
import type { MonthRecord } from './types';
export interface ForecastSettings {
  referenceKey: string;
  startMonth: string;
  horizon: number;
  excludedIncomeIds: string[];
  monthlyContribution: number;
  fixedCutPct: number;
  variableCutPct: number;
  cashBuffer: number;
  targetPct: number;
  initialAssets: number;
  monthlyReturnPct: number;
}
export interface ForecastRow { month: string; income: number; expenses: number; capacity: number; target: number; contribution: number; cashLeft: number; deficit: number; assets: number; totalContributions: number }
const money=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
const bound=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,Number.isFinite(n)?n:min));
export function normalizeSettings(s:ForecastSettings):ForecastSettings {
 const {extraIncome: _retired,...current}=s as ForecastSettings & {extraIncome?:number};
 return {...current,horizon:Math.trunc(bound(s.horizon,1,600)),monthlyContribution:bound(s.monthlyContribution,0,1e9),fixedCutPct:bound(s.fixedCutPct,0,100),variableCutPct:bound(s.variableCutPct,0,100),cashBuffer:bound(s.cashBuffer,0,1e9),targetPct:bound(s.targetPct,0,100),initialAssets:bound(s.initialAssets,0,1e12),monthlyReturnPct:bound(s.monthlyReturnPct,-100,100)};
}
export function defaultSettings(month:MonthRecord):ForecastSettings {
 const date=new Date(); date.setDate(1);date.setMonth(date.getMonth()+1);
 const meta=calendarMonth(month.month_key);
 if(meta){const afterReference=new Date(meta.year,meta.month,1);if(afterReference>date) date.setTime(afterReference.getTime());}
 return {referenceKey:month.month_key,startMonth:`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`,horizon:12,excludedIncomeIds:month.data.entradas.filter(i=>/fgts|resgate|extra|bonus|bônus|13[ºo]?|indeniza/i.test(i.item)).map(i=>i.id),monthlyContribution:money(month.data.entradas.filter(i=>!/fgts|resgate|extra|bonus|bônus|13[ºo]?|indeniza/i.test(i.item)).reduce((sum,i)=>sum+(i.real||0),0)*0.35),fixedCutPct:0,variableCutPct:0,cashBuffer:0,targetPct:35,initialAssets:computeSummary(month.data).totalInvestido,monthlyReturnPct:0};
}
// Existing extraIncome values represented income, never contributions.
export function loadSettings(month:MonthRecord):ForecastSettings {
 const saved=month.data.forecastSettings;
 const defaults=defaultSettings(month);
 const merged={...defaults,...saved,referenceKey:month.month_key};
 return normalizeSettings({...merged,monthlyContribution:saved?.monthlyContribution??defaults.monthlyContribution});
}
export function calcularPatrimonioFinal({patrimonioInicial,aporteMensal,taxaMensalPct,meses}:{patrimonioInicial:number;aporteMensal:number;taxaMensalPct:number;meses:number}):number {
 if(![patrimonioInicial,aporteMensal,taxaMensalPct,meses].every(Number.isFinite)||patrimonioInicial<0||aporteMensal<0||taxaMensalPct< -100||!Number.isInteger(meses)||meses<0||meses>600)throw Error('Parâmetros inválidos para a projeção.');
 if(meses===0)return patrimonioInicial;
 const i=taxaMensalPct/100;
 if(i===0)return patrimonioInicial+aporteMensal*meses;
 if(i===-1)return aporteMensal;
 const growth=Math.expm1(meses*Math.log1p(i));
 const value=patrimonioInicial*(1+growth)+aporteMensal*(growth/i);
 if(!Number.isFinite(value))throw Error('Valores acima do limite da simulação.');
 return value;
}
export function forecast(month:MonthRecord, raw:ForecastSettings, improved:boolean):ForecastRow[] {
 const s=normalizeSettings(raw);const summary=computeSummary(month.data);
 const recurring=month.data.entradas.filter(i=>!s.excludedIncomeIds.includes(i.id)).reduce((n,i)=>n+(i.real||0),0);
 const income=money(recurring);
 const expenses=money(summary.totalFixos*(1-(improved?s.fixedCutPct:0)/100)+summary.totalVariaveis*(1-(improved?s.variableCutPct:0)/100)+summary.totalParcelamentos);
 const capacity=money(Math.max(0,income-expenses-s.cashBuffer));const target=money(Math.max(0,income*s.targetPct/100));const contribution=money(Math.min(capacity,target,...(improved?[s.monthlyContribution]:[])));
 const match=/^(\d{4})-(0[1-9]|1[0-2])$/.exec(s.startMonth);if(!match) return [];
 
 return Array.from({length:s.horizon},(_,index)=>{
   const date=new Date(Number(match[1]),Number(match[2])-1+index,1);
   const totalContributions=money(contribution*(index+1));
   const assets=money(calcularPatrimonioFinal({patrimonioInicial:s.initialAssets,aporteMensal:contribution,taxaMensalPct:s.monthlyReturnPct,meses:index+1}));
   return {month:date.toLocaleDateString('pt-BR',{month:'short',year:'numeric'}),income,expenses,capacity,target,contribution,cashLeft:money(income-expenses-contribution),deficit:money(Math.max(0,expenses+s.cashBuffer-income)),assets,totalContributions};
 });
}
export function audit(month:MonthRecord, previous:MonthRecord|undefined, settings:ForecastSettings) {
 const summary=computeSummary(month.data);const current=forecast(month,settings,false)[0];
 const excluded=month.data.entradas.filter(i=>settings.excludedIncomeIds.includes(i.id)).reduce((n,i)=>n+i.real,0);
 const costs=[...month.data.saidasFixos.map(i=>({...i,category:'Fixo'})),...month.data.saidasVariaveis.map(i=>({...i,category:'Variável / fatura'})),...month.data.parcelamentos.map(i=>({...i,category:'Parcela fora da fatura'}))].filter(i=>i.real>0).sort((a,b)=>b.real-a.real);
 const prior=previous?computeSummary(previous.data):null;
 return {summary,excluded,costs,previousExpenses:prior?.totalSaidas??null,expenseChange:prior&&prior.totalSaidas>0?summary.totalSaidas/prior.totalSaidas-1:null,requiredAdjustment:current?money(Math.max(0,current.expenses+settings.cashBuffer+current.target-current.income)):0,monthlyBalance:money(summary.saldoLivre),informational:month.data.parcelamentos.filter(i=>i.real===0&&i.previsto>0)};
}
