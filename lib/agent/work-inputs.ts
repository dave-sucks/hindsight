/**
 * What the work flag reads for a set of theses (needs-action.ts), loaded once
 * in batch: the live price, the resolved ladder, the open position, the
 * chart numbers, the activity back to the newest answer, the audit rows a
 * fire's repeat count reads, the principal's declined sale and
 * the account's equity. get_theses, the thesis sheet's quote route and
 * the work-list check (work-list-check.ts) all read it here, so every surface computes the same list
 * from the same inputs. Moved from get_theses, which loaded it this way.
 * What the flag math reads, the row keeps (step 8): the day's change, the
 * chart snapshot and the orders awaiting approval ride on the load too.
 *
 * Fail-soft as the read was: a lookup that throws leaves its fields empty
 * and says so; nothing here refuses anything.
 */
import { holdingFloor } from "@/lib/trading/holding-floor";
import { tradeFactsMap } from "@/lib/agent/proposal-facts-load";
import { proposalLine, type ProposalFacts } from "@/lib/agent/proposal-line";
import { prisma } from "@/lib/prisma";
import { analystOf } from "@/lib/agent/analyst-scope";
import { getBars, type AlpacaCredentials } from "@/lib/alpaca";
import { getLiveQuotes, type LiveQuoteResult } from "@/lib/market-data/live-quote";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { loadIndicatorSnapshots } from "@/lib/market-data/load-indicators";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import { loadLevelSources, resolveThesisLadder } from "@/lib/agent/triggers/load-levels";
import { loadSetupOverrides } from "@/lib/agent/knowledge/load-setup-overrides";
import type { SetupOverrides } from "@/lib/agent/knowledge/setup-overrides";
import { notExpired } from "@/lib/proposals/position-lock";
import { proposedPriceOf } from "@/lib/proposals/card-review";
import { parseExpectation, type Expectation } from "@/lib/agent/expectation";
import { isLadderEditUpdate } from "@/lib/agent/ladder-health";
import {
  declinedSaleWhere,
  declinedSaleWork,
  foldDeclines,
  isSystemicRejection,
  type DeclineRow,
  type DeclineSummary,
} from "@/lib/agent/declined-sale";
import { ACTIVITY_LINES, ACTIVITY_SELECT } from "@/lib/agent/stock-context-for";
import type { ActivityRow } from "@/lib/agent/stock-context";
import { FEED_ORDER_SELECT } from "@/lib/thesis/activity-feed.server";
import type { ProposalOrder } from "@/lib/thesis/activity-feed";
import { moveOf } from "@/lib/proposals/move-card";
import type { FireStreakUpdate } from "@/lib/agent/fire-streak";
import type { FloorStructure } from "@/lib/agent/floor-risk";
import { mostInOneStock } from "@/lib/agent/position-sizing";
import type { NeedsActionInput } from "@/lib/agent/needs-action";
import type { Trigger } from "@/lib/agent/triggers/types";
import { asFiredLine, type FiredLine } from "@/lib/proposals/staged";
import { termsOf, termsWords } from "@/lib/trading/order-terms";
import { positionsOfTheses } from "@/lib/trading/position-thesis";
import { loadAccountValue } from "@/lib/portfolio/load-account-value";

export interface WorkContext {
  userId?: string;
  /** The analyst whose rules the ladder inherits and whose positions count; none ⇒ each stock's own analyst (an account-wide read). */
  analystId?: string | null;
  runEnvironment?: "PAPER" | "LIVE";
  alpacaCreds?: AlpacaCredentials;
  /** A price the caller already fetched (price, unix-seconds stamp, the day's change in %), so the vendor is asked once. */
  prices?: Record<string, { price: number; t: number; dp: number | null }>;
}

/** The open position a held stock's flag reads. */
export interface OpenPosition {
  id: string;
  openedAt: Date;
  avgCost: number;
  quantity: number;
  peakPrice: number | null;
}

