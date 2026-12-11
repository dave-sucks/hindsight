/**
 * get_positions (positions design, PR 4): the positions, open or sold, a row each in the position writer's words, or
 * the totals by analyst or playbook. The database, the prices and the S&P's closes are stand-ins.
 *
 * MU: 10 sh bought Dec 1 at $100, $120 now (+2% on the day), its high $125, on Base breakout.
 * NVDA: 5 sh bought Nov 2 at $200 with its floor at $180, sold Dec 2 at $240 on its stop, its high $250: +$200 on $1,000.
 * The S&P +5.0% over each one's days.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: jest.fn(async () => undefined) }));
jest.mock("@/lib/market-data/live-quote", () => ({ getLiveQuotes: jest.fn(async () => ({ MU: { quote: { c: 120, dp: 2 } } })) }));
jest.mock("@/lib/portfolio/load-account-value", () => ({ loadAccountValue: jest.fn(async () => 100_000) }));
jest.mock("@/lib/trading/sale-result", () => ({ ...jest.requireActual("@/lib/trading/sale-result"), positionCosts: jest.fn(async () => new Map([["pos_mu", 1_000], ["pos_nvda", 1_000]])) }));
jest.mock("@/lib/trading/position-thesis", () => ({ thesisOfPositions: jest.fn(async () => new Map([["pos_mu", "th_mu"]])) }));
jest.mock("@/lib/agent/sold-review", () => ({ soldByWords: () => "sold on its floor trigger" }));
jest.mock("@/lib/discovery/pick-grades-load", () => ({
  BENCHMARK: "SPY",
  loadDailyBars: jest.fn(async () =>
    new Map([["SPY", [["2026-10-30", 580], ["2026-11-30", 600], ["2026-12-01", 609], ["2026-12-10", 630]].map(([date, close]) => ({ date, open: close, close }))]]),
  ),
}));
jest.mock("@/lib/performance/load-setup-scorecard", () => ({
  SCORECARD_SINCE: new Date("2026-05-27T00:00:00Z"),
  loadClosedTrades: jest.fn(async () => [
    {
      id: "pos_nvda", symbol: "NVDA", quantity: 5, analyst: "Tech Leaders", setupId: null, environment: "PAPER", direction: "LONG",
      entry: 200, initialStop: 180, close: 240, peak: 250, realizedPnl: 200, cost: 1_000, outcome: "WIN", closeReason: "STOP",
      openedAt: new Date("2026-11-02T15:00:00Z"), closedAt: new Date("2026-12-02T20:00:00Z"),
    },
  ]),
}));

import { prisma } from "@/lib/prisma";
import { getPositions, positionsText } from "./get-positions";
import type { PositionGroupFacts, PositionRowFacts } from "@/lib/agent/position-line";

const db = prisma as unknown as Record<string, unknown>;
const positionFind = jest.fn(async () => [
  {
    id: "pos_mu", symbol: "MU", direction: "LONG", quantity: 10, avgCost: 100, openedAt: new Date("2026-12-01T15:00:00Z"), peakPrice: 125,
    realizedPnl: null, initialStop: 92, analyst: { name: "Tech Leaders" },
  },
]);
beforeAll(() => jest.useFakeTimers({ now: new Date("2026-12-11T20:00:00Z"), doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] }));
afterAll(() => jest.useRealTimers());
beforeEach(() => {
  positionFind.mockClear();
  db.position = { findMany: positionFind };
  db.thesis = { findMany: jest.fn(async () => [{ id: "th_mu", setupId: "BASE_BREAKOUT" }]) };
  db.order = {
    findMany: jest.fn(async (q: { where: { intent: string } }) =>
      q.where.intent === "OPEN"
        ? [{ positionId: "pos_mu", filledQty: 10, quantity: 10, filledPrice: 100 }, { positionId: "pos_nvda", filledQty: 5, quantity: 5, filledPrice: 200 }]
        : [{ positionId: "pos_nvda", closeSource: "price_monitor" }],
    ),
  };
});

type Data = { header: string; rows: PositionRowFacts[]; groups: PositionGroupFacts[]; detail: "line" | "full"; asOf: string; items: Array<{ kind: string; columns?: string[]; rows?: Array<{ ticker?: string; cells: unknown[] }> }> };
const read = async (args: Record<string, unknown>): Promise<Data> => {
  const t = getPositions({ runId: "r", userId: "u", accountId: "a", runEnvironment: "PAPER", groupId: (g: string) => g } as never) as unknown as {
    execute: (a: unknown, o: unknown) => Promise<{ ok: boolean; data: Data }>;
  };
  const out = await t.execute(args, { toolCallId: "x", messages: [] });
  expect(out.ok).toBe(true);
  return out.data;
};

const MU_LINE =
  "MU · open · 10 sh at $100.00 → $120.00 (+20.0%), worth $1,200 (+$200, +$24 on the day), 1.2% of the account; bought Dec 1, 10 days ago; high since we bought $125.00, now 4.0% under it · S&P +5.0% over the same days · analyst Tech Leaders · playbook Base breakout [id pos_mu]";
const NVDA_LINE =
  "NVDA · sold · 5 sh, bought Nov 2 at $200.00, sold Dec 2 at $240.00, made +$200 (+20.0%), held 30 days · +2R · S&P +5.0% over the same days · 5.0 pts given back from the high · why it closed: stop · analyst Tech Leaders · playbook none [id pos_nvda]";

describe("get_positions: a row each", () => {
  it("reads the open ones priced now and the sold ones with their record, each in the position writer's words", async () => {
    const data = await read({});
    const lines = positionsText(data).split("\n");
    expect(lines[0]).toMatch(/^1 open position, worth \$1,200 \(\+\$200\)\. 1 position sold since 2026-05-27 on the paper book · 100% win \(1 of 1\) · \+2R average/);
    expect(lines.slice(1)).toEqual([MU_LINE, NVDA_LINE]);
  });

  it("draws the same rows as the run page's one table, the ticker first", async () => {
    const data = await read({});
    const table = data.items.find((i) => i.kind === "table")!;
    expect(table.columns).toEqual(["Status", "Position", "Trims banked", "R", "S&P same days", "Given back from the high", "Why it closed", "Analyst", "Playbook"]);
    expect(table.rows!.map((r) => r.ticker)).toEqual(["MU", "NVDA"]);
  });

  it("in full adds the floor it opened with, the first buy, a sold one's high and who sold it", async () => {
    const data = await read({ detail: "full", status: "sold" });
    expect(positionFind).not.toHaveBeenCalled();
    expect(positionsText(data).split("\n")[1]).toContain(
      "· why it closed: stop · opened with its floor at $180.00 · first buy 5 sh at $200.00 · high while held $250.00 · sold on its floor trigger · analyst",
    );
  });

  it("since and until are the day bought for an open one and the day sold for a sold one", async () => {
    const data = await read({ since: "2026-12-02" });
    expect(data.rows.map((r) => r.symbol)).toEqual(["NVDA"]);
    expect(data.header).toMatch(/^No open positions\. 1 position sold from 2026-12-02 on the paper book/);
  });

  it("a playbook reads the positions on its stocks' theses; none, the ones on no playbook", async () => {
    expect((await read({ playbook: "Base breakout" })).rows.map((r) => r.symbol)).toEqual(["MU"]);
    expect((await read({ playbook: "none" })).rows.map((r) => r.symbol)).toEqual(["NVDA"]);
  });
});

describe("get_positions: the totals", () => {
  it("by analyst: the open ones' worth and gain, the sold ones' record, one line each", async () => {
    const data = await read({ group: "analyst" });
    expect(data.rows).toEqual([]);
    expect(data.groups).toHaveLength(1);
    expect(data.groups[0]).toMatchObject({ name: "Tech Leaders", open: 1, worth: 1_200, gain: 200, sold: 1, made: 200, winRatePct: 100 });
    expect(positionsText(data).split("\n")[1]).toMatch(/^Tech Leaders · 1 open · worth \$1,200 · gain \+\$200 · 1 sold · made \+\$200 · 100% win · \+2R average · /);
  });

  it("by playbook names each playbook, none included", async () => {
    const data = await read({ group: "playbook" });
    expect(data.groups.map((g) => [g.name, g.open, g.sold])).toEqual([["Base breakout", 1, 0], ["none", 0, 1]]);
  });
});
