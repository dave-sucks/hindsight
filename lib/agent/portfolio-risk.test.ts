/**
 * portfolio-risk.test.ts — heat, the stocks in one bet, and the regime reading.
 */

import { betLine, heatLine, openRisk } from "./portfolio-risk";
import { computeRegime } from "./regime";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";

const holdings = [
  { symbol: "MU", direction: "LONG", qty: 13, price: 1000, stop: 969, bet: "AI data-center spending" },
  { symbol: "NVDA", direction: "LONG", qty: 33, price: 230, stop: 200.15, bet: "AI data-center spending" },
  { symbol: "SMMT", direction: "LONG", qty: 450, price: 17, stop: 16.8, bet: "Obesity drugs" },
  { symbol: "XYZ", direction: "LONG", qty: 10, price: 50, stop: null, bet: null },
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
    const passed = openRisk([{ symbol: "MU", direction: "LONG", qty: 31, price: 700, stop: 804, bet: null }], 100_000);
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
    const mu = openRisk([...holdings, { symbol: "IOT", direction: "LONG", qty: 100, price: 40, stop: 41, bet: null }], 100_000);
    expect(heatLine(mu, 100_000)).toContain("No working floor: XYZ, about $500 held; IOT, about $4,000 held, its $41.00 floor passed; nothing sells them.");
  });
  it("names the other stocks we hold in the stock's bet and the bet's share after the trade (expert review 1.10-2)", () => {
    // MU 13,000 + NVDA 7,590 + this buy 5,000.
    expect(betLine(r, "AI data-center spending", "CEG", { equity: 100_000, tradeNotional: 5_000 })).toBe(
      "In the AI data-center spending bet with MU and NVDA: with this buy, 25.6% of the account.",
    );
    // An add counts the stock's own holding in the bet: MU 13,000 + NVDA 7,590 + the add 2,000.
    expect(betLine(r, "AI data-center spending", "MU", { equity: 100_000, tradeNotional: 2_000, trade: "add" })).toBe(
      "In the AI data-center spending bet with NVDA: with this add, 22.6% of the account.",
    );
    expect(betLine(r, "Obesity drugs", "LLY")).toBe("In the Obesity drugs bet with SMMT.");
    expect(betLine(r, "Obesity drugs", "SMMT")).toBeNull();
    expect(betLine(r, "Grid buildout", "XOM")).toBeNull();
    expect(betLine(r, null, "XOM")).toBeNull();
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
