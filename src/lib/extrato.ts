// Importação de extrato (T-0059, D-028): lê CSV e OFX no próprio aparelho. Nada sai do aparelho
// antes de a pessoa confirmar; depois de confirmado, os itens são salvos como qualquer lançamento.
import { uid, type LineItem, type MonthData } from "./types";
import { calendarMonth } from "./calendar";

export interface Transacao {
  data: string; // AAAA-MM-DD
  descricao: string;
  valor: number; // positivo = entrada, negativo = saída
}

export interface LeituraExtrato {
  transacoes: Transacao[];
  ignoradas: number; // linhas que não deu para ler
}

const limpar = (s: string) => s.replace(/\s+/g, " ").trim();

/** "1.234,56", "-1234.56", "R$ 10,00", "(10,00)" → número. */
export function lerValor(bruto: string): number | null {
  let s = bruto.trim().replace(/R\$\s?/i, "").replace(/\s/g, "");
  let negativo = false;
  if (/^\(.*\)$/.test(s)) { negativo = true; s = s.slice(1, -1); }
  if (s.endsWith("-")) { negativo = true; s = s.slice(0, -1); }
  if (s.startsWith("-")) { negativo = !negativo; s = s.slice(1); } else if (s.startsWith("+")) s = s.slice(1);
  if (!/^[\d.,]+$/.test(s)) return null;
  const ultVirgula = s.lastIndexOf(","), ultPonto = s.lastIndexOf(".");
  if (ultVirgula > ultPonto) s = s.replace(/\./g, "").replace(",", ".");
  else if (ultPonto > ultVirgula && ultVirgula >= 0) s = s.replace(/,/g, "");
  else if (ultVirgula < 0 && ((s.match(/\./g) ?? []).length > 1 || /^\d{1,3}\.\d{3}$/.test(s))) s = s.replace(/\./g, "");
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round((negativo ? -n : n) * 100) / 100;
}

