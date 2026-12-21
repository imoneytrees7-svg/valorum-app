import { useEffect, useRef, useState, type FormEvent } from "react";
import { fmtBRL, fmtPct } from "../../lib/calc";
import type { B3Transport } from "../../lib/b3";
import {
  INVESTMENT_CLASS_LABELS, PORTFOLIO_SECTIONS, applyMovement, assetClassOf, canCarryOver, carryOverBalance, correctPosition,
  hasRecordedBalance, monthPrefix, monthlyReturn, money, newPosition, portfolio, todayIso, upsertPosition,
  type AssetClass, type InvestmentLine, type MovementKind, type PortfolioData, type PortfolioMonth, type PortfolioSection,
} from "../../lib/portfolio";
import type { MonthData, MonthRecord } from "../../lib/types";
import EventsPanel from "./EventsPanel";
import { Metric, NumberField } from "./fields";
import Planner from "./Planner";
import PositionForm, { type EditablePosition } from "./PositionForm";

type Save = (data: PortfolioData) => Promise<void>;
type Attempt = (action: () => Promise<void>) => Promise<void>;
const newId = () => crypto.randomUUID();
const asPortfolio = (months: MonthRecord[]) => months as unknown as PortfolioMonth[];

/** Resumo "Patrimônio investido" (meses, consolidado e visão geral do módulo). */
export function InvestmentSummary({ data, onOpen }: { data: MonthData; onOpen?: () => void }) {
  const wallet = portfolio(data as PortfolioData);
  return (
    <section className="investment-summary">
      <div className="investment-summary-top">
        <h2>Patrimônio investido</h2>
        <strong>{fmtBRL(wallet.invested)}</strong>
      </div>
      <div className="investment-summary-grid">
        {(Object.entries(wallet.totals) as [AssetClass, number][]).map(([cls, value]) => (
          <div key={cls}><span>{INVESTMENT_CLASS_LABELS[cls]}</span><b>{fmtBRL(value)}</b></div>
        ))}
      </div>
      {onOpen && <button className="min-h-11 rounded-lg border px-3 text-sm font-semibold justify-self-start" onClick={onOpen}>Gerenciar investimentos</button>}
    </section>
  );
}

