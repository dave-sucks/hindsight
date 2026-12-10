/**
 * Our history with one stock (getTickerHistory, formatTickerHistory): our
 * trades on it, the last thesis and what it believed, other seats' coverage.
 * get_stock_data attaches it to every research call, and the Writer reads it
 * in the stock's data. Fail-open: a read that fails yields nothing, never a
 * thrown error.
 */

import { soldByWords } from "@/lib/agent/sold-review";
import { RETIRED_LABEL } from "@/lib/thesis-status";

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
 * actually runs on every candidate at research time — get_stock_data —
 * and arrives whether or not the agent thought to ask.
 * ──────────────────────────────────────────────────────────────────────── */

export interface TickerTrade {
  /** Which seat took this trade. Null when it was this seat's own. */
  analystName: string | null;
  openedAt: Date | null;
  closedAt: Date | null;
  /** Calendar days held, when both ends are known. */
  heldDays: number | null;
  entryPrice: number | null;
  exitPrice: number | null;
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
    /**
     * A thesis no longer open: the day its status was set, the price then and the reason as it was written
     * (the pass's note, the closing note of a stopped watch). Absent on an open one. Expert review 5.10-5: an
     * analyst meeting a stock again starts from the last verdict and asks what changed since.
     */
    ended?: { on: Date; price: number | null; reason: string | null } | null;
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
  openPosition: { quantity: number; avgCost: number; openedAt: Date | null } | null;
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
  closedAt: true,
  closeReason: true,
  invalidReason: true,
  updatedAt: true,
} as const;

