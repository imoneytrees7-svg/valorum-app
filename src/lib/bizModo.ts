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
