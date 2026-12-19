import MobileTable from '../mobile/MobileTable';
import { Building2, Wallet, TrendingUp, TrendingDown, Flame } from "lucide-react";
import type { BizMonthRecord } from "../lib/bizTypes";
import { computeBizSummary, fmtBRL, fmtNum } from "../lib/bizCalc";

interface Props {
  months: BizMonthRecord[];
}

export default function BizDashboardAnual({ months }: Props) {
  const rows = months.map((m) => {
    const s = computeBizSummary(m.data, m.kpis);
    return { ...m, summary: s };
  });

  const totalSaldo = rows.reduce((a, r) => a + r.summary.saldoDisponivel, 0);
  const totalReceber = rows.reduce((a, r) => a + r.summary.receberTotal, 0);
  const totalPagar = rows.reduce((a, r) => a + r.summary.pagarTotal, 0);
  const totalMargem = rows.reduce((a, r) => a + r.summary.margemTotal, 0);
  const mesesPreenchidos = rows.filter((r) => r.summary.saldoDisponivel > 0 || r.summary.receberTotal > 0).length;
  const inadimplenciaMedia =
    rows.filter((r) => r.summary.receberTotal > 0).length > 0
      ? rows.reduce((a, r) => a + (r.summary.receberTotal > 0 ? r.summary.inadimplenciaPct : 0), 0) /
        Math.max(rows.filter((r) => r.summary.receberTotal > 0).length, 1)
      : 0;

  const maxFluxo = Math.max(...rows.map((r) => r.summary.receberTotal + r.summary.pagarTotal), 1);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <div className="p-1.5 bg-slate-800 rounded-md">
          <Building2 className="h-5 w-5 text-emerald-400" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-900">Dashboard Empresarial Anual</h1>
          <p className="text-[11px] text-slate-500">Consolidação de todos os meses · controle financeiro empresarial</p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <BizStatCard label="Saldo Consolidado" value={fmtBRL(totalSaldo)} icon={<Wallet className="h-4 w-4 text-slate-100" />} accent="bg-slate-800" />
        <BizStatCard label="Total a Receber" value={fmtBRL(totalReceber)} icon={<TrendingUp className="h-4 w-4 text-emerald-100" />} accent="bg-emerald-700" />
        <BizStatCard label="Total a Pagar" value={fmtBRL(totalPagar)} icon={<TrendingDown className="h-4 w-4 text-blue-100" />} accent="bg-blue-800" />
        <BizStatCard label="Margem Total" value={fmtBRL(totalMargem)} icon={<Flame className="h-4 w-4 text-orange-100" />} accent="bg-orange-700" />
      </div>

      <div className="bg-white rounded-lg border border-slate-700/20 overflow-hidden shadow-xs">
        <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-800">
          <h3 className="text-xs font-bold uppercase tracking-tight text-white">Evolução Mensal Empresarial</h3>
        </div>
        <div className="">
          <MobileTable className="w-full text-xs">
            <thead>
              <tr className="text-[8px] uppercase tracking-wide text-slate-400 border-b border-slate-100">
                <th className="text-left font-medium px-3 py-2">Mês</th>
                <th className="text-right font-medium px-2 py-2">Saldo</th>
                <th className="text-right font-medium px-2 py-2">A Receber</th>
                <th className="text-right font-medium px-2 py-2">A Pagar</th>
                <th className="text-right font-medium px-2 py-2">Fluxo 30d</th>
                <th className="text-right font-medium px-2 py-2">Inadimpl.</th>
                <th className="text-right font-medium px-2 py-2">Margem</th>
                <th className="text-left font-medium px-2 py-2 w-32">Barra</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const fluxo30 = r.summary.fluxo30;
                const volume = r.summary.receberTotal + r.summary.pagarTotal;
                const pct = volume > 0 ? (volume / maxFluxo) * 100 : 0;
                return (
                  <tr key={r.id} className="border-b border-slate-50 hover:bg-slate-50/60 transition-colors">
                    <td className="px-3 py-2 font-medium text-slate-700">{r.label}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-slate-600">{fmtBRL(r.summary.saldoDisponivel)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-emerald-700 font-medium">{fmtBRL(r.summary.receberTotal)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-blue-700 font-medium">{fmtBRL(r.summary.pagarTotal)}</td>
                    <td className={`px-2 py-2 text-right tabular-nums font-medium ${fluxo30 >= 0 ? "text-slate-600" : "text-rose-600"}`}>{fmtBRL(fluxo30)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-slate-600">{fmtNum(r.summary.inadimplenciaPct, 1)}%</td>
                    <td className="px-2 py-2 text-right tabular-nums text-emerald-700 font-medium">{fmtBRL(r.summary.margemTotal)}</td>
                    <td className="px-2 py-2">
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full rounded-full bg-gradient-to-r from-slate-700 to-emerald-500 transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 border-t-2 border-slate-200 font-bold">
                <td className="px-3 py-2 text-slate-800">Total Anual</td>
                <td className="px-2 py-2 text-right tabular-nums text-slate-800">{fmtBRL(totalSaldo)}</td>
                <td className="px-2 py-2 text-right tabular-nums text-emerald-700">{fmtBRL(totalReceber)}</td>
                <td className="px-2 py-2 text-right tabular-nums text-blue-700">{fmtBRL(totalPagar)}</td>
                <td className="px-2 py-2 text-right tabular-nums text-slate-800">{fmtBRL(totalReceber - totalPagar)}</td>
                <td className="px-2 py-2 text-right tabular-nums text-slate-600">{fmtNum(inadimplenciaMedia, 1)}%</td>
                <td className="px-2 py-2 text-right tabular-nums text-emerald-700">{fmtBRL(totalMargem)}</td>
                <td className="px-2 py-2" />
              </tr>
            </tfoot>
          </MobileTable>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-lg border border-slate-700/20 p-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-tight text-slate-700 mb-2">Resumo Executivo Empresarial</h3>
          <ul className="text-[11px] text-slate-600 space-y-1.5">
            <li>Meses preenchidos: <strong className="text-slate-800">{mesesPreenchidos}/12</strong></li>
            <li>Saldo consolidado anual: <strong className="text-slate-800">{fmtBRL(totalSaldo)}</strong></li>
            <li>Fluxo líquido anual (receber - pagar): <strong className={totalReceber - totalPagar >= 0 ? "text-emerald-700" : "text-rose-600"}>{fmtBRL(totalReceber - totalPagar)}</strong></li>
            <li>Inadimplência média: <strong className={inadimplenciaMedia > 15 ? "text-rose-600" : "text-slate-800"}>{fmtNum(inadimplenciaMedia, 1)}%</strong></li>
            <li>Margem total de contribuição: <strong className="text-emerald-700">{fmtBRL(totalMargem)}</strong></li>
          </ul>
        </div>
        <div className="bg-white rounded-lg border border-slate-700/20 p-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-tight text-slate-700 mb-2">Sinalizadores Empresariais</h3>
          <ul className="text-[11px] text-slate-600 space-y-1.5">
            <li className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${totalReceber >= totalPagar ? "bg-emerald-500" : "bg-rose-500"}`} />
              Fluxo de caixa anual {totalReceber >= totalPagar ? "positivo" : "negativo"}
            </li>
            <li className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${inadimplenciaMedia <= 5 ? "bg-emerald-500" : inadimplenciaMedia <= 15 ? "bg-amber-500" : "bg-rose-500"}`} />
              Inadimplência {inadimplenciaMedia <= 5 ? "controlada" : inadimplenciaMedia <= 15 ? "em atenção" : "crítica"}
            </li>
            <li className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${totalMargem > 0 ? "bg-emerald-500" : "bg-rose-500"}`} />
              Margem de contribuição {totalMargem > 0 ? "positiva" : "negativa"}
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function BizStatCard({ label, value, icon, accent }: { label: string; value: string; icon: React.ReactNode; accent: string }) {
  return (
    <div className="bg-white rounded-lg border border-slate-700/20 p-3.5 flex flex-col gap-1.5 shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        <span className={`${accent} rounded-md p-1`}>{icon}</span>
      </div>
      <span className="text-base font-bold text-slate-800 tabular-nums">{value}</span>
    </div>
  );
}
