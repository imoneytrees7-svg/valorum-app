import { useState } from "react";
import Dialog from "./shell/Dialog";
import { fmtBRL } from "../lib/calc";
import type { CreditCard } from "../lib/cards";
import type { QuickKind } from "../lib/navigation";

export type QuickEntryInput = { description: string; amount: number; date: string; category: "fixed" | "variable"; cardId?: string; installments?: number };

type Props = {
  kind: QuickKind;
  defaultDate: string;
  cards?: CreditCard[];
  initialCardId?: string;
  /** Aberto pelo botão "Registrar compra" da página Cartões: cartão obrigatório e sem categoria. */
  cardPurchase?: boolean;
  onClose: () => void;
  onSubmit: (input: QuickEntryInput) => Promise<void>;
};

// "Registrar receita" / "Registrar despesa" / "Registrar compra no cartão" da produção 25/10.
export default function QuickEntryDialog({ kind, defaultDate, cards = [], initialCardId, cardPurchase = false, onClose, onSubmit }: Props) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [category, setCategory] = useState<"fixed" | "variable">("variable");
  const [cardId, setCardId] = useState(initialCardId ?? "");
  const [installments, setInstallments] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const withInstallments = kind === "expense" && !!cardId && category === "variable";
  const value = Number(amount) || 0;
  return (
    <Dialog title={kind === "income" ? "Registrar receita" : cardPurchase ? "Registrar compra no cartão" : "Registrar despesa"} onClose={onClose}>
      <form
        className="v-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await onSubmit({
              description,
              amount: Number(amount),
              date,
              category: cardPurchase ? "variable" : category,
              cardId: cardId || undefined,
              installments: cardId && category === "variable" ? installments : 1,
            });
            onClose();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Não foi possível registrar.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>{withInstallments && installments > 1 ? "Valor da parcela mensal (R$)" : "Valor (R$)"}<input type="number" inputMode="decimal" min="0.01" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" /></label>
        <label>Descrição<input required maxLength={160} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={kind === "income" ? "Ex.: salário, prestação de serviço" : "Ex.: mercado, moradia"} /></label>
        <label>Data<input required type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        {kind === "expense" && (
          <>
            {!cardPurchase && !cardId && (
              <label>Categoria
                <select value={category} onChange={(e) => setCategory(e.target.value as "fixed" | "variable")}>
                  <option value="variable">Custo variável</option>
                  <option value="fixed">Custo fixo</option>
                </select>
              </label>
            )}
            {cards.length > 0 && (
              <label>{cardPurchase ? "Cartão" : "Cartão (opcional)"}
                <select required={cardPurchase} value={cardId} onChange={(e) => { setCardId(e.target.value); if (e.target.value) setCategory("variable"); }}>
                  <option value="">Sem cartão</option>
                  {cards.filter((c) => !c.paused || c.id === cardId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            )}
            {withInstallments && (
              <>
                <label>Parcelas restantes, incluindo este mês<input type="number" min={1} max={600} step={1} required value={installments} onChange={(e) => setInstallments(Number(e.target.value))} /></label>
                <p className="v-subtle">
                  {installments > 1 ? `${installments} parcelas de ${fmtBRL(value)} · Total: ${fmtBRL(value * installments)}. ` : ""}
                  O valor será registrado em Previsto, dentro de Compras parceladas, e exibido no cartão. Assim não duplica uma despesa já incluída na fatura. Para pagamentos fora da fatura, preencha Real no mês. A primeira parcela pertence ao mês da data informada.
                </p>
              </>
            )}
          </>
        )}
        {error && <p role="alert" className="v-error">{error}</p>}
        <button className="v-pill v-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar lançamento"}</button>
      </form>
    </Dialog>
  );
}
