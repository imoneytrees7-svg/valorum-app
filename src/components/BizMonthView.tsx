import MobileTable from '../mobile/MobileTable';
import AnaliseAnual from "./AnaliseAnual";
import type { Relatorio } from "../lib/analiseAnual";
import { Plus, Trash2, Building2, CheckCircle2 } from "lucide-react";
import type { BizMonthData, BizKpis, BizAccount, BizReceberItem, BizPagarItem } from "../lib/bizTypes";
import { uid } from "../lib/types";
import { computeBizSummary, computeBizSimples, fmtBRL } from "../lib/bizCalc";
import { useBizModo, useBizAnuncios } from "../lib/bizModo";
import BizModoToggle from "./biz/BizModoToggle";
import BizSimpleCards from "./biz/BizSimpleCards";
import BizSummaryCards from "./biz/BizSummaryCards";
import CashFlowChart from "./biz/CashFlowChart";
import BurnRateCard from "./biz/BurnRateCard";
import CacLtvChart from "./biz/CacLtvChart";
import RoasDreTable from "./biz/RoasDreTable";
import CashCycleIndicator from "./biz/CashCycleIndicator";
import MarginContributionTable from "./biz/MarginContributionTable";
import AlertFarois from "./biz/AlertFarois";
import ScenarioSimulator from "./biz/ScenarioSimulator";

interface Props {
  monthLabel: string;
  data: BizMonthData;
  kpis: BizKpis;
  onDataChange: (data: BizMonthData) => void;
  onKpisChange: (kpis: BizKpis) => void;
  saving: boolean;
  lastSavedAt: string | null;
  analiseAno?: () => Relatorio;
}

