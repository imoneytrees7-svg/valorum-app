import {projectInstallments} from './lib/installments';
import BrandLogo from './components/BrandLogo';
import { calendarMonth, calendarSlots } from './lib/calendar';
import { createCalendar } from './offline/store';
import { useState } from "react";
import { type MonthData, type MonthRecord, type ChecklistState, defaultDataForMonth, emptyChecklist } from "./lib/types";
import { type BizMonthData, type BizKpis, type BizMonthRecord, emptyBizMonthData, emptyBizKpis } from "./lib/bizTypes";
import Sidebar from "./components/Sidebar";
import MonthView from "./components/MonthView";
import DashboardAnual from "./components/DashboardAnual";

import FinancialForecast from "./components/FinancialForecast";
import BizMonthView from "./components/BizMonthView";
import BizDashboardAnual from "./components/BizDashboardAnual";
import { useOffline } from "./offline/useOffline";
import OfflinePanel from "./offline/OfflinePanel";
type Env = "pessoal" | "empresarial";
export default function App() {
  const state=useOffline();
  const [env,setEnv]=useState<Env>("pessoal");
  const [activeView,setActiveView]=useState("dashboard");
  const [bizActiveView,setBizActiveView]=useState("biz_dashboard");
  const [year,setYear]=useState(2026);
  const [creating,setCreating]=useState(false);
  const slots=calendarSlots(state.entries.map(e=>e.row.month_key));
  const changeYear=(value:number)=>{setYear(value);setActiveView('dashboard');setBizActiveView('biz_dashboard');};
  const addYear=async()=>{setCreating(true);try{await createCalendar(nextYear);await state.refresh();changeYear(nextYear);state.setError('');}catch{state.setError('Não foi possível criar o calendário. Tente novamente.');}finally{setCreating(false);}};
  const find=(table:string,key:string)=>state.entries.find(e=>e.table===table&&e.row.month_key===key)?.row;
  const allMonths:MonthRecord[]=projectInstallments(slots.map(meta=>{const row=find('months',meta.key);return {id:String(row?.id??meta.key),month_key:meta.key,label:meta.label,year:meta.year,active:meta.active,data:{...defaultDataForMonth(meta.key,meta.active),...(row?.data as MonthData??{})}};}));
  const years=[...new Set(allMonths.map(m=>m.year))];
  const nextYear=Math.max(...years)+1;
  const allBizMonths:BizMonthRecord[]=slots.map(meta=>{const row=find('biz_months',meta.key);const k=find('biz_kpis',meta.key);return {id:String(row?.id??meta.key),month_key:meta.key,label:meta.label,year:meta.year,data:{...emptyBizMonthData(),...(row?.data as BizMonthData??{})},kpis:{...emptyBizKpis(),...(k?.kpis as BizKpis??{})}};});
  const checklists=Object.fromEntries(allMonths.map(meta=>[meta.month_key,{...emptyChecklist(meta.month_key),...find('checklist_state',meta.month_key)} as ChecklistState]));
  const months=allMonths.filter(m=>m.year===year);
  const bizMonths=allBizMonths.filter(m=>m.year===year);
  const saving=state.saving>0, bizSaving=saving, bizLoading=false, error='';
  const lastSavedAt=state.entries.length?new Date(Math.max(...state.entries.map(e=>Date.parse(e.changedAt)))).toLocaleTimeString('pt-BR'):null;
  const bizLastSavedAt=lastSavedAt;
  const handleDataChange=(key:string,data:MonthData)=>{const m=allMonths.find(m=>m.month_key===key)!;void state.save('months',{month_key:key,label:m.label,year:m.year,active:m.active,data});};
  const handleChecklistChange=(key:string,c:ChecklistState)=>{void state.save('checklist_state',{month_key:key,paid_self_first:c.paid_self_first,lived_three_steps_below:c.lived_three_steps_below,reinvested_dividends:c.reinvested_dividends});};
  const handleBizDataChange=(key:string,data:BizMonthData)=>{const m=allBizMonths.find(m=>m.month_key===key)!;void state.save('biz_months',{month_key:key,label:m.label,year:m.year,data});};
  const handleBizKpisChange=(key:string,kpis:BizKpis)=>{void state.save('biz_kpis',{month_key:key,kpis});};
  // --- Environment switching ---
  const handleEnvChange = ((newEnv: Env) => {
    setEnv(newEnv);
    if (newEnv === "empresarial") {
      setBizActiveView("biz_dashboard");
    } else {
      setActiveView("dashboard");
    }
  });

  if (!state.ready) return <main className="p-8"><OfflinePanel state={state}/><p>Abrindo dados salvos…</p></main>;

  const activeMonth = months.find((m) => m.month_key === activeView);
  const showAdvisor = env === "pessoal" && activeView !== "dashboard" && activeMonth;

  // Business active month
  const bizMonthKey = bizActiveView.startsWith("biz_") ? bizActiveView.replace("biz_", "") : "";
  const activeBizMonth = bizMonths.find((m) => m.month_key === bizMonthKey);

  return (
    <div className={`valorum-app min-h-screen flex flex-col ${env === "empresarial" ? "bg-slate-100" : "bg-slate-50"}`}>
      <Sidebar
        env={env}
        onEnvChange={handleEnvChange}
        months={months}
        bizMonths={bizMonths}
        activeView={env === "pessoal" ? activeView : bizActiveView}
        onSelect={env === "pessoal" ? setActiveView : setBizActiveView}
      />

      <main className="flex-1 min-w-0">
        <header className="valorum-masthead">
          <div className="valorum-main-brand"><h1><BrandLogo /></h1><p className="valorum-tagline">Clareza para decidir. Disciplina para prosperar.</p></div>
        </header>
        <div className={`mx-auto p-3 md:p-6 ${env === "empresarial" ? "max-w-6xl" : showAdvisor ? "max-w-[1280px]" : "max-w-5xl"}`}>
          <OfflinePanel state={state} />
          <div className="valorum-calendar mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4">
            <label className="text-sm font-semibold">Calendário <select aria-label="Ano do calendário" className="ml-2 rounded border p-2" value={year} onChange={e=>changeYear(Number(e.target.value))}>{years.map(y=><option key={y} value={y}>{y}</option>)}</select></label>
            <button disabled={creating} onClick={()=>void addYear()} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{creating?'Criando…':`+ Criar calendário de ${nextYear}`}</button>
            <p className="w-full text-xs text-slate-500">Consolidado de {year} • {months.length} meses. Meses novos começam sem valores. As parcelas já incluídas nas faturas não são somadas novamente.</p>
          </div>
          {/* Personal environment */}
          {env === "pessoal" && (
            <>
              {error && (
                <div className="mb-4 px-3 py-2 bg-rose-50 border border-rose-200 rounded text-rose-700 text-xs">{error}</div>
              )}
              {activeView === "audit" ? <FinancialForecast key={year} months={months} onSave={handleDataChange}/> : activeView === "dashboard" ? (
                <DashboardAnual months={months} />
              ) : activeMonth ? (
                <div>
                  <div>
                    <MonthView
                      monthLabel={`${activeMonth.label} de ${year}`}
                      onOpenForecast={()=>setActiveView("audit")}
                      monthKey={activeMonth.month_key}
                      previous={allMonths.find(m=>{const a=calendarMonth(activeMonth.month_key),b=calendarMonth(m.month_key);return a&&b&&a.year*12+a.month-1===b.year*12+b.month;})}
                      data={activeMonth.data}
                      checklist={checklists[activeMonth.month_key]}
                      onDataChange={(d) => handleDataChange(activeMonth.month_key, d)}
                      onChecklistChange={(c) => handleChecklistChange(activeMonth.month_key, c)}
                      saving={saving}
                      lastSavedAt={lastSavedAt}
                    />
                  </div>

                </div>
              ) : (
                <div className="text-center py-20 text-slate-400 text-sm">Selecione uma aba.</div>
              )}
            </>
          )}

          {/* Business environment */}
          {env === "empresarial" && (
            <>
              {bizLoading ? (
                <div className="flex items-center justify-center py-20">
                  <div className="text-slate-500 text-sm">Carregando dados empresariais...</div>
                </div>
              ) : bizActiveView === "biz_dashboard" ? (
                <BizDashboardAnual months={bizMonths} />
              ) : activeBizMonth ? (
                <BizMonthView
                  monthLabel={`${activeBizMonth.label} de ${year}`}
                  data={activeBizMonth.data}
                  kpis={activeBizMonth.kpis}
                  onDataChange={(d) => handleBizDataChange(activeBizMonth.month_key, d)}
                  onKpisChange={(k) => handleBizKpisChange(activeBizMonth.month_key, k)}
                  saving={bizSaving}
                  lastSavedAt={bizLastSavedAt}
                />
              ) : (
                <div className="text-center py-20 text-slate-400 text-sm">Selecione um mês.</div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
