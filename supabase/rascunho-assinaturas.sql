-- RASCUNHO (T-0058, D-028) — NÃO APLICADO. Não rodar no Supabase sem pedido de aprovação próprio.
-- Objetivo: guardar a assinatura de cada conta e, quando a cobrança for ligada, o banco só aceitar gravação de
-- dados do ambiente Empresarial (kind biz_months e biz_kpis em valorum_documents) para quem tem plano Empresarial.
-- Enquanto a chave cobranca_ligada estiver false, a regra não bloqueia ninguém (igual ao app: COBRANCA_LIGADA = false).
-- Revisar antes de aplicar: nomes e políticas atuais de valorum_documents, papel do service_role (Asaas/webhook)
-- e o efeito em quem fica sem plano (D-023/D-024: continua vendo e exportando os próprios dados).

create table if not exists public.valorum_subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan_scope text not null check (plan_scope in ('personal', 'business')),
  plan_tier text not null check (plan_tier in ('essencial', 'pro', 'private', 'business', 'corporate', 'enterprise')),
  billing_cycle text not null check (billing_cycle in ('mensal', 'semestral', 'anual')),
  status text not null check (status in ('active', 'trialing', 'past_due', 'canceled', 'coming_soon')),
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.valorum_subscriptions enable row level security;
-- A pessoa só lê a própria assinatura; só o servidor (service_role, webhook da cobrança) grava.
create policy "assinatura: dono lê" on public.valorum_subscriptions for select using (auth.uid() = user_id);

create table if not exists public.valorum_settings (key text primary key, value jsonb not null);
alter table public.valorum_settings enable row level security;
create policy "configuração: todos leem" on public.valorum_settings for select using (true);
insert into public.valorum_settings (key, value) values ('cobranca_ligada', 'false') on conflict (key) do nothing;

-- Mesma regra do app (src/lib/entitlements.ts): ativo ou em teste, período não vencido, escopo business.
-- Ajustes do parecer da T-0058: usa auth.uid() (não aceita o id de outra conta), lê o valor jsonb sem cast
-- frágil, fica FECHADA se faltar a linha cobranca_ligada (só libera tudo com o valor false gravado) e não pode
-- ser chamada por anon/public.
create or replace function public.valorum_pode_empresarial() returns boolean
language sql stable security definer set search_path = public as $$
  select
    coalesce((select value = 'false'::jsonb or value = '"false"'::jsonb from valorum_settings where key = 'cobranca_ligada'), false)
    or exists (
      select 1 from valorum_subscriptions s
      where s.user_id = auth.uid() and s.plan_scope = 'business' and s.status in ('active', 'trialing')
        and (s.current_period_end is null or s.current_period_end > now())
    );
$$;
revoke execute on function public.valorum_pode_empresarial() from public, anon;
grant execute on function public.valorum_pode_empresarial() to authenticated;

-- Coerência entre escopo e nível do plano.
alter table public.valorum_subscriptions add constraint valorum_subscriptions_escopo_nivel check (
  (plan_scope = 'personal' and plan_tier in ('essencial', 'pro', 'private'))
  or (plan_scope = 'business' and plan_tier in ('business', 'corporate', 'enterprise'))
);

-- Políticas RESTRITIVAS só para INSERIR e ALTERAR (somam-se às políticas atuais, que já limitam ao dono).
-- Leitura e exclusão continuam livres para o dono: quem fica sem plano segue vendo e exportando os próprios
-- dados empresariais (D-023/D-024, acesso da LGPD) e o sync não marca conflito por leitura vazia.
create policy "empresarial: inserir só com plano" on public.valorum_documents
  as restrictive for insert
  with check (kind not in ('biz_months', 'biz_kpis') or (select public.valorum_pode_empresarial()));
create policy "empresarial: alterar só com plano" on public.valorum_documents
  as restrictive for update
  using (kind not in ('biz_months', 'biz_kpis') or (select public.valorum_pode_empresarial()))
  with check (kind not in ('biz_months', 'biz_kpis') or (select public.valorum_pode_empresarial()));

-- ANTES DE APLICAR (além do pedido de aprovação):
-- 1. No app (src/offline/sync.ts), pular biz_months/biz_kpis no envio quando o Empresarial não estiver
--    liberado, ou tratar a recusa (403) por registro, sem parar a sincronização do Pessoal.
-- 2. Ligar a origem da assinatura no app (hoje fixa em null em App.tsx): ligar só a chave tiraria o
--    Empresarial de todos, inclusive de quem paga.
