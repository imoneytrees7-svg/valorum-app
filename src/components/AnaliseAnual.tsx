import { useState } from "react";
import { ChevronDown, ChevronUp, Droplets, CheckCircle2, AlertTriangle, ListChecks, ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";
import { fmtBRL } from "../lib/calc";
import { PILAR_TITULO, type Relatorio, type PilarChave, type Status } from "../lib/analiseAnual";

// Painel "Análise do ano", aberto a partir do mês de dezembro (pessoal e empresarial).
const STATUS: Record<Status, { rotulo: string; chip: string }> = {
  bom: { rotulo: "Bom", chip: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  atencao: { rotulo: "Atenção", chip: "bg-amber-50 text-amber-700 border-amber-200" },
  ruim: { rotulo: "Gargalo", chip: "bg-rose-50 text-rose-700 border-rose-200" },
  "sem-dados": { rotulo: "Sem dados", chip: "bg-slate-50 text-slate-600 border-slate-200" },
  registro: { rotulo: "Registros", chip: "bg-slate-50 text-slate-600 border-slate-200" },
};

const NIVEL = {
  subiu: { icone: <ArrowUpRight className="h-5 w-5 text-emerald-700" />, caixa: "bg-emerald-50 border-emerald-200", titulo: "O nível da água subiu" },
  estagnou: { icone: <Minus className="h-5 w-5 text-amber-700" />, caixa: "bg-amber-50 border-amber-200", titulo: "O nível da água ficou parado" },
  baixou: { icone: <ArrowDownRight className="h-5 w-5 text-rose-700" />, caixa: "bg-rose-50 border-rose-200", titulo: "O nível da água baixou" },
  "sem-dados": { icone: <Minus className="h-5 w-5 text-slate-500" />, caixa: "bg-slate-50 border-slate-200", titulo: "Sem dados para analisar" },
};

const ORDEM: PilarChave[] = ["buracos", "ralos", "torneira", "automaticas"];

export default function AnaliseAnual({ relatorio }: { relatorio: () => Relatorio }) {
  const [aberto, setAberto] = useState(false);
  const r = aberto ? relatorio() : null;
  return (
    <section className="bg-white rounded-lg border border-slate-700/20 shadow-xs">
      <button
        type="button"
        aria-expanded={aberto}
        aria-controls="analise-do-ano"
        onClick={() => setAberto((a) => !a)}
        className="w-full flex items-center justify-between gap-3 p-3.5 text-left"
      >
        <span className="flex items-center gap-2">
          <span className="bg-blue-800 rounded-md p-1.5"><Droplets className="h-4 w-4 text-blue-100" /></span>
          <span>
            <span className="block text-sm font-bold text-slate-900">Análise do ano</span>
            <span className="block text-[11px] text-slate-500">Todos os meses do ano: o que deu certo, os principais gargalos e um plano de ação</span>
          </span>
        </span>
        <span className="flex items-center gap-1 text-[11px] font-semibold text-blue-700 shrink-0">
          {aberto ? "Fechar" : "Ver análise"} {aberto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      {r && (
        <div id="analise-do-ano" className="border-t border-slate-200 p-3.5 space-y-4">
          <div className={`rounded-lg border p-3.5 flex gap-3 ${NIVEL[r.nivel.estado].caixa}`}>
            {NIVEL[r.nivel.estado].icone}
            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600">Diagnóstico geral do balde</span>
              <h3 className="text-sm font-bold text-slate-900">{NIVEL[r.nivel.estado].titulo}</h3>
              <p className="text-[12px] text-slate-700 mt-1">{r.nivel.texto}</p>
            </div>
          </div>

          {r.mesesComDados > 0 && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {r.pilares.map((p) => (
                  <div key={p.chave} className="rounded-lg border border-slate-700/20 p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-[13px] font-bold text-slate-900">{p.titulo}</h4>
                        <span className="text-[10px] uppercase tracking-wide font-semibold text-slate-500">{p.pergunta}</span>
                      </div>
                      <span className={`text-[10px] font-semibold border rounded-full px-2 py-0.5 shrink-0 ${STATUS[p.status].chip}`}>{STATUS[p.status].rotulo}</span>
                    </div>
                    <p className="text-[12px] text-slate-700">{p.resumo}</p>
                    {p.indicadores.length > 0 && (
                      <dl className="text-[11px] divide-y divide-slate-700/10">
                        {p.indicadores.map((i) => (
                          <div key={i.rotulo} className="flex justify-between gap-3 py-1">
                            <dt className="text-slate-500 min-w-0 flex-1">{i.rotulo}</dt>
                            <dd className="text-slate-900 font-medium text-right tabular-nums shrink-0 max-w-[60%]">{i.valor}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <Lista titulo="Principais acertos" icone={<CheckCircle2 className="h-4 w-4 text-emerald-700" />} itens={r.acertos} vazio="Nenhum acerto claro nos números registrados." />
                <Lista titulo="Principais gargalos" icone={<AlertTriangle className="h-4 w-4 text-rose-600" />} itens={r.gargalos} vazio="Nenhum gargalo encontrado nos números registrados." mostrarImpacto />
              </div>

              <div className="rounded-lg border border-slate-700/20 p-3">
                <h4 className="flex items-center gap-2 text-[13px] font-bold text-slate-900 mb-2"><ListChecks className="h-4 w-4 text-blue-700" /> Plano de ação</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {ORDEM.filter((k) => r.plano[k].length).map((k) => (
                    <div key={k}>
                      <h5 className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">{PILAR_TITULO[k]}</h5>
                      <ul className="mt-1 space-y-1 list-disc pl-4 text-[12px] text-slate-700">
                        {r.plano[k].map((t) => <li key={t}>{t}</li>)}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          <ul className="text-[10px] text-slate-500 space-y-0.5">
            {r.notas.map((n) => <li key={n}>{n}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}

function Lista({ titulo, icone, itens, vazio, mostrarImpacto }: { titulo: string; icone: React.ReactNode; itens: Relatorio["acertos"]; vazio: string; mostrarImpacto?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-700/20 p-3">
      <h4 className="flex items-center gap-2 text-[13px] font-bold text-slate-900 mb-2">{icone} {titulo}</h4>
      {itens.length ? (
        <ol className="space-y-1.5 list-decimal pl-4 text-[12px] text-slate-700">
          {itens.map((a) => (
            <li key={a.texto}>
              {a.texto}
              {mostrarImpacto && a.impacto > 0 && <span className="block text-[10px] font-semibold text-slate-600">Valor envolvido: {fmtBRL(a.impacto)}</span>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-[12px] text-slate-500">{vazio}</p>
      )}
    </div>
  );
}
