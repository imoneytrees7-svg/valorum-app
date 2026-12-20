import { calendarMonth } from "./calendar";
import type { LineItem, MonthData, MonthRecord } from "./types";

// Módulo Patrimônio (produção web 25/10), reconstruído a partir do bundle de referência:
// carteira por classe, caixa de investimentos, movimentações (aporte, retirada, compra, venda,
// provento), correção de saldo, saldo transportado, rendimento apurado, planejador, proventos
// com exportação .ics e validações. Lógica pura, sem React, para ser testada diretamente.
// Os campos novos ficam no mesmo documento do mês (`months/<mês>`), com os nomes da produção,
// então um mês gravado aqui é lido pela produção e vice-versa.

export type AssetClass = "stock" | "fii" | "fixed" | "unclassified";
// Rótulos da Visão geral ("Sua carteira").
export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  stock: "Ações",
  fii: "Fundos imobiliários",
  fixed: "Renda fixa",
  unclassified: "A classificar",
};
// Rótulos do cadastro e do resumo do módulo Patrimônio.
export const INVESTMENT_CLASS_LABELS: Record<AssetClass, string> = {
  stock: "Ações",
  fii: "FIIs",
  fixed: "Renda fixa",
  unclassified: "A classificar",
};
// Sugestões do campo Ticker (datalist "investment-catalogue" da produção).
export const TICKER_CATALOGUE: [string, AssetClass][] = [
  ["BBSE3", "stock"], ["TAEE11", "stock"], ["ISAE4", "stock"], ["EGIE3", "stock"], ["BBAS3", "stock"],
  ["KNCR11", "fii"], ["HGLG11", "fii"], ["MXRF11", "fii"], ["XPML11", "fii"], ["BTLG11", "fii"],
];
export const PORTFOLIO_SECTIONS = ["Visão geral", "Ações", "FIIs", "Renda fixa", "Evolução patrimonial", "Planejador", "Proventos e alertas"] as const;
export type PortfolioSection = (typeof PORTFOLIO_SECTIONS)[number];

export interface Investment {
  assetClass: AssetClass;
  source?: string;
  ticker?: string;
  quantity?: number;
  averageCost?: number;
  price?: number;
  priceDate?: string;
  dividend12m?: number;
  dividendDate?: string;
  openingDate?: string;
  issuer?: string;
  product?: string;
  indexer?: string;
  rate?: number;
  maturity?: string;
  liquidity?: string;
  valuationDate?: string;
}
export type InvestmentLine = LineItem & { investment?: Investment; valorInicial?: number; rendimentoMensal?: number };
export type MovementKind = "deposit" | "withdraw" | "buy" | "sell" | "income";
export interface InvestmentMovement {
  id: string;
  date: string;
  kind: MovementKind;
  amount: number;
  fees: number;
  itemId?: string;
  quantity?: number;
  price?: number;
  eventId?: string;
}
export interface InvestmentEvent {
  id: string;
  itemId: string;
  label: string;
  perUnit: number;
  exDate?: string;
  paymentDate?: string;
  eligibleQuantity?: number;
  eligibilityConfirmed?: boolean;
  lead: number;
  received?: boolean;
}
export type PortfolioData = MonthData & {
  investRF: InvestmentLine[];
  investRV: InvestmentLine[];
  investmentCash?: number;
  investmentMovements?: InvestmentMovement[];
  investmentEvents?: InvestmentEvent[];
  investmentOpeningRecorded?: boolean;
};
export type PortfolioMonth = Omit<MonthRecord, "data"> & { data: PortfolioData };
export type Position = { item: InvestmentLine; assetClass: AssetClass };

const KINDS: MovementKind[] = ["deposit", "withdraw", "buy", "sell", "income"];
const has = (obj: object, key: string) => Object.prototype.hasOwnProperty.call(obj, key);

// Arredonda para centavos e recusa valores não finitos ou fora da faixa (mesma regra da produção).
export function money(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) > 1e12) throw Error("Valor monetário inválido.");
  return Math.round((value + Math.sign(value) * Number.EPSILON) * 100) / 100;
}

