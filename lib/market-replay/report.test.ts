import { baseRates, bestTen, endings, median, picksTable } from "./report";
import type { Pick } from "./engine";

const pick = (ticker: string, returnPct: number, soldOn: string | null, sessions: number, endedBy = "Sell if below $1.00"): Pick => ({
  ticker,
  boughtOn: "2026-09-02",
  buyPrice: 10,
  buyTrigger: "Buy if …",
  firstDay: false,
  floor: { price: 9, how: "the playbook's floor" },
  fills: [],
  soldOn,
  endedBy,
  endedKind: endedBy,
  endedFrom: soldOn ? "THESIS" : null,
  returnPct,
  sessions,
  reviews: 0,
  notWritten: [],
});

describe("the base rates", () => {
  const picks = [pick("A", 12, "2026-09-20", 10), pick("B", -6, "2026-09-10", 4), pick("C", -2, "2026-09-12", 6), pick("D", 30, null, 60, "open")];

  it("reads the sold picks for the win rate, hold and average win and loss, and every pick for the marked-to-market numbers", () => {
    expect(baseRates(picks)).toEqual({
      picks: 4,
      closed: 3,
      open: 1,
      winRate: 33.3,
      medianSessions: 6,
      avgWin: 12,
      avgLoss: -4,
      expectancy: 1.3,
      allWinRate: 50,
      allAverage: 8.5,
      allMedian: 5,
    });
    expect(baseRates([])).toMatchObject({ picks: 0, winRate: null, medianSessions: null });
    expect(median([3, 1, 2])).toBe(2);
  });

  it("counts the endings by the trigger that ended them", () => {
    expect(endings(picks)[0]).toEqual({ endedBy: "Sell if below $1.00", from: "THESIS", n: 3, avg: 1.3 });
  });

  it("takes each stock's best pick for the best ten", () => {
    expect(bestTen([...picks, pick("A", 40, null, 3)]).map((p) => [p.ticker, p.returnPct])).toEqual([["A", 40], ["D", 30], ["C", -2], ["B", -6]]);
  });

  it("lists every pick with what the book did with it", () => {
    const rows = picksTable(picks, new Map([["A", { mark: "held" as const, detail: "from 2026-09-03" }]]));
    expect(rows).toHaveLength(6);
    expect(rows[2]).toContain("held (from 2026-09-03)");
    expect(rows[5]).toContain("| still held |");
  });
});
