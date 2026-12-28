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
  assert.equal(s.inadimplenciaValor, 0);
});
