import type { BudgetSummary } from "../lib/types";
import { fmtBRL } from "../lib/calc";

interface Props {
  summary: BudgetSummary;
  monthLabel: string;
}

interface Slice {
  label: string;
  value: number;
  color: string;
}

const PALETTE: Record<string, string> = {
  // Cores da produção 25/10.
  fixos: "#0C1A2E",
  variaveis: "#C9A35A",
  sobra: "#1E7A55",
};

export default function MonthPieChart({ summary, monthLabel }: Props) {
  const base = summary.rendaBruta || 0;
  const gastosVariaveis = summary.totalVariaveis + summary.totalParcelamentos;
  const saldoDisponivel = Math.max(base - summary.totalFixos - gastosVariaveis, 0);
  const slices: Slice[] = [
    { label: "Gastos Fixos (Essenciais)", value: summary.totalFixos, color: PALETTE.fixos },
    { label: "Gastos Variáveis (Estilo de vida + parcelas)", value: gastosVariaveis, color: PALETTE.variaveis },
    { label: "Sobra do mês (receitas − despesas)", value: saldoDisponivel, color: PALETTE.sobra },
  ];

  const total = Math.max(base, slices.reduce((sum, slice) => sum + Math.max(slice.value,0), 0));

  let cum = 0;
  const arcs = slices
    .filter((s) => s.value > 0)
    .map((s) => {
      const start = cum / total;
      cum += s.value;
      const end = cum / total;
      const pct = (s.value / base) * 100;
      return { ...s, start, end, pct };
    });

  function polar(cx: number, cy: number, r: number, ang: number) {
    return [cx + r * Math.cos(ang), cy + r * Math.sin(ang)];
  }

  function arcPath(start: number, end: number) {
    const cx = 100;
    const cy = 100;
    const r = 80;
    const a0 = start * 2 * Math.PI - Math.PI / 2;
    const a1 = end * 2 * Math.PI - Math.PI / 2;
    const large = end - start > 0.5 ? 1 : 0;
    const [x0, y0] = polar(cx, cy, r, a0);
    const [x1, y1] = polar(cx, cy, r, a1);
    return `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1} Z`;
  }

  return (
    <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <h3 className="text-xs font-bold uppercase tracking-tight text-slate-700">
          Distribuição da Renda — {monthLabel}
        </h3>
        <span className="text-[10px] text-slate-400">Base: Renda Bruta {fmtBRL(base)}</span>
      </div>

      {base <= 0 ? (
        <div className="flex items-center justify-center py-12 text-slate-400 text-xs">
          Preencha as entradas do mês para visualizar a distribuição da renda.
        </div>
      ) : (
        <div className="flex flex-col items-center gap-5">
          {total > base ? <p className="rounded-lg bg-rose-50 p-4 text-sm text-rose-800 max-w-xs">Despesas superam as entradas em <strong>{fmtBRL(total-base)}</strong>. As porcentagens ao lado excedem 100% da renda.</p> : <svg viewBox="0 0 200 200" className="w-52 h-52 shrink-0" role="img" aria-label="Distribuição da renda mensal">
            {arcs.map((a, i) => (
              <g key={i}>
                {arcs.length === 1 ? <circle cx={100} cy={100} r={80} fill={a.color}/> : <path d={arcPath(a.start, a.end)} fill={a.color} stroke="white" strokeWidth={1.5} />}
              </g>
            ))}
            <circle cx="100" cy="100" r="54" fill="white" />
            {/* Rótulos no meio do anel (raio 67, entre o círculo central r=54 e a borda r=80) e desenhados
                depois do círculo central, para não ficarem cobertos (achado M4 da T-0014). */}
            {arcs.map((a, i) => {
              if (a.pct < 6) return null;
              const ang = ((a.start + a.end) / 2) * 2 * Math.PI - Math.PI / 2;
              const [lx, ly] = polar(100, 100, 67, ang);
              return (
                <text
                  key={i}
                  x={lx}
                  y={ly}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={a.color === PALETTE.fixos ? "#ffffff" : "#08172b"}
                  style={{ fontSize: "11px", fontWeight: 700 }}
                >
                  {a.pct.toFixed(1)}%
                </text>
              );
            })}
            <text x="100" y="94" textAnchor="middle" fontSize="10" fill="#5E6675">Renda do mês</text>
            <text x="100" y="113" textAnchor="middle" fontSize="13" fill="#0C1A2E">{fmtBRL(base)}</text>
          </svg>}

          <div className="flex-1 w-full space-y-1.5">
            {arcs.map((a, i) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: a.color }} />
                <span className="flex-1 text-slate-600">{a.label}</span>
                <span className="tabular-nums font-semibold text-slate-800">{a.pct.toFixed(1)}%</span>
                <span className="tabular-nums text-slate-400 w-20 text-right">{fmtBRL(a.value)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}