import MobileTable from '../mobile/MobileTable';
import {latestInvestmentSnapshot} from '../lib/health';
import { BarChart3, TrendingUp, PiggyBank, Wallet, Trophy } from "lucide-react";
import type { MonthRecord } from "../lib/types";
import { computeSummary, fmtBRL, fmtPct } from "../lib/calc";
import { InvestmentSummary } from "./patrimonio/Patrimonio";

interface Props {
  months: MonthRecord[];
  onOpenInvestments?: () => void;
}

export default function DashboardAnual({ months, onOpenInvestments }: Props) {
  const rows = months.map((m) => {
    const s = computeSummary(m.data);
    return { ...m, summary: s };
  });

  const totalRenda = rows.reduce((a, r) => a + r.summary.rendaBruta, 0);
  const snapshot = latestInvestmentSnapshot(months);
  const totalInvestido = snapshot ? computeSummary(snapshot.data).totalInvestido : 0;
  const totalSaidas = rows.reduce((a, r) => a + r.summary.totalSaidas, 0);
  const totalSaldo = rows.reduce((a, r) => a + r.summary.saldoLivre, 0);
  const mesesPreenchidos = rows.filter((r) => r.summary.rendaBruta > 0).length;
  const taxaAnual = totalRenda > 0 ? Math.max(0,totalSaldo) / totalRenda : 0;

  const bestMonth = rows
    .filter((r) => r.summary.rendaBruta > 0)
    .sort((a, b) => b.summary.taxaPoupanca - a.summary.taxaPoupanca)[0];

  const maxRenda = Math.max(...rows.map((r) => r.summary.rendaBruta), 1);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <BarChart3 className="h-5 w-5 text-blue-600" />
        <div>
          <h1 className="text-lg font-bold text-slate-900">Visão patrimonial</h1>
          <p className="text-[11px] text-slate-500">Receitas e despesas somadas no ano. Patrimônio: último saldo informado, sem somar saldos mensais. Inclui meses futuros preenchidos.</p>
        </div>
      </div>

      {snapshot && <InvestmentSummary data={snapshot.data} onOpen={onOpenInvestments} />}
      {!snapshot && onOpenInvestments && <button className="min-h-11 rounded-lg border px-3 text-sm font-semibold" onClick={onOpenInvestments}>Gerenciar investimentos</button>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <StatCard label="Renda Bruta Anual" value={fmtBRL(totalRenda)} icon={<TrendingUp className="h-4 w-4 text-blue-600" />} accent="bg-blue-50" />
        <StatCard label="Último patrimônio registrado" value={fmtBRL(totalInvestido)} icon={<PiggyBank className="h-4 w-4 text-emerald-600" />} accent="bg-emerald-50" />
        <StatCard label="Sobra acumulada dos meses" value={fmtBRL(totalSaldo)} icon={<Wallet className="h-4 w-4 text-slate-600" />} accent="bg-slate-100" />
        <StatCard label="Capacidade de poupança anual" value={fmtPct(taxaAnual)} icon={<Trophy className="h-4 w-4 text-amber-600" />} accent="bg-amber-50" />
      </div>

      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-800">
          <h3 className="text-xs font-bold uppercase tracking-tight text-white">Evolução Mensal</h3>
        </div>
        <div className="">
          <MobileTable className="w-full text-xs">
            <thead>
              <tr className="text-[9px] uppercase tracking-wide text-slate-400 border-b border-slate-100">
                <th className="text-left font-medium px-3 py-2">Mês</th>
                <th className="text-right font-medium px-2 py-2">Renda</th>
                <th className="text-right font-medium px-2 py-2">Fixos</th>
                <th className="text-right font-medium px-2 py-2">Variáveis</th>
                <th className="text-right font-medium px-2 py-2">Patrimônio</th>
                <th className="text-right font-medium px-2 py-2">Saldo</th>
                <th className="text-right font-medium px-2 py-2">Poupança potencial</th>
                <th className="text-left font-medium px-2 py-2 w-32">Barra</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const pct = r.summary.rendaBruta > 0 ? (r.summary.rendaBruta / maxRenda) * 100 : 0;
                const aporteGood = r.summary.taxaPoupanca >= 0.35;
                const saldoBad = r.summary.saldoLivre < 0;
                return (
                  <tr key={r.id} className="border-b border-slate-50 hover:bg-slate-50/60 transition-colors">
                    <td className="px-3 py-2 font-medium text-slate-700">{r.label}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-slate-600">{fmtBRL(r.summary.rendaBruta)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-slate-600">{fmtBRL(r.summary.totalFixos)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-slate-600">{fmtBRL(r.summary.totalVariaveis + r.summary.totalParcelamentos)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-emerald-600 font-medium">{fmtBRL(r.summary.totalInvestido)}</td>
                    <td className={`px-2 py-2 text-right tabular-nums font-medium ${saldoBad ? "text-red-600" : "text-slate-600"}`}>
                      {fmtBRL(r.summary.saldoLivre)}
                    </td>
                    <td className={`px-2 py-2 text-right tabular-nums font-semibold ${aporteGood ? "text-emerald-600" : "text-amber-600"}`}>
                      {r.summary.rendaBruta > 0 ? fmtPct(r.summary.taxaPoupanca) : "—"}
                    </td>
                    <td className="px-2 py-2">
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${aporteGood ? "bg-emerald-500" : "bg-blue-400"}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 border-t-2 border-slate-200 font-bold">
                <td className="px-3 py-2 text-slate-800">Total Anual</td>
                <td className="px-2 py-2 text-right tabular-nums text-slate-800">{fmtBRL(totalRenda)}</td>
                <td className="px-2 py-2 text-right tabular-nums text-slate-800">{fmtBRL(rows.reduce((a, r) => a + r.summary.totalFixos, 0))}</td>
                <td className="px-2 py-2 text-right tabular-nums text-slate-800">{fmtBRL(rows.reduce((a, r) => a + r.summary.totalVariaveis + r.summary.totalParcelamentos, 0))}</td>
                <td className="px-2 py-2 text-right tabular-nums text-emerald-700">{fmtBRL(totalInvestido)}</td>
                <td className={`px-2 py-2 text-right tabular-nums ${totalSaldo < 0 ? "text-red-600" : "text-slate-800"}`}>{fmtBRL(totalSaldo)}</td>
                <td className={`px-2 py-2 text-right tabular-nums ${taxaAnual >= 0.35 ? "text-emerald-700" : "text-amber-600"}`}>{fmtPct(taxaAnual)}</td>
                <td className="px-2 py-2" />
              </tr>
            </tfoot>
          </MobileTable>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-tight text-slate-700 mb-2">Resumo Executivo</h3>
          <ul className="text-[11px] text-slate-600 space-y-1.5">
            <li>Meses preenchidos: <strong className="text-slate-800">{mesesPreenchidos}/12</strong></li>
            <li>Melhor mês (maior capacidade de poupança): <strong className="text-slate-800">{bestMonth ? `${bestMonth.label} (${fmtPct(bestMonth.summary.taxaPoupanca)})` : "—"}</strong></li>
            <li>Último saldo de investimentos ({snapshot ? `${snapshot.label}/${snapshot.year}` : "sem registro"}): <strong className="text-emerald-700">{fmtBRL(totalInvestido)}</strong></li>
            <li>Total de saídas no ano: <strong className="text-slate-800">{fmtBRL(totalSaidas)}</strong></li>
          </ul>
        </div>
        <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-tight text-slate-700 mb-2">Sinalizadores</h3>
          <ul className="text-[11px] text-slate-600 space-y-1.5">
            <li className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${taxaAnual >= 0.35 ? "bg-emerald-500" : "bg-amber-500"}`} />
              Capacidade de poupança anual {taxaAnual >= 0.35 ? "acima da meta (35%)" : "abaixo da meta (35%)"}
            </li>
            <li className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${totalSaldo >= 0 ? "bg-emerald-500" : "bg-red-500"}`} />
              Saldo livre anual {totalSaldo >= 0 ? "positivo" : "negativo"}
            </li>
            <li className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-blue-500" />
              Estratégia: preservar a sobra e construir patrimônio
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, icon, accent }: { label: string; value: string; icon: React.ReactNode; accent: string }) {
  return (
    <div className="bg-white rounded-lg border border-slate-200 p-3.5 flex flex-col gap-1.5 shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        <span className={`${accent} rounded-md p-1`}>{icon}</span>
      </div>
      <span className="text-base font-bold text-slate-800 tabular-nums">{value}</span>
    </div>
  );
}
