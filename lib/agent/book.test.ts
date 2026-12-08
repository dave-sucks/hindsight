jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { casesAsSentToday, casesText, lastSessionDay, watchedIn, withoutWhenRead } from "./book";

describe("the book, and what each case rests on (expert review 2.5-5)", () => {
  it("lists each stock once, the held one, held then watched, with its analyst, its belief's first sentence and its KPIs; no buy lines", () => {
    const text = casesText([
      { ticker: "ceg", status: "WATCHING", analyst: "PEAD Specialist", belief: "A watch.", kpis: ["a watch's line"] },
      { ticker: "CEG", status: "HOLDING", analyst: "Secular Compounder", belief: "Nuclear power wins the data-center contracts. More.", kpis: ["Nuclear contracts: on track at 500 MW+ a quarter, broken under 300 MW for two quarters. Read at each report [STRUCTURED:filings]", "Guidance: broken by a cut at any report."] },
      { ticker: "AAOI", status: "WATCHING", analyst: null, belief: null, kpis: [] },
    ]);
    expect(text).toBe(
      [
        "## The book, and what each case rests on",
        "Holding (1):",
        "- CEG · Secular Compounder · Nuclear power wins the data-center contracts.",
        "  - Nuclear contracts: on track at 500 MW+ a quarter, broken under 300 MW for two quarters. Read at each report",
        "  - Guidance: broken by a cut at any report.",
        "Watching (1):",
        "- AAOI · no belief written",
      ].join("\n"),
    );
  });

  it("sends a holding's KPIs whole and a watch's without a closing sentence that says only when it is read (expert review F1-32)", () => {
    const kpis = ["Services growth: on track at 10% or more; wrong under 8% for two quarters in a row. Read at each quarterly report.", "Share count: on track falling about 2% a year."];
    const text = casesText([
      { ticker: "AAPL", status: "WATCHING", analyst: "Secular Compounder", belief: "Services keep paying.", kpis },
      { ticker: "MSFT", status: "HOLDING", analyst: "Secular Compounder", belief: "Azure keeps growing.", kpis },
    ]);
    expect(text).toBe(
      [
        "## The book, and what each case rests on",
        "Holding (1):",
        "- MSFT · Secular Compounder · Azure keeps growing.",
        "  - Services growth: on track at 10% or more; wrong under 8% for two quarters in a row. Read at each quarterly report.",
        "  - Share count: on track falling about 2% a year.",
        "Watching (1):",
        "- AAPL · Secular Compounder · Services keep paying.",
        "  - Services growth: on track at 10% or more; wrong under 8% for two quarters in a row.",
        "  - Share count: on track falling about 2% a year.",
      ].join("\n"),
    );
  });

  it("takes off only a last sentence that opens with Read and says nothing but the timing; anything else is sent as written", () => {
    // The usual shape: a bare timing sentence, with and without its full stop.
    expect(withoutWhenRead("Gross margin: on track at 25% or better; wrong below 24% in any quarter. Read at each report.")).toBe("Gross margin: on track at 25% or better; wrong below 24% in any quarter.");
    expect(withoutWhenRead("Orders (they were $1.36 billion on Sept. 30) Read at the fourth-quarter report")).toBe("Orders (they were $1.36 billion on Sept. 30)");
    expect(withoutWhenRead("Share count: wrong on any offering. Read in each 10-Q and any offering filing.")).toBe("Share count: wrong on any offering.");
    expect(withoutWhenRead("Ruling: wrong if the patent falls. Read when the court rules.")).toBe("Ruling: wrong if the patent falls.");
    // The readings come after it: nothing is cut, so no reading is lost.
    const readFirst = "Guidance: read at the Q1 report. Read at each report. On track above $2.04B; broken below $2.00B.";
    expect(withoutWhenRead(readFirst)).toBe(readFirst);
    // Said another way, or all there is.
    expect(withoutWhenRead("Fuel recovery: wrong below 15%. Watch at each report.")).toBe("Fuel recovery: wrong below 15%. Watch at each report.");
    expect(withoutWhenRead("Read at each report.")).toBe("Read at each report.");
    expect(withoutWhenRead("")).toBe("");
  });

  it("keeps a closing Read sentence that carries a reading, a reason or a date", () => {
    const kept = (closing: string) => {
      const kpi = `The measure: on track at 10% or more; wrong under 8%. ${closing}`;
      expect(withoutWhenRead(kpi)).toBe(kpi);
    };
    // A reading in brackets (the expected reading is no news).
    kept("Read on the decision and on any 8-K before it (Praxis has said it gives no regulatory updates until the date, so no news is the expected reading).");
    // From when it is judged, and why.
    kept("Read at each report, judged from the first quarter of 2027, since the company's own forecast already makes the fourth quarter of 2026 weak.");
    // A second clause with what is expected.
    kept("Read at the Zscaler vote and each filing on the deal; closing is expected August 2027 to January 2028.");
    // A date: the month in full or short, a year, a fiscal year, a day in figures.
    kept("Read on March 15, 2027.");
    kept("Read on Feb. 4, 2027.");
    kept("Read at the Q3 FY2027 report on December 3, 2026.");
    kept("Read at the December 9 report and the one in March.");
    kept("Read at the fourth-quarter report, early 2027.");
    kept("Read at the fourth-quarter report in late January.");
    kept("Read on 12/9.");
    // One of the words alone.
    kept("Read at each report since the spin-off.");
    kept("Read at the next report, so one quarter is enough.");
    kept("Read when the expected ruling comes.");
  });

  it("writes a saved day's cases as they are sent today: the same text casesText writes now, and a text with no Watching list untouched", () => {
    const rows = [
      { ticker: "AAPL", status: "WATCHING" as const, analyst: "Secular Compounder", belief: "Services keep paying.", kpis: ["Services growth: wrong under 8%. Read at each quarterly report."] },
      { ticker: "MSFT", status: "HOLDING" as const, analyst: "Secular Compounder", belief: "Azure keeps growing.", kpis: ["Azure growth: wrong under 25%. Read at each quarterly report."] },
    ];
    const today = casesText(rows);
    const savedWhole = today.replace("  - Services growth: wrong under 8%.", "  - Services growth: wrong under 8%. Read at each quarterly report.");
    expect(savedWhole).not.toBe(today);
    expect(casesAsSentToday(savedWhole)).toBe(today);
    expect(casesAsSentToday(today)).toBe(today);
    const unlisted = "## Our stocks\n- AAPL · a watch\n  - Services growth: wrong under 8%. Read at each quarterly report.";
    expect(casesAsSentToday(unlisted)).toBe(unlisted);
    // A day before 2.5-5: the stocks listed first, then every stock's KPIs under its ticker alone. The first list says which are watched.
    const older = ["## The book", "Holding (1):", "- MSFT · Secular Compounder · Azure keeps growing.", "Watching (1):", "- AAPL · Secular Compounder · Services keep paying. · no buy trigger", "", "## What each thesis rests on", "- AAPL", "  - Services growth: wrong under 8%. Read at each quarterly report.", "- MSFT", "  - Azure growth: wrong under 25%. Read at each quarterly report."];
    expect(casesAsSentToday(older.join("\n")).split("\n")).toEqual([...older.slice(0, 8), "  - Services growth: wrong under 8%.", ...older.slice(9)]);
  });

  it("says none when nothing is held or watched", () => {
    expect(casesText([])).toBe("## The book, and what each case rests on\nHolding (0):\n- none\nWatching (0):\n- none");
  });
});

