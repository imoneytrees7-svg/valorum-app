import { ShieldCheck, Check } from "lucide-react";
import type { ChecklistState } from "../lib/types";

interface Props {
  state: ChecklistState;
  onChange: (state: ChecklistState) => void;
}

const items: { key: keyof Pick<ChecklistState, "paid_self_first" | "lived_three_steps_below" | "reinvested_dividends">; label: string }[] = [
  { key: "paid_self_first", label: "Eu me paguei primeiro assim que o dinheiro caiu?" },
  { key: "lived_three_steps_below", label: "Aceitei viver 3 degraus abaixo este mês sem compensações emocionais?" },
  { key: "reinvested_dividends", label: "Reeginvesti todos os dividendos e juros que recebi?" },
];

export default function Checklist({ state, onChange }: Props) {
  const toggle = (key: keyof ChecklistState) => {
    if (key === "month_key") return;
    onChange({ ...state, [key]: !state[key] } as ChecklistState);
  };

  return (
    <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-xs">
      <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-800 flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-amber-400" />
        <h3 className="text-xs font-bold uppercase tracking-tight text-white">
          Regras de Ouro Comportamentais
        </h3>
      </div>
      <div className="p-3.5 space-y-2.5">
        {items.map((it) => {
          const checked = state[it.key];
          return (
            <button
              key={it.key}
              onClick={() => toggle(it.key)}
              className="flex items-start gap-2.5 w-full text-left group"
            >
              <span
                className={`mt-0.5 h-5 w-5 shrink-0 rounded border flex items-center justify-center transition-all ${
                  checked
                    ? "bg-emerald-500 border-emerald-600 text-white"
                    : "bg-white border-slate-300 group-hover:border-slate-400"
                }`}
              >
                {checked && <Check className="h-3.5 w-3.5" />}
              </span>
              <span
                className={`text-[11px] leading-snug ${
                  checked ? "text-slate-800 font-medium line-through decoration-slate-400" : "text-slate-600"
                }`}
              >
                {it.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
