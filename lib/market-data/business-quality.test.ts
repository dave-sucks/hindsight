/**
 * The compounder test's numbers, from the 10-Ks as Finnhub returned them on 2026-12-02 (period, filed, revenue,
 * gross profit, operating income, net income, free cash flow, total assets, current liabilities). ACN's, V's and
 * MU's newest 10-K came with no balance sheet, so their five years end a year earlier.
 */
import { businessQuality, businessQualityText, qualityGap } from "./business-quality";
import type { ReportedPeriod } from "./finnhub-financials";

type Row = [string, string, number, number, number, number, number, number | null, number | null];
const periods = (rows: Row[]): ReportedPeriod[] =>
  rows.map(([period, filed, revenue, grossProfit, operatingIncome, netIncome, freeCashFlow, totalAssets, currentLiabilities]) => ({
    period, filed, revenue, grossProfit, operatingIncome, netIncome, freeCashFlow, totalAssets, currentLiabilities,
    periodStart: null, year: Number(period.slice(0, 4)), quarter: null, form: "10-K", costOfRevenue: null, dilutedEps: null,
    depreciation: null, operatingCashFlow: null, capex: null, cash: null, equity: null, pretaxIncome: null, interestExpense: null, goodwill: null, intangibles: null,
  }));

/** Filings with no operating income line (expert review 1.0a-8): period, filed, revenue, gross profit, operating income, income before tax, interest expense, net income, free cash flow, total assets, current liabilities. */
type StandInRow = [string, string, number, number | null, number | null, number, number | null, number, number | null, number, number | null];
const standIn = (rows: StandInRow[]): ReportedPeriod[] =>
  rows.map(([period, filed, revenue, grossProfit, operatingIncome, pretaxIncome, interestExpense, netIncome, freeCashFlow, totalAssets, currentLiabilities]) => ({
    period, filed, revenue, grossProfit, operatingIncome, pretaxIncome, interestExpense, netIncome, freeCashFlow, totalAssets, currentLiabilities,
    periodStart: null, year: Number(period.slice(0, 4)), quarter: null, form: "10-K", costOfRevenue: null, dilutedEps: null,
    depreciation: null, operatingCashFlow: null, capex: null, cash: null, equity: null, goodwill: null, intangibles: null,
  }));
// As Finnhub returned them on 2026-12-03.
const LLY = standIn([
  ["2021-12-31", "2022-02-23", 28318400000, 21005600000, null, 6155500000, null, 5581700000, 5950900000, 48806000000, 15052700000],
  ["2022-12-31", "2023-02-22", 28541400000, 21911600000, null, 6806400000, null, 6244800000, 5230100000, 49489800000, 17138200000],
  ["2023-12-31", "2024-02-21", 34124100000, 27041900000, null, 6554600000, null, 5240400000, 792500000, 64006300000, 27293200000],
  ["2024-12-31", "2025-02-19", 45042700000, 36624400000, null, 12680400000, null, 10590000000, 3760100000, 78714900000, 28376600000],
  ["2025-12-31", "2026-02-12", 65179000000, 54127000000, null, 25731000000, null, 20640000000, 8972000000, 112476000000, 35228000000],
]);
const ZTS = standIn([
  ["2021-12-31", "2022-02-15", 7776000000, 5473000000, null, 2488000000, 224000000, 2037000000, 1736000000, 13900000000, 1797000000],
  ["2022-12-31", "2023-02-14", 8080000000, 5626000000, null, 2656000000, 221000000, 2114000000, 1326000000, 14900000000, 3167000000],
  ["2023-12-31", "2024-02-13", 8544000000, 5983000000, null, 2936000000, 239000000, 2344000000, 1621000000, 14300000000, 1889000000],
  ["2024-12-31", "2025-02-13", 9256000000, 6537000000, null, 3133000000, 225000000, 2486000000, 2298000000, 14200000000, 3412000000],
  ["2025-12-31", "2026-02-12", 9467000000, 6801000000, null, 3360000000, 222000000, 2673000000, 2283000000, 15500000000, 2235000000],
]);
// An insurer: its balance sheet isn't split into current and long-term.
const TRV = standIn([
  ["2024-12-31", "2025-02-13", 46423000000, null, null, 6180000000, 392000000, 4999000000, null, 133189000000, null],
  ["2025-12-31", "2026-02-12", 48828000000, null, null, 7796000000, 425000000, 6288000000, null, 143708000000, null],
]);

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