export async function getTickerHistory(args: {
  analystId: string;
  /** Account scope. Omit to fall back to this seat only. */
  accountId?: string | null;
  ticker: string;
}): Promise<TickerHistory> {
  const ticker = args.ticker.toUpperCase();
  const unread: TickerHistory = {
    ticker,
    thesis: null,
    trades: [],
    otherSeatTrades: [],
    openPosition: null,
    otherSeatCoverage: [],
    loaded: false,
  };

  try {
    const { prisma } = await import("@/lib/prisma");
    const [openThesis, newestThesis, ownClosed, otherClosed, open, otherTheses, names] =
      await Promise.all([
      // The seat's open thesis when it has one, else its newest. Newest
      // alone read a retired Nov 18 NVDA thesis over the Aug 30 holding, and
      // told Tech Leaders "we stopped watching it" on 33 shares (Dec 9).
      prisma.thesis.findFirst({
        where: { ticker, researchRun: { agentConfigId: args.analystId }, status: { in: ["WATCHING", "HOLDING", "PROMOTED"] } },
        orderBy: { createdAt: "desc" },
        select: THESIS_SELECT,
      }),
      prisma.thesis.findFirst({
        where: { ticker, researchRun: { agentConfigId: args.analystId } },
        orderBy: { createdAt: "desc" },
        select: THESIS_SELECT,
      }),
      // THIS seat's own trades, fetched separately and unconditionally.
      // Fetching the account's trades in one capped query and splitting
      // afterwards loses our own rows on a heavily-traded name: MU already
      // has 10 closes across 5 seats, so a busier desk's recent activity
      // could push this seat's own history out of the window — and that is
      // the single most important line in the block.
      prisma.position.findMany({
        where: {
          analystId: args.analystId,
          symbol: ticker,
          status: "CLOSED",
          closeReason: { notIn: ["RECONCILE_DUPLICATE", "PROMOTED"] },
        },
        orderBy: { closedAt: "desc" },
        take: 5,
        select: {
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
        },
      }),
      // Other seats on the same account, separately capped.
      args.accountId
        ? prisma.position.findMany({
            where: {
              accountId: args.accountId,
              analystId: { not: args.analystId },
              symbol: ticker,
              status: "CLOSED",
              closeReason: { notIn: ["RECONCILE_DUPLICATE", "PROMOTED"] },
            },
            orderBy: { closedAt: "desc" },
            take: 5,
            select: {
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
            },
          })
        : Promise.resolve([]),
      prisma.position.findFirst({
        where: { analystId: args.analystId, symbol: ticker, status: "OPEN" },
        select: { quantity: true, avgCost: true, openedAt: true },
      }),
      args.accountId
        ? prisma.thesis.findMany({
            where: {
              ticker,
              status: { in: ["WATCHING", "HOLDING", "PROMOTED"] },
              researchRun: {
                agentConfig: {
                  accountId: args.accountId,
                  id: { not: args.analystId },
                },
              },
            },
            orderBy: { createdAt: "desc" },
            select: { status: true, researchRun: { select: { agentConfigId: true } } },
          })
        : Promise.resolve([]),
      args.accountId
        ? prisma.agentConfig.findMany({
            where: { accountId: args.accountId },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
    ]);

    const thesis = openThesis ?? newestThesis;
    const nameById = new Map(names.map((n) => [n.id, n.name]));
    const toTrade = (c: (typeof ownClosed)[number]): TickerTrade => ({
      analystName:
        c.analystId === args.analystId
          ? null
          : (nameById.get(c.analystId) ?? "another analyst"),
      openedAt: c.openedAt,
      closedAt: c.closedAt,
      heldDays: heldDaysOf(c.openedAt, c.closedAt),
      entryPrice: c.avgCost,
      exitPrice: c.closePrice,
      realizedPnlUSD: c.realizedPnl,
      returnPct: returnPctOf(c),
      outcome: c.outcome,
      closeReason: c.closeReason,
      closeSource: c.closeSource,
    });

    // A thesis no longer open: the line that set its status says when, at what price and, on a pass, why.
    const done = thesis && !LIVE.has(String(thesis.status));
    const endLine = done
      ? await prisma.thesisUpdate.findFirst({
          where: { thesisId: thesis.id, fieldChanges: { path: ["status", "to"], equals: String(thesis.status) } },
          orderBy: { timestamp: "desc" },
          select: { timestamp: true, priceAtTime: true, rationale: true },
        }).catch(() => null)
      : null;
    const ended = done
      ? {
          on: endLine?.timestamp ?? thesis.closedAt ?? thesis.updatedAt,
          price: endLine?.priceAtTime ?? null,
          reason: thesis.closeReason?.trim() || thesis.invalidReason?.trim() || endLine?.rationale?.trim() || null,
        }
      : null;

    return {
      ticker,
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
            ended,
          }
        : null,
      trades: ownClosed.map(toTrade),
      otherSeatTrades: otherClosed.map(toTrade),
      otherSeatCoverage: [
        ...new Set(
          otherTheses.map((t) => {
            const id = t.researchRun.agentConfigId;
            const who = (id && nameById.get(id)) || "another analyst";
            return `${who} (${statusWords(String(t.status))})`;
          }),
        ),
      ],
      openPosition: open
        ? {
            quantity: open.quantity,
            avgCost: open.avgCost,
            openedAt: open.openedAt,
          }
        : null,
    };
  } catch (err) {
    console.warn(
      `[context-bundle] ticker history FAILED for ${ticker}:`,
      err instanceof Error ? err.message : err,
    );
    return unread;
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

/**
 * Pure: our history with one name, as prose the agent reads inline.
 *
 * Returns null when there is genuinely nothing (a name we have never
 * touched) OR when the lookup failed — in both cases the caller should say
 * nothing rather than assert "no prior coverage," which would be a false
 * statement in the failure case.
 */
export function formatTickerHistory(h: TickerHistory, opts: { lookup?: boolean } = {}): string | null {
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

  if (h.openPosition) {
    parts.push(
      `We hold ${h.openPosition.quantity} shares at $${h.openPosition.avgCost.toFixed(2)}${
        h.openPosition.openedAt ? `, bought ${fmtDay(h.openPosition.openedAt)}` : ""
      }.`,
    );
  }

  if (h.trades.length) {
    const traded = h.trades
      .map((t) => {
        const bought = `bought ${fmtDay(t.openedAt)}${t.entryPrice != null ? ` at $${t.entryPrice.toFixed(2)}` : ""}`;
        const sold = `sold ${fmtDay(t.closedAt)}${t.exitPrice != null ? ` at $${t.exitPrice.toFixed(2)}` : ""}`;
        const held = t.heldDays != null ? `, ${t.heldDays} day${t.heldDays === 1 ? "" : "s"} later` : "";
        const pnl = t.realizedPnlUSD != null ? fmtUSD(t.realizedPnlUSD) : "result unknown";
        const ret = t.returnPct != null ? ` (${t.returnPct > 0 ? "+" : ""}${t.returnPct}%)` : "";
        // Who or what sold it, in the app's words (sold-review.ts); nothing when the record doesn't say.
        const how = soldByWords(t.closeReason, t.closeSource);
        return `${bought} and ${sold}${held}, ${pnl}${ret}${how ? `, ${how}` : ""}`;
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
    // A thesis still open is ours now; a passed or ended one was the last, with when, the price then and why.
    const open = LIVE.has(String(t.status));
    if (open) {
      parts.push(`Our thesis on it is ${statusWords(String(t.status), t.retiredReason)}${facts.length ? `: ${facts.join(", ")}` : ""}.`);
    } else {
      const e = t.ended;
      const when = e ? ` on ${fmtDay(e.on)}${e.price != null ? ` at $${e.price.toFixed(2)}` : ""}` : "";
      parts.push(`Our last thesis on it: we ${endedVerb(String(t.status), t.retiredReason)}${when}${facts.length ? ` (${facts.join(", ")})` : ""}.`);
      if (e?.reason) parts.push(`Why, as written then: ${clip(e.reason)}`);
    }
    // Only for a reader that has get_theses (the Writer has not). Its id is what watch_again, write_note and edit_triggers take.
    if (opts.lookup !== false) {
      parts.push(
        open
          ? `The full thesis (${t.id}), with its opinion, KPIs, triggers and Activity, is one call away: get_theses(tickers: ["${h.ticker}"]).`
          : `Its line, with the move since against the S&P: get_theses(tickers: ["${h.ticker}"], status: ["${t.status}"], detail: "line"). The full prior thesis (${t.id}), with its opinion, KPIs, triggers and Activity: the same without detail.`,
      );
    }
  }

  if (h.otherSeatCoverage.length) {
    parts.push(`Another analyst on this account covers it: ${h.otherSeatCoverage.join(", ")}.`);
  }

  if (h.otherSeatTrades.length) {
    parts.push(
      `Other analysts have traded it: ${h.otherSeatTrades
        .map(
          (t) =>
            `${t.analystName}, closed ${fmtDay(t.closedAt)}, ${t.realizedPnlUSD != null ? fmtUSD(t.realizedPnlUSD) : "result unknown"}${
              t.returnPct != null ? ` (${t.returnPct > 0 ? "+" : ""}${t.returnPct}%)` : ""
            }`,
        )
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

/** A written reason, whole up to about 600 characters, else cut at the last sentence that fits. */
function clip(text: string, max = 600): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = cut.lastIndexOf(". ");
  return end > 200 ? cut.slice(0, end + 1) : `${cut.trimEnd()}...`;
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
