jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { linesNow, stockTableFromFacts, type TableThesis } from "./stock-table-load";
import type { StockRead } from "@/lib/agent/triggers/check-read";
import type { Trigger } from "@/lib/agent/triggers/types";
import type { StockFacts } from "./stock-facts";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";

const snap = { volumeAvg20: 1_000_000, sma: {}, rsVsSpy: {}, closes: [], high52w: 100 } as unknown as IndicatorSnapshot;
const volumeAt = (priceAsOf: string, dayVolume: number) => {
  const facts = {
    load: { livePrice: { AAA: 50 }, indicators: new Map([["AAA", snap]]), positions: new Map(), dayChange: {}, dayVolume: { AAA: dayVolume }, priceAsOf: { AAA: priceAsOf }, proposals: new Map(), ladders: new Map(), equity: null },
    sources: new Map(),
    resolved: new Map(),
    now: new Date("2026-11-23T17:00:00.000Z"),
  } as unknown as StockFacts;
  const thesis = { id: "t", ticker: "AAA", status: "WATCHING", direction: "LONG", researchRun: null } as unknown as TableThesis;
  return stockTableFromFacts([thesis], facts, { nameAnalyst: false, reports: null }).rows[0].volume;
};

describe("the table's volume reads at the price's own time", () => {
  it("in the session, against the normal volume by then", () => {
    // 12:00 ET, minute 150: 30.95% of a normal day has traded.
    expect(volumeAt("2026-11-23T17:00:00.000Z", 500_000)).toBeCloseTo(0.5 / 0.3095, 3);
  });
  it("a price stamped at the last close is that whole day against the average, whatever the clock says now", () => {
    expect(volumeAt("2026-11-20T21:00:00.000Z", 900_000)).toBeCloseTo(0.9, 5);
  });
});

describe("a trigger's lines say met now only when the whole trigger is true", () => {
  // A buy above $100 and within 3 days before the event, priced at $110: its price line is passed either way.
  const buy = { id: "b", action: "ENTER", predicate: { match: "all", conditions: [{ watch: "price", is: "above", value: 100 }, { watch: "from_date", is: "before", value: 3, variable: "event" }] } } as unknown as Trigger;
  const read = (now: string, inHand = true) =>
    ({
      ctx: { latestQuote: { price: 110, changePct: 1 }, thesis: { createdAt: new Date("2026-09-01T14:00:00Z"), catalystDate: new Date("2026-09-30T14:00:00Z"), direction: "LONG" }, now: new Date(now) },
      inHand: () => inHand,
    }) as unknown as StockRead;

  it("inside the window, met now", () => {
    expect(linesNow([buy], read("2026-09-28T14:00:00Z")).b).toEqual([expect.objectContaining({ met: true, holds: true })]);
  });
  it("before it, reached, with the part that isn't true", () => {
    const [l] = linesNow([buy], read("2026-09-20T14:00:00Z")).b;
    expect(l).toMatchObject({ met: true, holds: false });
    expect(l.notTrue).toMatch(/before the event/);
  });
  it("with a part the read couldn't load and the trigger not true, reached, naming nothing", () => {
    const [l] = linesNow([buy], read("2026-09-20T14:00:00Z", false)).b;
    expect(l.holds).toBe(false);
    expect(l.notTrue).toBeUndefined();
  });
  it("names no part that is true as it stands: a review that already fired on today's note is reached, naming nothing", () => {
    const review = { id: "r", action: "REVIEW", lastFiredAt: "2026-09-20T13:05:00Z", predicate: { match: "all", conditions: [{ watch: "price", is: "below", value: 100 }, { watch: "note" }] } } as unknown as Trigger;
    const onNote = {
      ctx: { latestQuote: { price: 90, changePct: -1 }, notes: [{ id: "n", createdAt: new Date("2026-09-20T13:00:00Z"), body: "" }], thesis: { createdAt: new Date("2026-09-01T14:00:00Z"), direction: "LONG" }, now: new Date("2026-09-20T14:00:00Z") },
      inHand: () => true,
    } as unknown as StockRead;
    const [l] = linesNow([review], onNote).r;
    expect(l).toMatchObject({ met: true, holds: false });
    expect(l.notTrue).toBeUndefined();
  });
  it("with no read, no lines", () => {
    expect(linesNow([buy], undefined)).toEqual({});
  });
});
