/**
 * A trade's facts, read from its order: what `proposalLine` (lib/agent/proposal-line.ts) writes a trade's line from.
 * One loader for every reader of a trade, so `get_trades` and the reply of a tool that made or changed one (ER-150,
 * PR 4) say it in the same words: one batched live quote for every stock and SPY, and one read of the stored closes.
 */
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { getLiveQuotes } from "@/lib/market-data/live-quote";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { etDateOf } from "@/lib/market-data/intraday-window";
import type { DayBar } from "@/lib/discovery/pick-grades";
import { PROPOSED, wasProposed } from "@/lib/proposals/staged";
import { loadSpyAt } from "@/lib/market-data/spy-at";
import { firstSaleOf } from "@/lib/proposals/first-sale";
import { lastCloseAt } from "@/lib/discovery/pick-grades";
import { moveOf } from "@/lib/proposals/move-card";
import { answeredAt } from "@/lib/thesis/activity-feed";
import { priceNowOf, proposalPrices, proposedOn, type PriceNow, type ProposalFacts } from "@/lib/agent/proposal-line";
import { playbookName } from "@/lib/agent/knowledge/setups";
import { parseExpectation } from "@/lib/agent/expectation";
import type { ToolContext } from "@/lib/agent/tool-context";

/** An order as a trade's line reads it: with its position and the analyst's name. */
export const ORDER_WITH_ANALYST = { position: { include: { analyst: { select: { name: true } } } } } as const;
export type OrderWithAnalyst = Prisma.OrderGetPayload<{ include: typeof ORDER_WITH_ANALYST }>;

/** The moment a trade's own price is from: its fill, once filled, else its proposal. Null when the proposal price wasn't saved: its price then is the last close before it. */
const pricedAt = (o: OrderWithAnalyst): Date | null =>
  (o.status === "FILLED" && o.filledPrice != null ? o.filledAt : null) ?? (o.proposedPrice != null ? proposedOn(o) : null);

/**
 * The orders' facts: each stock's and SPY's stored closes from a week before the oldest (its price then, when the
 * proposal price wasn't saved), SPY's price at the moment each trade's own price is from (`loadSpyAt`), and one
 * batched live quote for all of them: the price in the session, the last close after the bell
 * (lib/market-data/live-quote.ts). A buy or add names the playbook it was made on, the one its order kept with its
 * expectation (lib/agent/expectation.ts); any other order, its thesis's.
 */
export async function proposalFactsOf(orders: readonly OrderWithAnalyst[], ctx: Pick<ToolContext, "userId" | "alpacaCreds" | "runEnvironment">, nowAt: Date = new Date()): Promise<ProposalFacts[]> {
  if (orders.length === 0) return [];
  const symbols = [...new Set(orders.map((o) => o.symbol.toUpperCase()))];
  const oldest = new Date(Math.min(...orders.map((o) => proposedOn(o).getTime())));
  const from = etDateOf(new Date(oldest.getTime() - 7 * 86_400_000));
  const creds = ctx.alpacaCreds ?? (await resolveAlpacaCredentials(ctx.userId, ctx.runEnvironment ?? "PAPER")) ?? undefined;
  const thesisIds = [...new Set(orders.flatMap((o) => (o.thesisId ? [o.thesisId] : [])))];
  const [bars, quotes, theses] = await Promise.all([
    loadDailyBars([...symbols, BENCHMARK], from).catch(() => new Map<string, DayBar[]>()),
    getLiveQuotes([...symbols, BENCHMARK], { caller: "other", creds, now: nowAt }),
    thesisIds.length ? prisma.thesis.findMany({ where: { id: { in: thesisIds } }, select: { id: true, setupId: true } }) : Promise.resolve([]),
  ]);
  const setupOf = new Map(theses.map((t) => [t.id, t.setupId] as const));
  /** The price now: the quote (live in the session, else its session's close), or the last stored close. */
  const priceNow = (symbol: string): PriceNow | null => priceNowOf(quotes[symbol]?.quote, bars.get(symbol) ?? [], nowAt);
  const spy = bars.get(BENCHMARK) ?? [];
  const spyNow = priceNow(BENCHMARK)?.price ?? null;
  const spyAt = await loadSpyAt(orders.flatMap((o) => pricedAt(o) ?? []), spy, creds);
  const spyThen = (o: OrderWithAnalyst): number | null => {
    const at = pricedAt(o);
    return at ? spyAt(at) : (lastCloseAt(spy, proposedOn(o))?.close ?? null);
  };
  const histories = await historiesOf(orders, bars).catch((err) => {
    console.warn(`[trade facts] the waiting trades' history couldn't be read: ${err instanceof Error ? err.message : err}`);
    return new Map<string, NonNullable<ProposalFacts["history"]>>();
  });
  return orders.map((o) => ({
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
    ...proposalPrices(proposedOn(o), bars.get(o.symbol.toUpperCase()) ?? [], priceNow(o.symbol.toUpperCase()), { then: spyThen(o), now: spyNow }),
    rationale: o.rationale,
    rejectionMessage: o.rejectionMessage,
    withdrawnReason: o.withdrawnReason,
    filledPrice: o.filledPrice,
    filledAt: o.filledAt?.toISOString() ?? null,
    expiresAt: o.expiresAt?.toISOString() ?? null,
    avgCost: o.position.avgCost,
    history: histories.get(o.id) ?? null,
    // The stock table's word for it (`playbookName`): an order on no thesis, like a thesis filed under none, says "none".
    playbook: playbookName(parseExpectation(o.expectation)?.setupId ?? (o.thesisId ? setupOf.get(o.thesisId) : null)),
  }));
}

