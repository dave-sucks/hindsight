/**
 * The compounder test's numbers, from the 10-Ks as Finnhub returned them on 2026-12-02 (period, filed, revenue,
 * gross profit, operating income, net income, free cash flow, total assets, current liabilities). ACN's, V's and
 * MU's newest 10-K came with no balance sheet, so their five years end a year earlier.
 */
import { businessQuality, businessQualityText } from "./business-quality";
import type { ReportedPeriod } from "./finnhub-financials";

type Row = [string, string, number, number, number, number, number, number | null, number | null];
const periods = (rows: Row[]): ReportedPeriod[] =>
  rows.map(([period, filed, revenue, grossProfit, operatingIncome, netIncome, freeCashFlow, totalAssets, currentLiabilities]) => ({
    period, filed, revenue, grossProfit, operatingIncome, netIncome, freeCashFlow, totalAssets, currentLiabilities,
    periodStart: null, year: Number(period.slice(0, 4)), quarter: null, form: "10-K", costOfRevenue: null, dilutedEps: null,
    depreciation: null, operatingCashFlow: null, capex: null, cash: null, equity: null,
  }));

const ACN = periods([
  ["2021-08-31", "2021-10-15", 50533389000, 16364128000, 7621529000, 5906809000, 8395016000, 43175843000, 15708867000],
  ["2022-08-31", "2022-10-12", 61594305000, 19701539000, 9367181000, 6877169000, 8823131000, 47263390000, 17523496000],
  ["2023-08-31", "2023-10-12", 64111745000, 20731607000, 8809889000, 6871557000, 8996096000, 51245305000, 18009038000],
  ["2024-08-31", "2024-10-10", 64896464000, 21162317000, 9595847000, 7264787000, 8614518000, 55932363000, 18976127000],
  ["2025-08-31", "2025-10-10", 69672977000, 22235401000, 10225664000, 7678433000, 10874360000, 65394897000, 20352097000],
  ["2026-08-31", "2026-10-16", 74183445000, 23775598000, 11405960000, 8367056000, 11620598000, null, null],
]);
const MU = periods([
  ["2021-09-02", "2021-10-08", 27705000000, 10423000000, 6283000000, 5861000000, 2438000000, 58849000000, 6424000000],
  ["2022-09-01", "2022-10-07", 30758000000, 13898000000, 9702000000, 8687000000, 3114000000, 66283000000, 7539000000],
  ["2023-08-31", "2023-10-06", 15540000000, -1416000000, -5745000000, -5833000000, -6117000000, 64254000000, 4765000000],
  ["2024-08-29", "2024-10-04", 25111000000, 5613000000, 1304000000, 778000000, 121000000, 69416000000, 9248000000],
  ["2025-08-28", "2025-10-03", 37378000000, 14873000000, 9770000000, 8539000000, 1668000000, 82798000000, 11454000000],
  ["2026-09-03", "2026-10-09", 133188000000, 107504000000, 99340000000, 84969000000, 58963000000, null, null],
]);
const GEV = periods([
  ["2024-12-31", "2025-02-06", 34935000000, 6085000000, 471000000, 1552000000, 1700000000, 51485000000, 31685000000],
  ["2025-12-31", "2026-01-29", 38068000000, 7535000000, 1388000000, 4884000000, 3710000000, 63016000000, 40972000000],
]);
const WST = periods([
  ["2020-12-31", "2021-02-23", 2146900000, 767800000, 406900000, 346200000, 298100000, 2793800000, 503400000],
  ["2021-12-31", "2022-02-22", 2831600000, 1175800000, 752300000, 661800000, 330600000, 3313800000, 594100000],
  ["2022-12-31", "2023-02-21", 2886900000, 1136200000, 734000000, 585900000, 439400000, 3616800000, 519000000],
  ["2023-12-31", "2024-02-20", 2949800000, 1129200000, 676000000, 593400000, 414500000, 3829500000, 671800000],
  ["2024-12-31", "2025-02-18", 2893200000, 998500000, 569900000, 492700000, 276400000, 3643400000, 550400000],
  ["2025-12-31", "2026-02-17", 3074100000, 1104000000, 584900000, 493700000, 468900000, 4270000000, 654900000],
]);
const DEC_2 = new Date("2026-12-02T12:00:00Z");

describe("the compounder test's numbers, from the filed statements", () => {
  it("ACN meets all three: returns averaged 26.9%, never under 22.7%; cash 132% of net income; margin 0.7 points under its high", () => {
    expect(businessQuality(ACN, DEC_2)).toMatchObject({ averageReturn: 26.9, lowestReturn: 22.7, cashPct: 132, marginUnderHigh: 0.7 });
    expect(businessQuality(ACN, DEC_2)!.years.map((y) => y.year)).toEqual(["2021", "2022", "2023", "2024", "2025"]);
  });

  it("MU's cycle: fiscal 2023's −9.7% return, cash 7% of net income, margin 5.4 points under fiscal 2022's", () => {
    expect(businessQuality(MU, DEC_2)).toMatchObject({ averageReturn: 6.9, lowestReturn: -9.7, cashPct: 7, marginUnderHigh: 5.4 });
  });

  it("GEV has two filed years since its spin-off, and the text says so", () => {
    const q = businessQuality(GEV, DEC_2)!;
    expect(q).toMatchObject({ averageReturn: 4.4, lowestReturn: 2.4 });
    expect(businessQualityText("GEV", q)).toContain("Fiscal years 2024–2025: only 2 filed with a balance sheet.");
  });

  it("reads only what was filed by the day asked: WST on Feb 16, 2026 is 2020–2024; a day after its 10-K, 2021–2025", () => {
    expect(businessQuality(WST, new Date("2026-02-16T12:00:00Z"))!.years.map((y) => y.year)).toEqual(["2020", "2021", "2022", "2023", "2024"]);
    expect(businessQuality(WST, new Date("2026-02-18T12:00:00Z"))).toMatchObject({ averageReturn: 21.5, lowestReturn: 16.2, cashPct: 68, marginUnderHigh: 5.6 });
  });

  it("ACN's text: a column per year, then the years together, with no verdict", () => {
    const text = businessQualityText("ACN", businessQuality(ACN, DEC_2));
    expect(text.split("\n")).toEqual([
      "## $ACN's returns, from its filed annual statements",
      "Fiscal years 2021–2025. Return on capital is operating income ÷ (total assets − current liabilities).",
      "",
      "Fiscal year                       2021    2022    2023    2024    2025",
      "Return on capital                27.7%   31.5%   26.5%   26.0%   22.7%",
      "Gross margin                     32.4%   32.0%   32.3%   32.6%   31.9%",
      "Free cash flow ÷ net income       142%    128%    131%    119%    142%",
      "",
      "The years together: return on capital averaged 26.9%, lowest 22.7%; free cash flow was 132% of net income; the latest gross margin is 0.7 points under the years' high.",
    ]);
    expect(text).not.toMatch(/meets|misses|pass|fail/i);
  });

  it("says when nothing with a balance sheet is filed", () => {
    expect(businessQualityText("XYZ", businessQuality([], DEC_2))).toContain("can't be worked out");
  });
});
