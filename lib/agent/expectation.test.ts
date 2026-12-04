/**
 * expectation.test.ts — what a buy expects, and the row's lines about what
 * waits on the stock (expert review 2.4). The numbers are code's
 * (lib/agent/expectation.ts); the words are the row's (row-for-model.ts).
 */
import { parseExpectation, priceExpectation } from "@/lib/agent/expectation";
import { getSetup } from "@/lib/agent/knowledge/setups";
import { rowForModel } from "@/lib/agent/row-for-model";
import { tradingDaysBetween } from "@/lib/market-hours";
import type { PriceStructure } from "@/lib/market-data/price-structure";

type Row = Record<string, unknown>;

/** Only the swings: the expectation's key reads the last swing high. */
const chart = (lastHigh: number | null) => ({ swings: { lastHigh: lastHigh != null ? { price: lastHigh, date: "2026-11-20" } : null, lastLow: null }, gaps: [], range: { high20: 120, low20: 100 }, base: null, sma: {} }) as unknown as PriceStructure;

describe("priceExpectation", () => {
  const pullback = getSetup("MA_PULLBACK")!;

  it("the pullback playbook expects the prior high in 10 trading days, wrong under the buy's floor", () => {
    expect(priceExpectation({ setup: pullback, from: 105.42, floor: 94.61, chart: chart(126.5) })).toEqual({ setupId: "MA_PULLBACK", from: 105.42, to: 126.5, tradingDays: 10, floor: 94.61 });
  });

  it("a chart with no swing high above the buy says so with no price", () => {
    expect(priceExpectation({ setup: pullback, from: 130, floor: 120, chart: chart(126.5) })?.to).toBeNull();
  });

  it("the gap playbook expects +25% from the buy in 30 trading days, whatever the chart (review 1.7)", () => {
    expect(priceExpectation({ setup: getSetup("EPISODIC_PIVOT")!, from: 85.99, floor: 77.1, chart: null })).toEqual({ setupId: "EPISODIC_PIVOT", from: 85.99, to: 107.49, tradingDays: 30, floor: 77.1 });
  });

  it("the flag playbook expects +20% from the buy in 30 trading days, whatever the chart (review 1.9a)", () => {
    expect(priceExpectation({ setup: getSetup("MOMENTUM_FLAG")!, from: 100, floor: 92, chart: null })).toEqual({ setupId: "MOMENTUM_FLAG", from: 100, to: 120, tradingDays: 30, floor: 92 });
  });

  it("a playbook that names no expectation has none", () => {
    expect(priceExpectation({ setup: getSetup("COMPOUNDER_ACCUMULATION")!, from: 100, floor: 88, chart: chart(120) })).toBeNull();
  });

  // Expert review 1.8: +20% from the buy by 7 days before the event, wrong under the floor.
  it("the before-an-event playbook expects +20% from the buy by 7 days before the event date", () => {
    const pre = getSetup("PRE_CATALYST")!;
    const e = priceExpectation({ setup: pre, from: 50, floor: 42, chart: null, event: new Date("2027-02-28T00:00:00Z"), at: new Date("2026-12-21T15:00:00Z") });
    expect(e).toMatchObject({ setupId: "PRE_CATALYST", from: 50, to: 60, floor: 42, by: "2027-02-21" });
    expect(e!.tradingDays).toBe(tradingDaysBetween(new Date("2026-12-21T15:00:00Z"), new Date("2027-02-21T00:00:00Z")));
  });

  it("with no event date, or one already inside its deadline, it has none", () => {
    const pre = getSetup("PRE_CATALYST")!;
    expect(priceExpectation({ setup: pre, from: 50, floor: 42, chart: null, event: null })).toBeNull();
    expect(priceExpectation({ setup: pre, from: 50, floor: 42, chart: null, event: new Date("2026-12-24T00:00:00Z"), at: new Date("2026-12-21T15:00:00Z") })).toBeNull();
  });

  it("reads back what was saved, and nothing else", () => {
    expect(parseExpectation({ setupId: "PRE_CATALYST", from: 50, to: 60, tradingDays: 40, by: "2027-02-21", floor: 42 })).toEqual({ setupId: "PRE_CATALYST", from: 50, to: 60, tradingDays: 40, by: "2027-02-21", floor: 42 });
    expect(parseExpectation({ setupId: "MA_PULLBACK", from: 1, to: 2, tradingDays: 10, floor: null })).toEqual({ setupId: "MA_PULLBACK", from: 1, to: 2, tradingDays: 10, floor: null });
    expect(parseExpectation({ to: 2 })).toBeNull();
    expect(parseExpectation(null)).toBeNull();
  });
});

describe("tradingDaysBetween", () => {
  it("counts the sessions after the buy's day: the same day is 0, a weekend is skipped", () => {
    const wed = new Date("2026-12-02T15:00:00Z");
    expect(tradingDaysBetween(wed, new Date("2026-12-02T20:00:00Z"))).toBe(0);
    expect(tradingDaysBetween(wed, new Date("2026-12-03T15:00:00Z"))).toBe(1);
    expect(tradingDaysBetween(wed, new Date("2026-12-07T15:00:00Z"))).toBe(3);
  });
});

