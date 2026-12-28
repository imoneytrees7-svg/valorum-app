// Análise do ano: motor de regras que roda no aparelho, só com os números registrados.
// Quatro blocos: desperdícios, custo de vida (custos fixos), renda (faturamento) e patrimônio (reserva de caixa).
// A ideia do "balde" foi só a base do raciocínio; o texto para o usuário é simples e direto (pedido do titular, 28/12).
// Não envia dados a ninguém e não recomenda investimentos.
// Parecer de conformidade (T-0053): o pilar 4 pessoal só descreve os registros, sem meta, sem nota vermelha e sem gargalo.
import { fmtBRL } from "./calc";
import type { LineItem, MonthRecord } from "./types";
import { portfolio, hasRecordedBalance, type PortfolioData } from "./portfolio";
import type { BizMonthRecord } from "./bizTypes";
import { faixaReserva } from "./bizCalc";
import { monthIndex } from "./navigation";

export type Status = "bom" | "atencao" | "ruim" | "sem-dados" | "registro";
export type PilarChave = "buracos" | "ralos" | "torneira" | "automaticas";

export interface Indicador { rotulo: string; valor: string }
export interface Pilar { chave: PilarChave; titulo: string; pergunta: string; status: Status; resumo: string; indicadores: Indicador[] }
export interface Achado { pilar: PilarChave; texto: string; impacto: number }
export interface Relatorio {
  ano: number;
  ambiente: "pessoal" | "empresarial";
  mesesComDados: number;
  mesesNoAno: number;
  nivel: { estado: "subiu" | "estagnou" | "baixou" | "sem-dados"; titulo: string; texto: string };
  pilares: Pilar[];
  acertos: Achado[];
  gargalos: Achado[];
  plano: Record<PilarChave, string[]>;
  notas: string[];
}

