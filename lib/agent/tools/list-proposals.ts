/**
 * list_proposals — the approval queue as a first-class read.
 *
 * Trade-as-Proposal parks every agent-initiated trade behind a human gate:
 * `Order.status='AWAITING_APPROVAL'` (+ `Position.status='PENDING_APPROVAL'`
 * for a not-yet-approved OPEN). Before this tool existed the principal agent
 * had no way to answer "what's pending approval?" — it fell through to
 * `read_database` on `order`, which was itself broken (Order has no
 * `accountId` column), so the answer was two Prisma errors and a guess.
 *
 * This is the read side of the gate ONLY. Approve/reject stays with the
 * human — deliberately no write tool here. See docs/plans/TRADE_AS_PROPOSAL.md.
 *
 * The model reads one line a proposal (lib/agent/proposal-line.ts, the same
 * line a replayed case reads): the price then, the owner's answer and when,
 * a fill's price, the price now, the move since and the S&P since, and what
 * the answer made or lost. The screen keeps its rows. A cancel order (intent
 * CANCEL) is no proposal and is not listed. Vendor
 * calls a reply: one batched live quote for every stock and SPY (Alpaca's
 * snapshot; Finnhub only for a symbol Alpaca can't price), and one read of the
 * stored closes (`DailyPrice`).
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { getLiveQuotes } from "@/lib/market-data/live-quote";
import { etDateOf } from "@/lib/market-data/intraday-window";
import type { DayBar } from "@/lib/discovery/pick-grades";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { wasProposed } from "@/lib/proposals/staged";
import { moveOf } from "@/lib/proposals/move-card";
import { ORDER_INTENTS, ORDER_STATUSES, dayBound, isProposalFacts, priceNowOf, proposalPrices, proposalsHeader, proposalsText, proposedOn, type PriceNow, type ProposalDetail, type ProposalFacts } from "@/lib/agent/proposal-line";
import { answeredAt } from "@/lib/thesis/activity-feed";
import type { ToolUIItem } from "@/lib/agent/tool-result";

/** Display tag per intent — TRIM reads better than PARTIAL_CLOSE in a chip. */
const INTENT_TAG: Record<string, string> = {
  OPEN: "BUY",
  ADD: "ADD",
  CLOSE: "SELL",
  PARTIAL_CLOSE: "TRIM",
  MOVE: "MOVE",
};

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a New York date, YYYY-MM-DD");

/** What the screen and the model read: the line's facts, the header's counts, and the screen's rows. */
interface ProposalsData {
  items: ToolUIItem[];
  status: string;
  proposals: ProposalFacts[];
  more: number;
}

