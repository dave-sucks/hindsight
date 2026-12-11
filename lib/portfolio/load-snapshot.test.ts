/**
 * loadPortfolioSnapshot through its own code, with the broker, the quotes and
 * the database stood in for. The case it exists for: at 10 PM ET on Nov 11 the
 * broker marked CEG at an after-hours $271.81 and called its day −1.1%, while
 * it closed at $274.73, up 2.6%. The snapshot takes the app's price (the close)
 * and the close's day. Stand-in shares and cash; the prices are public.
 */
const order = { findMany: jest.fn(), findFirst: jest.fn() };
jest.mock("@/lib/prisma", () => ({
  prisma: {
    position: { findMany: jest.fn(async () => [{ symbol: "CEG", analystId: "a1" }]) },
    agentConfig: { findMany: jest.fn(async () => [{ id: "a1", name: "Analyst One" }]) },
    order,
    thesis: {
      findMany: jest.fn(async () => [
        { ticker: "CEG", status: "HOLDING", conviction: "HIGH", createdAt: new Date("2026-06-01T14:00:00Z"), researchRun: { agentConfig: { name: "Analyst One" } } },
        { ticker: "WST", status: "WATCHING", conviction: "MEDIUM", coreBelief: "West compounds as margins recover. More follows.", triggers: [], createdAt: new Date("2026-08-12T14:00:00Z"), researchRun: { agentConfig: { name: "Analyst One" } } },
      ]),
    },
  },
}));
// Sixty closes at $250: CEG at $274.73 is +9.9% over 5 and 20 sessions.
jest.mock("@/lib/market-data/load-indicators", () => ({ loadIndicatorSnapshots: jest.fn(async () => new Map([["CEG", { closes: Array(60).fill(250) }]])) }));
jest.mock("@/lib/auth/account", () => ({ getOwnerUserId: jest.fn(async () => "user_owner") }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: jest.fn(async () => ({ keyId: "k", secretKey: "s", baseUrl: "https://broker.test" })) }));
jest.mock("@/lib/alpaca", () => ({
  getAccount: jest.fn(async () => ({ cash: "10000", equity: "999999", last_equity: "1" })),
  getAllPositions: jest.fn(async () => [
    // The broker's after-hours mark, which the snapshot must not use.
    { symbol: "CEG", qty: "10", side: "long", avg_entry_price: "282.006094", current_price: "271.81", market_value: "2718.1", unrealized_pl: "0", unrealized_plpc: "0", cost_basis: "2820.06" },
  ]),
  getFundingActivities: jest.fn(async () => [{ date: "2026-05-01", amount: 15_000 }]),
}));
const CLOSE_AT = Date.parse("2026-11-11T21:00:00Z") / 1000; // 4:00 PM ET, Nov 11
const getLiveQuotes = jest.fn();
jest.mock("@/lib/market-data/live-quote", () => ({ getLiveQuotes: (...a: unknown[]) => getLiveQuotes(...a) }));

import { loadPortfolioSnapshot, nyMidnight } from "./load-snapshot";
import { PROPOSED } from "@/lib/proposals/staged";

const NOW = new Date("2026-11-12T03:00:00Z"); // 10 PM ET, Nov 11
type Where = { status?: unknown; side?: string; positionId?: string; symbol?: string; position?: { analystId?: string }; createdAt?: { gt: Date } };

const OPENED = new Date("2026-10-28T14:00:00Z");
const SELL_WAITING = { id: "o3", symbol: "CEG", side: "SELL", intent: "CLOSE", quantity: 10, rationale: "CEG is under your sell line.", positionId: "p1", proposedPrice: 274, createdAt: new Date("2026-11-11T14:40:00Z"), position: { analystId: "a1", openedAt: OPENED } };
const BUY_WAITING = { id: "o9", symbol: "WST", side: "BUY", intent: "OPEN", quantity: 21, rationale: "WST is over its buy level.", positionId: "p9", proposedPrice: 300, createdAt: new Date("2026-11-11T14:35:00Z"), position: { analystId: "a1", openedAt: new Date("2026-11-11T14:35:00Z") } };
/** A sale proposed on the CEG holding, at its price. */
const saleOn = (id: string, at: string, price: number, status: string) => ({ id, symbol: "CEG", side: "SELL", intent: "CLOSE", status, createdAt: new Date(at), filledAt: null, proposedAt: new Date(at), proposedPrice: price });

