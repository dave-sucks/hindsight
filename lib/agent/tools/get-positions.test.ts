/**
 * get_positions (positions design, PR 4): the account in the snapshot's words, then the positions we sold, a row each
 * in the position writer's words, or the totals by analyst or playbook. The database, the account and the S&P's closes
 * are stand-ins.
 *
 * NVDA: 5 sh bought Nov 2 at $200, sold Dec 2 at $240 on its stop, its high $250: +$200 on $1,000.
 * AMD: 4 sh bought Nov 20 at $150, sold Dec 9 at $140, on Base breakout: −$40.
 * The S&P over each one's days, from the minute the buy filled to the minute of the sale: NVDA's, approved before the
 * open and filled at 10:00, $590 to $601.80.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/agent/sold-review", () => ({ soldByWords: () => "sold on its floor trigger" }));
jest.mock("@/lib/portfolio/load-snapshot", () => ({
  loadPortfolioSnapshot: jest.fn(async () => jest.requireActual("@/lib/agent/__fixtures__/portfolio-snapshot-standin").STANDIN_SNAPSHOT),
}));
jest.mock("@/lib/discovery/pick-grades-load", () => ({
  BENCHMARK: "SPY",
  loadDailyBars: jest.fn(async () =>
    new Map([["SPY", [["2026-10-30", 580], ["2026-11-30", 600], ["2026-12-01", 609], ["2026-12-10", 630]].map(([date, close]) => ({ date, open: close, close }))]]),
  ),
}));
jest.mock("@/lib/alpaca", () => ({
  ...jest.requireActual("@/lib/alpaca"),
  getFiveMinuteBars: jest.fn(async (_symbol: string, day: string) =>
    ({
      "2026-11-02": [{ at: Date.parse("2026-11-02T15:00:00Z"), open: 590, close: 591 }],
      "2026-12-02": [{ at: Date.parse("2026-12-02T20:00:00Z"), open: 601.8, close: 602 }],
    })[day] ?? [],
  ),
}));
jest.mock("@/lib/performance/load-setup-scorecard", () => ({
  SCORECARD_SINCE: new Date("2026-05-27T00:00:00Z"),
  loadClosedTrades: jest.fn(async () => [
    {
      id: "pos_nvda", symbol: "NVDA", quantity: 5, analyst: "Tech Leaders", setupId: null, environment: "PAPER", direction: "LONG",
      entry: 200, initialStop: 180, close: 240, peak: 250, realizedPnl: 200, cost: 1_000, outcome: "WIN", closeReason: "STOP",
      openedAt: new Date("2026-11-02T13:10:00Z"), closedAt: new Date("2026-12-02T20:00:00Z"),
    },
    {
      id: "pos_amd", symbol: "AMD", quantity: 4, analyst: "Chip Swings", setupId: "BASE_BREAKOUT", environment: "PAPER", direction: "LONG",
      entry: 150, initialStop: 140, close: 140, peak: 155, realizedPnl: -40, cost: 600, outcome: "LOSS", closeReason: "STOP",
      openedAt: new Date("2026-11-20T15:00:00Z"), closedAt: new Date("2026-11-28T20:00:00Z"),
    },
  ]),
}));

import { prisma } from "@/lib/prisma";
import { getPositions, positionsText } from "./get-positions";
import type { PositionGroupFacts, PositionRowFacts } from "@/lib/agent/position-line";
import { STANDIN_SNAPSHOT } from "@/lib/agent/__fixtures__/portfolio-snapshot-standin";
import { snapshotText } from "@/lib/portfolio/snapshot";

const db = prisma as unknown as Record<string, unknown>;
beforeAll(() => jest.useFakeTimers({ now: new Date("2026-12-11T20:00:00Z"), doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] }));
afterAll(() => jest.useRealTimers());
beforeEach(() => {
  db.agentConfig = { findMany: jest.fn(async () => [{ id: "a1", name: "Tech Leaders" }, { id: "a2", name: "Chip Swings" }]) };
  db.order = { findMany: jest.fn(async () => [{ positionId: "pos_nvda", closeSource: "price_monitor", quantity: 5, filledPrice: 200, filledAt: new Date("2026-11-02T15:00:00Z") }]) };
});

type Data = {
  account: string;
  header: string;
  rows: PositionRowFacts[];
  groups: PositionGroupFacts[];
  detail: "line" | "full";
  asOf: string;
  items: Array<{ kind: string; text?: string; columns?: string[]; rows?: Array<{ ticker?: string; cells: unknown[] }> }>;
};
const read = async (args: Record<string, unknown>): Promise<Data> => {
  const t = getPositions({ runId: "r", userId: "u", accountId: "a", runEnvironment: "PAPER", groupId: (g: string) => g } as never) as unknown as {
    execute: (a: unknown, o: unknown) => Promise<{ ok: boolean; data: Data }>;
  };
  const out = await t.execute(args, { toolCallId: "x", messages: [] });
  expect(out.ok).toBe(true);
  return out.data;
};

const NVDA_LINE =
  "NVDA · 5 sh, bought Nov 2 at $200.00, sold Dec 2 at $240.00, made +$200 (+20.0%), held 30 days · +2R · S&P +2.0% over the same days · 5.0 pts given back from the high · why it closed: stop · analyst Tech Leaders · playbook none [id pos_nvda]";

describe("get_positions: the account, then a row each", () => {
  it("opens with the account in the snapshot's words, then the record and the sold ones in the position writer's words", async () => {
    const data = await read({});
    expect(data.account).toBe(snapshotText(STANDIN_SNAPSHOT));
    const text = positionsText(data);
    expect(text.startsWith(`${snapshotText(STANDIN_SNAPSHOT)}\n\n`)).toBe(true);
    const lines = text.slice(snapshotText(STANDIN_SNAPSHOT).length + 2).split("\n");
    expect(lines[0]).toMatch(/^2 positions sold since 2026-05-27 on the paper book · 50% win \(1 of 2\)/);
    expect(lines[1]).toBe(NVDA_LINE);
    expect(lines[2]).toMatch(/^AMD · 4 sh, bought Nov 20 at \$150\.00, sold Nov 28 at \$140\.00, lost \$40/);
  });

  it("says neither the week, the month, the year nor the account's beta", async () => {
    const data = await read({});
    expect(data.account).not.toMatch(/past week|past month|past year|for each 1% the S&P moves/i);
  });

  it("draws the account and the same rows as the run page's one table, the ticker first", async () => {
    const data = await read({});
    expect(data.items[0]).toEqual({ kind: "generic", text: snapshotText(STANDIN_SNAPSHOT) });
    const table = data.items.find((i) => i.kind === "table")!;
    expect(table.columns).toEqual(["Position", "R", "S&P same days", "Given back from the high", "Why it closed", "Analyst", "Playbook"]);
    expect(table.rows!.map((r) => r.ticker)).toEqual(["NVDA", "AMD"]);
  });

  it("in full adds a sold one's high and who sold it", async () => {
    const data = await read({ detail: "full" });
    expect(positionsText(data)).toContain("· why it closed: stop · high while held $250.00 · sold on its floor trigger · analyst Tech Leaders");
  });

  it("since and until are the day it was sold", async () => {
    const data = await read({ since: "2026-12-01" });
    expect(data.rows.map((r) => r.symbol)).toEqual(["NVDA"]);
    expect(data.header).toMatch(/^1 position sold from 2026-12-01 on the paper book/);
  });

  it("a playbook reads the positions on it; none, the ones on no playbook", async () => {
    expect((await read({ playbook: "Base breakout" })).rows.map((r) => r.symbol)).toEqual(["AMD"]);
    expect((await read({ playbook: "none" })).rows.map((r) => r.symbol)).toEqual(["NVDA"]);
  });
});

describe("get_positions: the totals", () => {
  it("by analyst: the record, one line each", async () => {
    const data = await read({ group: "analyst" });
    expect(data.rows).toEqual([]);
    expect(data.groups.map((g) => [g.name, g.sold, g.made])).toEqual([["Tech Leaders", 1, 200], ["Chip Swings", 1, -40]]);
    expect(positionsText(data)).toMatch(/\nTech Leaders · 1 sold · made \+\$200 · 100% win · \+2R average · /);
  });

  it("by playbook names each playbook, none included", async () => {
    const data = await read({ group: "playbook" });
    expect(data.groups.map((g) => g.name).sort()).toEqual(["Base breakout", "none"]);
  });
});