/** Data AAAA-MM-DD existente no calendário. (Na produção, um mês 13 lançava RangeError; aqui devolve false.) */
export function isoDate(value: string): boolean {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** "AAAA-MM" do mês (aceita as chaves antigas "agosto"… e as novas "2027-09"). */
export function monthPrefix(key: string): string {
  const meta = calendarMonth(key);
  return meta ? `${meta.year}-${String(meta.month).padStart(2, "0")}` : key;
}

export function todayIso(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** Validação dos dados de uma posição (classe, números, ticker e datas). */
export function validateInvestment(investment: Investment): void {
  if (!has(INVESTMENT_CLASS_LABELS, investment.assetClass)) throw Error("Classe de investimento inválida.");
  for (const field of ["quantity", "averageCost", "price", "dividend12m", "rate"] as const) {
    const value = investment[field];
    if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > 1e12)) throw Error("Valor inválido: " + field);
  }
  if (investment.price !== undefined && investment.price <= 0) throw Error("A cotação deve ser maior que zero.");
  if (investment.ticker && !/^[A-Z0-9]{3,12}$/.test(investment.ticker)) throw Error("Ticker inválido.");
  for (const field of ["priceDate", "dividendDate", "openingDate", "maturity", "valuationDate"] as const) {
    const value = investment[field];
    if (value && !isoDate(value)) throw Error("Data inválida.");
  }
}

/** Classe da linha: renda fixa pelo bloco; renda variável pela classe declarada ou "A classificar". */
export function assetClassOf(item: InvestmentLine, fixed = false): AssetClass {
  if (fixed) return "fixed";
  const declared = item.investment?.assetClass;
  // A produção usa a classe declarada sem checar; aqui uma classe desconhecida cai em "A classificar"
  // para não gerar total NaN (dados válidos nunca chegam a esse caso, pois a gravação valida a classe).
  return declared && has(ASSET_CLASS_LABELS, declared) ? declared : "unclassified";
}

/** Resumo da carteira do mês: posições, totais, caixa, proventos estimados e DY ponderado. */
export function portfolio(data: Pick<PortfolioData, "investRF" | "investRV" | "investmentCash">) {
  const positions: Position[] = [
    ...data.investRV.map((item) => ({ item, assetClass: assetClassOf(item) })),
    ...data.investRF.map((item) => ({ item, assetClass: assetClassOf(item, true) })),
  ];
  const totals: Record<AssetClass, number> = { stock: 0, fii: 0, fixed: 0, unclassified: 0 };
  let annualIncome = 0, incomeCoveredValue = 0, variableValue = 0, incomeComplete = true;
  for (const { item, assetClass } of positions) {
    totals[assetClass] += item.real || 0;
    if (assetClass === "fixed" || !(item.real > 0)) continue;
    variableValue += item.real;
    const inv = item.investment;
    if (inv?.quantity !== undefined && inv.dividend12m !== undefined) {
      annualIncome += inv.quantity * inv.dividend12m;
      incomeCoveredValue += item.real;
    } else incomeComplete = false;
  }
  const invested = money(Object.values(totals).reduce((sum, value) => sum + value, 0));
  const cash = data.investmentCash ?? null;
  return {
    positions, totals, invested, cash,
    total: money(invested + (data.investmentCash ?? 0)),
    annualIncome, monthlyIncome: annualIncome / 12,
    dy: variableValue > 0 && incomeComplete ? annualIncome / variableValue : null,
    incomeComplete, incomeCoveredValue, variableValue,
  };
}

/** Resumo mínimo usado pela Visão geral (mantido da Paridade A). */
export function portfolioSummary(data: Pick<MonthData, "investRF" | "investRV">) {
  const { totals, invested } = portfolio(data as PortfolioData);
  return { totals, invested };
}

/** Mês com saldo de investimentos registrado (mesmo critério da produção). */
export function hasRecordedBalance(data: PortfolioData): boolean {
  return data.investmentBalanceRecorded === true || portfolio(data).invested !== 0;
}

/** Inclui ou substitui uma posição (pelo id) no bloco da sua classe. */
export function upsertPosition(data: PortfolioData, item: InvestmentLine, assetClass: AssetClass): PortfolioData {
  if (!item.id || !item.item.trim() || !Number.isFinite(item.real) || item.real < 0) throw Error("Informe nome e saldo válidos.");
  if (item.investment) validateInvestment(item.investment);
  const next: PortfolioData = {
    ...data,
    investmentBalanceRecorded: true,
    investRF: data.investRF.filter((i) => i.id !== item.id),
    investRV: data.investRV.filter((i) => i.id !== item.id),
  };
  if (assetClass === "fixed") next.investRF.push(item);
  else next.investRV.push(item);
  return next;
}

/** Registra uma movimentação no caixa de investimentos (idempotente pelo id). */
/** Resíduo de quantidade tratado como zero (frações de cotas/ações em ponto flutuante). */
const QUANTITY_EPSILON = 1e-9;

