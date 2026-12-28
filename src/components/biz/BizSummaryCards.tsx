import { Wallet, TrendingUp, TrendingDown, CheckCircle2, Flame, HeartPulse } from "lucide-react";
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

const reservaTexto = {
  critica: { texto: "Baixa: menos de 2 meses", cor: "text-rose-600", accent: "bg-rose-600" },
  atencao: { texto: "Atenção: entre 2 e 4 meses", cor: "text-amber-600", accent: "bg-amber-600" },
  saudavel: { texto: "Confortável: 4 meses ou mais", cor: "text-emerald-700", accent: "bg-emerald-700" },
};

export default function BizSummaryCards({ summary, monthLabel }: Props) {
  const r = summary.reserva ? reservaTexto[summary.reserva] : null;

  return (
    <div>
      <div className="flex items-baseline justify-between mb-2.5">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-tight">
          Controle Empresarial — {monthLabel}
        </h2>
        <span className="text-[10px] text-slate-500">Módulo 1 · Sobrevivência</span>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <BizCard label="Saldo Disponível" value={fmtBRL(summary.saldoDisponivel)} icon={<Wallet className="h-4 w-4 text-slate-100" />} accent="bg-slate-800">
          <span className="text-[9px] text-slate-500">Posição consolidada · contas + caixa</span>
        </BizCard>

        <BizCard label="A Receber (em aberto)" value={fmtBRL(summary.receberTotal)} icon={<TrendingUp className="h-4 w-4 text-emerald-100" />} accent="bg-emerald-700">
          <span className="text-[9px] text-slate-500">
            7d: {fmtBRL(summary.receber7)} · 15d: {fmtBRL(summary.receber15)} · 30d: {fmtBRL(summary.receber30)}
          </span>
        </BizCard>

        <BizCard label="A Pagar (em aberto)" value={fmtBRL(summary.pagarDevido)} icon={<TrendingDown className="h-4 w-4 text-blue-100" />} accent="bg-blue-800">
          <span className="text-[9px] text-slate-500">
            7d: {fmtBRL(summary.pagar7)} · 15d: {fmtBRL(summary.pagar15)} · 30d: {fmtBRL(summary.pagar30)}
          </span>
        </BizCard>

        <BizCard label="Já Recebido e Pago" value={fmtBRL(summary.receberRecebido - summary.pagarPago)} icon={<CheckCircle2 className="h-4 w-4 text-slate-100" />} accent="bg-slate-700">
          <span className="text-[9px] text-slate-500">
            Recebido {fmtBRL(summary.receberRecebido)} · Pago {fmtBRL(summary.pagarPago)}
          </span>
        </BizCard>

        <BizCard label="Custo Fixo Mensal" value={fmtBRL(summary.burnRate)} icon={<Flame className="h-4 w-4 text-orange-100" />} accent="bg-orange-700">
          <span className="text-[9px] text-slate-500">Quanto a empresa gasta por mês para funcionar</span>
        </BizCard>

        <BizCard label="Reserva (meses)" value={r ? `${fmtNum(summary.mesesSobrevida, 1)} meses` : "—"} icon={<HeartPulse className="h-4 w-4 text-slate-100" />} accent={r ? r.accent : "bg-slate-500"}>
          <span className={`text-[9px] font-semibold ${r ? r.cor : "text-slate-500"}`}>
            {r ? r.texto : "Informe o custo fixo mensal"}
          </span>
        </BizCard>

        <BizCard label="Fluxo Líquido 7d" value={fmtBRL(summary.fluxo7)} icon={<TrendingUp className="h-4 w-4 text-slate-100" />} accent={summary.fluxo7 >= 0 ? "bg-emerald-700" : "bg-rose-600"}>
          <span className="text-[9px] text-slate-500">
            A receber − a pagar · 15d: {fmtBRL(summary.fluxo15)} · 30d: {fmtBRL(summary.fluxo30)}
          </span>
        </BizCard>

        <BizCard label="Margem Total" value={fmtBRL(summary.margemTotal)} icon={<TrendingUp className="h-4 w-4 text-emerald-100" />} accent="bg-emerald-700">
          <span className="text-[9px] text-slate-500">
            {summary.margemOrigem === "produtos" ? `Receita − custo direto dos produtos (${fmtNum(summary.margemPct, 1)}%)` : "Cadastre os produtos para calcular"}
          </span>
        </BizCard>
      </div>
    </div>
  );
}
