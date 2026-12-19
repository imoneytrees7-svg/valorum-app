import type { BizSummary } from "../../lib/bizTypes";
import { fmtBRL, fmtNum } from "../../lib/bizCalc";

interface Props {
  summary: BizSummary;
}

export default function InadimplenciaDonut({ summary }: Props) {
  const pct = Math.min(summary.inadimplenciaPct, 100);
  const emDia = 100 - pct;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = (emDia / 100) * circumference;
  const cor = pct > 15 ? "#e11d48" : pct > 5 ? "#f59e0b" : "#059669";

  return (
    <div className="bg-white rounded-lg border border-slate-700/20 p-4 shadow-xs flex flex-col items-center">
      <h3 className="text-xs font-bold uppercase tracking-tight text-slate-900 mb-2 self-start">
        Inadimplência
      </h3>
      <div className="relative w-32 h-32">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
          <circle cx="60" cy="60" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="14" />
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke={cor}
            strokeWidth="14"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            className="transition-all duration-700"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-bold text-slate-900 tabular-nums">{fmtNum(pct, 1)}%</span>
          <span className="text-[8px] text-slate-500 uppercase tracking-wide">em atraso</span>
        </div>
      </div>
      <div className="mt-3 w-full space-y-1.5">
        <div className="flex items-center justify-between text-[10px]">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: cor }} /> Em atraso
          </span>
          <span className="font-semibold tabular-nums text-slate-800">{fmtBRL(summary.inadimplenciaValor)}</span>
        </div>
        <div className="flex items-center justify-between text-[10px]">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="h-2 w-2 rounded-full bg-slate-300" /> Em dia
          </span>
          <span className="font-semibold tabular-nums text-slate-800">
            {fmtBRL(summary.receberTotal - summary.inadimplenciaValor)}
          </span>
        </div>
      </div>
    </div>
  );
}
