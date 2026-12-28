// Análise do ano ("metáfora do balde"): motor de regras que roda no aparelho, só com os números registrados.
// Quatro pilares: buracos (desperdícios e vazamentos), ralos (custo de vida), torneira principal (renda)
// e torneiras automáticas (investimentos e renda passiva). Não envia dados a ninguém e não recomenda investimentos.
import { fmtBRL } from "./calc";
import { APORTE_TARGET_RATE, type LineItem, type MonthRecord } from "./types";
import { portfolio, hasRecordedBalance, type PortfolioData } from "./portfolio";
import type { BizMonthRecord } from "./bizTypes";
import { faixaReserva } from "./bizCalc";
import { monthIndex } from "./navigation";

export type Status = "bom" | "atencao" | "ruim" | "sem-dados";
export type PilarChave = "buracos" | "ralos" | "torneira" | "automaticas";

export interface Indicador { rotulo: string; valor: string }
export interface Pilar { chave: PilarChave; titulo: string; pergunta: string; status: Status; resumo: string; indicadores: Indicador[] }
export interface Achado { pilar: PilarChave; texto: string; impacto: number }
export interface Relatorio {
  ano: number;
  ambiente: "pessoal" | "empresarial";
  mesesComDados: number;
  mesesNoAno: number;
  nivel: { estado: "subiu" | "estagnou" | "baixou" | "sem-dados"; texto: string };
  pilares: Pilar[];
  acertos: Achado[];
  gargalos: Achado[];
  plano: Record<PilarChave, string[]>;
  notas: string[];
}

export const PILAR_TITULO: Record<PilarChave, string> = {
  buracos: "Tampar os buracos do balde",
  ralos: "Fechar os ralos",
  torneira: "Abrir a torneira principal",
  automaticas: "Instalar torneiras automáticas",
};

// Nomes que indicam dinheiro que sai sem trazer nada em troca. É uma busca pelo nome que a pessoa deu ao item.
const VAZAMENTO = /\b(juros?|multas?|mora|tarifas?|anuidades?|iof|encargos?|rotativo|cheque especial|atraso|taxa de atraso|cobran[çc]a)\b/i;
const ASSINATURA = /\b(assinaturas?|streaming|netflix|spotify|prime video|amazon prime|disney|hbo|max|globoplay|youtube premium|deezer|icloud|google one|apple tv|paramount|crunchyroll|app store|play store)\b/i;

const soma = (itens: { real?: number; valor?: number }[]) => itens.reduce((s, i) => s + ((i.real ?? i.valor) || 0), 0);
const nomeDe = (s: string) => s.trim().replace(/\s+/g, " ") || "Sem nome";
const pct = (v: number) => `${(v * 100).toFixed(0)}%`;
const variacao = (de: number, para: number) => (de > 0 ? (para - de) / de : null);
const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
function coefVariacao(xs: number[]) {
  const m = media(xs);
  if (xs.length < 2 || m <= 0) return null;
  return Math.sqrt(media(xs.map((x) => (x - m) ** 2))) / m;
}
function metades(xs: number[]) {
  const n = Math.floor(xs.length / 2);
  return n >= 1 ? { n, primeira: media(xs.slice(0, n)), segunda: media(xs.slice(xs.length - n)) } : null;
}
function agrupar(itens: { nome: string; valor: number }[]) {
  const mapa = new Map<string, { nome: string; valor: number }>();
  for (const i of itens) {
    if (!(i.valor > 0)) continue;
    const k = i.nome.toLocaleLowerCase("pt-BR");
    const atual = mapa.get(k);
    if (atual) atual.valor += i.valor;
    else mapa.set(k, { nome: i.nome, valor: i.valor });
  }
  return [...mapa.values()].sort((a, b) => b.valor - a.valor);
}
const emOrdem = <T extends { month_key: string }>(ms: T[]) => [...ms].sort((a, b) => monthIndex(a.month_key) - monthIndex(b.month_key));
const ordenar = (xs: Achado[]) => [...xs].sort((a, b) => b.impacto - a.impacto).slice(0, 5);

// ───────────────────────────── Pessoal ─────────────────────────────

interface MesPessoal {
  label: string;
  renda: number; fixos: number; variaveis: number; parcelas: number; saidas: number; sobra: number;
  patrimonio: number | null; aportes: number; retiradas: number; proventos: number; taxas: number;
  estouro: number; fontes: { nome: string; valor: number }[]; gastos: { nome: string; valor: number }[];
}

function mesPessoal(m: MonthRecord): MesPessoal {
  const d = m.data;
  const renda = soma(d.entradas), fixos = soma(d.saidasFixos), variaveis = soma(d.saidasVariaveis), parcelas = soma(d.parcelamentos);
  const saidas = fixos + variaveis + parcelas;
  const pd = d as unknown as PortfolioData;
  const movs = pd.investmentMovements ?? [];
  const porTipo = (k: string) => movs.filter((x) => x.kind === k).reduce((s, x) => s + (x.amount || 0), 0);
  const estouro = [...d.saidasFixos, ...d.saidasVariaveis].reduce((s, i) => s + (i.previsto > 0 ? Math.max(0, (i.real || 0) - i.previsto) : 0), 0);
  const gastos = [...d.saidasFixos, ...d.saidasVariaveis, ...d.parcelamentos].map((i: LineItem) => ({ nome: nomeDe(i.item), valor: i.real || 0 }));
  return {
    label: m.label, renda, fixos, variaveis, parcelas, saidas, sobra: renda - saidas,
    patrimonio: hasRecordedBalance(pd) ? portfolio(pd).total : null,
    aportes: porTipo("deposit"), retiradas: porTipo("withdraw"), proventos: porTipo("income"),
    taxas: movs.reduce((s, x) => s + (x.fees || 0), 0),
    estouro,
    fontes: d.entradas.map((i) => ({ nome: nomeDe(i.item), valor: i.real || 0 })),
    gastos,
  };
}

