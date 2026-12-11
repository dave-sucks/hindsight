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

  it("the agents read the industry funds alone: the sectors are the market numbers' line, a stock's industry its own line (ER-150)", () => {
    const board = fundsBoardOf(new Map([["XLK", snap("2026-12-04", -8.8)], ["SMH", snap("2026-12-04", -17)], ["IGV", snap("2026-12-04", 1.7)], ["XLU", snap("2026-12-04", 4)]]))!;
    const text = fundsBoardText(board);
    expect(text.split("\n").slice(0, 4)).toEqual([
      "### Industries against the S&P",
      "Each industry fund, by its 3-month return minus the S&P's, in points, best to worst, as of the close on Fri Dec 4.",
      "- Software (IGV, industry) +1.7",
      "- Semiconductors & Semiconductor Equipment (SMH, industry) −17.0",
    ]);
    // The sector funds not read are the market numbers' to name; the industry funds not read are named here.
    expect(text).not.toMatch(/XLK|XLU|XLE/);
    expect(text).toMatch(/Not in the morning chart snapshot: .*XBI/);
  });

  it("the sector ranking the market numbers give is the same function", () => {
    expect(fundsOver3MOf(new Map([["XLK", snap("2026-12-04", 1)], ["XLU", snap("2026-12-04", 2)]]), ["XLK", "XLU", "XLE"])).toEqual({
      asOf: "2026-12-04",
      funds: [{ symbol: "XLU", vsSpy: 2 }, { symbol: "XLK", vsSpy: 1 }],
    });
  });
});