export function applyMovement(data: PortfolioData, movement: InvestmentMovement): PortfolioData {
  if (data.investmentMovements?.some((m) => m.id === movement.id)) return data;
  if (!movement.id || !isoDate(movement.date) || !KINDS.includes(movement.kind) || !Number.isFinite(movement.amount) || movement.amount <= 0 || !Number.isFinite(movement.fees) || movement.fees < 0) throw Error("Movimentação inválida.");
  if (data.investmentCash === undefined) throw Error("Informe o saldo de abertura do caixa de investimentos.");
  let next: PortfolioData = { ...data };
  let cash = data.investmentCash;
  if (movement.kind === "deposit") cash += movement.amount - movement.fees;
  else if (movement.kind === "withdraw") cash -= movement.amount + movement.fees;
  else if (movement.kind === "income") {
    const event = data.investmentEvents?.find((e) => e.id === movement.eventId);
    if (!event || !event.eligibilityConfirmed || event.eligibleQuantity === undefined || event.received) throw Error("Confirme a quantidade elegível e o recebimento do provento.");
    if (money(event.perUnit * event.eligibleQuantity) !== money(movement.amount)) throw Error("Valor recebido difere do evento.");
    cash += movement.amount;
    next.investmentEvents = data.investmentEvents?.map((e) => (e.id === event.id ? { ...e, received: true } : e));
  } else {
    const position = portfolio(data).positions.find((p) => p.item.id === movement.itemId);
    const inv = position?.item.investment;
    const { quantity, price } = movement;
    if (!position || !inv || inv.quantity === undefined || inv.averageCost === undefined || !quantity || quantity <= 0 || !price || price <= 0 || !Number.isFinite(quantity) || !Number.isFinite(price)) throw Error("Informe quantidade, preço e custo médio da posição.");
    if (money(quantity * price) !== money(movement.amount)) throw Error("Total da operação inconsistente.");
    const buy = movement.kind === "buy";
    // T-0021 (T-0015 MENOR 3): tolerância para o erro de ponto flutuante com frações (0,3 − 0,1 − 0,2 ≈ −2,8e-17);
    // a venda total zera a quantidade em vez de ser recusada.
    let newQuantity = inv.quantity + (buy ? quantity : -quantity);
    if (newQuantity < -QUANTITY_EPSILON) throw Error("Quantidade insuficiente para venda.");
    if (Math.abs(newQuantity) <= QUANTITY_EPSILON) newQuantity = 0;
    cash += buy ? -movement.amount - movement.fees : movement.amount - movement.fees;
    // Custo médio inclui os custos da compra; a venda mantém o custo médio.
    const averageCost = buy ? (inv.quantity * inv.averageCost + movement.amount + movement.fees) / newQuantity : inv.averageCost;
    const unitPrice = inv.price ?? price;
    next = upsertPosition(next, {
      ...position.item,
      real: money(newQuantity * unitPrice),
      investment: { ...inv, quantity: newQuantity, averageCost, price: unitPrice, priceDate: inv.priceDate ?? movement.date },
    }, position.assetClass);
  }
  if (cash < -0.001) throw Error("Caixa insuficiente. Registre o aporte externo antes da compra.");
  return { ...next, investmentCash: money(cash), investmentMovements: [...(data.investmentMovements ?? []), { ...movement, amount: money(movement.amount), fees: money(movement.fees) }] };
}

/**
 * Rendimento apurado do mês: valor real − valores iniciais − compras (com custos) + vendas (líquidas)
 * + proventos recebidos. Só existe com a confirmação do mês e valor inicial em toda posição com saldo.
 */
export function monthlyReturn(data: PortfolioData): number | null {
  if (!data.investmentOpeningRecorded) return null;
  const { positions, invested } = portfolio(data);
  if (positions.some((p) => p.item.real !== 0 && p.item.valorInicial === undefined)) return null;
  const opening = positions.reduce((sum, p) => sum + (p.item.valorInicial ?? 0), 0);
  const moves = data.investmentMovements ?? [];
  const bought = moves.filter((m) => m.kind === "buy").reduce((sum, m) => sum + m.amount + m.fees, 0);
  const sold = moves.filter((m) => m.kind === "sell").reduce((sum, m) => sum + m.amount - m.fees, 0);
  const income = moves.filter((m) => m.kind === "income").reduce((sum, m) => sum + m.amount, 0);
  return money(invested - opening - bought + sold + income);
}