export function analisarAnoPessoal(meses: MonthRecord[], ano: number): Relatorio {
  const todos = emOrdem(meses).map(mesPessoal);
  const cheios = todos.filter((m) => m.renda > 0 || m.saidas > 0);
  const base = { ano, ambiente: "pessoal" as const, mesesComDados: cheios.length, mesesNoAno: meses.length };
  if (!cheios.length) return vazio(base, "Nenhum mês do ano tem renda ou gastos registrados.");

  const renda = soma(cheios.map((m) => ({ valor: m.renda })));
  const saidas = soma(cheios.map((m) => ({ valor: m.saidas })));
  const sobra = renda - saidas;
  const negativos = cheios.filter((m) => m.sobra < 0);
  const patrimonios = todos.filter((m) => m.patrimonio !== null);
  const patIni = patrimonios[0]?.patrimonio ?? null, patFim = patrimonios[patrimonios.length - 1]?.patrimonio ?? null;
  const varPat = patIni !== null && patFim !== null && patrimonios.length > 1 ? patFim - patIni : null;

  // Nível da água: o que sobrou da renda no ano (e, se houver, a variação do patrimônio registrado).
  const limiar = 0.02 * renda;
  const estado = sobra > limiar ? "subiu" : sobra < -limiar ? "baixou" : "estagnou";
  const nivelTexto = `Entraram ${fmtBRL(renda)} e saíram ${fmtBRL(saidas)} em ${cheios.length} ${cheios.length === 1 ? "mês" : "meses"} registrados, ${sobra >= 0 ? "sobrando" : "faltando"} ${fmtBRL(Math.abs(sobra))}${renda > 0 ? ` (${pct(Math.abs(sobra) / renda)} da renda)` : ""}.${varPat !== null ? ` O patrimônio registrado foi de ${fmtBRL(patIni!)} (${patrimonios[0].label}) para ${fmtBRL(patFim!)} (${patrimonios[patrimonios.length - 1].label}).` : ""}`;

  // 1. Buracos.
  const vazamentos = agrupar(cheios.flatMap((m) => m.gastos.filter((g) => VAZAMENTO.test(g.nome))));
  const assinaturas = agrupar(cheios.flatMap((m) => m.gastos.filter((g) => ASSINATURA.test(g.nome))));
  const totVaz = soma(vazamentos.map((v) => ({ valor: v.valor })));
  const totAss = soma(assinaturas.map((v) => ({ valor: v.valor })));
  const estouro = soma(cheios.map((m) => ({ valor: m.estouro })));
  const taxas = soma(cheios.map((m) => ({ valor: m.taxas })));
  const buracos = totVaz + estouro + taxas;
  const pBuracos: Pilar = {
    chave: "buracos", titulo: PILAR_TITULO.buracos, pergunta: "Desperdícios e vazamentos",
    status: renda > 0 && buracos > 0.05 * renda ? "ruim" : buracos > 0 ? "atencao" : "bom",
    resumo: buracos > 0 ? `${fmtBRL(buracos)} saíram por juros, multas, tarifas, taxas ou gastos acima do previsto.` : "Nenhum juro, multa, tarifa ou estouro do previsto foi registrado.",
    indicadores: [
      { rotulo: "Juros, multas e tarifas (pelo nome do item)", valor: fmtBRL(totVaz) },
      { rotulo: "Gasto acima do previsto", valor: fmtBRL(estouro) },
      { rotulo: "Taxas de movimentação de investimentos", valor: fmtBRL(taxas) },
      { rotulo: "Assinaturas encontradas", valor: assinaturas.length ? `${fmtBRL(totAss)} (${assinaturas.length})` : "nenhuma pelo nome" },
    ],
  };

  // 2. Ralos.
  const comFixo = cheios.filter((m) => m.fixos > 0);
  const fixoIni = comFixo[0]?.fixos ?? 0, fixoFim = comFixo[comFixo.length - 1]?.fixos ?? 0;
  const varFixo = comFixo.length > 1 ? variacao(fixoIni, fixoFim) : null;
  const peso = renda > 0 ? (soma(cheios.map((m) => ({ valor: m.fixos + m.parcelas })))) / renda : null;
  const mSaidas = metades(cheios.map((m) => m.saidas)), mRenda = metades(cheios.map((m) => m.renda));
  const cresceSaida = mSaidas ? variacao(mSaidas.primeira, mSaidas.segunda) : null;
  const cresceRenda = mRenda ? variacao(mRenda.primeira, mRenda.segunda) : null;
  const inflacao = cresceSaida !== null && cresceSaida > 0.05 && cresceSaida > (cresceRenda ?? 0) + 0.05;
  const categorias = agrupar(cheios.flatMap((m) => m.gastos)).slice(0, 3);
  const pRalos: Pilar = {
    chave: "ralos", titulo: PILAR_TITULO.ralos, pergunta: "Custo de vida e saídas necessárias",
    status: (peso !== null && peso > 0.6) || inflacao ? "ruim" : (peso !== null && peso > 0.5) || (varFixo ?? 0) > 0.05 ? "atencao" : "bom",
    resumo: inflacao ? `As saídas cresceram ${pct(cresceSaida!)} da primeira para a segunda metade dos meses, mais do que a renda (${cresceRenda === null ? "sem comparação" : pct(cresceRenda)}).` : peso !== null ? `Custos fixos e parcelas levaram ${pct(peso)} da renda do ano.` : "Sem renda registrada para comparar.",
    indicadores: [
      { rotulo: "Custo fixo mensal (primeiro → último mês)", valor: comFixo.length ? `${fmtBRL(fixoIni)} → ${fmtBRL(fixoFim)}${varFixo !== null ? ` (${varFixo >= 0 ? "+" : ""}${pct(varFixo)})` : ""}` : "—" },
      { rotulo: "Fixos + parcelas sobre a renda (referência: até 50%)", valor: peso === null ? "—" : pct(peso) },
      { rotulo: "Meses em que saiu mais do que entrou", valor: `${negativos.length} de ${cheios.length}` },
      { rotulo: "Maiores gastos do ano", valor: categorias.length ? categorias.map((c) => `${c.nome} ${fmtBRL(c.valor)}`).join(" · ") : "—" },
    ],
  };

  // 3. Torneira principal.
  const rendas = cheios.map((m) => m.renda);
  const rendaMedia = media(rendas.filter((r) => r > 0));
  const varRenda = mRenda ? variacao(mRenda.primeira, mRenda.segunda) : null;
  const cv = coefVariacao(rendas);
  const fontes = agrupar(cheios.flatMap((m) => m.fontes));
  const concentracao = renda > 0 && fontes.length ? fontes[0].valor / renda : null;
  const pTorneira: Pilar = {
    chave: "torneira", titulo: PILAR_TITULO.torneira, pergunta: "Renda ativa",
    status: renda <= 0 ? "sem-dados" : (varRenda ?? 0) < -0.1 ? "ruim" : (concentracao ?? 0) >= 0.8 || (cv ?? 0) > 0.3 ? "atencao" : "bom",
    resumo: renda <= 0 ? "Nenhuma renda registrada no ano." : `Renda média de ${fmtBRL(rendaMedia)} por mês${varRenda !== null ? `, ${varRenda >= 0 ? "subindo" : "caindo"} ${pct(Math.abs(varRenda))} da primeira para a segunda metade dos meses` : ""}.`,
    indicadores: [
      { rotulo: "Renda do ano", valor: fmtBRL(renda) },
      { rotulo: "Variação entre as metades dos meses", valor: varRenda === null ? "—" : `${varRenda >= 0 ? "+" : ""}${pct(varRenda)}` },
      { rotulo: "Constância (oscilação mês a mês)", valor: cv === null ? "—" : cv <= 0.1 ? "estável" : cv <= 0.3 ? `oscila ${pct(cv)}` : `instável (${pct(cv)})` },
      { rotulo: "Maior fonte", valor: concentracao === null ? "—" : `${fontes[0].nome}: ${pct(concentracao)} da renda (${fontes.length} ${fontes.length === 1 ? "fonte" : "fontes"})` },
    ],
  };

  // 4. Torneiras automáticas.
  const aportes = soma(cheios.map((m) => ({ valor: m.aportes })));
  const proventos = soma(todos.map((m) => ({ valor: m.proventos })));
  const mesesComAporte = todos.filter((m) => m.aportes > 0).length;
  const taxaAporte = renda > 0 && aportes > 0 ? aportes / renda : null;
  const mProv = metades(todos.map((m) => m.proventos));
  const temInvest = aportes > 0 || proventos > 0 || patrimonios.length > 0;
  const meta = APORTE_TARGET_RATE;
  const pAuto: Pilar = {
    chave: "automaticas", titulo: PILAR_TITULO.automaticas, pergunta: "Investimentos e renda passiva",
    status: !temInvest ? "sem-dados" : taxaAporte !== null ? (taxaAporte >= meta ? "bom" : taxaAporte >= 0.1 ? "atencao" : "ruim") : varPat !== null && varPat > 0 ? "atencao" : "ruim",
    resumo: !temInvest ? "Nenhum investimento, aporte ou provento registrado no Patrimônio." : taxaAporte !== null ? `Os aportes registrados somaram ${fmtBRL(aportes)}, ${pct(taxaAporte)} da renda (a meta do app é ${pct(meta)}).` : "Não há aportes registrados como movimentação; a análise usa o saldo do Patrimônio.",
    indicadores: [
      { rotulo: "Aportes registrados", valor: aportes > 0 ? `${fmtBRL(aportes)} em ${mesesComAporte} ${mesesComAporte === 1 ? "mês" : "meses"}` : "nenhum" },
      { rotulo: `Taxa de aporte (meta do app: ${pct(meta)})`, valor: taxaAporte === null ? "—" : pct(taxaAporte) },
      { rotulo: "Patrimônio registrado (início → fim)", valor: varPat === null ? "—" : `${fmtBRL(patIni!)} → ${fmtBRL(patFim!)}` },
      { rotulo: "Proventos recebidos no ano", valor: proventos > 0 ? `${fmtBRL(proventos)}${mProv && mProv.primeira > 0 ? ` (${mProv.segunda >= mProv.primeira ? "crescendo" : "caindo"} entre as metades dos meses)` : ""}` : "nenhum registrado" },
    ],
  };

  // Acertos e gargalos, ordenados pelo valor envolvido.
  const acertos: Achado[] = [];
  const gargalos: Achado[] = [];
  const positivos = cheios.length - negativos.length;
  if (positivos > 0 && positivos >= cheios.length * 0.75) acertos.push({ pilar: "ralos", texto: `Sobrou dinheiro em ${positivos} de ${cheios.length} meses.`, impacto: Math.max(sobra, 0) });
  if (varFixo !== null && varFixo <= -0.05) acertos.push({ pilar: "ralos", texto: `O custo fixo caiu ${pct(-varFixo)}: de ${fmtBRL(fixoIni)} para ${fmtBRL(fixoFim)} por mês.`, impacto: (fixoIni - fixoFim) * 12 });
  if (varRenda !== null && varRenda >= 0.05) acertos.push({ pilar: "torneira", texto: `A renda cresceu ${pct(varRenda)} da primeira para a segunda metade dos meses.`, impacto: (mRenda!.segunda - mRenda!.primeira) * mRenda!.n });
  if (mesesComAporte > 0 && mesesComAporte >= cheios.length / 2) acertos.push({ pilar: "automaticas", texto: `Fez aportes em ${mesesComAporte} de ${cheios.length} meses, somando ${fmtBRL(aportes)}.`, impacto: aportes });
  if (taxaAporte !== null && taxaAporte >= meta) acertos.push({ pilar: "automaticas", texto: `Guardou ${pct(taxaAporte)} da renda, acima da meta de ${pct(meta)}.`, impacto: aportes });
  if (mProv && mProv.primeira > 0 && mProv.segunda > mProv.primeira) acertos.push({ pilar: "automaticas", texto: `Os proventos recebidos cresceram entre a primeira e a segunda metade dos meses (total de ${fmtBRL(proventos)}).`, impacto: proventos });
  if (varPat !== null && varPat > 0) acertos.push({ pilar: "automaticas", texto: `O patrimônio registrado cresceu ${fmtBRL(varPat)}.`, impacto: varPat });
  if (buracos === 0) acertos.push({ pilar: "buracos", texto: "Nenhum juro, multa, tarifa ou gasto acima do previsto foi registrado.", impacto: 0 });

  if (negativos.length) gargalos.push({ pilar: "ralos", texto: `${negativos.length} ${negativos.length === 1 ? "mês fechou" : "meses fecharam"} no vermelho (${negativos.map((m) => m.label).join(", ")}), somando ${fmtBRL(-soma(negativos.map((m) => ({ valor: m.sobra }))))} de falta.`, impacto: -soma(negativos.map((m) => ({ valor: m.sobra }))) });
  if (totVaz > 0) gargalos.push({ pilar: "buracos", texto: `${fmtBRL(totVaz)} em juros, multas e tarifas (${vazamentos.slice(0, 3).map((v) => v.nome).join(", ")}).`, impacto: totVaz });
  if (estouro > 0) gargalos.push({ pilar: "buracos", texto: `${fmtBRL(estouro)} gastos acima do previsto ao longo do ano.`, impacto: estouro });
  if (taxas > 0) gargalos.push({ pilar: "buracos", texto: `${fmtBRL(taxas)} em taxas nas movimentações de investimentos.`, impacto: taxas });
  if (varFixo !== null && varFixo >= 0.05) gargalos.push({ pilar: "ralos", texto: `O custo fixo subiu ${pct(varFixo)}: de ${fmtBRL(fixoIni)} para ${fmtBRL(fixoFim)} por mês (${fmtBRL((fixoFim - fixoIni) * 12)} por ano).`, impacto: (fixoFim - fixoIni) * 12 });
  if (inflacao && mSaidas) gargalos.push({ pilar: "ralos", texto: `As saídas cresceram ${pct(cresceSaida!)} entre a primeira e a segunda metade dos meses, mais do que a renda: o padrão de vida subiu.`, impacto: (mSaidas.segunda - mSaidas.primeira) * mSaidas.n });
  if (peso !== null && peso > 0.5) gargalos.push({ pilar: "ralos", texto: `Custos fixos e parcelas levaram ${pct(peso)} da renda (referência: até 50%).`, impacto: (peso - 0.5) * renda });
  if (varRenda !== null && varRenda <= -0.1) gargalos.push({ pilar: "torneira", texto: `A renda caiu ${pct(-varRenda)} da primeira para a segunda metade dos meses.`, impacto: (mRenda!.primeira - mRenda!.segunda) * mRenda!.n });
  if (concentracao !== null && concentracao >= 0.8 && fontes.length) gargalos.push({ pilar: "torneira", texto: `Dependência de uma torneira: "${fontes[0].nome}" é ${pct(concentracao)} da renda.`, impacto: 0 });
  if (temInvest && (taxaAporte ?? 0) < meta && renda > 0) gargalos.push({ pilar: "automaticas", texto: aportes > 0 ? `Os aportes ficaram em ${pct(taxaAporte!)} da renda; faltaram ${fmtBRL(meta * renda - aportes)} para a meta de ${pct(meta)}.` : `Nenhum aporte registrado como movimentação; a meta de ${pct(meta)} da renda seria ${fmtBRL(meta * renda)} no ano.`, impacto: meta * renda - aportes });
  if (!temInvest && renda > 0) gargalos.push({ pilar: "automaticas", texto: "Nenhuma torneira automática instalada: não há investimentos registrados no Patrimônio.", impacto: meta * renda });
  if (varPat !== null && varPat < 0) gargalos.push({ pilar: "automaticas", texto: `O patrimônio registrado caiu ${fmtBRL(-varPat)}.`, impacto: -varPat });

  // Plano de ação, um bloco por pilar.
  const plano: Record<PilarChave, string[]> = { buracos: [], ralos: [], torneira: [], automaticas: [] };
  vazamentos.slice(0, 3).forEach((v) => plano.buracos.push(`Cortar ou renegociar "${v.nome}": ${fmtBRL(v.valor)} no ano.`));
  if (estouro > 0) plano.buracos.push(`Pôr um teto nos gastos variáveis: ${fmtBRL(estouro)} passaram do previsto no ano.`);
  if (assinaturas.length) plano.buracos.push(`Conferir se usa todas as assinaturas: ${assinaturas.map((a) => a.nome).join(", ")} somaram ${fmtBRL(totAss)}.`);
  if (!plano.buracos.length) plano.buracos.push("Manter o registro de cada gasto e marcar o previsto de cada item, para que um vazamento apareça logo no mês em que surgir.");
  if (categorias[0] && saidas > 0) plano.ralos.push(`Rever "${categorias[0].nome}", o maior gasto do ano (${pct(categorias[0].valor / saidas)} das saídas).`);
  if (varFixo !== null && varFixo >= 0.05) plano.ralos.push(`Trazer o custo fixo de volta para perto de ${fmtBRL(fixoIni)} por mês.`);
  if (peso !== null && peso > 0.5) plano.ralos.push(`Reduzir custos fixos e parcelas para até 50% da renda (hoje ${pct(peso)}); evitar parcelas novas até lá.`);
  if (!plano.ralos.length) plano.ralos.push("O custo de vida ficou controlado: manter o custo fixo no nível atual quando a renda subir.");
  if (concentracao !== null && concentracao >= 0.8 && fontes.length) plano.torneira.push(`Criar uma segunda fonte de renda: hoje "${fontes[0].nome}" responde por ${pct(concentracao)} do que entra.`);
  if (varRenda !== null && varRenda <= -0.1) plano.torneira.push("Investigar a queda de renda na segunda metade dos meses e repor a fonte que diminuiu.");
  if (cv !== null && cv > 0.3) plano.torneira.push("Com renda instável, guardar nos meses bons para cobrir os meses fracos.");
  if (!plano.torneira.length && renda > 0) plano.torneira.push(`Manter a renda média de ${fmtBRL(rendaMedia)} por mês e buscar crescer acima do custo de vida.`);
  if (renda > 0) plano.automaticas.push(`Separar ${fmtBRL(meta * rendaMedia)} por mês (${pct(meta)} da renda média) logo que a renda entrar, antes dos gastos.`);
  if (proventos > 0) plano.automaticas.push(`Reinvestir os proventos que entrarem (${fmtBRL(proventos)} no ano que passou).`);
  if (!temInvest) plano.automaticas.push("Registrar no Patrimônio o que já está guardado, para acompanhar o crescimento mês a mês.");

  return {
    ...base,
    nivel: { estado, texto: nivelTexto },
    pilares: [pBuracos, pRalos, pTorneira, pAuto],
    acertos: ordenar(acertos),
    gargalos: ordenar(gargalos),
    plano,
    notas: notasPadrao(cheios.length, meses.length, "pessoal"),
  };
}

