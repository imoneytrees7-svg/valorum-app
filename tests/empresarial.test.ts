import test from 'node:test';
import assert from 'node:assert/strict';
import { computeBizSimples } from '../src/lib/bizCalc';
import { emptyBizMonthData } from '../src/lib/bizTypes';

const base = () => ({ ...emptyBizMonthData(), contas: [{ id: 'c', label: 'PJ', saldo: 10000 }] });

test('modo simples: previsão = disponível + a receber em aberto − a pagar em aberto', () => {
  const s = computeBizSimples({ ...base(), receber: [{ id: 'r1', descricao: '', valor: 3000, prazo: 7, recebido: false }, { id: 'r2', descricao: '', valor: 500, prazo: 15, recebido: true }], pagar: [{ id: 'p1', descricao: '', valor: 2000, prazo: 7, pago: false }, { id: 'p2', descricao: '', valor: 800, prazo: 30, pago: true }] });
  assert.equal(s.caixa, 10000);
  assert.equal(s.receberAberto, 3000);
  assert.equal(s.receberRecebido, 500);
  assert.equal(s.pagarAberto, 2000);
  assert.equal(s.pagarPago, 800);
  assert.equal(s.previsao, 11000);
  assert.equal(s.receber7, 3000);
  assert.equal(s.pagar7, 2000);
});

test('modo simples: reserva em meses de custos fixos e faixas', () => {
  assert.equal(computeBizSimples({ ...base(), custosFixos: 0 }).mesesReserva, null);
  assert.equal(computeBizSimples({ ...base(), custosFixos: 0 }).reserva, null);
  assert.equal(computeBizSimples({ ...base(), custosFixos: 10000 }).reserva, 'critica');
  assert.equal(computeBizSimples({ ...base(), custosFixos: 4000 }).reserva, 'atencao');
  assert.equal(computeBizSimples({ ...base(), custosFixos: 2500 }).reserva, 'saudavel');
});

test('modo simples: dados antigos sem "recebido" contam como a receber', () => {
  const antigo = { id: 'r', descricao: '', valor: 700, prazo: 30 } as unknown as { id: string; descricao: string; valor: number; prazo: 30; recebido: boolean };
  assert.equal(computeBizSimples({ ...base(), receber: [antigo] }).receberAberto, 700);
});

test('modo avançado: o que já foi recebido sai dos valores a receber', async () => {
  const { computeBizSummary } = await import('../src/lib/bizCalc');
  const { emptyBizKpis } = await import('../src/lib/bizTypes');
  const s = computeBizSummary({ ...base(), receber: [{ id: 'a', descricao: '', valor: 4200, prazo: 7, recebido: true }, { id: 'b', descricao: '', valor: 2800, prazo: 15, recebido: false }] }, emptyBizKpis());
  assert.equal(s.receber7, 0);
  assert.equal(s.receber15, 2800);
  assert.equal(s.receberTotal, 2800);
});

test('modo avançado: uma só margem (dos produtos) e reserva com o mesmo critério do modo simples', async () => {
  const { computeBizSummary } = await import('../src/lib/bizCalc');
  const { emptyBizKpis } = await import('../src/lib/bizTypes');
  const kpis = { ...emptyBizKpis(), margemContribuicao: 42 };
  const comProdutos = computeBizSummary({ ...base(), custosFixos: 4000, produtos: [{ id: 'a', nome: 'A', receitaBruta: 10000, custoDireto: 4000 }] }, kpis);
  assert.equal(comProdutos.margemOrigem, 'produtos');
  assert.equal(comProdutos.margemPct, 60);
  assert.equal(comProdutos.reserva, 'atencao');
  const semProdutos = computeBizSummary({ ...base(), produtos: [] }, kpis);
  assert.equal(semProdutos.margemOrigem, 'informada');
  assert.equal(semProdutos.margemPct, 42);
  assert.equal(semProdutos.reserva, null);
});

test('simulador: sem mudança, a variação é zero; o resultado usa a margem em uso', async () => {
  const { computeBizSummary, simulateScenario } = await import('../src/lib/bizCalc');
  const { emptyBizKpis } = await import('../src/lib/bizTypes');
  const kpis = { ...emptyBizKpis(), cac: 180, ltv: 900, verbaAnuncios: 1500, margemContribuicao: 42 };
  const s = computeBizSummary({ ...base(), produtos: [] }, kpis);
  const zero = simulateScenario(kpis, s, 0, 0);
  assert.equal(zero.variacaoResultado, 0);
  assert.ok(Math.abs(zero.resultadoAtual - (1500 / 180 * 900 * 0.42 - 1500)) < 1e-9);
  assert.ok(simulateScenario(kpis, s, 0, 50).variacaoResultado < 0);
});
