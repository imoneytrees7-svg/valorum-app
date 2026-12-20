import type { LineItem, MonthData } from "./types";

// Resumo mínimo da carteira usado pela Visão geral (produção 25/10, função de resumo
// de investimentos). Só cobre o que a Visão geral exibe: totais por classe e saldo
// investido. O módulo Patrimônio (T-0015) amplia este arquivo com caixa, posições,
// proventos e validações próprias.
export type AssetClass = "stock" | "fii" | "fixed" | "unclassified";
export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  stock: "Ações",
  fii: "Fundos imobiliários",
  fixed: "Renda fixa",
  unclassified: "A classificar",
};

// Arredonda para centavos e recusa valores não finitos ou fora da faixa (mesma regra da produção).
export function money(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) > 1e12) throw Error("Valor monetário inválido.");
  return Math.round((value + Math.sign(value) * Number.EPSILON) * 100) / 100;
}

type ClassifiedItem = LineItem & { investment?: { assetClass?: string } };
function classOf(item: ClassifiedItem, fixed: boolean): AssetClass {
  if (fixed) return "fixed";
  const declared = item.investment?.assetClass;
  return declared && Object.prototype.hasOwnProperty.call(ASSET_CLASS_LABELS, declared) ? (declared as AssetClass) : "unclassified";
}

export function portfolioSummary(data: Pick<MonthData, "investRF" | "investRV">) {
  const totals: Record<AssetClass, number> = { stock: 0, fii: 0, fixed: 0, unclassified: 0 };
  for (const item of data.investRV as ClassifiedItem[]) totals[classOf(item, false)] += item.real || 0;
  for (const item of data.investRF as ClassifiedItem[]) totals[classOf(item, true)] += item.real || 0;
  const invested = money(Object.values(totals).reduce((sum, value) => sum + value, 0));
  return { totals, invested };
}
