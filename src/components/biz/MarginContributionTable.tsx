import MobileTable from '../../mobile/MobileTable';
import { Plus, Trash2, Trophy } from "lucide-react";
import type { BizProduct } from "../../lib/bizTypes";
import { uid } from "../../lib/types";
import { fmtBRL, fmtNum } from "../../lib/bizCalc";

interface Props {
  produtos: BizProduct[];
  onChange: (produtos: BizProduct[]) => void;
}

export default function MarginContributionTable({ produtos, onChange }: Props) {
  const ranked = [...produtos]
    .map((p) => ({
      ...p,
      margem: (p.receitaBruta || 0) - (p.custoDireto || 0),
      margemPct: p.receitaBruta > 0 ? ((p.receitaBruta - p.custoDireto) / p.receitaBruta) * 100 : 0,
    }))
    .sort((a, b) => b.margem - a.margem);

  const maxMargem = Math.max(...ranked.map((r) => r.margem), 1);

  const update = (id: string, patch: Partial<BizProduct>) => {
    onChange(produtos.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };
  const remove = (id: string) => onChange(produtos.filter((p) => p.id !== id));
  const add = () => onChange([...produtos, { id: uid("p"), nome: "", receitaBruta: 0, custoDireto: 0 }]);

  return (
    <div className="bg-white rounded-lg border border-slate-700/20 overflow-hidden shadow-xs">
      <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-800 flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-tight text-white">Margem de Contribuição por Produto</h3>
        <span className="text-[9px] text-slate-300">Ranking por rentabilidade</span>
      </div>

      <MobileTable className="w-full text-xs">
        <thead>
          <tr className="text-[8px] uppercase tracking-wide text-slate-400 border-b border-slate-100">
            <th className="text-left font-medium px-3 py-1.5">#</th>
            <th className="text-left font-medium px-2 py-1.5">Produto/Serviço</th>
            <th className="text-right font-medium px-2 py-1.5 w-24">Receita</th>
            <th className="text-right font-medium px-2 py-1.5 w-24">Custo Direto</th>
            <th className="text-right font-medium px-2 py-1.5 w-24">Margem</th>
            <th className="text-left font-medium px-2 py-1.5 w-24">Proporção</th>
            <th className="w-8" />
          </tr>
        </thead>
        <tbody>
          {ranked.length === 0 && (
            <tr>
              <td colSpan={7} className="text-center text-slate-400 py-3 text-[11px]">
                Nenhum produto. Clique em "Adicionar".
              </td>
            </tr>
          )}
          {ranked.map((p, idx) => (
            <tr key={p.id} className="border-b border-slate-50 hover:bg-slate-50/60 transition-colors">
              <td className="px-3 py-1.5">
                <div className="flex items-center gap-1">
                  {idx === 0 && p.margem > 0 && <Trophy className="h-3 w-3 text-amber-500" />}
                  <span className={`text-[10px] font-bold ${idx === 0 && p.margem > 0 ? "text-amber-600" : "text-slate-400"}`}>
                    {idx + 1}
                  </span>
                </div>
              </td>
              <td className="px-2 py-1.5">
                <input
                  type="text"
                  value={p.nome}
                  onChange={(e) => update(p.id, { nome: e.target.value })}
                  placeholder="Nome do produto..."
                  className="w-full bg-transparent text-slate-700 text-xs focus:outline-none focus:bg-white border border-transparent focus:border-slate-300 rounded px-1.5 py-1"
                />
              </td>
              <td className="px-2 py-1.5">
                <input
                  type="number"
                  step="0.01"
                  value={p.receitaBruta || ""}
                  onChange={(e) => update(p.id, { receitaBruta: parseFloat(e.target.value) || 0 })}
                  placeholder="0,00"
                  className="w-full bg-white text-right text-slate-700 text-xs border border-slate-200 rounded px-1.5 py-1 focus:outline-none focus:border-slate-400 tabular-nums"
                />
              </td>
              <td className="px-2 py-1.5">
                <input
                  type="number"
                  step="0.01"
                  value={p.custoDireto || ""}
                  onChange={(e) => update(p.id, { custoDireto: parseFloat(e.target.value) || 0 })}
                  placeholder="0,00"
                  className="w-full bg-white text-right text-slate-700 text-xs border border-slate-200 rounded px-1.5 py-1 focus:outline-none focus:border-slate-400 tabular-nums"
                />
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">
                <span className={`font-semibold ${p.margem >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                  {fmtBRL(p.margem)}
                </span>
                <span className="block text-[8px] text-slate-400">{fmtNum(p.margemPct, 0)}% margem</span>
              </td>
              <td className="px-2 py-1.5">
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-500"
                    style={{ width: `${Math.max((p.margem / maxMargem) * 100, 0)}%` }}
                  />
                </div>
              </td>
              <td className="px-1 py-1.5 text-center">
                <button
                  onClick={() => remove(p.id)}
                  className="text-slate-300 hover:text-rose-500 transition-colors p-1"
                  title="Remover"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </MobileTable>

      <div className="px-3 py-2 bg-slate-50 border-t border-slate-100">
        <button
          onClick={add}
          className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 transition-colors"
        >
          <Plus className="h-3.5 w-3.5" /> Adicionar produto
        </button>
      </div>
    </div>
  );
}
