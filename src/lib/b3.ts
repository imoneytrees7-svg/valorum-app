// Cliente da consulta B3 (datas de proventos / data-com) usada no cadastro de posições.
//
// Contrato observado no bundle da produção 25/10 (a Edge Function `valorum-b3` só existe no
// servidor de produção e o código dela é N/D — PENDÊNCIA: recuperar ou reescrever a função):
//   POST {SUPABASE_URL}/functions/v1/valorum-b3
//   cabeçalhos: apikey, Authorization: Bearer <access_token da sessão>, Content-Type: application/json
//   corpo:      {"ticker":"TAEE11","assetClass":"stock"|"fii"}
//   resposta:   {"ticker":"TAEE11","source":"B3","events":[...],"fetchedAt":"<ISO>","latestDataCom":"AAAA-MM-DD"|null}
// A interface só usa `latestDataCom` e `fetchedAt`; `events` é exigido como lista, mas o formato dos
// itens não aparece no bundle e por isso não é interpretado aqui.
//
// O transporte é injetável: a interface usa o padrão (Supabase), os testes usam um servidor falso.

import { apiKey, source, supabase } from "./supabaseClient";

export const B3_TICKER = /^[A-Z]{4}(3|4|11)$/;

export interface B3Response {
  ticker: string;
  source: "B3";
  events: unknown[];
  fetchedAt: string;
  latestDataCom?: string | null;
}

export interface B3Transport {
  /** URL completa da função (…/functions/v1/valorum-b3). */
  endpoint: string;
  apiKey: string;
  /** Token da sessão atual; null quando não há sessão (sem internet ou bloqueado). */
  accessToken: () => Promise<string | null>;
  fetch?: typeof fetch;
  /** Prazo da consulta em ms (padrão B3_TIMEOUT_MS); os testes usam um prazo curto. */
  timeoutMs?: number;
}

/** Prazo máximo de uma consulta (token da sessão, requisição e leitura da resposta). */
// 30 s: no teste com o servidor real (21/12/2026) a função passou de 10 s, e o site no ar espera sem limite.
export const B3_TIMEOUT_MS = 30_000;

/** Só consulta tickers de ações/FIIs no formato da B3 (4 letras + 3, 4 ou 11). */
export function canQueryB3(ticker: string | undefined, assetClass: string): ticker is string {
  return !!ticker && B3_TICKER.test(ticker) && (assetClass === "stock" || assetClass === "fii");
}

/**
 * Faz uma consulta e valida a resposta (mensagens da produção).
 * T-0021: a consulta é cancelada depois de B3_TIMEOUT_MS (a produção não tinha prazo e a tela podia
 * ficar em "Consultando…" sem fim); o prazo vale para a requisição e para a leitura do corpo
 * e, desde a T-0022, também para a obtenção do token (getSession pode ficar preso ao renovar a sessão).
 * O cancelamento externo (desmontar o formulário) continua propagando o AbortError original.
 */
export async function queryB3(ticker: string, assetClass: "stock" | "fii", transport: B3Transport, signal?: AbortSignal): Promise<B3Response> {
  // Combina o sinal externo com o prazo sem AbortSignal.any (ausente em WebViews Android antigas).
  const controller = new AbortController();
  let timedOut = false;
  // accessToken não aceita sinal: a espera por ele termina junto com o cancelamento ou o prazo.
  const cancelled = new Promise<never>((_, reject) => {
    controller.signal.addEventListener("abort", () => reject(controller.signal.reason ?? new DOMException("Consulta cancelada.", "AbortError")), { once: true });
  });
  cancelled.catch(() => {});
  const onAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) onAbort();
  else signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, transport.timeoutMs ?? B3_TIMEOUT_MS);
  try {
    const token = await Promise.race([transport.accessToken(), cancelled]);
    if (!token) throw Error("Entre com internet para consultar a B3.");
    const response = await (transport.fetch ?? fetch)(transport.endpoint, {
      method: "POST",
      headers: { apikey: transport.apiKey, Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ ticker, assetClass }),
      signal: controller.signal,
    });
    if (!response.ok) throw Error("B3 indisponível no momento.");
    let body: Partial<B3Response>;
    try {
      body = (await response.json()) as Partial<B3Response>;
    } catch (e) {
      if (timedOut || signal?.aborted) throw e;
      // T-0021 (T-0015 MENOR 1): corpo que não é JSON (página de erro de proxy) vira a mensagem da produção.
      throw Error("Resposta B3 inválida.");
    }
    if (!body || body.ticker !== ticker || body.source !== "B3" || !Array.isArray(body.events) || !body.fetchedAt) throw Error("Resposta B3 inválida.");
    return body as B3Response;
  } catch (e) {
    if (timedOut) throw Error("B3 indisponível no momento.");
    throw e;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

/** Transporte padrão: função valorum-b3 do Supabase do app, com o token da sessão atual. */
export function supabaseB3Transport(): B3Transport {
  return {
    endpoint: source + "/functions/v1/valorum-b3",
    apiKey,
    accessToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null,
  };
}
