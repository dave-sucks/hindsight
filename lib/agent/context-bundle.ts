/**
 * Our history with one stock (getTickerHistory, formatTickerHistory): our
 * trades on it, the last thesis and what it believed, other seats' coverage.
 * get_stocks attaches it to every research call, and the Writer reads it
 * in the stock's data. Fail-open: a read that fails yields nothing, never a
 * thrown error.
 */

import { soldByWords } from "@/lib/agent/sold-review";
import { openPositionWords, soldPositionRow, type SoldFacts } from "@/lib/agent/position-line";
import { RETIRED_LABEL } from "@/lib/thesis-status";
import { passedLine, type PassedFacts } from "@/lib/agent/passed-line";
import type { LiveQuoteResult } from "@/lib/market-data/live-quote";

export function returnPctOf(p: {
  direction: string | null;
  avgCost: number | null;
  closePrice: number | null;
}): number | null {
  if (!p.avgCost || !p.closePrice || p.avgCost <= 0) return null;
  const raw = ((p.closePrice - p.avgCost) / p.avgCost) * 100;
  const signed = p.direction === "SHORT" ? -raw : raw;
  return Math.round(signed * 10) / 10;
}

const fmtUSD = (n: number) =>
  `${n < 0 ? "−" : "+"}$${Math.abs(Math.round(n)).toLocaleString()}`;

/* ────────────────────────────────────────────────────────────────────────
 * PER-TICKER HISTORY — what happened last time we looked at this specific
 * name.
 *
 * A book summary has two limits that matter here. It is capped (25 closes), and it is derived from
 * POSITIONS — so a name we researched and declined, or watched and dropped
 * without ever trading, appears in it nowhere. NUVL, JAZZ, ZYME and RARE
 * are all invisible to it.
 *
 * More importantly, "the agent can call get_theses for the rest" is the
 * same shape as the bug this whole change exists to fix: a tool the agent
 * MAY call is not context. So the history attaches to the tool that
 * actually runs on every candidate at research time — get_stocks —
 * and arrives whether or not the agent thought to ask.
 * ──────────────────────────────────────────────────────────────────────── */

export interface TickerTrade {
  /** Which seat took this trade. Null when it was this seat's own. */
  analystName: string | null;
  openedAt: Date | null;
  closedAt: Date | null;
  /** Calendar days held, when both ends are known. */
  heldDays: number | null;
  entryPrice: number;
  exitPrice: number | null;
  /** The shares the closing sale sold. */
  quantity?: number | null;
  /** What its buys and adds paid (positionCosts, lib/trading/sale-result.ts), when on record. */
  cost?: number | null;
  realizedPnlUSD: number | null;
  returnPct: number | null;
  outcome: string | null;
  closeReason: string | null;
  /** Who sent the sale: "user", "agent" or "price_monitor" (Position.closeSource). */
  closeSource?: string | null;
}

export interface TickerHistory {
  ticker: string;
  /** This seat's open thesis on the ticker, else its most recent of any status. */
  thesis: {
    id: string;
    status: string;
    direction: string | null;
    conviction: string | null;
    coreBelief: string | null;
    retiredReason: string | null;
    catalystDate: Date | null;
    researchUpdatedAt: Date | null;
    /** A thesis passed on or dropped: its line's facts (lib/agent/passed-line-load.ts), the one writer of when, why and the prices. */
    ended?: PassedFacts | null;
  } | null;
  /** THIS seat's closed positions on the ticker, most recent first. */
  trades: TickerTrade[];
  /**
   * Closed positions taken by OTHER seats on the same account.
   *
   * Account-wide by principal's call (2026-08-27): a name is a name. If
   * another desk lost money on it we want to know before we buy it — AKAM
   * cost Catalyst $396 and Momentum $675 independently, and neither run
   * could see the other's result.
   */
  otherSeatTrades: TickerTrade[];
  /** Open position on this ticker right now, this seat. */
  openPosition: { quantity: number; avgCost: number; openedAt: Date | null; direction: string | null } | null;
  /** Other seats holding or covering it right now: "Name (HOLDING)". */
  otherSeatCoverage: string[];
  /** False when the lookup failed — unread is not "no history". */
  loaded: boolean;
}

