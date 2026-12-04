/**
 * An Auto trigger trades with no analyst: the trigger run's own trade tool, called with the
 * trigger's arguments (doItCall), through its real entry point. Rows from production, 2026-10-22.
 *
 * TRV (Secular Compounder, watched): "Buy if above $398.70 · only on the close" fired at $398.95 on
 * 2026-10-21; it asked the analyst, who passed. Here it is an Auto-buy.
 * CORT (Catalyst Event PM, watched): a buy at $126.38 and a target, no floor.
 *
 * An Auto-buy names no sale: no one chose one, and a watch's line ends the watch, never sells. Since
 * 2026-11-19 it gets its playbook's floor, priced from the chart then and held to the playbook's floor
 * words (playbookFloor), each chart as a run read it that week (TRV's 10-21 trigger run, CORT's 10-22
 * morning run): CORT's swing low stands; TRV's base low is 14.4% under the buy, so its floor is 8% under the
 * buy, the higher of the two (expert review 1.3; until 2026-12-03 it was refused).
 * IOT (PEAD Specialist, held 300 @ $42.695, LIVE): an Auto-trim.
 */
import { replayTool, thesisRow, agentConfigRow, accountRow, positionRow, REPLAY_USER_ID, type Replay } from "@/lib/replay";
import { autoTradeLine, doItCall } from "./do-it";
import type { Trigger } from "./types";

const SECULAR = { id: "cmmqxola3000004lbj7c11bfn", name: "Secular Compounder", tradeSize: 10000, maxPositionTotal: 20000, maxOpenPositions: 10, riskPct: 1 };
const CATALYST = { id: "cmmmh0wxu000004js7yoyzvlf", name: "Catalyst Event PM", tradeSize: 8000, maxPositionTotal: 16000, maxOpenPositions: 5, riskPct: 1 };
const PEAD = { id: "cmnhxpjio000004jvox6kl6c7", name: "PEAD Specialist", tradeSize: 14000, maxPositionTotal: 28000, maxOpenPositions: 6, riskPct: 1 };
const APPROVALS = accountRow({ requireApprovalBuysLive: true, requireApprovalSellsLive: true, requireApprovalBuysPaper: true, requireApprovalSellsPaper: true });

const TRV_BUY: Trigger = { id: "6e111cb3-34f8-4d89-a2f5-f7ceff7f8f4b", action: "ENTER", fireMode: "DO_IT", predicate: { watch: "price", is: "above", value: 398.7, settings: { close: true } }, rationale: "I buy when it breaks above $398.70."};
const TRV = {
  id: "cmum3c72c000h04jp9ztyxxko", ticker: "TRV", status: "WATCHING", direction: "LONG", horizon: "COMPOUNDER", setupId: "BASE_BREAKOUT", conviction: "HIGH", scoring: { composite: 8 },
  entryPrice: 398.7, targetPrice: 431.5, stopLoss: 382.4, analystId: SECULAR.id,
  triggers: [
    TRV_BUY,
    { id: "aaf8dc78-a969-495d-ab0a-6bb95b55fe66", action: "STOP_WATCHING", fireMode: "ASK_NOW", predicate: { watch: "price", is: "below", value: 382.4, settings: { close: true } }, rationale: "Under the recent swing-high-turned-support area."},
    { id: "c5b67206-924c-4260-be2a-82918f32bbbd", action: "REVIEW", fireMode: "NEXT_MORNING", predicate: { watch: "price", is: "above", value: 431.5 }, rationale: "The 1.272 extension."},
  ],
};
const CORT = {
  id: "cmuhp4n4e000e04kx3vkxm5lr", ticker: "CORT", status: "WATCHING", direction: "LONG", horizon: "CATALYST", setupId: "PRE_CATALYST", conviction: "HIGH", scoring: { composite: 9 },
  entryPrice: 126.38, targetPrice: 152.11, stopLoss: null, analystId: CATALYST.id,
  triggers: [
    { id: "3e5db9a6-8ba6-46e6-8e00-d237ba4a7e7a", action: "ENTER", fireMode: "DO_IT", predicate: { watch: "price", is: "above", value: 126.38, settings: { close: true } }, rationale: "I buy when it breaks above $126.38."},
    { id: "94477111-596d-44f1-997a-fecd4e35cc90", action: "REVIEW", fireMode: "NEXT_MORNING", predicate: { watch: "price", is: "above", value: 152.11 }, rationale: "The 1.272 extension."},
  ],
};
const IOT_TRIM: Trigger = { id: "trim-test", action: "TRIM", fireMode: "DO_IT", trimPct: 30, predicate: { watch: "price", is: "above", value: 47.47 }, rationale: "Take some at the 52-week high."};
const IOT = {
  id: "cmu062bge000004jtd1aqp304", ticker: "IOT", status: "HOLDING", direction: "LONG", horizon: "TARGET", setupId: "NONE", conviction: "LOW", scoring: { composite: 8 },
  entryPrice: 42.695, targetPrice: 52, stopLoss: 41.42, analystId: PEAD.id,
  triggers: [{ id: "cf1e7fd0-8bcc-4629-b605-5d1da41735c2", action: "EXIT", fireMode: "DO_IT", predicate: { watch: "price", is: "below", value: 41.42 }, rationale: "Under the $41.42 floor."}, IOT_TRIM],
};
const IOT_POSITION = positionRow({ id: "cmv9m90g0000a06l3zv45o24s", symbol: "IOT", analystId: PEAD.id, environment: "LIVE", quantity: 300, initialQty: 300, avgCost: 42.695, peakPrice: 43.62, stopLoss: 41.42, targetPrice: 47 });

