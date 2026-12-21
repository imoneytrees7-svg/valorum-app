import type {MonthData,MonthRecord} from '../lib/types';
import {financialHealth,hasInvestmentSnapshot} from '../lib/health';
import {fmtBRL,fmtPct} from '../lib/calc';
import {calendarMonth} from '../lib/calendar';
export default function FinancialHealth({data,monthKey,previous}:{data:MonthData;monthKey:string;previous?:MonthRecord}) {
 const h=financialHealth(data),p=previous?financialHealth(previous.data):null;
 const meta=calendarMonth(monthKey);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).formatToParts(new Date());
 const nowYear=Number(today.find(x=>x.type==='year')?.value),nowMonth=Number(today.find(x=>x.type==='month')?.value);
 const period=meta?meta.year*12+meta.month:0,now=nowYear*12+nowMonth;
 const timing=period===now?'Mês corrente • leitura parcial':period>now?'Mês futuro • cenário cadastrado':'Mês anterior • valores registrados';
 const assetDelta=previous&&hasInvestmentSnapshot(previous.data)&&hasInvestmentSnapshot(data)?h.summary.totalInvestido-financialHealth(previous.data).summary.totalInvestido:null;
 const color=h.score===null?'#64748b':h.score<25?'#e11d48':h.score<50?'#d97706':h.score<75?'#0284c7':'#059669';
 const delta=h.score!==null&&p?.score!==null&&p?.score!==undefined?h.score-p.score:null;
 return <section aria-label="Termômetro de saúde financeira" className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
  <header><h3 className="text-sm font-bold text-slate-800">Termômetro de saúde financeira</h3><p className="text-[11px] text-slate-500 mt-1">{timing}</p></header>
  <div className="flex items-center justify-between gap-3"><span className="text-xl font-bold" style={{color}}>{h.label}</span><span className="font-bold text-2xl tabular-nums" style={{color}}>{h.score===null?'—':h.score}<small className="text-xs text-slate-400 font-normal"> / 100</small></span></div>
  <div className="pt-2">
   <div role={h.score===null?undefined:'meter'} aria-label="Índice de saúde financeira" aria-valuemin={0} aria-valuemax={100} aria-valuenow={h.score??undefined} aria-valuetext={`${h.label}: ${h.score??'sem nota'}`} className="relative h-4 rounded-full" style={{background:'linear-gradient(to right,#fb7185 0%,#fbbf24 40%,#38bdf8 65%,#10b981 100%)',opacity:h.score===null?0.35:1}}>
    {h.score!==null&&<span className="absolute top-1/2 w-2 h-7 rounded border-2 border-white bg-slate-900 shadow" style={{left:`${Math.max(1,Math.min(99,h.score))}%`,transform:'translate(-50%,-50%)'}}/>}
   </div><div className="flex justify-between mt-2 text-[10px] text-slate-500"><span>Crítica</span><span>Atenção</span><span>Equilíbrio</span><span>Saudável</span></div>
  </div>
  <dl className="space-y-2 text-xs">
   {[['Despesas / receita',h.summary.rendaBruta>0?fmtPct(h.expenseRate):'Sem receita'],['Patrimônio investido acumulado',fmtBRL(h.summary.totalInvestido)],['Cobertura patrimonial das despesas',h.coverage===null?'Sem despesas':`${h.coverage.toFixed(1)} meses`],['Sobra do mês',fmtBRL(h.balance)],['Despesas sem marcação de pagamento',fmtBRL(h.summary.totalDevido)]].map(([label,value])=><div key={label} className="flex justify-between gap-3 border-b border-slate-100 pb-2"><dt className="text-slate-500">{label}</dt><dd className="shrink-0 whitespace-nowrap text-right font-semibold">{value}</dd></div>)}
  </dl>
  <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700 space-y-2">
   {h.hasNegative?<p>Revise os valores negativos ou inválidos antes de interpretar a nota.</p>:h.summary.rendaBruta<=0?<p>Registre as receitas para avaliar o mês.</p>:h.summary.totalSaidas<=0?<p>Registre as despesas para uma avaliação completa.</p>:h.balance<0?<p>As despesas excedem a renda em <b>{fmtBRL(-h.balance)}</b>. O patrimônio acumulado não foi descontado nem usado para esconder esse déficit.</p>:<p>{h.balance/h.summary.rendaBruta<0.10?'A sobra está abaixo de 10% da renda. Reveja as despesas para aumentar a folga mensal.':h.balance/h.summary.rendaBruta<0.35?'O mês está positivo, mas a capacidade de poupança está abaixo da referência de 35%.':'A sobra do mês alcança a referência de 35% da renda.'} Os investimentos são patrimônio acumulado, sem débito na sobra.</p>}
   <p>{assetDelta===null?'Evolução patrimonial: informe saldos nos dois meses consecutivos para comparar.':`Variação patrimonial: ${assetDelta>0?'+':''}${fmtBRL(assetDelta)} frente ao mês anterior. Pode incluir aportes, resgates e oscilações; não equivale a rendimento ou aporte mensal.`}</p>
   <p>A cobertura compara o patrimônio com as despesas registradas. Não significa reserva disponível: liquidez e riscos dos ativos não foram informados.</p>
   <p>{delta===null?'Comparação indisponível: é preciso ter receitas e despesas nos dois meses consecutivos.':`${delta>0?'+':''}${delta} pontos em relação a ${previous!.label} de ${previous!.year}. A comparação usa os totais registrados; meses incompletos podem distorcer a tendência.`}</p>
  </div>
  <details className="text-[11px] text-slate-500"><summary className="cursor-pointer font-semibold">Como a nota é calculada</summary><p className="mt-2">Índice próprio: até 80 pontos pela sobra mensal (máximo com sobra de 35% da renda) e até 20 pela cobertura patrimonial (máximo com investimentos equivalentes a 6 meses de despesas). Essas referências são parâmetros do painel, não uma avaliação profissional. O saldo de investimentos nunca é descontado da renda e não é somado entre meses.</p><p className="mt-2">Faixas: 0–24 crítica; 25–49 atenção; 50–74 equilíbrio; 75–100 saudável. Déficit mensal limita a nota a 24; sobra menor que 10% limita a 49. Dados incompletos não recebem nota. Previsto das parcelas não entra. Usa os valores Real registrados, sem estimar o fechamento; não inclui dívidas ou riscos não cadastrados.</p></details>
 </section>;
}
