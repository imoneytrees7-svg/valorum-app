import { TrendingUp, TrendingDown, Wallet, PiggyBank, Scale } from "lucide-react";
import type { BudgetSummary } from "../lib/types";
import { fmtBRL, fmtPct, aporteStatus, saldoStatus, aporteTargetForIncome, APORTE_TARGET_RATE } from "../lib/calc";

interface Props {
  summary: BudgetSummary;
  monthLabel: string;
}

function Card({
  label,
  value,
  icon,
  accent,
  highlight,
  children,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  accent: string;
  highlight?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={`valorum-metric rounded-lg border p-3.5 flex flex-col gap-1.5 shadow-xs ${
        highlight
          ? "bg-emerald-50/60 border-emerald-300 ring-1 ring-emerald-200"
          : "bg-white border-slate-200"
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        <span className={`${accent} rounded-md p-1`}>{icon}</span>
      </div>
      <span className={`text-lg font-bold tabular-nums ${highlight ? "text-emerald-700" : "text-slate-800"}`}>{value}</span>
      {children}
    </div>
  );
}

export default function SummaryCards({ summary, monthLabel }: Props) {
  const aporte = aporteStatus(summary.taxaPoupanca);
  const saldo = saldoStatus(summary.saldoLivre);
  const target = aporteTargetForIncome(summary.rendaBruta);

  return (
    <div>
      <div className="flex items-baseline justify-between mb-2.5">
        <h2 className="text-sm font-bold text-slate-800 uppercase tracking-tight">
          Dashboard — {monthLabel}
        </h2>
        <span className="text-[10px] text-slate-400">Fórmulas automáticas</span>
      </div>
      <div className="valorum-metrics grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card
          label="Renda Bruta"
          value={fmtBRL(summary.rendaBruta)}
          icon={<TrendingUp className="h-4 w-4 text-blue-600" />}
          accent="bg-blue-50"
        >
          <span className="text-[9px] text-slate-400">Entradas totais do mês</span>
        </Card>

        <Card
          label="Gastos Fixos"
          value={fmtBRL(summary.totalFixos)}
          icon={<TrendingDown className="h-4 w-4 text-amber-600" />}
          accent="bg-amber-50"
        >
          <span className="text-[9px] text-slate-400">Essenciais</span>
        </Card>

        <Card
          label="Gastos Variáveis"
          value={fmtBRL(summary.totalVariaveis + summary.totalParcelamentos)}
          icon={<TrendingDown className="h-4 w-4 text-orange-600" />}
          accent="bg-orange-50"
        >
          <span className="text-[9px] text-slate-400">Estilo de vida + parcelas</span>
        </Card>

        <Card
          label="Total Devido"
          value={fmtBRL(summary.totalDevido)}
          icon={<TrendingDown className="h-4 w-4 text-rose-600" />}
          accent={summary.totalDevido > 0 ? "bg-rose-50" : "bg-emerald-50"}
        >
          <span
            className={`text-[9px] font-semibold ${
              summary.totalDevido > 0 ? "text-rose-600" : "text-emerald-600"
            }`}
          >
            {summary.totalDevido > 0
              ? `Pago: ${fmtBRL(summary.totalPago)}`
              : "Tudo pago no mês"}
          </span>
        </Card>

        <Card
          label="Patrimônio investido"
          value={fmtBRL(summary.totalInvestido)}
          icon={<PiggyBank className="h-4 w-4 text-emerald-600" />}
          accent="bg-emerald-100"
          highlight
        >
          <span className="text-[9px] font-semibold text-emerald-600">
            Saldo acumulado · RF {fmtBRL(summary.investRF)} · RV {fmtBRL(summary.investRV)}
          </span>
        </Card>

        <Card
          label="Capacidade de poupança"
          value={fmtPct(summary.taxaPoupanca)}
          icon={<Scale className="h-4 w-4" />}
          accent={aporte === "good" ? "bg-emerald-50" : "bg-amber-50"}
        >
          <span
            className={`text-[9px] font-semibold ${
              aporte === "good" ? "text-emerald-600" : "text-amber-600"
            }`}
          >
            {aporte === "good"
              ? "Sobra ≥ 35% da renda"
              : `Meta: ${fmtBRL(target)} (${APORTE_TARGET_RATE * 100}%)`}
          </span>
        </Card>

        <Card
          label="Sobra do mês"
          value={fmtBRL(summary.saldoLivre)}
          icon={<Wallet className="h-4 w-4" />}
          accent={saldo === "good" ? "bg-slate-50" : "bg-red-50"}
        >
          <span
            className={`text-[9px] font-semibold ${
              saldo === "good" ? "text-slate-500" : "text-red-600"
            }`}
          >
            {saldo === "good"
              ? `Margem: ${fmtPct(summary.margemSeguranca)}`
              : "Atenção: saldo negativo"}
          </span>
        </Card>
      </div>
    </div>
  );
}