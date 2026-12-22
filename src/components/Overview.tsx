import type { ReactNode } from "react";
import { ArrowDown, ArrowDownLeft, ArrowRight, ArrowUpRight, CreditCard, Eye, EyeOff, MoreHorizontal, Plus, RefreshCw, ShieldCheck, TrendingUp, Wallet } from "lucide-react";
import { computeSummary, fmtBRL, fmtPct } from "../lib/calc";
import { calendarMonth } from "../lib/calendar";
import { hasInvestmentSnapshot } from "../lib/health";
import { ASSET_CLASS_LABELS, portfolioSummary, type AssetClass } from "../lib/portfolio";
import type { MonthRecord } from "../lib/types";
import type { QuickKind } from "../lib/navigation";

type SyncState = { syncing: boolean; online: boolean; lastSync: string; sync: () => Promise<void> };
type Props = {
  month: MonthRecord;
  months: MonthRecord[];
  username: string;
  state: SyncState;
  masked: boolean;
  onMask: () => void;
  onOpen: (view: string) => void;
  onRegister: (kind: QuickKind) => void;
  onMore: () => void;
};

const order = (key: string) => {
  const meta = calendarMonth(key);
  return meta ? meta.year * 12 + meta.month : 0;
};

function CardHeading({ title, icon, accessory }: { title: string; icon: ReactNode; accessory?: ReactNode }) {
  return (
    <div className="v-card-top">
      <h2 className="v-card-heading"><span>{icon}</span>{title}</h2>
      {accessory}
    </div>
  );
}

// Linha dos saldos de investimentos registrados (até 8 meses).
function WealthChart({ points, label }: { points: { label: string; value: number }[]; label: string }) {
  const max = Math.max(1, ...points.map((p) => p.value));
  const min = Math.min(0, ...points.map((p) => p.value));
  const span = max - min || 1;
  const coords = points.map((p, i) => ({ ...p, x: 24 + (points.length > 1 ? (i / (points.length - 1)) * 612 : 306), y: 148 - ((p.value - min) / span) * 122 }));
  return (
    <figure className="v-chart">
      <svg viewBox="0 0 660 190" role="img" aria-label={label}>
        {[30, 70, 110, 150].map((y) => <line key={y} x1="24" x2="636" y1={y} y2={y} stroke="#E6E2D8" strokeDasharray="3 5" />)}
        {coords.length > 1 && (
          <>
            <path d={`M${coords.map((c) => `${c.x},${c.y}`).join(" L")} L${coords[coords.length - 1].x},150 L${coords[0].x},150 Z`} fill="rgba(201,163,90,.12)" />
            <polyline points={coords.map((c) => `${c.x},${c.y}`).join(" ")} fill="none" stroke="#C9A35A" strokeWidth="3" strokeLinejoin="round" />
          </>
        )}
        {coords.map((c) => (
          <g key={c.label}>
            <circle cx={c.x} cy={c.y} r="4" fill="#0C1A2E"><title>{c.label}: {fmtBRL(c.value)}</title></circle>
            <text x={c.x} y="177" textAnchor="middle">{c.label}</text>
          </g>
        ))}
      </svg>
      {!points.length && <p className="v-empty">Registre saldos para acompanhar a evolução.</p>}
    </figure>
  );
}

function ExpenseDonut({ fixed, variable, label = "Despesas" }: { fixed: number; variable: number; label?: string }) {
  const total = fixed + variable;
  const f = total > 0 ? (fixed / total) * 100 : 0;
  const v = total > 0 ? (variable / total) * 100 : 0;
  const background = total ? `conic-gradient(var(--v-chart-1,#0C1A2E) 0 ${f}%,var(--v-chart-2,#C9A35A) ${f}% ${f + v}%,var(--v-chart-3,#B9C6D7) ${f + v}% 100%)` : "var(--v-chart-empty,#EFEBE2)";
  return (
    <div className="v-donut-wrap">
      <div className="v-donut" role="img" aria-label={`${label}: ${fmtBRL(total)}`} style={{ background }}>
        <div><span>{label}</span><strong>{fmtBRL(total)}</strong></div>
      </div>
    </div>
  );
}

