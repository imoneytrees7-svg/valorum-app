import MobileTable from '../mobile/MobileTable';
import { Plus, Trash2, CheckCircle2 } from "lucide-react";
import type { LineItem, ParcelamentoItem, InvestimentoItem } from "../lib/types";
import { uid } from "../lib/types";
import { fmtBRL } from "../lib/calc";
import { patchCardInstallment, type CreditCard } from "../lib/cards";

type AnyItem = LineItem & Partial<ParcelamentoItem> & Partial<InvestimentoItem>;

interface Props {
  title: string;
  accent: "blue" | "amber" | "orange" | "emerald" | "rose";
  items: LineItem[];
  onChange: (items: LineItem[]) => void;
  showParcelas?: boolean;
  showPct?: boolean;
  showPago?: boolean;
  totalInvestido?: number;
  /** Compras parceladas: mostra o seletor de cartão em cada linha (produção 25/10). */
  cards?: CreditCard[];
}

const accentMap = {
  blue: { bar: "bg-blue-600", header: "bg-blue-50 text-blue-800 border-blue-200", chip: "text-blue-700 bg-blue-50" },
  amber: { bar: "bg-amber-600", header: "bg-amber-50 text-amber-800 border-amber-200", chip: "text-amber-700 bg-amber-50" },
  orange: { bar: "bg-orange-600", header: "bg-amber-50 text-amber-800 border-amber-200", chip: "text-orange-700 bg-orange-50" },
  emerald: { bar: "bg-emerald-600", header: "bg-emerald-50 text-emerald-800 border-emerald-200", chip: "text-emerald-700 bg-emerald-50" },
  rose: { bar: "bg-rose-600", header: "bg-rose-50 text-rose-800 border-rose-200", chip: "text-rose-700 bg-rose-50" },
};