/** "31/12/2026", "2026-12-31", "31-12-2026", "20261231" → "2026-12-31". */
export function lerData(bruto: string): string | null {
  const s = bruto.trim();
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s);
  let a: number, mes: number, d: number;
  if (m) { d = +m[1]; mes = +m[2]; a = +m[3]; if (a < 100) a += 2000; }
  else if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) { a = +m[1]; mes = +m[2]; d = +m[3]; }
  else if ((m = /^(\d{4})(\d{2})(\d{2})/.exec(s))) { a = +m[1]; mes = +m[2]; d = +m[3]; }
  else return null;
  if (mes < 1 || mes > 12 || d < 1 || d > new Date(Date.UTC(a, mes, 0)).getUTCDate()) return null;
  return `${a}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function dividirCsv(linha: string, sep: string): string[] {
  const out: string[] = []; let atual = ""; let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"') { if (aspas && linha[i + 1] === '"') { atual += '"'; i++; } else aspas = !aspas; }
    else if (c === sep && !aspas) { out.push(atual); atual = ""; }
    else atual += c;
  }
  out.push(atual);
  return out.map((x) => x.trim());
}

/** Linhas de saldo do extrato não são lançamentos (ex.: "Saldo Anterior", "S A L D O"). */
export const ehSaldo = (descricao: string) => /^saldo\b|^s a l d o\b|saldo (anterior|do dia|final|atual|disponivel|disponível)/i.test(descricao.trim());

/** Coluna D/C: "D" ou "débito" deixa o valor negativo; "C" ou "crédito" deixa positivo. */
function aplicarSinal(valor: number, marca: string): number {
  const m = marca.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/^(d|deb|debito|saida)$/.test(m)) return -Math.abs(valor);
  if (/^(c|cred|credito|entrada)$/.test(m)) return Math.abs(valor);
  return valor;
}

/** CSV de banco: procura as colunas de data, descrição e valor pelo cabeçalho; sem cabeçalho, usa data;descrição;valor. */
export function lerCsv(texto: string): LeituraExtrato {
  const linhas = texto.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!linhas.length) return { transacoes: [], ignoradas: 0 };
  const sep = [";", "\t", ","].sort((x, y) => linhas[0].split(y).length - linhas[0].split(x).length)[0];
  const cab = dividirCsv(linhas[0], sep).map((c) => c.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  const achar = (nomes: string[], fora: number[] = []) => cab.findIndex((c, i) => !fora.includes(i) && nomes.some((n) => c.includes(n)));
  let iData = achar(["data", "date"]), iValor = achar(["valor", "amount", "quantia"], [iData]);
  // A descrição não pode ser a coluna da data ("Data Lançamento") nem a do valor.
  let iDesc = achar(["descri", "historico", "memo", "titulo", "lancamento", "estabelecimento"], [iData, iValor]);
  const iSinal = achar(["d/c", "c/d", "debito/credito", "credito/debito", "natureza", "tipo"], [iData, iValor, iDesc]);
  const temCabecalho = iData >= 0 && iValor >= 0;
  if (!temCabecalho) { iData = 0; iDesc = 1; iValor = 2; }
  const transacoes: Transacao[] = []; let ignoradas = 0;
  for (const linha of linhas.slice(temCabecalho ? 1 : 0)) {
    const col = dividirCsv(linha, sep);
    const data = lerData(col[iData] ?? ""), bruto = lerValor(col[iValor] ?? "");
    const descricao = limpar(iDesc >= 0 ? col[iDesc] ?? "" : "");
    if (!data || bruto === null || bruto === 0 || ehSaldo(descricao)) { ignoradas++; continue; }
    const valor = iSinal >= 0 ? aplicarSinal(bruto, col[iSinal] ?? "") : bruto;
    transacoes.push({ data, descricao: descricao || "Sem descrição", valor });
  }
  return { transacoes, ignoradas };
}

/** OFX (SGML ou XML): lê cada <STMTTRN> com DTPOSTED, TRNAMT e MEMO/NAME. */
export function lerOfx(texto: string): LeituraExtrato {
  const blocos = texto.split(/<STMTTRN>/i).slice(1);
  const campo = (b: string, nome: string) => new RegExp(`<${nome}>([^<\\r\\n]*)`, "i").exec(b)?.[1]?.trim() ?? "";
  const transacoes: Transacao[] = []; let ignoradas = 0;
  for (const bloco of blocos) {
    const b = bloco.split(/<\/STMTTRN>/i)[0];
    const data = lerData(campo(b, "DTPOSTED")), valor = lerValor(campo(b, "TRNAMT"));
    const descricao = limpar(campo(b, "MEMO") || campo(b, "NAME"));
    if (!data || valor === null || valor === 0 || ehSaldo(descricao)) { ignoradas++; continue; }
    transacoes.push({ data, descricao: descricao || "Sem descrição", valor });
  }
  return { transacoes, ignoradas };
}

/** Extratos de banco costumam vir em Windows-1252. Tenta UTF-8 estrito e, se falhar, Windows-1252. */
export function decodificar(bytes: ArrayBuffer): string {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}

export function lerExtrato(nomeArquivo: string, texto: string): LeituraExtrato {
  return /\.ofx$/i.test(nomeArquivo) || /<OFX>/i.test(texto) ? lerOfx(texto) : lerCsv(texto);
}

/** Separa as transações do mês aberto. As de outros meses não entram (a pessoa importa no mês certo). */
export function doMes(transacoes: Transacao[], monthKey: string): { doMes: Transacao[]; foraDoMes: number } {
  const cal = calendarMonth(monthKey);
  if (!cal) return { doMes: [], foraDoMes: transacoes.length };
  const prefixo = `${cal.year}-${String(cal.month).padStart(2, "0")}-`;
  const lista = transacoes.filter((t) => t.data.startsWith(prefixo));
  return { doMes: lista, foraDoMes: transacoes.length - lista.length };
}

/** Entradas vão para "entradas"; saídas vão para custos variáveis (a pessoa pode mover depois). Valor real = valor do extrato. */
export function aplicarNoMes(data: MonthData, transacoes: Transacao[]): MonthData {
  const item = (t: Transacao): LineItem => ({ id: uid("imp"), item: t.descricao, previsto: 0, real: Math.abs(t.valor), recordedOn: t.data });
  return {
    ...data,
    entradas: [...data.entradas, ...transacoes.filter((t) => t.valor > 0).map(item)],
    saidasVariaveis: [...data.saidasVariaveis, ...transacoes.filter((t) => t.valor < 0).map(item)],
  };
}

/** Tira o que já foi importado antes (mesma data, descrição e valor no mesmo grupo), para não duplicar. */
export function semRepetidas(data: MonthData, transacoes: Transacao[]): { novas: Transacao[]; repetidas: number } {
  const chave = (dataISO: string | undefined, nome: string, valor: number) => `${dataISO}|${nome}|${Math.abs(valor).toFixed(2)}`;
  const existentes = new Set([...data.entradas.map((i) => "e" + chave(i.recordedOn, i.item, i.real)), ...data.saidasVariaveis.map((i) => "s" + chave(i.recordedOn, i.item, i.real))]);
  const novas = transacoes.filter((t) => !existentes.has((t.valor > 0 ? "e" : "s") + chave(t.data, t.descricao, t.valor)));
  return { novas, repetidas: transacoes.length - novas.length };
}