// ───────────────────────────── Empresarial ─────────────────────────────

export function analisarAnoEmpresarial(meses: BizMonthRecord[], ano: number): Relatorio {
  const todos = emOrdem(meses).map((m) => {
    const d = m.data;
    const caixa = d.contas.reduce((s, c) => s + (c.saldo || 0), 0);
    const receitaProdutos = d.produtos.reduce((s, p) => s + (p.receitaBruta || 0), 0);
    const custoDireto = d.produtos.reduce((s, p) => s + (p.custoDireto || 0), 0);
    const entradas = d.receber.reduce((s, r) => s + (r.valor || 0), 0);
    const contas = d.pagar.reduce((s, p) => s + (p.valor || 0), 0);
    return {
      label: m.label, caixa, receitaProdutos, custoDireto, entradas, contas, custosFixos: d.custosFixos || 0,
      receberAberto: d.receber.filter((r) => !r.recebido).reduce((s, r) => s + (r.valor || 0), 0),
      pagarItens: d.pagar.map((p) => ({ nome: nomeDe(p.descricao), valor: p.valor || 0 })),
      produtos: d.produtos.map((p) => ({ nome: nomeDe(p.nome), receita: p.receitaBruta || 0, margem: (p.receitaBruta || 0) - (p.custoDireto || 0) })),
    };
  });
  const cheios = todos.filter((m) => m.caixa !== 0 || m.entradas > 0 || m.contas > 0 || m.receitaProdutos > 0 || m.custosFixos > 0);
  const base = { ano, ambiente: "empresarial" as const, mesesComDados: cheios.length, mesesNoAno: meses.length };
  if (!cheios.length) return vazio(base, "Nenhum mês do ano tem contas, recebimentos, pagamentos ou produtos registrados.");

  const ini = cheios[0], fim = cheios[cheios.length - 1];
  const usaProdutos = cheios.some((m) => m.receitaProdutos > 0);
  const faturamento = cheios.map((m) => (usaProdutos ? m.receitaProdutos : m.entradas));
  const fatTotal = faturamento.reduce((a, b) => a + b, 0);
  const contasTotal = soma(cheios.map((m) => ({ valor: m.contas })));
  const varCaixa = cheios.length > 1 ? fim.caixa - ini.caixa : null;
  const limiar = 0.02 * Math.max(Math.abs(ini.caixa), 1);
  const estado = varCaixa === null ? (fatTotal - contasTotal > 0 ? "subiu" : fatTotal - contasTotal < 0 ? "baixou" : "estagnou") : varCaixa > limiar ? "subiu" : varCaixa < -limiar ? "baixou" : "estagnou";
  const nivelTexto = `${varCaixa !== null ? `O dinheiro disponível foi de ${fmtBRL(ini.caixa)} (${ini.label}) para ${fmtBRL(fim.caixa)} (${fim.label})` : `Há um só mês registrado (${fim.label}), com ${fmtBRL(fim.caixa)} disponíveis`}. ${usaProdutos ? "A receita dos produtos somou" : "As entradas registradas somaram"} ${fmtBRL(fatTotal)} e as contas a pagar, ${fmtBRL(contasTotal)}.`;

  // 1. Buracos.
  const vazamentos = agrupar(cheios.flatMap((m) => m.pagarItens.filter((p) => VAZAMENTO.test(p.nome))));
  const totVaz = soma(vazamentos.map((v) => ({ valor: v.valor })));
  const prejuizo = agrupar(cheios.flatMap((m) => m.produtos.filter((p) => p.margem < 0).map((p) => ({ nome: p.nome, valor: -p.margem }))));
  const totPrej = soma(prejuizo.map((p) => ({ valor: p.valor })));
  const buracos = totVaz + totPrej;
  const pBuracos: Pilar = {
    chave: "buracos", titulo: PILAR_TITULO.buracos, pergunta: "Desperdícios e vazamentos",
    status: fatTotal > 0 && buracos > 0.05 * fatTotal ? "ruim" : buracos > 0 ? "atencao" : "bom",
    resumo: buracos > 0 ? `${fmtBRL(buracos)} saíram por juros, multas e tarifas ou por produtos vendidos abaixo do custo.` : "Nenhum juro, multa, tarifa ou produto com prejuízo foi registrado.",
    indicadores: [
      { rotulo: "Juros, multas e tarifas (pelo nome da conta)", valor: fmtBRL(totVaz) },
      { rotulo: "Produtos com margem negativa", valor: prejuizo.length ? `${fmtBRL(totPrej)} (${prejuizo.map((p) => p.nome).join(", ")})` : "nenhum" },
      { rotulo: "A receber em aberto no último mês", valor: fmtBRL(fim.receberAberto) },
    ],
  };

  // 2. Ralos.
  const comFixo = cheios.filter((m) => m.custosFixos > 0);
  const fixoIni = comFixo[0]?.custosFixos ?? 0, fixoFim = comFixo[comFixo.length - 1]?.custosFixos ?? 0;
  const varFixo = comFixo.length > 1 ? variacao(fixoIni, fixoFim) : null;
  const fixosAno = soma(cheios.map((m) => ({ valor: m.custosFixos })));
  const peso = fatTotal > 0 ? fixosAno / fatTotal : null;
  const maioresContas = agrupar(cheios.flatMap((m) => m.pagarItens)).slice(0, 3);
  const pRalos: Pilar = {
    chave: "ralos", titulo: PILAR_TITULO.ralos, pergunta: "Custos fixos e contas necessárias",
    status: (peso !== null && peso > 0.6) ? "ruim" : (peso !== null && peso > 0.4) || (varFixo ?? 0) > 0.05 ? "atencao" : peso === null && !comFixo.length ? "sem-dados" : "bom",
    resumo: peso !== null ? `Os custos fixos do ano levaram ${pct(peso)} ${usaProdutos ? "da receita dos produtos" : "das entradas"}.` : comFixo.length ? `Custo fixo de ${fmtBRL(fixoFim)} por mês, sem receita registrada para comparar.` : "Nenhum custo fixo registrado.",
    indicadores: [
      { rotulo: "Custo fixo mensal (primeiro → último mês)", valor: comFixo.length ? `${fmtBRL(fixoIni)} → ${fmtBRL(fixoFim)}${varFixo !== null ? ` (${varFixo >= 0 ? "+" : ""}${pct(varFixo)})` : ""}` : "—" },
      { rotulo: "Custo fixo sobre a receita (referência: até 40%)", valor: peso === null ? "—" : pct(peso) },
      { rotulo: "Maiores contas a pagar do ano", valor: maioresContas.length ? maioresContas.map((c) => `${c.nome} ${fmtBRL(c.valor)}`).join(" · ") : "—" },
    ],
  };

  // 3. Torneira principal.
  const mFat = metades(faturamento);
  const varFat = mFat ? variacao(mFat.primeira, mFat.segunda) : null;
  const cv = coefVariacao(faturamento);
  const fontes = usaProdutos ? agrupar(cheios.flatMap((m) => m.produtos.map((p) => ({ nome: p.nome, valor: p.receita })))) : [];
  const concentracao = usaProdutos && fatTotal > 0 && fontes.length ? fontes[0].valor / fatTotal : null;
  const pTorneira: Pilar = {
    chave: "torneira", titulo: PILAR_TITULO.torneira, pergunta: "Faturamento",
    status: fatTotal <= 0 ? "sem-dados" : (varFat ?? 0) < -0.1 ? "ruim" : (concentracao ?? 0) >= 0.7 || (cv ?? 0) > 0.3 ? "atencao" : "bom",
    resumo: fatTotal <= 0 ? "Nenhuma receita ou entrada registrada no ano." : `${usaProdutos ? "Receita dos produtos" : "Entradas registradas"}: média de ${fmtBRL(media(faturamento.filter((f) => f > 0)))} por mês${varFat !== null ? `, ${varFat >= 0 ? "subindo" : "caindo"} ${pct(Math.abs(varFat))} entre a primeira e a segunda metade dos meses` : ""}.`,
    indicadores: [
      { rotulo: usaProdutos ? "Receita dos produtos no ano" : "Entradas registradas no ano", valor: fmtBRL(fatTotal) },
      { rotulo: "Variação entre as metades dos meses", valor: varFat === null ? "—" : `${varFat >= 0 ? "+" : ""}${pct(varFat)}` },
      { rotulo: "Constância (oscilação mês a mês)", valor: cv === null ? "—" : cv <= 0.1 ? "estável" : cv <= 0.3 ? `oscila ${pct(cv)}` : `instável (${pct(cv)})` },
      { rotulo: "Produto que mais fatura", valor: concentracao === null ? (usaProdutos ? "—" : "cadastre os produtos para ver") : `${fontes[0].nome}: ${pct(concentracao)} da receita` },
    ],
  };

  // 4. Torneiras automáticas: na empresa, a água guardada é a reserva de caixa (a aba não registra investimentos).
  const reservaIni = ini.custosFixos > 0 ? ini.caixa / ini.custosFixos : null;
  const reservaFim = fim.custosFixos > 0 ? fim.caixa / fim.custosFixos : null;
  const faixa = faixaReserva(reservaFim);
  const pAuto: Pilar = {
    chave: "automaticas", titulo: PILAR_TITULO.automaticas, pergunta: "Reserva de caixa da empresa",
    status: faixa === null ? "sem-dados" : faixa === "saudavel" ? "bom" : faixa === "atencao" ? "atencao" : "ruim",
    resumo: faixa === null ? "Informe os custos fixos para medir quantos meses o caixa cobre." : `O caixa do fim do ano cobre ${reservaFim!.toFixed(1).replace(".", ",")} meses de custos fixos. A aba Empresarial não registra investimentos.`,
    indicadores: [
      { rotulo: "Reserva em meses (primeiro → último mês)", valor: reservaIni !== null && reservaFim !== null && cheios.length > 1 ? `${reservaIni.toFixed(1).replace(".", ",")} → ${reservaFim.toFixed(1).replace(".", ",")}` : reservaFim !== null ? reservaFim.toFixed(1).replace(".", ",") : "—" },
      { rotulo: "Variação do dinheiro disponível", valor: varCaixa === null ? "—" : `${varCaixa >= 0 ? "+" : "−"}${fmtBRL(Math.abs(varCaixa))}` },
      { rotulo: "Investimentos da empresa", valor: "não registrados nesta aba" },
    ],
  };

  const acertos: Achado[] = [];
  const gargalos: Achado[] = [];
  if (varCaixa !== null && varCaixa > 0) acertos.push({ pilar: "automaticas", texto: `O dinheiro disponível cresceu ${fmtBRL(varCaixa)} de ${ini.label} para ${fim.label}.`, impacto: varCaixa });
  if (faixa === "saudavel") acertos.push({ pilar: "automaticas", texto: "A reserva de caixa cobre 4 meses ou mais de custos fixos.", impacto: fim.caixa });
  if (varFat !== null && varFat >= 0.05) acertos.push({ pilar: "torneira", texto: `O faturamento cresceu ${pct(varFat)} entre a primeira e a segunda metade dos meses.`, impacto: (mFat!.segunda - mFat!.primeira) * mFat!.n });
  if (varFixo !== null && varFixo <= -0.05) acertos.push({ pilar: "ralos", texto: `O custo fixo caiu ${pct(-varFixo)}: de ${fmtBRL(fixoIni)} para ${fmtBRL(fixoFim)} por mês.`, impacto: (fixoIni - fixoFim) * 12 });
  if (buracos === 0) acertos.push({ pilar: "buracos", texto: "Nenhum juro, multa, tarifa ou produto com prejuízo foi registrado.", impacto: 0 });

  if (varCaixa !== null && varCaixa < 0) gargalos.push({ pilar: "automaticas", texto: `O dinheiro disponível caiu ${fmtBRL(-varCaixa)} de ${ini.label} para ${fim.label}.`, impacto: -varCaixa });
  if (faixa === "critica" || faixa === "atencao") gargalos.push({ pilar: "automaticas", texto: `A reserva de caixa cobre só ${reservaFim!.toFixed(1).replace(".", ",")} meses de custos fixos (referência: 4 meses).`, impacto: Math.max(0, 4 * fim.custosFixos - fim.caixa) });
  if (totVaz > 0) gargalos.push({ pilar: "buracos", texto: `${fmtBRL(totVaz)} em juros, multas e tarifas (${vazamentos.slice(0, 3).map((v) => v.nome).join(", ")}).`, impacto: totVaz });
  if (totPrej > 0) gargalos.push({ pilar: "buracos", texto: `Produtos vendidos abaixo do custo: ${prejuizo.map((p) => p.nome).join(", ")} (${fmtBRL(totPrej)} de prejuízo).`, impacto: totPrej });
  if (varFixo !== null && varFixo >= 0.05) gargalos.push({ pilar: "ralos", texto: `O custo fixo subiu ${pct(varFixo)}: de ${fmtBRL(fixoIni)} para ${fmtBRL(fixoFim)} por mês.`, impacto: (fixoFim - fixoIni) * 12 });
  if (peso !== null && peso > 0.4) gargalos.push({ pilar: "ralos", texto: `Os custos fixos levaram ${pct(peso)} ${usaProdutos ? "da receita dos produtos" : "das entradas"} (referência: até 40%).`, impacto: (peso - 0.4) * fatTotal });
  if (varFat !== null && varFat <= -0.1) gargalos.push({ pilar: "torneira", texto: `O faturamento caiu ${pct(-varFat)} da primeira para a segunda metade dos meses.`, impacto: (mFat!.primeira - mFat!.segunda) * mFat!.n });
  if (concentracao !== null && concentracao >= 0.7) gargalos.push({ pilar: "torneira", texto: `Dependência de uma torneira: "${fontes[0].nome}" é ${pct(concentracao)} da receita.`, impacto: 0 });

  const plano: Record<PilarChave, string[]> = { buracos: [], ralos: [], torneira: [], automaticas: [] };
  vazamentos.slice(0, 3).forEach((v) => plano.buracos.push(`Eliminar "${v.nome}": ${fmtBRL(v.valor)} no ano (pagar em dia ou renegociar).`));
  prejuizo.slice(0, 3).forEach((p) => plano.buracos.push(`Rever preço ou custo de "${p.nome}", vendido abaixo do custo.`));
  if (fim.receberAberto > 0) plano.buracos.push(`Cobrar o que está em aberto: ${fmtBRL(fim.receberAberto)} a receber no último mês.`);
  if (!plano.buracos.length) plano.buracos.push("Manter as contas em dia e conferir a margem de cada produto todo mês.");
  if (maioresContas[0]) plano.ralos.push(`Renegociar "${maioresContas[0].nome}", a maior conta do ano (${fmtBRL(maioresContas[0].valor)}).`);
  if (varFixo !== null && varFixo >= 0.05) plano.ralos.push(`Trazer o custo fixo de volta para perto de ${fmtBRL(fixoIni)} por mês.`);
  if (peso !== null && peso > 0.4) plano.ralos.push(`Baixar o custo fixo para até 40% da receita (hoje ${pct(peso)}).`);
  if (!plano.ralos.length) plano.ralos.push("Os custos estão controlados: só aumentar o custo fixo quando a receita sustentar.");
  if (concentracao !== null && concentracao >= 0.7) plano.torneira.push(`Reduzir a dependência de "${fontes[0].nome}": desenvolver outro produto ou serviço.`);
  if (varFat !== null && varFat <= -0.1) plano.torneira.push("Investigar a queda de faturamento na segunda metade dos meses.");
  if (!usaProdutos) plano.torneira.push("Cadastrar os produtos ou serviços com receita e custo, para saber qual dá mais resultado.");
  if (!plano.torneira.length) plano.torneira.push("Manter a constância das vendas e acompanhar a margem de cada produto.");
  if (fim.custosFixos > 0 && faixa !== "saudavel") plano.automaticas.push(`Formar reserva de 4 meses de custos fixos: faltam ${fmtBRL(Math.max(0, 4 * fim.custosFixos - fim.caixa))}.`);
  if (fim.custosFixos <= 0) plano.automaticas.push("Informar o custo fixo mensal para medir a reserva de caixa.");
  plano.automaticas.push("Separar uma parte fixa de cada recebimento para a reserva da empresa, antes de novas despesas.");

  return {
    ...base,
    nivel: { estado, texto: nivelTexto },
    pilares: [pBuracos, pRalos, pTorneira, pAuto],
    acertos: ordenar(acertos),
    gargalos: ordenar(gargalos),
    plano,
    notas: notasPadrao(cheios.length, meses.length, "empresarial"),
  };
}

function notasPadrao(cheios: number, total: number, ambiente: "pessoal" | "empresarial") {
  return [
    `Análise feita no seu aparelho com os números registrados em ${cheios} de ${total} meses; nada é enviado para fora.`,
    ambiente === "pessoal" ? "Juros, multas, tarifas e assinaturas são encontrados pelo nome que você deu a cada item." : "Juros, multas e tarifas são encontrados pelo nome que você deu a cada conta a pagar.",
    "É um diagnóstico dos seus registros, não uma recomendação de investimento.",
  ];
}

function vazio(base: Pick<Relatorio, "ano" | "ambiente" | "mesesComDados" | "mesesNoAno">, motivo: string): Relatorio {
  const pilares = (Object.keys(PILAR_TITULO) as PilarChave[]).map((chave) => ({ chave, titulo: PILAR_TITULO[chave], pergunta: "", status: "sem-dados" as Status, resumo: "Sem dados no ano.", indicadores: [] }));
  return { ...base, nivel: { estado: "sem-dados", texto: motivo }, pilares, acertos: [], gargalos: [], plano: { buracos: [], ralos: [], torneira: [], automaticas: [] }, notas: notasPadrao(0, base.mesesNoAno, base.ambiente) };
}
