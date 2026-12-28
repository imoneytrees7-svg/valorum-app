import type { BizSummary } from "../../lib/bizTypes";
import { fmtBRL } from "../../lib/bizCalc";

interface Props {
  summary: BizSummary;
}

const janelas = [
  { label: "7 dias", receber: "receber7" as const, pagar: "pagar7" as const, fluxo: "fluxo7" as const },
  { label: "15 dias", receber: "receber15" as const, pagar: "pagar15" as const, fluxo: "fluxo15" as const },
  { label: "30 dias", receber: "receber30" as const, pagar: "pagar30" as const, fluxo: "fluxo30" as const },
];

export default function CashFlowChart({ summary }: Props) {
  const maxVal = Math.max(
    ...janelas.flatMap((j) => [summary[j.receber], summary[j.pagar]]),
    1,
  );

  return (
    <div className="bg-white rounded-lg border border-slate-700/20 p-4 shadow-xs">
      <h3 className="text-xs font-bold uppercase tracking-tight text-slate-900 mb-3">
        Projeção de Fluxo de Caixa
      </h3>
      <div className="flex items-end justify-around gap-6 h-44 px-2">
        {janelas.map((j) => {
          const recH = (summary[j.receber] / maxVal) * 100;
          const pagH = (summary[j.pagar] / maxVal) * 100;
          const fluxo = summary[j.fluxo];
          return (
            <div key={j.label} className="flex flex-col items-center gap-2 flex-1">
              <div className="flex items-end justify-center gap-2 h-32 w-full">
                <div className="flex flex-col items-center justify-end h-full w-1/2">
                  <span className="text-[8px] text-emerald-700 font-semibold tabular-nums mb-1">
                    {fmtBRL(summary[j.receber])}
                  </span>
                  <div
                    className="w-full rounded-t bg-gradient-to-t from-emerald-700 to-emerald-500 transition-all duration-500"
                    style={{ height: `${Math.max(recH, 2)}%` }}
                  />
                </div>
                <div className="flex flex-col items-center justify-end h-full w-1/2">
                  <span className="text-[8px] text-blue-800 font-semibold tabular-nums mb-1">
                    {fmtBRL(summary[j.pagar])}
                  </span>
                  <div
                    className="w-full rounded-t bg-gradient-to-t from-blue-800 to-blue-600 transition-all duration-500"
                    style={{ height: `${Math.max(pagH, 2)}%` }}
                  />
                </div>
              </div>
              <span className="text-[10px] font-semibold text-slate-700">{j.label}</span>
              <span
                className={`text-[9px] font-bold tabular-nums px-1.5 py-0.5 rounded ${
                  fluxo >= 0
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-600"
                }`}
              >
                {fluxo >= 0 ? "+" : ""}{fmtBRL(fluxo)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-center gap-4 mt-3 border-t border-slate-100 pt-2">
        <span className="flex items-center gap-1.5 text-[9px] text-slate-600">
          <span className="h-2.5 w-2.5 rounded bg-emerald-600" /> Contas a Receber
        </span>
        <span className="flex items-center gap-1.5 text-[9px] text-slate-600">
          <span className="h-2.5 w-2.5 rounded bg-blue-700" /> Contas a Pagar
        </span>
      </div>
    </div>
  );
}