describe("a watch says how it moved (gap g-reviewer-watch-moves)", () => {
  it("a watch's row gives its move on the price's session; a holding's move is the portfolio's, and a watch with none says nothing", () => {
    const text = casesText([
      { ticker: "PANW", status: "WATCHING", analyst: "PEAD Specialist", belief: "Palo Alto replaces the stack.", kpis: [], move: { pct: 10.24, on: "Mon, Nov 30" } },
      { ticker: "CRWD", status: "WATCHING", analyst: "PEAD Specialist", belief: "Falcon keeps winning.", kpis: [], move: { pct: -1.04, on: "Mon, Nov 30" } },
      { ticker: "ADI", status: "WATCHING", analyst: null, belief: "Analog recovers.", kpis: [], move: null },
      { ticker: "MU", status: "HOLDING", analyst: "Tech Leaders", belief: "Memory is short.", kpis: [], move: { pct: 6, on: "Mon, Nov 30" } },
    ]);
    expect(text.split("\n")).toEqual([
      "## The book, and what each case rests on",
      "Holding (1):",
      "- MU · Tech Leaders · Memory is short.",
      "Watching (3):",
      "- ADI · Analog recovers.",
      "- CRWD · −1.0% on Mon, Nov 30 · PEAD Specialist · Falcon keeps winning.",
      "- PANW · +10.2% on Mon, Nov 30 · PEAD Specialist · Palo Alto replaces the stack.",
    ]);
  });

  it("a saved day's watch takes its move at the replay, once, a flat one too; a holding and a watch with none stand", () => {
    const saved = ["## The book, and what each case rests on", "Holding (1):", "- MU · Tech Leaders · Memory is short.", "Watching (3):", "- ADI · Analog recovers.", "- CRWD · Falcon keeps winning.", "- PANW · PEAD Specialist · Palo Alto replaces the stack."].join("\n");
    const moves = { PANW: { pct: 10.24, on: "Mon, Nov 30" }, CRWD: { pct: 0.01, on: "Mon, Nov 30" }, MU: { pct: 6, on: "Mon, Nov 30" } };
    const today = casesAsSentToday(saved, moves);
    expect(today.split("\n").slice(2)).toEqual([
      "- MU · Tech Leaders · Memory is short.",
      "Watching (3):",
      "- ADI · Analog recovers.",
      "- CRWD · 0.0% on Mon, Nov 30 · Falcon keeps winning.",
      "- PANW · +10.2% on Mon, Nov 30 · PEAD Specialist · Palo Alto replaces the stack.",
    ]);
    // A row that already says its move, flat or not, keeps it once (Fable's read of #1333).
    expect(casesAsSentToday(today, moves)).toBe(today);
    expect(watchedIn(saved)).toEqual(["ADI", "CRWD", "PANW"]);
  });
});

