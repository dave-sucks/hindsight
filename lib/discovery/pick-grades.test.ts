import { entryIndex, gradeAgainstFund, gradePick, lastCloseAt, moveBetween, summarize, type DayBar, summaryLine } from "./pick-grades";

// Mon Nov 2 .. Fri Nov 13 2026, ten sessions (no holidays).
const DAYS = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"];
const bars = (opens: number[], closes: number[]): DayBar[] => DAYS.slice(0, opens.length).map((date, k) => ({ date, open: opens[k], close: closes[k] }));
const flat = (n: number, v = 100) => Array.from({ length: n }, () => v);

// 9:00 AM ET on Mon Nov 2 2026 (EST, UTC−5) = 14:00Z.
const BEFORE_OPEN = new Date("2026-11-02T14:00:00Z");
// 2:00 PM ET on Mon Nov 2 = 19:00Z.
const MID_SESSION = new Date("2026-11-02T19:00:00Z");

describe("entryIndex", () => {
  it("buys that day's open for a pick before 9:30, the next day's for one after", () => {
    expect(entryIndex(BEFORE_OPEN, DAYS)).toBe(0);
    expect(entryIndex(MID_SESSION, DAYS)).toBe(1);
  });
  it("skips a day with no session", () => {
    // Sat Nov 7, 10 AM ET: Monday's open.
    expect(entryIndex(new Date("2026-11-07T15:00:00Z"), DAYS)).toBe(5);
  });
  it("is -1 when the buy's session hasn't come", () => {
    expect(entryIndex(new Date("2026-11-13T22:00:00Z"), DAYS)).toBe(-1);
  });
});

describe("gradePick", () => {
  it("grades 5 days held from the buy's open to the 5th session's close, against SPY the same days", () => {
    const stock = bars([100, 0, 0, 0, 0], [0, 0, 0, 0, 110]);
    const spy = bars([400, ...flat(9, 400)], [...flat(4, 400), 404, ...flat(5, 404)]);
    const g = gradePick(BEFORE_OPEN, stock, spy);
    expect(g.boughtOn).toBe("2026-11-02");
    const five = g.horizons[5];
    expect(five.status).toBe("graded");
    if (five.status !== "graded") return;
    expect(five.soldOn).toBe("2026-11-06");
    expect(five.ret).toBeCloseTo(0.1);
    expect(five.spy).toBeCloseTo(0.01);
    expect(five.excess).toBeCloseTo(0.09);
  });

  it("says not yet, with the due date, when the sell's session hasn't come", () => {
    const g = gradePick(BEFORE_OPEN, bars(flat(10), flat(10)), bars(flat(10), flat(10)));
    expect(g.horizons[20]).toEqual({ status: "not_yet", dueOn: "2026-11-27" });
    expect(g.horizons[60].status).toBe("not_yet");
  });

  it("says not yet for every horizon when the buy's session hasn't come", () => {
    const g = gradePick(new Date("2026-11-13T22:00:00Z"), [], bars(flat(10), flat(10)));
    expect(g.boughtOn).toBeNull();
    expect(g.horizons[5]).toEqual({ status: "not_yet", dueOn: "2026-11-20" });
  });

  it("counts the due dates from Monday for a pick before the open on a weekend", () => {
    // Sat Nov 14, 6 AM ET: bought Mon Nov 16, the 5th session Fri Nov 20.
    const g = gradePick(new Date("2026-11-14T11:00:00Z"), [], bars(flat(10), flat(10)));
    expect(g.horizons[5]).toEqual({ status: "not_yet", dueOn: "2026-11-20" });
  });

  it("has no price when the stock has no bar on the buy's day", () => {
    const g = gradePick(BEFORE_OPEN, [{ date: "2026-11-03", open: 1, close: 1 }], bars(flat(10), flat(10)));
    expect(g.horizons[5]).toEqual({ status: "no_price" });
  });

  it("sells a stock missing the sell's day at its last close before it", () => {
    const stock = bars([50, 50, 50], [50, 50, 45]);
    const g = gradePick(BEFORE_OPEN, stock, bars(flat(10), flat(10)));
    const five = g.horizons[5];
    expect(five.status === "graded" && five.ret).toBeCloseTo(-0.1);
  });
});

