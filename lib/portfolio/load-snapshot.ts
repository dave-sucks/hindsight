/**
 * load-snapshot.ts — reads what the portfolio snapshot is made of (snapshot.ts):
 * the broker's cash, shares and average costs; the money put in; the account's
 * deposits and withdrawals; the app's prices; the day's fills
 * and the proposals waiting, from the orders; and who holds each stock. Read
 * only. A broker read that fails throws (the history excepted: without it
 * the money put in is missing): the caller says the snapshot couldn't be read.
 */
import { moveOf } from "@/lib/proposals/move-card";
import { prisma } from "@/lib/prisma";
import { getOwnerUserId } from "@/lib/auth/account";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { getAccount, getAllPositions, getFundingActivities, getPortfolioHistory, type AlpacaCredentials, type PortfolioHistoryPoint } from "@/lib/alpaca";
import { netContributedTotal, type FundingEvent } from "@/lib/portfolio/contributions";
import { getLiveQuotes, type LiveQuoteResult } from "@/lib/market-data/live-quote";
import { isMarketOpen } from "@/lib/market-hours";
import { loadIndicatorSnapshots } from "@/lib/market-data/load-indicators";
import { movePctOverSessions, type IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import { buildSnapshot, type PortfolioSnapshot, type SnapshotProposal } from "@/lib/portfolio/snapshot";
import { PROPOSED, wasProposed } from "@/lib/proposals/staged";
import { proposedPriceOf } from "@/lib/proposals/card-review";
import { firstSaleOf } from "@/lib/proposals/first-sale";
import { getStockGics, type StockGics } from "@/lib/universe/stock-gics";
import { saleDollars } from "@/lib/trading/sale-result";

/** Paper accounts start at this and have no transfers. */
const PAPER_SEED = 100_000;
/**
 * The statuses a proposal ends in, counted to say how many times a stock's
 * proposal has come back. Only orders that were proposals (they carry an
 * expiry): a broker's rejection of an order that was never proposed is
 * REJECTED too.
 */
const PROPOSAL_STATUSES = ["AWAITING_APPROVAL", "EXPIRED", "REJECTED"];

const nyDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const nyHour = (d: Date) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(d));

/** Midnight in New York, as an instant, for the day YYYY-MM-DD (4 AM UTC in summer, 5 AM in winter). */
export function nyMidnight(day: string): Date {
  for (const utcHour of [4, 5]) {
    const at = new Date(`${day}T0${utcHour}:00:00Z`);
    if (nyDay(at) === day && nyHour(at) === 0) return at;
  }
  return new Date(`${day}T05:00:00Z`);
}

/** The broker's record of the account: its value daily over its life and every 15 minutes over the last week, each [] when it couldn't be read, and its transfers, null when they couldn't be read. */
export interface BrokerHistory {
  daily: PortfolioHistoryPoint[];
  intraday: PortfolioHistoryPoint[];
  funding: FundingEvent[] | null;
}

/**
 * Reads the broker's history of the account once, for the money put in and
 * the dashboard's chart alike (periods.ts). Never throws: a part that fails
 * is empty. A paper account has no transfers.
 */
export async function loadBrokerHistory(creds: AlpacaCredentials, environment: "PAPER" | "LIVE"): Promise<BrokerHistory> {
  const [daily, intraday, funding] = await Promise.all([
    read("the account's daily history", () => getPortfolioHistory({}, creds)),
    // The same curve at 15 minutes, for 1D and 1W: Alpaca refuses intraday past about a week. Extended hours, so the day runs through pre-market and after-hours.
    read("the account's 15-minute history", () => getPortfolioHistory({ period: "1W", timeframe: "15Min", extendedHours: true }, creds)),
    loadFunding(creds, environment),
  ]);
  return { daily: daily ?? [], intraday: intraday ?? [], funding };
}

/** The account's transfers, null when they couldn't be read: all the snapshot needs of the broker's history. */
function loadFunding(creds: AlpacaCredentials, environment: "PAPER" | "LIVE"): Promise<FundingEvent[] | null> {
  return environment === "LIVE" ? read("the transfers", () => getFundingActivities(creds)) : Promise.resolve([]);
}

