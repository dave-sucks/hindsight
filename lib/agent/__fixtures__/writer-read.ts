/**
 * The Writer's up-front reads as a test has them in hand: its get_stocks call in full, the text the model reads and
 * the facts its save reads (writerReadOf, lib/agent/run-thesis-writer.ts).
 */
import { handCall } from "@/lib/agent/engine/calls";
import type { MadeCall } from "@/lib/agent/engine/types";

export function writerCalls(
  ticker: string,
  o: { price?: number | null; text?: string; technicals?: Record<string, unknown> | null; catalystOnFile?: unknown; company?: { name: string; exchange: string; marketCap: number | null } | null } = {},
): MadeCall[] {
  const T = ticker.toUpperCase();
  const text = o.text ?? `STRUCTURED DATA: $${T}`;
  const entry = { ticker: T, quote: o.price != null ? { price: o.price, changePct: 0, high: null, low: null, open: null } : null, company: o.company ?? null, technicals: o.technicals ?? null, reports: null, gics: null, catalystOnFile: o.catalystOnFile ?? null };
  return [{ ...handCall("get_stocks", { tickers: [T], detail: "full" }, text), output: { ok: true, summary: text, data: { inFull: [entry] } } }];
}
