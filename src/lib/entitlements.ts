// Regra de acesso por plano (T-0058, decisão D-028).
// Plano Pessoal libera só o ambiente Pessoal; plano Empresarial libera o Empresarial e o Pessoal.
//
// DESLIGADA: enquanto COBRANCA_LIGADA for false, todo mundo continua com os dois ambientes,
// como hoje (D-022: ninguém perde acesso antes de a cobrança ser ligada).
// Ligar exige: decisão do titular, a origem da assinatura (Asaas + tabela no Supabase, ver
// supabase/rascunho-assinaturas.sql, ainda NÃO aplicado) e um pedido de aprovação próprio.
// A trava no app é só de tela: a proteção de verdade dos dados empresariais é a regra (RLS) do banco.

export type PlanScope = "personal" | "business";
export type PlanTier = string;
export type BillingCycle = "mensal" | "semestral" | "anual";
export type SubscriptionStatus = "active" | "trialing" | "past_due" | "canceled" | "coming_soon";
export type Environment = "personal" | "business";

export interface Subscription {
  plan_scope: PlanScope;
  plan_tier?: PlanTier;
  billing_cycle: BillingCycle;
  status: SubscriptionStatus;
  /** Fim do período pago (ISO 8601). Depois dele a assinatura não vale, mesmo com status ativo. */
  current_period_end?: string | null;
}

export const COBRANCA_LIGADA = false;

/** Status que dão acesso. "past_due" (pagamento atrasado) fica de fora até o titular decidir uma carência. */
const STATUS_COM_ACESSO: ReadonlySet<SubscriptionStatus> = new Set(["active", "trialing"]);

export function assinaturaValida(sub: Subscription | null | undefined, agora: Date = new Date()): sub is Subscription {
  if (!sub || !STATUS_COM_ACESSO.has(sub.status)) return false;
  if (sub.current_period_end) {
    const fim = Date.parse(sub.current_period_end);
    if (!Number.isFinite(fim) || fim <= agora.getTime()) return false;
  }
  return true;
}

/** A regra pura: qual ambiente cada assinatura libera. Não olha a chave COBRANCA_LIGADA. */
export function canAccessEnvironment(sub: Subscription | null | undefined, targetEnv: Environment, agora: Date = new Date()): boolean {
  if (!assinaturaValida(sub, agora)) return false;
  if (targetEnv === "personal") return sub.plan_scope === "personal" || sub.plan_scope === "business";
  return sub.plan_scope === "business";
}

/** O que o app usa: com a cobrança desligada, tudo continua liberado. */
export function ambienteLiberado(
  sub: Subscription | null | undefined,
  targetEnv: Environment,
  cobrancaLigada: boolean = COBRANCA_LIGADA,
  agora: Date = new Date(),
): boolean {
  if (!cobrancaLigada) return true;
  return canAccessEnvironment(sub, targetEnv, agora);
}

/** Endereço da página de planos já na aba certa. */
export const LINK_PLANOS_EMPRESARIAL = "https://www.valorumdash.com.br/planos?tab=empresarial";
