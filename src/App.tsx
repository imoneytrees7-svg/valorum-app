import { useEffect, useRef, useState } from "react";
import { ArrowRight, Bell, Check, Copy, Eye, EyeOff, LockKeyhole, Moon, Plus, RefreshCw, Search, Settings2, ShieldCheck, Sun, X } from "lucide-react";
import { salvarTema, temaSalvo, type Tema } from "./lib/tema";
import { projectInstallments } from "./lib/installments";
import { calendarSlots, calendarMonth } from "./lib/calendar";
import { setMaskedValues } from "./lib/calc";
import {
  BUSINESS_SECTIONS, PERSONAL_SECTIONS, addQuickEntry, buildNotifications, defaultEntryDate, greeting, hashForView, monthForDate,
  monthIndex, monthSummaryText, referenceMonth, removeQuickEntry, routeFromHash, searchTargets, sectionOf,
  type QuickBlock, type QuickKind, type Section,
} from "./lib/navigation";
import { createCalendar } from "./offline/store";
import { type MonthData, type MonthRecord, type ChecklistState, defaultDataForMonth, emptyChecklist } from "./lib/types";
import { type BizMonthData, type BizKpis, type BizMonthRecord, emptyBizMonthData, emptyBizKpis } from "./lib/bizTypes";
import MonthView from "./components/MonthView";
import DashboardAnual from "./components/DashboardAnual";
import FinancialForecast from "./components/FinancialForecast";
import BizMonthView from "./components/BizMonthView";
import BizDashboardAnual from "./components/BizDashboardAnual";
import Overview from "./components/Overview";
import Patrimonio from "./components/patrimonio/Patrimonio";
import { validatePortfolioData, type PortfolioData } from "./lib/portfolio";
import QuickEntryDialog, { type QuickEntryInput } from "./components/QuickEntryDialog";
import CardsView from "./components/cards/CardsView";
import { cardsForMonth, isActiveCard, validateCards } from "./lib/cards";
import Dialog from "./components/shell/Dialog";
import MainNav from "./components/shell/MainNav";
import AppLoader from "./components/shell/AppLoader";
import { useOffline } from "./offline/useOffline";
import OfflinePanel from "./offline/OfflinePanel";
import { account } from "./auth/vault";
import { analisarAnoPessoal, analisarAnoEmpresarial } from "./lib/analiseAnual";
import { ambienteLiberado, LINK_PLANOS_EMPRESARIAL, type Subscription } from "./lib/entitlements";
import { comExemplo, contaSemLancamentos } from "./lib/exemplo";
import { csvDoMes, csvDoMesEmpresa } from "./lib/exportar";
import MesFerramentas from "./components/MesFerramentas";
import { openExternal } from "./mobile/platform";

type Env = "pessoal" | "empresarial";
type Modal = null | "actions" | "data" | "search" | "notifications" | "plano-empresarial";
type Props = { username?: string; onLock?: () => void; onSecurity?: () => void; onAdmin?: () => void };

// Todas as seções da produção já existem nesta base: Patrimônio (T-0015) e Cartões (T-0016).
const AVAILABLE_SECTIONS = new Set<Section>(["overview", "months", "investments", "cards", "audit"]);
const available = (_view: string) => true;

