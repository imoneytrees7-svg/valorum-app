import AdvisorChat from './AdvisorChat';
import FinancialHealth from './FinancialHealth';
import type { MonthData, ChecklistState, MonthRecord } from "../lib/types";
import { computeSummary } from "../lib/calc";
import SummaryCards from "./SummaryCards";
import BudgetBlock from "./BudgetBlock";
import Checklist from "./Checklist";
import { InvestmentSummary } from "./patrimonio/Patrimonio";
import MonthPieChart from "./MonthPieChart";
import type { CreditCard } from "../lib/cards";
import AnaliseAnual from "./AnaliseAnual";
import type { Relatorio } from "../lib/analiseAnual";

interface Props {
  onOpenForecast: () => void;
  onOpenInvestments?: () => void;
  monthLabel: string;
  monthKey: string;
  previous?: MonthRecord;
  data: MonthData;
  checklist: ChecklistState;
  onDataChange: (data: MonthData) => void;
  onChecklistChange: (c: ChecklistState) => void;
  saving: boolean;
  lastSavedAt: string | null;
  cards?: CreditCard[];
  analiseAno?: () => Relatorio;
}

export default function MonthView({
  onOpenForecast,
  onOpenInvestments,
  monthLabel,
  monthKey,
  previous,
  data,
  checklist,
  onDataChange,
  onChecklistChange,
  saving,
  lastSavedAt,
  cards = [],
  analiseAno,
}: Props) {
  const summary = computeSummary(data);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">{monthLabel}</h1>
          <p className="text-[11px] text-slate-500">
            Preenchimento manual · células brancas = manual · células cinzas = fórmulas
          </p>
        </div>
        <div className="text-right">
          {saving ? (
            <span className="text-[10px] text-blue-600 font-semibold animate-pulse">Salvando...</span>
          ) : lastSavedAt ? (
            <span className="text-[10px] text-slate-400">Salvo às {lastSavedAt}</span>
          ) : (
            <span className="text-[10px] text-slate-300">Não salvo</span>
          )}
        </div>
      </div>

      {analiseAno && <AnaliseAnual relatorio={analiseAno} />}

      <SummaryCards summary={summary} monthLabel={monthLabel} />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.65fr)_minmax(340px,1fr)] gap-4 items-start">
        <div className="min-w-0 space-y-4">
          <BudgetBlock
            title="Bloco de Entradas"
            accent="blue"
            items={data.entradas}
            onChange={(items) => onDataChange({ ...data, entradas: items })}
          />
          <div className="space-y-4">
            <BudgetBlock
              title="Custos Fixos / Essenciais"
              accent="amber"
              items={data.saidasFixos}
              onChange={(items) => onDataChange({ ...data, saidasFixos: items })}
              showPago
            />
            <BudgetBlock
              title="Custos Variáveis / Estilo de Vida"
              accent="orange"
              items={data.saidasVariaveis}
              onChange={(items) => onDataChange({ ...data, saidasVariaveis: items })}
              showPago
            />
            <p className="text-xs text-slate-500 px-2">Espelhamento automático: 5 parcelas neste mês geram 4, 3, 2 e 1 nos próximos meses. O mês atual está incluído na contagem. Alterar uma cópia ajusta a projeção a partir daquele mês; remover encerra as cópias seguintes. Parcelas já incluídas na fatura: use Previsto e Parcelas restantes para consulta; mantenha Real em zero para não contar duas vezes. Use Real apenas para pagamentos fora da fatura.</p>
            {/* T-0022 F4: não gravar aqui a lista de cartões; ela é herdada do mês anterior e ficaria presa neste mês. */}
            <BudgetBlock
              title="Compras parceladas"
              accent="rose"
              items={data.parcelamentos}
              onChange={(items) => onDataChange({ ...data, parcelamentos: items, stoppedInstallments:[...new Set([...(data.stoppedInstallments??[]),...data.parcelamentos.filter(old=>old.installmentGenerated&&!items.some(i=>i.id===old.id)).map(old=>old.installmentSeries!)])] })}
              showParcelas
              showPago
              cards={cards}
            />
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          <Checklist state={checklist} onChange={onChecklistChange} />
          {/* Produção 25/10: os saldos de investimento saíram do mês e são editados no Patrimônio. */}
          <InvestmentSummary data={data} onOpen={onOpenInvestments} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
        <MonthPieChart summary={summary} monthLabel={monthLabel} />
        <FinancialHealth data={data} monthKey={monthKey} previous={previous} />
        <AdvisorChat key={monthKey} onOpenForecast={onOpenForecast} currentBudget={{monthLabel,data,summary,checklist}} />
      </div>
    </div>
  );
}
