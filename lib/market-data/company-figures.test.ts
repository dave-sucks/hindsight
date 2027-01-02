/**
 * The company figures' maths (review 5.9-1), on the SEC's own frame replies
 * for three mid-caps, read Dec 8, 2026: e.l.f. Beauty (a March fiscal year,
 * whose fourth quarters are filed only in the 10-K), Western Alliance (a bank,
 * whose "Revenues" concept is a footnote line) and Summit Therapeutics (no
 * revenue, losses). Each fixture is every frame's rows for that company.
 */

import elf from "./__fixtures__/sec-frames-elf.json";
import wal from "./__fixtures__/sec-frames-wal.json";
import smmt from "./__fixtures__/sec-frames-smmt.json";
import {
  figureColumns,
  framesFor,
  frameUrlsFor,
  growthPct,
  lastQuarters,
  periodsFromFrame,
  quarterSeries,
  type CompanyPeriodValues,
  type FrameRow,
} from "./company-figures";

type Fixture = Record<string, Record<string, FrameRow[]>>;

/** A company's stored periods, as the job would write them from these replies. */
function periodsOf(fixture: Fixture, cik: number): CompanyPeriodValues[] {
  const out: CompanyPeriodValues[] = [];
  for (const [frame, replies] of Object.entries(fixture)) {
    const p = periodsFromFrame(frame, new Map(Object.entries(replies))).get(cik);
    if (p) out.push(p);
  }
  return out;
}

const ELF = 1600033;
const WAL = 1212545;
const SMMT = 1599298;

describe("framesFor", () => {
  it("reads the quarter today is in and the eleven before, and three years", () => {
    const { quarters, years } = framesFor("2026-12-08");
    expect(quarters).toEqual([
      "CY2026Q4", "CY2026Q3", "CY2026Q2", "CY2026Q1", "CY2025Q4", "CY2025Q3",
      "CY2025Q2", "CY2025Q1", "CY2024Q4", "CY2024Q3", "CY2024Q2", "CY2024Q1",
    ]);
    expect(years).toEqual(["CY2026", "CY2025", "CY2024"]);
    expect(framesFor("2027-01-02").quarters[0]).toBe("CY2027Q1");
  });

  it("asks a quarter for its balance sheet and a year for its cash flow", () => {
    const q = frameUrlsFor("CY2026Q3");
    expect(q.find((u) => u.concept === "StockholdersEquity")?.period).toBe("CY2026Q3I");
    expect(q.some((u) => u.concept === "NetCashProvidedByUsedInOperatingActivities")).toBe(false);
    const y = frameUrlsFor("CY2025");
    expect(y.some((u) => u.concept === "StockholdersEquity")).toBe(false);
    expect(y.find((u) => u.concept === "PaymentsToAcquirePropertyPlantAndEquipment")?.period).toBe("CY2025");
  });
});

describe("periodsFromFrame", () => {
  it("takes the first concept a company filed, in order", () => {
    const p = periodsFromFrame(
      "CY2026Q3",
      new Map([
        ["Revenues", [{ cik: 1, start: "2026-07-01", end: "2026-09-30", val: 100 }]],
        ["RevenueFromContractWithCustomerExcludingAssessedTax", [{ cik: 1, start: "2026-07-01", end: "2026-09-30", val: 90 }, { cik: 2, start: "2026-07-01", end: "2026-09-30", val: 50 }]],
      ]),
    );
    expect(p.get(1)?.revenue).toBe(100);
    expect(p.get(2)?.revenue).toBe(50);
  });

  it("keeps a row to one period when a frame holds two of a company's quarters", () => {
    const p = periodsFromFrame(
      "CY2026Q1",
      new Map([
        ["Revenues", [{ cik: 1, start: "2025-11-24", end: "2026-02-15", val: 69_597 }]],
        ["RevenueFromContractWithCustomerExcludingAssessedTax", [{ cik: 1, start: "2026-02-16", end: "2026-05-10", val: 70_527 }]],
        ["NetIncomeLoss", [{ cik: 1, start: "2026-02-16", end: "2026-05-10", val: 2_000 }]],
        ["StockholdersEquity", [{ cik: 1, end: "2026-05-10", val: 33_509 }]],
      ]),
    ).get(1)!;
    expect(p).toMatchObject({ start: "2025-11-24", end: "2026-02-15", revenue: 69_597, netIncome: null, equity: null });
  });

  it("makes gross profit from revenue less the cost of revenue when no line was filed", () => {
    const p = periodsFromFrame(
      "CY2026Q3",
      new Map([
        ["Revenues", [{ cik: 1, start: "2026-07-01", end: "2026-09-30", val: 100 }]],
        ["CostOfRevenue", [{ cik: 1, start: "2026-07-01", end: "2026-09-30", val: 60 }]],
      ]),
    ).get(1)!;
    expect(p.grossProfit).toBe(40);
  });

  it("passes over a revenue concept smaller than the net income (a bank's footnote line)", () => {
    const q = periodsOf(wal as Fixture, WAL).find((p) => p.frame === "CY2026Q3")!;
    expect(q.netIncome).toBe(270_100_000);
    expect(q.revenue).toBeNull();
  });

  it("is the balance sheet alone for a quarter with no duration figure filed", () => {
    const p = periodsFromFrame("CY2026Q3", new Map([["StockholdersEquity", [{ cik: 1, end: "2026-09-30", val: 5 }]]])).get(1)!;
    expect(p).toMatchObject({ start: null, end: "2026-09-30", equity: 5, revenue: null });
  });
});