describe("gradeAgainstFund", () => {
  const spy = bars(flat(10, 400), [...flat(4, 400), 404, ...flat(5, 404)]);
  const grade = gradePick(BEFORE_OPEN, bars([100, 0, 0, 0, 0], [0, 0, 0, 0, 110]), spy);

  it("takes the fund's return over the same sessions and the stock's excess over it", () => {
    const vs = gradeAgainstFund(grade, bars(flat(5, 50), [...flat(4, 50), 52]));
    const five = vs[5];
    expect(five.status).toBe("graded");
    if (five.status !== "graded") return;
    expect(five.ret).toBeCloseTo(0.1);
    expect(five.spy).toBeCloseTo(0.04);
    expect(five.excess).toBeCloseTo(0.06);
    expect(five.soldOn).toBe("2026-11-06");
    expect(vs[20]).toEqual(grade.horizons[20]);
  });

  it("says the classification is missing for a stock with no fund, never the S&P's figure", () => {
    expect(gradeAgainstFund(grade, null)[5]).toEqual({ status: "no_fund", missing: "classification" });
  });

  it("says the fund's bars are missing when it has none, or none on the day sold", () => {
    expect(gradeAgainstFund(grade, [])[5]).toEqual({ status: "no_fund", missing: "bars" });
    expect(gradeAgainstFund(grade, bars(flat(3, 50), flat(3, 50)))[5]).toEqual({ status: "no_fund", missing: "bars" });
  });

  it("is left out of the average where the fund is missing", () => {
    const s = summarize([{ horizons: gradeAgainstFund(grade, null) }, { horizons: gradeAgainstFund(grade, bars(flat(5, 50), [...flat(4, 50), 52])) }]);
    expect(s[5]).toMatchObject({ graded: 1, beat: 1 });
    expect(s[5].avgExcess).toBeCloseTo(0.06);
  });
});

describe("summarize", () => {
  it("counts the graded, the ones that beat the S&P, and the average excess", () => {
    const spy = bars(flat(10), flat(10));
    const up = gradePick(BEFORE_OPEN, bars(flat(5), [...flat(4), 110]), spy);
    const down = gradePick(BEFORE_OPEN, bars(flat(5), [...flat(4), 96]), spy);
    const s = summarize([up, down]);
    expect(s[5]).toMatchObject({ graded: 2, beat: 1 });
    expect(s[5].avgExcess).toBeCloseTo(0.03);
    expect(s[20]).toEqual({ graded: 0, beat: 0, avgExcess: null, avgReturn: null });
  });
});

describe("lastCloseAt and moveBetween", () => {
  const closes = bars(flat(5), [100, 102, 104, 98, 110]);
  it("reads the last session that had closed by the moment: the day before during a session, that day's after the bell", () => {
    expect(lastCloseAt(closes, MID_SESSION)).toBeNull();
    expect(lastCloseAt(closes, new Date("2026-11-03T19:00:00Z"))?.date).toBe("2026-11-02");
    // 4:30 PM ET on Tue Nov 3.
    expect(lastCloseAt(closes, new Date("2026-11-03T21:30:00Z"))?.date).toBe("2026-11-03");
    // A weekend reads Friday's.
    expect(lastCloseAt(bars(flat(10), flat(10)), new Date("2026-11-14T15:00:00Z"))?.date).toBe("2026-11-13");
  });
  it("moves from one known close to the other, null without both", () => {
    // From Tue's close (102, a Wed-morning moment) to Fri's (110, a Fri-evening moment).
    expect(moveBetween(closes, new Date("2026-11-04T15:00:00Z"), new Date("2026-11-06T22:00:00Z"))).toBeCloseTo(110 / 102 - 1);
    expect(moveBetween(closes, MID_SESSION, new Date("2026-11-06T22:00:00Z"))).toBeNull();
  });
});

describe("summaryLine", () => {
  it("says, per horizon, how many beat the S&P of those graded and by how much on average", () => {
    const summary = {
      5: { graded: 2, beat: 1, avgExcess: 0.012, avgReturn: 0.02 },
      20: { graded: 0, beat: 0, avgExcess: null, avgReturn: null },
      60: { graded: 1, beat: 0, avgExcess: -0.05, avgReturn: -0.01 },
    };
    expect(summaryLine(3, summary)).toBe("3 picks against the S&P · 5 days: 1 of 2 beat it, +1.2% on average · 20 days: none graded yet · 60 days: 0 of 1 beat it, −5.0% on average");
    expect(summaryLine(1, summary, "its industry fund", ["stock turned down", "stocks turned down"])).toMatch(/^1 stock turned down against its industry fund · 5 days: 1 of 2 beat it/);
  });
});
