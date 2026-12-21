import { calendarMonth } from "./calendar";
import type { LineItem, MonthData, MonthRecord } from "./types";

// Módulo Cartões da produção web (25/10), reconstruído a partir do bundle. Os cartões são só
// dados de controle informados pela pessoa: apelido, quatro últimos dígitos, limite, dias de
// fechamento e vencimento, pausa local e aparência. A produção não calcula a fatura a partir
// do fechamento: a primeira parcela pertence ao mês da data informada no lançamento.

export type CardColor = "navy" | "gold";
export interface CreditCard {
  id: string;
  name: string;
  last4: string;
  limit: number;
  closingDay: number;
  dueDay: number;
  paused: boolean;
  color: CardColor;
}

export const MAX_CARDS = 50;

/** Cartão em branco do botão "Adicionar cartão" (padrões da produção: fechamento dia 1, vencimento dia 10). */
export function newCard(id: string = crypto.randomUUID()): CreditCard {
  return { id, name: "", last4: "", limit: 0, closingDay: 1, dueDay: 10, paused: false, color: "navy" };
}

const isDay = (value: unknown) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 31;

/** Validação da lista de cartões gravada no mês (mesmas regras e mensagens da produção). */
export function validateCards(value: unknown): asserts value is CreditCard[] {
  if (!Array.isArray(value) || value.length > MAX_CARDS) throw Error("Cartões inválidos.");
  const ids = new Set<string>();
  for (const card of value as Partial<CreditCard>[]) {
    const valid =
      !!card &&
      typeof card.id === "string" && !!card.id && !ids.has(card.id) &&
      typeof card.name === "string" && !!card.name.trim() && card.name.length <= 100 &&
      typeof card.last4 === "string" && /^\d{0,4}$/.test(card.last4) &&
      Number.isFinite(card.limit) && (card.limit as number) >= 0 && (card.limit as number) <= 1e12 &&
      isDay(card.closingDay) && isDay(card.dueDay) &&
      typeof card.paused === "boolean" &&
      (card.color === "navy" || card.color === "gold");
    if (!valid) throw Error("Dados do cartão inválidos.");
    ids.add(card.id!);
  }
}

/** Valida os cartões de cada mês pessoal de um backup (a produção faz isso ao importar e ao gravar). */
export function validateBackupCards(backup: { tables?: Record<string, unknown> }): void {
  const months = backup.tables?.months;
  if (!Array.isArray(months)) return;
  for (const row of months as { data?: Partial<MonthData> }[]) {
    if (row?.data && row.data.creditCards !== undefined) validateCards(row.data.creditCards);
  }
}

/** Inclui ou substitui um cartão e valida a lista resultante. */
export function upsertCard(cards: CreditCard[], card: CreditCard): CreditCard[] {
  const next = cards.some((c) => c.id === card.id) ? cards.map((c) => (c.id === card.id ? card : c)) : [...cards, card];
  validateCards(next);
  return next;
}

const ordinal = (key: string) => {
  const meta = calendarMonth(key);
  return meta ? meta.year * 12 + meta.month : 0;
};

/**
 * Cartões vigentes num mês: a lista gravada no próprio mês ou, se não houver, a do mês anterior
 * mais recente que tenha lista. T-0025: lista vazia conta como "sem lista" (o app não exclui cartões; o [] vinha de
 * edições antigas em Compras parceladas e escondia os cartões dali em diante). Assim um cartão cadastrado em março continua valendo nos meses seguintes.
 */
export function cardsForMonth(months: Pick<MonthRecord, "month_key" | "data">[], monthKey: string): CreditCard[] {
  // T-0021 (T-0016 MENOR 3): a leitura não é validada (sincronização, importação legada); um valor que não é
  // lista vira [] em vez de derrubar a tela em cards.map/cards.some.
  if (!Array.isArray(months)) return [];
  const target = ordinal(monthKey);
  const withCards = months
    .filter((m) => ordinal(m.month_key) <= target && m?.data?.creditCards !== undefined && !(Array.isArray(m.data.creditCards) && !m.data.creditCards.length))
    .sort((a, b) => ordinal(a.month_key) - ordinal(b.month_key));
  const list: unknown = withCards[withCards.length - 1]?.data.creditCards;
  return Array.isArray(list) ? (list as CreditCard[]) : [];
}

/** Cartão ativo (cadastrado e não pausado): condição para registrar compra nele. */
export function isActiveCard(cards: CreditCard[], id: string | undefined): boolean {
  return !!id && cards.some((c) => c.id === id && !c.paused);
}

/** Valor considerado da parcela: Real quando preenchido, senão Previsto. */
export const installmentValue = (row: LineItem) => row.real || row.previsto;

export type CardUsage = { rows: LineItem[]; total: number; paid: number; usage: number | null };
/** Compras parceladas do cartão no mês, total, parte marcada como paga e uso do limite (null sem limite). */
export function cardUsage(data: Pick<MonthData, "parcelamentos">, card: CreditCard): CardUsage {
  const rows = data.parcelamentos.filter((r) => r.cardId === card.id);
  const total = rows.reduce((s, r) => s + installmentValue(r), 0);
  const paid = rows.filter((r) => r.pago).reduce((s, r) => s + installmentValue(r), 0);
  return { rows, total, paid, usage: card.limit ? total / card.limit : null };
}

/** Compras parceladas sem cartão que podem ser associadas (têm valor ou parcelas restantes). */
export function unassignedInstallments(data: Pick<MonthData, "parcelamentos">): LineItem[] {
  return data.parcelamentos.filter((r) => !r.cardId && (installmentValue(r) > 0 || !!r.parcelasRestantes));
}

/** Associa uma compra parcelada a um cartão sem alterar valores nem criar outra despesa. */
export function associateInstallment(data: MonthData, rowId: string, cardId: string): MonthData {
  return { ...data, parcelamentos: data.parcelamentos.map((r) => (r.id === rowId ? { ...r, cardId } : r)) };
}

/**
 * Edição de uma linha de "Compras parceladas" com o seletor de cartão visível (regras da produção):
 * Real positivo numa linha com cartão marca a compra como cartão (cardPurchase); mudar as parcelas restantes recalcula o total;
 * escolher um cartão numa linha sem parcelas inicia em 1 de 1; mudar descrição, previsto, parcelas,
 * real ou cartão transforma uma cópia gerada em âncora da projeção.
 * T-0022 F3 (difere da produção): sem cartão não há marca, senão o Real se repetiria nos meses seguintes.
 * A marca é revista só quando Real ou cartão são editados; uma linha antiga marcada sem cartão perde a marca nessa hora.
 */
export function patchCardInstallment(row: LineItem, patch: Partial<LineItem>): LineItem {
  const cardChosen = "cardId" in patch && !!patch.cardId && !row.parcelasRestantes ? { parcelasRestantes: 1, parcelaAtual: 1, totalParcelas: 1 } : {};
  const merged: Partial<LineItem> = { ...patch, ...cardChosen };
  const next = { ...row, ...merged };
  const mark = !("real" in patch || "cardId" in patch) ? {}
    : !next.cardId ? (row.cardPurchase ? { cardPurchase: undefined } : {})
    : next.real > 0 ? { cardPurchase: true } : {};
  return {
    ...next,
    ...mark,
    ...(merged.parcelasRestantes !== undefined ? { totalParcelas: (row.parcelaAtual || 1) + merged.parcelasRestantes - 1 } : {}),
    ...(["item", "previsto", "parcelasRestantes", "real", "cardId"].some((k) => k in patch) ? { installmentGenerated: false } : {}),
  };
}
