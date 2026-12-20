import { useState } from "react";
import Dialog from "./shell/Dialog";
import type { QuickKind } from "../lib/navigation";

export type QuickEntryInput = { description: string; amount: number; date: string; category: "fixed" | "variable" };

// "Registrar receita" / "Registrar despesa" da produção 25/10. Os campos de cartão e
// parcelas da produção entram com o módulo Cartões (T-0016).
export default function QuickEntryDialog({ kind, defaultDate, onClose, onSubmit }: { kind: QuickKind; defaultDate: string; onClose: () => void; onSubmit: (input: QuickEntryInput) => Promise<void> }) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [category, setCategory] = useState<"fixed" | "variable">("variable");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog title={kind === "income" ? "Registrar receita" : "Registrar despesa"} onClose={onClose}>
      <form
        className="v-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await onSubmit({ description, amount: Number(amount), date, category });
            onClose();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Não foi possível registrar.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>Valor (R$)<input type="number" inputMode="decimal" min="0.01" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" /></label>
        <label>Descrição<input required maxLength={160} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={kind === "income" ? "Ex.: salário, prestação de serviço" : "Ex.: mercado, moradia"} /></label>
        <label>Data<input required type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        {kind === "expense" && (
          <label>Categoria
            <select value={category} onChange={(e) => setCategory(e.target.value as "fixed" | "variable")}>
              <option value="variable">Custo variável</option>
              <option value="fixed">Custo fixo</option>
            </select>
          </label>
        )}
        {error && <p role="alert" className="v-error">{error}</p>}
        <button className="v-pill v-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar lançamento"}</button>
      </form>
    </Dialog>
  );
}
