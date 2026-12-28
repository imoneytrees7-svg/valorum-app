import test from 'node:test';
import assert from 'node:assert/strict';
import { ambienteLiberado, canAccessEnvironment, COBRANCA_LIGADA, type Subscription } from '../src/lib/entitlements';

const agora = new Date('2027-03-10T12:00:00Z');
const sub = (s: Partial<Subscription>): Subscription => ({ plan_scope: 'personal', billing_cycle: 'mensal', status: 'active', current_period_end: '2027-04-10T12:00:00Z', ...s });

test('plano Pessoal: libera o Pessoal e bloqueia o Empresarial', () => {
  assert.equal(canAccessEnvironment(sub({ plan_scope: 'personal' }), 'personal', agora), true);
  assert.equal(canAccessEnvironment(sub({ plan_scope: 'personal' }), 'business', agora), false);
});

test('plano Empresarial: libera o Empresarial e o Pessoal', () => {
  assert.equal(canAccessEnvironment(sub({ plan_scope: 'business' }), 'business', agora), true);
  assert.equal(canAccessEnvironment(sub({ plan_scope: 'business' }), 'personal', agora), true);
});

test('teste grátis vale como ativo', () => {
  assert.equal(canAccessEnvironment(sub({ plan_scope: 'business', status: 'trialing' }), 'business', agora), true);
});

test('sem assinatura, cancelada, atrasada ou "em breve": nada liberado', () => {
  for (const s of [null, undefined, sub({ status: 'canceled' }), sub({ status: 'past_due' }), sub({ status: 'coming_soon' })]) {
    assert.equal(canAccessEnvironment(s, 'personal', agora), false);
    assert.equal(canAccessEnvironment(s, 'business', agora), false);
  }
});

test('período vencido ou data inválida: nada liberado, mesmo com status ativo', () => {
  assert.equal(canAccessEnvironment(sub({ plan_scope: 'business', current_period_end: '2027-03-10T11:59:59Z' }), 'business', agora), false);
  assert.equal(canAccessEnvironment(sub({ plan_scope: 'business', current_period_end: 'amanhã' }), 'business', agora), false);
  assert.equal(canAccessEnvironment(sub({ plan_scope: 'business', current_period_end: null }), 'business', agora), true);
});

test('chave desligada (hoje): todo mundo continua com os dois ambientes', () => {
  assert.equal(COBRANCA_LIGADA, false);
  for (const s of [null, sub({ plan_scope: 'personal' }), sub({ status: 'canceled' })]) {
    assert.equal(ambienteLiberado(s, 'business'), true);
    assert.equal(ambienteLiberado(s, 'personal'), true);
  }
});

test('chave ligada: segue a regra', () => {
  assert.equal(ambienteLiberado(sub({ plan_scope: 'personal' }), 'business', true, agora), false);
  assert.equal(ambienteLiberado(sub({ plan_scope: 'business' }), 'business', true, agora), true);
  assert.equal(ambienteLiberado(null, 'personal', true, agora), false);
});
