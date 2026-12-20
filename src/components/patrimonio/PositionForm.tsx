import { useState, type FormEvent } from "react";
import { fmtBRL } from "../../lib/calc";
import type { B3Transport } from "../../lib/b3";
import { INVESTMENT_CLASS_LABELS, TICKER_CATALOGUE, money, type AssetClass, type Investment, type InvestmentLine } from "../../lib/portfolio";
import { NumberField } from "./fields";
import { useB3 } from "./useB3";

export type EditablePosition = InvestmentLine & { investment: Investment };
type Props = { initial: EditablePosition; onSave: (item: EditablePosition) => void; onCancel: () => void; b3?: B3Transport };

const brDate = (iso: string) => iso.split("-").reverse().join("/");

// "Cadastro da posição" (produção 25/10). Ações/FIIs: saldo = quantidade × cotação, com consulta B3
// da última data-com. Renda fixa: saldo informado do extrato. A classificar: só o saldo atual.
export default function PositionForm({ initial, onSave, onCancel, b3 }: Props) {
  const [item, setItem] = useState(initial);
  const [error, setError] = useState("");
  const inv = item.investment;
  const fixed = inv.assetClass === "fixed";
  const unclassified = inv.assetClass === "unclassified";
  const variable = !fixed && !unclassified;
  const lookup = useB3(inv.ticker, inv.assetClass, b3);
  const patch = (p: Partial<Investment>) => setItem({ ...item, investment: { ...inv, ...p } });
  const changeTicker = (raw: string) => {
    const ticker = raw.trim().toUpperCase();
    const known = TICKER_CATALOGUE.find(([t]) => t === ticker);
    // Trocar o ticker descarta proventos informados para o ticker anterior.
    patch({ ticker, ...(known ? { assetClass: known[1] } : {}), ...(ticker !== inv.ticker ? { dividend12m: undefined, dividendDate: undefined } : {}) });
  };
  const computed = inv.quantity !== undefined && inv.price !== undefined && Number.isFinite(inv.quantity) && Number.isFinite(inv.price) ? money(inv.quantity * inv.price) : null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (variable && computed === null) {
      setError("Informe a quantidade e a cotação para calcular o saldo.");
      return;
    }
    onSave({
      ...item,
      real: variable && computed !== null ? computed : item.real,
      // Saldo "a classificar" alterado à mão: quantidade passa a ser desconhecida (ou zero, se zerado).
      ...(unclassified && item.real !== initial.real ? { investment: { ...inv, quantity: item.real === 0 ? 0 : undefined } } : {}),
    });
  };
  return (
    <form className="investment-panel" onSubmit={submit}>
      <h2>Cadastro da posição</h2>
      <div className="investment-form-grid">
        <label>Nome / descrição<input required maxLength={120} value={item.item} onChange={(e) => setItem({ ...item, item: e.target.value })} /></label>
        <label>
          Classe
          <select value={inv.assetClass} onChange={(e) => patch({ assetClass: e.target.value as AssetClass })}>
            {Object.entries(INVESTMENT_CLASS_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        {variable && (
          <>
            <label>
              Ticker
              <input maxLength={12} list="investment-catalogue" value={inv.ticker ?? ""} onChange={(e) => changeTicker(e.target.value)} />
              <datalist id="investment-catalogue">
                {TICKER_CATALOGUE.filter(([, cls]) => cls === inv.assetClass).map(([t]) => <option key={t} value={t} />)}
              </datalist>
            </label>
            <NumberField optional label="Quantidade" value={inv.quantity} onChange={(v) => patch({ quantity: v })} />
            <NumberField optional label="Custo médio (R$)" value={inv.averageCost} onChange={(v) => patch({ averageCost: v })} />
            <NumberField optional label="Cotação (R$)" value={inv.price} onChange={(v) => patch({ price: v })} />
            <label>Data da cotação<input required={inv.price !== undefined} type="date" value={inv.priceDate ?? ""} onChange={(e) => patch({ priceDate: e.target.value })} /></label>
            <label>Data de aquisição<input type="date" value={inv.openingDate ?? ""} onChange={(e) => patch({ openingDate: e.target.value })} /></label>
          </>
        )}
        {unclassified && <NumberField label="Saldo atual (R$)" value={item.real} onChange={(v) => setItem({ ...item, real: v ?? 0 })} />}
        {fixed && (
          <>
            <label>Instituição / emissor<input value={inv.issuer ?? ""} onChange={(e) => patch({ issuer: e.target.value })} /></label>
            <label>
              Produto
              <select value={inv.product ?? ""} onChange={(e) => patch({ product: e.target.value })}>
                <option value="">Selecione</option>
                {["CDB", "LCI", "LCA", "Tesouro", "Outro"].map((p) => <option key={p}>{p}</option>)}
              </select>
            </label>
            <label>
              Indexador
              <select value={inv.indexer ?? ""} onChange={(e) => patch({ indexer: e.target.value })}>
                <option value="">Não informado</option>
                {["Prefixado (% ao ano)", "CDI (% do CDI)", "IPCA + (% ao ano)"].map((p) => <option key={p}>{p}</option>)}
              </select>
            </label>
            <NumberField optional label="Taxa contratada (unidade do indexador)" value={inv.rate} onChange={(v) => patch({ rate: v })} />
            <label>Vencimento<input type="date" value={inv.maturity ?? ""} onChange={(e) => patch({ maturity: e.target.value })} /></label>
            <label>Liquidez / carência<input value={inv.liquidity ?? ""} onChange={(e) => patch({ liquidity: e.target.value })} /></label>
            <label>Data do saldo informado<input required type="date" value={inv.valuationDate ?? ""} onChange={(e) => patch({ valuationDate: e.target.value })} /></label>
            <label>Data de aquisição<input type="date" value={inv.openingDate ?? ""} onChange={(e) => patch({ openingDate: e.target.value })} /></label>
            <NumberField label="Saldo real informado (R$)" value={item.real} onChange={(v) => setItem({ ...item, real: v ?? 0 })} />
          </>
        )}
      </div>
      {variable && (
        <div className="investment-computed">
          <span>Valor da posição</span>
          <output aria-label="Valor calculado da posição">{fmtBRL(computed === null ? item.real : computed)}</output>
        </div>
      )}
      {variable && inv.ticker && (
        <p role="status" className="investment-b3">
          {lookup.loading
            ? "Consultando datas de proventos na B3…"
            : lookup.data
              ? `B3 · Última data-base (data-com): ${lookup.data.latestDataCom ? brDate(lookup.data.latestDataCom) : "não informada"} · Consulta: ${new Date(lookup.data.fetchedAt).toLocaleString("pt-BR")}${lookup.error ? " · Não foi possível renovar a consulta." : ""}`
              : lookup.error ?? "Selecione Ações ou FIIs para consultar a B3."}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="investment-actions">
        <button type="submit">Salvar posição</button>
        <button type="button" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}