function PositionList({ rows, total, edit, correct }: { rows: InvestmentLine[]; total: number; edit: (item: EditablePosition) => void; correct: (item: InvestmentLine, action: "zero" | "remove") => void }) {
  return (
    <div className="investment-list">
      {!rows.length && <p>Nenhuma posição nesta classe.</p>}
      {rows.map((row) => {
        const inv = row.investment;
        const date = inv?.priceDate ?? inv?.valuationDate;
        const stale = !!date && Date.now() - new Date(date + "T12:00:00Z").getTime() > 7 * 86400000;
        return (
          <article key={row.id} className="investment-row">
            <div className="investment-row-top">
              <h3>{row.item || "Sem nome"}</h3>
              <div className="investment-actions">
                <button onClick={() => edit({ ...row, investment: { assetClass: assetClassOf(row), ...inv } })}>Editar</button>
                <button onClick={() => correct(row, "zero")}>Zerar saldo</button>
                <button onClick={() => correct(row, "remove")}>Excluir</button>
              </div>
            </div>
            <div className="investment-metrics">
              <Metric label="Valor inicial" value={row.valorInicial === undefined ? "Não informado" : fmtBRL(row.valorInicial)} />
              <Metric label="Valor real" value={fmtBRL(row.real)} />
              <Metric label="Rendimento informado no mês" value={row.rendimentoMensal === undefined ? "Não informado" : fmtBRL(row.rendimentoMensal)} />
              <Metric label="% da carteira" value={fmtPct(total ? row.real / total : 0)} />
            </div>
            {inv && (
              <p>
                Quantidade: {inv.quantity ?? "não informada"} · Custo médio: {inv.averageCost === undefined ? "não informado" : fmtBRL(inv.averageCost)} · Avaliação: {date ?? "sem data"}{stale ? " (desatualizada)" : ""} · {inv.source ?? "Informado pelo usuário"}
                {inv.quantity !== undefined && inv.averageCost !== undefined ? ` · Resultado não realizado: ${fmtBRL(row.real - inv.quantity * inv.averageCost)}` : ""}
                {inv.quantity !== undefined && inv.dividend12m !== undefined ? ` · Proventos anuais estimados: ${fmtBRL(inv.quantity * inv.dividend12m)}` : ""}
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}

function CashPanel({ data, save, attempt }: { data: PortfolioData; save: Save; attempt: Attempt }) {
  const [value, setValue] = useState<number | undefined>(data.investmentCash);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void attempt(async () => {
      if (value === undefined || !Number.isFinite(value) || value < 0) throw Error("Informe um caixa válido.");
      await save({ ...data, investmentCash: money(value) });
    });
  };
  return (
    <section className="investment-panel">
      <h2>Caixa de investimentos</h2>
      <p>Informe apenas o dinheiro reservado para investir. Este saldo não é presumido a partir da sobra mensal e não altera suas receitas ou despesas.</p>
      {data.investmentCash === undefined ? (
        <form onSubmit={submit}>
          <NumberField label="Saldo de abertura (R$)" value={value} onChange={setValue} />
          <button>Registrar abertura</button>
        </form>
      ) : (
        <p>Saldo: <strong>{fmtBRL(data.investmentCash)}</strong>. Use aportes e retiradas para registrar alterações.</p>
      )}
    </section>
  );
}

const MOVEMENT_LABELS: Record<MovementKind, string> = { deposit: "Aporte", withdraw: "Retirada", buy: "Compra", sell: "Venda", income: "Provento recebido" };

function MovementsPanel({ data, monthKey, save, attempt }: { data: PortfolioData; monthKey: string; save: Save; attempt: Attempt }) {
  const [kind, setKind] = useState<MovementKind>("deposit");
  const [itemId, setItemId] = useState("");
  const [amount, setAmount] = useState<number | undefined>(0);
  const [quantity, setQuantity] = useState<number | undefined>(0);
  const [price, setPrice] = useState<number | undefined>(0);
  const [fees, setFees] = useState<number | undefined>(0);
  const [date, setDate] = useState(monthKey + "-01");
  const trade = kind === "buy" || kind === "sell";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void attempt(async () => {
      if (!date.startsWith(monthKey + "-")) throw Error("A data precisa pertencer ao mês selecionado.");
      await save(applyMovement(data, { id: newId(), date, kind, itemId, quantity, price, amount: trade ? money((quantity ?? 0) * (price ?? 0)) : amount ?? 0, fees: fees ?? 0 }));
      setAmount(0);
      setQuantity(0);
    });
  };
  return (
    <section className="investment-panel">
      <h2>Movimentações</h2>
      <p>Compras e vendas transferem recursos entre caixa reservado e posição. Aportes externos entram uma única vez. Este lançamento não altera suas despesas de consumo.</p>
      <form onSubmit={submit}>
        <div className="investment-form-grid">
          <label>
            Tipo
            <select value={kind} onChange={(e) => setKind(e.target.value as MovementKind)}>
              <option value="deposit">Aporte externo</option>
              <option value="withdraw">Retirada</option>
              <option value="buy">Compra</option>
              <option value="sell">Venda</option>
            </select>
          </label>
          <label>Data<input required type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          {trade ? (
            <>
              <label>
                Posição
                <select required value={itemId} onChange={(e) => setItemId(e.target.value)}>
                  <option value="">Selecione</option>
                  {portfolio(data).positions.filter((p) => p.assetClass === "stock" || p.assetClass === "fii").map((p) => <option key={p.item.id} value={p.item.id}>{p.item.item}</option>)}
                </select>
              </label>
              <NumberField label="Quantidade" value={quantity} onChange={setQuantity} />
              <NumberField label="Preço unitário" value={price} onChange={setPrice} />
            </>
          ) : (
            <NumberField label="Valor (R$)" value={amount} onChange={setAmount} />
          )}
          <NumberField label="Custos da operação (R$)" value={fees} onChange={setFees} />
        </div>
        <button>Registrar movimentação</button>
      </form>
      <ul className="investment-movements">
        {data.investmentMovements?.slice().reverse().map((m) => (
          <li key={m.id}>{m.date} · {MOVEMENT_LABELS[m.kind]} · {fmtBRL(m.amount)} · Custos: {fmtBRL(m.fees)}</li>
        ))}
      </ul>
    </section>
  );
}

function WealthEvolution({ months }: { months: PortfolioMonth[] }) {
  const recorded = months.filter((m) => hasRecordedBalance(m.data));
  const max = Math.max(1, ...recorded.map((m) => portfolio(m.data).invested));
  return (
    <figure aria-label="Evolução dos saldos de investimentos registrados" className="investment-evolution">
      <figcaption>Evolução patrimonial registrada</figcaption>
      {recorded.map((m) => {
        const invested = portfolio(m.data).invested;
        return (
          <div key={m.month_key} className="investment-evolution-row">
            <span>{m.label.slice(0, 3)} / {m.year}</span>
            <div><i style={{ width: `${Math.max(0, (invested / max) * 100)}%` }} /></div>
            <span>{fmtBRL(invested)}</span>
          </div>
        );
      })}
    </figure>
  );
}

type Props = {
  months: MonthRecord[];
  initialMonth?: string;
  onSave: (key: string, data: MonthData) => Promise<void>;
  busy: boolean;
  conflict: boolean;
  /** Transporte da consulta B3 (testes usam um servidor falso). */
  b3?: B3Transport;
};

// Módulo Patrimônio da produção 25/10 ("VALORUM / PATRIMÔNIO"): uma carteira por mês, na mesma
// base do consolidado mensal, com as sete seções da produção.
export default function Patrimonio({ months: records, initialMonth, onSave, busy, conflict, b3 }: Props) {
  const months = asPortfolio(records);
  const [selected, setSelected] = useState(() => initialMonth ?? months.filter((m) => monthPrefix(m.month_key) <= todayIso().slice(0, 7)).slice(-1)[0]?.month_key ?? months[0]?.month_key);
  const [section, setSection] = useState<PortfolioSection>("Visão geral");
  const [editing, setEditing] = useState<EditablePosition | null>(null);
  const [correction, setCorrection] = useState<{ item: InvestmentLine; action: "zero" | "remove" } | null>(null);
  const [message, setMessage] = useState("");
  const saving = useRef(false);
  const correctionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!correction) return;
    correctionRef.current?.scrollIntoView({ block: "center" });
    correctionRef.current?.querySelector<HTMLButtonElement>("button:last-child")?.focus();
  }, [correction]);
  const month = months.find((m) => m.month_key === selected) ?? months[0];
  if (!month) return null;
  const data = month.data;
  const wallet = portfolio(data);
  const prefix = monthPrefix(month.month_key);

  // Uma gravação por vez; recusa com conflito de sincronização pendente.
  const save: Save = async (next) => {
    if (saving.current) throw Error("Aguarde a gravação anterior.");
    if (conflict) throw Error("Resolva o conflito de sincronização antes de editar investimentos.");
    saving.current = true;
    try {
      await onSave(month.month_key, next);
      setMessage("Salvo neste dispositivo. A sincronização segue o status do painel.");
    } finally {
      saving.current = false;
    }
  };
  const attempt: Attempt = async (action) => {
    try { await action(); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Não foi possível salvar."); }
  };
  const askCorrection = (item: InvestmentLine, action: "zero" | "remove") => { setEditing(null); setCorrection({ item, action }); };
  const classOfSection: AssetClass = section === "Ações" ? "stock" : section === "FIIs" ? "fii" : section === "Renda fixa" ? "fixed" : "unclassified";

  return (
    <div className="investments">
      <header>
        <p className="investment-eyebrow">VALORUM / PATRIMÔNIO</p>
        <h1>Investimentos</h1>
        <p className="investment-subtle">Uma carteira, a mesma base do seu consolidado mensal.</p>
      </header>
      <div className="investment-toolbar">
        <label>
          Mês de referência
          <select value={month.month_key} onChange={(e) => { setSelected(e.target.value); setEditing(null); setCorrection(null); setMessage(""); }}>
            {months.map((m) => <option key={m.month_key} value={m.month_key}>{m.label} / {m.year}</option>)}
          </select>
        </label>
        <span className="investment-subtle">Saldos históricos não são recalculados por cotações de outros meses.</span>
      </div>
      <nav aria-label="Seções de investimentos" className="investment-tabs">
        {PORTFOLIO_SECTIONS.map((s) => <button key={s} aria-pressed={section === s} onClick={() => { setSection(s); setEditing(null); setCorrection(null); }}>{s}</button>)}
      </nav>
      {message && <p role="status" className="investment-message">{message}</p>}
      {conflict && <p role="alert">Edição bloqueada: existe um conflito de sincronização. Resolva-o no painel antes de continuar.</p>}
      <fieldset disabled={busy || conflict} className="investment-fieldset">
        {section === "Visão geral" && (
          <>
            <InvestmentSummary data={data} />
            <div className="investment-metrics">
              <Metric label="Caixa reservado aos investimentos" value={wallet.cash === null ? "Não informado" : fmtBRL(wallet.cash)} />
              <Metric label="Investimentos + caixa reservado" value={wallet.cash === null ? "Informe o caixa" : fmtBRL(wallet.total)} />
              <Metric label="Proventos anuais estimados (dados informados)" value={fmtBRL(wallet.annualIncome)} />
              <Metric label="DY ponderado da renda variável" value={wallet.dy === null ? "Dados insuficientes" : fmtPct(wallet.dy)} />
            </div>
            <p className="investment-subtle">Estimativa coberta por {fmtBRL(wallet.incomeCoveredValue)} em posições. Proventos anuais ÷ 12: {fmtBRL(wallet.monthlyIncome)}, uma média teórica, não um pagamento mensal garantido. Renda fixa não entra no DY.</p>
            {canCarryOver(data) && (
              <button onClick={() => void attempt(() => save(carryOverBalance(months, month.month_key, data)))}>Transportar o último saldo anterior para este mês</button>
            )}
            <CashPanel key={"cash-" + month.month_key} data={data} save={save} attempt={attempt} />
            <section className="investment-panel">
              <h2>Valores anteriores — A classificar</h2>
              <p>Os registros anteriores continuam com os mesmos IDs e valores. Classifique a própria linha; não recrie o mesmo saldo em outra posição. Quantidades e custos desconhecidos permanecem em branco.</p>
              <PositionList rows={wallet.positions.filter((p) => p.assetClass === "unclassified").map((p) => p.item)} total={wallet.invested} correct={askCorrection} edit={(item) => { setCorrection(null); setEditing(item); }} />
              <button onClick={() => setEditing(newPosition("unclassified", newId()) as EditablePosition)}>Adicionar saldo a classificar</button>
            </section>
            <MovementsPanel key={"operations-" + month.month_key} data={data} monthKey={prefix} save={save} attempt={attempt} />
          </>
        )}
        {(section === "Ações" || section === "FIIs" || section === "Renda fixa") && (
          <section className="investment-panel">
            <div className="investment-row-top">
              <h2>{section}</h2>
              <button onClick={() => setEditing(newPosition(classOfSection, newId()) as EditablePosition)}>+ Cadastrar investimento</button>
            </div>
            <p>{classOfSection === "fixed" ? "Informe o saldo e a data do extrato da instituição. Não estimamos CDI, IPCA, impostos ou valor de resgate." : "Informe posições que você já possui sem debitar novamente o caixa. Para compras e vendas, use Movimentações na visão geral."}</p>
            <PositionList rows={wallet.positions.filter((p) => p.assetClass === classOfSection).map((p) => p.item)} total={wallet.invested} correct={askCorrection} edit={(item) => { setCorrection(null); setEditing({ ...item, investment: { ...item.investment, assetClass: classOfSection } }); }} />
          </section>
        )}
        {correction && (
          <section ref={correctionRef} className="investment-panel" aria-label="Confirmar correção de saldo">
            <h2>{correction.action === "zero" ? "Zerar saldo" : "Excluir posição"} — {correction.item.item}</h2>
            <p>Correção em {month.label} / {month.year}. {correction.action === "zero" ? "O saldo e a quantidade ficarão em zero." : "A posição será retirada deste mês."} Isso não registra venda nem transfere dinheiro para o caixa. Os outros meses e o histórico de edições são preservados.</p>
            <div className="investment-actions">
              <button type="button" onClick={() => void attempt(async () => { await save(correctPosition(data, correction.item.id, correction.action)); setCorrection(null); setEditing(null); })}>{correction.action === "zero" ? "Confirmar zerar saldo" : "Confirmar exclusão"}</button>
              <button type="button" onClick={() => setCorrection(null)}>Cancelar correção</button>
            </div>
          </section>
        )}
        {editing && (
          <PositionForm key={editing.id} initial={editing} b3={b3} onCancel={() => setEditing(null)} onSave={(item) => void attempt(async () => { await save({ ...upsertPosition(data, item, item.investment.assetClass), investmentOpeningRecorded: false }); setEditing(null); })} />
        )}
        {section === "Evolução patrimonial" && (
          <section className="investment-panel">
            <h2>Saldos mensais registrados</h2>
            <p>Valor inicial → Valor real → Rendimento → % da carteira. A diferença entre saldos não é tratada automaticamente como rendimento. Os meses sem registro não representam saldo zero.</p>
            <WealthEvolution months={months} />
            <div className="investment-list">
              {months.filter((m) => hasRecordedBalance(m.data)).map((m) => {
                const w = portfolio(m.data);
                const result = monthlyReturn(m.data);
                const part = (v: number) => fmtPct(w.invested ? v / w.invested : 0);
                return (
                  <article key={m.month_key} className="investment-row">
                    <h3>{m.label} / {m.year}</h3>
                    <div className="investment-metrics">
                      <Metric label="Valor inicial informado" value={m.data.investmentOpeningRecorded ? fmtBRL(w.positions.reduce((s, p) => s + (p.item.valorInicial ?? 0), 0)) : "Não apurável"} />
                      <Metric label="Valor real" value={fmtBRL(w.invested)} />
                      <Metric label="Rendimento apurado" value={result === null ? "Não apurável" : fmtBRL(result)} />
                      <Metric label="Composição" value={`Ações ${part(w.totals.stock)} · FIIs ${part(w.totals.fii)} · RF ${part(w.totals.fixed)}`} />
                    </div>
                  </article>
                );
              })}
            </div>
            <label className="investment-check">
              <input type="checkbox" checked={!!data.investmentOpeningRecorded} onChange={(e) => void attempt(() => save({ ...data, investmentOpeningRecorded: e.target.checked }))} />
              Confirmo que os valores iniciais e todas as compras, vendas e distribuições deste mês estão completos.
            </label>
            <p>Sem essa confirmação, o rendimento permanece “Não apurável”. Ajustes manuais de posição devem ser reconciliados antes de confirmar.</p>
          </section>
        )}
        {section === "Planejador" && <Planner key={month.month_key} months={months} reference={month} />}
        {section === "Proventos e alertas" && <EventsPanel key={"events-" + month.month_key} data={data} monthKey={prefix} commit={save} attempt={attempt} newId={newId} />}
      </fieldset>
    </div>
  );
}
