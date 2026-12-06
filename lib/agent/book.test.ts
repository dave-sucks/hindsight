jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { casesAsSentToday, casesText, withoutWhenRead } from "./book";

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

  it("sends a holding's KPIs whole and a watch's without the sentence on when each is read (expert review F1-32)", () => {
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

  it("takes off only a last sentence that opens with Read, whole; anything else is sent as written", () => {
    // The usual shape, with and without its full stop.
    expect(withoutWhenRead("Gross margin: on track at 25% or better; wrong below 24% in any quarter. Read at each report.")).toBe("Gross margin: on track at 25% or better; wrong below 24% in any quarter.");
    expect(withoutWhenRead("Orders (they were $1.36 billion on Sept. 30) Read at the fourth-quarter report, early 2027")).toBe("Orders (they were $1.36 billion on Sept. 30)");
    // The readings come after it: nothing is cut, so no reading is lost.
    const readFirst = "Guidance: read at the Q1 report. Read at each report. On track above $2.04B; broken below $2.00B.";
    expect(withoutWhenRead(readFirst)).toBe(readFirst);
    // A dated event keeps its date ("Feb." reads as a sentence end, so the tail is not one sentence).
    const dated = "FDA decision: on track with approval; wrong with a rejection letter. Read on Feb. 4, 2027.";
    expect(withoutWhenRead(dated)).toBe(dated);
    // Said another way, or all there is.
    expect(withoutWhenRead("Fuel recovery: wrong below 15%. Watch at each report.")).toBe("Fuel recovery: wrong below 15%. Watch at each report.");
    expect(withoutWhenRead("Read at each report.")).toBe("Read at each report.");
    expect(withoutWhenRead("")).toBe("");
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
