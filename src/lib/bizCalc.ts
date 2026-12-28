import type { BizMonthData, BizKpis, BizSummary } from "./bizTypes";

export function computeBizSummary(data: BizMonthData, kpis: BizKpis): BizSummary {
  const saldoDisponivel = data.contas.reduce((s, c) => s + (c.saldo || 0), 0);

  const filterByPrazo = (items: { prazo: number; valor: number }[], prazo: number) =>
    items.filter((i) => i.prazo === prazo).reduce((s, i) => s + (i.valor || 0), 0);

  // Só o que ainda não foi recebido entra nos valores a receber (como o "Pago" já faz nas contas a pagar).
  const receberEmAberto = data.receber.filter((r) => !r.recebido);
  const receber7 = filterByPrazo(receberEmAberto, 7);
  const receber15 = filterByPrazo(receberEmAberto, 15);
  const receber30 = filterByPrazo(receberEmAberto, 30);
  const receberTotal = receberEmAberto.reduce((s, i) => s + (i.valor || 0), 0);

  const pagarEmAberto = data.pagar.filter((i) => !i.pago);
  const pagar7 = filterByPrazo(pagarEmAberto, 7);
  const pagar15 = filterByPrazo(pagarEmAberto, 15);
  const pagar30 = filterByPrazo(pagarEmAberto, 30);
  const pagarTotal = data.pagar.reduce((s, i) => s + (i.valor || 0), 0);
  const pagarPago = data.pagar.filter((i) => i.pago).reduce((s, i) => s + (i.valor || 0), 0);
  const pagarDevido = pagarTotal - pagarPago;

  const fluxo7 = receber7 - pagar7;
  const fluxo15 = receber15 - pagar15;
  const fluxo30 = receber30 - pagar30;

  const burnRate = data.custosFixos || 0;
  const mesesSobrevida = burnRate > 0 ? saldoDisponivel / burnRate : 0;

  const atrasados = data.receber.filter((r) => !r.recebido && r.prazo <= 7);
  const inadimplenciaValor = atrasados.reduce((s, r) => s + (r.valor || 0), 0);
  const inadimplenciaPct = receberTotal > 0 ? (inadimplenciaValor / receberTotal) * 100 : 0;

  const ltvCacRatio = kpis.cac > 0 ? kpis.ltv / kpis.cac : 0;
  const roasIntegrado = kpis.roas * (kpis.margemContribuicao / 100);
  const margemPct = kpis.margemContribuicao;

  const totalReceitaBruta = data.produtos.reduce((s, p) => s + (p.receitaBruta || 0), 0);
  const totalCustoDireto = data.produtos.reduce((s, p) => s + (p.custoDireto || 0), 0);
  const margemTotal = totalReceitaBruta - totalCustoDireto;

  return {
    saldoDisponivel,
    receber7,
    receber15,
    receber30,
    receberTotal,
    pagar7,
    pagar15,
    pagar30,
    pagarTotal,
    pagarPago,
    pagarDevido,
    fluxo7,
    fluxo15,
    fluxo30,
    burnRate,
    mesesSobrevida,
    inadimplenciaPct,
    inadimplenciaValor,
    ltvCacRatio,
    roasIntegrado,
    margemPct,
    totalReceitaBruta,
    totalCustoDireto,
    margemTotal,
  };
}

export { fmtBRL, fmtPct } from "./calc";

export function fmtNum(value: number, digits = 0): string {
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value || 0);
}

export function farolStatus(value: number, meta: number, toleranciaPct: number): "green" | "yellow" | "red" {
  const min = meta * (1 - toleranciaPct / 100);
  if (value >= meta) return "green";
  if (value >= min) return "yellow";
  return "red";
}

export function farolDespesa(value: number, limite: number): "green" | "yellow" | "red" {
  const warn = limite * 0.9;
  if (value <= warn) return "green";
  if (value <= limite) return "yellow";
  return "red";
}

export function simulateScenario(
  kpis: BizKpis,
  _summary: BizSummary,
  aumentoVerbaPct: number,
  aumentoCpaPct: number,
): { impactoCaixa60d: number; novoRoas: number; novoCac: number; novasVendas: number; projecaoReceita: number } {
  const novaVerba = kpis.verbaAnuncios * (1 + aumentoVerbaPct / 100);
  const novoCac = kpis.cac * (1 + aumentoCpaPct / 100);
  const novasVendas = novoCac > 0 ? novaVerba / novoCac : 0;
  const projecaoReceita = novasVendas * kpis.ltv;
  const impactoCaixa60d = projecaoReceita * (kpis.margemContribuicao / 100) - novaVerba;
  const novoRoas = novaVerba > 0 ? projecaoReceita / novaVerba : 0;

  return {
    impactoCaixa60d,
    novoRoas,
    novoCac,
    novasVendas,
    projecaoReceita,
  };
}

// Resumo do modo simples: só o que responde "quanto tenho, quanto entra, quanto sai e quanto vai sobrar".
export interface BizSimples {
  caixa: number;
  receberAberto: number;
  receberRecebido: number;
  pagarAberto: number;
  pagarPago: number;
  previsao: number;
  receber7: number;
  pagar7: number;
  custosFixos: number;
  mesesReserva: number | null;
  reserva: "critica" | "atencao" | "saudavel" | null;
}

export function computeBizSimples(data: BizMonthData): BizSimples {
  const soma = (itens: { valor: number }[]) => itens.reduce((s, i) => s + (i.valor || 0), 0);
  const caixa = data.contas.reduce((s, c) => s + (c.saldo || 0), 0);
  const receberAbertos = data.receber.filter((r) => !r.recebido);
  const pagarAbertos = data.pagar.filter((p) => !p.pago);
  const receberAberto = soma(receberAbertos);
  const pagarAberto = soma(pagarAbertos);
  const custosFixos = data.custosFixos || 0;
  const mesesReserva = custosFixos > 0 ? caixa / custosFixos : null;
  return {
    caixa,
    receberAberto,
    receberRecebido: soma(data.receber.filter((r) => r.recebido)),
    pagarAberto,
    pagarPago: soma(data.pagar.filter((p) => p.pago)),
    previsao: caixa + receberAberto - pagarAberto,
    receber7: soma(receberAbertos.filter((r) => r.prazo === 7)),
    pagar7: soma(pagarAbertos.filter((p) => p.prazo === 7)),
    custosFixos,
    mesesReserva,
    reserva: mesesReserva === null ? null : mesesReserva < 2 ? "critica" : mesesReserva < 4 ? "atencao" : "saudavel",
  };
}
