import { useState } from "react";
import { ArrowLeft, Check, ChevronRight, CreditCard as CardIcon, Plus } from "lucide-react";
import Dialog from "../shell/Dialog";
import { fmtBRL, fmtPct } from "../../lib/calc";
import { associateInstallment, cardUsage, installmentValue, newCard, unassignedInstallments, upsertCard, type CreditCard } from "../../lib/cards";
import type { MonthData } from "../../lib/types";
import "./cards.css";

type Props = {
  data: MonthData;
  cards: CreditCard[];
  monthLabel: string;
  onSave: (data: MonthData) => Promise<void>;
  onRegister: (cardId: string) => void;
};

// Página "Cartões" da produção web 25/10: cartões cadastrados, cartão que vira (frente e verso),
// limite e uso registrado, fechamento e vencimento informados, pausa local, compras parceladas
// do mês, registro de compra e associação de compras parceladas já existentes.
export default function CardsView({ data, cards, monthLabel, onSave, onRegister }: Props) {
  const [selectedId, setSelectedId] = useState(cards[0]?.id ?? "");
  const [flipped, setFlipped] = useState(false);
  const [editing, setEditing] = useState<CreditCard | null>(null);
  const [associating, setAssociating] = useState(false);
  const [error, setError] = useState("");
  const card = cards.find((c) => c.id === selectedId) ?? cards[0];
  const use = card ? cardUsage(data, card) : null;
  const unassigned = unassignedInstallments(data);

  const guard = async (action: () => Promise<void>) => {
    try { setError(""); await action(); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); }
  };
  const saveCard = async (next: CreditCard) => {
    const list = upsertCard(cards, next);
    await onSave({ ...data, creditCards: list });
    setSelectedId(next.id);
    setEditing(null);
  };

  return (
    <div className="v-card-view">
      <div className="v-page-title">
        <div>
          <span className="v-eyebrow">CONTROLE DE CRÉDITO</span>
          <h1>Seus cartões</h1>
          <p>Organize limites e despesas de {monthLabel.toLowerCase()}.</p>
        </div>
        <button className="v-pill v-primary" onClick={() => setEditing(newCard())}><Plus size={18} />Adicionar cartão</button>
      </div>
      {error && <p role="alert" className="v-error">{error}</p>}
      {cards.length && card && use ? (
        <div className="v-cards-grid">
          <section className="v-card">
            <div className="v-card-tabs" role="group" aria-label="Cartões cadastrados">
              {cards.map((c) => (
                <button key={c.id} aria-pressed={c.id === card.id} onClick={() => { setSelectedId(c.id); setFlipped(false); }}>{c.name}</button>
              ))}
            </div>
            <button
              className={`v-credit-card ${card.color === "gold" ? "gold" : ""} ${card.paused ? "paused" : ""} ${flipped ? "flipped" : ""}`}
              aria-label={`${card.name}. ${flipped ? "Voltar à frente" : "Virar cartão"}`}
              onClick={() => setFlipped(!flipped)}
            >
              <div className="v-credit-front" aria-hidden={flipped}>
                <span>VALORUM <CardIcon size={22} /></span>
                <strong>{card.name}</strong>
                <small>••••   ••••   ••••   {card.last4 || "••••"}</small>
                <span><b>CONTROLE PESSOAL</b><b>{card.paused ? "PAUSADO" : "ATIVO"}</b></span>
              </div>
              <div className="v-credit-back" aria-hidden={!flipped}>
                <div />
                <p>Somente os quatro últimos dígitos são armazenados.</p>
                <small>Dados de controle informados por você</small>
              </div>
            </button>
            <div className="v-credit-details">
              <span>Limite informado<strong>{fmtBRL(card.limit)}</strong></span>
              <span>Uso registrado<strong>{use.usage === null ? "—" : fmtPct(use.usage)}</strong></span>
            </div>
            <div className="v-bar"><i style={{ width: `${use.usage === null ? 0 : Math.min(100, use.usage * 100)}%` }} /></div>
            <div className="v-credit-details">
              <span>Fechamento<strong>Dia {card.closingDay}</strong></span>
              <span>Vencimento<strong>Dia {card.dueDay}</strong></span>
            </div>
            <div className="v-card-actions">
              <button className="v-pill" onClick={() => setEditing(card)}>Editar cartão</button>
              <button className="v-pill" onClick={() => void guard(() => saveCard({ ...card, paused: !card.paused }))}>{card.paused ? "Retomar no painel" : "Pausar no painel"}</button>
            </div>
            <p className="v-subtle">A pausa é uma organização local e não bloqueia o cartão no banco.</p>
          </section>
          <section className="v-card">
            <div className="v-card-top">
              <h2 className="v-card-heading">Compras parceladas</h2>
              <span className="v-muted-chip">{monthLabel}</span>
            </div>
            <p className="v-section-amount">{fmtBRL(use.total)}</p>
            <p className="v-subtle">Parcelas marcadas como pagas: {fmtBRL(use.paid)}</p>
            <div className="v-movement-list">
              {use.rows.map((r) => (
                <div key={r.id}>
                  <span className="v-movement-icon"><CardIcon size={18} /></span>
                  <span><b>{r.item}</b><small>{`${r.parcelasRestantes ?? 1} parcela(s) restante(s) · `}{r.pago ? "Pago" : "Sem confirmação de pagamento"}</small></span>
                  <strong><small className="block">Valor da parcela</small>{fmtBRL(installmentValue(r))}</strong>
                </div>
              ))}
              {!use.rows.length && <p className="v-empty">Associe suas compras parceladas para visualizar o valor da parcela e a quantidade restante.</p>}
            </div>
            <button className="v-pill v-primary" disabled={card.paused} onClick={() => onRegister(card.id)}><Plus size={16} />Registrar compra</button>
            <button className="v-text-button" disabled={!unassigned.length} onClick={() => setAssociating(true)}>Associar compras parceladas <ChevronRight size={16} /></button>
          </section>
        </div>
      ) : (
        <section className="v-card v-empty-state">
          <CardIcon size={38} />
          <h2>Um lugar para seus cartões</h2>
          <p>Cadastre um apelido e associe os lançamentos já existentes. Seus valores continuam na mesma base do mês.</p>
          <button className="v-pill" onClick={() => setEditing(newCard())}>Cadastrar primeiro cartão</button>
        </section>
      )}
      {editing && <CardForm initial={editing} onClose={() => setEditing(null)} onSave={saveCard} />}
      {associating && card && (
        <Dialog title="Associar compras parceladas" onClose={() => setAssociating(false)}>
          <p className="v-subtle">A associação mantém os valores e não cria outra despesa.</p>
          <div className="v-associate-list">
            {unassigned.map((r) => (
              <button key={r.id} onClick={() => void guard(async () => { await onSave(associateInstallment(data, cards, r.id, card.id)); setAssociating(false); })}>
                <span>{r.item}<small>{fmtBRL(installmentValue(r))}</small></span>
                <Check size={18} />
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** Janela "Dados do cartão" (inclusão e edição). */
export function CardForm({ initial, onClose, onSave }: { initial: CreditCard; onClose: () => void; onSave: (card: CreditCard) => Promise<void> }) {
  const [card, setCard] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const patch = (p: Partial<CreditCard>) => setCard({ ...card, ...p });
  return (
    <Dialog title="Dados do cartão" onClose={onClose}>
      <form
        className="v-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try { await onSave(card); }
          catch (err) { setError(err instanceof Error ? err.message : "Não foi possível salvar."); }
          finally { setBusy(false); }
        }}
      >
        <label>Apelido<input required maxLength={100} value={card.name} onChange={(e) => patch({ name: e.target.value })} placeholder="Ex.: cartão principal" /></label>
        <label>Últimos quatro dígitos (opcional)<input inputMode="numeric" pattern="[0-9]{0,4}" maxLength={4} value={card.last4} onChange={(e) => patch({ last4: e.target.value.replace(/\D/g, "") })} /></label>
        <label>Limite (R$)<input required type="number" min={0} step=".01" value={card.limit || ""} onChange={(e) => patch({ limit: Number(e.target.value) })} /></label>
        <div className="v-form-two">
          <label>Dia de fechamento<input required type="number" min={1} max={31} value={card.closingDay} onChange={(e) => patch({ closingDay: Number(e.target.value) })} /></label>
          <label>Dia de vencimento<input required type="number" min={1} max={31} value={card.dueDay} onChange={(e) => patch({ dueDay: Number(e.target.value) })} /></label>
        </div>
        <label>Aparência
          <select value={card.color} onChange={(e) => patch({ color: e.target.value as CreditCard["color"] })}>
            <option value="navy">Azul marinho</option>
            <option value="gold">Dourado</option>
          </select>
        </label>
        {error && <p role="alert" className="v-error">{error}</p>}
        <button className="v-pill v-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar cartão"}</button>
        <button type="button" className="v-text-button" onClick={onClose}><ArrowLeft size={16} />Voltar</button>
      </form>
    </Dialog>
  );
}
