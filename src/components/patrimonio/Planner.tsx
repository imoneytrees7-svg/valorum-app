import { useState, type FormEvent } from "react";
import { fmtBRL } from "../../lib/calc";
import { HISTORY_MONTHS, adjustment, analyzeHistory, formatMonths, planError, projectPlan, startingWealth, type PlanInput } from "../../lib/planner";
import type { PortfolioMonth } from "../../lib/portfolio";
import { Metric, NumberField } from "./fields";

const PERIODS = [12, 24, 36, 60, 120, 180, 240];
// Uma casa decimal, arredondada para cima: o ajuste mostrado nunca fica abaixo do necessário.
const pct = (v: number) => `${(Math.ceil(v * 1000 - 1e-6) / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const names = (months: PortfolioMonth[]) => months.map((m) => `${m.label}/${m.year}`).join(", ");

// "Planejador de renda e aportes" (T-0023): simula a meta e diz quanto ajustar nas contas. Não grava nada.
export default function Planner({ months, reference }: { months: PortfolioMonth[]; reference: PortfolioMonth }) {
  const [input, setInput] = useState<PlanInput>({ goal: 2000, contribution: 1500, yieldPct: 8, months: 60, reinvest: true });
  const [submitted, setSubmitted] = useState<PlanInput | null>(null);
  const [error, setError] = useState("");
  // Mudar um campo apaga o resultado: a tela nunca mostra números de outra simulação.
  const change = (patch: Partial<PlanInput>) => { setInput({ ...input, ...patch }); setSubmitted(null); setError(""); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = planError(input);
    setError(problem);
    setSubmitted(problem ? null : input);
  };
  return (
    <section className="investment-panel">
      <h2>Planejador de renda e aportes</h2>
      <p>Informe a sua meta. O app analisa os 3 meses anteriores ao mês de referência e mostra quanto ajustar nas suas contas para chegar lá. A simulação não altera nenhum lançamento.</p>
      <form className="planner-form" onSubmit={submit} noValidate>
        <div className="investment-form-grid">
          <NumberField label="Meta de renda mensal (R$)" value={shown(input.goal)} onChange={(v) => change({ goal: v ?? NaN })} />
          <NumberField label="Aporte mensal pretendido (R$)" value={shown(input.contribution)} onChange={(v) => change({ contribution: v ?? NaN })} />
          <NumberField label="Yield anual esperado (%)" value={shown(input.yieldPct)} onChange={(v) => change({ yieldPct: v ?? NaN })} />
          <label>
            Período
            <select value={input.months} onChange={(e) => change({ months: Number(e.target.value) })}>
              {PERIODS.map((m) => <option key={m} value={m}>{m} meses</option>)}
            </select>
          </label>
          <label>
            Dividendos
            <select value={String(input.reinvest)} onChange={(e) => change({ reinvest: e.target.value === "true" })}>
              <option value="true">Reinvestidos</option>
              <option value="false">Não reinvestidos</option>
            </select>
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="investment-actions"><button type="submit" className="planner-submit">Simular</button></div>
      </form>
      <div aria-live="polite">
        {submitted && <PlanResult input={submitted} months={months} reference={reference} />}
      </div>
    </section>
  );
}
const shown = (v: number) => (Number.isFinite(v) ? v : undefined);

function PlanResult({ input, months, reference }: { input: PlanInput; months: PortfolioMonth[]; reference: PortfolioMonth }) {
  const start = startingWealth(months, reference.month_key);
  const plan = projectPlan(start.value, input);
  const { used, skipped, average } = analyzeHistory(months, reference.month_key);
  const adjust = average && adjustment(average, plan.requiredContribution);
  const reachedInTime = plan.monthsToGoal !== null && plan.monthsToGoal <= input.months;
  return (
    <div className="planner-result">
      <div className="planner-answer">
        <h3>Quanto ajustar nas suas contas</h3>
        {!average || !adjust ? (
          <p>Não dá para calcular o ajuste: os 3 meses anteriores a {reference.label}/{reference.year} não têm receitas e gastos com valor real preenchido. Preencha ao menos um deles e simule de novo.</p>
        ) : plan.requiredContribution < 0.005 ? (
          <>
            <strong>Nenhum aporte necessário</strong>
            <p>{plan.monthsToGoal === 0 ? "O patrimônio atual já alcança a meta com esse yield." : `O patrimônio atual, com os dividendos reinvestidos, alcança a meta em até ${input.months} meses sem novos aportes.`}</p>
            {average.surplus < 0 && <p>Atenção: os seus gastos passam da renda em {fmtBRL(-average.surplus)} por mês. Para equilibrar as contas, reduza os gastos em {pct(-average.surplus / average.expenses)}.</p>}
          </>
        ) : adjust.gap === 0 ? (
          <>
            <strong>Nenhum ajuste necessário</strong>
            <p>A sua sobra média é de {fmtBRL(average.surplus)} por mês. Para chegar à meta em {input.months} meses, basta aportar {fmtBRL(plan.requiredContribution)} por mês.</p>
          </>
        ) : (
          <>
            {adjust.expenseCut <= 1
              ? <strong>Reduza seus gastos em {pct(adjust.expenseCut)}</strong>
              : <strong>Aumente sua renda em {pct(adjust.incomeRaise)}</strong>}
            {adjust.expenseCut <= 1
              ? <p>De {fmtBRL(average.expenses)} para {fmtBRL(average.expenses - adjust.gap)} por mês. Ou aumente a renda em {pct(adjust.incomeRaise)}, mantendo os gastos.</p>
              : <p>De {fmtBRL(average.income)} para {fmtBRL(average.income + adjust.gap)} por mês. Só cortar gastos não basta: faltam {fmtBRL(adjust.gap)} por mês, mais do que você gasta hoje. Aumentar o período também reduz o ajuste.</p>}
            <p>A meta em {input.months} meses exige aportar {fmtBRL(plan.requiredContribution)} por mês. A sua {average.surplus < 0 ? `média está negativa em ${fmtBRL(-average.surplus)}` : `sobra média é de ${fmtBRL(average.surplus)}`}, então faltam {fmtBRL(adjust.gap)}.</p>
            {adjust.variableCut !== null && adjust.variableCut <= 1 && <p>Mexendo só nos custos variáveis, o corte seria de {pct(adjust.variableCut)}.</p>}
          </>
        )}
      </div>
      <h3>Com o aporte de {fmtBRL(input.contribution)} por mês</h3>
      <p>
        {plan.monthsToGoal === 0 ? "O patrimônio atual já alcança a meta com esse yield."
          : plan.monthsToGoal === null ? "Com esse aporte, a meta não é alcançada nem em 100 anos."
          : `Você chega à meta em ${formatMonths(plan.monthsToGoal)}${reachedInTime ? ", dentro do período escolhido" : `, ou seja, ${formatMonths(plan.monthsToGoal - input.months)} depois do período escolhido`}.`}
        {average && input.contribution > 0 && input.contribution > average.surplus + 0.005
          ? average.surplus <= 0 ? " Atenção: hoje não há sobra média para fazer esse aporte." : ` Atenção: esse aporte é maior que a sua sobra média de ${fmtBRL(average.surplus)}.`
          : ""}
      </p>
      <div className="investment-metrics">
        <Metric label="Patrimônio necessário para a meta" value={fmtBRL(plan.wealthNeeded)} />
        <Metric label={`Patrimônio em ${input.months} meses`} value={fmtBRL(plan.finalPosition)} />
        <Metric label={`Renda mensal em ${input.months} meses`} value={fmtBRL(plan.finalIncome)} />
        <Metric label="Aporte necessário para cumprir o período" value={`${fmtBRL(plan.requiredContribution)}/mês`} />
      </div>
      {average && (
        <>
          <h3>Sua média mensal</h3>
          <div className="investment-metrics">
            <Metric label="Receitas" value={fmtBRL(average.income)} />
            <Metric label="Custos fixos" value={fmtBRL(average.fixed)} />
            <Metric label="Custos variáveis" value={fmtBRL(average.variable)} />
            <Metric label="Compras parceladas" value={fmtBRL(average.installments)} />
            <Metric label="Sobra" value={fmtBRL(average.surplus)} />
          </div>
          <p>Meses analisados ({used.length} de {HISTORY_MONTHS}): {names(used)}.{skipped.length > 0 && ` Fora da média, por falta de receita ou gasto registrado: ${names(skipped)}.`}</p>
        </>
      )}
      <p>
        {start.month ? `Ponto de partida: ${fmtBRL(start.value)} em ações e FIIs, saldo de ${start.month.label}/${start.month.year}.` : "Ponto de partida: R$ 0,00, porque ainda não há saldo de investimentos registrado."} Renda fixa e caixa ficam fora da conta. O cálculo usa o yield informado, constante, sem inflação, impostos ou variação de preço. É uma simulação, não uma garantia de resultado nem recomendação de investimento.
      </p>
    </div>
  );
}