/** An exchange that grew by buying others, as Finnhub returned it on 2026-12-18: period, filed, revenue, operating income, net income, free cash flow, total assets, current liabilities (its members' margin among them), goodwill, intangibles. */
type BoughtRow = [string, string, number, number, number, number, number, number, number, number];
const ICE: ReportedPeriod[] = ([
  ["2021-12-31", "2022-02-03", 9168000000, 3449000000, 4058000000, 2944000000, 193502000000, 153411000000, 21123000000, 13736000000],
  ["2022-12-31", "2023-02-02", 9636000000, 3638000000, 1446000000, 3329000000, 194338000000, 149171000000, 21111000000, 13090000000],
  ["2023-12-31", "2024-02-08", 9903000000, 3694000000, 2368000000, 3352000000, 136084000000, 84626000000, 30553000000, 17317000000],
  ["2024-12-31", "2025-02-06", 11761000000, 4309000000, 2754000000, 4203000000, 139428000000, 89553000000, 30595000000, 16306000000],
  ["2025-12-31", "2026-02-05", 12640000000, 4929000000, 3315000000, 4289000000, 136887000000, 84116000000, 30646000000, 15353000000],
] as BoughtRow[]).map(([period, filed, revenue, operatingIncome, netIncome, freeCashFlow, totalAssets, currentLiabilities, goodwill, intangibles]) => ({
  period, filed, revenue, operatingIncome, netIncome, freeCashFlow, totalAssets, currentLiabilities, goodwill, intangibles,
  periodStart: null, year: Number(period.slice(0, 4)), quarter: null, form: "10-K", costOfRevenue: null, grossProfit: null, dilutedEps: null,
  depreciation: null, operatingCashFlow: null, capex: null, cash: null, equity: null, pretaxIncome: null, interestExpense: null,
}));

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

  it("ICE, mostly goodwill and intangibles from the companies it bought: its return on tangible capital beside the return on capital", () => {
    const q = businessQuality(ICE, new Date("2026-12-18T12:00:00Z"))!;
    expect(q).toMatchObject({ averageReturn: 8.4, lowestReturn: 7.2, averageTangible: 84, lowestTangible: 33.2, averageBoughtPct: 87.4 });
    expect(q.years.map((y) => y.returnOnTangible)).toEqual([65.9, 33.2, 103, 144.9, 72.8]);
    const text = businessQualityText("ICE", q).split("\n");
    expect(text[1]).toBe(
      "Fiscal years 2021–2025. Return on capital is operating income ÷ (total assets − current liabilities). Return on tangible capital is the same without goodwill and intangible assets, what the company paid for the companies it bought.",
    );
    expect(text).toContain("Goodwill and intangibles           87%     76%     93%     94%     87%");
    expect(text).toContain("Return on tangible capital       65.9%   33.2%  103.0%  144.9%   72.8%");
    expect(text.at(-1)).toContain("return on capital averaged 8.4%, lowest 7.2%; on tangible capital it averaged 84.0%, lowest 33.2%, and goodwill and intangibles were 87% of its capital;");
  });

  it("a year whose goodwill and intangibles are all its capital has no tangible return, and the text says which", () => {
    const heavy = ICE.map((p, i) => (i === 4 ? { ...p, goodwill: 50000000000 } : p));
    const q = businessQuality(heavy, new Date("2026-12-18T12:00:00Z"))!;
    expect(q.years[4].returnOnTangible).toBeNull();
    expect(q.lowestTangible).toBe(33.2);
    expect(businessQualityText("ICE", q)).toContain("goodwill and intangibles were all its capital or more in 2025, so there is no tangible return then");
  });

  it("ZTS files no operating income: income before tax plus interest expense stands in, and the text says so (expert review 1.0a-8)", () => {
    const q = businessQuality(ZTS, DEC_2)!;
    expect(q).toMatchObject({ averageReturn: 26.1, lowestReturn: 22.4, cashPct: 79 });
    expect(q.years.every((y) => y.from === "PRETAX_PLUS_INTEREST")).toBe(true);
    expect(businessQualityText("ZTS", q)).toContain("No operating income is filed in these years, so it is income before tax plus interest expense, the usual stand-in.");
  });

  it("LLY files neither operating income nor interest expense: income before tax alone, and the text says the return reads a little low", () => {
    const q = businessQuality(LLY, DEC_2)!;
    expect(q).toMatchObject({ averageReturn: 23.1, lowestReturn: 17.9 });
    expect(q.years.map((y) => y.from)).toEqual(["PRETAX", "PRETAX", "PRETAX", "PRETAX", "PRETAX"]);
    expect(businessQualityText("LLY", q)).toContain("so it is income before tax alone, and the return reads a little low.");
    expect(businessQualityText("LLY", q)).not.toMatch(/No annual statement/);
  });

  it("TRV files full statements but no current liabilities: the text names that number, not a missing filing", () => {
    expect(businessQuality(TRV, DEC_2)).toBeNull();
    expect(qualityGap(TRV, DEC_2)).toBe("The newest annual statement files no current liabilities, so return on capital can't be worked out.");
    expect(businessQualityText("TRV", null, qualityGap(TRV, DEC_2))).not.toMatch(/No annual statement/);
    expect(qualityGap(ZTS, DEC_2)).toBeNull();
  });

  it("names the year whose free cash flow can't be worked out, instead of calling net income a loss", () => {
    const gap = ZTS.map((p, i) => (i === 0 ? { ...p, freeCashFlow: null } : p));
    expect(businessQualityText("ZTS", businessQuality(gap, DEC_2))).toContain("free cash flow can't be worked out for 2021 (no operating cash flow or capital spending is filed), so there is no cash ratio");
  });

  it("says when nothing with a balance sheet is filed", () => {
    expect(businessQualityText("XYZ", businessQuality([], DEC_2))).toContain("can't be worked out");
    expect(qualityGap([], DEC_2)).toBe("No annual statement is filed, so these numbers can't be worked out.");
  });
});