describe("every stock says how it has traded since the close (gap g-reviewer-premarket)", () => {
  const mu = { pct: -5.88, shares: 1_512_000, since: "Fri, Dec 4" };
  it("a holding's and a watch's row say it, after the watch's session move; a stock that hasn't traded says nothing", () => {
    const text = casesText([
      { ticker: "MU", status: "HOLDING", analyst: "Tech Leaders", belief: "Memory is short.", kpis: [], offHours: mu },
      { ticker: "SMMT", status: "WATCHING", analyst: null, belief: "Ivonescimab reads out.", kpis: [], move: { pct: -1.2, on: "Fri, Dec 4" }, offHours: { pct: 0.81, shares: 17_400, since: "Fri, Dec 4" } },
      { ticker: "ADI", status: "WATCHING", analyst: null, belief: "Analog recovers.", kpis: [], offHours: null },
    ]);
    expect(text.split("\n").slice(2)).toEqual([
      "- MU · −5.9% since Fri, Dec 4's close, on 1.5M shares · Tech Leaders · Memory is short.",
      "Watching (2):",
      "- ADI · Analog recovers.",
      "- SMMT · −1.2% on Fri, Dec 4 · +0.8% since Fri, Dec 4's close, on 17K shares · Ivonescimab reads out.",
    ]);
  });

  it("a saved day takes it at the replay, after a watch's move, once", () => {
    const saved = ["## The book, and what each case rests on", "Holding (1):", "- MU · Tech Leaders · Memory is short.", "Watching (1):", "- PANW · PEAD Specialist · Palo Alto replaces the stack."].join("\n");
    const today = casesAsSentToday(saved, { PANW: { pct: 1.04, on: "Fri, Dec 4" } }, { MU: mu, PANW: { pct: 0.4, shares: 220, since: "Fri, Dec 4" } });
    expect(today.split("\n").slice(2)).toEqual([
      "- MU · −5.9% since Fri, Dec 4's close, on 1.5M shares · Tech Leaders · Memory is short.",
      "Watching (1):",
      "- PANW · +1.0% on Fri, Dec 4 · +0.4% since Fri, Dec 4's close, on 220 shares · PEAD Specialist · Palo Alto replaces the stack.",
    ]);
    expect(casesAsSentToday(today, { PANW: { pct: 1.04, on: "Fri, Dec 4" } }, { MU: mu })).toBe(today);
  });
});

describe("a watch's move is from the last session, and a flat one reads 0.0% (the second read of #1333)", () => {
  it.each([
    ["9:00 Tue before the bell", "2026-12-01T14:00:00Z", "2026-11-30"],
    ["10:00 Tue in the session", "2026-12-01T15:00:00Z", "2026-12-01"],
    ["Saturday", "2026-12-05T15:00:00Z", "2026-12-04"],
    ["9:00 the Monday after Thanksgiving week", "2026-11-30T14:00:00Z", "2026-11-27"],
  ])("the last session at %s is %s", (_when, now, day) => {
    expect(lastSessionDay(new Date(now))).toBe(day);
  });

  it("a move that rounds to zero is 0.0%, either side", () => {
    const row = (pct: number) => casesText([{ ticker: "ADI", status: "WATCHING", analyst: null, belief: "Analog recovers.", kpis: [], move: { pct, on: "Mon, Nov 30" } }]).split("\n").find((l) => l.startsWith("- ADI"));
    expect(row(0)).toBe("- ADI · 0.0% on Mon, Nov 30 · Analog recovers.");
    expect(row(-0.04)).toBe("- ADI · 0.0% on Mon, Nov 30 · Analog recovers.");
    expect(row(0.05)).toBe("- ADI · +0.1% on Mon, Nov 30 · Analog recovers.");
  });
});
