// Exportação do mês (T-0059, D-028): planilha CSV (abre no Excel) e impressão em PDF pelo navegador.
// O arquivo é gerado no aparelho e baixado direto; não passa pela nuvem.
import type { MonthData } from "./types";
import type { BizMonthData } from "./bizTypes";

// Texto que começa com = + - @, tab ou CR seria lido como fórmula pelo Excel. A descrição pode vir de
// terceiros (nome de quem manda um Pix), então esse texto ganha um apóstrofo na frente e vira texto comum.
export const semFormula = (s: string) => (/^[=+\-@\t\r]/.test(s) ? "'" + s : s);
const celula = (v: string | number) => {
  const s = typeof v === "number" ? v.toFixed(2).replace(".", ",") : semFormula(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** Separador ";" e vírgula decimal, como o Excel em português espera. Começa com BOM para manter os acentos. */
export const paraCsv = (linhas: (string | number)[][]) => "\uFEFF" + linhas.map((l) => l.map(celula).join(";")).join("\r\n") + "\r\n";

const BLOCOS: [keyof MonthData, string][] = [
  ["entradas", "Entradas"], ["saidasFixos", "Custos fixos"], ["saidasVariaveis", "Custos variáveis"],
  ["parcelamentos", "Compras parceladas"], ["investRF", "Renda fixa"], ["investRV", "Renda variável"],
];

export function csvDoMes(mes: string, data: MonthData): string {
  const linhas: (string | number)[][] = [["Mês", "Grupo", "Item", "Previsto (R$)", "Real (R$)"]];
  for (const [chave, nome] of BLOCOS) {
    const itens = (data[chave] as MonthData["entradas"] | undefined) ?? [];
    for (const it of itens) linhas.push([mes, nome, it.item, it.previsto || 0, it.real || 0]);
  }
  return paraCsv(linhas);
}

export function csvDoMesEmpresa(mes: string, data: BizMonthData): string {
  const linhas: (string | number)[][] = [["Mês", "Grupo", "Descrição", "Valor (R$)", "Situação"]];
  for (const c of data.contas) linhas.push([mes, "Conta bancária", c.label, c.saldo, "Saldo"]);
  for (const r of data.receber) linhas.push([mes, "A receber", r.descricao, r.valor, r.recebido ? "Recebido" : `Em até ${r.prazo} dias`]);
  for (const p of data.pagar) linhas.push([mes, "A pagar", p.descricao, p.valor, p.pago ? "Pago" : `Em até ${p.prazo} dias`]);
  linhas.push([mes, "Custos fixos", "Custos fixos do mês", data.custosFixos, ""]);
  for (const p of data.produtos) linhas.push([mes, "Produto ou serviço", p.nome, p.receitaBruta, `Custo direto ${p.custoDireto.toFixed(2).replace(".", ",")}`]);
  return paraCsv(linhas);
}

export const nomeArquivo = (base: string) => base.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();

export function baixar(nome: string, conteudo: string, tipo = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement("a");
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
