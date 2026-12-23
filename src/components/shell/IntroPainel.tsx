import { useEffect, useRef } from "react";

// Intro do painel (T-0046): ~2,4 s na primeira entrada da sessão, depois do cofre aberto.
// Só decoração: não espera nada nem finge sincronizar. Clique, toque ou tecla pulam.
export const INTRO_CHAVE = "valorum-intro-vista";
export const INTRO_DURACAO = 2400;

type Ambiente = { storage?: Pick<Storage, "getItem"> | null; matchMedia?: ((q: string) => { matches: boolean }) | null };

/** Mostra só uma vez por sessão e nunca com "reduzir movimento" (ou sem como saber). */
export function deveMostrarIntro({ storage, matchMedia }: Ambiente): boolean {
  if (!storage || !matchMedia) return false;
  try {
    if (storage.getItem(INTRO_CHAVE) === "1") return false;
    return !matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch { return false; }
}

export function ambienteDoNavegador(): Ambiente {
  if (typeof window === "undefined") return {};
  let storage: Storage | null = null;
  try { storage = window.sessionStorage; } catch { storage = null; }
  return { storage, matchMedia: typeof window.matchMedia === "function" ? (q) => window.matchMedia(q) : null };
}

export default function IntroPainel({ onFim }: { onFim: () => void }) {
  const fim = useRef(onFim);
  fim.current = onFim;
  useEffect(() => {
    try { sessionStorage.setItem(INTRO_CHAVE, "1"); } catch { /* sem armazenamento: segue sem marcar */ }
    const root = document.documentElement;
    root.classList.add("v-intro-on");
    let completa = false;
    const timer = window.setTimeout(() => { completa = true; fim.current(); }, INTRO_DURACAO);
    const tecla = () => fim.current();
    window.addEventListener("keydown", tecla);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", tecla);
      // Até o fim: a cascata dos cartões (iniciada em 1,75 s) termina antes de tirar a classe.
      // Pulou antes: tira já, para os cartões aparecerem sem esperar a cascata.
      if (completa) window.setTimeout(() => root.classList.remove("v-intro-on"), 900);
      else root.classList.remove("v-intro-on");
    };
  }, []);

  return (
    // Pula no click (fim do toque), não no pointerdown: assim o toque não "vaza" para o botão de baixo.
    <div className="v-intro" aria-hidden="true" onClick={() => fim.current()}>
      <div className="v-intro-grid" />
      <div className="v-intro-lockup">
        <span className="v-intro-mark">
          <img src="/brand/symbol.svg" alt="" width="1344" height="888" />
          <span className="v-intro-shine" />
        </span>
        <strong>VALORUM</strong>
        <small>GESTÃO FINANCEIRA E PATRIMONIAL</small>
        <span className="v-intro-bar"><i /></span>
        <p>Abrindo seu painel…</p>
      </div>
    </div>
  );
}
