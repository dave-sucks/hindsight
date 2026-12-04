/**
 * thesis-reply.ts — what an agent reads of the answer from a tool that saves a
 * stock through `saveThesis` (write_note, set_conviction, set_catalyst_date,
 * stop_watching, watch_again, edit_triggers). The stock card is the chat's
 * screen's: the agent's copy goes without it (`withoutCard`), and a live stock's
 * answer ends with its triggers against the price (`withTriggersNow`), the list
 * edit_triggers already gave. Expert review 4.3-1: all 229 answers these tools
 * gave from Nov 18 carried the card, five of its fields always empty; NVDA's
 * note on Dec 4 came back with "confidence 0" and its triggers as bare
 * sentences, with no distance from the price.
 */
import type { ToolContext } from "@/lib/agent/tool-context";
import type { ToolResult } from "@/lib/agent/tool-result";
import { readNow, triggersNow } from "@/lib/agent/triggers/true-now";

const LIVE = new Set(["HOLDING", "WATCHING", "PROMOTED"]);

/** The stock's triggers against the price, as edit_triggers' reply ends; empty for a closed stock or with no price. */
export async function triggersNowFor(thesisId: string, ctx: Pick<ToolContext, "userId" | "analystId" | "alpacaCreds">): Promise<string[]> {
  const now = await readNow(thesisId, ctx, [], "all").catch(() => null);
  if (!now || !LIVE.has(now.status)) return [];
  return triggersNow({ ticker: now.ticker, status: now.status, direction: now.direction, triggers: now.stored, read: now.read });
}

/** A save's answer with the stock's triggers against the price at its end (`data.now`). A refused save is left as it is. */
export async function withTriggersNow<T extends { summary: string; data: unknown; sources?: unknown }>(
  saved: T,
  thesisId: string | undefined,
  ctx: Pick<ToolContext, "userId" | "analystId" | "alpacaCreds">,
): Promise<T> {
  const data = saved.data as Record<string, unknown> | null;
  if (!thesisId || !data || data.ok === false) return saved;
  const said = await triggersNowFor(thesisId, ctx);
  return said.length ? { ...saved, data: { ...data, now: said } } : saved;
}

/** `forModel`: the answer without the stock card, which only the chat's screen draws. */
export function withoutCard(result: ToolResult<unknown>): ToolResult<unknown> {
  if (!result.ok || !result.data || typeof result.data !== "object" || !("card" in result.data)) return result;
  const { card: _card, ...rest } = result.data as Record<string, unknown>;
  void _card;
  return { ...result, data: rest };
}
