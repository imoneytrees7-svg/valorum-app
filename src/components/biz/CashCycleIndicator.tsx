import { Clock, Package } from "lucide-react";
import type { BizKpis } from "../../lib/bizTypes";
import { fmtNum } from "../../lib/bizCalc";

interface Props {
  kpis: BizKpis;
}

export default function CashCycleIndicator({ kpis }: Props) {
  const dias = kpis.cicloCaixaDias;
  const verde = dias <= 30;
  const atencao = dias > 30 && dias <= 60;
  const cor = verde ? "emerald" : atencao ? "amber" : "rose";
  const corMap = {
    emerald: { bg: "bg-emerald-50", border: "border-emerald-200", text: "text-emerald-700", ring: "text-emerald-600" },
    amber: { bg: "bg-amber-50", border: "border-amber-200", text: "text-amber-700", ring: "text-amber-600" },
    rose: { bg: "bg-rose-50", border: "border-rose-200", text: "text-rose-600", ring: "text-rose-500" },
  };
  const c = corMap[cor];

  const pctBar = Math.min((dias / 90) * 100, 100);

  return (
    <div className={`rounded-lg border p-4 shadow-xs ${c.bg} ${c.border}`}>
      <div className="flex items-center gap-2 mb-2">
        <div className={`p-1.5 rounded-md bg-white ${c.ring}`}>
          <Clock className="h-4 w-4" />
        </div>
        <h3 className="text-xs font-bold uppercase tracking-tight text-slate-900">Ciclo de Caixa</h3>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex items-baseline gap-1">
          <span className={`text-3xl font-bold tabular-nums ${c.text}`}>{fmtNum(dias)}</span>
          <span className="text-[10px] text-slate-500 font-medium">dias</span>
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-1 text-[9px] text-slate-500 mb-0.5">
            <Package className="h-3 w-3" /> Dias até o dinheiro investido voltar ao caixa
          </div>
          <div className="h-2 bg-white/60 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-700 ${verde ? "bg-emerald-500" : atencao ? "bg-amber-500" : "bg-rose-500"}`}
              style={{ width: `${pctBar}%` }}
            />
          </div>
        </div>
      </div>

      <p className={`text-[9px] mt-2 font-medium ${c.text}`}>
        {verde
          ? "Ágil: ciclo abaixo de 30 dias — capital volta rápido"
          : atencao
          ? "Moderado: ciclo entre 30 e 60 dias — monitore o giro"
          : "Lento: ciclo acima de 60 dias — dinheiro parado por muito tempo"}
      </p>
    </div>
  );
}