export const PILAR_TITULO: Record<"pessoal" | "empresarial", Record<PilarChave, string>> = {
  pessoal: { buracos: "Desperdícios", ralos: "Custo de vida", torneira: "Renda", automaticas: "Patrimônio" },
  empresarial: { buracos: "Desperdícios", ralos: "Custos fixos", torneira: "Faturamento", automaticas: "Reserva de caixa" },
};
const TITULO_NIVEL = {
  pessoal: { subiu: "Sobrou dinheiro no ano", estagnou: "O que entrou e o que saiu ficaram quase iguais", baixou: "Faltou dinheiro no ano" },
  empresarial: { subiu: "O caixa da empresa cresceu", estagnou: "O caixa da empresa ficou estável", baixou: "O caixa da empresa diminuiu" },
  // Sem saldo de conta informado no ano, o resumo compara o que entrou com o que saiu.
  empresarialSemCaixa: { subiu: "Entrou mais do que saiu", estagnou: "Entrou e saiu quase o mesmo valor", baixou: "Saiu mais do que entrou" },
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
const extraFixo = (fixos: number[]) => fixos.slice(1).reduce((s, f) => s + (f - fixos[0]), 0);
const reservaTexto = (v: number) => (v <= 0 ? "0" : v.toFixed(1).replace(".", ","));
const ordenar = (xs: Achado[]) => [...xs].sort((a, b) => b.impacto - a.impacto).slice(0, 5);

// ───────────────────────────── Pessoal ─────────────────────────────

interface MesPessoal {
  label: string;
  registrado: boolean;
  renda: number; fixos: number; variaveis: number; parcelas: number; saidas: number; sobra: number;
  patrimonio: number | null; aportes: number; retiradas: number; proventos: number; taxas: number;
  estouro: number; fontes: { nome: string; valor: number }[]; gastos: { nome: string; valor: number }[];
}

function mesPessoal(m: MonthRecord): MesPessoal {
  const d = m.data;
  const renda = soma(d.entradas), fixos = soma(d.saidasFixos), variaveis = soma(d.saidasVariaveis), parcelas = soma(d.parcelamentos);
  const saidas = fixos + variaveis + parcelas;
  const parcelasProprias = soma(d.parcelamentos.filter((i) => !i.installmentGenerated));
  const pd = d as unknown as PortfolioData;
  const movs = pd.investmentMovements ?? [];
  const porTipo = (k: string) => movs.filter((x) => x.kind === k).reduce((s, x) => s + (x.amount || 0), 0);
  const estouro = [...d.saidasFixos, ...d.saidasVariaveis].filter((i) => !VAZAMENTO.test(i.item || "")).reduce((s, i) => s + (i.previsto > 0 ? Math.max(0, (i.real || 0) - i.previsto) : 0), 0);
  const gastos = [...d.saidasFixos, ...d.saidasVariaveis, ...d.parcelamentos].map((i: LineItem) => ({ nome: nomeDe(i.item), valor: i.real || 0 }));
  return {
    label: m.label, renda, fixos, variaveis, parcelas, saidas, sobra: renda - saidas,
    registrado: renda > 0 || fixos > 0 || variaveis > 0 || parcelasProprias > 0,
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
  const cheios = todos.filter((m) => m.registrado);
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
  const nivelTexto = `Você recebeu ${fmtBRL(renda)} e gastou ${fmtBRL(saidas)} em ${cheios.length} ${cheios.length === 1 ? "mês" : "meses"} registrados, ${sobra >= 0 ? "sobrando" : "faltando"} ${fmtBRL(Math.abs(sobra))}${renda > 0 ? ` (${pct(Math.abs(sobra) / renda)} da renda)` : ""}.${varPat !== null ? ` O patrimônio registrado foi de ${fmtBRL(patIni!)} (${patrimonios[0].label}) para ${fmtBRL(patFim!)} (${patrimonios[patrimonios.length - 1].label}).` : ""}`;

  // 1. Buracos.
  const vazamentos = agrupar(cheios.flatMap((m) => m.gastos.filter((g) => VAZAMENTO.test(g.nome))));
  const assinaturas = agrupar(cheios.flatMap((m) => m.gastos.filter((g) => ASSINATURA.test(g.nome))));
  const totVaz = soma(vazamentos.map((v) => ({ valor: v.valor })));
  const totAss = soma(assinaturas.map((v) => ({ valor: v.valor })));
  const estouro = soma(cheios.map((m) => ({ valor: m.estouro })));
  const taxas = soma(cheios.map((m) => ({ valor: m.taxas })));
  const buracos = totVaz + estouro + taxas;
  const pBuracos: Pilar = {
    chave: "buracos", titulo: PILAR_TITULO.pessoal.buracos, pergunta: "Juros, multas, tarifas e gastos acima do previsto",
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
    chave: "ralos", titulo: PILAR_TITULO.pessoal.ralos, pergunta: "Quanto custou manter a rotina",
    status: renda <= 0 ? "sem-dados" : (peso !== null && peso > 0.6) || inflacao ? "ruim" : (peso !== null && peso > 0.5) || (varFixo ?? 0) > 0.05 ? "atencao" : "bom",
    resumo: inflacao ? `Os gastos cresceram ${pct(cresceSaida!)} do começo para o fim do ano, mais do que a renda (${cresceRenda === null ? "sem comparação" : pct(cresceRenda)}).` : peso !== null ? `Custos fixos e parcelas levaram ${pct(peso)} da renda do ano.` : "Sem renda registrada para comparar.",
    indicadores: [
      { rotulo: "Custo fixo mensal (primeiro → último mês)", valor: comFixo.length ? `${fmtBRL(fixoIni)} → ${fmtBRL(fixoFim)}${varFixo !== null ? ` (${varFixo >= 0 ? "+" : ""}${pct(varFixo)})` : ""}` : "—" },
      { rotulo: "Parte da renda em custos fixos e parcelas (referência: até 50%)", valor: peso === null ? "—" : pct(peso) },
      { rotulo: "Meses em que gastou mais do que ganhou", valor: `${negativos.length} de ${cheios.length}` },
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
    chave: "torneira", titulo: PILAR_TITULO.pessoal.torneira, pergunta: "Quanto entrou e de onde veio",
    status: renda <= 0 ? "sem-dados" : (varRenda ?? 0) < -0.1 ? "ruim" : (concentracao ?? 0) >= 0.8 || (cv ?? 0) > 0.3 ? "atencao" : "bom",
    resumo: renda <= 0 ? "Nenhuma renda registrada no ano." : `Renda média de ${fmtBRL(rendaMedia)} por mês${varRenda !== null ? `, ${varRenda >= 0 ? "subindo" : "caindo"} ${pct(Math.abs(varRenda))} do começo para o fim do ano` : ""}.`,
    indicadores: [
      { rotulo: "Renda do ano", valor: fmtBRL(renda) },
      { rotulo: "Variação do começo para o fim do ano", valor: varRenda === null ? "—" : `${varRenda >= 0 ? "+" : ""}${pct(varRenda)}` },
      { rotulo: "Diferença de um mês para outro", valor: cv === null ? "—" : cv <= 0.1 ? "pequena" : cv <= 0.3 ? `média (${pct(cv)})` : `grande (${pct(cv)})` },
      { rotulo: "Maior fonte", valor: concentracao === null ? "—" : `${fontes[0].nome}: ${pct(concentracao)} da renda (${fontes.length} ${fontes.length === 1 ? "fonte" : "fontes"})` },
    ],
  };

  // 4. Torneiras automáticas.
  const aportes = soma(todos.map((m) => ({ valor: m.aportes })));
  const proventos = soma(todos.map((m) => ({ valor: m.proventos })));
  const mesesComAporte = todos.filter((m) => m.aportes > 0).length;
  const taxaAporte = renda > 0 && aportes > 0 ? aportes / renda : null;
  const mProv = metades(todos.map((m) => m.proventos));
  const temInvest = aportes > 0 || proventos > 0 || patrimonios.length > 0;
  const pAuto: Pilar = {
    chave: "automaticas", titulo: PILAR_TITULO.pessoal.automaticas, pergunta: "O que foi guardado (aportes) e os rendimentos recebidos (proventos)",
    status: !temInvest ? "sem-dados" : "registro",
    resumo: !temInvest ? "Nenhum investimento, aporte ou provento registrado no Patrimônio." : taxaAporte !== null ? `Os aportes registrados somaram ${fmtBRL(aportes)}, o equivalente a ${pct(taxaAporte)} da renda registrada.` : "Não há aportes registrados como movimentação; a análise usa o saldo do Patrimônio.",
    indicadores: [
      { rotulo: "Aportes registrados", valor: aportes > 0 ? `${fmtBRL(aportes)} em ${mesesComAporte} ${mesesComAporte === 1 ? "mês" : "meses"}` : "nenhum" },
      { rotulo: "Aportes sobre a renda registrada", valor: taxaAporte === null ? "—" : pct(taxaAporte) },
      { rotulo: "Patrimônio registrado (início → fim)", valor: varPat === null ? "—" : `${fmtBRL(patIni!)} → ${fmtBRL(patFim!)}` },
      { rotulo: "Proventos recebidos no ano", valor: proventos > 0 ? `${fmtBRL(proventos)}${mProv && mProv.primeira > 0 ? ` (${mProv.segunda >= mProv.primeira ? "crescendo" : "caindo"} do começo para o fim do ano)` : ""}` : "nenhum registrado" },
    ],
  };

  // Acertos e gargalos, ordenados pelo valor envolvido.
  const acertos: Achado[] = [];
  const gargalos: Achado[] = [];
  const positivos = cheios.length - negativos.length;
  if (positivos > 0 && positivos >= cheios.length * 0.75) acertos.push({ pilar: "ralos", texto: `Sobrou dinheiro em ${positivos} de ${cheios.length} meses.`, impacto: Math.max(sobra, 0) });
  if (varFixo !== null && varFixo <= -0.05) acertos.push({ pilar: "ralos", texto: `O custo fixo caiu ${pct(-varFixo)}: de ${fmtBRL(fixoIni)} para ${fmtBRL(fixoFim)} por mês.`, impacto: Math.max(0, -extraFixo(comFixo.map((m) => m.fixos))) });
  if (varRenda !== null && varRenda >= 0.05) acertos.push({ pilar: "torneira", texto: `A renda cresceu ${pct(varRenda)} do começo para o fim do ano.`, impacto: (mRenda!.segunda - mRenda!.primeira) * mRenda!.n });
  if (mesesComAporte > 0 && mesesComAporte >= cheios.length / 2) acertos.push({ pilar: "automaticas", texto: `Fez aportes em ${mesesComAporte} de ${cheios.length} meses, somando ${fmtBRL(aportes)}.`, impacto: aportes });
  if (mProv && mProv.primeira > 0 && mProv.segunda > mProv.primeira) acertos.push({ pilar: "automaticas", texto: `Os proventos recebidos cresceram do começo para o fim do ano (total de ${fmtBRL(proventos)}).`, impacto: proventos });
  if (varPat !== null && varPat > 0) acertos.push({ pilar: "automaticas", texto: `O patrimônio registrado cresceu ${fmtBRL(varPat)}.`, impacto: varPat });
  if (buracos === 0) acertos.push({ pilar: "buracos", texto: "Nenhum juro, multa, tarifa ou gasto acima do previsto foi registrado.", impacto: 0 });

  if (negativos.length) gargalos.push({ pilar: "ralos", texto: `${negativos.length} ${negativos.length === 1 ? "mês fechou" : "meses fecharam"} no vermelho (${negativos.map((m) => m.label).join(", ")}), somando ${fmtBRL(-soma(negativos.map((m) => ({ valor: m.sobra }))))} de falta.`, impacto: -soma(negativos.map((m) => ({ valor: m.sobra }))) });
  if (totVaz > 0) gargalos.push({ pilar: "buracos", texto: `${fmtBRL(totVaz)} em juros, multas e tarifas (${vazamentos.slice(0, 3).map((v) => v.nome).join(", ")}).`, impacto: totVaz });
  if (estouro > 0) gargalos.push({ pilar: "buracos", texto: `${fmtBRL(estouro)} gastos acima do previsto ao longo do ano.`, impacto: estouro });
  if (taxas > 0) gargalos.push({ pilar: "buracos", texto: `${fmtBRL(taxas)} em taxas nas movimentações de investimentos.`, impacto: taxas });
  if (varFixo !== null && varFixo >= 0.05) gargalos.push({ pilar: "ralos", texto: `O custo fixo subiu ${pct(varFixo)}: de ${fmtBRL(fixoIni)} para ${fmtBRL(fixoFim)} por mês${extraFixo(comFixo.map((m) => m.fixos)) > 0 ? ` (${fmtBRL(extraFixo(comFixo.map((m) => m.fixos)))} a mais no período)` : ""}.`, impacto: Math.max(0, extraFixo(comFixo.map((m) => m.fixos))) });
  if (inflacao && mSaidas) gargalos.push({ pilar: "ralos", texto: `Os gastos cresceram ${pct(cresceSaida!)} do começo para o fim do ano, mais do que a renda.`, impacto: (mSaidas.segunda - mSaidas.primeira) * mSaidas.n });
  if (peso !== null && peso > 0.5) gargalos.push({ pilar: "ralos", texto: `Custos fixos e parcelas levaram ${pct(peso)} da renda (referência: até 50%).`, impacto: (peso - 0.5) * renda });
  if (varRenda !== null && varRenda <= -0.1) gargalos.push({ pilar: "torneira", texto: `A renda caiu ${pct(-varRenda)} do começo para o fim do ano.`, impacto: (mRenda!.primeira - mRenda!.segunda) * mRenda!.n });
  if (concentracao !== null && concentracao >= 0.8 && fontes.length) gargalos.push({ pilar: "torneira", texto: `Quase toda a renda vem de uma fonte só: "${fontes[0].nome}" (${pct(concentracao)}).`, impacto: 0 });

  // Plano de ação, um bloco por pilar.
  const plano: Record<PilarChave, string[]> = { buracos: [], ralos: [], torneira: [], automaticas: [] };
  vazamentos.slice(0, 3).forEach((v) => plano.buracos.push(`Rever "${v.nome}": ${fmtBRL(v.valor)} no ano.`));
  if (estouro > 0) plano.buracos.push(`Pôr um limite nos gastos variáveis: ${fmtBRL(estouro)} passaram do previsto no ano.`);
  if (assinaturas.length) plano.buracos.push(`Conferir se usa todas as assinaturas: ${assinaturas.map((a) => a.nome).join(", ")} somaram ${fmtBRL(totAss)}.`);
  if (!plano.buracos.length) plano.buracos.push("Continuar registrando cada gasto com o valor previsto, para perceber logo um gasto fora do normal.");
  if (categorias[0] && saidas > 0) plano.ralos.push(`Rever "${categorias[0].nome}", o maior gasto do ano (${pct(categorias[0].valor / saidas)} de tudo que foi gasto).`);
  if (varFixo !== null && varFixo >= 0.05) plano.ralos.push(`Trazer o custo fixo de volta para perto de ${fmtBRL(fixoIni)} por mês.`);
  if (peso !== null && peso > 0.5) plano.ralos.push(`Reduzir custos fixos e parcelas para até 50% da renda (hoje ${pct(peso)}); evitar parcelas novas até lá.`);
  if (!plano.ralos.length) plano.ralos.push("O custo de vida ficou sob controle: manter o custo fixo como está, mesmo se a renda subir.");
  if (concentracao !== null && concentracao >= 0.8 && fontes.length) plano.torneira.push(`Pensar em uma segunda fonte de renda: hoje "${fontes[0].nome}" responde por ${pct(concentracao)} do que entra.`);
  if (varRenda !== null && varRenda <= -0.1) plano.torneira.push("Investigar a queda de renda no fim do ano e repor a fonte que diminuiu.");
  if (cv !== null && cv > 0.3) plano.torneira.push("Como a renda muda muito de um mês para outro, guardar nos meses bons para cobrir os meses fracos.");
  if (!plano.torneira.length && renda > 0) plano.torneira.push(`Manter a renda média de ${fmtBRL(rendaMedia)} por mês e buscar crescer acima do custo de vida.`);
  plano.automaticas.push(temInvest ? "Continuar registrando aportes, retiradas e proventos no Patrimônio, para acompanhar a evolução mês a mês." : "Registrar no Patrimônio o que já está guardado, para acompanhar a evolução mês a mês.");

  return {
    ...base,
    nivel: { estado, titulo: TITULO_NIVEL.pessoal[estado], texto: nivelTexto },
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
      label: m.label, temCaixa: d.contas.some((c) => (c.saldo || 0) !== 0), caixa, receitaProdutos, custoDireto, entradas, contas, custosFixos: d.custosFixos || 0,
      receberAberto: d.receber.filter((r) => !r.recebido).reduce((s, r) => s + (r.valor || 0), 0),
      pagarItens: d.pagar.map((p) => ({ nome: nomeDe(p.descricao), valor: p.valor || 0 })),
      produtos: d.produtos.map((p) => ({ nome: nomeDe(p.nome), receita: p.receitaBruta || 0, margem: (p.receitaBruta || 0) - (p.custoDireto || 0) })),
    };
  });
  const cheios = todos.filter((m) => m.caixa !== 0 || m.entradas > 0 || m.contas > 0 || m.receitaProdutos > 0 || m.custosFixos > 0);
  const base = { ano, ambiente: "empresarial" as const, mesesComDados: cheios.length, mesesNoAno: meses.length };
  if (!cheios.length) return vazio(base, "Nenhum mês do ano tem contas, recebimentos, pagamentos ou produtos registrados.");

  // Caixa: só meses com saldo informado (um mês com só uma conta a pagar não vira "caixa zerado").
  const comCaixa = cheios.filter((m) => m.temCaixa);
  const ini = comCaixa[0] ?? cheios[0], fim = comCaixa[comCaixa.length - 1] ?? cheios[cheios.length - 1];
  const ultimo = cheios[cheios.length - 1];
  const usaProdutos = cheios.some((m) => m.receitaProdutos > 0);
  const soProdutos = cheios.every((m) => m.receitaProdutos > 0 || m.entradas <= 0);
  const faturamento = cheios.map((m) => (m.receitaProdutos > 0 ? m.receitaProdutos : m.entradas));
  const receitaProdutosAno = soma(cheios.map((m) => ({ valor: m.receitaProdutos })));
  const fatTotal = faturamento.reduce((a, b) => a + b, 0);
  const contasTotal = soma(cheios.map((m) => ({ valor: m.contas })));
  const varCaixa = comCaixa.length > 1 ? fim.caixa - ini.caixa : null;
  const limiar = 0.02 * Math.max(Math.abs(ini.caixa), 1);
  const estado = varCaixa === null ? (fatTotal - contasTotal > 0 ? "subiu" : fatTotal - contasTotal < 0 ? "baixou" : "estagnou") : varCaixa > limiar ? "subiu" : varCaixa < -limiar ? "baixou" : "estagnou";
  const nivelTexto = `${varCaixa !== null ? `O dinheiro disponível foi de ${fmtBRL(ini.caixa)} (${ini.label}) para ${fmtBRL(fim.caixa)} (${fim.label})` : (comCaixa.length ? `Há saldo informado em um só mês (${fim.label}): ${fmtBRL(fim.caixa)} disponíveis` : "Nenhum saldo de conta foi informado no ano")}. ${!usaProdutos ? "As entradas registradas somaram" : soProdutos ? "A receita dos produtos somou" : "As vendas registradas somaram"} ${fmtBRL(fatTotal)} e as contas a pagar, ${fmtBRL(contasTotal)}.`;

  // 1. Buracos.
  const vazamentos = agrupar(cheios.flatMap((m) => m.pagarItens.filter((p) => VAZAMENTO.test(p.nome))));
  const totVaz = soma(vazamentos.map((v) => ({ valor: v.valor })));
  const prejuizo = agrupar(cheios.flatMap((m) => m.produtos.filter((p) => p.margem < 0).map((p) => ({ nome: p.nome, valor: -p.margem }))));
  const totPrej = soma(prejuizo.map((p) => ({ valor: p.valor })));
  const buracos = totVaz + totPrej;
  const pBuracos: Pilar = {
    chave: "buracos", titulo: PILAR_TITULO.empresarial.buracos, pergunta: "Juros, multas, tarifas e produtos vendidos com prejuízo",
    status: fatTotal > 0 && buracos > 0.05 * fatTotal ? "ruim" : buracos > 0 ? "atencao" : "bom",
    resumo: buracos > 0 ? `${fmtBRL(buracos)} saíram por juros, multas e tarifas ou por produtos vendidos abaixo do custo.` : "Nenhum juro, multa, tarifa ou produto com prejuízo foi registrado.",
    indicadores: [
      { rotulo: "Juros, multas e tarifas (pelo nome da conta)", valor: fmtBRL(totVaz) },
      { rotulo: "Produtos com margem negativa", valor: prejuizo.length ? `${fmtBRL(totPrej)} (${prejuizo.map((p) => p.nome).join(", ")})` : "nenhum" },
      { rotulo: "A receber em aberto no último mês", valor: fmtBRL(ultimo.receberAberto) },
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
    chave: "ralos", titulo: PILAR_TITULO.empresarial.ralos, pergunta: "Custos que se repetem todo mês",
    status: (peso !== null && peso > 0.6) ? "ruim" : (peso !== null && peso > 0.4) || (varFixo ?? 0) > 0.05 ? "atencao" : peso === null && !comFixo.length ? "sem-dados" : "bom",
    resumo: peso !== null ? `Os custos fixos do ano levaram ${pct(peso)} ${!usaProdutos ? "das entradas" : soProdutos ? "da receita dos produtos" : "da receita registrada"}.` : comFixo.length ? `Custo fixo de ${fmtBRL(fixoFim)} por mês, sem receita registrada para comparar.` : "Nenhum custo fixo registrado.",
    indicadores: [
      { rotulo: "Custo fixo mensal (primeiro → último mês)", valor: comFixo.length ? `${fmtBRL(fixoIni)} → ${fmtBRL(fixoFim)}${varFixo !== null ? ` (${varFixo >= 0 ? "+" : ""}${pct(varFixo)})` : ""}` : "—" },
      { rotulo: "Parte da receita em custo fixo (referência: até 40%)", valor: peso === null ? "—" : pct(peso) },
      { rotulo: "Maiores contas a pagar do ano", valor: maioresContas.length ? maioresContas.map((c) => `${c.nome} ${fmtBRL(c.valor)}`).join(" · ") : "—" },
    ],
  };

  // 3. Torneira principal.
  // Se a fonte da receita muda no ano (entradas em uns meses, produtos em outros), a comparação entre as metades não vale.
  const misto = usaProdutos && !soProdutos;
  const mFat = misto ? null : metades(faturamento);
  const varFat = mFat ? variacao(mFat.primeira, mFat.segunda) : null;
  const cv = misto ? null : coefVariacao(faturamento);
  const fontes = usaProdutos ? agrupar(cheios.flatMap((m) => m.produtos.map((p) => ({ nome: p.nome, valor: p.receita })))) : [];
  const concentracao = receitaProdutosAno > 0 && fontes.length ? fontes[0].valor / receitaProdutosAno : null;
  const pTorneira: Pilar = {
    chave: "torneira", titulo: PILAR_TITULO.empresarial.torneira, pergunta: "Quanto a empresa vendeu",
    status: fatTotal <= 0 ? "sem-dados" : (varFat ?? 0) < -0.1 ? "ruim" : (concentracao ?? 0) >= 0.7 || (cv ?? 0) > 0.3 ? "atencao" : "bom",
    resumo: fatTotal <= 0 ? "Nenhuma receita ou entrada registrada no ano." : `${!usaProdutos ? "Entradas registradas" : soProdutos ? "Receita dos produtos" : "Receita registrada"}: média de ${fmtBRL(media(faturamento.filter((f) => f > 0)))} por mês${varFat !== null ? `, ${varFat >= 0 ? "subindo" : "caindo"} ${pct(Math.abs(varFat))} do começo para o fim do ano` : ""}.`,
    indicadores: [
      { rotulo: !usaProdutos ? "Entradas registradas no ano" : soProdutos ? "Receita dos produtos no ano" : "Receita registrada no ano", valor: fmtBRL(fatTotal) },
      { rotulo: "Variação do começo para o fim do ano", valor: varFat === null ? "—" : `${varFat >= 0 ? "+" : ""}${pct(varFat)}` },
      { rotulo: "Diferença de um mês para outro", valor: cv === null ? "—" : cv <= 0.1 ? "pequena" : cv <= 0.3 ? `média (${pct(cv)})` : `grande (${pct(cv)})` },
      { rotulo: "Produto que mais fatura", valor: concentracao === null ? (usaProdutos ? "—" : "cadastre os produtos para ver") : `${fontes[0].nome}: ${pct(concentracao)} da receita dos produtos` },
    ],
  };

  // 4. Torneiras automáticas: na empresa, a água guardada é a reserva de caixa (a aba não registra investimentos).
  const fixoRef = (m: typeof fim) => (m.custosFixos > 0 ? m.custosFixos : fixoFim);
  const reservaIni = comCaixa.length && fixoRef(ini) > 0 ? Math.max(0, ini.caixa) / fixoRef(ini) : null;
  const reservaFim = comCaixa.length && fixoRef(fim) > 0 ? Math.max(0, fim.caixa) / fixoRef(fim) : null;
  const faixa = faixaReserva(reservaFim);
  const pAuto: Pilar = {
    chave: "automaticas", titulo: PILAR_TITULO.empresarial.automaticas, pergunta: "Quantos meses o caixa cobre os custos fixos",
    status: faixa === null ? "sem-dados" : faixa === "saudavel" ? "bom" : faixa === "atencao" ? "atencao" : "ruim",
    resumo: faixa === null ? "Informe os custos fixos para medir quantos meses o caixa cobre." : `O caixa do fim do ano cobre ${reservaTexto(reservaFim!)} meses de custos fixos. A aba Empresarial não registra investimentos.`,
    indicadores: [
      { rotulo: "Reserva em meses (primeiro → último mês)", valor: reservaIni !== null && reservaFim !== null && comCaixa.length > 1 ? `${reservaTexto(reservaIni)} → ${reservaTexto(reservaFim)}` : reservaFim !== null ? reservaTexto(reservaFim) : "—" },
      { rotulo: "Variação do dinheiro disponível", valor: varCaixa === null ? "—" : `${varCaixa >= 0 ? "+" : "−"}${fmtBRL(Math.abs(varCaixa))}` },
      { rotulo: "Investimentos da empresa", valor: "não registrados nesta aba" },
    ],
  };

  const acertos: Achado[] = [];
  const gargalos: Achado[] = [];
  if (varCaixa !== null && varCaixa > 0) acertos.push({ pilar: "automaticas", texto: `O dinheiro disponível cresceu ${fmtBRL(varCaixa)} de ${ini.label} para ${fim.label}.`, impacto: varCaixa });
  if (faixa === "saudavel") acertos.push({ pilar: "automaticas", texto: "A reserva de caixa cobre 4 meses ou mais de custos fixos.", impacto: fim.caixa });
  if (varFat !== null && varFat >= 0.05) acertos.push({ pilar: "torneira", texto: `O faturamento cresceu ${pct(varFat)} do começo para o fim do ano.`, impacto: (mFat!.segunda - mFat!.primeira) * mFat!.n });
  if (varFixo !== null && varFixo <= -0.05) acertos.push({ pilar: "ralos", texto: `O custo fixo caiu ${pct(-varFixo)}: de ${fmtBRL(fixoIni)} para ${fmtBRL(fixoFim)} por mês.`, impacto: Math.max(0, -extraFixo(comFixo.map((m) => m.custosFixos))) });
  if (buracos === 0) acertos.push({ pilar: "buracos", texto: "Nenhum juro, multa, tarifa ou produto com prejuízo foi registrado.", impacto: 0 });

  if (varCaixa !== null && varCaixa < 0) gargalos.push({ pilar: "automaticas", texto: `O dinheiro disponível caiu ${fmtBRL(-varCaixa)} de ${ini.label} para ${fim.label}.`, impacto: -varCaixa });
  if (faixa === "critica" || faixa === "atencao") gargalos.push({ pilar: "automaticas", texto: `A reserva de caixa cobre só ${reservaTexto(reservaFim!)} meses de custos fixos (referência: 4 meses).`, impacto: Math.max(0, 4 * fixoRef(fim) - Math.max(0, fim.caixa)) });
  if (totVaz > 0) gargalos.push({ pilar: "buracos", texto: `${fmtBRL(totVaz)} em juros, multas e tarifas (${vazamentos.slice(0, 3).map((v) => v.nome).join(", ")}).`, impacto: totVaz });
  if (totPrej > 0) gargalos.push({ pilar: "buracos", texto: `Produtos vendidos abaixo do custo: ${prejuizo.map((p) => p.nome).join(", ")} (${fmtBRL(totPrej)} de prejuízo).`, impacto: totPrej });
  if (varFixo !== null && varFixo >= 0.05) gargalos.push({ pilar: "ralos", texto: `O custo fixo subiu ${pct(varFixo)}: de ${fmtBRL(fixoIni)} para ${fmtBRL(fixoFim)} por mês.`, impacto: Math.max(0, extraFixo(comFixo.map((m) => m.custosFixos))) });
  if (peso !== null && peso > 0.4) gargalos.push({ pilar: "ralos", texto: `Os custos fixos levaram ${pct(peso)} ${!usaProdutos ? "das entradas" : soProdutos ? "da receita dos produtos" : "da receita registrada"} (referência: até 40%).`, impacto: (peso - 0.4) * fatTotal });
  if (varFat !== null && varFat <= -0.1) gargalos.push({ pilar: "torneira", texto: `O faturamento caiu ${pct(-varFat)} do começo para o fim do ano.`, impacto: (mFat!.primeira - mFat!.segunda) * mFat!.n });
  if (concentracao !== null && concentracao >= 0.7) gargalos.push({ pilar: "torneira", texto: `A maior parte das vendas vem de um produto só: "${fontes[0].nome}" (${pct(concentracao)}).`, impacto: 0 });

  const plano: Record<PilarChave, string[]> = { buracos: [], ralos: [], torneira: [], automaticas: [] };
  vazamentos.slice(0, 3).forEach((v) => plano.buracos.push(`Rever "${v.nome}": ${fmtBRL(v.valor)} no ano.`));
  prejuizo.slice(0, 3).forEach((p) => plano.buracos.push(`Rever preço ou custo de "${p.nome}", vendido abaixo do custo.`));
  if (ultimo.receberAberto > 0) plano.buracos.push(`Acompanhar o que está em aberto: ${fmtBRL(ultimo.receberAberto)} a receber no último mês.`);
  if (!plano.buracos.length) plano.buracos.push("Manter as contas em dia e conferir todo mês quanto cada produto deixa de lucro.");
  if (maioresContas[0]) plano.ralos.push(`Rever "${maioresContas[0].nome}", a maior conta do ano (${fmtBRL(maioresContas[0].valor)}).`);
  if (varFixo !== null && varFixo >= 0.05) plano.ralos.push(`Trazer o custo fixo de volta para perto de ${fmtBRL(fixoIni)} por mês.`);
  if (peso !== null && peso > 0.4) plano.ralos.push(`Baixar o custo fixo para até 40% da receita (hoje ${pct(peso)}).`);
  if (!plano.ralos.length) plano.ralos.push("Os custos estão sob controle: só aumentar o custo fixo quando a receita permitir.");
  if (concentracao !== null && concentracao >= 0.7) plano.torneira.push(`Reduzir a dependência de "${fontes[0].nome}": desenvolver outro produto ou serviço.`);
  if (varFat !== null && varFat <= -0.1) plano.torneira.push("Investigar a queda de faturamento no fim do ano.");
  if (!usaProdutos) plano.torneira.push("Cadastrar os produtos ou serviços com receita e custo, para saber qual dá mais resultado.");
  if (!plano.torneira.length) plano.torneira.push("Manter o ritmo de vendas e acompanhar quanto cada produto deixa de lucro.");
  if (fixoRef(fim) > 0 && faixa !== null && faixa !== "saudavel") plano.automaticas.push(`Formar reserva de 4 meses de custos fixos: faltam ${fmtBRL(Math.max(0, 4 * fixoRef(fim) - Math.max(0, fim.caixa)))}.`);
  if (fixoRef(fim) <= 0) plano.automaticas.push("Informar o custo fixo mensal para medir a reserva de caixa.");
  plano.automaticas.push("Separar uma parte fixa de cada recebimento para a reserva da empresa, antes de novas despesas.");

  return {
    ...base,
    nivel: { estado, titulo: (comCaixa.length ? TITULO_NIVEL.empresarial : TITULO_NIVEL.empresarialSemCaixa)[estado], texto: nivelTexto },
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
    "As referências (como 50%, 40% e 4 meses de reserva) são gerais e fixas no app, não foram ajustadas à sua situação.",
    "Os valores em R$ mostram quanto está envolvido em cada ponto; não são economia garantida e podem se sobrepor.",
    "É um diagnóstico dos seus registros, não é consultoria financeira, contábil ou de investimentos.",
  ];
}

function vazio(base: Pick<Relatorio, "ano" | "ambiente" | "mesesComDados" | "mesesNoAno">, motivo: string): Relatorio {
  const pilares = (Object.keys(PILAR_TITULO[base.ambiente]) as PilarChave[]).map((chave) => ({ chave, titulo: PILAR_TITULO[base.ambiente][chave], pergunta: "", status: "sem-dados" as Status, resumo: "Sem dados no ano.", indicadores: [] }));
  return { ...base, nivel: { estado: "sem-dados", titulo: "Sem dados para analisar", texto: motivo }, pilares, acertos: [], gargalos: [], plano: { buracos: [], ralos: [], torneira: [], automaticas: [] }, notas: notasPadrao(0, base.mesesNoAno, base.ambiente) };
}
