/**
 * true-now.ts — which triggers already hold at today's price, read as the
 * trigger check reads them (conditionHolds): the live price, the chart
 * snapshot and the open position when a condition reads them, and no session,
 * so a close-only line is read at today's price. One that holds fires at the
 * next check (a close-only one at the 16:20 pass).
 *
 * Every edit_triggers reply ends with the stock's triggers against the price
 * (`triggersNow`): each line's distance, which already hold, and a watch with
 * no buy or a holding with no working floor. Any agent's buy or add that holds
 * is saved, and the reply says it trades at the next check (edit_triggers, `tradeNowWarning`). A
 * line the watch rewrite puts on that holds is named to the Writer, in its
 * brief and in the triggers it reads after its save (TRUE_NOW), and the
 * Writer keeps it or removes it with its reason: ETN 2026-11-19 sat under its
 * 200-day, so the Compounder's "Stop watching if below the 200-day" would have
 * dropped it at the close with no run.
 */
import { prisma } from "@/lib/prisma";
import { getLiveQuote } from "@/lib/market-data/live-quote";
import { loadIndicatorSnapshots } from "@/lib/market-data/load-indicators";
import { loadGroupFunds } from "@/lib/market-data/group-funds";
import type { AlpacaCredentials } from "@/lib/alpaca";
import { parseTriggersResilient } from "./schema";
import { conditionHolds, type EvaluationContext } from "./evaluate";
import { MEASURES, conditionsOf, firedSinceFalseClose, isGroup, readsSource, readsThePosition, sentenceOf, shapeOf } from "./condition";
import { dayMoveWords, distanceWords, triggerLine } from "./distance";
import { protectiveExitCloseReason, type Trigger } from "./types";

/** What the Writer reads beside a line that holds today. */
export const TRUE_NOW = "true today: fires at the next check";

/**
 * The stock now, for reading `triggers` (and the stored ones named in
 * `storedIds`) as the trigger check would. Null with no price, or a thesis the
 * caller doesn't own: nothing is said on a guess.
 */
export async function readNow(
  thesisId: string,
  who: { userId: string; analystId?: string | null; alpacaCreds?: AlpacaCredentials | null },
  triggers: Trigger[],
  storedIds: string[] | "all" = [],
): Promise<{ read: EvaluationContext; stored: Trigger[]; direction: string | null; status: string; ticker: string } | null> {
  const thesis = await prisma.thesis.findUnique({ where: { id: thesisId }, select: { ticker: true, status: true, direction: true, triggers: true, userId: true, createdAt: true, lastReviewedAt: true, catalystDate: true } });
  if (!thesis || thesis.userId !== who.userId) return null;
  const quote = (await getLiveQuote(thesis.ticker, { caller: "other", creds: who.alpacaCreds ?? undefined }).catch(() => null))?.quote;
  if (!quote) return null;
  const stored = parseTriggersResilient(thesis.triggers).triggers as Trigger[];
  const shape = (t: Trigger) => {
    try {
      return shapeOf(t.predicate);
    } catch {
      return null;
    }
  };
  const shapes = [...triggers, ...stored.filter((t) => storedIds === "all" || storedIds.includes(t.id))].map(shape).filter((w) => w != null);
  const now = new Date();
  const indicators = shapes.some((w) => readsSource(w, "snapshot"))
    ? ((await loadIndicatorSnapshots([thesis.ticker], now).catch(() => null))?.get(thesis.ticker) ?? null)
    : null;
  // The stock's group fund and its price now, as the trigger check reads it (trigger-evaluator.ts): none, and its lines say so.
  const fund = shapes.some((w) => readsSource(w, "fund")) ? await groupFundNow(thesis.ticker, now, who.alpacaCreds ?? undefined) : null;
  const position = thesis.status === "HOLDING" && who.analystId && shapes.some((w) => readsThePosition(w))
    ? await prisma.position.findFirst({ where: { analystId: who.analystId, symbol: thesis.ticker, status: "OPEN" }, select: { avgCost: true, peakPrice: true, openedAt: true }, orderBy: { openedAt: "desc" } }).catch(() => null)
    : null;
  return {
    read: {
      latestQuote: { price: quote.c, changePct: quote.dp ?? 0, prevClose: quote.pc ?? undefined },
      indicators,
      fund,
      position: position ? { avgCost: position.avgCost != null ? Number(position.avgCost) : null, peakPrice: position.peakPrice != null ? Number(position.peakPrice) : null, openedAt: position.openedAt } : null,
      thesis: { createdAt: thesis.createdAt, lastReviewedAt: thesis.lastReviewedAt, catalystDate: thesis.catalystDate, direction: thesis.direction },
      now,
    },
    stored,
    direction: thesis.direction,
    status: thesis.status,
    ticker: thesis.ticker,
  };
}

