/**
 * thesis-reply.ts — what an agent reads of the answer from a tool that saves a
 * stock through `saveThesis` (write_note, set_conviction, set_catalyst_date,
 * stop_watching, watch_again, edit_triggers). The stock card is the chat's
 * screen's: the agent's copy goes without it (`withoutCard`), and a live stock's
 * answer ends with its triggers against the price (`withTriggersNow`), the list
 * edit_triggers already gave, or their bare sentences when the price won't load. Expert review 4.3-1: all 229 answers these tools
 * gave from Nov 18 carried the card, five of its fields always empty; NVDA's
 * note on Dec 4 came back with "confidence 0" and its triggers as bare
 * sentences, with no distance from the price.
 */
import { prisma } from "@/lib/prisma";
import type { ToolContext } from "@/lib/agent/tool-context";
import type { ToolResult } from "@/lib/agent/tool-result";
import { readNow, triggersNow } from "@/lib/agent/triggers/true-now";
import { parseTriggersResilient } from "@/lib/agent/triggers/schema";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import { firedWords } from "@/lib/agent/triggers/evaluate";
import type { Trigger } from "@/lib/agent/triggers/types";

const LIVE = new Set(["HOLDING", "WATCHING", "PROMOTED"]);

/**
 * The stock's triggers with no price to measure them against: each as its sentence, and when one that fired fires
 * next, under a line that says the price is missing. With the card gone from the agent's copy, a failed quote must not hide the triggers. Pure.
 */
export function triggersWithoutPrice(ticker: string, triggers: Trigger[], now: Date = new Date()): string[] {
  const line = (t: Trigger) => {
    // When a trigger fired and fires next needs no price.
    const fired = firedWords(t, now);
    return `${sentenceOf(t)}${fired ? `: ${fired}` : ""}.`;
  };
  return [`${ticker}: no price right now, so the distances are missing:`, ...(triggers.length ? triggers.map(line) : ["No triggers of its own."])];
}

/** The stock's triggers against the price, as edit_triggers' reply ends; their bare sentences when the price won't load; empty for a closed stock. */
export async function triggersNowFor(thesisId: string, ctx: Pick<ToolContext, "userId" | "analystId" | "alpacaCreds">): Promise<string[]> {
  const now = await readNow(thesisId, ctx, [], "all").catch(() => null);
  if (now) return LIVE.has(now.status) ? triggersNow({ ticker: now.ticker, status: now.status, direction: now.direction, triggers: now.stored, read: now.read }) : [];
  const row = await prisma.thesis.findFirst({ where: { id: thesisId, userId: ctx.userId }, select: { ticker: true, status: true, triggers: true } }).catch(() => null);
  if (!row || !LIVE.has(row.status)) return [];
  return triggersWithoutPrice(row.ticker, parseTriggersResilient(row.triggers).triggers as Trigger[]);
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

/**
 * `forModel`: the answer without what only the page draws: the stock card and the page's rows (`items`: the stock's
 * one-row table and the summary, which the model reads as `stock_line` and the summary already).
 */
export function withoutCard(result: ToolResult<unknown>): ToolResult<unknown> {
  if (!result.ok || !result.data || typeof result.data !== "object" || !("card" in result.data || "items" in result.data)) return result;
  const { card: _card, items: _items, ...rest } = result.data as Record<string, unknown>;
  void _card;
  void _items;
  return { ...result, data: rest };
}
