import { calendarMonth } from "./calendar";
import { fmtBRL } from "./calc";
import type { LineItem, MonthData, MonthRecord } from "./types";

// Lógica pura da navegação da produção web (25/10): seções, rotas por hash, mês de
// referência, saudação, busca, notificações, lançamento rápido e resumo copiável.

export type Section = "overview" | "months" | "investments" | "cards" | "audit";
// Ordem e rótulos da barra "Seções principais" da produção.
export const PERSONAL_SECTIONS: [Section, string][] = [
  ["overview", "Visão geral"],
  ["months", "Meses"],
  ["investments", "Patrimônio"],
  ["cards", "Cartões"],
  ["audit", "Auditoria"],
];
export const BUSINESS_SECTIONS: [Section, string][] = [
  ["overview", "Visão geral"],
  ["months", "Meses"],
];

/** Índice absoluto do mês (ano*12+mês); 0 para chave desconhecida. */
export function monthIndex(key: string): number {
  const meta = calendarMonth(key);
  return meta ? meta.year * 12 + meta.month : 0;
}

/** Seção ativa a partir da visão pessoal (visão = seção, "dashboard" ou chave de mês). */
export function sectionOf(view: string): Section {
  return view === "overview" || view === "investments" || view === "audit" || view === "cards" ? view : "months";
}