/** The statuses a proposal the owner saw ends in, or waits in: what "proposed before" counts. */
const PROPOSAL_STATUSES = ["AWAITING_APPROVAL", "EXPIRED", "REJECTED", "WITHDRAWN"];

/**
 * Each waiting trade's history, when it was proposed before (expert reviews 2.4-5, 2.5-8): how many times, this one
 * included, since the first, and the first one's price. A sale counts the sales proposed on the holding since its last
 * buy or add filled (`firstSaleOf`); a buy or add, its analyst's buys proposed on the stock, in the same account and
 * book, since the stock's last fill there. The first's price is its proposal price, else the last stored close before it.
 */
async function historiesOf(orders: readonly OrderWithAnalyst[], bars: Map<string, DayBar[]>): Promise<Map<string, NonNullable<ProposalFacts["history"]>>> {
  const out = new Map<string, NonNullable<ProposalFacts["history"]>>();
  const waiting = orders.filter((o) => o.status === "AWAITING_APPROVAL" && o.intent !== "MOVE");
  if (!waiting.length) return out;
  const priceOf = (symbol: string, x: { proposedPrice: number | null; proposedAt: Date | null; createdAt: Date }) =>
    x.proposedPrice ?? lastCloseAt(bars.get(symbol) ?? [], proposedOn(x))?.close ?? null;
  const set = (o: OrderWithAnalyst, first: { proposedPrice: number | null; proposedAt: Date | null; createdAt: Date }, times: number) => {
    if (times > 1) out.set(o.id, { since: proposedOn(first).toISOString(), times, price: priceOf(o.symbol.toUpperCase(), first) });
  };
  const sales = waiting.filter((o) => o.side === "SELL");
  const buys = waiting.filter((o) => o.side !== "SELL");
  const [positionOrders, fills, proposed] = await Promise.all([
    sales.length
      ? prisma.order.findMany({
          where: { positionId: { in: [...new Set(sales.map((o) => o.positionId))] } },
          orderBy: { createdAt: "asc" },
          select: { id: true, positionId: true, side: true, intent: true, status: true, createdAt: true, filledAt: true, proposedAt: true, proposedPrice: true },
        })
      : [],
    buys.length
      ? prisma.order.findMany({
          where: { symbol: { in: [...new Set(buys.map((o) => o.symbol))] }, status: "FILLED", position: { accountId: { in: [...new Set(buys.map((o) => o.position.accountId))] } } },
          select: { symbol: true, environment: true, filledAt: true, position: { select: { accountId: true } } },
        })
      : [],
    buys.length
      ? prisma.order.findMany({
          where: {
            symbol: { in: [...new Set(buys.map((o) => o.symbol))] },
            side: "BUY",
            status: { in: PROPOSAL_STATUSES },
            ...PROPOSED,
            position: { accountId: { in: [...new Set(buys.map((o) => o.position.accountId))] } },
          },
          orderBy: { createdAt: "asc" },
          select: { symbol: true, environment: true, createdAt: true, proposedAt: true, proposedPrice: true, position: { select: { accountId: true, analystId: true } } },
        })
      : [],
  ]);
  for (const o of sales) {
    const sale = firstSaleOf(positionOrders.filter((x) => x.positionId === o.positionId), o.position.openedAt);
    if (sale && sale.first.id !== o.id) set(o, sale.first, sale.count);
  }
  for (const o of buys) {
    const here = (x: { symbol: string; environment: string; position: { accountId: string } }) =>
      x.symbol === o.symbol && x.environment === o.environment && x.position.accountId === o.position.accountId;
    const last = fills.filter(here).reduce<Date | null>((d, f) => (f.filledAt && (!d || f.filledAt > d) ? f.filledAt : d), null);
    const mine = proposed.filter((x) => here(x) && x.position.analystId === o.position.analystId && (!last || x.createdAt > last));
    if (mine.length) set(o, mine[0], mine.length);
  }
  return out;
}

/** Each order's facts by its id, the orders read by the run's user: what `get_trades` writes its line from. */
export async function tradeFactsMap(orderIds: readonly string[], ctx: Pick<ToolContext, "userId" | "alpacaCreds" | "runEnvironment">): Promise<Map<string, ProposalFacts>> {
  if (!orderIds.length) return new Map();
  const orders = await prisma.order.findMany({ where: { id: { in: [...orderIds] }, userId: ctx.userId }, include: ORDER_WITH_ANALYST });
  return new Map((await proposalFactsOf(orders, ctx)).map((p) => [p.id, p] as const));
}

/** The facts of the orders named, on the run's own account: what `get_trades` writes each one's line and row from. */
export async function tradeFactsFor(orderIds: readonly string[], ctx: Pick<ToolContext, "userId" | "accountId" | "alpacaCreds" | "runEnvironment">): Promise<ProposalFacts[]> {
  if (!orderIds.length || !ctx.accountId) return [];
  const orders = await prisma.order.findMany({ where: { id: { in: [...orderIds] }, position: { accountId: ctx.accountId } }, include: ORDER_WITH_ANALYST, orderBy: { createdAt: "desc" } });
  return proposalFactsOf(orders, ctx);
}
