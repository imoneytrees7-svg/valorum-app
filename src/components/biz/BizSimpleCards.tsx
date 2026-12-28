import { Wallet, TrendingUp, TrendingDown, Scale, HeartPulse } from "lucide-react";
import type { BizSimples } from "../../lib/bizCalc";
import { fmtBRL, fmtNum } from "../../lib/bizCalc";

// Resumo do modo simples: quatro números e a reserva para os custos fixos.
function Card({ label, value, icon, accent, nota, destaque }: { label: string; value: string; icon: React.ReactNode; accent: string; nota: string; destaque?: string }) {
  return (
    <div className="bg-white rounded-lg border border-slate-700/20 p-3.5 flex flex-col gap-1.5 shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">{label}</span>
        <span className={`${accent} rounded-md p-1`}>{icon}</span>
      </div>
      <span className={`text-lg font-bold tabular-nums ${destaque ?? "text-slate-900"}`}>{value}</span>
      <span className="text-[10px] text-slate-500">{nota}</span>
    </div>
  );
}

const faixa = {
  critica: { texto: "Reserva baixa: menos de 2 meses de custos fixos", cor: "text-rose-600", barra: "bg-rose-500", caixa: "bg-rose-50 border-rose-200" },
  atencao: { texto: "Atenção: reserva entre 2 e 4 meses de custos fixos", cor: "text-amber-600", barra: "bg-amber-500", caixa: "bg-amber-50 border-amber-200" },
  saudavel: { texto: "Reserva confortável: 4 meses ou mais de custos fixos", cor: "text-emerald-700", barra: "bg-emerald-600", caixa: "bg-emerald-50 border-emerald-200" },
};

export default function BizSimpleCards({ s }: { s: BizSimples }) {
  const f = s.reserva ? faixa[s.reserva] : null;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Card label="Dinheiro disponível" value={fmtBRL(s.caixa)} icon={<Wallet className="h-4 w-4 text-slate-100" />} accent="bg-slate-800" nota="Soma das contas e do caixa" />
        <Card label="A receber" value={fmtBRL(s.receberAberto)} icon={<TrendingUp className="h-4 w-4 text-emerald-100" />} accent="bg-emerald-700" nota={s.receber7 > 0 ? `${fmtBRL(s.receber7)} em até 7 dias` : "Ainda não recebido"} />
        <Card label="A pagar" value={fmtBRL(s.pagarAberto)} icon={<TrendingDown className="h-4 w-4 text-blue-100" />} accent="bg-blue-800" nota={s.pagar7 > 0 ? `${fmtBRL(s.pagar7)} em até 7 dias` : "Ainda não pago"} />
        <Card label="Previsão de caixa" value={fmtBRL(s.previsao)} icon={<Scale className="h-4 w-4 text-slate-100" />} accent={s.previsao >= 0 ? "bg-emerald-700" : "bg-rose-600"} destaque={s.previsao >= 0 ? "text-slate-900" : "text-rose-600"} nota="Disponível + a receber − a pagar" />
      </div>
      <div className={`rounded-lg border p-3.5 shadow-xs flex flex-col sm:flex-row sm:items-center gap-3 ${f ? f.caixa : "bg-white border-slate-700/20"}`}>
        <div className="flex items-center gap-2 min-w-[12rem]">
          <HeartPulse className={`h-4 w-4 ${f ? f.cor : "text-slate-400"}`} />
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600">Reserva para custos fixos</span>
            <span className="text-base font-bold tabular-nums text-slate-900">{s.mesesReserva === null ? "—" : `${fmtNum(s.mesesReserva, 1)} meses`}</span>
          </div>
        </div>
        <div className="flex-1">
          {s.mesesReserva === null ? (
            <p className="text-[11px] text-slate-500">Informe os custos fixos do mês para ver quantos meses o dinheiro disponível cobre.</p>
          ) : (
            <>
              <div className="h-2 bg-white/70 rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${f!.barra}`} style={{ width: `${Math.min((s.mesesReserva / 6) * 100, 100)}%` }} />
              </div>
              <p className={`text-[11px] mt-1.5 font-medium ${f!.cor}`}>{f!.texto} ({fmtBRL(s.custosFixos)} por mês).</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
