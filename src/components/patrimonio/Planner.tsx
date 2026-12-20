import { useState } from "react";
import { fmtBRL } from "../../lib/calc";
import { allocationRow, portfolio, requiredWealth, simulatePlan, type PortfolioData } from "../../lib/portfolio";
import { Metric, NumberField } from "./fields";

// "Planejador de renda e aportes" (produção 25/10): simulação independente, não grava nada.
export default function Planner({ data }: { data: PortfolioData }) {
  const wallet = portfolio(data);
  const [goal, setGoal] = useState<number | undefined>(2000);
  const [contribution, setContribution] = useState<number | undefined>(1500);
  const [cash, setCash] = useState<number | undefined>(30000);
  const [minDy, setMinDy] = useState<number | undefined>(8);
  const [period, setPeriod] = useState(12);
  const [reinvest, setReinvest] = useState(true);
  const valid = [goal, contribution, cash, minDy].every((v) => v !== undefined && Number.isFinite(v) && v >= 0);
  const last = (valid && wallet.incomeComplete ? simulatePlan(wallet.variableValue, wallet.annualIncome, contribution!, period, reinvest) : null)?.slice(-1)[0];
  const needed = valid ? requiredWealth(goal!, wallet.dy) : null;
  const variable = wallet.positions.filter((p) => p.assetClass === "stock" || p.assetClass === "fii");
  const share = valid && variable.length ? cash! / variable.length : 0;
  return (
    <section className="investment-panel">
      <h2>Planejador de renda e aportes</h2>
      <p>Simulação independente. Não registra compras ou movimentações reais. Preços e proventos constantes; reinvestimento ideal fracionado ao fim do mês; renda fixa excluída da projeção de dividendos.</p>
      <div className="investment-form-grid">
        <NumberField label="Meta de renda mensal (R$)" value={goal} onChange={setGoal} />
        <NumberField label="Aporte mensal pretendido (R$)" value={contribution} onChange={setContribution} />
        <NumberField label="Caixa para alocação simulada (R$)" value={cash} onChange={setCash} />
        <NumberField label="DY mínimo de referência (%)" value={minDy} onChange={setMinDy} />
        <label>
          Período
          <select value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
            {[12, 24, 60].map((m) => <option key={m} value={m}>{m} meses</option>)}
          </select>
        </label>
        <label>
          Reinvestimento
          <select value={String(reinvest)} onChange={(e) => setReinvest(e.target.value === "true")}>
            <option value="true">Com reinvestimento</option>
            <option value="false">Sem reinvestimento</option>
          </select>
        </label>
      </div>
      <div className="investment-metrics">
        <Metric label="Patrimônio necessário (DY informado)" value={needed === null ? "Não calculável" : fmtBRL(needed)} />
        <Metric label="Posição ao final" value={last ? fmtBRL(last.position) : "Dados insuficientes"} />
        <Metric label="Proventos mantidos em caixa" value={last ? fmtBRL(last.cash) : "Dados insuficientes"} />
        <Metric label="Renda mensal teórica ao final" value={last && wallet.dy !== null ? fmtBRL((last.position * wallet.dy) / 12) : "Dados insuficientes"} />
      </div>
      <p>Alocação de referência igual entre as {variable.length} posições de ações/FIIs cadastradas. O caixa simulado é usado somente na tabela abaixo, não é somado à projeção da carteira atual.</p>
      <div className="investment-list">
        {variable.map(({ item }) => {
          const row = allocationRow(item.investment, share, minDy ?? 0);
          return (
            <div key={item.id} className="investment-row">
              <h3>{item.item}</h3>
              <p>
                Quantidade a comprar: {row.quantity ?? "não calculável"} · Custo: {row.cost !== null ? fmtBRL(row.cost) : "—"} · Sobra: {row.leftover !== null ? fmtBRL(row.leftover) : "—"} · Preço de referência por DY: {row.referencePrice === null ? "não calculável" : fmtBRL(row.referencePrice)}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
