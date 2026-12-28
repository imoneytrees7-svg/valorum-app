import test from 'node:test';
import assert from 'node:assert/strict';
import { analisarAnoPessoal, analisarAnoEmpresarial } from '../src/lib/analiseAnual';
import { emptyMonthData, type LineItem, type MonthRecord } from '../src/lib/types';
import { emptyBizMonthData, emptyBizKpis, type BizMonthRecord } from '../src/lib/bizTypes';

const item = (nome: string, real: number, previsto = 0): LineItem => ({ id: nome + real, item: nome, previsto, real });
const chaves = ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-10', '2027-11', '2027-12'];

function mes(i: number, d: Partial<ReturnType<typeof emptyMonthData>>): MonthRecord {
  return { id: 'm' + i, month_key: chaves[i], label: 'Mês ' + (i + 1), year: 2027, active: true, data: { ...emptyMonthData(), ...d } };
}

test('pessoal: sem dados, diz que não há o que analisar', () => {
  const r = analisarAnoPessoal([mes(0, {}), mes(1, {})], 2027);
  assert.equal(r.nivel.estado, 'sem-dados');
  assert.equal(r.mesesComDados, 0);
  assert.equal(r.gargalos.length, 0);
});

test('pessoal: nível sobe quando sobra dinheiro, e meses fora de ordem são ordenados', () => {
  const meses = [5, 0, 3].map((i) => mes(i, { entradas: [item('Salário', 5000)], saidasFixos: [item('Aluguel', 2000)], saidasVariaveis: [item('Mercado', 1000)] }));
  const r = analisarAnoPessoal(meses, 2027);
  assert.equal(r.mesesComDados, 3);
  assert.equal(r.nivel.estado, 'subiu');
  assert.match(r.nivel.texto, /Você recebeu R\$\s15\.000,00/);
  assert.equal(r.nivel.titulo, 'Sobrou dinheiro no ano');
  assert.ok(r.acertos.some((a) => /Sobrou dinheiro em 3 de 3 meses/.test(a.texto)));
});

test('pessoal: juros, multas e gasto acima do previsto viram gargalos com valor', () => {
  const r = analisarAnoPessoal([
    mes(0, { entradas: [item('Salário', 4000)], saidasVariaveis: [item('Juros do cartão', 300), item('Lazer', 900, 500)] }),
    mes(1, { entradas: [item('Salário', 4000)], saidasFixos: [item('Multa de trânsito', 200)] }),
  ], 2027);
  const buracos = r.pilares.find((p) => p.chave === 'buracos')!;
  assert.notEqual(buracos.status, 'bom');
  const vaz = r.gargalos.find((g) => /juros, multas e tarifas/.test(g.texto))!;
  assert.equal(vaz.impacto, 500);
  const estouro = r.gargalos.find((g) => /acima do previsto/.test(g.texto))!;
  assert.equal(estouro.impacto, 400);
  assert.ok(r.plano.buracos.some((t) => /Juros do cartão/.test(t)));
});

test('pessoal: meses no vermelho e custo fixo subindo aparecem como gargalos dos ralos', () => {
  const r = analisarAnoPessoal([
    mes(0, { entradas: [item('Salário', 3000)], saidasFixos: [item('Aluguel', 1000)] }),
    mes(1, { entradas: [item('Salário', 3000)], saidasFixos: [item('Aluguel', 1500)], saidasVariaveis: [item('Viagem', 2500)] }),
  ], 2027);
  assert.ok(r.gargalos.some((g) => g.pilar === 'ralos' && /fechou no vermelho/.test(g.texto) && g.impacto === 1000));
  assert.ok(r.gargalos.some((g) => /custo fixo subiu 50%/.test(g.texto)));
});

test('pessoal: renda de uma fonte só e sem investimentos', () => {
  const r = analisarAnoPessoal([mes(0, { entradas: [item('Salário', 5000)], saidasFixos: [item('Aluguel', 1000)] })], 2027);
  assert.equal(r.pilares.find((p) => p.chave === 'automaticas')!.status, 'sem-dados');
  assert.ok(r.gargalos.some((g) => /vem de uma fonte só/.test(g.texto)));
  assert.ok(!r.gargalos.some((g) => g.pilar === 'automaticas'));
});

test('pessoal: aportes registrados contam para a taxa de aporte', () => {
  const movs = [{ id: 'd', date: '2027-01-05', kind: 'deposit', amount: 2000, fees: 10 }];
  const r = analisarAnoPessoal([mes(0, { entradas: [item('Salário', 5000)], ...({ investmentMovements: movs } as object) })], 2027);
  const auto = r.pilares.find((p) => p.chave === 'automaticas')!;
  assert.equal(auto.status, 'registro');
  assert.ok(!r.gargalos.some((g) => g.pilar === 'automaticas'));
  assert.ok(r.gargalos.some((g) => /taxas nas movimentações/.test(g.texto) && g.impacto === 10));
});