export default function BizMonthView({
  monthLabel,
  data,
  kpis,
  onDataChange,
  onKpisChange,
  saving,
  lastSavedAt,
  analiseAno,
}: Props) {
  const summary = computeBizSummary(data, kpis);
  const simples = computeBizSimples(data);
  const [modo] = useBizModo();
  const avancado = modo === "avancado";
  const [anuncios, setAnuncios] = useBizAnuncios();

  const updateConta = (id: string, patch: Partial<BizAccount>) =>
    onDataChange({ ...data, contas: data.contas.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const addConta = () =>
    onDataChange({ ...data, contas: [...data.contas, { id: uid("c"), label: "", saldo: 0 }] });
  const removeConta = (id: string) =>
    onDataChange({ ...data, contas: data.contas.filter((c) => c.id !== id) });

  const updateReceber = (id: string, patch: Partial<BizReceberItem>) =>
    onDataChange({ ...data, receber: data.receber.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const addReceber = () =>
    onDataChange({ ...data, receber: [...data.receber, { id: uid("r"), descricao: "", valor: 0, prazo: 30, recebido: false }] });
  const removeReceber = (id: string) =>
    onDataChange({ ...data, receber: data.receber.filter((r) => r.id !== id) });

  const updatePagar = (id: string, patch: Partial<BizPagarItem>) =>
    onDataChange({ ...data, pagar: data.pagar.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const addPagar = () =>
    onDataChange({ ...data, pagar: [...data.pagar, { id: uid("p"), descricao: "", valor: 0, prazo: 30, pago: false }] });
  const removePagar = (id: string) =>
    onDataChange({ ...data, pagar: data.pagar.filter((p) => p.id !== id) });

  const updateCustosFixos = (val: number) => onDataChange({ ...data, custosFixos: val });
  const updateKpi = (patch: Partial<BizKpis>) => onKpisChange({ ...kpis, ...patch });

  const inputCls = "w-full bg-white text-right text-slate-700 text-xs border border-slate-200 rounded px-1.5 py-1 focus:outline-none focus:border-slate-400 tabular-nums";
  const textInputCls = "w-full bg-transparent text-slate-700 text-xs focus:outline-none focus:bg-white border border-transparent focus:border-slate-300 rounded px-1.5 py-1";

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-slate-800 rounded-md">
            <Building2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Empresarial — {monthLabel}</h1>
            <p className="text-[11px] text-slate-500">{avancado ? "Controle Financeiro Empresarial · todos os indicadores" : "Caixa, contas a receber e a pagar"}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap justify-end">
          <BizModoToggle />
          {saving ? (
            <span className="text-[10px] text-emerald-700 font-semibold animate-pulse">Salvando...</span>
          ) : lastSavedAt ? (
            <span className="text-[10px] text-slate-400">Salvo às {lastSavedAt}</span>
          ) : (
            <span className="text-[10px] text-slate-300">Não salvo</span>
          )}
        </div>
      </div>

      {analiseAno && <AnaliseAnual relatorio={analiseAno} />}

      {!avancado && <BizSimpleCards s={simples} />}

      {/* MÓDULO 1: CONTROLE */}
      {avancado && <BizSummaryCards summary={summary} monthLabel={monthLabel} />}

      {avancado && <div>
        <h2 className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">Módulo 1 · Controle (Sobrevivência)</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <CashFlowChart summary={summary} />
          <BurnRateCard summary={summary} />
        </div>
      </div>}

      {/* Editable data: contas, receber, pagar, custos fixos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-lg border border-slate-700/20 overflow-hidden shadow-xs">
          <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-tight text-white">Contas Bancárias & Caixa</h3>
          </div>
          <MobileTable className="w-full text-xs">
            <tbody>
              {data.contas.map((c) => (
                <tr key={c.id} className="border-b border-slate-50">
                  <td className="px-3 py-1.5">
                    <input type="text" value={c.label} onChange={(e) => updateConta(c.id, { label: e.target.value })} placeholder="Nome da conta..." className={textInputCls} />
                  </td>
                  <td className="px-2 py-1.5 w-32">
                    <input type="number" step="0.01" value={c.saldo || ""} onChange={(e) => updateConta(c.id, { saldo: parseFloat(e.target.value) || 0 })} placeholder="0,00" className={inputCls} />
                  </td>
                  <td className="px-1 py-1.5 w-8 text-center">
                    <button onClick={() => removeConta(c.id)} className="text-slate-300 hover:text-rose-500 transition-colors p-1"><Trash2 className="h-3.5 w-3.5" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </MobileTable>
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-100">
            <button onClick={addConta} className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900"><Plus className="h-3.5 w-3.5" /> Adicionar conta</button>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-slate-700/20 overflow-hidden shadow-xs">
          <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-tight text-white">Custos Fixos Mensais</h3>
          </div>
          <div className="px-3 py-3 flex items-center gap-3">
            <span className="text-[11px] text-slate-600 font-medium">Total custos fixos:</span>
            <input type="number" step="0.01" value={data.custosFixos || ""} onChange={(e) => updateCustosFixos(parseFloat(e.target.value) || 0)} placeholder="0,00" className="w-40 bg-white text-right text-sm font-semibold text-slate-800 border border-slate-200 rounded px-2 py-1.5 focus:outline-none focus:border-slate-400 tabular-nums" />
            <span className="text-[10px] text-slate-400">{fmtBRL(data.custosFixos)} / mês</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-lg border border-slate-700/20 overflow-hidden shadow-xs">
          <div className="px-3.5 py-2 border-b border-slate-200 bg-emerald-700 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-tight text-white">Contas a Receber</h3>
            <div className="flex items-center gap-2">
              <span className="text-[9px] font-semibold text-emerald-50 bg-emerald-900/40 px-1.5 py-0.5 rounded tabular-nums">Recebido {fmtBRL(simples.receberRecebido)}</span>
              <span className="text-[9px] font-semibold text-emerald-50 bg-emerald-900/40 px-1.5 py-0.5 rounded tabular-nums">{simples.receberAberto > 0 ? `A receber ${fmtBRL(simples.receberAberto)}` : "Tudo recebido"}</span>
            </div>
          </div>
          <MobileTable className="w-full text-xs">
            <thead>
              <tr className="text-[8px] uppercase tracking-wide text-slate-400 border-b border-slate-100">
                <th className="text-left font-medium px-3 py-1.5">Descrição</th>
                <th className="text-right font-medium px-2 py-1.5 w-24">Valor</th>
                <th className="text-center font-medium px-2 py-1.5 w-20">Prazo</th>
                <th className="text-center font-medium px-2 py-1.5 w-12">Recebido</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {data.receber.length === 0 && (
                <tr><td colSpan={5} className="text-center text-slate-400 py-3 text-[11px]">Nenhum item.</td></tr>
              )}
              {data.receber.map((r) => (
                <tr key={r.id} className={`border-b border-slate-50 hover:bg-slate-50/60 transition-colors ${r.recebido ? "opacity-50" : ""}`}>
                  <td className="px-3 py-1.5"><input type="text" value={r.descricao} onChange={(e) => updateReceber(r.id, { descricao: e.target.value })} placeholder="Cliente / NF..." className={`${textInputCls} ${r.recebido ? "line-through" : ""}`} /></td>
                  <td className="px-2 py-1.5"><input type="number" step="0.01" value={r.valor || ""} onChange={(e) => updateReceber(r.id, { valor: parseFloat(e.target.value) || 0 })} placeholder="0,00" className={`${inputCls} ${r.recebido ? "line-through" : ""}`} /></td>
                  <td className="px-2 py-1.5">
                    <select value={r.prazo} onChange={(e) => updateReceber(r.id, { prazo: parseInt(e.target.value, 10) as 7 | 15 | 30 })} className="w-full bg-white text-center text-slate-700 text-xs border border-slate-200 rounded px-1 py-1 focus:outline-none focus:border-slate-400">
                      <option value={7}>7d</option>
                      <option value={15}>15d</option>
                      <option value={30}>30d</option>
                    </select>
                  </td>
                  <td className="px-2 py-1.5 text-center">
                    <button onClick={() => updateReceber(r.id, { recebido: !r.recebido })} type="button" aria-pressed={!!r.recebido} aria-label={`Recebido: ${r.descricao || "conta sem descrição"}`} className={`transition-all p-1 ${r.recebido ? "text-emerald-600" : "text-slate-300 hover:text-emerald-500"}`} title={r.recebido ? "Recebido — clicar para reabrir" : "Marcar como recebido"}>
                      <CheckCircle2 className="h-4 w-4" />
                    </button>
                  </td>
                  <td className="px-1 py-1.5 text-center"><button onClick={() => removeReceber(r.id)} className="text-slate-300 hover:text-rose-500 transition-colors p-1"><Trash2 className="h-3.5 w-3.5" /></button></td>
                </tr>
              ))}
            </tbody>
          </MobileTable>
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-100">
            <button onClick={addReceber} className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900"><Plus className="h-3.5 w-3.5" /> Adicionar recebimento</button>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-slate-700/20 overflow-hidden shadow-xs">
          <div className="px-3.5 py-2 border-b border-slate-200 bg-blue-800 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-tight text-white">Contas a Pagar</h3>
            <div className="flex items-center gap-2">
              <span className="text-[9px] font-semibold text-emerald-200 bg-emerald-900/40 px-1.5 py-0.5 rounded tabular-nums">Pago {fmtBRL(summary.pagarPago)}</span>
              <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded tabular-nums ${summary.pagarDevido > 0 ? "text-blue-100 bg-blue-900/40" : "text-emerald-200 bg-emerald-900/40"}`}>{summary.pagarDevido > 0 ? `Devido ${fmtBRL(summary.pagarDevido)}` : "Tudo pago"}</span>
            </div>
          </div>
          <MobileTable className="w-full text-xs">
            <thead>
              <tr className="text-[8px] uppercase tracking-wide text-slate-400 border-b border-slate-100">
                <th className="text-left font-medium px-3 py-1.5">Descrição</th>
                <th className="text-right font-medium px-2 py-1.5 w-24">Valor</th>
                <th className="text-center font-medium px-2 py-1.5 w-20">Prazo</th>
                <th className="text-center font-medium px-2 py-1.5 w-12">Pago</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {data.pagar.length === 0 && (
                <tr><td colSpan={5} className="text-center text-slate-400 py-3 text-[11px]">Nenhum item.</td></tr>
              )}
              {data.pagar.map((p) => (
                <tr key={p.id} className={`border-b border-slate-50 hover:bg-slate-50/60 transition-colors ${p.pago ? "opacity-50" : ""}`}>
                  <td className="px-3 py-1.5"><input type="text" value={p.descricao} onChange={(e) => updatePagar(p.id, { descricao: e.target.value })} placeholder="Fornecedor / conta..." className={`${textInputCls} ${p.pago ? "line-through" : ""}`} /></td>
                  <td className="px-2 py-1.5"><input type="number" step="0.01" value={p.valor || ""} onChange={(e) => updatePagar(p.id, { valor: parseFloat(e.target.value) || 0 })} placeholder="0,00" className={`${inputCls} ${p.pago ? "line-through" : ""}`} /></td>
                  <td className="px-2 py-1.5">
                    <select value={p.prazo} onChange={(e) => updatePagar(p.id, { prazo: parseInt(e.target.value, 10) as 7 | 15 | 30 })} className="w-full bg-white text-center text-slate-700 text-xs border border-slate-200 rounded px-1 py-1 focus:outline-none focus:border-slate-400">
                      <option value={7}>7d</option>
                      <option value={15}>15d</option>
                      <option value={30}>30d</option>
                    </select>
                  </td>
                  <td className="px-2 py-1.5 text-center">
                    <button onClick={() => updatePagar(p.id, { pago: !p.pago })} className={`transition-all p-1 ${p.pago ? "text-emerald-600" : "text-slate-300 hover:text-emerald-500"}`} title={p.pago ? "Pago — clicar para reabrir" : "Marcar como pago"}>
                      <CheckCircle2 className="h-4 w-4" />
                    </button>
                  </td>
                  <td className="px-1 py-1.5 text-center"><button onClick={() => removePagar(p.id)} className="text-slate-300 hover:text-rose-500 transition-colors p-1"><Trash2 className="h-3.5 w-3.5" /></button></td>
                </tr>
              ))}
            </tbody>
          </MobileTable>
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-100">
            <button onClick={addPagar} className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900"><Plus className="h-3.5 w-3.5" /> Adicionar pagamento</button>
          </div>
        </div>
      </div>

      {avancado && <>
      {/* MÓDULO 2: ESCALA */}
      <div>
        <h2 className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">Módulo 2 · Escala (Crescimento & Aquisição)</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <CacLtvChart kpis={kpis} summary={summary} />
          <CashCycleIndicator kpis={kpis} />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
          <RoasDreTable kpis={kpis} summary={summary} />
          <MarginContributionTable produtos={data.produtos} onChange={(produtos) => onDataChange({ ...data, produtos })} />
        </div>
      </div>

      {/* KPI Editable inputs */}
      <div className="bg-white rounded-lg border border-slate-700/20 p-4 shadow-xs">
        <h3 className="text-xs font-bold uppercase tracking-tight text-slate-900 mb-3">Parâmetros de KPIs (editáveis)</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {([
            { key: "faturamentoMeta", label: "Meta de Faturamento", step: "0.01" },
            { key: "limiteDespesa", label: "Limite de Despesas", step: "0.01" },
            { key: "cac", label: "CAC", step: "0.01" },
            { key: "ltv", label: "LTV", step: "0.01" },
            { key: "verbaAnuncios", label: "Verba Anúncios", step: "0.01" },
          ] as const).map((f) => (
            <div key={f.key}>
              <label className="text-[9px] uppercase tracking-wide text-slate-500 font-semibold block mb-1">{f.label}</label>
              <input type="number" step={f.step} value={kpis[f.key] || ""} onChange={(e) => updateKpi({ [f.key]: parseFloat(e.target.value) || 0 })} className="w-full bg-white text-right text-slate-700 text-xs border border-slate-200 rounded px-2 py-1.5 focus:outline-none focus:border-slate-400 tabular-nums" />
            </div>
          ))}
          {([
            { key: "roas", label: "ROAS (x)", step: "0.1" },
            { key: "cicloCaixaDias", label: "Ciclo Caixa (dias)", step: "1" },
            { key: "margemContribuicao", label: summary.margemOrigem === "produtos" ? `Margem (%) · em uso: ${summary.margemPct.toFixed(1).replace(".", ",")}% dos produtos` : "Margem Contrib. (%) · sem produtos", step: "0.1" },
          ] as const).map((f) => (
            <div key={f.key}>
              <label className="text-[9px] uppercase tracking-wide text-slate-500 font-semibold block mb-1">{f.label}</label>
              <input type="number" step={f.step} value={kpis[f.key] || ""} onChange={(e) => updateKpi({ [f.key]: parseFloat(e.target.value) || 0 })} className="w-full bg-white text-right text-slate-700 text-xs border border-slate-200 rounded px-2 py-1.5 focus:outline-none focus:border-slate-400 tabular-nums" />
            </div>
          ))}
        </div>
      </div>

      {/* MÓDULO 3: ALERTAS & CENÁRIOS */}
      <div>
        <h2 className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">Módulo 3 · Alertas & Análise de Cenários</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <AlertFarois kpis={kpis} summary={summary} />
          <ScenarioSimulator kpis={kpis} summary={summary} />
        </div>
      </div>
      </>}

      {!avancado && (
        <div className="bg-white rounded-lg border border-slate-700/20 p-4 shadow-xs">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
            <input type="checkbox" checked={anuncios} onChange={(e) => setAnuncios(e.target.checked)} className="h-4 w-4 accent-slate-800" />
            Minha empresa roda anúncios pagos
          </label>
          <p className="text-[11px] text-slate-500 mt-1">Marque para ver o resultado dos anúncios (CAC, LTV e ROAS) também no modo simples.</p>
          {anuncios && (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {([
                  { key: "verbaAnuncios", label: "Verba de anúncios (R$)", step: "0.01" },
                  { key: "cac", label: "CAC (R$)", step: "0.01" },
                  { key: "ltv", label: "LTV (R$)", step: "0.01" },
                  { key: "roas", label: "ROAS (x)", step: "0.1" },
                ] as const).map((f) => (
                  <div key={f.key}>
                    <label htmlFor={"anuncio-" + f.key} className="text-[9px] uppercase tracking-wide text-slate-500 font-semibold block mb-1">{f.label}</label>
                    <input id={"anuncio-" + f.key} type="number" step={f.step} value={kpis[f.key] || ""} onChange={(e) => updateKpi({ [f.key]: parseFloat(e.target.value) || 0 })} className="w-full bg-white text-right text-slate-700 text-xs border border-slate-200 rounded px-2 py-1.5 focus:outline-none focus:border-slate-400 tabular-nums" />
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <CacLtvChart kpis={kpis} summary={summary} />
                <RoasDreTable kpis={kpis} summary={summary} />
              </div>
            </div>
          )}
        </div>
      )}

      {!avancado && (
        <p className="text-[11px] text-slate-500">
          No modo avançado ficam a margem por produto, as metas, o ciclo de caixa, os alertas e o simulador de cenários.
        </p>
      )}
    </div>
  );
}