/** The thesis fields the history line reads. */
const THESIS_SELECT = {
  id: true,
  status: true,
  direction: true,
  conviction: true,
  coreBelief: true,
  retiredReason: true,
  catalystDate: true,
  researchUpdatedAt: true,
} as const;

export async function getTickerHistory(args: {
  analystId: string;
  /** Account scope. Omit to fall back to this seat only. */
  accountId?: string | null;
  ticker: string;
}): Promise<TickerHistory> {
  const T = args.ticker.toUpperCase();
  return (await getTickerHistories({ ...args, tickers: [T] })).get(T)!;
}

/** Closed trades shown per stock, ours and other seats' each. */
const TRADES_SHOWN = 5;
const CLOSED_TRADE = { status: "CLOSED", closeReason: { notIn: ["RECONCILE_DUPLICATE", "PROMOTED"] } };
const TRADE_SELECT = {
  id: true,
  quantity: true,
  symbol: true,
  direction: true,
  avgCost: true,
  closePrice: true,
  realizedPnl: true,
  outcome: true,
  closeReason: true,
  closeSource: true,
  openedAt: true,
  closedAt: true,
  analystId: true,
} as const;

/**
 * Our history with several stocks at once: one query per kind across all of
 * them (an `in` list), never one per stock. `quotes` are the prices now when
 * the caller holds them (get_stocks's one batched quote, SPY's among
 * them), for a passed or dropped thesis's line.
 */