export const listProposals = defineTool({
  description:
    "The trades proposed to the owner, one line each: the stock, side and shares, analyst, the date and price proposed, his answer and when, the fill's price, the price now, the move since (from the fill once filled) and the S&P over the same days, what his answer made or lost in dollars on its shares, and its id. " +
    "No status: the ones waiting now. A status: the ones he answered (REJECTED declined, EXPIRED let run out, WITHDRAWN taken back by its analyst, FILLED approved). detail full adds each one's reason and how it ended. " +
    "It reads the run's own account, and only reads: approving or declining is the owner's, on the card.",
  schema: z.object({
    status: z
      .enum([...ORDER_STATUSES, "all"])
      .optional()
      .describe("Leave it out for the trades waiting now (AWAITING_APPROVAL); all for every one."),
    intent: z
      .enum(ORDER_INTENTS)
      .optional()
      .describe("Only buys (OPEN), adds (ADD), trims (PARTIAL_CLOSE), sales (CLOSE) or moves to another analyst (MOVE)."),
    since: ymd.optional().describe("Proposed on or after this New York date, YYYY-MM-DD."),
    until: ymd.optional().describe("Proposed on or before this New York date, YYYY-MM-DD."),
    analyst_id: z.string().optional(),
    ticker: z.string().optional(),
    detail: z.enum(["line", "full"]).optional().describe("line (the default): one line each. full: each one's reason and how it ended too."),
    limit: z.number().int().min(1).max(100).optional().describe("Default 50, newest first."),
  }),
  ui: "tool-ui" as const,
  groupId: "Reading",

  progressLabel: (args) =>
    args.ticker
      ? `Checking proposals for $${args.ticker.toUpperCase()}`
      : (args.status ?? "AWAITING_APPROVAL") === "AWAITING_APPROVAL"
        ? "Checking the approval queue"
        : "Listing proposals",

  // The model reads the lines; the screen keeps its rows.
  forModel: (result, input) => {
    const data = result.ok ? (result.data as Partial<ProposalsData> | undefined) : undefined;
    if (!data || !Array.isArray(data.proposals) || !data.proposals.every(isProposalFacts)) return result;
    return proposalsText({ proposals: data.proposals, status: data.status ?? "AWAITING_APPROVAL", more: data.more ?? 0 }, (input?.detail ?? "line") as ProposalDetail);
  },

  execute: async (args, ctx) => {
    const status = args.status ?? "AWAITING_APPROVAL";
    const take = args.limit ?? 50;
    const since = dayBound(args.since, false);
    const until = dayBound(args.until, true);

    // Order carries userId + positionId but NOT accountId — scope through
    // the position relation. (Getting this wrong is what broke read_database.)
    // A date bound reads when it was proposed: its card's time, else when the order was saved (proposedOn).
    const range = since || until ? { ...(since ? { gte: since } : {}), ...(until ? { lte: until } : {}) } : null;
    const where = {
      position: {
        accountId: ctx.accountId,
        ...(args.analyst_id ? { analystId: args.analyst_id } : {}),
      },
      ...(status === "all" ? {} : { status }),
      ...(args.intent ? { intent: args.intent } : {}),
      ...(args.ticker ? { symbol: args.ticker.toUpperCase() } : {}),
      ...(ctx.runEnvironment ? { environment: ctx.runEnvironment } : {}),
      AND: [
        // A cancel order is no proposal.
        { OR: [{ intent: null }, { intent: { not: "CANCEL" } }] },
        ...(range ? [{ OR: [{ proposedAt: range }, { proposedAt: null, createdAt: range }] }] : []),
      ],
    };
    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: { position: { include: { analyst: { select: { name: true } } } } },
        orderBy: { createdAt: "desc" },
        take,
      }),
      prisma.order.count({ where }),
    ]);

    // The prices: each stock's and SPY's stored closes from a week before the
    // oldest (its price then, when the proposal price wasn't saved, and the
    // S&P's start), and one batched live quote for all of them: the price in
    // the session, the last close after the bell (lib/market-data/live-quote.ts).
    const symbols = [...new Set(orders.map((o) => o.symbol.toUpperCase()))];
    const nowAt = new Date();
    let bars = new Map<string, DayBar[]>();
    let quotes: Awaited<ReturnType<typeof getLiveQuotes>> = {};
    if (orders.length > 0) {
      const oldest = new Date(Math.min(...orders.map((o) => proposedOn(o).getTime())));
      const from = etDateOf(new Date(oldest.getTime() - 7 * 86_400_000));
      const creds = ctx.alpacaCreds ?? (await resolveAlpacaCredentials(ctx.userId, ctx.runEnvironment ?? "PAPER")) ?? undefined;
      [bars, quotes] = await Promise.all([
        loadDailyBars([...symbols, BENCHMARK], from).catch(() => new Map<string, DayBar[]>()),
        getLiveQuotes([...symbols, BENCHMARK], { caller: "other", creds, now: nowAt }),
      ]);
    }
    /** The price now: the quote (live in the session, else its session's close), or the last stored close. */
    const priceNow = (symbol: string): PriceNow | null => priceNowOf(quotes[symbol]?.quote, bars.get(symbol) ?? [], nowAt);
    const spy = bars.get(BENCHMARK) ?? [];
    const spyNow = priceNow(BENCHMARK)?.price ?? null;

    const proposals: ProposalFacts[] = orders.map((o) => ({
      id: o.id,
      symbol: o.symbol.toUpperCase(),
      intent: o.intent,
      side: o.side,
      direction: o.position.direction,
      quantity: o.quantity,
      analyst: o.position.analyst?.name ?? null,
      analystId: o.position.analystId,
      moveTo: moveOf(o.move)?.toAnalyst ?? null,
      status: o.status,
      proposed: wasProposed(o),
      createdAt: o.createdAt.toISOString(),
      proposedAt: o.proposedAt?.toISOString() ?? null,
      answeredAt: wasProposed(o) ? (answeredAt(o)?.toISOString() ?? null) : null,
      proposedPrice: o.proposedPrice,
      // The S&P over the same days as the move: from the fill once filled.
      ...proposalPrices(proposedOn(o), bars.get(o.symbol.toUpperCase()) ?? [], spy, priceNow(o.symbol.toUpperCase()), spyNow, (o.status === "FILLED" && o.filledPrice != null ? o.filledAt : null) ?? proposedOn(o)),
      rationale: o.rationale,
      rejectionMessage: o.rejectionMessage,
      withdrawnReason: o.withdrawnReason,
      filledPrice: o.filledPrice,
      filledAt: o.filledAt?.toISOString() ?? null,
      expiresAt: o.expiresAt?.toISOString() ?? null,
    }));
    const more = Math.max(0, total - proposals.length);

    // The page's rows, in the run page's one table: what each would do to its position at today's price.
    const money = (n: number) => `${n < 0 ? "-" : "+"}$${Math.abs(n).toFixed(2)}`;
    const toned = (n: number, text: string) => (n === 0 ? text : { text, tone: n > 0 ? ("pos" as const) : ("neg" as const) });
    const word = (tag: string) => tag.charAt(0) + tag.slice(1).toLowerCase();
    const rows = orders.map((o) => {
      const pos = o.position;
      const currentPrice = priceNow(o.symbol.toUpperCase())?.price ?? pos.avgCost;
      const isLong = pos.direction === "LONG";
      const perShare = isLong ? currentPrice - pos.avgCost : pos.avgCost - currentPrice;
      const realizes = o.intent === "CLOSE" || o.intent === "PARTIAL_CLOSE" ? toned(perShare, money(perShare * o.quantity)) : "—";
      let stage: string;
      if (o.status === "AWAITING_APPROVAL" && o.expiresAt) {
        const hours = (o.expiresAt.getTime() - nowAt.getTime()) / 3_600_000;
        stage = hours <= 0 ? "expired" : `expires in ${hours.toFixed(1)}h`;
      } else if (o.status === "AWAITING_APPROVAL") {
        stage = `waiting ${Math.max(0, (nowAt.getTime() - o.createdAt.getTime()) / 3_600_000).toFixed(1)}h`;
      } else {
        stage = o.status.toLowerCase();
      }
      return {
        ticker: o.symbol,
        cells: [
          word(INTENT_TAG[o.intent ?? ""] ?? o.side),
          String(o.quantity),
          `$${currentPrice.toFixed(2)}`,
          toned(perShare, `${money(perShare * pos.quantity)} (${pos.avgCost > 0 ? ((perShare / pos.avgCost) * 100).toFixed(1) : "0.0"}%)`),
          realizes,
          o.environment === "LIVE" ? `${stage} · live` : stage,
          pos.analyst?.name ?? "—",
        ],
      };
    });
    const header = proposalsHeader(proposals.length, status, more);
    const items: ToolUIItem[] = [
      { kind: "generic", text: header },
      ...(rows.length ? [{ kind: "table" as const, columns: ["Side", "Shares", "Price now", "Position P&L", "Realizes", "Stage", "Analyst"], align: [1, 2, 3, 4], rows }] : []),
    ];

    const data: ProposalsData = { items, status, proposals, more };
    return { summary: header, data, sources: [] };
  },
});
