// Dados de exemplo para conta zerada (T-0059, D-028). Ficam só na tela: o app não grava nem sincroniza
// nada enquanto o exemplo está ligado. Valores fictícios, iguais para todo mundo.
import type { LineItem, MonthData, MonthRecord } from "./types";

const it = (id: string, item: string, previsto: number, real: number, extra: Partial<LineItem> = {}): LineItem => ({ id: "ex-" + id, item, previsto, real, ...extra });

/** Uma conta conta como "zerada" quando nenhum mês tem valor previsto ou real em nenhum item. */
export function contaSemLancamentos(meses: MonthRecord[]): boolean {
  return meses.every((m) =>
    [m.data.entradas, m.data.saidasFixos, m.data.saidasVariaveis, m.data.parcelamentos, m.data.investRF, m.data.investRV]
      .every((lista) => (lista ?? []).every((x) => !x.previsto && !x.real)));
}

/** Mês de exemplo; "i" (0 a 11) só varia um pouco os valores para os gráficos terem forma. */
export function mesDeExemplo(i: number): MonthData {
  const v = (base: number, passo: number) => Math.round(base + ((i * 37) % 7 - 3) * passo);
  return {
    entradas: [it("sal", "Salário", 6200, 6200), it("ext", "Trabalho extra", 600, v(500, 60))],
    saidasFixos: [
      it("alu", "Aluguel", 1800, 1800, { pago: true }), it("con", "Condomínio", 450, 450, { pago: true }),
      it("luz", "Energia", 180, v(175, 12), { pago: true }), it("net", "Internet", 120, 120, { pago: true }),
    ],
    saidasVariaveis: [it("mer", "Mercado", 1100, v(1050, 45)), it("tra", "Transporte", 350, v(330, 20)), it("laz", "Lazer", 400, v(380, 35))],
    parcelamentos: [it("not", "Notebook (exemplo)", 420, 420, { parcelaAtual: 3, totalParcelas: 10, parcelasRestantes: 7 })],
    investRF: [it("rf", "Renda fixa", 800, 800)],
    investRV: [it("rv", "Ações", 400, v(400, 25))],
  };
}

export function comExemplo(meses: MonthRecord[]): MonthRecord[] {
  return meses.map((m, i) => ({ ...m, data: { ...m.data, ...mesDeExemplo(i) } }));
}