/** Zerar saldo ou excluir posição no mês (correção manual; não registra venda nem mexe no caixa). */
export function correctPosition(data: PortfolioData, itemId: string, action: "zero" | "remove"): PortfolioData {
  if (!["zero", "remove"].includes(action)) throw Error("Correção inválida.");
  if (![...data.investRF, ...data.investRV].some((i) => i.id === itemId)) throw Error("Esta posição não está mais no mês selecionado. Atualize a tela.");
  const apply = (items: InvestmentLine[]) => action === "remove"
    ? items.filter((i) => i.id !== itemId)
    : items.map((i) => (i.id === itemId ? { ...i, real: 0, previsto: 0, pctCarteira: 0, ...(i.investment ? { investment: { ...i.investment, quantity: 0 } } : {}) } : i));
  return { ...data, investmentBalanceRecorded: true, investmentOpeningRecorded: false, investRF: apply(data.investRF), investRV: apply(data.investRV) };
}

/**
 * "Transportar o último saldo anterior para este mês": copia as posições do último mês anterior com
 * saldo registrado, guardando o saldo como valor inicial, leva o caixa e os proventos ainda não
 * recebidos com pagamento a partir deste mês (ou sem data).
 */
export function carryOverBalance(months: PortfolioMonth[], monthKey: string, current: PortfolioData): PortfolioData {
  const prefix = monthPrefix(monthKey);
  const source = months.filter((m) => monthPrefix(m.month_key) < prefix && hasRecordedBalance(m.data)).slice(-1)[0];
  if (!source) throw Error("Nenhum saldo anterior para transportar.");
  const carry = (items: InvestmentLine[]) => items.map((i) => ({ ...i, valorInicial: i.real, rendimentoMensal: undefined }));
  return {
    ...current,
    investRF: carry(source.data.investRF),
    investRV: carry(source.data.investRV),
    investmentCash: source.data.investmentCash,
    investmentBalanceRecorded: true,
    investmentOpeningRecorded: false,
    investmentEvents: (source.data.investmentEvents ?? []).filter((e) => !e.received && (!e.paymentDate || e.paymentDate >= prefix + "-01")),
  };
}

/** Pode transportar: o mês ainda não tem saldo registrado nem valor investido. */
export function canCarryOver(data: PortfolioData): boolean {
  return !data.investmentBalanceRecorded && portfolio(data).invested === 0;
}

export type PlanPoint = { month: number; position: number; cash: number; total: number; income: number };
/**
 * Planejador: simula a carteira variável com preços e proventos constantes. Rendimento mensal =
 * proventos anuais ÷ posição ÷ 12; com reinvestimento o provento volta para a posição, sem ele
 * fica em caixa. O aporte entra no fim de cada mês. null quando não há posição.
 */
export function simulatePlan(position: number, annualIncome: number, monthlyContribution: number, months: number, reinvest: boolean): PlanPoint[] | null {
  if ([position, annualIncome, monthlyContribution].some((v) => !Number.isFinite(v) || v < 0) || !Number.isInteger(months) || months < 1 || months > 1200) throw Error("Parâmetros de simulação inválidos.");
  if (position <= 0) return null;
  const rate = annualIncome / position / 12;
  let invested = position, cash = 0;
  const points: PlanPoint[] = [];
  for (let month = 1; month <= months; month++) {
    const income = invested * rate;
    if (reinvest) invested += income;
    else cash += income;
    invested += monthlyContribution;
    points.push({ month, position: invested, cash, total: invested + cash, income });
  }
  return points;
}

/** Patrimônio necessário para a meta de renda mensal com o DY informado (null sem DY). */
export function requiredWealth(monthlyGoal: number, dy: number | null): number | null {
  return dy && dy > 0 ? (monthlyGoal * 12) / dy : null;
}

/** Linha da tabela de alocação simulada (o caixa é dividido igualmente entre as posições de renda variável — ações e FIIs —, como na produção; ver Planner.tsx). */
export function allocationRow(investment: Investment | undefined, share: number, minDyPct: number) {
  const price = investment?.price;
  const quantity = price ? Math.floor(share / price) : null;
  return {
    quantity,
    cost: quantity !== null && price ? quantity * price : null,
    leftover: quantity !== null && price ? share - quantity * price : null,
    referencePrice: investment?.dividend12m !== undefined && minDyPct > 0 ? investment.dividend12m / (minDyPct / 100) : null,
  };
}