// Rotas por hash da produção: #dashboard, #visao, #patrimonio, #cartoes, #auditoria, #meses, #meses/<chave>.
const HASH_TO_VIEW: Record<string, string> = {
  dashboard: "overview",
  visao: "overview",
  patrimonio: "investments",
  cartoes: "cards",
  auditoria: "audit",
};
export type HashRoute = { view: string; month?: string };
export function routeFromHash(hash: string): HashRoute | null {
  const value = hash.replace(/^#/, "");
  if (HASH_TO_VIEW[value]) return { view: HASH_TO_VIEW[value] };
  if (value === "meses") return { view: "dashboard" };
  if (value.startsWith("meses/") && calendarMonth(value.slice(6))) return { view: value.slice(6), month: value.slice(6) };
  return null;
}
export function hashForView(view: string): string {
  if (view === "overview") return "dashboard";
  if (view === "investments") return "patrimonio";
  if (view === "audit") return "auditoria";
  if (view === "cards") return "cartoes";
  if (calendarMonth(view)) return "meses/" + view;
  return "meses";
}

export function greeting(now: Date): string {
  const hour = now.getHours();
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
}

/** Mês de referência: o escolhido, senão o mês corrente (no ano atual) ou janeiro, senão o primeiro disponível. */
export function referenceMonth<T extends { month_key: string }>(yearMonths: T[], allMonths: T[], selected: string, year: number, now: Date): T | undefined {
  const target = year * 12 + (year === now.getFullYear() ? now.getMonth() + 1 : 1);
  return yearMonths.find((m) => m.month_key === selected) ?? yearMonths.find((m) => monthIndex(m.month_key) === target) ?? yearMonths[0] ?? allMonths[0];
}

/** Data sugerida no lançamento rápido: hoje se o mês de referência é o atual; senão dia 1. */
export function defaultEntryDate(monthKey: string, now: Date): string {
  const meta = calendarMonth(monthKey);
  if (!meta) return "";
  const day = meta.year === now.getFullYear() && meta.month === now.getMonth() + 1 ? now.getDate() : 1;
  return `${meta.year}-${String(meta.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export type Notice = { id: string; title: string; detail: string; view: string };
type EntryLike = { key: string; conflict?: unknown };
/** Avisos da central de notificações: offline, conflitos e despesas com valor real sem marcação de pagamento. */
export function buildNotifications(online: boolean, entries: EntryLike[], month: MonthRecord): Notice[] {
  return [
    ...(online ? [] : [{ id: "offline", title: "Você está offline", detail: "As edições ficam protegidas neste dispositivo.", view: "data" }]),
    ...entries
      .filter((e) => e.conflict !== undefined)
      .map((e) => ({ id: "conflict-" + e.key, title: "Conflito de sincronização", detail: "Revise as duas versões antes de continuar.", view: "data" })),
    ...[...month.data.saidasFixos, ...month.data.saidasVariaveis, ...month.data.parcelamentos]
      .filter((item) => item.real > 0 && !item.pago)
      .map((item) => ({ id: month.month_key + "-" + item.id, title: item.item || "Despesa pendente", detail: fmtBRL(item.real) + " sem marcação de pagamento", view: month.month_key })),
  ];
}

export type SearchTarget = { label: string; view: string };
export const SEARCH_SECTIONS: (SearchTarget & { section: Section | "dashboard" })[] = [
  { label: "Visão geral", view: "overview", section: "overview" },
  { label: "Meses e consolidados", view: "dashboard", section: "dashboard" },
  { label: "Patrimônio e investimentos", view: "investments", section: "investments" },
  { label: "Cartões", view: "cards", section: "cards" },
  { label: "Auditoria e projeções", view: "audit", section: "audit" },
];
/** Busca global: páginas, meses e lançamentos com valor real; até 20 resultados, sem diferenciar maiúsculas. */
export function searchTargets(months: MonthRecord[], query: string, available: (view: string) => boolean = () => true): SearchTarget[] {
  const needle = query.toLocaleLowerCase("pt-BR");
  return [
    ...SEARCH_SECTIONS.filter((s) => available(s.view)).map(({ label, view }) => ({ label, view })),
    ...months.map((m) => ({ label: m.label + " de " + m.year, view: m.month_key })),
    ...months.flatMap((m) =>
      [...m.data.entradas, ...m.data.saidasFixos, ...m.data.saidasVariaveis]
        .filter((item) => item.item && item.real !== 0)
        .map((item) => ({ label: item.item + " · " + m.label + " / " + m.year, view: m.month_key })),
    ),
  ]
    .filter((t) => t.label.toLocaleLowerCase("pt-BR").includes(needle))
    .slice(0, 20);
}

/** Texto de "Copiar resumo do mês". */
export function monthSummaryText(month: Pick<MonthRecord, "label" | "year" | "data">): string {
  const income = month.data.entradas.reduce((s, i) => s + i.real, 0);
  const expenses = [...month.data.saidasFixos, ...month.data.saidasVariaveis, ...month.data.parcelamentos].reduce((s, i) => s + i.real, 0);
  return `Valorum · ${month.label} / ${month.year}\nRenda: ${fmtBRL(income)}\nDespesas: ${fmtBRL(expenses)}\nSobra: ${fmtBRL(income - expenses)}`;
}

export type QuickKind = "income" | "expense";
export type QuickEntry = {
  id: string;
  description: string;
  amount: number;
  kind: QuickKind;
  category: "fixed" | "variable";
  date: string;
  cardId?: string;
  installments?: number;
};
export type QuickBlock = "entradas" | "saidasFixos" | "saidasVariaveis" | "parcelamentos";
export type QuickItem = LineItem & { recordedOn?: string; cardId?: string };

/** Lançamento rápido (formato de dados igual ao da produção). Idempotente pelo id. */
export function addQuickEntry(data: MonthData, entry: QuickEntry): { data: MonthData; block: QuickBlock; id: string } {
  const { id, description, amount, kind, category, date, cardId } = entry;
  const installments = entry.installments ?? 1;
  if (!id || !description.trim() || description.length > 160 || !Number.isFinite(amount) || amount <= 0 || amount > 1e12 || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw Error("Confira o valor, a descrição e a data.");
  if (!Number.isInteger(installments) || installments < 1 || installments > 600 || (installments > 1 && (!cardId || kind !== "expense" || category !== "variable")))
    throw Error("Parcelamento exige cartão e entre 1 e 600 parcelas.");
  const block: QuickBlock = kind === "income" ? "entradas" : cardId ? "parcelamentos" : category === "fixed" ? "saidasFixos" : "saidasVariaveis";
  if (data[block].some((item) => item.id === id)) return { data, block, id };
  const cents = Math.round(amount * 100) / 100;
  const item: QuickItem = {
    id,
    item: description.trim(),
    previsto: cardId ? cents : 0,
    real: kind === "expense" && cardId ? 0 : cents,
    recordedOn: date,
    ...(kind === "expense" ? { pago: false } : {}),
    ...(kind === "expense" && cardId ? { cardId, parcelasRestantes: installments, parcelaAtual: 1, totalParcelas: installments } : {}),
  };
  return { data: { ...data, [block]: [...data[block], item] }, block, id };
}

/** Desfaz um lançamento rápido removendo só a linha criada. */
export function removeQuickEntry(data: MonthData, block: QuickBlock, id: string): MonthData {
  return { ...data, [block]: data[block].filter((item) => item.id !== id) };
}

/** Mês (do calendário existente) que contém a data AAAA-MM-DD. */
export function monthForDate<T extends { month_key: string }>(months: T[], date: string): T | undefined {
  return months.find((m) => {
    const meta = calendarMonth(m.month_key);
    return !!meta && `${meta.year}-${String(meta.month).padStart(2, "0")}` === date.slice(0, 7);
  });
}