/** An order of this analyst's in the principal's queue: proposed, not yet approved. */
export interface PendingProposal {
  id: string;
  side: "BUY" | "SELL";
  /** OPEN, CLOSE, PARTIAL_CLOSE or ADD; null on an old row. */
  intent: string | null;
  quantity: number;
  createdAt: Date;
  expiresAt: Date | null;
  /** Why it was proposed: the analyst's note that became its reason, or the owner's chat's words. */
  rationale: string | null;
  /** The live price when it was proposed; null before 2026-11-14. */
  proposedPrice: number | null;
  /** The triggers whose fire made it. Empty when nothing fired. */
  triggerIds: string[];
  /** The line it fired on, priced at the fire (lib/proposals/staged.ts); null when no trigger made it. */
  firedLine?: FiredLine | null;
  /** Its order's limit, on a limit or stop limit (lib/trading/order-terms.ts). */
  limitPrice?: number | null;
  /** Its order: "Limit $227.17, Day". */
  orderWords?: string | null;
  /** A buy's floor, the "Sell if below" it was proposed with. */
  floor?: number | null;
  /** A move's card: the analyst it goes to (lib/proposals/move.ts); absent on a trade. */
  moveTo?: string | null;
  /** The position's direction: a short's trade words (Cover, Short). */
  direction?: string | null;
  /** Its line, the one `get_trades` gives it (`proposalLine`): the row says the trade in those words (ER-150). */
  line?: string | null;
}

/** A trade waiting for the owner on the stock under another thesis: another analyst's, found by the ticker on the account as the one-trade-per-stock rule finds it (lib/proposals/one-card.ts). */
export interface OtherCard {
  id: string;
  /** Its line, the one `get_trades` gives it (`proposalLine`). */
  line?: string | null;
  analyst: string | null;
  side: "BUY" | "SELL";
  intent: string | null;
  quantity: number;
  createdAt: Date;
  /** The price it was proposed at; on a card older than the saved price, the price then (proposedPriceOf). */
  proposedPrice: number | null;
  /** A buy's floor as its proposal names it; an add's, the holding's own floor trigger. */
  floor: number | null;
}

export interface WorkLoad {
  /** Each live thesis's work-flag input, the declined sale on it. */
  inputs: Map<string, NeedsActionInput>;
  /** What the read also shows from the same loads. */
  ladders: Map<string, Trigger[]>;
  livePrice: Record<string, number>;
  /** The quotes those prices came from, for the trigger check's read of the same stocks (check-read.ts). */
  quotes: Record<string, LiveQuoteResult>;
  priceAsOf: Record<string, string>;
  /** The day's change in %, per ticker, from the quote; absent when the quote had no prior close. */
  dayChange: Record<string, number>;
  /** The volume of the session the price belongs to, where the quote carries it. */
  dayVolume: Record<string, number>;
  priceFetchFailed: boolean;
  /** The 06:30 chart snapshot per upper-case ticker, the one the trigger check reads. */
  indicators: Map<string, IndicatorSnapshot>;
  positions: Map<string, OpenPosition>;
  /** The orders awaiting the principal's approval, per thesis. */
  proposals: Map<string, PendingProposal[]>;
  unapprovedExitCount: Map<string, number>;
  declines: Map<string, DeclineSummary>;
  recentLow: Map<string, number>;
  lastLadderEditAt: Map<string, Date>;
  equity: number | null;
  /** The activity read failed: open fires fall back to each stock's newest line. A caller that owes on fires fails loud. */
  activityFailed: boolean;
  /** Each live stock's proposals, newest first: their steps join the stock's feed (lib/thesis/activity-feed.ts). */
  proposalHistory: Map<string, ProposalOrder[]>;
  /** Per live thesis, the trades waiting on its ticker under another thesis (expert review 2.4). */
  otherCards: Map<string, OtherCard[]>;
  /** Per held thesis, what the buy that opened it expected (lib/agent/expectation.ts); none on a buy before it was kept. */
  expectations: Map<string, Expectation>;
  /** Per live thesis, its analyst's most in one stock, $ (the owner's setting): the stock table's Position cell weighs the holding against it. */
  mostInOne: Map<string, number>;
}

