// Modo da aba Empresarial: "simples" (caixa, contas a receber e a pagar) ou "avancado" (todos os indicadores).
// É só uma preferência de tela, guardada neste aparelho; os dados salvos são os mesmos nos dois modos.
import { useEffect, useState } from "react";

export type BizModo = "simples" | "avancado";
const KEY = "valorum-empresarial-modo";
const EVENTO = "valorum-empresarial-modo";

export function bizModoSalvo(): BizModo {
  try { return localStorage.getItem(KEY) === "avancado" ? "avancado" : "simples"; } catch { return "simples"; }
}

export function salvarBizModo(modo: BizModo) {
  try { localStorage.setItem(KEY, modo); } catch { /* sem armazenamento: vale só nesta visita */ }
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: modo }));
}

export function useBizModo(): [BizModo, (modo: BizModo) => void] {
  const [modo, setModo] = useState<BizModo>(bizModoSalvo);
  useEffect(() => {
    const ouvir = (e: Event) => setModo((e as CustomEvent<BizModo>).detail);
    window.addEventListener(EVENTO, ouvir);
    return () => window.removeEventListener(EVENTO, ouvir);
  }, []);
  return [modo, salvarBizModo];
}

// T-0059 (D-028): no modo simples, o bloco de anúncios (CAC, LTV, ROAS) só aparece para quem marca
// "Minha empresa roda anúncios pagos". Preferência de tela, guardada neste aparelho; começa desmarcada.
const KEY_ANUNCIOS = "valorum-empresarial-anuncios";
const EVENTO_ANUNCIOS = "valorum-empresarial-anuncios";

export function anunciosSalvo(): boolean {
  try { return localStorage.getItem(KEY_ANUNCIOS) === "sim"; } catch { return false; }
}

export function useBizAnuncios(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState<boolean>(anunciosSalvo);
  useEffect(() => {
    const ouvir = (e: Event) => setOn((e as CustomEvent<boolean>).detail);
    window.addEventListener(EVENTO_ANUNCIOS, ouvir);
    return () => window.removeEventListener(EVENTO_ANUNCIOS, ouvir);
  }, []);
  const salvar = (v: boolean) => {
    try { localStorage.setItem(KEY_ANUNCIOS, v ? "sim" : "nao"); } catch { /* vale só nesta visita */ }
    window.dispatchEvent(new CustomEvent(EVENTO_ANUNCIOS, { detail: v }));
  };
  return [on, salvar];
}
