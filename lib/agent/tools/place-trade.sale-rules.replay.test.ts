/**
 * The setup's rules for the holding's sale are read on the sale the buy names
 * (place_trade's sell_if_below), never on a watch's Stop watching line, which
 * never sells (2026-11-16). One refuses: the sale is never further under the
 * buy than the analyst's widest stop (its stop when buying %, the owner's
 * setting, expert review 1.12-1), whatever the horizon. The other is a fact in
 * numbers, never a refusal (g-audit-too-volatile, Dec 4): a sale closer than
 * the setup's minimum ATR, with the account's overrides, is one an ordinary day
 * can reach, and the agent decides.
 *
 * DOCU, minted 2026-09-09 15:37 UTC by the PEAD Specialist: a buy at $62.50;
 * the chart that day (Alpaca bars through 09-08) had ATR(14) $2.94. Until
 * Dec 4 a $61 sale, 0.51 ATR from the buy, was refused; now the buy goes
 * through and its reply says so, through place_trade's real entry point, with
 * the 06:30 snapshot's ATR (only its ATR is read here).
 */
import { replayTool, thesisRow, agentConfigRow, accountRow, type Replay } from "@/lib/replay";
import { getSetup } from "@/lib/agent/knowledge/setups";
import { normalDayLine, playbookFloor, widestStopProblem } from "@/lib/agent/knowledge/playbooks";
import { autoStopPrice } from "@/lib/agent/position-sizing";

const AT = new Date("2026-09-09T15:37:00Z");
const SNAPSHOT = {
  id: "docu_0908",
  ticker: "DOCU",
  asOf: "2026-09-08",
  volumeFeed: "sip",
  computedAt: new Date("2026-09-09T10:30:00Z"),
  snapshot: { asOf: "2026-09-08", sma: { 20: 60, 50: 58, 150: 64, 200: 70 }, closes: [62.5], high20: 66, low20: 55, high52w: 107, low52w: 55, volumeAvg20: null, rsVsSpy: { "1M": 0, "3M": 0, "6M": 0 }, gaps: [], atr14: 2.94 },
};
const APPROVALS = { requireApprovalBuysPaper: true, requireApprovalSellsPaper: true, requireApprovalBuysLive: true, requireApprovalSellsLive: true };

