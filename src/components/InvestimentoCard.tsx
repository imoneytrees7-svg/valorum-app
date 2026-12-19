import { Plus, Trash2 } from "lucide-react";
import type { LineItem } from "../lib/types";
import { uid } from "../lib/types";
import { fmtBRL } from "../lib/calc";

interface Props {
  title: string;
  items: LineItem[];
  onChange: (items: LineItem[]) => void;
  totalInvestido: number;
}

const accentHeader = "bg-emerald-50 text-emerald-800 border-emerald-200";

export default function InvestimentoCard({ title, items, onChange, totalInvestido }: Props) {
  const update = (id: string, patch: Partial<LineItem>) => {
    onChange(items.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const remove = (id: string) => {
    onChange(items.filter((it) => it.id !== id));
  };

  const add = () => {
    onChange([...items, { id: uid(), item: "", previsto: 0, real: 0, pctCarteira: 0 } as LineItem]);
  };

  const totalReal = items.reduce((s, it) => s + (it.real || 0), 0);

  return (
    <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-xs">
      <div className={`px-3.5 py-2 border-b flex items-center justify-between ${accentHeader}`}>
        <h3 className="text-xs font-bold uppercase tracking-tight">{title}</h3>
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded text-emerald-700 bg-emerald-50">
          {fmtBRL(totalReal)}
        </span>
      </div>

      <div className="p-3 space-y-2.5"><p className="text-[10px] text-slate-500">Informe o saldo acumulado de cada investimento neste mês. Este valor não é descontado da sobra mensal.</p>
        {items.length === 0 && (
          <div className="text-center text-slate-400 py-3 text-[11px]">
            Nenhum item. Clique em "Adicionar linha".
          </div>
        )}
        {items.map((it) => {
          const pct =
            totalInvestido > 0 ? (it.real / totalInvestido) * 100 : it.pctCarteira || 0;
          return (
            <div
              key={it.id}
              className="rounded-md border border-slate-200 bg-slate-50/50 p-2.5 hover:border-slate-300 transition-colors"
            >
              <div className="flex items-start gap-2 mb-2">
                <input
                  type="text"
                  value={it.item}
                  onChange={(e) => update(it.id, { item: e.target.value })}
                  placeholder="Nome do item..."
                  className="min-w-0 w-full flex-1 bg-white text-slate-800 text-sm font-semibold border border-transparent focus:border-slate-300 rounded px-2 py-1.5 focus:outline-none"
                />
                <button
                  onClick={() => remove(it.id)}
                  className="text-slate-300 hover:text-rose-500 transition-colors p-1 mt-1"
                  title="Remover linha"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.65fr)] gap-2">
                <label className="block min-w-0">
                  <span className="text-[9px] uppercase tracking-tight text-slate-500 font-medium block min-h-7 mb-1">Meta de saldo</span>
                  <input
                    type="number"
                    step="0.01"
                    value={it.previsto || ""}
                    onChange={(e) => update(it.id, { previsto: parseFloat(e.target.value) || 0 })}
                    placeholder="0,00"
                    className="min-w-0 w-full bg-white text-right text-slate-700 text-xs border border-slate-200 rounded px-1.5 py-1.5 focus:outline-none focus:border-slate-400 tabular-nums"
                  />
                </label>
                <label className="block min-w-0">
                  <span className="text-[9px] uppercase tracking-tight text-slate-500 font-medium block min-h-7 mb-1">Saldo acumulado</span>
                  <input
                    type="number"
                    step="0.01"
                    value={it.real || ""}
                    onChange={(e) => update(it.id, { real: parseFloat(e.target.value) || 0 })}
                    placeholder="0,00"
                    className="min-w-0 w-full bg-white text-right text-slate-700 text-xs border border-slate-200 rounded px-1.5 py-1.5 focus:outline-none focus:border-slate-400 tabular-nums"
                  />
                </label>
                <label className="block min-w-0">
                  <span className="text-[9px] uppercase tracking-tight text-slate-500 font-medium block min-h-7 mb-1">% Carteira</span>
                  <div className="w-full bg-slate-100 text-right text-slate-600 text-xs border border-slate-200 rounded px-1.5 py-1.5 tabular-nums font-semibold">
                    {pct.toFixed(1)}%
                  </div>
                </label>
              </div>
            </div>
          );
        })}
      </div>

      <div className="px-3 py-2 bg-slate-50 border-t border-slate-100">
        <button
          onClick={add}
          className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 transition-colors"
        >
          <Plus className="h-3.5 w-3.5" /> Adicionar linha
        </button>
      </div>
    </div>
  );
}
