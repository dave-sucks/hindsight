import { fundsBoardOf, fundsBoardText, fundsOver3MOf } from "@/lib/market-data/funds-board";
import { GICS_FUNDS } from "@/lib/universe/gics";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";

const snap = (asOf: string, m3: number | null) => ({ asOf, rsVsSpy: { "1M": null, "3M": m3, "6M": null } }) as unknown as IndicatorSnapshot;

describe("the funds board (expert review 1.14-10)", () => {
  it("every fund in the GICS table: the 11 sector SPDRs and the finer funds, each once", () => {
    const funds = GICS_FUNDS.map((f) => f.fund);
    expect(new Set(funds).size).toBe(funds.length);
    expect(GICS_FUNDS.filter((f) => f.level === "sector")).toHaveLength(11);
    expect(funds).toEqual(expect.arrayContaining(["XLK", "SMH", "IGV", "XBI", "KRE", "IYT"]));
  });

  it("ranks the funds read best to worst and names the ones the snapshot lacks", () => {
    const board = fundsBoardOf(new Map([["XLP", snap("2026-12-04", 15.5)], ["SMH", snap("2026-12-04", -17)], ["IGV", snap("2026-12-03", 1.7)], ["XLK", snap("2026-12-04", null)]]))!;
    expect(board.asOf).toBe("2026-12-04");
    expect(board.rows.map((r) => r.fund)).toEqual(["XLP", "IGV", "SMH"]);
    expect(board.missing).toContain("XLK");
    expect(fundsBoardOf(new Map())).toBeNull();
  });

  it("names ours under its sector's fund and its industry's, and those not classified apart", () => {
    const board = fundsBoardOf(new Map([["XLK", snap("2026-12-04", -8.8)], ["SMH", snap("2026-12-04", -17)], ["IGV", snap("2026-12-04", 1.7)], ["XLU", snap("2026-12-04", 4)]]))!;
    const text = fundsBoardText(board, new Map([["MU", "45301020"], ["NVDA", "45301020"], ["PLTR", "45103010"], ["CEG", "55105020"], ["NEW", null]]));
    expect(text).toContain("as of the close on Fri Dec 4");
    expect(text).toContain("- Utilities (XLU, sector) +4.0: CEG");
    expect(text).toContain("- Software (IGV, industry) +1.7: PLTR");
    expect(text).toContain("- Information Technology (XLK, sector) −8.8: MU, NVDA, PLTR");
    expect(text).toContain("- Semiconductors & Semiconductor Equipment (SMH, industry) −17.0: MU, NVDA");
    expect(text).toContain("Not classified yet, so on no line: NEW.");
    expect(fundsBoardText(board, null)).toContain("Which of our stocks are in each couldn't be read this run.");
  });

  it("the sector ranking the market numbers give is the same function", () => {
    expect(fundsOver3MOf(new Map([["XLK", snap("2026-12-04", 1)], ["XLU", snap("2026-12-04", 2)]]), ["XLK", "XLU", "XLE"])).toEqual({
      asOf: "2026-12-04",
      funds: [{ symbol: "XLU", vsSpy: 2 }, { symbol: "XLK", vsSpy: 1 }],
    });
  });
});