// Tela "Visão geral" da produção 25/10.
export default function Overview({ month, months, username, state, masked, onMask, onOpen, onRegister, onMore }: Props) {
  const summary = computeSummary(month.data);
  const current = order(month.month_key);
  const recorded = months.filter((m) => order(m.month_key) <= current && hasInvestmentSnapshot(m.data));
  const latest = recorded[recorded.length - 1];
  const wallet = portfolioSummary(latest?.data ?? month.data);
  const first = recorded[0] ? portfolioSummary(recorded[0].data).invested : 0;
  const growth = recorded.length > 1 && first > 0 ? (wallet.invested - first) / first : null;
  const movements = [
    ...month.data.entradas.map((i) => ({ ...i, kind: "income" as const })),
    ...month.data.saidasFixos.map((i) => ({ ...i, kind: "expense" as const })),
    ...month.data.saidasVariaveis.map((i) => ({ ...i, kind: "expense" as const })),
  ].filter((i) => i.real !== 0).slice(-5).reverse();
  const incomes = month.data.entradas.filter((i) => i.real > 0).sort((a, b) => b.real - a.real).slice(0, 4);
  const due = summary.totalDevido;
  const target = summary.rendaBruta ? Math.max(0, Math.min(100, (summary.taxaPoupanca / 0.35) * 100)) : 0;
  const monthName = month.label.toLowerCase();
  return (
    <div className="v-overview">
      <div className="v-overview-first">
        <section className="v-card v-balance">
          <div className="v-card-top">
            <span className="v-eyebrow">Resumo do mês</span>
            <button className="v-sync" disabled={state.syncing || !state.online} onClick={() => void state.sync()}>
              <span>Última sincronização</span>
              <strong>
                <RefreshCw size={14} className={state.syncing ? "v-spin" : ""} />
                {state.syncing ? "Sincronizando…" : state.lastSync ? new Date(state.lastSync).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "Ainda não realizada"}
              </strong>
            </button>
          </div>
          <div>
            <p className="v-label">Sobra de {monthName}</p>
            <div className="v-balance-amount">
              <strong>{fmtBRL(summary.saldoLivre)}</strong>
              <button className="v-icon" onClick={onMask} aria-label={masked ? "Mostrar valores" : "Ocultar valores"}>{masked ? <EyeOff size={21} /> : <Eye size={21} />}</button>
            </div>
            <span className="v-subtle">Receitas menos despesas registradas no mês</span>
          </div>
          <div className="v-balance-actions">
            <div>
              <button className="v-pill v-primary" onClick={() => onRegister("income")}><ArrowDownLeft size={17} />Registrar receita</button>
              <button className="v-pill" onClick={() => onRegister("expense")}><ArrowUpRight size={17} />Registrar despesa</button>
              <button className="v-icon" aria-label="Mais ações do mês" onClick={onMore}><MoreHorizontal size={20} /></button>
            </div>
            <button className="v-orb" aria-label="Abrir auditoria e projeções" onClick={() => onOpen("audit")}><ArrowUpRight size={34} /></button>
          </div>
        </section>
        <section className="v-card v-wealth">
          <img className="v-watermark" src="/brand/symbol.svg" alt="" />
          <div className="v-card-top">
            <span className="v-wealth-tag">PATRIMÔNIO</span>
            <button className="v-icon" onClick={() => onOpen("investments")} aria-label="Gerenciar investimentos"><Plus size={20} /></button>
          </div>
          <div>
            <p className="v-label">Investimentos registrados</p>
            <strong className="v-wealth-amount">{fmtBRL(wallet.invested)}</strong>
            <p className="v-wealth-reference">
              {latest ? `${latest.label} de ${latest.year}` : "Sem saldo registrado"}
              {growth !== null && <span className="v-gold-chip">{growth >= 0 ? "+" : ""}{fmtPct(growth)} no período</span>}
            </p>
          </div>
          <div className="v-wealth-mini">
            <div><span>Sobra do mês</span><strong>{fmtBRL(summary.saldoLivre)}</strong></div>
            <div><span>Poupança potencial</span><strong>{summary.rendaBruta ? fmtPct(summary.taxaPoupanca) : "—"}</strong></div>
          </div>
          <button className="v-link-light" onClick={() => onOpen("investments")}>Gerenciar investimentos <ArrowRight size={16} /></button>
        </section>
      </div>
      <div className="v-overview-second">
        <section className="v-card">
          <CardHeading title="Despesas" icon={<Wallet size={20} />} accessory={<span className="v-muted-chip">{month.label}</span>} />
          <ExpenseDonut fixed={summary.totalFixos} variable={summary.totalVariaveis + summary.totalParcelamentos} />
          <div className="v-legend">
            <span><i />Fixos <b>{fmtBRL(summary.totalFixos)}</b></span>
            <span><i className="gold" />Variáveis <b>{fmtBRL(summary.totalVariaveis + summary.totalParcelamentos)}</b></span>
          </div>
          <button className="v-notice" onClick={() => onOpen(month.month_key)}>
            <ShieldCheck size={19} />
            <span>
              {due > 0 ? (
                <><b>{fmtBRL(due)} sem marcação de pagamento</b><small>Revise os lançamentos do mês</small></>
              ) : (
                <><b>{summary.totalSaidas ? "Tudo marcado como pago" : "Seu mês começa aqui"}</b><small>{summary.totalSaidas ? "Acompanhe os próximos compromissos" : "Adicione suas receitas e despesas"}</small></>
              )}
            </span>
            <ArrowRight size={17} />
          </button>
        </section>
        <section className="v-card">
          <CardHeading title="Renda" icon={<TrendingUp size={20} />} accessory={<button className="v-icon" aria-label="Adicionar receita" onClick={() => onRegister("income")}><Plus size={18} /></button>} />
          <p className="v-section-amount">{fmtBRL(summary.rendaBruta)}</p>
          <p className="v-subtle">Entradas de {monthName}</p>
          <div className="v-income-list">
            {incomes.map((i) => (
              <div key={i.id}>
                <div><span>{i.item}</span><strong>{fmtBRL(i.real)}</strong></div>
                <div className="v-bar"><i style={{ width: `${summary.rendaBruta > 0 ? Math.min(100, (i.real / summary.rendaBruta) * 100) : 0}%` }} /></div>
              </div>
            ))}
            {!incomes.length && <p className="v-empty">Nenhuma receita informada neste mês.</p>}
          </div>
          <div className="v-saving-target">
            <div><span>Capacidade de poupança</span><strong>{fmtPct(summary.taxaPoupanca)}</strong></div>
            <div className="v-bar"><i style={{ width: target + "%" }} /></div>
            <small>Referência de 35% da renda · {fmtBRL(summary.rendaBruta * 0.35)}</small>
          </div>
        </section>
        <section className="v-card v-movements">
          <CardHeading title="Movimentações" icon={<ArrowDown size={20} />} accessory={<button className="v-icon" aria-label="Abrir lançamentos do mês" onClick={() => onOpen(month.month_key)}><ArrowUpRight size={18} /></button>} />
          <p className="v-subtle">Lançamentos de {monthName}</p>
          <div className="v-movement-list">
            {movements.map((m) => (
              <div key={m.kind + m.id}>
                <span className={`v-movement-icon ${m.kind === "income" ? "positive" : ""}`}>{m.kind === "income" ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}</span>
                <span><b>{m.item}</b><small>{m.kind === "income" ? "Entrada" : "Despesa"}{m.pago ? " · Pago" : ""}</small></span>
                <strong className={m.kind === "income" ? "v-positive" : ""}>{m.kind === "income" ? "+" : "−"}{fmtBRL(m.real)}</strong>
              </div>
            ))}
            {!movements.length && <p className="v-empty">Seus lançamentos aparecem aqui.</p>}
          </div>
          <button className="v-text-button" onClick={() => onOpen(month.month_key)}>Ver todos os lançamentos <ArrowRight size={16} /></button>
        </section>
      </div>
      <div className="v-overview-third">
        <section className="v-card">
          <CardHeading title="Evolução do patrimônio" icon={<TrendingUp size={20} />} />
          <WealthChart label="Saldos de investimentos registrados" points={recorded.slice(-8).map((m) => ({ label: m.label.slice(0, 3), value: portfolioSummary(m.data).invested }))} />
        </section>
        <section className="v-card">
          <CardHeading title="Sua carteira" icon={<CreditCard size={20} />} />
          {(Object.entries(wallet.totals) as [AssetClass, number][]).map(([cls, value]) => (
            <div key={cls} className="v-composition-row">
              <span>{ASSET_CLASS_LABELS[cls]}</span>
              <strong>{fmtBRL(value)}</strong>
              <div className="v-bar"><i style={{ width: `${wallet.invested ? (value / wallet.invested) * 100 : 0}%` }} /></div>
            </div>
          ))}
          <button className="v-text-button" onClick={() => onOpen("investments")}>Explorar patrimônio <ArrowRight size={16} /></button>
        </section>
      </div>
      <span className="v-sr-only">Conta de {username}</span>
    </div>
  );
}