test('pessoal: o texto não recomenda investimentos nem usa meta de aporte', () => {
  const movs = [{ id: 'p', date: '2027-01-05', kind: 'income', amount: 90, fees: 0 }, { id: 'd', date: '2027-01-05', kind: 'deposit', amount: 300, fees: 0 }];
  const r = analisarAnoPessoal([mes(0, { entradas: [item('Salário', 5000)], ...({ investmentMovements: movs } as object) })], 2027);
  const tudo = JSON.stringify(r).toLowerCase();
  for (const termo of ['tesouro', 'cdb', 'ações', 'fii', 'renda fixa', 'compre', 'invista em', 'reinvest', 'renda passiva', 'meta do app', 'auditor', '35%']) assert.ok(!tudo.includes(termo), termo);
});

function biz(i: number, d: Partial<ReturnType<typeof emptyBizMonthData>>): BizMonthRecord {
  return { id: 'b' + i, month_key: chaves[i], label: 'Mês ' + (i + 1), year: 2027, data: { ...emptyBizMonthData(), ...d }, kpis: emptyBizKpis() };
}

test('empresarial: caixa caindo e reserva curta viram gargalos; investimentos ficam sem dados', () => {
  const r = analisarAnoEmpresarial([
    biz(0, { contas: [{ id: 'c', label: 'PJ', saldo: 20000 }], custosFixos: 5000 }),
    biz(1, { contas: [{ id: 'c', label: 'PJ', saldo: 8000 }], custosFixos: 5000, pagar: [{ id: 'p', descricao: 'Juros de atraso', valor: 150, prazo: 7, pago: true }] }),
  ], 2027);
  assert.equal(r.nivel.estado, 'baixou');
  assert.ok(r.gargalos.some((g) => /caiu R\$\s12\.000,00/.test(g.texto)));
  assert.ok(r.gargalos.some((g) => /reserva de caixa cobre só 1,6 meses/.test(g.texto)));
  assert.ok(r.gargalos.some((g) => /150,00 em juros/.test(g.texto)));
  assert.ok(r.pilares.find((p) => p.chave === 'automaticas')!.indicadores.some((i) => i.valor === 'não registrados nesta aba'));
});

test('empresarial: produto vendido abaixo do custo aparece nos buracos', () => {
  const r = analisarAnoEmpresarial([biz(0, { contas: [{ id: 'c', label: 'PJ', saldo: 1000 }], produtos: [{ id: 'a', nome: 'Kit A', receitaBruta: 1000, custoDireto: 1300 }, { id: 'b', nome: 'Kit B', receitaBruta: 4000, custoDireto: 1000 }] })], 2027);
  assert.ok(r.gargalos.some((g) => /Kit A/.test(g.texto) && g.impacto === 300));
});

// Casos do parecer do Revisor de Código (T-0053).
test('empresarial: mês só com conta a pagar não vira "caixa zerado"', () => {
  const r = analisarAnoEmpresarial([
    biz(0, { contas: [{ id: 'c', label: 'PJ', saldo: 20000 }], custosFixos: 5000 }),
    biz(10, { contas: [{ id: 'c', label: 'PJ', saldo: 30000 }], custosFixos: 5000 }),
    biz(11, { pagar: [{ id: 'p', descricao: 'Aluguel', valor: 2000, prazo: 7, pago: false }] }),
  ], 2027);
  assert.equal(r.nivel.estado, 'subiu');
  assert.ok(r.acertos.some((a) => /cresceu R\$\s10\.000,00/.test(a.texto)));
  assert.ok(!r.gargalos.some((g) => /reserva/.test(g.texto)));
});

test('empresarial: meses sem produtos usam as entradas, sem sumir com a receita', () => {
  const rec = (v: number) => [{ id: 'r' + v, descricao: 'Cliente', valor: v, prazo: 30 as const, recebido: true }];
  const r = analisarAnoEmpresarial([
    biz(0, { receber: rec(30000) }), biz(1, { receber: rec(30000) }),
    biz(2, { produtos: [{ id: 'a', nome: 'Serviço', receitaBruta: 18000, custoDireto: 5000 }] }),
  ], 2027);
  assert.ok(r.pilares.find((p) => p.chave === 'torneira')!.indicadores.some((i) => i.valor.includes('78.000,00')));
});

test('empresarial: caixa negativo não mostra reserva negativa', () => {
  const r = analisarAnoEmpresarial([biz(0, { contas: [{ id: 'c', label: 'PJ', saldo: -1000 }], custosFixos: 5000 })], 2027);
  assert.ok(!JSON.stringify(r).includes('-0,'));
  assert.ok(r.gargalos.some((g) => /cobre só 0 meses/.test(g.texto)));
});

test('pessoal: aporte num mês sem renda nem gasto entra na conta', () => {
  const movs = [{ id: 'd', date: '2027-03-01', kind: 'deposit', amount: 1500, fees: 0 }];
  const r = analisarAnoPessoal([mes(0, { entradas: [item('Salário', 5000)] }), mes(2, { ...({ investmentMovements: movs } as object) })], 2027);
  const auto = r.pilares.find((p) => p.chave === 'automaticas')!;
  assert.equal(auto.status, 'registro');
  assert.ok(auto.indicadores.some((i) => /1\.500,00/.test(i.valor)));
});