// Casca da produção web (25/10): cabeçalho com saudação, seções principais, busca, notificações,
// ocultar valores, barra de contexto (ano, mês de referência, ambiente), avisos, trilho de meses,
// rodapé de sincronização, janelas (mais ações, dados, busca, notificações) e lançamento rápido.
export default function App({ username, onLock, onSecurity, onAdmin }: Props = {}) {
  const state = useOffline();
  const user = account();
  const [envEscolhido, setEnv] = useState<Env>("pessoal");
  // T-0058 (D-028): regra de acesso por plano. Desligada (COBRANCA_LIGADA = false): todos veem os dois ambientes.
  // A assinatura ainda não tem origem; quando a cobrança for ligada, virá da tabela de assinaturas.
  const assinatura: Subscription | null = null;
  const podeEmpresarial = ambienteLiberado(assinatura, "business");
  // Sem o plano Empresarial, nada da aba Empresarial é desenhado, mesmo que ela tenha sido escolhida antes.
  const env: Env = envEscolhido === "empresarial" && !podeEmpresarial ? "pessoal" : envEscolhido;
  const [view, setView] = useState("overview");
  const [bizView, setBizView] = useState("biz_dashboard");
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [selected, setSelected] = useState("");
  const [creating, setCreating] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [query, setQuery] = useState("");
  const [register, setRegister] = useState<QuickKind | null>(null);
  const [registerCard, setRegisterCard] = useState<string>();
  const [toast, setToast] = useState("");
  const [undo, setUndo] = useState<{ key: string; block: QuickBlock; id: string } | null>(null);
  const [masked, setMasked] = useState(() => {
    const value = sessionStorage.getItem("valorum-hide-" + user.user_id) === "true";
    setMaskedValues(value);
    return value;
  });
  const [read, setRead] = useState<string[]>([]);
  // Mês aberto no Patrimônio (a produção abre no mês de referência ou no mês de onde veio).
  const [investMonth, setInvestMonth] = useState<string>();
  // T-0059 (D-028): dados de exemplo só na tela; enquanto ligado, nada é gravado nem sincronizado.
  const [exemplo, setExemplo] = useState(false);
  const chaveBoasVindas = "valorum-boas-vindas-" + user.user_id;
  const [boasVindasFechada, setBoasVindasFechada] = useState(() => { try { return localStorage.getItem(chaveBoasVindas) === "ok"; } catch { return false; } });
  const AVISO_EXEMPLO = "Você está vendo dados de exemplo: nada é salvo. Saia do exemplo para registrar os seus.";
  // Guarda única: enquanto o exemplo estiver ligado, nenhuma gravação sai (pessoal, empresarial, calendário, dados).
  const noExemplo = () => { if (exemplo) { setToast(AVISO_EXEMPLO); return true; } return false; };
  const sairDoExemplo = () => { setExemplo(false); if (state.error === AVISO_EXEMPLO) state.setError(""); };
  const fecharBoasVindas = () => { try { localStorage.setItem(chaveBoasVindas, "ok"); } catch { /* vale nesta visita */ } setBoasVindasFechada(true); sairDoExemplo(); };

  const slots = calendarSlots(state.entries.map((e) => e.row.month_key));
  const find = (table: string, key: string) => state.entries.find((e) => e.table === table && e.row.month_key === key)?.row;
  const mesesReais: MonthRecord[] = projectInstallments(slots.map((meta) => {
    const row = find("months", meta.key);
    return { id: String(row?.id ?? meta.key), month_key: meta.key, label: meta.label, year: meta.year, active: meta.active, data: { ...defaultDataForMonth(meta.key, meta.active), ...((row?.data as MonthData) ?? {}) } };
  }));
  const contaZerada = contaSemLancamentos(mesesReais);
  const allMonths: MonthRecord[] = exemplo ? comExemplo(mesesReais) : mesesReais;
  const allMonthsRef = useRef(allMonths);
  allMonthsRef.current = allMonths;
  const years = [...new Set(allMonths.map((m) => m.year))];
  const nextYear = Math.max(...years) + 1;
  const months = allMonths.filter((m) => m.year === year);
  const now = new Date();
  const reference = referenceMonth(months, allMonths, selected, year, now);
  const allBizMonths: BizMonthRecord[] = slots.map((meta) => {
    const row = find("biz_months", meta.key);
    const kpis = find("biz_kpis", meta.key);
    return { id: String(row?.id ?? meta.key), month_key: meta.key, label: meta.label, year: meta.year, data: { ...emptyBizMonthData(), ...((row?.data as BizMonthData) ?? {}) }, kpis: { ...emptyBizKpis(), ...((kpis?.kpis as BizKpis) ?? {}) } };
  });
  const bizMonths = allBizMonths.filter((m) => m.year === year);
  const checklists = Object.fromEntries(allMonths.map((m) => [m.month_key, { ...emptyChecklist(m.month_key), ...find("checklist_state", m.month_key) } as ChecklistState]));
  const saving = state.saving > 0;
  const lastSavedAt = state.entries.length ? new Date(Math.max(...state.entries.map((e) => Date.parse(e.changedAt)))).toLocaleTimeString("pt-BR") : null;

  // Grava um mês pessoal recusando conflito pendente e falha de gravação (mensagens da produção).
  // draft: edição direta na tela (cada tecla) aparece antes de gravar; os formulários passam false e esperam a gravação.
  const saveMonth = async (key: string, data: MonthData, draft = true) => {
    if (exemplo) throw Error(AVISO_EXEMPLO);
    const month = allMonths.find((m) => m.month_key === key);
    if (!month) throw Error("Crie o calendário deste mês antes de salvar.");
    if (data.creditCards !== undefined) validateCards(data.creditCards);
    if (state.entries.some((e) => e.table === "months" && e.row.month_key === key && e.conflict !== undefined)) throw Error("Resolva o conflito deste mês em Dados e sincronização.");
    validatePortfolioData(data as PortfolioData);
    if (!(await state.save("months", { month_key: key, label: month.label, year: month.year, active: month.active, data }, draft))) throw Error("A alteração não foi salva. Confira o painel de dados.");
  };
  const handleDataChange = (key: string, data: MonthData) => { saveMonth(key, data).catch((e: Error) => state.setError(e.message)); };
  const handleChecklistChange = (key: string, c: ChecklistState) => { if (noExemplo()) return; void state.save("checklist_state", { month_key: key, paid_self_first: c.paid_self_first, lived_three_steps_below: c.lived_three_steps_below, reinvested_dividends: c.reinvested_dividends }); };
  const handleBizDataChange = (key: string, data: BizMonthData) => { if (noExemplo()) return; const m = allBizMonths.find((x) => x.month_key === key)!; void state.save("biz_months", { month_key: key, label: m.label, year: m.year, data }); };
  const handleBizKpisChange = (key: string, kpis: BizKpis) => { if (noExemplo()) return; void state.save("biz_kpis", { month_key: key, kpis }); };

  const changeYear = (value: number) => { setYear(value); setSelected(""); setView("dashboard"); setBizView("biz_dashboard"); };
  const addYear = async () => {
    if (noExemplo()) return;
    setCreating(true);
    try { await createCalendar(nextYear); await state.refresh(); changeYear(nextYear); state.setError(""); }
    catch { state.setError("Não foi possível criar o calendário. Tente novamente."); }
    finally { setCreating(false); }
  };
  const openMonth = (key: string) => { setSelected(key); setView(key); setBizView("biz_" + key); };
  // Navegação central: seções, chaves de mês e "dashboard" (consolidado). Atualiza o hash como a produção.
  const open = (target: string) => {
    const month = monthIndex(target) ? allMonths.find((m) => m.month_key === target) : undefined;
    let destination = target;
    if (month) { setYear(month.year); openMonth(target); }
    else if (target === "months" || !available(target)) {
      destination = reference?.month_key ?? "dashboard";
      if (reference) openMonth(reference.month_key);
    } else {
      if (target === "investments") setInvestMonth(reference?.month_key);
      setView(target);
    }
    window.history.replaceState(null, "", "#" + hashForView(destination));
    setModal(null);
  };

  useEffect(() => {
    if (!state.ready) return;
    const apply = () => {
      const route = routeFromHash(window.location.hash);
      if (!route || !available(route.view)) return;
      if (route.month) {
        const month = allMonthsRef.current.find((m) => m.month_key === route.month);
        if (!month) return;
        setYear(month.year); setSelected(route.month); setView(route.month);
      } else setView(route.view);
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, [state.ready]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName ?? "";
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(tag))) {
        e.preventDefault(); setModal("search"); setQuery("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // Botão voltar do Android (useNative dispara valorum:back): fecha a janela aberta ou volta à visão geral.
  const backRef = useRef<() => void>(() => {});
  backRef.current = () => {
    if (register) { setRegister(null); setRegisterCard(undefined); }
    else if (modal) setModal(null);
    else { setView("overview"); setBizView("biz_dashboard"); window.history.replaceState(null, "", "#dashboard"); window.scrollTo({ top: 0 }); }
  };
  useEffect(() => {
    const back = () => backRef.current();
    window.addEventListener("valorum:back", back);
    return () => window.removeEventListener("valorum:back", back);
  }, []);

  // Sem calendário no ano atual (ex.: virada de ano sem criar o calendário), abre o ano mais recente existente.
  const yearSignature = years.join(",");
  useEffect(() => {
    if (state.ready && years.length && !years.includes(year)) setYear(years[years.length - 1]);
  }, [state.ready, yearSignature, year]);

  const [tema, setTema] = useState<Tema>(temaSalvo);
  const toggleTema = () => { const next: Tema = tema === "escuro" ? "claro" : "escuro"; salvarTema(next); setTema(next); };
  const toggleMask = () => { const next = !masked; setMaskedValues(next); setMasked(next); sessionStorage.setItem("valorum-hide-" + user.user_id, String(next)); };

  if (!state.ready || !reference) return <AppLoader label={state.error || undefined} error={!!state.error} />;

  const section = sectionOf(view);
  const activeMonth = months.find((m) => m.month_key === view);
  const activeBizMonth = bizMonths.find((m) => "biz_" + m.month_key === bizView);
  const notices = buildNotifications(state.online, state.entries, reference);
  const unread = notices.filter((n) => !read.includes(n.id)).length;
  const results = searchTargets(allMonths, query, available);
  const hasConflict = state.entries.some((e) => e.conflict !== undefined);
  // T-0022 F5: o aviso de versão antiga na nuvem fica enquanto a pendência existir, mesmo que um salvamento limpe state.error.
  const warnings = [...new Set([state.error, state.rollback?.message ?? ""])].filter(Boolean);
  if (!warnings.length && hasConflict) warnings.push("Existem alterações em outro dispositivo para revisar.");
  const navItems = (env === "pessoal" ? PERSONAL_SECTIONS : BUSINESS_SECTIONS).filter(([id]) => AVAILABLE_SECTIONS.has(id));
  const displayName = username ?? user.username ?? undefined;
  // Cartões vigentes no mês de referência (lista do mês ou a anterior mais recente), como na produção.
  const cards = cardsForMonth(allMonths, reference.month_key);
  const closeRegister = () => { setRegister(null); setRegisterCard(undefined); };

  const submitQuick = async (input: QuickEntryInput) => {
    const target = monthForDate(allMonths, input.date);
    if (!target) throw Error("Crie o calendário do mês escolhido antes de registrar.");
    // T-0022 F2: vale o cartão do mês da data da compra, que pode ter lista diferente da do mês de referência.
    // A lista não é gravada aqui: gravá-la trocaria limites, pausas e cartões novos daquele mês.
    if (input.cardId) {
      const targetCards = cardsForMonth(allMonths, target.month_key);
      if (!isActiveCard(targetCards, input.cardId)) {
        const name = [...targetCards, ...cards].find((c) => c.id === input.cardId)?.name ?? "escolhido";
        const reason = targetCards.some((c) => c.id === input.cardId) ? "está pausado" : "não está cadastrado";
        throw Error(`O cartão "${name}" ${reason} em ${target.label} de ${target.year}. Nada foi registrado: escolha outra data ou outro cartão.`);
      }
    }
    const result = addQuickEntry(target.data, { ...input, id: crypto.randomUUID(), kind: register! });
    await saveMonth(target.month_key, result.data, false);
    setUndo({ key: target.month_key, block: result.block, id: result.id });
    setToast(register === "income" ? "Receita registrada." : "Despesa registrada.");
  };
  const undoQuick = async () => {
    if (!undo) return;
    try {
      // Parte do que está na tela (inclui edições ainda em gravação), para não desfazer o que veio depois.
      const entry = state.entries.find((e) => e.table === "months" && e.row.month_key === undo.key);
      if (!entry || entry.conflict !== undefined) throw Error("Revise o registro no mês antes de desfazer.");
      await saveMonth(undo.key, removeQuickEntry(entry.row.data as MonthData, undo.block, undo.id));
      setUndo(null);
      setToast("Lançamento desfeito.");
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Não foi possível desfazer.");
    }
  };
  const copySummary = () => {
    const done = () => { setToast("Resumo copiado."); setUndo(null); setModal(null); };
    const fail = () => { setToast("Não foi possível copiar. Verifique a permissão do navegador."); setUndo(null); };
    if (!navigator.clipboard) return fail();
    navigator.clipboard.writeText(monthSummaryText(reference)).then(done, fail);
  };

  return (
    <div className={`valorum-app v-app ${masked ? "v-private" : ""}`}>
      <div className="v-sheet">
        <header className="v-header">
          <button className="v-brand" onClick={() => open("overview")} aria-label="Valorum — Visão geral">
            <span className="v-brand-mark"><img src="/brand/symbol.svg" alt="Símbolo Valorum" width="1344" height="888" /></span>
            <span>
              <b>VALORUM {!state.online && <em>Offline</em>}</b>
              <strong>{greeting(now)}, {displayName ?? "bem-vindo"}.</strong>
            </span>
          </button>
          <MainNav items={navItems} active={section} onSelect={(s) => open(s)} />
          <div className="v-header-tools">
            <button className="v-icon" aria-label="Buscar na Valorum" title="Buscar (Ctrl+K)" onClick={() => { setModal("search"); setQuery(""); }}><Search size={20} /></button>
            <button className="v-bell" aria-label={`Notificações: ${unread} não lidas`} onClick={() => setModal("notifications")}><Bell size={19} />{unread > 0 && <b>{unread}</b>}</button>
            <button className="v-icon" aria-label={tema === "escuro" ? "Usar tema claro" : "Usar tema escuro"} title={tema === "escuro" ? "Tema claro" : "Tema escuro"} onClick={toggleTema}>{tema === "escuro" ? <Sun size={19} /> : <Moon size={19} />}</button>
            <button className="v-icon" aria-label={masked ? "Mostrar valores" : "Ocultar valores"} onClick={toggleMask}>{masked ? <EyeOff size={19} /> : <Eye size={19} />}</button>
            <button className="v-lock" aria-label="Sair e bloquear" onClick={onLock ?? (() => location.reload())}><LockKeyhole size={16} /><span>Sair e bloquear</span></button>
          </div>
        </header>
        <div className="v-context-bar">
          <div className="v-context-left">
            <label>Ano<select aria-label="Ano do calendário" value={year} onChange={(e) => changeYear(Number(e.target.value))}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
            <label>Mês de referência<select aria-label="Mês de referência" value={reference.month_key} onChange={(e) => { setSelected(e.target.value); if (section === "months") openMonth(e.target.value); }}>{months.map((m) => <option key={m.month_key} value={m.month_key}>{m.label}</option>)}</select></label>
            <div className="v-context-env">
              <button aria-pressed={env === "pessoal"} onClick={() => setEnv("pessoal")}>Pessoal</button>
              <button aria-pressed={env === "empresarial"} aria-label={podeEmpresarial ? undefined : "Empresarial, disponível no plano Empresarial"} onClick={() => (podeEmpresarial ? setEnv("empresarial") : setModal("plano-empresarial"))}>{!podeEmpresarial && <LockKeyhole size={13} aria-hidden="true" />}Empresarial</button>
            </div>
          </div>
          <div className="v-context-actions">
            <button disabled={creating || exemplo} title={exemplo ? AVISO_EXEMPLO : undefined} onClick={() => void addYear()}><Plus size={15} />{creating ? "Criando…" : `Criar calendário de ${nextYear}`}</button>
            <button onClick={() => setModal("data")}><Settings2 size={15} />Dados e sincronização</button>
            {onSecurity && <button onClick={onSecurity}><ShieldCheck size={15} />Segurança</button>}
            {onAdmin && <button onClick={onAdmin}>Convites e cadastros</button>}
          </div>
        </div>
        {env === "pessoal" && (exemplo || (contaZerada && !boasVindasFechada)) && (
          <div className="v-onboarding" role="region" aria-label={exemplo ? "Dados de exemplo" : "Primeiros passos"}>
            {exemplo ? (
              <>
                <p><b>Você está vendo dados de exemplo.</b> Os valores são fictícios e nada é salvo. Seus dados continuam como estavam.</p>
                <div><button className="v-pill" onClick={sairDoExemplo}>Sair do exemplo</button></div>
              </>
            ) : (
              <>
                <div>
                  <b>Comece em 3 passos</b>
                  <ol>
                    <li>Abra o mês e registre o que você recebe.</li>
                    <li>Lance os custos fixos, como aluguel e contas.</li>
                    <li>Cadastre seus cartões e as compras parceladas.</li>
                  </ol>
                </div>
                <div>
                  <button className="v-pill" onClick={() => open("months")}>Abrir o mês <ArrowRight size={16} /></button>
                  <button className="v-pill" onClick={() => setExemplo(true)}>Explorar com dados de exemplo</button>
                  <button className="v-link" onClick={fecharBoasVindas}>Dispensar</button>
                </div>
              </>
            )}
          </div>
        )}
        {warnings.length > 0 && (
          <div role="alert" className="v-warning">
            <span>{warnings.join(" ")}</span>
            <button onClick={() => setModal("data")}>Revisar</button>
          </div>
        )}
        {section === "months" && (
          <div className="v-month-rail" aria-label="Meses do ano">
            {months.map((m) => (
              <button key={m.month_key} aria-pressed={(env === "pessoal" ? view : bizView) === (env === "pessoal" ? m.month_key : "biz_" + m.month_key)} onClick={() => openMonth(m.month_key)}>{m.label}</button>
            ))}
            <button aria-pressed={view === "dashboard"} onClick={() => { setView("dashboard"); setBizView("biz_dashboard"); }}>Consolidado dos meses</button>
          </div>
        )}
        <main className="v-content" key={env + "-" + section}>
          {env === "pessoal" ? (
            view === "overview" ? (
              <Overview month={reference} months={allMonths} username={displayName ?? ""} state={state} masked={masked} onMask={toggleMask} onOpen={open} onRegister={setRegister} onMore={() => setModal("actions")} />
            ) : view === "investments" ? (
              <Patrimonio key={investMonth ?? reference.month_key} months={allMonths} initialMonth={investMonth ?? reference.month_key} busy={saving} conflict={state.entries.some((e) => e.table === "months" && e.conflict !== undefined)} onSave={(key, d) => saveMonth(key, d, false)} />
            ) : view === "cards" ? (
              <CardsView key={reference.month_key} data={reference.data} cards={cards} monthLabel={reference.label} onSave={(d) => saveMonth(reference.month_key, d, false)} onRegister={(id) => { setRegisterCard(id); setRegister("expense"); }} />
            ) : view === "audit" ? (
              <FinancialForecast key={year} months={months} onSave={handleDataChange} />
            ) : view === "dashboard" ? (
              <DashboardAnual months={months} onOpenInvestments={() => open("investments")} />
            ) : activeMonth ? (
              <>
              <MesFerramentas
                titulo={`${activeMonth.label} de ${year}`}
                arquivo={`${activeMonth.label} de ${year}`}
                csv={() => csvDoMes(`${activeMonth.label} de ${year}`, activeMonth.data)}
                importar={{ monthKey: activeMonth.month_key, data: activeMonth.data, onAplicar: (d) => saveMonth(activeMonth.month_key, d, false) }}
                bloqueado={exemplo ? "Saia dos dados de exemplo para importar" : undefined}
              />
              <MonthView
                monthLabel={`${activeMonth.label} de ${year}`}
                onOpenForecast={() => open("audit")}
                onOpenInvestments={() => { setInvestMonth(activeMonth.month_key); setView("investments"); }}
                monthKey={activeMonth.month_key}
                previous={allMonths.find((m) => monthIndex(m.month_key) === monthIndex(activeMonth.month_key) - 1)}
                data={activeMonth.data}
                checklist={checklists[activeMonth.month_key]}
                onDataChange={(d) => handleDataChange(activeMonth.month_key, d)}
                onChecklistChange={(c) => handleChecklistChange(activeMonth.month_key, c)}
                saving={saving}
                lastSavedAt={lastSavedAt}
                cards={cards}
                analiseAno={calendarMonth(activeMonth.month_key)?.month === 12 ? () => analisarAnoPessoal(months, year) : undefined}
              />
              </>
            ) : null
          ) : section === "months" && activeBizMonth ? (
            <>
            <MesFerramentas
              titulo={`${activeBizMonth.label} de ${year}`}
              arquivo={`${activeBizMonth.label} de ${year} empresa`}
              csv={() => csvDoMesEmpresa(`${activeBizMonth.label} de ${year}`, activeBizMonth.data)}
            />
            <BizMonthView
              monthLabel={`${activeBizMonth.label} de ${year}`}
              data={activeBizMonth.data}
              kpis={activeBizMonth.kpis}
              onDataChange={(d) => handleBizDataChange(activeBizMonth.month_key, d)}
              onKpisChange={(k) => handleBizKpisChange(activeBizMonth.month_key, k)}
              saving={saving}
              lastSavedAt={lastSavedAt}
              analiseAno={calendarMonth(activeBizMonth.month_key)?.month === 12 ? () => analisarAnoEmpresarial(bizMonths, year) : undefined}
            />
            </>
          ) : (
            <div>
              <div className="v-page-title">
                <div>
                  <span className="v-eyebrow">AMBIENTE EMPRESARIAL</span>
                  <h1>Clareza para o seu negócio</h1>
                  <p>Contas, fluxo de caixa e indicadores em uma visão integrada.</p>
                </div>
                <button className="v-pill" onClick={() => open("months")}>Abrir mês <ArrowRight size={16} /></button>
              </div>
              <BizDashboardAnual months={bizMonths} />
            </div>
          )}
        </main>
        <footer className="v-footer">
          <span>VALORUM <i /> Gestão financeira e patrimonial</span>
          <button onClick={() => setModal("data")}>
            <ShieldCheck size={14} />
            {state.syncing ? "Sincronizando…" : state.online ? (state.entries.some((e) => e.dirty) ? "Alterações aguardando sincronização" : "Dados salvos neste dispositivo") : "Offline · cópia local criptografada"}
          </button>
        </footer>
      </div>
      {modal === "plano-empresarial" && (
        <Dialog title="Ambiente Empresarial" onClose={() => setModal(null)}>
          <p>O ambiente Empresarial faz parte do plano Empresarial, que inclui também o ambiente Pessoal.</p>
          <p>Para usar o Empresarial, é preciso um plano Empresarial ativo.</p>
          <div className="v-command-results">
            <button onClick={() => void openExternal(LINK_PLANOS_EMPRESARIAL).catch(() => undefined)}>Ver os planos <ArrowRight size={17} /></button>
            <button onClick={() => setModal(null)}>Continuar no Pessoal <X size={17} /></button>
          </div>
        </Dialog>
      )}
      {modal === "actions" && (
        <Dialog title="Mais ações" onClose={() => setModal(null)}>
          <div className="v-command-results">
            <button disabled={!state.online || state.syncing} onClick={() => { void state.sync(); setModal(null); }}>Sincronizar agora <RefreshCw size={17} /></button>
            <button onClick={() => setModal("data")}>Backup e histórico <Settings2 size={17} /></button>
            <button onClick={copySummary}>Copiar resumo do mês <Copy size={17} /></button>
            <button onClick={() => { setQuery(""); setModal("search"); }}>Buscar na Valorum <Search size={17} /></button>
          </div>
        </Dialog>
      )}
      {modal === "data" && <Dialog title="Dados e sincronização" onClose={() => setModal(null)}>{exemplo ? <p>{AVISO_EXEMPLO}</p> : <OfflinePanel state={state} />}</Dialog>}
      {modal === "search" && (
        <Dialog title="Buscar na Valorum" onClose={() => setModal(null)}>
          <div className="v-command-input">
            <Search size={20} />
            <input
              aria-label="Buscar páginas e lançamentos"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Busque uma página, mês ou lançamento…"
              onKeyDown={(e) => {
                if (e.key === "Enter" && results[0]) { e.preventDefault(); open(results[0].view); }
                if (e.key === "ArrowDown") { e.preventDefault(); document.querySelector<HTMLButtonElement>(".v-command-results button")?.focus(); }
              }}
            />
          </div>
          <div
            className="v-command-results"
            onKeyDown={(e) => {
              if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
              e.preventDefault();
              const buttons = Array.from(e.currentTarget.querySelectorAll("button"));
              const index = buttons.indexOf(e.target as HTMLButtonElement);
              buttons[(index + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
            }}
          >
            {results.map((r, i) => <button key={r.view + i} onClick={() => open(r.view)}>{r.label}<ArrowRight size={16} /></button>)}
            {!results.length && <p className="v-empty">Nenhum resultado encontrado.</p>}
          </div>
        </Dialog>
      )}
      {modal === "notifications" && (
        <Dialog title="Notificações" onClose={() => setModal(null)}>
          <div className="v-card-top">
            <p className="v-subtle">Avisos do mês de {reference.label.toLowerCase()}</p>
            <button className="v-text-button" onClick={() => setRead(notices.map((n) => n.id))}><Check size={15} />Marcar todas como lidas</button>
          </div>
          <div className="v-alert-list">
            {notices.map((n) => (
              <button key={n.id} className={read.includes(n.id) ? "read" : ""} onClick={() => { setRead((r) => [...r, n.id]); if (n.view === "data") setModal("data"); else open(n.view); }}>
                <span className="v-alert-dot" />
                <span><strong>{n.title}</strong><small>{n.detail}</small></span>
                <ArrowRight size={16} />
              </button>
            ))}
            {!notices.length && <p className="v-empty">Nenhum aviso para revisar neste mês.</p>}
          </div>
        </Dialog>
      )}
      {register && <QuickEntryDialog kind={register} defaultDate={defaultEntryDate(reference.month_key, now)} cards={cards} initialCardId={registerCard} cardPurchase={!!registerCard} onClose={closeRegister} onSubmit={submitQuick} />}
      {toast && (
        <div className={`v-toast${undo ? " v-toast-undo" : ""}`} role="status">
          <Check size={18} />
          <span>{toast}</span>
          {undo && <button onClick={() => void undoQuick()}>Desfazer</button>}
          <button aria-label="Fechar aviso" onClick={() => { setToast(""); setUndo(null); }}><X size={16} /></button>
        </div>
      )}
    </div>
  );
}