export async function getTickerHistories(args: {
  analystId: string;
  accountId?: string | null;
  tickers: string[];
  quotes?: Record<string, LiveQuoteResult>;
}): Promise<Map<string, TickerHistory>> {
  const tickers = [...new Set(args.tickers.map((t) => t.toUpperCase()))];
  const unread = (ticker: string): TickerHistory => ({ ticker, thesis: null, trades: [], otherSeatTrades: [], openPosition: null, otherSeatCoverage: [], loaded: false });
  const out = new Map(tickers.map((t) => [t, unread(t)]));
  if (!tickers.length) return out;

  try {
    const { prisma } = await import("@/lib/prisma");
    const [theses, ownClosed, otherClosed, otherTheses, names] = await Promise.all([
      // Every thesis of the seat on these stocks, newest first: each stock's open one when it has one, else its
      // newest. Newest alone read a retired Nov 18 NVDA thesis over the Aug 30 holding, and told Tech Leaders "we
      // stopped watching it" on 33 shares (Dec 9).
      prisma.thesis.findMany({
        where: { ticker: { in: tickers }, researchRun: { agentConfigId: args.analystId } },
        orderBy: { createdAt: "desc" },
        select: { ...THESIS_SELECT, ticker: true },
      }),
      // THIS seat's own trades, apart from other seats': one capped query across the account would lose our own
      // rows on a busy name (MU had 10 closes across 5 seats), and ours is the most important line.
      prisma.position.findMany({
        where: { analystId: args.analystId, symbol: { in: tickers }, ...CLOSED_TRADE },
        orderBy: { closedAt: "desc" },
        select: TRADE_SELECT,
      }),
      args.accountId
        ? prisma.position.findMany({
            where: { accountId: args.accountId, analystId: { not: args.analystId }, symbol: { in: tickers }, ...CLOSED_TRADE },
            orderBy: { closedAt: "desc" },
            select: TRADE_SELECT,
          })
        : Promise.resolve([]),
      args.accountId
        ? prisma.thesis.findMany({
            where: {
              ticker: { in: tickers },
              status: { in: ["WATCHING", "HOLDING", "PROMOTED"] },
              researchRun: { agentConfig: { accountId: args.accountId, id: { not: args.analystId } } },
            },
            orderBy: { createdAt: "desc" },
            select: { ticker: true, status: true, researchRun: { select: { agentConfigId: true } } },
          })
        : Promise.resolve([]),
      args.accountId ? prisma.agentConfig.findMany({ where: { accountId: args.accountId }, select: { id: true, name: true } }) : Promise.resolve([]),
    ]);

    const nameById = new Map(names.map((n) => [n.id, n.name]));
    // What each shown position's buys paid: a trimmed position's percent is of all it bought (positionCosts).
    const { positionCosts } = await import("@/lib/trading/sale-result");
    const costs = await positionCosts(prisma, [...ownClosed, ...otherClosed].map((c) => c.id)).catch(() => new Map<string, number>());
    const toTrade = (c: (typeof ownClosed)[number]): TickerTrade => ({
      analystName: c.analystId === args.analystId ? null : (nameById.get(c.analystId) ?? "another analyst"),
      openedAt: c.openedAt,
      closedAt: c.closedAt,
      heldDays: heldDaysOf(c.openedAt, c.closedAt),
      entryPrice: c.avgCost,
      exitPrice: c.closePrice,
      quantity: c.quantity,
      cost: costs.get(c.id) ?? null,
      realizedPnlUSD: c.realizedPnl,
      returnPct: returnPctOf(c),
      outcome: c.outcome,
      closeReason: c.closeReason,
      closeSource: c.closeSource,
    });
    const shownOf = <R extends { symbol: string }>(rows: R[], T: string) => rows.filter((r) => r.symbol.toUpperCase() === T).slice(0, TRADES_SHOWN);
    const thesisOf = (T: string) => {
      const mine = theses.filter((t) => t.ticker.toUpperCase() === T);
      return mine.find((t) => LIVE.has(String(t.status))) ?? mine[0] ?? null;
    };

    // A passed or dropped thesis is told by its line, from the one loader (one query per kind for all of them).
    const ended = tickers.map(thesisOf).filter((t): t is NonNullable<typeof t> => t != null && !LIVE.has(String(t.status)));
    const { loadPassedFacts } = await import("@/lib/agent/passed-line-load");
    const lines = ended.length
      ? await loadPassedFacts({ id: { in: ended.map((t) => t.id) } }, { limit: ended.length, quotes: args.quotes }).catch(() => ({ lines: [] as PassedFacts[] }))
      : { lines: [] as PassedFacts[] };
    const lineById = new Map(lines.lines.map((l) => [l.thesisId, l]));

    // The position we hold on each: the one its thesis's orders name (the one link), never the stock's by analyst.
    const { positionsOfTheses } = await import("@/lib/trading/position-thesis");
    const shownIds = tickers.flatMap((T) => thesisOf(T)?.id ?? []);
    const linked = shownIds.length ? await positionsOfTheses(shownIds) : new Map<string, string>();
    const open = linked.size
      ? await prisma.position.findMany({
          where: { id: { in: [...linked.keys()] }, status: "OPEN" },
          select: { id: true, quantity: true, avgCost: true, openedAt: true, direction: true },
        })
      : [];

    for (const T of tickers) {
      const thesis = thesisOf(T);
      const position = thesis ? open.find((o) => linked.get(o.id) === thesis.id) : undefined;
      out.set(T, {
        ticker: T,
        loaded: true,
        thesis: thesis
          ? {
              id: thesis.id,
              status: String(thesis.status),
              direction: thesis.direction,
              conviction: thesis.conviction,
              coreBelief: thesis.coreBelief,
              retiredReason: thesis.retiredReason,
              catalystDate: thesis.catalystDate,
              researchUpdatedAt: thesis.researchUpdatedAt,
              ...(LIVE.has(String(thesis.status)) ? {} : { ended: lineById.get(thesis.id) ?? null }),
            }
          : null,
        trades: shownOf(ownClosed, T).map(toTrade),
        otherSeatTrades: shownOf(otherClosed, T).map(toTrade),
        otherSeatCoverage: [
          ...new Set(
            otherTheses
              .filter((t) => t.ticker.toUpperCase() === T)
              .map((t) => {
                const id = t.researchRun.agentConfigId;
                const who = (id && nameById.get(id)) || "another analyst";
                return `${who} (${statusWords(String(t.status))})`;
              }),
          ),
        ],
        openPosition: position ? { quantity: position.quantity, avgCost: position.avgCost, openedAt: position.openedAt, direction: position.direction } : null,
      });
    }
    return out;
  } catch (err) {
    console.warn(`[context-bundle] ticker history FAILED for ${tickers.join(", ")}:`, err instanceof Error ? err.message : err);
    return out;
  }
}

