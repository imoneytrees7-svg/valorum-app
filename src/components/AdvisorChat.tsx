import { useState, useRef, useEffect } from "react";
import { Send, Sparkles, Loader2, Bot, User, Trash2 } from "lucide-react";
import type { MonthData, BudgetSummary } from "../lib/types";
import { fmtBRL } from "../lib/calc";
import { APORTE_TARGET_RATE } from "../lib/types";

interface AdvisorChatProps {
  onOpenForecast: () => void;
  currentBudget: {
    monthLabel: string;
    data: MonthData;
    summary: BudgetSummary;
    checklist: { paid_self_first: boolean; lived_three_steps_below: boolean; reinvested_dividends: boolean };
  };
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  sections?: string[];
}

function now(): string {
  return new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function introMessage(monthLabel: string): ChatMessage {
 return {role:"assistant",timestamp:now(),content:`Auditoria local de **${monthLabel}**. Posso resumir receitas, despesas, aportes e pendências. Para comparar cenários e projetar os próximos meses, abra **Auditoria e projeções**.`,sections:["Auditar orçamento de "+monthLabel]};
}
function answerQuestion(_text:string,b:AdvisorChatProps["currentBudget"]):string {
 const s=b.summary;const target=s.rendaBruta*APORTE_TARGET_RATE;const capacity=Math.max(0,s.saldoLivre);
 return `## Auditoria de ${b.monthLabel}
**Entradas:** ${fmtBRL(s.rendaBruta)}
**Despesas:** ${fmtBRL(s.totalSaidas)} — pago ${fmtBRL(s.totalPago)} / pendente ${fmtBRL(s.totalDevido)}
**Patrimônio investido acumulado:** ${fmtBRL(s.totalInvestido)}
**Sobra do mês:** ${fmtBRL(s.saldoLivre)}

**Meta atual de 35%:** ${fmtBRL(target)}. Capacidade antes de reservar folga de caixa: ${fmtBRL(capacity)}.
${capacity<target?`A meta excede a capacidade em ${fmtBRL(target-capacity)}. Simule reduções de despesas e mudanças de renda antes de aumentar os aportes.`:'A meta cabe no saldo calculado; confira receitas pontuais e despesas ainda não cadastradas.'}

Parcelas com Real zerado ficam fora das despesas, pois já estão incluídas nas faturas.

Abra **Auditoria e projeções** para excluir receitas pontuais, ajustar a meta e comparar os próximos meses. Este resumo usa regras locais, sem inteligência artificial externa.`;
}

function renderMarkdown(text: string): React.ReactNode {
  const lines = text.split("\n");
  const out: React.ReactNode[] = [];
  lines.forEach((line, i) => {
    if (line.startsWith("## ")) {
      out.push(<div key={i} className="font-bold text-slate-800 text-[12px] mb-1">{line.slice(3)}</div>);
    } else if (line.startsWith("**") && line.endsWith("**")) {
      out.push(<div key={i} className="font-bold text-slate-700 text-[11px] my-1">{line.slice(2, -2)}</div>);
    } else {
      // inline bold
      const parts = line.split(/(\*\*[^*]+\*\*)/g);
      const rendered = parts.map((p, j) => {
        if (p.startsWith("**") && p.endsWith("**")) {
          return <strong key={j} className="font-bold text-slate-800">{p.slice(2, -2)}</strong>;
        }
        return <span key={j}>{p}</span>;
      });
      out.push(<div key={i} className="text-[11px] text-slate-600 leading-relaxed my-0.5">{rendered}</div>);
    }
  });
  return out;
}

export default function AdvisorChat({ currentBudget, onOpenForecast }: AdvisorChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([introMessage(currentBudget.monthLabel)]);
  const [inputValue, setInputValue] = useState("");
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = (text: string) => {
    if (!text.trim() || loading) return;
    const userMsg: ChatMessage = { role: "user", content: text, timestamp: now() };
    setMessages((prev) => [...prev, userMsg]);
    setInputValue("");
    setLoading(true);

    setTimeout(() => {
      const reply = answerQuestion(text, currentBudget);
      setMessages((prev) => [...prev, { role: "assistant", content: reply, timestamp: now() }]);
      setLoading(false);
    }, 450 + Math.random() * 400);
  };

  const clearChat = () => {
    setMessages([
      {
        role: "assistant",
        content: `Chat reiniciado. Como posso te apoiar na aplicacao da sua estratégia de **construção de patrimônio** hoje?`,
        timestamp: now(),
      },
    ]);
  };

  const auditCurrentBudget = () => {
    handleSend(`Auditar orcamento de ${currentBudget.monthLabel}`);
  };

  return (
    <div id="advisor-chat" className="bg-white border border-slate-200 rounded-lg flex flex-col shadow-sm h-[600px] overflow-hidden min-w-0">
      <div className="bg-slate-800 px-4 py-2.5 border-b border-slate-900 flex items-center justify-between text-white">
        <div className="flex items-center gap-2">
          <div className="p-1 bg-slate-700 rounded text-amber-400">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-white uppercase tracking-tight">Auditoria financeira</h3>
            <p className="text-[9px] text-slate-300">Análise local dos valores cadastrados</p>
          </div>
        </div>
        <button
          onClick={clearChat}
          title="Limpar historico"
          className="flex shrink-0 items-center justify-center p-1 text-slate-400 hover:text-white hover:bg-slate-700 rounded transition-all"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <button onClick={onOpenForecast} className="m-3 offline-btn text-xs">Abrir auditoria e projeções</button>
      <div className="flex-1 p-3.5 overflow-y-auto space-y-3 bg-slate-50">
        {messages.map((msg, index) => (
          <div
            key={index}
            className={`flex gap-2.5 max-w-[88%] ${
              msg.role === "user" ? "ml-auto flex-row-reverse" : "mr-auto"
            }`}
          >
            <div className={`h-7 w-7 rounded-full shrink-0 flex items-center justify-center border text-[11px] ${
              msg.role === "user"
                ? "bg-blue-600 border-blue-700 text-white"
                : "bg-white border-slate-200 text-slate-700"
            }`}>
              {msg.role === "user" ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
            </div>

            <div className={`p-3 rounded-2xl text-[11px] leading-normal space-y-1.5 ${
              msg.role === "user"
                ? "bg-blue-50 text-slate-800 rounded-tr-none border border-blue-100"
                : "bg-white text-slate-800 rounded-tl-none border border-slate-200 shadow-xs"
            }`}>
              <div className="select-text">{renderMarkdown(msg.content)}</div>
              <div className="text-[8px] text-slate-400 text-right mt-0.5">{msg.timestamp}</div>
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex gap-2.5 mr-auto max-w-[80%] items-center text-slate-500 text-[10px]">
            <div className="h-7 w-7 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            </div>
            <span className="animate-pulse font-semibold">Analisando dados com rigor tecnico...</span>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="p-3 bg-white border-t border-slate-200 space-y-2">
        <button
          onClick={auditCurrentBudget}
          disabled={loading}
          className="w-full py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-[11px] font-bold rounded transition-all disabled:opacity-50"
        >
          Auditar Orcamento de {currentBudget.monthLabel}
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend(inputValue);
          }}
          className="flex gap-1.5"
        >
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Pergunte ao planejador..."
            disabled={loading}
            className="min-w-0 flex-1 bg-slate-50 border border-slate-300 text-slate-800 text-xs rounded px-3 py-1.5 focus:outline-none focus:border-blue-500 focus:bg-white transition-all placeholder-slate-400"
          />
          <button
            type="submit"
            disabled={loading || !inputValue.trim()}
            className="flex shrink-0 items-center justify-center p-2 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-100 text-white disabled:text-slate-400 border border-blue-700 rounded transition-all"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}