describe("the row's expectation line", () => {
  const price = (current: number) => ({ current, dayChangePct: 0, asOf: "2026-12-03T17:00:00.000Z" });

  it("a holding says what the buy expected and how far along it is", () => {
    const row = rowForModel({
      id: "t1", ticker: "CSCO", status: "HOLDING", direction: "LONG", setupId: "MA_PULLBACK",
      price: price(109.47),
      position: { quantity: 40, avgCost: 108.49, openedAt: "2026-12-03T15:00:00.000Z" },
      expectation: { setupId: "MA_PULLBACK", from: 108.49, to: 126.5, tradingDays: 10, floor: 94.61 },
    } as Row) as Row;
    expect(row.expectation).toBe("Bought Dec 3 at $108.49 on Pullback to a rising moving average, to $126.50 (+16.6%) in about 10 trading days; wrong under $94.61. So far +0.9%, 5% of the move, in 0 of 10 days.");
  });

  it("a watch says the room above against the risk below at today's price", () => {
    const row = rowForModel({
      id: "t2", ticker: "CSCO", status: "WATCHING", direction: "LONG", setupId: "MA_PULLBACK",
      price: price(111),
      expectation: { setupId: "MA_PULLBACK", from: 105.42, to: 126.5, tradingDays: 10, floor: 94.61 },
    } as Row) as Row;
    expect(row.expectation).toBe("If bought at $105.42: to $126.50 (+20.0%) in about 10 trading days; wrong under $94.61. From today's $111.00: 14.0% of room against 14.8% to the floor, about 1 to 1.1.");
  });

  it("a deadline off the event date says the day", () => {
    const row = rowForModel({
      id: "t7", ticker: "APMD", status: "HOLDING", direction: "LONG", setupId: "PRE_CATALYST",
      price: price(55),
      position: { quantity: 40, avgCost: 50, openedAt: "2026-12-21T15:00:00.000Z" },
      expectation: { setupId: "PRE_CATALYST", from: 50, to: 60, tradingDays: 40, by: "2027-02-21", floor: 42 },
    } as Row) as Row;
    expect(row.expectation).toMatch(/^Bought Dec 21 at \$50\.00 on Pre-catalyst run-up \(PDUFA and dated binaries\), to \$60\.00 \(\+20\.0%\) by Feb 21, 40 trading days from the buy; wrong under \$42\.00\. So far \+10\.0%, 50% of the move/);
    const noBuy = rowForModel({ id: "t8", ticker: "PRAX", status: "WATCHING", direction: "LONG", setupId: "PRE_CATALYST", expectation: "no buy" } as Row) as Row;
    expect(noBuy.expectation).toBe("Its playbook expects +20% from the buy by 7 days before the event; it has no buy line to measure from.");
  });

  it("a watch with no buy line says so; a stock whose playbook names no expectation says nothing", () => {
    const noBuy = rowForModel({ id: "t3", ticker: "X", status: "WATCHING", direction: "LONG", setupId: "MA_PULLBACK", expectation: "no buy" } as Row) as Row;
    expect(noBuy.expectation).toBe("Its playbook expects the prior high in about 10 trading days; it has no buy line to measure from.");
    const gap = rowForModel({ id: "t5", ticker: "Z", status: "WATCHING", direction: "LONG", setupId: "EPISODIC_PIVOT", expectation: "no buy" } as Row) as Row;
    expect(gap.expectation).toBe("Its playbook expects +25% from the buy in about 30 trading days; it has no buy line to measure from.");
    const none = rowForModel({ id: "t4", ticker: "Y", status: "WATCHING", direction: "LONG", setupId: "PEAD", expectation: null } as Row) as Row;
    expect("expectation" in none).toBe(false);
  });
});

describe("what waits on the stock", () => {
  it("another analyst's trade on the ticker: whose, its size, when and at what price, the move since, its floor", () => {
    const row = rowForModel({
      id: "t5", ticker: "CRWD", status: "WATCHING", direction: "LONG",
      price: { current: 267.83, dayChangePct: 1, asOf: "2026-12-03T14:40:00.000Z" },
      waitingElsewhere: [{ analyst: "Secular Compounder", side: "BUY", intent: "OPEN", quantity: 16, createdAt: "2026-12-03T14:31:00.000Z", proposedPrice: 265.7, floor: 226, equity: 110_000 }],
    } as Row) as Row;
    expect(row.waiting_elsewhere).toBe("Secular Compounder's buy of 16 sh ($4,285, 3.9% of the account), placed Dec 3 09:31 ET at $265.70, +0.8% since, its floor $226.00");
  });

  it("a waiting sale says the dollars since, and since the first sale proposed on the holding", () => {
    const row = rowForModel({
      id: "t6", ticker: "NVDA", status: "HOLDING", direction: "LONG",
      price: { current: 149.55, dayChangePct: 0, asOf: "2026-12-03T17:00:00.000Z" },
      proposals: [{ side: "SELL", intent: "CLOSE", quantity: 33, createdAt: "2026-11-13T14:50:00.000Z", proposedPrice: 162.19, triggerIds: [] }],
      firstSale: { at: "2026-09-14T14:00:00.000Z", price: 209.64, count: 30 },
    } as Row) as Row;
    expect(row.proposal_waiting).toBe("sell 33 sh, placed Nov 13 09:50 ET at $162.19: -7.8% since, $417 less on these shares; first proposed Sep 14 at $209.64, 30 sales proposed since: -28.7% since, $1,983 less on these shares");
  });
});
