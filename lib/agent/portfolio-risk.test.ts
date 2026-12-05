/**
 * portfolio-risk.test.ts — heat, the industry and sector shares, and the regime reading.
 */

import { industryShareLine, heatLine, openRisk } from "./portfolio-risk";
import { computeRegime } from "./regime";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";

const holdings = [
  { symbol: "MU", direction: "LONG", qty: 13, price: 1000, stop: 969, gics: "45301020" },
  { symbol: "NVDA", direction: "LONG", qty: 33, price: 230, stop: 200.15, gics: "45301020" },
  { symbol: "SMMT", direction: "LONG", qty: 450, price: 17, stop: 16.8, gics: "35201010" },
  { symbol: "XYZ", direction: "LONG", qty: 10, price: 50, stop: null, gics: null },
];

describe("openRisk", () => {
  const r = openRisk(holdings, 100_000);
  it("sums shares × distance to the stop", () => {
    // MU 13×31 = 403; NVDA 33×29.85 = 985.05; SMMT 450×0.2 = 90.
    expect(r.riskDollars).toBeCloseTo(403 + 985.05 + 90, 2);
    expect(r.riskPct).toBeCloseTo(1.478, 2);
    expect(r.perName[0].symbol).toBe("NVDA");
  });
  it("names a holding with no floor, with what we hold, instead of guessing", () => {
    expect(r.unstopped).toEqual([{ symbol: "XYZ", value: 500, passed: null }]);
  });
  it("a floor the price has passed is no working floor, not $0 at risk (expert review 4.1, MU Dec 1)", () => {
    const passed = openRisk([{ symbol: "MU", direction: "LONG", qty: 31, price: 700, stop: 804, gics: null }], 100_000);
    expect(passed.riskDollars).toBe(0);
    expect(passed.perName).toEqual([]);
    expect(passed.unstopped).toEqual([{ symbol: "MU", value: 21_700, passed: 804 }]);
  });
});

describe("heatLine / betLine — facts, no limit named (expert review 4.1)", () => {
  const r = openRisk(holdings, 100_000);
  it("reports what every floor hitting loses after the buy, in % and dollars", () => {
    expect(heatLine(r, 100_000, 5_000)).toMatch(/^If every floor hit after this buy, the account would lose 6\.5% \(\$6,478\)\. Biggest: NVDA \$985/);
    expect(heatLine(r, 100_000)).not.toMatch(/limit/);
  });
  it("names the holdings with no working floor apart, with what we hold", () => {
    expect(heatLine(r, 100_000)).toContain("No working floor: XYZ, about $500 held; nothing sells it.");
    const mu = openRisk([...holdings, { symbol: "IOT", direction: "LONG", qty: 100, price: 40, stop: 41, gics: null }], 100_000);
    expect(heatLine(mu, 100_000)).toContain("No working floor: XYZ, about $500 held; IOT, about $4,000 held, its $41.00 floor passed; nothing sells them.");
  });
  it("gives the stock's industry and sector, their share after the trade and the others we hold in each (expert review 1.14-4)", () => {
    const withSoftware = openRisk([...holdings, { symbol: "PLTR", direction: "LONG", qty: 20, price: 150, stop: 140, gics: "45103010" }], 100_000);
    // A buy of AMD: MU 13,000 + NVDA 7,590 + the buy 5,000 in semis; PLTR's 3,000 more in Information Technology.
    expect(industryShareLine(withSoftware, "45301020", "AMD", { equity: 100_000, tradeNotional: 5_000 })).toBe(
      "Semiconductors & Semiconductor Equipment, with MU and NVDA: 25.6% of the account with this buy; Information Technology, with MU, NVDA and PLTR: 28.6%.",
    );
    // An add counts the stock's own holding: MU 13,000 + NVDA 7,590 + the add 2,000.
    expect(industryShareLine(withSoftware, "45301020", "MU", { equity: 100_000, tradeNotional: 2_000, trade: "add" })).toBe(
      "Semiconductors & Semiconductor Equipment, with NVDA: 22.6% of the account with this add; Information Technology, with NVDA and PLTR: 25.6%.",
    );
    // Nothing else held in it: the share alone.
    expect(industryShareLine(withSoftware, "55101010", "NEE", { equity: 100_000, tradeNotional: 5_000 })).toBe("Electric Utilities: 5.0% of the account with this buy; Utilities: 5.0%.");
  });
  it("a stock not classified yet says so; no equity, no line", () => {
    expect(industryShareLine(openRisk(holdings, 100_000), null, "XOM", { equity: 100_000 })).toBe("XOM's industry isn't classified yet, so its industry and sector share can't be added up.");
    expect(industryShareLine(openRisk(holdings, 100_000), "45301020", "AMD")).toBeNull();
  });
});

describe("computeRegime", () => {
  const snap = (close: number, s50: number, s200: number): IndicatorSnapshot =>
    ({
      asOf: "2026-09-10",
      sma: { 20: null, 50: s50, 150: null, 200: s200 },
      high20: 0, low20: 0, high52w: 0, low52w: 0,
      volumeAvg20: null,
      closes: [close],
      rsVsSpy: { "1M": null, "3M": null, "6M": null },
      gaps: [],
      atr14: null,
    }) as IndicatorSnapshot;

  it("RISK_ON above both averages", () => {
    expect(computeRegime(snap(600, 580, 550))!.regime).toBe("RISK_ON");
  });
  it("a hairline under the 50-day is still RISK_ON — the 1% buffer (SPY 09-10: 42¢ under)", () => {
    expect(computeRegime(snap(757.83, 758.25, 713.71))!.regime).toBe("RISK_ON");
  });
  it("CAUTION more than 1% under the 50-day, above the 200-day", () => {
    const r = computeRegime(snap(570, 580, 550))!;
    expect(r.regime).toBe("CAUTION");
    // The reading and how far SPY is from each average: no advice (expert review 2.3), and nothing about size (g-sizing-ways).
    expect(r.line).toBe("Market cautious: SPY $570.00 is 1.7% under its 50-day ($580.00) and 3.6% over its 200-day ($550.00).");
  });
  it("RISK_OFF more than 1% under the 200-day", () => {
    expect(computeRegime(snap(540, 580, 550))!.regime).toBe("RISK_OFF");
    expect(computeRegime(snap(546, 580, 550))!.regime).toBe("CAUTION");
  });
  it("states the reading in every market, and nothing about a buy's size or what to buy", () => {
    for (const [close, regime] of [[600, "RISK_ON"], [570, "CAUTION"], [540, "RISK_OFF"]] as const) {
      const r = computeRegime(snap(close, 580, 550))!;
      expect(r.regime).toBe(regime);
      expect(r.line).not.toMatch(/size|half|breakouts|event trades|mean-reversion|of our stocks/);
    }
  });
  it("null without a SPY snapshot", () => {
    expect(computeRegime(null)).toBeNull();
  });
});