/** A stock's group fund with its price now; null when it has none, or its numbers or price didn't load. */
async function groupFundNow(ticker: string, now: Date, creds: AlpacaCredentials | undefined): Promise<EvaluationContext["fund"]> {
  const f = (await loadGroupFunds([ticker], now).catch(() => null))?.get(ticker);
  if (!f) return null;
  const price = (await getLiveQuote(f.symbol, { caller: "other", creds }).catch(() => null))?.quote?.c;
  return typeof price === "number" && price > 0 ? { symbol: f.symbol, snapshot: f.snapshot, price } : null;
}

/**
 * The triggers that hold at today's price or chart. A clock is left out: it is
 * due by the date, and its run is the review it asks for (MA's 7-day review was
 * due on its first check). One that can't be read holds nothing. Pure.
 */
export function holdingNow(triggers: Trigger[], read: EvaluationContext): Trigger[] {
  return triggers.filter((t) => {
    try {
      const w = shapeOf(t.predicate);
      const conditions = !w ? [] : isGroup(w) ? w.conditions : [w];
      return conditions.some((c) => !MEASURES[c.watch]?.timed) && conditionHolds(t, read);
    } catch {
      return false;
    }
  });
}

/** The ids of a stock's own triggers that hold now; empty when the stock can't be read. */
export async function trueNowIds(thesisId: string, who: Parameters<typeof readNow>[1], triggers: Trigger[]): Promise<Set<string>> {
  const now = await readNow(thesisId, who, triggers).catch(() => null);
  return new Set(now ? holdingNow(triggers, now.read).map((t) => t.id) : []);
}

/** "Nov 13", Eastern. */
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

const closeOnly = (t: Trigger) => {
  const w = shapeOf(t.predicate);
  return w != null && conditionsOf(w).some((c) => c.settings?.close === true);
};

/**
 * What a line that holds today does next: fires at the next check, at the 16:20 pass when it waits for the
 * close, or not again until a close finds it false when it already fired.
 */
function whenItFires(t: Trigger): string {
  if (firedSinceFalseClose(t)) return `true now, but it already fired on ${day(t.lastFiredAt!)}; it fires again only after the stock closes back on the other side of it`;
  if (closeOnly(t)) return "true at today's price: it fires at the 4:20 PM check if the stock closes past it";
  return "already true: it fires at the next trigger check (every 5 minutes while the market is open)";
}

/** What a chart-reading line says when the stock has no chart numbers yet: silence would read as "not true". */
export const NO_CHART_YET = "can't be checked until the chart numbers load at 6:30 AM";

/** What a line that reads the stock's group fund says when there is none to read: it doesn't fire until there is (ER-89). */
export const NO_GROUP_FUND = "can't be checked: the stock has no group fund to read (no GICS industry saved for it, or the fund's numbers didn't load), so it doesn't fire";

/** A line whose condition reads a source the read doesn't have. */
const reads = (t: Trigger, source: "snapshot" | "fund") => {
  try {
    const w = shapeOf(t.predicate);
    return w != null && readsSource(w, source);
  } catch {
    return false;
  }
};

/** A line that reads the chart (an average, a swing low), read with no chart numbers for the stock. */
const unreadChart = (t: Trigger, read: EvaluationContext) => read.indicators == null && reads(t, "snapshot");

/** A line that reads the stock's group fund (its level, or the day's move against it), read with no fund for the stock. */
const unreadFund = (t: Trigger, read: EvaluationContext) => read.fund == null && reads(t, "fund");

/**
 * A buy or add's move from yesterday's close, in numbers: its line today and tomorrow's after a close at today's
 * price (gap g-day-only-buy-lines). A buy's card is a limit order at the line it fired at (expert review 1.13-5), so
 * a buy line that every close moves is one the agent should see priced. A fact, never a refusal.
 */
function dayMoves(t: Trigger, read: EvaluationContext): string[] {
  if (t.action !== "ENTER" && t.action !== "ADD") return [];
  try {
    const w = shapeOf(t.predicate);
    return w ? conditionsOf(w).flatMap((c) => dayMoveWords(c, read) ?? []) : [];
  } catch {
    return [];
  }
}

