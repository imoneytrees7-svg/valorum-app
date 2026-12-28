import { Flame, HeartPulse } from "lucide-react";
import type { BizSummary } from "../../lib/bizTypes";
import { fmtBRL, fmtNum } from "../../lib/bizCalc";

interface Props {
  summary: BizSummary;
}

export default function BurnRateCard({ summary }: Props) {
  const semCusto = summary.reserva === null;
  const risco = summary.reserva === "critica";
  const atencao = summary.reserva === "atencao";

  return (
    <div className="bg-white rounded-lg border border-slate-700/20 p-4 shadow-xs">
      <div className="flex items-center gap-2 mb-3">
        <div className="p-1.5 bg-slate-800 rounded-md">
          <Flame className="h-4 w-4 text-orange-400" />
        </div>
        <h3 className="text-xs font-bold uppercase tracking-tight text-slate-900">Custo Fixo & Reserva</h3>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
          <span className="text-[9px] uppercase tracking-wide text-slate-500 font-semibold">Custo Fixo Mensal</span>
          <span className="block text-lg font-bold text-slate-900 tabular-nums mt-1">
            {fmtBRL(summary.burnRate)}
          </span>
        </div>

        <div className={`rounded-lg p-3 border ${semCusto ? "bg-slate-50 border-slate-200" : risco ? "bg-rose-50 border-rose-200" : atencao ? "bg-amber-50 border-amber-200" : "bg-emerald-50 border-emerald-200"}`}>
          <span className="text-[9px] uppercase tracking-wide text-slate-500 font-semibold">Reserva (meses)</span>
          <div className="flex items-center gap-1.5 mt-1">
            <HeartPulse className={`h-4 w-4 ${semCusto ? "text-slate-400" : risco ? "text-rose-600" : atencao ? "text-amber-600" : "text-emerald-700"}`} />
            <span className={`text-lg font-bold tabular-nums ${semCusto ? "text-slate-500" : risco ? "text-rose-700" : atencao ? "text-amber-700" : "text-emerald-800"}`}>
              {semCusto ? "—" : fmtNum(summary.mesesSobrevida, 1)}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-3">
        <div className="flex items-center justify-between text-[9px] text-slate-500 mb-1">
          <span>Reserva atual: {fmtBRL(summary.saldoDisponivel)}</span>
          <span>Meta: 4+ meses</span>
        </div>
        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-700 ${risco ? "bg-rose-500" : atencao ? "bg-amber-500" : "bg-emerald-600"}`}
            style={{ width: `${Math.min((summary.mesesSobrevida / 6) * 100, 100)}%` }}
          />
        </div>
        <p className={`text-[9px] mt-1.5 font-medium ${semCusto ? "text-slate-500" : risco ? "text-rose-600" : atencao ? "text-amber-600" : "text-emerald-700"}`}>
          {semCusto
            ? "Informe o custo fixo mensal para calcular a reserva"
            : risco
            ? "Baixa: reserva abaixo de 2 meses de custos fixos"
            : atencao
            ? "Atenção: reserva entre 2 e 4 meses"
            : "Saudável: reserva acima de 4 meses"}
        </p>
      </div>
    </div>
  );
}
