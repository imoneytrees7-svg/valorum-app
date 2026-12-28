import { uid } from "./types";

export interface BizAccount {
  id: string;
  label: string;
  saldo: number;
}

export interface BizReceberItem {
  id: string;
  descricao: string;
  valor: number;
  prazo: 7 | 15 | 30;
  recebido: boolean;
}

export interface BizPagarItem {
  id: string;
  descricao: string;
  valor: number;
  prazo: 7 | 15 | 30;
  pago: boolean;
}

export interface BizProduct {
  id: string;
  nome: string;
  receitaBruta: number;
  custoDireto: number;
}

export interface BizMonthData {
  contas: BizAccount[];
  receber: BizReceberItem[];
  pagar: BizPagarItem[];
  custosFixos: number;
  produtos: BizProduct[];
}

export interface BizKpis {
  faturamentoMeta: number;
  limiteDespesa: number;
  cac: number;
  ltv: number;
  roas: number;
  cicloCaixaDias: number;
  margemContribuicao: number;
  verbaAnuncios: number;
}

export interface BizMonthRecord {
  id: string;
  month_key: string;
  label: string;
  year: number;
  data: BizMonthData;
  kpis: BizKpis;
}

export interface BizSummary {
  saldoDisponivel: number;
  receber7: number;
  receber15: number;
  receber30: number;
  receberTotal: number;
  pagar7: number;
  pagar15: number;
  pagar30: number;
  pagarTotal: number;
  pagarPago: number;
  pagarDevido: number;
  fluxo7: number;
  fluxo15: number;
  fluxo30: number;
  receberRecebido: number;
  burnRate: number;
  mesesSobrevida: number;
  /** null quando não há custo fixo informado. */
  reserva: "critica" | "atencao" | "saudavel" | null;
  /** De onde vem margemPct: dos produtos cadastrados ou do campo digitado (só quando não há receita de produtos). */
  margemOrigem: "produtos" | "informada";
  ltvCacRatio: number;
  roasIntegrado: number;
  margemPct: number;
  totalReceitaBruta: number;
  totalCustoDireto: number;
  margemTotal: number;
}

export function emptyBizKpis(): BizKpis {
  return {
    faturamentoMeta: 0,
    limiteDespesa: 0,
    cac: 0,
    ltv: 0,
    roas: 0,
    cicloCaixaDias: 0,
    margemContribuicao: 0,
    verbaAnuncios: 0,
  };
}

export function emptyBizMonthData(): BizMonthData {
  return {
    contas: [
      { id: uid("c"), label: "Conta Corrente PJ", saldo: 0 },
      { id: uid("c"), label: "Conta Poupança PJ", saldo: 0 },
      { id: uid("c"), label: "Caixa", saldo: 0 },
    ],
    receber: [],
    pagar: [],
    custosFixos: 0,
    produtos: [
      { id: uid("p"), nome: "Produto/Serviço A", receitaBruta: 0, custoDireto: 0 },
      { id: uid("p"), nome: "Produto/Serviço B", receitaBruta: 0, custoDireto: 0 },
    ],
  };
}

export function mockBizMonthData(): BizMonthData {
  return emptyBizMonthData();
}
