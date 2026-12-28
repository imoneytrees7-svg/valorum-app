import { useState, useMemo } from "react";
import { SlidersHorizontal, TrendingUp, TrendingDown } from "lucide-react";
import type { BizKpis, BizSummary } from "../../lib/bizTypes";
import { simulateScenario, fmtBRL, fmtNum } from "../../lib/bizCalc";

interface Props {
  kpis: BizKpis;
  summary: BizSummary;
}

export default function ScenarioSimulator({ kpis, summary }: Props) {
  const [aumentoVerba, setAumentoVerba] = useState(0);
  const [aumentoCpa, setAumentoCpa] = useState(0);

  const result = useMemo(
    () => simulateScenario(kpis, summary, aumentoVerba, aumentoCpa),
    [kpis, summary, aumentoVerba, aumentoCpa],
  );

  const impactoPositivo = result.variacaoResultado >= 0;

  return (
    <div className="bg-white rounded-lg border border-slate-700/20 p-4 shadow-xs">
      <div className="flex items-center gap-2 mb-3">
        <div className="p-1.5 bg-slate-800 rounded-md">
          <SlidersHorizontal className="h-4 w-4 text-emerald-400" />
        </div>
        <h3 className="text-xs font-bold uppercase tracking-tight text-slate-900">Simulador de Cenários (What If)</h3>
      </div>

      <div className="space-y-4">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[10px] font-semibold text-slate-600">Aumento de Verba de Anúncios</label>
            <span className="text-[11px] font-bold tabular-nums text-slate-900">{aumentoVerba > 0 ? "+" : ""}{aumentoVerba}%</span>
          </div>
          <input
            type="range"
            min={-50}
            max={100}
            step={5}
            value={aumentoVerba}
            onChange={(e) => setAumentoVerba(parseInt(e.target.value, 10))}
            className="w-full accent-slate-800 cursor-pointer"
          />
          <div className="flex justify-between text-[8px] text-slate-400 mt-0.5">
            <span>-50%</span>
            <span>0%</span>
            <span>+100%</span>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[10px] font-semibold text-slate-600">Aumento no CAC (custo para conquistar um cliente)</label>
            <span className="text-[11px] font-bold tabular-nums text-slate-900">{aumentoCpa > 0 ? "+" : ""}{aumentoCpa}%</span>
          </div>
          <input
            type="range"
            min={-30}
            max={80}
            step={5}
            value={aumentoCpa}
            onChange={(e) => setAumentoCpa(parseInt(e.target.value, 10))}
            className="w-full accent-slate-800 cursor-pointer"
          />
          <div className="flex justify-between text-[8px] text-slate-400 mt-0.5">
            <span>-30%</span>
            <span>0%</span>
            <span>+80%</span>
          </div>
        </div>
      </div>

      <div className={`mt-4 rounded-lg p-3.5 border-2 transition-all ${impactoPositivo ? "bg-emerald-50 border-emerald-300" : "bg-rose-50 border-rose-300"}`}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">Mudança no resultado dos anúncios, comparado com hoje</span>
          {impactoPositivo ? (
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          ) : (
            <TrendingDown className="h-4 w-4 text-rose-600" />
          )}
        </div>
        <span className={`text-2xl font-bold tabular-nums ${impactoPositivo ? "text-emerald-700" : "text-rose-600"}`}>
          {result.variacaoResultado > 0 ? "+" : ""}{fmtBRL(result.variacaoResultado)}
        </span>

        <p className="text-[9px] text-slate-500 mt-1">
          Resultado ao longo da vida dos clientes (LTV), hoje: {fmtBRL(result.resultadoAtual)} · Simulado: {fmtBRL(result.resultadoSimulado)}. É diferente da tabela de anúncios, que usa o ROAS informado e olha só a venda imediata.
        </p>
        <div className="grid grid-cols-2 gap-2 mt-3">
          <div className="rounded bg-white/70 px-2 py-1.5">
            <span className="text-[8px] uppercase text-slate-500 font-semibold block">Novo CAC</span>
            <span className="text-[11px] font-bold tabular-nums text-slate-800">{fmtBRL(result.novoCac)}</span>
          </div>
          <div className="rounded bg-white/70 px-2 py-1.5">
            <span className="text-[8px] uppercase text-slate-500 font-semibold block">Retorno na vida (LTV ÷ CAC)</span>
            <span className="text-[11px] font-bold tabular-nums text-slate-800">{fmtNum(result.novoRoas, 1)}x</span>
          </div>
          <div className="rounded bg-white/70 px-2 py-1.5">
            <span className="text-[8px] uppercase text-slate-500 font-semibold block">Clientes Projetados</span>
            <span className="text-[11px] font-bold tabular-nums text-slate-800">{fmtNum(result.novasVendas, 0)}</span>
          </div>
          <div className="rounded bg-white/70 px-2 py-1.5">
            <span className="text-[8px] uppercase text-slate-500 font-semibold block">Receita ao Longo do Tempo</span>
            <span className="text-[11px] font-bold tabular-nums text-slate-800">{fmtBRL(result.projecaoReceita)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