/** TRV's chart as its 10-21 trigger run read it, CORT's as the 10-22 morning run read it (get_stock_data), with each one's ATR. */
const CHARTS: Record<string, { chart: Record<string, unknown>; atr: number }> = {
  TRV: { atr: 7.78, chart: { price: 398.95, sma: { d50: { value: 370.18 } }, swings: { lastHigh: { price: 383.99, date: "2026-09-14" }, lastLow: { price: 353.79, date: "2026-10-01" } }, base: { pivot: 398.7, low: 341.52 }, range: { high20: 399.71, low20: 353.79, high52w: 399.71, low52w: 264.25 }, gaps: [{ date: "2026-10-16", direction: "DOWN", pct: -3.62, volumeRatio: 2.56, low: 368.63, mid: 379.77, high: 390.91 }] } },
  CORT: { atr: 4.83, chart: { price: 116.28, sma: { d50: { value: 115.8 } }, swings: { lastHigh: { price: 122.81, date: "2026-10-13" }, lastLow: { price: 108.41, date: "2026-09-18" } }, base: { pivot: 126.38, low: 107.79 }, range: { high20: 122.81, low20: 107.79, high52w: 126.38, low52w: 28.66 }, gaps: [] } },
};

const analystCtx = (a: typeof SECULAR) => ({ analystId: a.id, runMode: "INTRADAY_TACTICAL", runEnvironment: "LIVE", tradeSize: a.tradeSize, maxPositionTotal: a.maxPositionTotal, maxOpenPositions: a.maxOpenPositions });

/** `cash` is Alpaca's cash (null: it can't be read); `useMargin` the owner's setting, off unless a test turns it on. */
async function buy(stock: typeof TRV, analyst: typeof SECULAR, price: number, money: { cash?: number | null; useMargin?: boolean; waiting?: Record<string, unknown>[] } = {}, chart: boolean = true): Promise<Replay> {
  const call = doItCall({ trade: "BUY", trigger: stock.triggers[0] as Trigger, thesis: stock, price });
  expect(call.tool).toBe("place_trade");
  const c = CHARTS[stock.ticker];
  return replayTool("place-trade", "placeTrade", {
    seed: { thesis: [thesisRow(stock)], agentConfig: [agentConfigRow({ ...analyst, tradingEnvironment: "LIVE" })], account: [{ ...APPROVALS, useMargin: money.useMargin ?? false }], ...(money.waiting ? { order: money.waiting, position: [positionRow({ id: "pos_nvda", symbol: "NVDA", status: "PENDING", environment: "LIVE", avgCost: 180 })] } : {}) },
    args: call.args,
    ctx: analystCtx(analyst),
    cash: money.cash === undefined ? 50_000 : money.cash,
    quotes: { [stock.ticker]: price },
    // The chart and ATR the floor is priced from; `chart: false` is a chart that can't be read.
    mocks: {
      "@/lib/proposals/fill-chart": () => ({ loadFillChart: async () => (chart ? c?.chart ?? null : null) }),
      "@/lib/market-data/load-indicators": () => ({ loadIndicatorSnapshots: async () => new Map(c ? [[stock.ticker, { atr14: c.atr }]] : []) }),
    },
  });
}