async function buy(sale: number, opts: { horizon?: string; overrides?: Record<string, unknown>; widestPct?: number } = {}): Promise<Replay> {
  jest.useFakeTimers({ now: AT, doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  try {
    return await replayTool("place-trade", "placeTrade", {
      seed: {
        thesis: [thesisRow({ id: "thesis_DOCU", ticker: "DOCU", status: "WATCHING", direction: "LONG", horizon: opts.horizon ?? "TARGET", setupId: "PEAD", conviction: "MEDIUM" })],
        agentConfig: [agentConfigRow({ tradeSize: 8000, maxPositionTotal: 16000, ...(opts.widestPct ? { autoStopPct: opts.widestPct } : {}) })],
        account: [accountRow({ ...APPROVALS, setupOverrides: opts.overrides ?? {} })],
        tickerIndicators: [SNAPSHOT],
      },
      args: { ticker: "DOCU", direction: "LONG", entry_price: 62.5, sell_if_below: sale, sell_reason: "Under the gap-day low.", thesis_id: "thesis_DOCU" },
      ctx: { runMode: "INTRADAY_TACTICAL", runEnvironment: "PAPER", tradeSize: 8000, maxOpenPositions: 6 },
      quotes: { DOCU: 62.5 },
    });
  } finally {
    jest.useRealTimers();
  }
}

describe("DOCU 2026-09-09: PEAD's sale rules, read on the sale", () => {
  it("a sale at $61, 0.51 ATR from the $62.50 buy, is proposed, and the reply says in numbers that a normal day can reach it", async () => {
    const r = await buy(61);
    expect(r.refused).toBe(false);
    expect((r.db.store.order as Array<Record<string, unknown>>)[0]).toMatchObject({ floor: 61 });
    expect((r.result.data?.sizing as string[]).join(" ")).toContain(
      "A normal day can reach this stop: $61.00 is 2.4% (0.51 ATR) from the $62.50 buy, the stock moves $2.94 on a normal day (1 ATR, 4.7%), and Post-earnings drift puts its stop at least 1 ATR ($2.94, 4.7%) under the buy.",
    );
  });

  it("the sale under the $58.73 swing low, 1.3 ATR away, is proposed with no such line", async () => {
    const r = await buy(58.6);
    expect(r.refused).toBe(false);
    expect((r.db.store.order as Array<Record<string, unknown>>)[0]).toMatchObject({ floor: 58.6 });
    expect((r.result.data?.sizing as string[]).join(" ")).not.toContain("A normal day can reach this stop");
  });

  it("a 10% sale is past the analyst's 8% widest stop on every horizon; an analyst at 10% lets it through (expert review 1.12-1)", async () => {
    for (const horizon of ["TRADE", "TARGET"]) {
      const wide = await buy(56.25, { horizon });
      expect([horizon, wide.refusal?.message]).toEqual([horizon, expect.stringContaining("the sale $56.25 is 10.0% from the buy at $62.50 (the live price at this call), and this analyst's widest stop is 8% (the owner's setting): no lower than $57.50")]);
      expect(wide.refusal?.message).toContain("Or leave sell_if_below and sell_reason out, and code prices the floor from the chart, no further than the widest. Then call place_trade again.");
    }
    const widened = await buy(56.25, { horizon: "TARGET", widestPct: 10 });
    expect(widened.refused).toBe(false);
  });
});

describe("widestStopProblem: the one refusal, the owner's widest stop", () => {
  it("holds every playbook to the analyst's widest %", () => {
    expect(widestStopProblem({ entry: 62.5, stop: 50, widestPct: 8 })).toContain("this analyst's widest stop is 8%");
    expect(widestStopProblem({ entry: 62.5, stop: 50, widestPct: 10 })).toContain("this analyst's widest stop is 10% (the owner's setting): no lower than $56.25");
    expect(widestStopProblem({ entry: 62.5, stop: 57, widestPct: 10 })).toBeNull();
  });
  it("a sale at exactly the widest keeps it: $377.20 under a $410 buy at 8%", () => {
    expect(widestStopProblem({ entry: 410, stop: 377.2, widestPct: 8 })).toBeNull();
  });
  it("the floor it names is one it accepts: 8% under $20.07 rounds to $18.46, which is 8.02% under", () => {
    expect(widestStopProblem({ entry: 20.07, stop: 18.46, widestPct: 8 })).toBeNull();
    expect(widestStopProblem({ entry: 20.07, stop: 18.45, widestPct: 8 })).toContain("no lower than $18.46");
    const refused: number[] = [];
    for (const widestPct of [8, 10]) {
      for (let cents = 500; cents <= 20_000; cents++) {
        const entry = cents / 100;
        if (widestStopProblem({ entry, stop: autoStopPrice(entry, widestPct), widestPct })) refused.push(entry);
      }
    }
    expect(refused).toEqual([]);
  });
  it("so a buy that names no floor goes through at such a price, with its floor at the widest", async () => {
    jest.useFakeTimers({ now: AT, doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    try {
      const r = await replayTool("place-trade", "placeTrade", {
        seed: {
          thesis: [thesisRow({ id: "thesis_DOCU", ticker: "DOCU", status: "WATCHING", direction: "LONG", horizon: "TARGET", setupId: "PEAD", conviction: "MEDIUM" })],
          agentConfig: [agentConfigRow({ tradeSize: 8000, maxPositionTotal: 16000 })],
          account: [accountRow({ ...APPROVALS, setupOverrides: {} })],
          tickerIndicators: [SNAPSHOT],
        },
        args: { ticker: "DOCU", direction: "LONG", entry_price: 20.07, thesis_id: "thesis_DOCU" },
        ctx: { runMode: "INTRADAY_TACTICAL", runEnvironment: "PAPER", tradeSize: 8000, maxOpenPositions: 6 },
        quotes: { DOCU: 20.07 },
      });
      expect(r.refused).toBe(false);
      expect((r.db.store.order as Array<Record<string, unknown>>)[0]).toMatchObject({ floor: 18.46 });
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("normalDayLine: a fact, never a refusal", () => {
  const pead = getSetup("PEAD")!;
  it("is silent with no ATR, or a stop at least the playbook's distance away", () => {
    expect(normalDayLine({ setup: pead, entry: 62.5, stop: 61, atr: null })).toBeNull();
    expect(normalDayLine({ setup: pead, entry: 62.5, stop: 58.6, atr: 2.94 })).toBeNull();
  });
  it("reads the account's minimum ATR override (production's Compounder runs at 2)", () => {
    const compounder = getSetup("COMPOUNDER_ACCUMULATION", { COMPOUNDER_ACCUMULATION: { minAtr: 2 } })!;
    expect(normalDayLine({ setup: compounder, entry: 100, stop: 95, atr: 3 })).toContain("at least 2 ATR ($6.00, 6.0%) under the buy");
  });
});

// Production's snapshots of 2026-11-20, with the owner's 2 ATR minimum: MU's 2 ATR is 20.8% of its close, GEV's 15.5%,
// CEG's 11.2%. Under a 10% widest stop none of the three has a stop at least 2 ATR away. Until Dec 4 the buy was
// refused; now the stop sits at the widest and the run is told, in numbers, that an ordinary day can reach it.
describe("a stock whose minimum distance is past the analyst's widest stop", () => {
  const compounder = getSetup("COMPOUNDER_ACCUMULATION", { COMPOUNDER_ACCUMULATION: { minAtr: 2 } })!;

  it("the stop code prices sits at the widest, and its note says an ordinary day can reach it (MU, GEV, CEG)", () => {
    const mu = playbookFloor({ setup: compounder, entry: 594.51, chart: null, atr: 61.84, widestPct: 10 });
    expect(mu).toEqual({
      price: 535.06,
      note: "The stop is this analyst's widest, 10% under the buy at $535.06, the furthest your setting allows. A normal day can reach this stop: $535.06 is 10.0% (0.96 ATR) from the $594.51 buy, the stock moves $61.84 on a normal day (1 ATR, 10.4%), and Accumulation puts its stop at least 2 ATR ($123.68, 20.8%) under the buy.".replace("Accumulation", compounder.words.name),
    });
    expect("note" in playbookFloor({ setup: compounder, entry: 699.33, chart: null, atr: 54.34, widestPct: 10 }) && playbookFloor({ setup: compounder, entry: 699.33, chart: null, atr: 54.34, widestPct: 10 })).toMatchObject({ note: expect.stringContaining("($108.68, 15.5%)") });
    // At the playbook's own 1 ATR, CEG's widest is far enough: no line.
    expect(playbookFloor({ setup: getSetup("COMPOUNDER_ACCUMULATION")!, entry: 237.41, chart: null, atr: 13.32, widestPct: 10 })).toMatchObject({ note: expect.not.stringContaining("A normal day") });
  });

  it("says nothing with no ATR", () => {
    expect(playbookFloor({ setup: compounder, entry: 594.51, chart: null, atr: null, widestPct: 10 })).toMatchObject({ note: expect.not.stringContaining("A normal day") });
  });

  const muBuy = async (sale: number): Promise<Replay> => {
    jest.useFakeTimers({ now: new Date("2026-11-20T21:30:00Z"), doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    try {
      return await replayTool("place-trade", "placeTrade", {
        seed: {
          thesis: [thesisRow({ id: "thesis_MU", ticker: "MU", status: "WATCHING", direction: "LONG", horizon: "COMPOUNDER", setupId: "COMPOUNDER_ACCUMULATION", conviction: "HIGH" })],
          agentConfig: [agentConfigRow({ tradeSize: 10000, maxPositionTotal: 20000 })],
          account: [accountRow({ ...APPROVALS, setupOverrides: { COMPOUNDER_ACCUMULATION: { minAtr: 2 } } })],
          tickerIndicators: [{ ...SNAPSHOT, id: "mu_1120", ticker: "MU", asOf: "2026-11-20", snapshot: { ...SNAPSHOT.snapshot, asOf: "2026-11-20", closes: [594.51], atr14: 61.84 } }],
        },
        args: { ticker: "MU", direction: "LONG", entry_price: 594.51, sell_if_below: sale, sell_reason: "Under the last low.", thesis_id: "thesis_MU" },
        ctx: { runMode: "INTRADAY_TACTICAL", runEnvironment: "PAPER", tradeSize: 10000, maxOpenPositions: 6 },
        quotes: { MU: 594.51 },
      });
    } finally {
      jest.useRealTimers();
    }
  };

  it("place_trade takes a named stop at the analyst's 8% widest, and says an ordinary day can reach it: the agent decides", async () => {
    const r = await muBuy(546.95);
    expect(r.refused).toBe(false);
    expect((r.db.store.order as Array<Record<string, unknown>>)[0]).toMatchObject({ floor: 546.95 });
    expect((r.result.data?.sizing as string[]).join(" ")).toContain("A normal day can reach this stop: $546.95 is 8.0% (0.77 ATR) from the $594.51 buy, the stock moves $61.84 on a normal day (1 ATR, 10.4%)");
  });

  it("a named stop past the widest is still refused: the widest is the owner's setting", async () => {
    const r = await muBuy(520);
    expect(r.refused).toBe(true);
    expect(r.refusal?.message).toContain("this analyst's widest stop is 8% (the owner's setting): no lower than $546.95");
    expect(r.db.store.position ?? []).toHaveLength(0);
  });
});
