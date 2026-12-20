import type { MonthData, BudgetSummary } from "./types";
import { BASE_SALARY, APORTE_TARGET_RATE } from "./types";

const sum = (items: { real: number }[]) => items.reduce((a, b) => a + (b.real || 0), 0);

export function computeSummary(data: MonthData): BudgetSummary {
  const rendaBruta = sum(data.entradas);
  const totalFixos = sum(data.saidasFixos);
  const totalVariaveis = sum(data.saidasVariaveis);
  const totalParcelamentos = sum(data.parcelamentos);
  const totalSaidas = totalFixos + totalVariaveis + totalParcelamentos;
  const totalPago =
    data.saidasFixos.filter((i) => i.pago).reduce((s, i) => s + (i.real || 0), 0) +
    data.saidasVariaveis.filter((i) => i.pago).reduce((s, i) => s + (i.real || 0), 0) +
    data.parcelamentos.filter((i) => i.pago).reduce((s, i) => s + (i.real || 0), 0);
  const totalDevido = totalSaidas - totalPago;
  const investRF = sum(data.investRF);
  const investRV = sum(data.investRV);
  const totalInvestido = investRF + investRV;
  const saldoLivre = rendaBruta - totalSaidas;
  const taxaPoupanca = rendaBruta > 0 ? Math.max(0, saldoLivre) / rendaBruta : 0;
  const margemSeguranca = rendaBruta > 0 ? saldoLivre / rendaBruta : 0;

  return {
    rendaBruta,
    totalFixos,
    totalVariaveis,
    totalParcelamentos,
    totalSaidas,
    totalPago,
    totalDevido,
    totalInvestido,
    investRF,
    investRV,
    saldoLivre,
    taxaPoupanca,
    margemSeguranca,
  };
}

// Ocultar/mostrar valores (produção 25/10): a escolha vale para toda a tela enquanto a sessão durar.
let maskedValues = false;
export function setMaskedValues(masked: boolean): void {
  maskedValues = masked;
}
export function valuesMasked(): boolean {
  return maskedValues;
}

export function fmtBRL(value: number): string {
  if (maskedValues) return "R$ ••••••";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value || 0);
}

export function fmtPct(value: number, digits = 1): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export function aporteStatus(rate: number): "good" | "warn" {
  return rate >= APORTE_TARGET_RATE ? "good" : "warn";
}

export function saldoStatus(value: number): "good" | "bad" {
  return value < 0 ? "bad" : "good";
}

export function aporteTargetForIncome(income: number): number {
  return income * APORTE_TARGET_RATE;
}

export { BASE_SALARY, APORTE_TARGET_RATE };
