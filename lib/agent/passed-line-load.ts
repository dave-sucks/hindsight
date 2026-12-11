/**
 * The facts of the stocks passed on or dropped that a read asks for, as
 * passed-line.ts writes them: the day and why off the status change's
 * Activity line, the last close it knew, the price now and the S&P since.
 * One loader for every read of them: get_theses' lines and "Our history with
 * $X" (lib/agent/context-bundle.ts), so the fact has one writer
 * (docs/plans/TOOLS.md §2).
 *
 * One query per kind for all the theses asked: the theses, their status
 * changes, the stored daily bars. One batched quote for the prices now,
 * unless the caller already holds them (get_stocks's reply does).
 */
import { prisma } from "@/lib/prisma";
import { ENDED_STATUSES } from "@/lib/thesis-status";
import { endedOn, passedPrices, type PassedFacts } from "@/lib/agent/passed-line";
import { priceNowOf } from "@/lib/agent/proposal-line";
import { getLiveQuotes, type LiveQuoteResult } from "@/lib/market-data/live-quote";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { etDateOf } from "@/lib/market-data/intraday-window";
import type { DayBar } from "@/lib/discovery/pick-grades";
import type { ToolContext } from "@/lib/agent/tool-context";

export { ENDED_STATUSES };

/** The status change that passed on or dropped each stock, read off its Activity: its words, and a retirement's reason. */
export async function endingsOf(ids: string[]): Promise<Map<string, { at: Date; why: string | null; retiredReason: string | null }>> {
  const rows = ids.length
    ? await prisma.thesisUpdate.findMany({
        where: { thesisId: { in: ids }, OR: ENDED_STATUSES.map((to) => ({ fieldChanges: { path: ["status", "to"], equals: to } })) },
        orderBy: { timestamp: "desc" },
        select: { thesisId: true, timestamp: true, rationale: true, fieldChanges: true },
      })
    : [];
  const out = new Map<string, { at: Date; why: string | null; retiredReason: string | null }>();
  for (const r of rows) {
    if (out.has(r.thesisId)) continue;
    const reason = (r.fieldChanges as { retiredReason?: { to?: unknown } } | null)?.retiredReason?.to;
    out.set(r.thesisId, { at: r.timestamp, why: r.rationale?.replace(/^\[USER\]\s*/, "") || null, retiredReason: typeof reason === "string" ? reason : null });
  }
  return out;
}

/**
 * The theses matching `where` (passed on or dropped), newest first by the day
 * they ended, `limit` of them and how many more; `since` keeps those that
 * ended on or after it. `quotes` are the prices now when the caller has them
 * (SPY's among them); without, one batched quote is read.
 */
const ENDED_SELECT = { id: true, ticker: true, status: true, retiredReason: true, closedAt: true, closeReason: true, invalidReason: true, updatedAt: true, researchRun: { select: { agentConfig: { select: { name: true } } } } } as const;

/**
 * The theses passed on or retired that match, newest ended first, cut to the limit: one date for a pass or a drop,
 * the replay's too (lib/agent/passed-line.ts, endedOn), since a pass is written with no closedAt and its updatedAt
 * moves on any later edit. Filtered, sorted and cut on that date; no prices. get_theses reads them as rows of its table.
 */
export async function endedTheses(where: object, opts: { limit: number; since?: Date | null }) {
  const found = await prisma.thesis.findMany({ where, select: ENDED_SELECT });
  const endings = await endingsOf(found.map((r) => r.id));
  const all = found
    .map((r) => ({ r, on: endedOn({ changedAt: endings.get(r.id)?.at, closedAt: r.closedAt, updatedAt: r.updatedAt }) }))
    .filter((x) => !opts.since || x.on >= opts.since)
    .sort((a, b) => b.on.getTime() - a.on.getTime());
  const rows = all.slice(0, opts.limit);
  return { rows, endings, more: Math.max(0, all.length - rows.length) };
}

export async function loadPassedFacts(
  where: object,
  opts: { limit: number; since?: Date | null; quotes?: Record<string, LiveQuoteResult>; creds?: ToolContext["alpacaCreds"]; now?: Date },
): Promise<{ lines: PassedFacts[]; more: number }> {
  const { rows, endings, more } = await endedTheses(where, opts);
  if (rows.length === 0) return { lines: [], more };
  const symbols = [...new Set(rows.map((x) => x.r.ticker.toUpperCase()))];
  const nowAt = opts.now ?? new Date();
  const oldest = rows.reduce((a, x) => (x.on < a ? x.on : a), nowAt);
  const [bars, quotes] = await Promise.all([
    loadDailyBars([...symbols, BENCHMARK], etDateOf(new Date(oldest.getTime() - 7 * 86_400_000))).catch(() => new Map<string, DayBar[]>()),
    opts.quotes
      ? Promise.resolve(opts.quotes)
      : getLiveQuotes([...symbols, BENCHMARK], { caller: "other", creds: opts.creds, now: nowAt }).catch(() => ({}) as Record<string, LiveQuoteResult>),
  ]);
  const now = (symbol: string) => priceNowOf(quotes[symbol]?.quote, bars.get(symbol) ?? [], nowAt);
  const spy = bars.get(BENCHMARK) ?? [];
  const spyNow = now(BENCHMARK)?.price ?? null;
  const lines: PassedFacts[] = rows.map(({ r, on }) => {
    const T = r.ticker.toUpperCase();
    const ending = endings.get(r.id);
    return {
      thesisId: r.id,
      ticker: T,
      status: r.status as PassedFacts["status"],
      retiredReason: r.retiredReason ?? ending?.retiredReason ?? null,
      on: on.toISOString(),
      why: r.closeReason ?? ending?.why ?? r.invalidReason ?? null,
      analyst: r.researchRun?.agentConfig?.name ?? null,
      ...passedPrices(on, bars.get(T) ?? [], spy, now(T), spyNow),
    };
  });
  return { lines, more };
}