test('pessoal: juros acima do previsto não são contados duas vezes', () => {
  const r = analisarAnoPessoal([mes(0, { entradas: [item('Salário', 5000)], saidasVariaveis: [item('Juros do cartão', 300, 100)] })], 2027);
  assert.match(r.pilares.find((p) => p.chave === 'buracos')!.resumo, /R\$\s300,00 saíram/);
});

test('pessoal: sem renda, o pilar dos ralos fica sem dados', () => {
  const r = analisarAnoPessoal([mes(0, { saidasFixos: [item('Aluguel', 1000)] })], 2027);
  assert.equal(r.pilares.find((p) => p.chave === 'ralos')!.status, 'sem-dados');
});

test('pessoal: custo fixo que sobe só em dezembro não vira 12 meses de impacto', () => {
  const meses = Array.from({ length: 12 }, (_, i) => mes(i, { entradas: [item('Salário', 5000)], saidasFixos: [item('Aluguel', i === 11 ? 1600 : 1000)] }));
  const g = analisarAnoPessoal(meses, 2027).gargalos.find((x) => /custo fixo subiu/.test(x.texto))!;
  assert.equal(g.impacto, 600);
});

test('pessoal: mês futuro só com parcela projetada não conta como registrado', () => {
  const projetada = { ...item('Notebook', 0, 450), installmentGenerated: true };
  const r = analisarAnoPessoal([mes(0, { entradas: [item('Salário', 5000)] }), mes(5, { parcelamentos: [projetada] })], 2027);
  assert.equal(r.mesesComDados, 1);
});

test('chave antiga "dezembro" (2026) é ordenada depois de "agosto"', () => {
  const m = (k: string, renda: number, fixo: number): MonthRecord => ({ id: k, month_key: k, label: k, year: 2026, active: true, data: { ...emptyMonthData(), entradas: [item('Salário', renda)], saidasFixos: [item('Aluguel', fixo)] } });
  const r = analisarAnoPessoal([m('dezembro', 5000, 2000), m('agosto', 5000, 1000)], 2026);
  assert.ok(r.gargalos.some((g) => /de R\$\s1\.000,00 para R\$\s2\.000,00/.test(g.texto)));
});

test('empresarial: fonte de receita mudando no ano não gera queda falsa de faturamento', () => {
  const rec = [{ id: 'r', descricao: 'Cliente', valor: 10000, prazo: 30 as const, recebido: true }];
  const meses = Array.from({ length: 12 }, (_, i) => biz(i, { receber: rec, produtos: i >= 6 ? [{ id: 'a', nome: 'Kit', receitaBruta: 3000, custoDireto: 1000 }] : [] }));
  const r = analisarAnoEmpresarial(meses, 2027);
  assert.ok(!r.gargalos.some((g) => /faturamento caiu/.test(g.texto)));
  assert.notEqual(r.pilares.find((p) => p.chave === 'torneira')!.status, 'ruim');
});

test('texto simples: sem a metáfora do balde no que a pessoa lê', () => {
  const p = analisarAnoPessoal([mes(0, { entradas: [item('Salário', 4000)], saidasFixos: [item('Aluguel', 1000)] }), mes(6, { entradas: [item('Salário', 3000)], saidasFixos: [item('Aluguel', 1600)], saidasVariaveis: [item('Juros do cartão', 200)] })], 2027);
  const e = analisarAnoEmpresarial([biz(0, { contas: [{ id: 'c', label: 'PJ', saldo: 9000 }], custosFixos: 3000 }), biz(5, { contas: [{ id: 'c', label: 'PJ', saldo: 4000 }], custosFixos: 3500 })], 2027);
  const visivel = (r: typeof p) => JSON.stringify({ n: r.nivel, p: r.pilares.map((x) => [x.titulo, x.pergunta, x.resumo, x.indicadores]), a: r.acertos.map((x) => x.texto), g: r.gargalos.map((x) => x.texto), pl: Object.values(r.plano), no: r.notas }).toLowerCase();
  for (const t of [visivel(p), visivel(e)]) for (const termo of ['balde', 'torneira', 'ralo', 'água', 'vazamento', 'metade dos meses']) assert.ok(!t.includes(termo), termo);
  assert.equal(e.nivel.titulo, 'O caixa da empresa diminuiu');
  assert.deepEqual(p.pilares.map((x) => x.titulo), ['Desperdícios', 'Custo de vida', 'Renda', 'Patrimônio']);
  assert.deepEqual(e.pilares.map((x) => x.titulo), ['Desperdícios', 'Custos fixos', 'Faturamento', 'Reserva de caixa']);
});

test('empresarial sem saldo informado: o resumo não fala de caixa', () => {
  const r = analisarAnoEmpresarial([biz(0, { receber: [{ id: 'r', descricao: 'Cliente', valor: 5000, prazo: 7, recebido: true }], pagar: [{ id: 'p', descricao: 'Aluguel', valor: 2000, prazo: 7, pago: true }] })], 2027);
  assert.equal(r.nivel.titulo, 'Entrou mais do que saiu');
});