async function read<T>(what: string, get: () => Promise<T>): Promise<T | null> {
  try {
    return await get();
  } catch (err) {
    console.warn(`[snapshot] ${what} couldn't be read: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}

export async function loadPortfolioSnapshot(args: {
  accountId: string;
  environment: "PAPER" | "LIVE";
  now?: Date;
  /** The broker's history when the caller has it read already (the dashboard draws its chart from it); read here otherwise. */
  history?: Promise<BrokerHistory>;
}): Promise<PortfolioSnapshot | null> {
  const { accountId, environment } = args;
  const now = args.now ?? new Date();
  const userId = await getOwnerUserId(accountId);
  if (!userId) return null;
  const creds = (await resolveAlpacaCredentials(userId, environment).catch(() => null)) ?? undefined;
  if (!creds) return null;

  // The transfers run beside everything else and are waited for last: they never throw. The chart's curves are the dashboard's alone.
  const historyRead = args.history ?? loadFunding(creds, environment).then((funding): BrokerHistory => ({ daily: [], intraday: [], funding }));
  const [account, positions, open] = await Promise.all([
    getAccount(creds),
    getAllPositions(creds),
    prisma.position.findMany({ where: { accountId, environment, status: "OPEN" }, select: { symbol: true, analystId: true } }),
  ]);

  const live = isMarketOpen(now);
  const held = positions.map((p) => p.symbol.toUpperCase());
  // The session the prices are from: today while open; outside it, the newest close's day.
  const heldQuotes = await getLiveQuotes(held, { caller: "other", creds, now });
  const stamps = Object.values(heldQuotes).map((q) => q.quote?.t ?? 0);
  const day = live || !stamps.some((t) => t > 0) ? nyDay(now) : nyDay(new Date(Math.max(...stamps) * 1000));
  const from = nyMidnight(day);
  const to = new Date(from.getTime() + 24 * 3_600_000);

  const [fills, waiting] = await Promise.all([
    prisma.order.findMany({
      where: { environment, status: "FILLED", filledAt: { gte: from, lt: to }, position: { accountId } },
      select: { symbol: true, side: true, intent: true, quantity: true, filledQty: true, filledPrice: true, filledAt: true, position: { select: { analystId: true, direction: true, avgCost: true } } },
      orderBy: { filledAt: "asc" },
    }),
    prisma.order.findMany({
      where: { environment, status: "AWAITING_APPROVAL", position: { accountId } },
      select: { id: true, symbol: true, side: true, intent: true, quantity: true, rationale: true, positionId: true, createdAt: true, proposedPrice: true, move: true, position: { select: { analystId: true, openedAt: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  // A stock sold out that day has no holding, nor one a buy waits on: its price comes with the rest.
  const others = [...new Set([...fills, ...waiting].map((f) => f.symbol.toUpperCase()).filter((t) => !held.includes(t)))];
  const quotes: Record<string, LiveQuoteResult> = others.length ? { ...heldQuotes, ...(await getLiveQuotes(others, { caller: "other", creds, now })) } : heldQuotes;

  const analystIds = [...new Set([...open.map((p) => p.analystId), ...fills.map((f) => f.position.analystId), ...waiting.map((w) => w.position.analystId)])];
  const names = new Map(
    (await prisma.agentConfig.findMany({ where: { id: { in: analystIds } }, select: { id: true, name: true } })).map((a) => [a.id, a.name]),
  );
  const holderOf = new Map<string, string>();
  for (const p of open) {
    const name = names.get(p.analystId);
    const t = p.symbol.toUpperCase();
    if (name) holderOf.set(t, holderOf.has(t) && holderOf.get(t) !== name ? `${holderOf.get(t)}, ${name}` : name);
  }

  // Each waiting trade priced as the stock's row prices it (expert review 2.5-8): when it was proposed and at what price, and a sale since the first one on the holding. Read side by side.
  const priced = await proposedPriceOf(waiting, creds).catch(() => new Map<string, number>());
  const proposals: SnapshotProposal[] = await Promise.all(
    waiting.map(async (w) => {
      // A sale's holding: its orders read once, for its history and its first sale.
      const orders = w.side === "SELL" ? await positionOrders(w) : null;
      const [history, sale] = await Promise.all([proposalHistory(w, { accountId, environment }, names, orders), orders ? firstSaleOn(w, orders, creds) : null]);
      const now = quotes[w.symbol.toUpperCase()]?.quote?.c;
      return { ...history, intent: w.intent, ...(w.intent === "MOVE" ? { moveTo: moveOf(w.move)?.toAnalyst ?? null } : {}), placedAt: w.createdAt.toISOString(), proposedPrice: priced.get(w.id) ?? null, price: now && now > 0 ? now : null, firstSale: sale };
    }),
  );

  // Each holding's thesis (its conviction) and its chart numbers.
  const theses = await prisma.thesis
    .findMany({
      where: { status: "HOLDING", researchRun: { agentConfig: { accountId, tradingEnvironment: environment } } },
      select: { ticker: true, status: true, conviction: true, outlook: true },
      orderBy: { createdAt: "asc" },
    })
    // The account's numbers never wait on these: a holding's line is whole without them.
    .catch(() => []);
  const heldThesis = new Map(theses.map((t) => [t.ticker.toUpperCase(), t]));
  const [charts, gics] = await Promise.all([
    loadIndicatorSnapshots(held, now).catch(() => new Map<string, IndicatorSnapshot>()),
    // Each holding's saved GICS place (expert review 1.14-4); a holding's line is whole without it.
    getStockGics(held).catch(() => new Map<string, StockGics>()),
  ]);
  const move = (t: string, price: number | null, sessions: number) => (price != null && charts.get(t) ? movePctOverSessions(charts.get(t)!, price, sessions) : null);

  const unrecordedFills = [...new Set(fills.filter((f) => f.filledPrice == null).map((f) => f.symbol.toUpperCase()))];
  const history = await historyRead;
  const contributed = environment === "LIVE" ? (history.funding ? netContributedTotal(history.funding) : null) : PAPER_SEED;

  return buildSnapshot({
    day,
    live,
    at: now.toISOString(),
    cash: parseFloat(account.cash),
    contributed,
    holdings: positions.map((p) => {
      const t = p.symbol.toUpperCase();
      const q = quotes[t]?.quote;
      const size = Math.abs(parseFloat(p.qty)) || 0;
      const price = q && q.c > 0 ? q.c : null;
      // A quote from before the snapshot's day: the stock didn't trade that day, so its day is flat.
      const stale = price != null && q!.t > 0 && nyDay(new Date(q!.t * 1000)) < day;
      return {
        ticker: t,
        shares: p.side === "short" ? -size : size,
        avgCost: parseFloat(p.avg_entry_price),
        price,
        priceAt: price != null && q!.t > 0 ? new Date(q!.t * 1000).toISOString() : null,
        prevClose: stale ? price : q?.pc ?? null,
        noTradeThatDay: stale || undefined,
        brokerValue: Number.isFinite(parseFloat(p.market_value)) ? parseFloat(p.market_value) : null,
        analyst: holderOf.get(t) ?? null,
        move5dPct: move(t, price, 5),
        move20dPct: move(t, price, 20),
        conviction: heldThesis.get(t)?.conviction ?? null,
        outlook: heldThesis.get(t)?.outlook ?? null,
        gics: gics.get(t)?.place.subIndustry.code ?? null,
      };
    }),
    trades: fills
      .filter((f) => f.filledPrice != null)
      .map((f) => {
        const t = f.symbol.toUpperCase();
        return {
          at: f.filledAt!.toISOString(),
          side: f.side === "SELL" ? ("SELL" as const) : ("BUY" as const),
          intent: f.intent,
          direction: f.position.direction,
          ticker: t,
          shares: f.filledQty ?? f.quantity,
          price: f.filledPrice!,
          prevClose: quotes[t]?.quote?.pc ?? null,
          analyst: names.get(f.position.analystId) ?? null,
          // A trim or closing sale (a short's cover is a BUY): what it made, the way the fill books it (lib/trading/sale-result.ts).
          ...(f.intent === "CLOSE" || f.intent === "PARTIAL_CLOSE" ? { made: saleDollars(f.position, f.filledPrice!, f.filledQty ?? f.quantity) } : {}),
        };
      }),
    unrecordedFills,
    waiting: proposals,
  });
}

type Waiting = { id: string; symbol: string; side: string; intent: string | null; quantity: number; rationale: string | null; positionId: string; createdAt: Date; proposedPrice: number | null; position: { analystId: string; openedAt: Date } };

/** Every order on a waiting sale's holding, oldest first; null when they couldn't be read. */
async function positionOrders(w: Waiting) {
  try {
    return await prisma.order.findMany({
      where: { positionId: w.positionId },
      orderBy: { createdAt: "asc" },
      select: { id: true, symbol: true, side: true, intent: true, status: true, createdAt: true, filledAt: true, proposedAt: true, proposedPrice: true, expiresAt: true, triggerIds: true },
    });
  } catch (err) {
    console.warn(`[snapshot] the orders on ${w.symbol} couldn't be read:`, err instanceof Error ? err.message : err);
    return null;
  }
}
type PositionOrder = NonNullable<Awaited<ReturnType<typeof positionOrders>>>[number];

/** A waiting sale's first sale on the holding since its last buy or add filled, with its price; null when it is the first. */
async function firstSaleOn(w: Waiting, orders: PositionOrder[], creds: Parameters<typeof proposedPriceOf>[1]): Promise<SnapshotProposal["firstSale"]> {
  try {
    const sale = firstSaleOf(orders, w.position.openedAt);
    if (!sale || sale.first.id === w.id) return null;
    const price = (await proposedPriceOf([sale.first], creds)).get(sale.first.id) ?? null;
    return { at: sale.first.createdAt.toISOString(), price, count: sale.count };
  } catch (err) {
    console.warn(`[snapshot] the first sale on ${w.symbol} couldn't be read:`, err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * How many times this proposal has been made, and since when. A sale is the
 * same position each time. A buy makes a new position each time (an expired
 * one is set aside), so a buy is matched by its analyst, stock and side, since
 * the stock's last fill.
 */
async function proposalHistory(w: Waiting, book: { accountId: string; environment: string }, names: Map<string, string>, positionOrders: PositionOrder[] | null): Promise<SnapshotProposal> {
  const ticker = w.symbol.toUpperCase();
  let since: Date | null = null;
  if (w.side !== "SELL") {
    const lastFill = await prisma.order.findFirst({
      where: { environment: book.environment, symbol: w.symbol, status: "FILLED", position: { accountId: book.accountId } },
      orderBy: { filledAt: "desc" },
      select: { filledAt: true },
    });
    since = lastFill?.filledAt ?? null;
  }
  // A sale: the holding's orders already read. A buy: its analyst's proposals on the stock since the last fill.
  const history =
    w.side === "SELL" && positionOrders
      ? positionOrders.filter((o) => o.side === "SELL" && PROPOSAL_STATUSES.includes(o.status) && wasProposed(o))
      : await prisma.order.findMany({
          where:
            w.side === "SELL"
              ? { positionId: w.positionId, side: "SELL", status: { in: PROPOSAL_STATUSES }, ...PROPOSED }
              : {
                  environment: book.environment,
                  symbol: w.symbol,
                  side: w.side,
                  status: { in: PROPOSAL_STATUSES },
                  ...PROPOSED,
                  position: { accountId: book.accountId, analystId: w.position.analystId },
                  ...(since ? { createdAt: { gt: since } } : {}),
                },
          select: { createdAt: true },
        });
  const first = history.reduce((d, h) => (h.createdAt < d ? h.createdAt : d), w.createdAt);
  return {
    side: w.side === "SELL" ? "SELL" : "BUY",
    ticker,
    shares: w.quantity,
    firstProposed: first.toISOString(),
    times: Math.max(1, history.length),
    note: w.rationale?.trim() || null,
    analyst: names.get(w.position.analystId) ?? null,
  };
}
