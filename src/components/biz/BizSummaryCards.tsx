import { Wallet, TrendingUp, TrendingDown, AlertTriangle, Flame } from "lucide-react";
import type { BizSummary } from "../../lib/bizTypes";
import { fmtBRL, fmtNum } from "../../lib/bizCalc";

interface Props {
  summary: BizSummary;
  monthLabel: string;
}

function BizCard({
  label,
  value,
  icon,
  accent,
  children,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  accent: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-lg border border-slate-700/20 p-3.5 flex flex-col gap-1.5 shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">{label}</span>
        <span className={`${accent} rounded-md p-1`}>{icon}</span>
      </div>
      <span className="text-lg font-bold text-slate-900 tabular-nums">{value}</span>
      {children}
    </div>
  );
}

export default function BizSummaryCards({ summary, monthLabel }: Props) {
  const sobrevidaRisco = summary.mesesSobrevida < 2;

  return (
    <div>
      <div className="flex items-baseline justify-between mb-2.5">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-tight">
          Controle Empresarial — {monthLabel}
        </h2>
        <span className="text-[10px] text-slate-500">Módulo 1 · Sobrevivência</span>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <BizCard
          label="Saldo Disponível"
          value={fmtBRL(summary.saldoDisponivel)}
          icon={<Wallet className="h-4 w-4 text-slate-100" />}
          accent="bg-slate-800"
        >
          <span className="text-[9px] text-slate-500">Posição consolidada · contas + caixa</span>
        </BizCard>

        <BizCard
          label="A Receber (30d)"
          value={fmtBRL(summary.receberTotal)}
          icon={<TrendingUp className="h-4 w-4 text-emerald-100" />}
          accent="bg-emerald-700"
        >
          <span className="text-[9px] text-slate-500">
            7d: {fmtBRL(summary.receber7)} · 15d: {fmtBRL(summary.receber15)} · 30d: {fmtBRL(summary.receber30)}
          </span>
        </BizCard>

        <BizCard
          label="A Pagar (30d)"
          value={fmtBRL(summary.pagarTotal)}
          icon={<TrendingDown className="h-4 w-4 text-blue-100" />}
          accent="bg-blue-800"
        >
          <span className="text-[9px] text-slate-500">
            7d: {fmtBRL(summary.pagar7)} · 15d: {fmtBRL(summary.pagar15)} · 30d: {fmtBRL(summary.pagar30)}
          </span>
        </BizCard>

        <BizCard
          label="Total Devido"
          value={fmtBRL(summary.pagarDevido)}
          icon={<TrendingDown className="h-4 w-4 text-rose-100" />}
          accent={summary.pagarDevido > 0 ? "bg-rose-600" : "bg-emerald-700"}
        >
          <span className={`text-[9px] font-semibold ${summary.pagarDevido > 0 ? "text-rose-600" : "text-emerald-700"}`}>
            {summary.pagarDevido > 0 ? `Pago: ${fmtBRL(summary.pagarPago)}` : "Tudo pago no mês"}
          </span>
        </BizCard>

        <BizCard
          label="Inadimplência"
          value={`${fmtNum(summary.inadimplenciaPct, 1)}%`}
          icon={<AlertTriangle className="h-4 w-4 text-amber-100" />}
          accent={summary.inadimplenciaPct > 15 ? "bg-rose-600" : "bg-amber-600"}
        >
          <span className="text-[9px] text-slate-500">{fmtBRL(summary.inadimplenciaValor)} em atraso</span>
        </BizCard>

        <BizCard
          label="Capital de Giro (Burn)"
          value={fmtBRL(summary.burnRate)}
          icon={<Flame className="h-4 w-4 text-orange-100" />}
          accent="bg-orange-700"
        >
          <span className="text-[9px] text-slate-500">Custo fixo mensal</span>
        </BizCard>

        <BizCard
          label="Meses de Sobrevida"
          value={`${fmtNum(summary.mesesSobrevida, 1)} meses`}
          icon={<Flame className="h-4 w-4 text-slate-100" />}
          accent={sobrevidaRisco ? "bg-rose-600" : "bg-emerald-700"}
        >
          <span className={`text-[9px] font-semibold ${sobrevidaRisco ? "text-rose-600" : "text-emerald-700"}`}>
            {sobrevidaRisco ? "Atenção: baixa reserva" : "Reserva saudável"}
          </span>
        </BizCard>

        <BizCard
          label="Fluxo Líquido 7d"
          value={fmtBRL(summary.fluxo7)}
          icon={<TrendingUp className="h-4 w-4 text-slate-100" />}
          accent={summary.fluxo7 >= 0 ? "bg-emerald-700" : "bg-rose-600"}
        >
          <span className="text-[9px] text-slate-500">
            15d: {fmtBRL(summary.fluxo15)} · 30d: {fmtBRL(summary.fluxo30)}
          </span>
        </BizCard>

        <BizCard
          label="Margem Total"
          value={fmtBRL(summary.margemTotal)}
          icon={<TrendingUp className="h-4 w-4 text-emerald-100" />}
          accent="bg-emerald-700"
        >
          <span className="text-[9px] text-slate-500">Após custos diretos dos produtos</span>
        </BizCard>
      </div>
    </div>
  );
}