beforeEach(() => {
  getLiveQuotes.mockReset().mockResolvedValue({ CEG: { quote: { c: 274.73, pc: 267.76, t: CLOSE_AT } } });
  order.findFirst.mockReset().mockResolvedValue({ filledAt: new Date("2026-10-28T14:00:00Z") });
  order.findMany.mockReset().mockImplementation(async ({ where }: { where: Where }) => {
    if (where.status === "AWAITING_APPROVAL") return [SELL_WAITING, BUY_WAITING];
    if (where.status === "FILLED") return [];
    // The sale's history: two expired before it, and it.
    if (where.positionId === "p1")
      return [saleOn("o1", "2026-11-09T14:40:00Z", 280, "EXPIRED"), saleOn("o2", "2026-11-10T14:40:00Z", 278, "EXPIRED"), saleOn("o3", "2026-11-11T14:40:00Z", 274, "AWAITING_APPROVAL")];
    // The buy's history, by analyst and stock since the stock's last fill: each proposal was its own position.
    if (where.symbol === "WST") return [{ createdAt: new Date("2026-10-29T14:35:00Z") }, { createdAt: new Date("2026-11-05T14:35:00Z") }, { createdAt: new Date("2026-11-11T14:35:00Z") }];
    return [];
  });
});

const load = () => loadPortfolioSnapshot({ accountId: "acct", environment: "LIVE", now: NOW }).then((s) => s!);

