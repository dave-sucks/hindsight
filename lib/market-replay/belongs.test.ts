import { WHO_BELONGS, belongs, belongsLines, verdict } from "./belongs";
import { getSetup, SETUPS } from "@/lib/agent/knowledge/setups";
import type { PriceStructure } from "@/lib/market-data/price-structure";
import type { Quality } from "@/lib/market-data/business-quality";
import { liquidOn } from "./universe";

describe("the who-belongs checks", () => {
  it("each check decides the playbook line it names: a change to the line's words fails here until its check is read again", () => {
    for (const [id, checks] of Object.entries(WHO_BELONGS)) {
      const setup = SETUPS.find((s) => s.id === id)!;
      for (const c of checks!) expect(setup.preconditions[c.need]).toMatch(new RegExp(`^${c.says}`));
    }
  });

  it("the pullback needs the whole Trend Template, and leaves the pullback's count and volume to judgment", () => {
    const setup = getSetup("MA_PULLBACK")!;
    const chart = (passed: number, d200: { value: number; slope: string } | null = { value: 90, slope: "RISING" }) =>
      ({ price: 100, sma: { d200 }, trendTemplate: { passed, of: 8, pass: passed === 8, failing: [] } }) as unknown as PriceStructure;
    expect(belongs(setup, { chart: chart(8) })).toBe(true);
    expect(belongs(setup, { chart: chart(7) })).toBe(false);
    // Review 0.3: never under a falling 200-day; above a falling one, or under a rising one, is the Trend Template's to judge.
    expect(belongs(setup, { chart: chart(8, { value: 110, slope: "FALLING" }) })).toBe(false);
    expect(belongs(setup, { chart: chart(8, { value: 90, slope: "FALLING" }) })).toBe(true);
    expect(belongs(setup, { chart: chart(8, null) })).toBe(true);
    expect(belongsLines(setup).checked).toEqual([setup.preconditions[0], setup.preconditions[1]]);
    expect(belongsLines(setup).notChecked).toHaveLength(2);
  });

  it("the flag needs the leg, the averages, the pause and the daily range from the chart, and leaves the report to judgment (review 1.9a)", () => {
    const setup = getSetup("MOMENTUM_FLAG")!;
    // Flat at $100, then rising to a $140 high, then `off` sessions drifting under it: 70 sessions in all.
    const bars = (off: number, dip = 130) => [
      ...Array.from({ length: 10 }, (_, i) => ({ date: `f${i}`, open: 100, high: 101, low: 99, close: 100, volume: 1 })),
      ...Array.from({ length: 60 - off }, (_, i) => {
        const c = 100 + (40 * (i + 1)) / (60 - off);
        return { date: `d${i}`, open: c, high: c, low: c - 1, close: c, volume: 1 };
      }),
      ...Array.from({ length: off }, (_, i) => ({ date: `p${i}`, open: dip + 2, high: dip + 3, low: dip, close: dip + 2, volume: 1 })),
    ];
    const chart = (o: { price?: number; d50?: number; d200?: number; adr?: number } = {}) =>
      ({ price: o.price ?? 132, sma: { d50: { value: o.d50 ?? 120 }, d200: { value: o.d200 ?? 100 } }, adr20Pct: o.adr ?? 4 }) as unknown as PriceStructure;
    expect(belongs(setup, { chart: chart(), bars: bars(5) })).toBe(true);
    // The high was the last session but one: not yet a pause.
    expect(belongs(setup, { chart: chart(), bars: bars(1) })).toBe(false);
    // 40% under the high: a break, not a flag.
    expect(belongs(setup, { chart: chart(), bars: bars(5, 100) })).toBe(false);
    expect(belongs(setup, { chart: chart({ d200: 140 }), bars: bars(5) })).toBe(false);
    expect(belongs(setup, { chart: chart({ adr: 2.9 }), bars: bars(5) })).toBe(false);
    // A leg of 20%: nothing under $110 in the last 3 months.
    expect(belongs(setup, { chart: chart(), bars: bars(5).map((b) => ({ ...b, low: Math.max(b.low, 110) })) })).toBe(false);
    expect(belongs(setup, { chart: chart() })).toBe(false);
    expect(belongsLines(setup).notChecked).toEqual([setup.preconditions[4]]);
  });

  it("the compounder needs five filed years: 20% average return, none under 15%, cash 80% of income, margin within 5 points", () => {
    const setup = getSetup("COMPOUNDER_ACCUMULATION")!;
    const chart = {} as PriceStructure;
    const years = Array.from({ length: 5 }, (_, i) => ({ year: String(2021 + i), returnOnCapital: 25, from: "OPERATING" as const, grossMarginPct: 60, freeCashFlow: 1, netIncome: 1 }));
    const q = (o: Partial<Quality>): Quality => ({ years, averageReturn: 25, lowestReturn: 18, cashPct: 100, marginUnderHigh: 1, ...o });
    expect(belongs(setup, { chart, quality: q({}) })).toBe(true);
    expect(belongs(setup, { chart, quality: q({ marginUnderHigh: null }) })).toBe(true);
    expect(belongs(setup, { chart, quality: q({ lowestReturn: 14 }) })).toBe(false);
    expect(belongs(setup, { chart, quality: q({ cashPct: 79 }) })).toBe(false);
    expect(belongs(setup, { chart, quality: q({ marginUnderHigh: 5.1 }) })).toBe(false);
    expect(belongs(setup, { chart, quality: q({ years: years.slice(1) }) })).toBe(false);
    expect(belongs(setup, { chart, quality: null })).toBe(false);
  });

  it("a stock whose filings give no quality numbers has \"no numbers\", counted apart from a fail and never watched (expert review 1.0a-7)", () => {
    const setup = getSetup("COMPOUNDER_ACCUMULATION")!;
    const chart = {} as PriceStructure;
    const good = { from: "OPERATING", returnOnCapital: 25, grossMarginPct: 60, freeCashFlow: 1, netIncome: 1 };
    const years = Array.from({ length: 5 }, (_, i) => ({ ...good, year: String(2021 + i) })) as Quality["years"];
    const q = (o: Partial<Quality>): Quality => ({ years, averageReturn: 25, lowestReturn: 18, cashPct: 100, marginUnderHigh: 1, ...o });
    expect(verdict(setup, { chart, quality: q({}) })).toBe("passes");
    expect(verdict(setup, { chart, quality: null })).toBe("no numbers");
    // One year's free cash flow isn't filed: the cash line is unknown, the rest pass.
    const gap = years.map((y, i) => (i === 2 ? { ...y, freeCashFlow: null } : y));
    expect(verdict(setup, { chart, quality: q({ years: gap, cashPct: null }) })).toBe("no numbers");
    expect(belongs(setup, { chart, quality: q({ years: gap, cashPct: null }) })).toBe(false);
    // A line it has the numbers for fails: a fail, whatever is unknown.
    expect(verdict(setup, { chart, quality: q({ years: gap, cashPct: null, lowestReturn: 10 }) })).toBe("fails");
    // Net income that adds up to a loss is a number: the cash line fails.
    expect(verdict(setup, { chart, quality: q({ cashPct: null }) })).toBe("fails");
    // A playbook that reads no filings is never "no numbers".
    expect(verdict(getSetup("BASE_BREAKOUT")!, { chart: { trendTemplate: { pass: false } } as unknown as PriceStructure })).toBe("fails");
  });
});

describe("the universe", () => {
  const bars = Array.from({ length: 60 }, (_, i) => ({ date: `d${i}`, open: 10, high: 10, low: 10, close: 10, volume: 2_000_000 }));
  it("reads the 50 sessions before the day: $20M a day and a $1B cap at that day's price", () => {
    expect(liquidOn(bars, 55, { marketCap: 2e9, price: 10 })).toBe(true);
    expect(liquidOn(bars, 55, { marketCap: 2e9, price: 25 })).toBe(false);
    expect(liquidOn(bars.map((b) => ({ ...b, volume: 1_999_999 })), 55, { marketCap: 2e9, price: 10 })).toBe(false);
    expect(liquidOn(bars, 49, { marketCap: 2e9, price: 10 })).toBe(false);
  });
});
