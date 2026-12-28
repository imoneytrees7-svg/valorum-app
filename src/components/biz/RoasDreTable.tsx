import MobileTable from '../../mobile/MobileTable';
import type { BizKpis, BizSummary } from "../../lib/bizTypes";
import { fmtBRL, fmtNum } from "../../lib/bizCalc";

interface Props {
  kpis: BizKpis;
  summary: BizSummary;
}

export default function RoasDreTable({ kpis, summary }: Props) {
  const roasIntegrado = summary.roasIntegrado;
  const margemReal = summary.margemPct;
  const receitaAds = kpis.verbaAnuncios * kpis.roas;
  const margemAds = receitaAds * (margemReal / 100);
  const lucroAds = margemAds - kpis.verbaAnuncios;
  const positivo = lucroAds > 0;

  return (
    <div className="bg-white rounded-lg border border-slate-700/20 p-4 shadow-xs">
      <h3 className="text-xs font-bold uppercase tracking-tight text-slate-900 mb-3">
        Resultado dos Anúncios
      </h3>
      <MobileTable className="w-full text-[11px]">
        <thead>
          <tr className="text-[8px] uppercase tracking-wide text-slate-400 border-b border-slate-100">
            <th className="text-left font-medium py-1.5">Métrica</th>
            <th className="text-right font-medium py-1.5">Valor</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          <tr>
            <td className="py-1.5 text-slate-600">Verba em Anúncios</td>
            <td className="py-1.5 text-right tabular-nums text-slate-800 font-medium">{fmtBRL(kpis.verbaAnuncios)}</td>
          </tr>
          <tr>
            <td className="py-1.5 text-slate-600">ROAS</td>
            <td className="py-1.5 text-right tabular-nums text-slate-800 font-medium">{fmtNum(kpis.roas, 1)}x</td>
          </tr>
          <tr>
            <td className="py-1.5 text-slate-600">Receita Gerada por Ads</td>
            <td className="py-1.5 text-right tabular-nums text-slate-800 font-medium">{fmtBRL(receitaAds)}</td>
          </tr>
          <tr>
            <td className="py-1.5 text-slate-600">Margem {summary.margemOrigem === "produtos" ? "(dos produtos)" : "(informada)"}</td>
            <td className="py-1.5 text-right tabular-nums text-slate-800 font-medium">{fmtNum(margemReal, 1)}%</td>
          </tr>
          <tr>
            <td className="py-1.5 text-slate-600">Margem sobre Receita Ads</td>
            <td className="py-1.5 text-right tabular-nums text-emerald-700 font-medium">{fmtBRL(margemAds)}</td>
          </tr>
          <tr>
            <td className="py-1.5 text-slate-600">ROAS Integrado (caixa)</td>
            <td className="py-1.5 text-right tabular-nums text-slate-900 font-bold">{fmtNum(roasIntegrado, 2)}x</td>
          </tr>
          <tr className={positivo ? "bg-emerald-50/60" : "bg-rose-50/60"}>
            <td className="py-1.5 font-semibold text-slate-700">Lucro Líquido Ads</td>
            <td className={`py-1.5 text-right tabular-nums font-bold ${positivo ? "text-emerald-700" : "text-rose-600"}`}>
              {fmtBRL(lucroAds)}
            </td>
          </tr>
        </tbody>
      </MobileTable>
      <p className={`text-[9px] mt-2 font-medium ${positivo ? "text-emerald-700" : "text-rose-600"}`}>
        {positivo
          ? "Operação publicitária gerando caixa positivo"
          : "Atenção: anúncios não cobrem o custo da verba"}
      </p>
    </div>
  );
}