/** Pure: calendar days between entry and exit, when both are known. */
export function heldDaysOf(
  openedAt: Date | null,
  closedAt: Date | null,
): number | null {
  if (!openedAt || !closedAt) return null;
  const days = Math.round(
    (closedAt.getTime() - openedAt.getTime()) / 86_400_000,
  );
  return Number.isFinite(days) && days >= 0 ? days : null;
}

/** A closed position's facts, for the position writer. */
const soldFactsOf = (t: TickerTrade): SoldFacts => ({
  quantity: t.quantity ?? null,
  avgCost: t.entryPrice,
  openedAt: t.openedAt,
  closedAt: t.closedAt,
  closePrice: t.exitPrice,
  realizedPnl: t.realizedPnlUSD,
  cost: t.cost ?? null,
});

/**
 * Pure: our history with one name, as prose the agent reads inline.
 *
 * Returns null when there is genuinely nothing (a name we have never
 * touched) OR when the lookup failed — in both cases the caller should say
 * nothing rather than assert "no prior coverage," which would be a false
 * statement in the failure case.
 */
export function formatTickerHistory(h: TickerHistory, now: Date = new Date()): string | null {
  if (!h.loaded) return null;
  if (
    !h.thesis &&
    !h.trades.length &&
    !h.openPosition &&
    !h.otherSeatTrades.length &&
    !h.otherSeatCoverage.length
  ) {
    return null;
  }

  // Plain sentences, as the rest of the stock's facts read (expert review F2-5): no capitals, no codes, no ids.
  const parts: string[] = [];

  // A position in the position writer's words (lib/agent/position-line.ts): the same words as the stock table's and
  // get_theses'. The price and the account's value are the stock's own read's, so the shares, what we paid and when.
  if (h.openPosition) {
    parts.push(`We hold ${openPositionWords({ ...h.openPosition, peakPrice: null }, { price: null, equity: null, now })}.`);
  }

  if (h.trades.length) {
    const traded = h.trades
      .map((t) => {
        // Who or what sold it, in the app's words (sold-review.ts); nothing when the record doesn't say.
        const how = soldByWords(t.closeReason, t.closeSource);
        return `${soldPositionRow(soldFactsOf(t), now)}${how ? `, ${how}` : ""}`;
      })
      .join("; ");
    parts.push(`We traded it before, ${h.trades.length} closed position${h.trades.length === 1 ? "" : "s"}: ${traded}.`);
  }

  if (h.thesis) {
    const t = h.thesis;
    const facts = [
      t.direction ? String(t.direction).toLowerCase() : null,
      t.conviction ? `conviction ${String(t.conviction).toLowerCase()}` : null,
      t.researchUpdatedAt ? `researched ${fmtDay(t.researchUpdatedAt)}` : null,
      t.catalystDate ? `its event date ${fmtDay(t.catalystDate)}` : null,
    ].filter(Boolean);
    // A thesis still open is ours now. A passed or ended one is its line, written by the one function that writes
    // it for get_theses too (passedLine, lib/agent/passed-line.ts; docs/plans/TOOLS.md §2): when, why, that day's
    // close, the move since and the S&P since. Its id, on the line, is what watch_again, write_note and edit_triggers take.
    if (LIVE.has(String(t.status))) {
      parts.push(`Our thesis on it is ${statusWords(String(t.status), t.retiredReason)}${facts.length ? `: ${facts.join(", ")}` : ""}.`);
      parts.push(`The full thesis (${t.id}), with its opinion, KPIs, triggers and Activity, is one call away: get_theses(tickers: ["${h.ticker}"]).`);
    } else {
      parts.push(t.ended ? `Our last thesis on it: ${passedLine(t.ended)}.` : `Our last thesis on it: we ${endedVerb(String(t.status), t.retiredReason)} (${t.id}); its day and prices couldn't be read.`);
    }
  }

  if (h.otherSeatCoverage.length) {
    parts.push(`Another analyst on this account covers it: ${h.otherSeatCoverage.join(", ")}.`);
  }

  if (h.otherSeatTrades.length) {
    parts.push(
      `Other analysts have traded it: ${h.otherSeatTrades
        .map((t) => `${t.analystName}: ${soldPositionRow(soldFactsOf(t), now)}`)
        .join("; ")}.`,
    );
  }

  // The record only (expert review 2.4): the belief is on the stock's row, and the house rules already ask every note to say what changed since the last one.
  return parts.join(" ");
}

