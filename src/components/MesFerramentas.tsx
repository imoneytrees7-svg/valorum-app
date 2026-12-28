// Barra do mês (T-0059, D-028): importar extrato (CSV/OFX), exportar planilha (CSV) e imprimir ou salvar em PDF.
// Tudo acontece no aparelho. A importação mostra uma prévia e só grava depois de "Importar".
import { useState } from "react";
import { Download, FileUp, Printer } from "lucide-react";
import Dialog from "./shell/Dialog";
import { aplicarNoMes, decodificar, doMes, lerExtrato, semRepetidas, type Transacao } from "../lib/extrato";
import { nomeArquivo } from "../lib/exportar";
import { exportarTexto, podeImprimir } from "../mobile/platform";
import type { MonthData } from "../lib/types";
import { fmtBRL } from "../lib/bizCalc";

type Props = {
  titulo: string; // "Dezembro de 2026"
  csv: () => string;
  arquivo: string; // base do nome do arquivo exportado
  importar?: { monthKey: string; data: MonthData; onAplicar: (d: MonthData) => Promise<void> };
  bloqueado?: string; // motivo para não importar (ex.: dados de exemplo)
};

export default function MesFerramentas({ titulo, csv, arquivo, importar, bloqueado }: Props) {
  const [aberto, setAberto] = useState(false);
  const [lidas, setLidas] = useState<{ lista: Transacao[]; fora: number; ignoradas: number; repetidas: number; nome: string } | null>(null);
  const [erro, setErro] = useState("");
  const [gravando, setGravando] = useState(false);
  const [fora, setFora] = useState<Set<number>>(new Set()); // itens desmarcados na prévia

  const fechar = () => { setAberto(false); setLidas(null); setErro(""); setFora(new Set()); };
  const alternar = (i: number) => setFora((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const escolhidas = lidas ? lidas.lista.filter((_, i) => !fora.has(i)) : [];
  const ler = async (f: File | undefined) => {
    setErro(""); setLidas(null); setFora(new Set());
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { setErro("O arquivo passa de 5 MB. Exporte do banco só o período do mês."); return; }
    const texto = decodificar(await f.arrayBuffer());
    const r = lerExtrato(f.name, texto);
    const m = doMes(r.transacoes, importar!.monthKey);
    if (!r.transacoes.length) { setErro("Não encontramos lançamentos nesse arquivo. Use o extrato em CSV ou OFX exportado pelo banco."); return; }
    const s = semRepetidas(importar!.data, m.doMes);
    setLidas({ lista: s.novas, fora: m.foraDoMes, ignoradas: r.ignoradas, repetidas: s.repetidas, nome: f.name });
  };
  const confirmar = async () => {
    if (!lidas || !importar) return;
    setGravando(true);
    try { await importar.onAplicar(aplicarNoMes(importar.data, escolhidas)); fechar(); }
    catch (e) { setErro((e as Error).message || "Não foi possível importar. Tente novamente."); }
    finally { setGravando(false); }
  };

  const botao = "inline-flex items-center gap-1.5 rounded-md border border-slate-700/20 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  return (
    <div className="v-mes-ferramentas flex flex-wrap gap-2 mb-3" aria-label={`Ferramentas de ${titulo}`} role="group">
      {importar && (
        <button className={botao} disabled={!!bloqueado} title={bloqueado} onClick={() => setAberto(true)}><FileUp className="h-3.5 w-3.5" aria-hidden="true" />Importar extrato</button>
      )}
      <button className={botao} onClick={() => void exportarTexto(nomeArquivo("valorum " + arquivo) + ".csv", csv()).catch(() => setErro("Não foi possível exportar. Tente novamente."))}><Download className="h-3.5 w-3.5" aria-hidden="true" />Exportar planilha (CSV)</button>
      {podeImprimir() && <button className={botao} onClick={() => window.print()}><Printer className="h-3.5 w-3.5" aria-hidden="true" />Imprimir ou salvar em PDF</button>}
      {erro && !aberto && <p role="alert" className="w-full text-[12px] text-red-700">{erro}</p>}

      {aberto && importar && (
        <Dialog title={`Importar extrato · ${titulo}`} onClose={fechar}>
          <p className="text-sm">Escolha o extrato do banco em <b>CSV</b> ou <b>OFX</b>. O arquivo é lido neste aparelho. Entram só os lançamentos de {titulo}: entradas vão para Entradas e saídas para Custos variáveis. Depois você pode mover ou apagar qualquer item.</p>
          <input type="file" accept=".csv,.ofx,.txt,text/csv" className="mt-3 block w-full text-sm" onChange={(e) => { void ler(e.target.files?.[0]); e.target.value = ""; }} aria-label="Arquivo do extrato" />
          {erro && <p role="alert" className="mt-3 text-sm text-red-700">{erro}</p>}
          {lidas && (
            <div className="mt-3">
              <p className="text-sm"><b>{lidas.lista.length}</b> lançamento(s) de {titulo}. Desmarque o que não quiser importar.
                {lidas.fora > 0 && ` ${lidas.fora} de outros meses ficam de fora.`}
                {lidas.repetidas > 0 && ` ${lidas.repetidas} já estavam no mês e não entram de novo.`}
                {lidas.ignoradas > 0 && ` ${lidas.ignoradas} linha(s) ficaram de fora (saldo ou linha que não deu para ler).`}</p>
              {lidas.lista.length > 0 && (
                <ul className="mt-2 max-h-56 overflow-auto divide-y divide-slate-200 text-[12px] border border-slate-200 rounded">
                  {lidas.lista.map((t, i) => (
                    <li key={i} className="flex justify-between gap-3 px-2 py-1.5">
                      <label className="flex min-w-0 items-center gap-2"><input type="checkbox" checked={!fora.has(i)} onChange={() => alternar(i)} /><span className="min-w-0 truncate">{t.data.split("-").reverse().join("/")} · {t.descricao}</span></label>
                      <span className={"shrink-0 tabular-nums " + (t.valor < 0 ? "text-red-700" : "text-emerald-700")}>{t.valor < 0 ? "−" : "+"}{fmtBRL(Math.abs(t.valor))}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="v-command-results">
                <button disabled={!escolhidas.length || gravando} onClick={() => void confirmar()}>{gravando ? "Importando…" : `Importar ${escolhidas.length} lançamento(s)`}</button>
                <button onClick={fechar}>Cancelar</button>
              </div>
            </div>
          )}
        </Dialog>
      )}
    </div>
  );
}
