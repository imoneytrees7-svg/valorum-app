import { useEffect, useState } from "react";
import { canQueryB3, queryB3, supabaseB3Transport, type B3Response, type B3Transport } from "../../lib/b3";

export type B3State = { loading: boolean; data?: B3Response; error?: string };

// Consulta B3 do cadastro de posição, com o mesmo ritmo da produção: 600 ms depois da digitação,
// renovação a cada 15 minutos e ao voltar para a aba; não consulta com a aba oculta nem em paralelo.
// Um erro na renovação mantém o último resultado (a interface avisa que não foi possível renovar).
export function useB3(ticker: string | undefined, assetClass: string, transport?: B3Transport): B3State {
  const [state, setState] = useState<B3State>({ loading: false });
  useEffect(() => {
    if (!canQueryB3(ticker, assetClass)) {
      setState({ loading: false });
      return;
    }
    const client = transport ?? supabaseB3Transport();
    let cancelled = false, running = false;
    let controller: AbortController | undefined;
    setState({ loading: false });
    const run = async () => {
      if (document.hidden || running) return;
      running = true;
      controller = new AbortController();
      setState((s) => ({ ...s, loading: true, error: undefined }));
      try {
        const data = await queryB3(ticker, assetClass as "stock" | "fii", client, controller.signal);
        if (!cancelled) setState({ data, loading: false });
      } catch (e) {
        if (!cancelled) setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : "Falha na consulta B3." }));
      } finally {
        running = false;
      }
    };
    const first = setTimeout(() => void run(), 600);
    const every = setInterval(() => void run(), 15 * 60 * 1000);
    const onVisible = () => void run();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      controller?.abort();
      clearTimeout(first);
      clearInterval(every);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ticker, assetClass, transport]);
  // Resultado de outro ticker (troca rápida) conta como carregando.
  return state.data && state.data.ticker !== ticker ? { loading: true } : state;
}