/** Situação do provento em relação a hoje (textos da produção). */
export function eventStatus(event: InvestmentEvent, today: string): string {
  if (event.received) return "Recebimento confirmado";
  if (!event.paymentDate) return "Data a definir";
  const days = Math.ceil((Date.parse(event.paymentDate + "T12:00:00") - Date.parse(today + "T12:00:00")) / 86400000);
  if (days === 0) return "Pagamento previsto para hoje";
  if (days < 0) return "Data prevista passada — recebimento não confirmado";
  return `Previsto em ${days} dias${days <= event.lead ? " · Alerta ativo" : ""}`;
}

/** Arquivo iCalendar do pagamento do provento, com alarme N dias antes (RFC 5545: CRLF e linhas dobradas). */
export function eventIcs(event: InvestmentEvent, assetName: string, now = new Date()): string {
  if (!event.paymentDate || !isoDate(event.paymentDate)) throw Error("Pagamento sem data definida.");
  const escape = (text: string) => text.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  const fold = (line: string) => {
    let out = "", size = 0;
    for (const char of line) {
      const bytes = new TextEncoder().encode(char).length;
      if (size + bytes > 73) { out += "\r\n "; size = 1; }
      out += char;
      size += bytes;
    }
    return out;
  };
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Valorum//Proventos//PT-BR", "BEGIN:VEVENT",
    `UID:${escape(event.id)}@valorumdash.com.br`,
    `DTSTAMP:${now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`,
    `DTSTART;VALUE=DATE:${event.paymentDate.replace(/-/g, "")}`,
    `SUMMARY:${escape(assetName + " — " + event.label)}`,
    "DESCRIPTION:Evento informado manualmente. Confirme revisões e reexporte o calendário.",
    "BEGIN:VALARM", `TRIGGER:-P${event.lead}D`, "ACTION:DISPLAY", "DESCRIPTION:Pagamento de proventos", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}

/** Validação dos campos de investimento do mês antes de gravar (mesmas mensagens da produção). */
export function validatePortfolioData(data: PortfolioData): void {
  if (data.investmentCash !== undefined && (!Number.isFinite(data.investmentCash) || data.investmentCash < 0 || data.investmentCash > 1e12)) throw Error("Caixa de investimentos inválido.");
  for (const item of [...data.investRF, ...data.investRV]) if (item.investment) validateInvestment(item.investment);
  for (const list of [data.investmentMovements, data.investmentEvents] as ({ id: string }[] | undefined)[]) {
    if (list !== undefined && (!Array.isArray(list) || list.length > 10000 || new Set(list.map((r) => r.id)).size !== list.length)) throw Error("Registros de investimentos inválidos ou duplicados.");
  }
  for (const m of data.investmentMovements ?? []) {
    if (!m.id || !isoDate(m.date) || !KINDS.includes(m.kind) || !Number.isFinite(m.amount) || m.amount <= 0 || !Number.isFinite(m.fees) || m.fees < 0) throw Error("Movimentação inválida.");
  }
  for (const e of data.investmentEvents ?? []) {
    if (!e.id || !e.itemId || !Number.isFinite(e.perUnit) || e.perUnit <= 0
      || (e.eligibleQuantity !== undefined && (!Number.isFinite(e.eligibleQuantity) || e.eligibleQuantity < 0))
      || ![1, 3, 7].includes(e.lead) || (e.paymentDate && !isoDate(e.paymentDate)) || (e.exDate && !isoDate(e.exDate))) throw Error("Provento inválido.");
  }
}

/** Validação extra do backup (produção): dados de investimento e valorInicial/rendimentoMensal numéricos. */
export function validateBackupInvestments(backup: unknown): void {
  const rows = (backup as { tables?: { months?: unknown } } | null)?.tables?.months;
  for (const row of Array.isArray(rows) ? rows : []) {
    const data = (row as { data?: unknown } | null)?.data as PortfolioData | undefined;
    if (!data || !Object.keys(data).length || !Array.isArray(data.investRF) || !Array.isArray(data.investRV)) continue;
    validatePortfolioData(data);
    for (const block of ["entradas", "saidasFixos", "saidasVariaveis", "parcelamentos", "investRF", "investRV"] as const) {
      const items = (data[block] ?? []) as InvestmentLine[];
      if (items.some((i) => (i.valorInicial !== undefined && !Number.isFinite(i.valorInicial)) || (i.rendimentoMensal !== undefined && !Number.isFinite(i.rendimentoMensal)))) throw Error("Lançamentos pessoais inválidos.");
    }
  }
}

/** Linha nova de posição (cadastro), com a origem "Informado pelo usuário". */
export function newPosition(assetClass: AssetClass, id: string): InvestmentLine {
  return { id, item: "", previsto: 0, real: 0, investment: { assetClass, source: "Informado pelo usuário" } };
}