describe("the snapshot at 10 PM ET", () => {
  it("prices at the close and dates the day by it, not by the broker's after-hours mark", async () => {
    const s = await load();
    expect(s.day).toBe("2026-11-11");
    expect(s.live).toBe(false);
    const ceg = s.holdings[0];
    expect(ceg.price).toBe(274.73);
    expect(ceg.priceAt).toBe("2026-11-11T21:00:00.000Z");
    expect(ceg.move).toBeCloseTo(2.6031, 3);
    expect(s.value).toBeCloseTo(10_000 + 10 * 274.73, 6);
    expect(s.lifetime!.contributed).toBe(15_000);
  });

  it("looks for fills in that New York day only, scoped to the account", async () => {
    await load();
    const filled = order.findMany.mock.calls.map((c) => c[0]).find((a) => a.where.status === "FILLED");
    expect(filled.where.filledAt).toEqual({ gte: new Date("2026-11-11T05:00:00Z"), lt: new Date("2026-11-12T05:00:00Z") });
    expect(filled.where.position).toEqual({ accountId: "acct" });
  });

  it("counts a waiting sale's proposals by its position, and a waiting buy's by its analyst and stock since the last fill", async () => {
    const s = await load();
    expect(s.waiting).toEqual([
      // Each with when and at what price it was placed and the price now; the sale with the first sale on its holding (expert review 2.5-8).
      { side: "SELL", intent: "CLOSE", ticker: "CEG", shares: 10, placedAt: "2026-11-11T14:40:00.000Z", proposedPrice: 274, price: 274.73, firstSale: { at: "2026-11-09T14:40:00.000Z", price: 280, count: 3 }, firstProposed: "2026-11-09T14:40:00.000Z", times: 3, note: "CEG is under your sell line.", analyst: "Analyst One" },
      { side: "BUY", intent: "OPEN", ticker: "WST", shares: 21, placedAt: "2026-11-11T14:35:00.000Z", proposedPrice: 300, price: null, firstSale: null, firstProposed: "2026-10-29T14:35:00.000Z", times: 3, note: "WST is over its buy level.", analyst: "Analyst One" },
    ]);
    const buyQuery = order.findMany.mock.calls.map((c) => c[0]).find((a) => a.where.symbol === "WST");
    expect(buyQuery.where).toMatchObject({ side: "BUY", ...PROPOSED, position: { accountId: "acct", analystId: "a1" }, createdAt: { gt: new Date("2026-10-28T14:00:00Z") } });
    // The sale's holding is read once, for its history and its first sale (the lead's review of 2.5).
    expect(order.findMany.mock.calls.filter((c) => c[0].where.positionId === "p1")).toHaveLength(1);
  });

  it("a broker rejection on the holding was never a proposal: it isn't counted", async () => {
    const rejected = { ...saleOn("o0", "2026-11-08T14:40:00Z", 282, "REJECTED"), proposedAt: null, expiresAt: null, triggerIds: [] };
    const base = order.findMany.getMockImplementation()!;
    order.findMany.mockImplementation(async (args: { where: Record<string, unknown> }) => (args.where.positionId === "p1" ? [rejected, ...(await base(args))] : base(args)));
    const s = await load();
    expect(s.waiting[0]).toMatchObject({ ticker: "CEG", times: 3, firstProposed: "2026-11-09T14:40:00.000Z" });
    order.findMany.mockImplementation(base);
  });

  it("a stock with no trade that day (its quote is older) is flat", async () => {
    getLiveQuotes.mockResolvedValue({ CEG: { quote: { c: 274.73, pc: 267.76, t: Date.parse("2026-11-10T21:00:00Z") / 1000 } } });
    const s = await loadPortfolioSnapshot({ accountId: "acct", environment: "LIVE", now: new Date("2026-11-11T19:00:00Z") }); // 2 PM ET, in the session
    expect(s!.holdings[0].noTradeThatDay).toBe(true);
    expect(s!.dayChange!.dollars).toBe(0);
  });

  it("says what a trim or a closing sale made, a short's cover (a BUY) included; a short's open and add (SELLs) made nothing", async () => {
    const fill = (symbol: string, side: string, intent: string, price: number, direction: string, avgCost: number) =>
      ({ symbol, side, intent, quantity: 5, filledQty: 5, filledPrice: price, filledAt: new Date("2026-11-11T15:00:00Z"), position: { analystId: "a1", direction, avgCost } });
    order.findMany.mockImplementation(async ({ where }: { where: Where }) =>
      where.status === "FILLED"
        ? [fill("TSLA", "SELL", "OPEN", 400, "SHORT", 400), fill("TSLA", "SELL", "ADD", 410, "SHORT", 403), fill("RIVN", "BUY", "CLOSE", 10, "SHORT", 12), fill("CEG", "SELL", "PARTIAL_CLOSE", 290, "LONG", 282)]
        : [],
    );
    const s = await load();
    expect(s.trades.map((t) => [t.ticker, t.intent, t.made])).toEqual([["TSLA", "OPEN", undefined], ["TSLA", "ADD", undefined], ["RIVN", "CLOSE", 10], ["CEG", "PARTIAL_CLOSE", 40]]);
  });

  it("a fill with no recorded price leaves the day unknown", async () => {
    order.findMany.mockImplementation(async ({ where }: { where: Where }) =>
      where.status === "FILLED" ? [{ symbol: "CEG", side: "BUY", quantity: 5, filledQty: 5, filledPrice: null, filledAt: new Date("2026-11-11T15:00:00Z"), position: { analystId: "a1" } }] : [],
    );
    expect((await load()).dayChange).toBeNull();
  });
});

describe("New York's midnight", () => {
  it("is 5 AM UTC in winter and 4 AM UTC in summer, the switch days included", () => {
    expect(nyMidnight("2026-11-11").toISOString()).toBe("2026-11-11T05:00:00.000Z");
    expect(nyMidnight("2026-07-01").toISOString()).toBe("2026-07-01T04:00:00.000Z");
    expect(nyMidnight("2026-03-08").toISOString()).toBe("2026-03-08T05:00:00.000Z");
    expect(nyMidnight("2026-11-01").toISOString()).toBe("2026-11-01T04:00:00.000Z");
  });

  it("puts the conviction and the 5- and 20-day moves on a holding", async () => {
    const plain = await loadPortfolioSnapshot({ accountId: "acct", environment: "LIVE", now: NOW });
    expect(plain!.holdings[0]).toMatchObject({ ticker: "CEG", conviction: "HIGH" });
    expect(plain!.holdings[0].move5dPct).toBeCloseTo(9.89, 1);
  });
});
