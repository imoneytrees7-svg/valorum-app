import { useState, type FormEvent } from "react";
import { fmtBRL } from "../../lib/calc";
import { applyMovement, eventIcs, eventStatus, isoDate, money, portfolio, todayIso, type InvestmentEvent, type PortfolioData } from "../../lib/portfolio";
import { NumberField } from "./fields";

type Props = {
  data: PortfolioData;
  /** "AAAA-MM" do mês selecionado. */
  monthKey: string;
  commit: (data: PortfolioData) => Promise<void>;
  attempt: (action: () => Promise<void>) => Promise<void>;
  newId: () => string;
};

// "Proventos e alertas" (produção 25/10): eventos informados à mão, aviso com antecedência,
// exportação .ics e confirmação do recebimento no caixa. Não há envio de e-mail nem notificação.
export default function EventsPanel({ data, monthKey, commit, attempt, newId }: Props) {
  const [itemId, setItemId] = useState("");
  const [perUnit, setPerUnit] = useState<number | undefined>(0);
  const [eligible, setEligible] = useState<number | undefined>();
  const [paymentDate, setPaymentDate] = useState("");
  const [exDate, setExDate] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [lead, setLead] = useState(3);
  const positions = portfolio(data).positions;
  const variable = positions.filter((p) => p.assetClass === "stock" || p.assetClass === "fii");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void attempt(async () => {
      if (!itemId || perUnit === undefined || !Number.isFinite(perUnit) || perUnit <= 0 || (eligible !== undefined && (!Number.isFinite(eligible) || eligible < 0)) || (paymentDate && !isoDate(paymentDate)) || (exDate && !isoDate(exDate))) throw Error("Revise os dados do provento.");
      const event: InvestmentEvent = { id: newId(), itemId, label: "Provento", perUnit, exDate: exDate || undefined, paymentDate: paymentDate || undefined, eligibleQuantity: eligible, eligibilityConfirmed: confirmed, lead };
      await commit({ ...data, investmentEvents: [...(data.investmentEvents ?? []), event] });
    });
  };
  const download = (event: InvestmentEvent, name: string) => {
    const url = URL.createObjectURL(new Blob([eventIcs(event, name)], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "valorum-provento.ics";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const receive = (event: InvestmentEvent) => void attempt(async () => {
    if (!event.paymentDate?.startsWith(monthKey + "-")) throw Error("O recebimento precisa ser registrado no mês de pagamento.");
    if (event.paymentDate > todayIso()) throw Error("A data prevista ainda é futura. Não confirme como recebido antes de conferir o crédito.");
    await commit(applyMovement(data, { id: "receipt-" + event.id, eventId: event.id, date: event.paymentDate, kind: "income", amount: money(event.perUnit * (event.eligibleQuantity ?? 0)), fees: 0 }));
  });
  return (
    <section className="investment-panel">
      <h2>Proventos e alertas</h2>
      <p>Eventos informados manualmente. O aviso não confirma pagamento. A quantidade elegível deve refletir sua posição na data-com, não a quantidade atual. Não há envio automático de e-mail ou notificação.</p>
      <form onSubmit={submit}>
        <div className="investment-form-grid">
          <label>
            Ativo
            <select required value={itemId} onChange={(e) => setItemId(e.target.value)}>
              <option value="">Selecione</option>
              {variable.map((p) => <option key={p.item.id} value={p.item.id}>{p.item.item}</option>)}
            </select>
          </label>
          <NumberField label="Valor por unidade (R$)" value={perUnit} onChange={setPerUnit} />
          <NumberField optional label="Quantidade elegível na data-com" value={eligible} onChange={setEligible} />
          <label>Data-com<input type="date" value={exDate} onChange={(e) => setExDate(e.target.value)} /></label>
          <label>Pagamento (vazio = a definir)<input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} /></label>
          <label>
            Antecedência
            <select value={lead} onChange={(e) => setLead(Number(e.target.value))}>
              {[1, 3, 7].map((d) => <option key={d} value={d}>{d} dias</option>)}
            </select>
          </label>
        </div>
        <label className="investment-check"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />Conferi a quantidade elegível no extrato da data-com.</label>
        <button>Adicionar evento</button>
      </form>
      <div className="investment-list">
        {data.investmentEvents?.map((event) => {
          const name = positions.find((p) => p.item.id === event.itemId)?.item.item ?? "Ativo";
          return (
            <article key={event.id} className="investment-row">
              <h3>{name} · {event.paymentDate ?? "A definir"}</h3>
              <p>{eventStatus(event, todayIso())} · {event.eligibilityConfirmed && event.eligibleQuantity !== undefined ? fmtBRL(event.perUnit * event.eligibleQuantity) : "Quantidade a confirmar"}</p>
              <div className="investment-actions">
                <button disabled={!event.paymentDate} onClick={() => download(event, name)}>Exportar calendário</button>
                <button disabled={event.received || !event.eligibilityConfirmed || event.eligibleQuantity === undefined} onClick={() => receive(event)}>Confirmar recebimento no caixa</button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
