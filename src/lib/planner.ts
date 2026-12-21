// Planejador de renda e aportes (T-0023): projeta a meta de renda e compara o aporte necessário com a
// média dos 3 meses anteriores ao mês de referência. Só calcula; não grava nada.
import { computeSummary } from "./calc";
import { monthIndex } from "./navigation";
import { hasRecordedBalance, portfolio, type PortfolioMonth } from "./portfolio";

export const HISTORY_MONTHS = 3;
const MAX_MONTHS = 1200;

export type PlanInput = { goal: number; contribution: number; yieldPct: number; months: number; reinvest: boolean };

/** Mensagem do primeiro campo inválido; "" quando dá para simular. */
export function planError(p: PlanInput): string {
  if (!Number.isFinite(p.goal) || p.goal <= 0) return "Informe uma meta de renda maior que zero.";
  if (!Number.isFinite(p.contribution) || p.contribution < 0) return "Informe um aporte mensal igual ou maior que zero.";
  if (!Number.isFinite(p.yieldPct) || p.yieldPct < 0.01 || p.yieldPct > 100) return "Informe um yield anual entre 0,01% e 100%.";
  if (!Number.isInteger(p.months) || p.months < 1 || p.months > MAX_MONTHS) return "Período inválido.";
  return "";
}

/**
 * Yield constante, dividido por 12, com o aporte no fim de cada mês. Com reinvestimento o provento volta
 * para a posição; sem ele, só os aportes aumentam a posição.
 */
export function projectPlan(start: number, p: PlanInput) {
  const error = planError(p);
  if (error) throw Error(error);
  if (!Number.isFinite(start) || start < 0) throw Error("Saldo inicial inválido.");
  const rate = p.yieldPct / 100 / 12, growth = p.reinvest ? 1 + rate : 1;
  const wealthNeeded = p.goal / rate;
  const reached = (v: number) => v >= wealthNeeded - 0.005;
  let position = start, finalPosition = start;
  let monthsToGoal: number | null = reached(start) ? 0 : null;
  for (let month = 1; month <= MAX_MONTHS && (month <= p.months || monthsToGoal === null); month++) {
    position = position * growth + p.contribution;
    if (month === p.months) finalPosition = position;
    if (monthsToGoal === null && reached(position)) monthsToGoal = month;
  }
  const compound = growth ** p.months;
  const perUnit = p.reinvest ? (compound - 1) / rate : p.months;
  return {
    wealthNeeded,
    finalPosition,
    finalIncome: finalPosition * rate,
    /** null: não chega em 100 anos com o aporte informado. */
    monthsToGoal,
    requiredContribution: Math.max(0, (wealthNeeded - start * compound) / perUnit),
  };
}

/** Ações e FIIs do último saldo registrado até o mês de referência (o mês pode ainda não ter saldo). */
export function startingWealth(months: PortfolioMonth[], referenceKey: string): { value: number; month: PortfolioMonth | null } {
  const limit = monthIndex(referenceKey);
  const month = months.filter((m) => monthIndex(m.month_key) <= limit && hasRecordedBalance(m.data)).sort((a, b) => monthIndex(b.month_key) - monthIndex(a.month_key))[0] ?? null;
  return { value: month ? portfolio(month.data).variableValue : 0, month };
}

/**
 * Média dos valores reais dos 3 meses do calendário anteriores ao de referência. Mês sem receita ou sem
 * gasto registrado fica fora da média, para não distorcer o resultado, e é devolvido em `skipped`.
 */
export function analyzeHistory(months: PortfolioMonth[], referenceKey: string) {
  const reference = monthIndex(referenceKey);
  const window = months.filter((m) => { const d = reference - monthIndex(m.month_key); return d >= 1 && d <= HISTORY_MONTHS; }).sort((a, b) => monthIndex(a.month_key) - monthIndex(b.month_key));
  const rows = window.map((month) => ({ month, summary: computeSummary(month.data) }));
  // Cópia automática de parcela ainda não paga não conta como gasto registrado: sozinha, faria um mês incompleto parecer completo.
  const hasExpense = (r: (typeof rows)[number]) => r.summary.totalFixos + r.summary.totalVariaveis > 0 || r.month.data.parcelamentos.some((p) => p.real > 0 && (!p.installmentGenerated || p.pago));
  const used = rows.filter((r) => r.summary.rendaBruta > 0 && hasExpense(r));
  const skipped = rows.filter((r) => !used.includes(r)).map((r) => r.month);
  if (!used.length) return { used: [], skipped, average: null };
  const mean = (pick: (s: ReturnType<typeof computeSummary>) => number) => used.reduce((t, r) => t + pick(r.summary), 0) / used.length;
  return {
    used: used.map((r) => r.month),
    skipped,
    average: {
      income: mean((s) => s.rendaBruta),
      fixed: mean((s) => s.totalFixos),
      variable: mean((s) => s.totalVariaveis),
      installments: mean((s) => s.totalParcelamentos),
      expenses: mean((s) => s.totalSaidas),
      surplus: mean((s) => s.saldoLivre),
    },
  };
}
export type HistoryAverage = NonNullable<ReturnType<typeof analyzeHistory>["average"]>;

/** Quanto falta por mês e o que isso representa em % dos gastos e da renda. */
export function adjustment(average: HistoryAverage, requiredContribution: number) {
  const missing = Math.max(0, requiredContribution - average.surplus);
  const gap = missing < 0.005 ? 0 : missing;
  return {
    gap,
    /** Acima de 1, cortar gastos não basta. */
    expenseCut: gap / average.expenses,
    variableCut: average.variable > 0 ? gap / average.variable : null,
    incomeRaise: gap / average.income,
  };
}

/** 103 → "8 anos e 7 meses". */
export function formatMonths(total: number): string {
  const years = Math.floor(total / 12), months = total % 12;
  const y = years ? `${years} ${years === 1 ? "ano" : "anos"}` : "", m = months ? `${months} ${months === 1 ? "mês" : "meses"}` : "";
  return [y, m].filter(Boolean).join(" e ") || "0 meses";
}
