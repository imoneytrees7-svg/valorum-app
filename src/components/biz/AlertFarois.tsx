import { CheckCircle2, AlertTriangle, XCircle } from "lucide-react";
import type { BizKpis, BizSummary } from "../../lib/bizTypes";
import { farolStatus, farolDespesa, fmtBRL, fmtNum } from "../../lib/bizCalc";

interface Props {
  kpis: BizKpis;
  summary: BizSummary;
}

const farolConfig = {
  green: { Icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-50", border: "border-emerald-200", label: "Saudável" },
  yellow: { Icon: AlertTriangle, color: "text-amber-600", bg: "bg-amber-50", border: "border-amber-200", label: "Atenção" },
  red: { Icon: XCircle, color: "text-rose-600", bg: "bg-rose-50", border: "border-rose-200", label: "Crítico" },
};

function Farol({
  label,
  status,
  detail,
}: {
  label: string;
  status: "green" | "yellow" | "red";
  detail: string;
}) {
  const c = farolConfig[status];
  const Icon = c.Icon;
  return (
    <div className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 ${c.bg} ${c.border}`}>
      <Icon className={`h-5 w-5 shrink-0 ${c.color}`} />
      <div className="min-w-0">
        <p className="text-[11px] font-semibold text-slate-800">{label}</p>
        <p className="text-[9px] text-slate-500 truncate">{detail}</p>
      </div>
      <span className={`ml-auto shrink-0 whitespace-nowrap text-[9px] font-bold uppercase ${c.color}`}>{c.label}</span>
    </div>
  );
}

export default function AlertFarois({ kpis, summary }: Props) {
  const farolFat = farolStatus(summary.totalReceitaBruta, kpis.faturamentoMeta, 15);
  const totalDespesas = summary.pagarDevido + summary.burnRate;
  const farolDesp = farolDespesa(totalDespesas, kpis.limiteDespesa);
  const farolSobrevida =
    summary.mesesSobrevida >= 4 ? "green" : summary.mesesSobrevida >= 2 ? "yellow" : "red";
  const farolLtvCac =
    summary.ltvCacRatio >= 3 ? "green" : summary.ltvCacRatio >= 1.5 ? "yellow" : "red";
  const farolInad =
    summary.inadimplenciaPct <= 5 ? "green" : summary.inadimplenciaPct <= 15 ? "yellow" : "red";
  const farolCiclo =
    kpis.cicloCaixaDias <= 30 ? "green" : kpis.cicloCaixaDias <= 60 ? "yellow" : "red";

  return (
    <div className="bg-white rounded-lg border border-slate-700/20 p-4 shadow-xs">
      <h3 className="text-xs font-bold uppercase tracking-tight text-slate-900 mb-3">
        Faróis de Metas & Limites
      </h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <Farol
          label="Faturamento"
          status={farolFat}
          detail={`Realizado ${fmtBRL(summary.totalReceitaBruta)} · Meta ${fmtBRL(kpis.faturamentoMeta)}`}
        />
        <Farol
          label="Despesas"
          status={farolDesp}
          detail={`Total ${fmtBRL(totalDespesas)} · Limite ${fmtBRL(kpis.limiteDespesa)}`}
        />
        <Farol
          label="Reserva de Sobrevida"
          status={farolSobrevida as "green" | "yellow" | "red"}
          detail={`${fmtNum(summary.mesesSobrevida, 1)} meses · Meta 4+ meses`}
        />
        <Farol
          label="LTV / CAC"
          status={farolLtvCac as "green" | "yellow" | "red"}
          detail={`Razão ${fmtNum(summary.ltvCacRatio, 1)}x · Meta 3x+`}
        />
        <Farol
          label="Inadimplência"
          status={farolInad as "green" | "yellow" | "red"}
          detail={`${fmtNum(summary.inadimplenciaPct, 1)}% em atraso · Meta < 5%`}
        />
        <Farol
          label="Ciclo de Caixa"
          status={farolCiclo as "green" | "yellow" | "red"}
          detail={`${fmtNum(kpis.cicloCaixaDias)} dias · Meta < 30 dias`}
        />
      </div>
    </div>
  );
}
