export interface LineItem {
  installmentSeries?: string;
  installmentGenerated?: boolean;
  id: string;
  item: string;
  previsto: number;
  real: number;
  parcelasRestantes?: number;
  parcelaAtual?: number;
  totalParcelas?: number;
  pctCarteira?: number;
  pago?: boolean;
  // Cartões (produção 25/10): vínculo da compra parcelada com um cartão cadastrado.
  cardId?: string;
  cardPurchase?: boolean;
  recordedOn?: string;
}

export interface ParcelamentoItem extends LineItem {
  parcelasRestantes: number;
  parcelaAtual: number;
  totalParcelas: number;
}

export interface InvestimentoItem extends LineItem {
  pctCarteira: number;
}

export interface MonthData {
  stoppedInstallments?: string[];
  investmentBalanceRecorded?: boolean;
  forecastSettings?: import("./forecast").ForecastSettings;
  entradas: LineItem[];
  saidasFixos: LineItem[];
  saidasVariaveis: LineItem[];
  parcelamentos: LineItem[];
  investRF: LineItem[];
  investRV: LineItem[];
  creditCards?: import("./cards").CreditCard[];
}

export interface MonthRecord {
  id: string;
  month_key: string;
  label: string;
  year: number;
  active: boolean;
  data: MonthData;
}

export interface ChecklistState {
  id?: string;
  month_key: string;
  paid_self_first: boolean;
  lived_three_steps_below: boolean;
  reinvested_dividends: boolean;
}

export interface BudgetSummary {
  rendaBruta: number;
  totalFixos: number;
  totalVariaveis: number;
  totalParcelamentos: number;
  totalSaidas: number;
  totalPago: number;
  totalDevido: number;
  totalInvestido: number;
  investRF: number;
  investRV: number;
  saldoLivre: number;
  taxaPoupanca: number;
  margemSeguranca: number;
}

export const BASE_SALARY = 0;
export const APORTE_TARGET_RATE = 0.35;
export const MONTHS = [
  { key: "janeiro", label: "Janeiro", active: false },
  { key: "fevereiro", label: "Fevereiro", active: false },
  { key: "marco", label: "Março", active: false },
  { key: "abril", label: "Abril", active: false },
  { key: "maio", label: "Maio", active: false },
  { key: "junho", label: "Junho", active: false },
  { key: "julho", label: "Julho", active: false },
  { key: "agosto", label: "Agosto", active: true },
  { key: "setembro", label: "Setembro", active: true },
  { key: "outubro", label: "Outubro", active: true },
  { key: "novembro", label: "Novembro", active: true },
  { key: "dezembro", label: "Dezembro", active: true },
] as const;

let idCounter = 0;
export function uid(prefix = "i"): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

export function emptyMonthData(): MonthData {
  return {
    entradas: [
      { id: uid(), item: "Salário CLT / Pró-Labore", previsto: 0, real: 0 },
      { id: uid(), item: "Renda Extra", previsto: 0, real: 0 },
      { id: uid(), item: "Resgate de Investimentos / Dividendos", previsto: 0, real: 0 },
    ],
    saidasFixos: [
      { id: uid(), item: "Moradia (Aluguel/Condomínio)", previsto: 0, real: 0 },
      { id: uid(), item: "Saúde (Plano/Farmácia)", previsto: 0, real: 0 },
      { id: uid(), item: "Transporte", previsto: 0, real: 0 },
      { id: uid(), item: "Educação", previsto: 0, real: 0 },
    ],
    saidasVariaveis: [
      { id: uid(), item: "Lazer", previsto: 0, real: 0 },
      { id: uid(), item: "Delivery / Restaurantes", previsto: 0, real: 0 },
      { id: uid(), item: "Compras / Pessoal", previsto: 0, real: 0 },
    ],
    parcelamentos: [],
    investRF: [
      { id: uid(), item: "Tesouro Direto", previsto: 0, real: 0, pctCarteira: 0 },
      { id: uid(), item: "CDBs", previsto: 0, real: 0, pctCarteira: 0 },
      { id: uid(), item: "Liquidez Diária", previsto: 0, real: 0, pctCarteira: 0 },
    ],
    investRV: [
      { id: uid(), item: "Ações", previsto: 0, real: 0, pctCarteira: 0 },
      { id: uid(), item: "FIIs", previsto: 0, real: 0, pctCarteira: 0 },
      { id: uid(), item: "Cripto", previsto: 0, real: 0, pctCarteira: 0 },
      { id: uid(), item: "ETFs", previsto: 0, real: 0, pctCarteira: 0 },
    ],
  };
}

export function activeMonthData(_monthKey: string): MonthData {
  return emptyMonthData();
}

export function defaultDataForMonth(_monthKey: string, _active: boolean): MonthData {
  const data = emptyMonthData();
  Object.entries(data).forEach(([block,items])=>items.forEach((item: LineItem,index: number)=>{item.id=`${_monthKey}_${block}_${index}`;}));
  return data;
}

export function emptyChecklist(monthKey: string): ChecklistState {
  return {
    month_key: monthKey,
    paid_self_first: false,
    lived_three_steps_below: false,
    reinvested_dividends: false,
  };
}
