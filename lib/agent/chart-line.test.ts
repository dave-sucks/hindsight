/**
 * chart-line.test.ts — a stock's chart in one line, its one writer (ER-150, final review item 3).
 */
import { chartLine, chartsText, tickerChartLine } from "@/lib/agent/chart-line";

const IOT = { asOf: "2026-10-07", sma20: 39.7, sma50: 39.47, sma150: 36.2, sma200: 33.68, sma50Slope: "RISING", sma200Slope: "RISING", rsi14: 56, move5dPct: 2.1, move20dPct: 6.4, high20: 44.21, low20: 36.4, high52w: 47.47, low52w: 20.1, volumeAvg20: 5_696_040, atr14: 1.99, rsVsSpy1M: -0.6, rsVsSpy3M: 6.1, rsVsSpy6M: 12.3 };

describe("the chart line", () => {
  it("says the averages with the 50- and 200-day's direction, RSI, the ATR against the price, the ranges, six months against the S&P, the normal volume and the 20-day move", () => {
    expect(chartLine(IOT, 40.51)).toBe(
      "as of the 2026-10-07 close: 20d $39.70 · 50d $39.47, rising · 150d $36.20 · 200d $33.68, rising · RSI 56 (14-day, from the closes and the live price) · ATR $1.99 (4.9% of the price) · 20d range $36.40–$44.21 · 52w range $20.10–$47.47 · vs the S&P 6M +12.3% · 20d avg volume 5.7M · 20d +6.4%",
    );
  });

  it("leaves to the stock's row what it says: the price, 5 days, 1 and 3 months against the S&P, how far under the high", () => {
    const line = chartLine(IOT, 40.51)!;
    expect(line).not.toMatch(/\b5d\b|1M|3M|under it|\$40\.51/);
  });

  it("reads a recorded chart as saved, leaving out what it lacks; no chart, no line", () => {
    expect(chartLine({ asOf: "2026-09-25", sma50: 210.5, high52w: 240, low52w: 150 }, null)).toBe("as of the 2026-09-25 close: 50d $210.50 · 52w range $150.00–$240.00");
    expect(chartLine(null, 40)).toBeNull();
    expect(chartLine({ asOf: "2026-09-25" }, 40)).toBeNull();
  });

  it("names its stock, and comes under one heading wherever charts are printed", () => {
    expect(tickerChartLine("iot", IOT, 40.51)).toMatch(/^IOT: as of the 2026-10-07 close: /);
    expect(chartsText(["IOT: x", "MU: y"])).toBe("Charts:\nIOT: x\nMU: y");
    expect(chartsText([])).toBe("");
  });
});
