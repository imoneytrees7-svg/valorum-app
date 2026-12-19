import type { BizKpis, BizSummary } from "../../lib/bizTypes";
import { fmtBRL, fmtNum } from "../../lib/bizCalc";

interface Props {
  kpis: BizKpis;
  summary: BizSummary;
}

export default function CacLtvChart({ kpis, summary }: Props) {
  const maxVal = Math.max(kpis.cac, kpis.ltv, 1);
  const cacH = (kpis.cac / maxVal) * 100;
  const ltvH = (kpis.ltv / maxVal) * 100;
  const ratio = summary.ltvCacRatio;
  const saudavel = ratio >= 3;
  const atencao = ratio >= 1.5 && ratio < 3;

  return (
    <div className="bg-white rounded-lg border border-slate-700/20 p-4 shadow-xs">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-bold uppercase tracking-tight text-slate-900">CAC vs. LTV</h3>
        <span
          className={`text-[9px] font-bold px-2 py-0.5 rounded ${
            saudavel ? "bg-emerald-50 text-emerald-700" : atencao ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-600"
          }`}
        >
          LTV/CAC: {fmtNum(ratio, 1)}x
        </span>
      </div>

      <div className="flex items-end justify-center gap-8 h-32 px-2">
        <div className="flex flex-col items-center w-20">
          <span className="text-[10px] font-semibold text-rose-700 tabular-nums mb-1">{fmtBRL(kpis.cac)}</span>
          <div className="flex items-end h-24 w-full justify-center">
            <div
              className="w-10 rounded-t bg-gradient-to-t from-rose-700 to-rose-500 transition-all duration-700"
              style={{ height: `${Math.max(cacH, 3)}%` }}
            />
          </div>
          <span className="text-[9px] text-slate-600 font-medium mt-1">CAC</span>
        </div>

        <div className="flex flex-col items-center w-20">
          <span className="text-[10px] font-semibold text-emerald-700 tabular-nums mb-1">{fmtBRL(kpis.ltv)}</span>
          <div className="flex items-end h-24 w-full justify-center">
            <div
              className="w-10 rounded-t bg-gradient-to-t from-emerald-700 to-emerald-500 transition-all duration-700"
              style={{ height: `${Math.max(ltvH, 3)}%` }}
            />
          </div>
          <span className="text-[9px] text-slate-600 font-medium mt-1">LTV</span>
        </div>
      </div>

      <div className="mt-3 border-t border-slate-100 pt-2">
        <p className={`text-[9px] font-medium ${saudavel ? "text-emerald-700" : atencao ? "text-amber-600" : "text-rose-600"}`}>
          {saudavel
            ? "Saudável: LTV é 3x ou mais que o CAC — aquisição lucrativa"
            : atencao
            ? "Atenção: LTV entre 1.5x e 3x do CAC — otimize a retenção"
            : "Crítico: LTV abaixo de 1.5x do CAC — aquisição não se paga"}
        </p>
      </div>
    </div>
  );
}