export default function BudgetBlock({
  title,
  accent,
  items,
  onChange,
  showParcelas,
  showPct,
  showPago,
  totalInvestido = 0,
  cards,
}: Props) {
  const a = accentMap[accent];

  const update = (id: string, patch: Partial<AnyItem>) => {
    if (cards) return onChange(items.map((it) => (it.id === id ? patchCardInstallment(it, patch) : it)));
    onChange(items.map((it) => (it.id === id ? { ...it, ...patch, ...(showParcelas && ('item' in patch || 'previsto' in patch || 'parcelasRestantes' in patch) ? {installmentGenerated:false} : {}) } : it)));
  };

  const remove = (id: string) => {
    onChange(items.filter((it) => it.id !== id));
  };

  const add = () => {
    const base: AnyItem = { id: uid(), item: "", previsto: 0, real: 0 };
    if (showParcelas) {
      base.parcelasRestantes = 0;
      base.parcelaAtual = 0;
      base.totalParcelas = 0;
    }
    if (showPct) base.pctCarteira = 0;
    if (showPago) base.pago = false;
    onChange([...items, base]);
  };

  const totalReal = items.reduce((s, it) => s + (it.real || 0), 0);
  const totalPago = showPago ? items.filter((i) => i.pago).reduce((s, it) => s + (it.real || 0), 0) : 0;
  const totalDevido = showPago ? totalReal - totalPago : 0;

  return (
    <div className="v-budget-block bg-white rounded-lg border border-slate-200 overflow-hidden shadow-xs">
      <div className={`px-3.5 py-2 border-b flex items-center justify-between ${a.header}`}>
        <h3 className="text-xs font-bold uppercase tracking-tight">{title}</h3>
        <div className="flex items-center gap-2">
          {showPago && (
            <span className="text-[9px] font-semibold text-emerald-700 bg-emerald-100/70 px-1.5 py-0.5 rounded tabular-nums">
              Pago {fmtBRL(totalPago)}
            </span>
          )}
          {showPago ? (
            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${totalDevido > 0 ? a.chip : "bg-emerald-100 text-emerald-700"}`}>
              {totalDevido > 0 ? `Devido ${fmtBRL(totalDevido)}` : "Tudo pago"}
            </span>
          ) : (
            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${a.chip}`}>
              {fmtBRL(totalReal)}
            </span>
          )}
        </div>
      </div>

      <MobileTable className="w-full text-xs">
        <thead>
          <tr className="text-[9px] uppercase tracking-wide text-slate-400 border-b border-slate-100">
            <th className="text-left font-medium px-3 py-1.5">Item</th>
            <th className="text-right font-medium px-2 py-1.5 w-24">Previsto</th>
            <th className="text-right font-medium px-2 py-1.5 w-24">Real</th>
            {showParcelas && <th className="text-center font-medium px-2 py-1.5 w-28">Parcelas</th>}
            {showPct && <th className="text-right font-medium px-2 py-1.5 w-20">% Cart.</th>}
            {showPago && <th className="text-center font-medium px-2 py-1.5 w-12">Pago</th>}
            <th className="w-8" />
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && (
            <tr>
              <td colSpan={7} className="text-center text-slate-400 py-3 text-[11px]">
                Nenhum item. Clique em "Adicionar linha".
              </td>
            </tr>
          )}
          {items.map((it) => {
            const row = it as AnyItem;
            const pct =
              showPct && totalInvestido > 0
                ? (row.real / totalInvestido) * 100
                : row.pctCarteira || 0;
            const pago = !!row.pago;
            return (
              <tr
                key={it.id}
                className={`border-b border-slate-50 hover:bg-slate-50/60 transition-colors ${pago ? "opacity-50" : ""}`}
              >
                <td className="px-3 py-1.5">
                  <input
                    type="text"
                    value={it.item}
                    onChange={(e) => update(it.id, { item: e.target.value })}
                    placeholder="Descrição..."
                    className={`w-full bg-transparent text-slate-700 text-xs focus:outline-none focus:bg-white border border-transparent focus:border-slate-300 rounded px-1.5 py-1 ${pago ? "line-through" : ""}`}
                  />
                  {cards && (
                    <label className="v-expense-card-label">
                      Cartão
                      <select aria-label={`Cartão de ${it.item || "nova despesa"}`} value={row.cardId ?? ""} onChange={(e) => update(it.id, { cardId: e.target.value || undefined })}>
                        <option value="">Sem cartão</option>
                        {row.cardId && !cards.some((c) => c.id === row.cardId) && <option value={row.cardId}>Cartão não disponível</option>}
                        {cards.map((c) => (
                          <option key={c.id} value={c.id} disabled={c.paused && c.id !== row.cardId}>{c.name}{c.paused ? " (pausado)" : ""}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </td>
                <td className="px-2 py-1.5">
                  <input
                    type="number"
                    step="0.01"
                    value={it.previsto || ""}
                    onChange={(e) => update(it.id, { previsto: parseFloat(e.target.value) || 0 })}
                    placeholder="0,00"
                    className="w-full bg-white text-right text-slate-700 text-xs border border-slate-200 rounded px-1.5 py-1 focus:outline-none focus:border-slate-400 tabular-nums"
                  />
                </td>
                <td className="px-2 py-1.5">
                  <input
                    type="number"
                    step="0.01"
                    value={it.real || ""}
                    onChange={(e) => update(it.id, { real: parseFloat(e.target.value) || 0 })}
                    placeholder="0,00"
                    className={`w-full bg-white text-right text-slate-700 text-xs border border-slate-200 rounded px-1.5 py-1 focus:outline-none focus:border-slate-400 tabular-nums ${pago ? "line-through" : ""}`}
                  />
                </td>
                {showParcelas && (
                  <td className="px-2 py-1.5 text-center">
                    <div className="flex items-center gap-1 justify-center">
                      <input
                        type="number"
                        min={0}
                        max={600}
                        step={1}
                        aria-label="Parcelas restantes, incluindo este mês"
                        value={row.parcelasRestantes || ""}
                        onChange={(e) =>
                          update(it.id, { parcelasRestantes: Math.max(0,Math.min(600,parseInt(e.target.value, 10) || 0)) })
                        }
                        className="w-10 bg-white text-center text-slate-700 text-xs border border-slate-200 rounded px-1 py-1 focus:outline-none focus:border-slate-400 tabular-nums"
                      />
                      <span className="text-[9px] text-slate-400">rest.</span>
                    </div>
                  </td>
                )}
                {showPct && (
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-500 text-[11px]">
                    {pct.toFixed(1)}%
                  </td>
                )}
                {showPago && (
                  <td className="px-2 py-1.5 text-center">
                    <button
                      onClick={() => update(it.id, { pago: !pago })}
                      className={`transition-all p-1 ${pago ? "text-emerald-600" : "text-slate-300 hover:text-emerald-500"}`}
                      title={pago ? "Pago — clicar para reabrir" : "Marcar como pago"}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                    </button>
                  </td>
                )}
                <td className="px-1 py-1.5 text-center">
                  <button
                    onClick={() => remove(it.id)}
                    className="text-slate-300 hover:text-rose-500 transition-colors p-1"
                    title="Remover linha"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </MobileTable>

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