/** A day as the facts write one: "Apr 23, 2026". */
function fmtDay(d: Date | null): string {
  return d ? d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) : "on a day not recorded";
}

/** The statuses of a thesis still open. */
const LIVE = new Set(["WATCHING", "HOLDING", "PROMOTED"]);


/** A thesis's status as a sentence says it: "a watch", "passed on", "stopped watching", "sold". */
export function statusWords(status: string, retiredReason?: string | null): string {
  const said: Record<string, string> = { HOLDING: "a holding", WATCHING: "a watch", PASSED: "passed on", RETIRED: "ended", PROMOTED: "promoted to live" };
  // How a retired thesis ended is the screens' word for it (expert review 5.10-1), one table: lib/thesis-status.ts.
  const ended = status === "RETIRED" && retiredReason ? RETIRED_LABEL[retiredReason]?.toLowerCase() : undefined;
  return ended ?? said[status] ?? status.toLowerCase();
}

/** What we did, for "we ... it": "passed on it", "stopped watching it", "sold it", "replaced it with a newer thesis". */
function endedVerb(status: string, retiredReason?: string | null): string {
  if (status === "PASSED") return "passed on it";
  if (retiredReason === "DROPPED") return "stopped watching it";
  if (retiredReason === "SOLD") return "sold it";
  if (retiredReason === "REPLACED") return "replaced it with a newer thesis";
  return "ended it";
}

/**
 * Pure: prior coverage as ONE short line, for the tool row the user sees.
 *
 * The full paragraph belongs in the model-facing summary; rendering it in
 * the chat's ticker chip would produce a wall of prose where a one-line
 * status belongs.
 */
export function formatTickerHistoryShort(h: TickerHistory): string | null {
  if (!h.loaded) return null;
  const bits: string[] = [];

  if (h.openPosition) bits.push("held now");

  if (h.trades.length) {
    const net = h.trades.reduce((sum, t) => sum + (t.realizedPnlUSD ?? 0), 0);
    bits.push(
      `${h.trades.length} prior trade${h.trades.length === 1 ? "" : "s"} ${fmtUSD(net)} net`,
    );
  }

  if (h.otherSeatTrades.length) {
    bits.push(`${h.otherSeatTrades.length} by another analyst`);
  }

  if (h.thesis && !h.openPosition) {
    const status = String(h.thesis.status);
    bits.push(`${LIVE.has(status) ? "thesis" : "last thesis"} ${statusWords(status, h.thesis.retiredReason)}`);
  }

  return bits.length ? `Prior coverage: ${bits.join(", ")}.` : null;
}