/**
 * The stock's own triggers against the price, as an edit_triggers reply ends: "PANW now, $393.29:", each line
 * with its distance ("$350.52, 10.9% under the price") and whether it holds today, then "No buy" on a watch
 * nothing can buy, or "No working floor" on a holding whose every floor fired and is still passed. Facts, never a
 * refusal. PANW 2026-11-30: a buy moved to 10.9% under the price, one cent above its Stop watching line, came
 * back as "Buy: wording updated". Pure.
 */
export function triggersNow(input: { ticker: string; status: string; direction: string | null; triggers: Trigger[]; read: EvaluationContext }): string[] {
  const { ticker, status, direction, triggers, read } = input;
  const price = read.latestQuote?.price;
  if (price == null || price <= 0) return [];
  const holds = new Set(holdingNow(triggers, read).map((t) => t.id));
  const lines = triggers.map((t) => {
    const at = triggerLine(t, read);
    // A stock new to the book has no chart numbers until 6:30 AM (LLY, Dec 1: saved at 12:37 AM, its "Buy if above the 50-day" already true and unsaid).
    const parts = [at?.words, ...dayMoves(t, read), holds.has(t.id) ? whenItFires(t) : null, unreadChart(t, read) ? NO_CHART_YET : unreadFund(t, read) ? NO_GROUP_FUND : null].filter(Boolean);
    return `${sentenceOf(t)}${parts.length ? `: ${parts.join("; ")}` : ""}.`;
  });
  const out = [`${ticker} now, $${price.toFixed(2)}:`, ...(lines.length ? lines : ["No triggers of its own."])];
  if (status === "WATCHING" && !triggers.some((t) => t.action === "ENTER")) out.push(`No buy: nothing on ${ticker} can buy it.`);
  if (status === "HOLDING") {
    const floors = triggers.filter((t) => t.action === "EXIT" && protectiveExitCloseReason(t.predicate, direction) === "STOP");
    const spent = floors.filter((t) => holds.has(t.id) && firedSinceFalseClose(t));
    if (floors.length && spent.length === floors.length) {
      const said = spent.map((t) => {
        const at = triggerLine(t, read);
        return `${sentenceOf(t)} is ${at ? distanceWords(at.line, price) : "passed"} and fired ${day(t.lastFiredAt!)}`;
      });
      out.push(`No working floor: ${said.join("; ")}.`);
    }
  }
  return out;
}

/**
 * A buy against the stock's own buy triggers, as the place_trade reply says it: nothing when one is true at
 * today's price, else how far the nearest one is ("None of KEYS's buy triggers is true at today's price; the
 * nearest, Buy if above $284.99, is at $284.99, 6.2% above the price."). A fact the agent weighs, never a
 * refusal: a buy on the analyst's own judgment stays allowed. KEYS 2026-11-19: bought by a Writer run with its
 * buy line still above the price. Pure.
 */
export function buyTriggersNow(input: { ticker: string; triggers: Trigger[]; read: EvaluationContext }): string | null {
  const { ticker, triggers, read } = input;
  const buys = triggers.filter((t) => t.action === "ENTER" || t.action === "ADD");
  if (!buys.length) return `${ticker} has no buy trigger of its own: nothing on the stock was waiting to buy it.`;
  if (holdingNow(buys, read).length) return null;
  const lead = `None of ${ticker}'s buy triggers is true at today's price`;
  const priced = buys
    .map((t) => ({ t, at: triggerLine(t, read) }))
    .filter((x): x is { t: Trigger; at: NonNullable<ReturnType<typeof triggerLine>> } => x.at != null)
    .sort((a, b) => Math.abs(a.at.pct) - Math.abs(b.at.pct));
  if (!priced.length) return `${lead} (${buys.map((t) => sentenceOf(t)).join("; ")}).`;
  const { t, at } = priced[0];
  return `${lead}; the nearest, ${sentenceOf(t)}, is at ${at.words}.`;
}

/** The same, for a stock by id: null when its price can't be read or a buy trigger holds. */
export async function buyTriggersLine(thesisId: string, who: Parameters<typeof readNow>[1]): Promise<string | null> {
  const now = await readNow(thesisId, who, [], "all").catch(() => null);
  return now ? buyTriggersNow({ ticker: now.ticker, triggers: now.stored, read: now.read }) : null;
}