const orderOf = (r: Replay) => (r.db.store.order ?? [])[0] as Record<string, unknown> | undefined;

describe("TRV: an Auto-buy on a base breakout", () => {
  it("gets its floor 8% under the buy, $367.03: its base low, $341.52, is 14.4% under, and the floor is the higher of the two", async () => {
    const r = await buy(TRV, SECULAR, 398.95);
    expect(r.crashed).toBe(false);
    expect(r.refused).toBe(false);
    expect(r.result.data?.status).toBe("PROPOSED");
    expect(orderOf(r)).toMatchObject({ status: "AWAITING_APPROVAL", intent: "OPEN", thesisId: TRV.id });
    expect(r.db.store.position?.[0]).toMatchObject({ stopLoss: 367.03, stopReason: null });
  });
});

describe("CORT: an Auto-buy on a watch with no floor", () => {
  const cort = CORT as unknown as typeof TRV;
  it("is a full buy of the analyst's trade size, as the analyst's own full buy would be, with its stop priced by code, and waits for approval", async () => {
    const doIt = await buy(cort, CATALYST, 126.5);
    expect(doIt.crashed).toBe(false);
    expect(doIt.refused).toBe(false);
    expect(doIt.result.data?.status).toBe("PROPOSED");
    // The same call with Use margin on: the cash plays no part in the size.
    const agent = await buy(cort, CATALYST, 126.5, { useMargin: true });
    expect(orderOf(doIt)?.quantity).toBe(orderOf(agent)?.quantity);
    expect(orderOf(doIt)).toMatchObject({ status: "AWAITING_APPROVAL", intent: "OPEN", thesisId: CORT.id });
    const cost = Number(orderOf(doIt)?.quantity) * 126.5;
    // No model picks half on an Auto buy: it is the trade size (g-sizing-ways).
    expect(cost).toBeGreaterThan(CATALYST.tradeSize - 126.5);
    expect(cost).toBeLessThanOrEqual(CATALYST.tradeSize);
    // The reason is the trigger's line alone (the write-up replaces it); the sizing is in the reply.
    expect(orderOf(doIt)?.rationale).toBe(autoTradeLine(CORT.triggers[0] as Trigger));
    // The run-up's {swingLow}, $108.41, is 14.3% under the buy, deeper than the analyst's 8% widest stop, so the stop is
    // the widest, $116.38 (expert review 1.12-1); the stock's lines were never its sale, and the stop is priced by
    // code, so it carries no analyst's reason. The stop sizes nothing.
    expect(doIt.db.store.position?.[0]).toMatchObject({ stopLoss: 116.38, stopReason: null });
    const sizing = (doIt.result.data?.sizing as string[]).join(" ");
    expect(sizing).toContain("A full buy: $8,000, this analyst's trade size");
    expect(sizing).not.toContain("to the stop");
    expect(sizing).toContain("the playbook's line {swingLow} (the last swing low) is $108.41, 14.3% under the buy, so the stop sits $7.97 above that line");
  });

  it("is refused cleanly when the cash doesn't cover it and Use margin is off, and nothing is written", async () => {
    const r = await buy(cort, CATALYST, 126.5, { cash: 1000 });
    expect(r.refused).toBe(true);
    expect(r.refusal?.message).toMatch(/^Trade blocked: The account has \$1,000\.00 in cash and this buy is \$[\d,]+\.\d\d\. Use margin is off \(the owner's setting\), so a buy is paid from cash only\. Wait for cash: a sale, or a waiting buy withdrawn or declined\. Or the owner turns Use margin on \(Settings → Trade approvals\)\.$/);
    expect(r.db.store.position ?? []).toHaveLength(0);
    expect(r.db.store.order ?? []).toHaveLength(0);
    // The refusal is the Activity line: the attempt feed reads it (attempt-outcomes.ts).
    expect(r.db.store.gateRejection?.[0]).toMatchObject({ tool: "place_trade", ticker: "CORT" });
  });

  it("is refused when the account's cash can't be read and Use margin is off", async () => {
    const r = await buy(cort, CATALYST, 126.5, { cash: null });
    expect(r.refusal?.message).toContain("Couldn't read the account's cash");
  });

  it("counts a buy waiting for approval on another stock against the cash", async () => {
    const nvda = { id: "ord_nvda", positionId: "pos_nvda", userId: REPLAY_USER_ID, environment: "LIVE", symbol: "NVDA", side: "BUY", status: "AWAITING_APPROVAL", intent: "OPEN", quantity: 250, proposedPrice: 180 };
    const r = await buy(cort, CATALYST, 126.5, { waiting: [nvda] });
    expect(r.refused).toBe(true);
    expect(r.refusal?.message).toContain("The account has $50,000.00 in cash; $45,000.00 of it is held for a buy waiting for approval or not yet filled, which leaves $5,000.00, and this buy is $8,000.00. Use margin is off (the owner's setting), so a buy is paid from cash only. Half ($4,000.00) fits: propose it at half, or wait for cash.");
    // The same buy waiting on the same stock is the one this replaces or checks: it isn't counted twice.
    expect((await buy(cort, CATALYST, 126.5, { waiting: [{ ...nvda, symbol: cort.ticker }] })).refused).toBe(false);
  });

  it("goes through on margin when the owner's Use margin is on", async () => {
    const r = await buy(cort, CATALYST, 126.5, { cash: 1000, useMargin: true });
    expect(r.refused).toBe(false);
    expect(orderOf(r)).toMatchObject({ status: "AWAITING_APPROVAL", intent: "OPEN" });
  });
});

// Expert review 1.12-1: with no chart line to read, the stop is the analyst's widest, and the reply says why.
describe("an Auto-buy whose playbook line can't be read gets the analyst's widest stop", () => {
  it("TRV with a chart that can't be read: 8% under the $398.95 buy", async () => {
    const r = await buy(TRV, SECULAR, 398.95, {}, false);
    expect(r.refused).toBe(false);
    expect(r.db.store.position?.[0]).toMatchObject({ stopLoss: 367.03 });
    expect((r.result.data?.sizing as string[]).join(" ")).toContain("The stop is this analyst's widest, 8% under the buy at $367.03: the playbook's line is {baseLow} (the base's low), and the chart couldn't be read.");
  });
});

describe("IOT: an Auto-trim", () => {
  const seed = () => ({ thesis: [thesisRow(IOT)], position: [IOT_POSITION], agentConfig: [agentConfigRow({ ...PEAD, tradingEnvironment: "LIVE" })], account: [APPROVALS] });

  it("sells its 30% (90 of 300 shares), as a proposal", async () => {
    const call = doItCall({ trade: "TRIM", trigger: IOT_TRIM, thesis: IOT, price: 0 });
    expect(call).toMatchObject({ tool: "sell", args: { ticker: "IOT", percent: 30 } });
    const r = await replayTool("sell", "sell", { seed: seed(), args: call.args, ctx: analystCtx(PEAD), quotes: { IOT: 47.6 } });
    expect(r.refused).toBe(false);
    expect(orderOf(r)).toMatchObject({ intent: "PARTIAL_CLOSE", quantity: 90, status: "AWAITING_APPROVAL" });
  });

  it("a trim that names no size sells half", () => {
    const { trimPct: _drop, ...noSize } = IOT_TRIM;
    void _drop;
    expect(doItCall({ trade: "TRIM", trigger: noSize, thesis: IOT, price: 0 }).args).toMatchObject({ percent: 50 });
  });

  it("an add is paid from cash too while Use margin is off", async () => {
    const call = doItCall({ trade: "ADD", trigger: { ...IOT_TRIM, action: "ADD" }, thesis: IOT, price: 0 });
    const r = await replayTool("add", "add", { seed: seed(), args: call.args, ctx: analystCtx(PEAD), quotes: { IOT: 47.6 }, cash: 500 });
    expect(r.refused).toBe(true);
    expect(r.refusal?.message).toMatch(/^The account has \$500\.00 in cash and this buy is \$/);
    expect(r.db.store.order ?? []).toHaveLength(0);
  });
});
