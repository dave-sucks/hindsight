/**
 * The cup with handle and the contraction (gap g-chart-bases), on case-set moments (lib/market-replay/cases.ts):
 * the year of bars through the session before each case, as that morning's chart read it.
 */
import fixture from "./__fixtures__/deep-bases-cases-2026-12-05.json";
import { detectContraction, detectCup } from "./deep-bases";
import { computePriceStructure, detectBase, type DailyBar } from "./price-structure";

const bars = (id: string): DailyBar[] =>
  (fixture.cases as unknown as Record<string, Array<[string, number, number, number, number, number]>>)[id].map(([date, open, high, low, close, volume]) => ({ date, open, high, low, close, volume }));
const read = (id: string) => {
  const b = bars(id);
  const price = b[b.length - 1].close;
  return { flat: detectBase(b, price), cup: detectCup(b, price), contraction: detectContraction(b, price) };
};

describe("a cup with handle", () => {
  it("MU, Aug 2025: a 20% cup from its June 26 lip, the handle's high the pivot and its low the floor", () => {
    const { flat, cup } = read("mu-2025-08-22-pullback");
    expect(flat).toBeNull();
    expect(cup).toMatchObject({ kind: "CUP", pivot: 128.6, low: 119.44, startDate: "2025-06-26" });
    expect(cup!.depthPct).toBeGreaterThanOrEqual(15);
    expect(cup!.depthPct).toBeLessThanOrEqual(33);
    expect(cup!.pullbacks[1]).toBeLessThanOrEqual(12);
  });

  it("NVDA, Aug 2026: a cup and a flat base both on the chart; the flat Base line is unchanged", () => {
    const { flat, cup } = read("nvda-2026-08-31-stay-away");
    expect(flat).toMatchObject({ pivot: 230.47, low: 196.85 });
    expect(cup).toMatchObject({ kind: "CUP", pivot: 227.92, low: 214.5 });
  });
});

describe("a contraction", () => {
  it("APP, Feb 2025: 26% then 7.5%, the last contraction's high the pivot", () => {
    const { contraction } = read("app-2025-02-13-stay-away");
    expect(contraction).toMatchObject({ kind: "CONTRACTION", pivot: 396.62, low: 366.96 });
    expect(contraction!.pullbacks).toEqual([26.5, 7.5]);
  });

  it("MU, Nov 2023: the breakout's flat base, and a 19% contraction that tightened to 2% the day before", () => {
    const { flat, contraction } = read("mu-2023-11-09-breakout");
    expect(flat).toMatchObject({ pivot: 72.34, low: 61.75 });
    expect(contraction).toMatchObject({ kind: "CONTRACTION", pivot: 73.19 });
  });
});

describe("a stock breaking down is no base", () => {
  // Each fell 25–30% from its high and bounced: lower highs, the right side nowhere near the high.
  it.each(["nvda-2022-01-21-sell", "gev-2026-10-22-sell", "asml-2026-10-28-sell", "smci-2024-04-19-sell"])("%s reads no cup and no contraction", (id) => {
    const { cup, contraction } = read(id);
    expect(cup).toBeNull();
    expect(contraction).toBeNull();
  });

  it("AXGN's Nov 2026 breakout had no deep base either", () => {
    expect(read("axgn-2026-11-13-breakout")).toMatchObject({ cup: null, contraction: null });
  });
});

describe("on the chart", () => {
  it("the chart carries both beside the flat Base line, read at the same price", () => {
    const chart = computePriceStructure({ bars: bars("nvda-2026-08-31-stay-away") })!;
    expect(chart.base).toMatchObject({ pivot: 230.47, low: 196.85 });
    expect(chart.cup).toMatchObject({ kind: "CUP", pivot: 227.92, low: 214.5 });
    expect(computePriceStructure({ bars: bars("gev-2026-10-22-sell") })).toMatchObject({ cup: null, contraction: null });
  });
});