const LIVE = new Set(["HOLDING", "WATCHING", "PROMOTED"]);

export async function loadWorkInputs(thesisIds: string[], ctx: WorkContext, now: Date = new Date()): Promise<WorkLoad> {
  const theses = thesisIds.length
    ? await prisma.thesis.findMany({
        where: { id: { in: thesisIds } },
        select: {
          id: true, ticker: true, status: true, direction: true, setupId: true,
          triggers: true, triggerState: true, createdAt: true, lastReviewedAt: true,
          paperTenureDays: true, paperRealizedPnl: true, paperReviewCount: true, promotedAt: true,
          researchRun: { select: { agentConfigId: true } },
        },
      })
    : [];
  // The analyst each stock belongs to: the read's, or on an account-wide read
  // (the chat with no analyst) the stock's own, so every stock inherits its
  // own analyst's rules and counts its own analyst's position.
  const analystOfRow = (t: (typeof theses)[number]) => analystOf(t, ctx.analystId);
  const analystIds = Array.from(new Set(theses.map(analystOfRow).filter((id): id is string => !!id)));
  const live = theses.filter((t) => LIVE.has(t.status));
  const load: WorkLoad = {
    inputs: new Map(), ladders: new Map(), livePrice: {}, quotes: {}, priceAsOf: {}, dayChange: {}, dayVolume: {}, priceFetchFailed: false,
    indicators: new Map(), positions: new Map(), proposals: new Map(), unapprovedExitCount: new Map(), declines: new Map(), recentLow: new Map(),
    lastLadderEditAt: new Map(), equity: null, activityFailed: false, proposalHistory: new Map(),
    otherCards: new Map(), expectations: new Map(), mostInOne: new Map(),
  };

  // The live price, once, from the one place it comes from (live-quote): the
  // tape in the session, the last close outside it. Every stock read has its
  // price, whatever its thesis's status: a stock passed on or dropped that a
  // read names (the full sale's write-up reads its stock after the fill
  // retired it) is priced as one we hold or watch.
  // The day's change rides with it, for a trigger on the day's move.
  const dayChange = load.dayChange;
  if (theses.length > 0) {
    try {
      if (!ctx.prices) load.quotes = await getLiveQuotes(Array.from(new Set(theses.map((t) => t.ticker))), { caller: "other", creds: ctx.alpacaCreds });
      const quotes = ctx.prices
        ? Object.entries(ctx.prices).map(([ticker, q]) => [ticker, { c: q.price, t: q.t, dp: q.dp }] as const)
        : Object.entries(load.quotes).map(([ticker, r]) => [ticker, r.quote] as const);
      for (const [ticker, quote] of quotes) {
        if (!quote) continue;
        load.livePrice[ticker] = quote.c;
        if (quote.t > 0) load.priceAsOf[ticker] = new Date(quote.t * 1000).toISOString();
        if (typeof quote.dp === "number" && Number.isFinite(quote.dp)) dayChange[ticker] = quote.dp;
        const volume = (quote as { v?: number | null }).v;
        if (typeof volume === "number" && volume > 0) load.dayVolume[ticker] = volume;
      }
    } catch (err) {
      // getLiveQuotes does not throw; if it ever does, the caller shows the book in full.
      load.priceFetchFailed = true;
      console.warn("[work-inputs] live quote fetch failed; matching-now skipped:", err);
    }
  }

  // The resolved ladder: the stock's own triggers plus what it inherits from
  // the analyst and the account. A holding protected by an inherited floor
  // must not read as unprotected.
  const levelSources = await loadLevelSources(analystIds);

  // What the held-row flags and the Position cell measure against, per
  // analyst: its widest stop (its stop-when-buying %, else the account's),
  // how far under what we paid an agent's floor may sit and under a winner's
  // gain; its most in one stock; and the account's playbook numbers.
  // Fail-soft: without them those checks and the cell's comparison are absent.
  const widestOf = new Map<string, number>();
  const mostInOneOf = new Map<string, number>();
  let overrides: SetupOverrides = {};
  if (analystIds.length > 0) {
    try {
      const configs = await prisma.agentConfig.findMany({ where: { id: { in: analystIds } }, select: { id: true, accountId: true, autoStopPct: true, maxPositionTotal: true } });
      for (const c of configs) {
        const most = mostInOneStock(c);
        if (most != null) mostInOneOf.set(c.id, most);
      }
      const accountId = configs.find((c) => c.accountId)?.accountId ?? null;
      overrides = await loadSetupOverrides(accountId);
      const account = accountId ? await prisma.account.findUnique({ where: { id: accountId }, select: { autoStopPct: true } }) : null;
      for (const c of configs) {
        const pct = c.autoStopPct ?? account?.autoStopPct ?? null;
        if (pct != null && pct > 0) widestOf.set(c.id, pct);
      }
    } catch (err) {
      console.warn("[work-inputs] analyst settings lookup failed; the floor and size comparisons are absent:", err);
    }
  }
  for (const t of theses) load.ladders.set(t.id, resolveThesisLadder(t, levelSources.get(analystOfRow(t) ?? ""), `thesis=${t.id}`) as Trigger[]);

  // Each held thesis's open position: the one its orders name (the one link, lib/trading/position-thesis.ts),
  // never the stock's newest position by analyst, which mixes two analysts on one stock. Then the closes the
  // principal did not approve on it: rejected or left to expire. A protective one inside the window is a declined sale.
  const positions = load.positions;
  const heldIds = theses.filter((t) => t.status === "HOLDING").map((t) => t.id);
  let positionEnv: "PAPER" | "LIVE" | undefined;
  if (heldIds.length > 0) {
    try {
      const thesisOf = await positionsOfTheses(heldIds);
      const open = thesisOf.size
        ? await prisma.position.findMany({
            where: { id: { in: [...thesisOf.keys()] }, userId: ctx.userId, status: "OPEN", ...(ctx.runEnvironment ? { environment: ctx.runEnvironment } : {}) },
            select: { id: true, symbol: true, openedAt: true, avgCost: true, quantity: true, peakPrice: true, environment: true },
            orderBy: { openedAt: "desc" },
          })
        : [];
      const byThesis = new Map<string, (typeof open)[number]>();
      for (const p of open) {
        const id = thesisOf.get(p.id);
        if (id && !byThesis.has(id)) byThesis.set(id, p);
      }
      for (const t of theses) {
        const p = t.status === "HOLDING" ? byThesis.get(t.id) : undefined;
        if (!p) continue;
        positionEnv ??= p.environment as "PAPER" | "LIVE";
        const peak = p.peakPrice != null && Number.isFinite(Number(p.peakPrice)) ? Number(p.peakPrice) : null;
        positions.set(t.id, { id: p.id, openedAt: p.openedAt, avgCost: Number(p.avgCost), quantity: Number(p.quantity), peakPrice: peak });
      }
      const ids = Array.from(new Set(Array.from(positions.values(), (p) => p.id)));
      if (ids.length > 0) {
        // Every close the principal did not approve counts; a protective one
        // inside the window is a declined sale. Both from declined-sale.ts's
        // one definition of a decline.
        const declined = declinedSaleWhere(now);
        const closes = await prisma.order.findMany({
          where: { positionId: { in: ids }, side: "SELL", intent: declined.intent, status: declined.status, OR: declined.OR },
          orderBy: { createdAt: "desc" },
          select: { positionId: true, rejectionMessage: true, closeReason: true, createdAt: true, status: true, expiresAt: true, updatedAt: true },
        });
        const counts = new Map<string, number>();
        const declineRows = new Map<string, DeclineRow[]>();
        for (const o of closes) {
          if (isSystemicRejection(o.rejectionMessage)) continue;
          counts.set(o.positionId, (counts.get(o.positionId) ?? 0) + 1);
          if (o.closeReason === declined.closeReason && o.createdAt >= declined.createdAt.gte) {
            declineRows.set(o.positionId, [...(declineRows.get(o.positionId) ?? []), { createdAt: o.createdAt, rejectionMessage: o.rejectionMessage, status: o.status, expiresAt: o.expiresAt, updatedAt: o.updatedAt }]);
          }
        }
        for (const [thesisId, { id: posId }] of positions) {
          const n = counts.get(posId) ?? 0;
          if (n > 0) load.unapprovedExitCount.set(thesisId, n);
          const folded = foldDeclines(declineRows.get(posId) ?? []);
          if (folded) load.declines.set(thesisId, folded);
        }
      }
    } catch (err) {
      console.warn("[work-inputs] open-position / declined-close lookup failed:", err);
    }
  }

  // The orders awaiting the principal's approval on the live stocks, in one
  // query: a buy or add proposed and not yet approved, a sale in the queue.
  // The row says so, so a run does not propose it again (step 8). An order
  // carries its thesis since 2026-08-18; a proposal lives a day, so every
  // open one has it. One past its expiry waits for nothing, so it isn't listed.
  if (live.length > 0) {
    try {
      const awaiting = await prisma.order.findMany({
        where: {
          userId: ctx.userId, status: "AWAITING_APPROVAL", thesisId: { in: live.map((t) => t.id) },
          ...notExpired(now),
          ...(ctx.runEnvironment ? { environment: ctx.runEnvironment } : {}),
        },
        orderBy: { createdAt: "asc" },
        select: { id: true, thesisId: true, side: true, intent: true, quantity: true, createdAt: true, expiresAt: true, position: { select: { direction: true } }, rationale: true, proposedPrice: true, triggerIds: true, move: true, firedLine: true, orderType: true, limitPrice: true, stopPrice: true, timeInForce: true, floor: true },
      });
      for (const o of awaiting) {
        if (!o.thesisId) continue;
        const p: PendingProposal = {
          id: o.id, side: o.side === "SELL" ? "SELL" : "BUY", intent: o.intent ?? null, direction: o.position?.direction ?? null, quantity: Number(o.quantity), createdAt: o.createdAt, expiresAt: o.expiresAt ?? null,
          rationale: o.rationale?.trim() || null, proposedPrice: o.proposedPrice ?? null, triggerIds: o.triggerIds ?? [],
          ...(o.intent === "MOVE"
            ? { moveTo: moveOf(o.move)?.toAnalyst ?? null }
            : { firedLine: asFiredLine(o.firedLine), limitPrice: termsOf(o).limitPrice, orderWords: termsWords(termsOf(o)), floor: o.intent === "OPEN" ? (o.floor ?? null) : null }),
        };
        load.proposals.set(o.thesisId, [...(load.proposals.get(o.thesisId) ?? []), p]);
      }
    } catch (err) {
      console.warn("[work-inputs] awaiting-approval lookup failed:", err);
    }

    // The trades waiting on the same tickers under another thesis: another
    // analyst's card, which the one-trade-per-stock rule would meet (expert review 2.4).
    try {
      const others = await prisma.order.findMany({
        where: {
          userId: ctx.userId, status: "AWAITING_APPROVAL", symbol: { in: Array.from(new Set(live.map((t) => t.ticker))) },
          ...notExpired(now),
          ...(ctx.runEnvironment ? { environment: ctx.runEnvironment } : {}),
        },
        orderBy: { createdAt: "asc" },
        select: { id: true, symbol: true, thesisId: true, side: true, intent: true, quantity: true, createdAt: true, proposedPrice: true, floor: true, position: { select: { direction: true, avgCost: true, peakPrice: true, analyst: { select: { name: true } } } } },
      });
      const prices = await proposedPriceOf(others, ctx.alpacaCreds);
      // An add's floor is the holding's own trigger, on the thesis the add is for (g-floor-copy).
      const addTheses = others.filter((o) => o.intent === "ADD" && o.thesisId).map((o) => o.thesisId!);
      const triggersOf = new Map(
        addTheses.length
          ? (await prisma.thesis.findMany({ where: { id: { in: addTheses } }, select: { id: true, triggers: true } })).map((r) => [r.id, r.triggers] as const)
          : [],
      );
      const floorOf = (o: (typeof others)[number]): number | null => {
        if ((o.intent ?? "OPEN") === "OPEN") return o.floor ?? null;
        if (o.intent !== "ADD" || !o.thesisId || !o.position) return null;
        return holdingFloor({ direction: o.position.direction, avgCost: o.position.avgCost, peakPrice: o.position.peakPrice, triggers: triggersOf.get(o.thesisId) });
      };
      for (const t of live) {
        const cards = others
          .filter((o) => o.symbol === t.ticker && o.thesisId !== t.id)
          .map((o): OtherCard => ({
            id: o.id,
            analyst: o.position?.analyst?.name ?? null,
            side: o.side === "SELL" ? "SELL" : "BUY",
            intent: o.intent ?? null,
            quantity: Number(o.quantity),
            createdAt: o.createdAt,
            proposedPrice: prices.get(o.id) ?? null,
            floor: floorOf(o),
          }));
        if (cards.length) load.otherCards.set(t.id, cards);
      }
    } catch (err) {
      console.warn("[work-inputs] other analysts' waiting trades lookup failed:", err);
    }

    // A card older than the saved price (2026-11-14) takes the price then.
    const legacy = Array.from(load.proposals.values()).flat().filter((p) => p.proposedPrice == null);
    if (legacy.length) {
      const prices = await proposedPriceOf(legacy, ctx.alpacaCreds);
      for (const p of legacy) p.proposedPrice = prices.get(p.id) ?? null;
    }

    // Each waiting trade's line, the one get_trades gives it, with its history: the row says the trade in those
    // words, and nothing else writes a waiting trade (ER-150 final review, item 2). The stock's own trade leaves out
    // its playbook, which the row's first line names; a trade under another thesis names its own.
    const own: Array<{ id: string; line?: string | null }> = Array.from(load.proposals.values()).flat();
    const others: Array<{ id: string; line?: string | null }> = Array.from(load.otherCards.values()).flat();
    if (own.length + others.length && ctx.userId) {
      try {
        const facts = await tradeFactsMap([...own, ...others].map((c) => c.id), { userId: ctx.userId, alpacaCreds: ctx.alpacaCreds, runEnvironment: ctx.runEnvironment });
        const lineOf = (id: string, f: Partial<ProposalFacts> = {}) => { const p = facts.get(id); return p ? proposalLine({ ...p, ...f }) : null; };
        for (const c of own) c.line = lineOf(c.id, { playbook: null });
        for (const c of others) c.line = lineOf(c.id);
      } catch (err) {
        console.warn("[work-inputs] the waiting trades' lines couldn't be read:", err);
      }
    }
  }

  // A holding's buy: what it expected (kept on the order that opened it).
  if (positions.size > 0) {
    try {
      const posIds = Array.from(new Set(Array.from(positions.values(), (p) => p.id)));
      const orders = await prisma.order.findMany({
        where: { positionId: { in: posIds } },
        orderBy: { createdAt: "asc" },
        select: { id: true, positionId: true, side: true, intent: true, status: true, createdAt: true, filledAt: true, proposedAt: true, proposedPrice: true, expectation: true },
      });
      for (const [thesisId, pos] of positions) {
        const mine = orders.filter((o) => o.positionId === pos.id);
        const opened = mine.find((o) => (o.intent === "OPEN" || (o.intent == null && o.side === "BUY")) && o.expectation != null);
        const e = parseExpectation(opened?.expectation);
        if (e) load.expectations.set(thesisId, e);
      }
    } catch (err) {
      console.warn("[work-inputs] buy expectation lookup failed:", err);
    }
  }

  // The last ladder edit per held stock, from one capped scan of
  // CREATED/UPDATED rows. Truncated with no match ⇒ unknown; complete with no
  // match ⇒ the ladder was born with the thesis.
  const scanIds = theses.filter((t) => t.status === "HOLDING").map((t) => t.id);
  if (scanIds.length > 0) {
    try {
      const take = Math.min(40 * scanIds.length, 600);
      const rows = await prisma.thesisUpdate.findMany({
        where: { thesisId: { in: scanIds }, type: { in: ["CREATED", "UPDATED"] } },
        orderBy: { timestamp: "desc" },
        take,
        select: { thesisId: true, type: true, timestamp: true, fieldChanges: true },
      });
      const matched = new Set<string>();
      for (const r of rows) {
        if (!matched.has(r.thesisId) && isLadderEditUpdate(r.type, r.fieldChanges)) {
          load.lastLadderEditAt.set(r.thesisId, r.timestamp);
          matched.add(r.thesisId);
        }
      }
      if (rows.length < take) for (const t of theses) if (scanIds.includes(t.id) && !matched.has(t.id)) load.lastLadderEditAt.set(t.id, t.createdAt);
    } catch (err) {
      console.warn("[work-inputs] ladder-edit scan failed:", err);
    }
  }

  // The recent low (the recent HIGH for a short) since the ladder was last
  // edited, clamped to 5–30 days, for each stock with a declined sale: a
  // real level to offer for the line.
  await Promise.all(
    theses
      .filter((t) => t.status === "HOLDING" && load.declines.has(t.id))
      .map(async (t) => {
        try {
          const since = load.lastLadderEditAt.get(t.id);
          const days = Math.min(Math.max(since ? Math.ceil((now.getTime() - since.getTime()) / 86_400_000) : 30, 5), 30);
          const bars = await getBars(
            t.ticker,
            { start: new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10), end: now.toISOString().slice(0, 10) },
            ctx.alpacaCreds,
          );
          const isLong = t.direction !== "SHORT";
          const extremes = bars.map((b) => (isLong ? b.low ?? b.close : b.high ?? b.close)).filter((v): v is number => typeof v === "number" && v > 0);
          if (extremes.length > 0) load.recentLow.set(t.id, isLong ? Math.min(...extremes) : Math.max(...extremes));
        } catch (err) {
          console.warn(`[work-inputs] recent-low fetch failed for ${t.ticker}:`, err);
        }
      }),
  );

  // The account's value, when anything is held: every share of the account divides by it (lib/portfolio/account-value.ts),
  // and a floor's loss is judged against it.
  if (positions.size > 0 || load.otherCards.size > 0) {
    try {
      const env = ctx.runEnvironment ?? positionEnv;
      const creds = ctx.alpacaCreds ?? (env && ctx.userId ? await resolveAlpacaCredentials(ctx.userId, env) : null) ?? undefined;
      load.equity = await loadAccountValue(creds, now);
    } catch (err) {
      console.warn("[work-inputs] the account's value couldn't be read; floor-risk check skipped:", err);
    }
  }

  // The structure a floor could sit under, from the daily snapshot the evaluator reads.
  const structure = new Map<string, FloorStructure>();
  if (live.length > 0) {
    try {
      for (const [ticker, snap] of await loadIndicatorSnapshots(live.map((t) => t.ticker.toUpperCase()))) {
        load.indicators.set(ticker, snap);
        structure.set(ticker, { low20: snap.low20, sma20: snap.sma[20], sma50: snap.sma[50], sma200: snap.sma[200] });
      }
    } catch (err) {
      console.warn("[work-inputs] indicator snapshot load failed:", err);
    }
  }
  if (live.length === 0) return load;

  // The activity: one capped scan (40 lines a stock covers a month), and the
  // newest line alone for a stock the scan truncated away. The agent reads
  // it as one list (stock-context.ts); the situations read the whole scan.
  const liveIds = live.map((t) => t.id);
  const latest = new Map(
    (
      await prisma.thesisUpdate.findMany({
        where: { thesisId: { in: liveIds } },
        orderBy: { timestamp: "desc" },
        distinct: ["thesisId"],
        select: { id: true, thesisId: true, type: true, triggerId: true, timestamp: true, runId: true, summary: true, rationale: true, fieldChanges: true, priceAtTime: true },
      })
    ).map((u) => [u.thesisId, u]),
  );
  const streak = new Map<string, FireStreakUpdate[]>();
  const activity = new Map<string, ActivityRow[]>();
  try {
    const scan = await prisma.thesisUpdate.findMany({
      where: { thesisId: { in: liveIds } },
      orderBy: { timestamp: "desc" },
      take: Math.min(ACTIVITY_LINES * liveIds.length, 1200),
      select: ACTIVITY_SELECT,
    });
    for (const row of scan) {
      streak.set(row.thesisId, [...(streak.get(row.thesisId) ?? []), row]);
      activity.set(row.thesisId, [...(activity.get(row.thesisId) ?? []), { ...row, runMode: row.run?.mode ?? null }]);
    }
  } catch (err) {
    load.activityFailed = true;
    console.warn("[work-inputs] activity scan failed; open fires read from the newest line only:", err);
  }

  // Each stock's orders (every order carries its thesis since 2026-08-18):
  // their steps join the stock's feed, so the agent reads a proposed,
  // declined or expired sale, and a fill, as the owner sees it. Newest
  // first; a dozen a stock covers the window the scan does.
  try {
    const orders = await prisma.order.findMany({
      where: { thesisId: { in: liveIds } },
      orderBy: { createdAt: "desc" },
      take: Math.min(12 * liveIds.length, 600),
      select: { ...FEED_ORDER_SELECT, thesisId: true },
    });
    for (const o of orders) {
      if (!o.thesisId) continue;
      load.proposalHistory.set(o.thesisId, [...(load.proposalHistory.get(o.thesisId) ?? []), o as unknown as ProposalOrder]);
    }
  } catch (err) {
    console.warn("[work-inputs] proposal-history lookup failed; the feed goes without the proposals' steps:", err);
  }

  for (const t of live) {
    const price = load.livePrice[t.ticker];
    // No prior close to measure from: 0, which no move threshold matches.
    const quote = typeof price === "number" && price > 0 ? { price, changePct: dayChange[t.ticker] ?? 0 } : null;
    const pos = positions.get(t.id);
    const triggers = load.ladders.get(t.id) ?? [];
    const latestRow = latest.get(t.id);
    const input: NeedsActionInput = {
      thesis: {
        id: t.id, direction: t.direction, status: t.status, triggers, createdAt: t.createdAt,
        lastReviewedAt: t.lastReviewedAt,
        positionOpenedAt: pos?.openedAt ?? null,
        avgCost: pos && Number.isFinite(pos.avgCost) ? pos.avgCost : null,
        peakPrice: pos?.peakPrice ?? null,
        quantity: pos && pos.quantity > 0 ? pos.quantity : null,
        structure: structure.get(t.ticker.toUpperCase()) ?? null,
        floorWidthPct: widestOf.get(analystOfRow(t) ?? "") ?? null,
        paperTenureDays: t.paperTenureDays ?? null,
        paperRealizedPnl: t.paperRealizedPnl != null ? Number(t.paperRealizedPnl) : null,
        paperReviewCount: t.paperReviewCount ?? null, promotedAt: t.promotedAt ?? null,
      },
      activity: activity.get(t.id) ?? (latestRow ? [latestRow] : []),
      recentUpdates: streak.get(t.id),
      latestQuote: quote,
      now,
      hasPendingSaleProposal: (load.proposals.get(t.id) ?? []).some((p) => p.intent === "CLOSE" || p.intent === "PARTIAL_CLOSE"),
      equity: load.equity,
    };
    // A declined sale, judged against the ladder's floor and the live price.
    const decline = load.declines.get(t.id);
    if (decline) {
      const floor = holdingFloor({ direction: t.direction, avgCost: input.thesis.avgCost ?? null, price: quote?.price ?? null, peakPrice: pos?.peakPrice ?? null, triggers, now });
      input.declinedSale = declinedSaleWork({
        status: t.status, direction: t.direction, decline, floorPrice: floor, currentPrice: quote?.price ?? null,
        recentLow: load.recentLow.get(t.id) ?? null, now,
      });
    }
    load.inputs.set(t.id, input);
    const most = mostInOneOf.get(analystOfRow(t) ?? "");
    if (most != null) load.mostInOne.set(t.id, most);
  }
  return load;
}