describe("quarterSeries", () => {
  it("makes a fourth quarter from its year less the three quarters inside it", () => {
    const series = quarterSeries(periodsOf(elf as Fixture, ELF));
    // e.l.f.'s fiscal year ending Mar 31, 2025: operating income was filed only for the year.
    const q4 = series.find((q) => q.end === "2025-03-31")!;
    expect(q4.derived).toEqual(["operatingIncome"]);
    expect(q4.revenue).toBe(332_645_000);
  });

  it("adds a fourth quarter only the year was filed for, and rounds the subtraction", () => {
    const series = quarterSeries(periodsOf(smmt as Fixture, SMMT));
    const q4 = series.find((q) => q.end === "2024-12-31")!;
    expect(q4.derived).toEqual(expect.arrayContaining(["netIncome", "eps"]));
    expect(q4.eps).toBe(-0.08);
  });
});

describe("figureColumns", () => {
  it("e.l.f.: growth, margins, returns and free cash flow from its filings", () => {
    expect(figureColumns(periodsOf(elf as Fixture, ELF))).toEqual({
      // 520.8M against 343.9M a year before.
      revenueGrowthQ: 51.4,
      // The last 4 quarters 1,939.0M against the 4 before, 1,385.6M.
      revenueGrowthTtm: 39.9,
      // $0.50 against $0.05.
      epsGrowthQ: 900,
      epsGrowthTtm: 2.1,
      // Growth of 51.4% after 35.5% the quarter before.
      growthChange: 15.9,
      grossMargin: 74.4,
      operatingMargin: 8.9,
      // The quarter's own 10.1% (52.4M of 520.8M) after 2.2% a year before.
      operatingMarginChange: 7.8,
      returnOnEquity: 7.1,
      fcfMargin: 11.6,
      lastQuarterEnd: "2026-09-30",
    });
  });

  it("a bank: no revenue figure, so no revenue growth or margins; EPS and returns stand", () => {
    const f = figureColumns(periodsOf(wal as Fixture, WAL));
    expect(f).toMatchObject({ revenueGrowthQ: null, revenueGrowthTtm: null, grossMargin: null, operatingMargin: null, fcfMargin: null });
    // $2.45 against $2.28.
    expect(f.epsGrowthQ).toBe(7.5);
    expect(f.returnOnEquity).toBe(13.1);
  });

  it("a company with no revenue and losses: growth is missing, never zero", () => {
    const f = figureColumns(periodsOf(smmt as Fixture, SMMT));
    expect(f).toMatchObject({ revenueGrowthQ: null, epsGrowthQ: null, epsGrowthTtm: null, grossMargin: null, fcfMargin: null, lastQuarterEnd: "2026-09-30" });
    expect(f.returnOnEquity).toBeLessThan(0);
  });

  it("one latest quarter for every column: a figure it lacks is missing, never an older quarter's", () => {
    const q = (frame: string, start: string, end: string, v: Partial<CompanyPeriodValues>): CompanyPeriodValues => ({
      frame, start, end, revenue: null, netIncome: null, eps: null, grossProfit: null, operatingIncome: null, operatingCashFlow: null, capex: null, equity: null, ...v,
    });
    const full = { revenue: 100, netIncome: 10, eps: 1, grossProfit: 40, operatingIncome: 20, equity: 200 };
    const periods = [
      q("CY2025Q3", "2025-06-01", "2025-08-31", full),
      q("CY2025Q4", "2025-09-01", "2025-11-30", full),
      q("CY2026Q1", "2025-12-01", "2026-02-28", full),
      q("CY2026Q2", "2026-03-01", "2026-05-31", full),
      // The latest quarter: revenue and EPS filed, operating income, net income and equity not.
      q("CY2026Q3", "2026-06-01", "2026-08-31", { revenue: 120, eps: 1.5, grossProfit: 50 }),
    ];
    expect(figureColumns(periods)).toEqual({
      revenueGrowthQ: 20,
      revenueGrowthTtm: null,
      epsGrowthQ: 50,
      epsGrowthTtm: null,
      // No quarter a year before May 31 to grow from.
      growthChange: null,
      // 50 + 40 × 3 over 120 + 100 × 3.
      grossMargin: 40.5,
      // Before, these came from the four quarters through May 31, beside growth through Aug 31.
      operatingMargin: null,
      operatingMarginChange: null,
      returnOnEquity: null,
      fcfMargin: null,
      lastQuarterEnd: "2026-08-31",
    });
  });

  describe("the two change columns", () => {
    const q = (frame: string, start: string, end: string, revenue: number | null, operatingIncome: number | null): CompanyPeriodValues => ({
      frame, start, end, revenue, operatingIncome, netIncome: null, eps: null, grossProfit: null, operatingCashFlow: null, capex: null, equity: null,
    });
    const yearAgo = [q("CY2025Q2", "2025-03-01", "2025-05-31", 100, 10), q("CY2025Q3", "2025-06-01", "2025-08-31", 100, 10)];
    const between = [q("CY2025Q4", "2025-09-01", "2025-11-30", 105, 11), q("CY2026Q1", "2025-12-01", "2026-02-28", 108, 12)];
    const before = q("CY2026Q2", "2026-03-01", "2026-05-31", 110, 12);

    it("a normal company: growth against the quarter before's, and the quarter's own margin against a year before", () => {
      const f = figureColumns([...yearAgo, ...between, before, q("CY2026Q3", "2026-06-01", "2026-08-31", 125, 20)]);
      // Growth of 25% after 10% the quarter before; a 16% operating margin after 10% a year before.
      expect(f).toMatchObject({ revenueGrowthQ: 25, growthChange: 15, operatingMarginChange: 6, lastQuarterEnd: "2026-08-31" });
    });

    it("missing, never zero, when the quarter before or its year-ago quarter is missing", () => {
      const latest = q("CY2026Q3", "2026-06-01", "2026-08-31", 125, 20);
      // The quarter before was not filed.
      expect(figureColumns([...yearAgo, ...between, latest])).toMatchObject({ revenueGrowthQ: 25, growthChange: null, operatingMarginChange: 6 });
      // The quarter before has no quarter a year before it.
      expect(figureColumns([yearAgo[1], ...between, before, latest])).toMatchObject({ revenueGrowthQ: 25, growthChange: null, operatingMarginChange: 6 });
      // The latest quarter has no quarter a year before it.
      expect(figureColumns([yearAgo[0], ...between, before, latest])).toMatchObject({ revenueGrowthQ: null, growthChange: null, operatingMarginChange: null });
    });

    it("a latest quarter with no operating income: the margin change is missing, the growth change stands", () => {
      const f = figureColumns([...yearAgo, ...between, before, q("CY2026Q3", "2026-06-01", "2026-08-31", 125, null)]);
      expect(f).toMatchObject({ growthChange: 15, operatingMarginChange: null, operatingMargin: null });
    });
  });

  it("no filings: every column missing", () => {
    expect(Object.values(figureColumns([])).every((v) => v == null)).toBe(true);
  });
});

describe("the pieces", () => {
  it("growth needs a positive base", () => {
    expect(growthPct(12, 10)).toBe(20);
    expect(growthPct(5, -2)).toBeNull();
    expect(growthPct(5, 0)).toBeNull();
  });

  it("a run of quarters breaks at a missing one", () => {
    const q = (end: string, revenue: number | null) => ({ frame: "CY", start: null, end, revenue, netIncome: null, eps: null, grossProfit: null, operatingIncome: null, operatingCashFlow: null, capex: null, equity: null, derived: [] });
    const series = [q("2025-12-31", 1), q("2026-03-31", null), q("2026-06-30", 1), q("2026-09-30", 1)];
    expect(lastQuarters(series, 2, (x) => x.revenue != null)?.map((x) => x.end)).toEqual(["2026-09-30", "2026-06-30"]);
    expect(lastQuarters(series, 3, (x) => x.revenue != null)).toBeNull();
  });
});
