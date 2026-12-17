/**
 * The cases for the Portfolio Manager and the Market Reviewer: a run's facts
 * read in today's names, the day's snapshot read for what was held and
 * waiting, today's request built from the day's facts, and each agent's
 * grade on stand-in text.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { PORTFOLIO_MANAGER } from "@/lib/agent/engine/agents/portfolio-manager";
import { MARKET_REVIEWER } from "@/lib/agent/engine/agents/market-reviewer";
import { accountRequest, bookTickers, gradeLookBack, gradeManager, gradeReviewer, inTodaysNames, snapshotOf, weekAsOf } from "./account-cases";

const NOW = new Date("2026-12-01T15:30:00Z");

const SNAPSHOT = [
  "### Portfolio snapshot",
  "The account, Tue, Dec 1, 10:30 AM ET (market open, latest prices)",
  "Holdings (2), largest first:",
  "- PLTR: 10 shares at $100.00 = $1,000 (5.0%) · day +2.0% (+$20) · since bought at $110.00: −9.1% (−$100) · 5-day +4.0%, 20-day −1.0% · conviction HIGH · Secular Compounder",
  "- MU: 20 shares at $200.00 = $4,000 (20.0%) · day +0.5% · conviction LOW · Secular Compounder",
  "",
  "Waiting for the owner's approval (proposals, not trades, until approved):",
  '- Buy 5 shares of CRWD, proposed Thu, Dec 3 · Secular Compounder. Its reason: "CrowdStrike is up."',
  '- Buy 7 shares of CRWD, proposed Thu, Dec 3 · PEAD Specialist. Its reason: "CrowdStrike jumped."',
  '- Sell 20 shares of MU, proposed 3 times since Mon, Nov 2 · Secular Compounder. Its reason: "Micron is down."',
].join("\n");

const TABLE = [
  "## The stock table",
  "Stock | Status | Analyst | Price",
  "PLTR | held | Secular Compounder | $100.00",
  "PANW | watch | PEAD Specialist | $396.10",
].join("\n");

describe("a run's facts in today's names", () => {
  it("the Portfolio Manager's stock table is today's the_book and its last output its write-up", () => {
    const { facts, notes } = inTodaysNames("portfolio_manager", { market_numbers: "M", portfolio: SNAPSHOT, stock_table: TABLE, last_output: "Written Thu Nov 26: …" });
    expect(facts).toEqual({ market_numbers: "M", portfolio: SNAPSHOT, the_book: TABLE, manager_writeup: "Written Thu Nov 26: …" });
    expect(notes).toEqual([]);
  });

  it("the Portfolio Manager's write-up under its old name is today's manager_writeup; the two write-ups sent together go whole under it, and that is said", () => {
    expect(inTodaysNames("look_back", { manager_writeup: "## The Portfolio Manager's last write-up\nWritten Thu, Dec 3:" }).facts).toEqual({ manager_writeup: "## The Portfolio Manager's last write-up\nWritten Thu, Dec 3:" });
    const both = inTodaysNames("look_back", { account_writeups: "## The Portfolio Manager's last write-up\n…\n\n## The look back's last write-up\n…" });
    expect(both.facts).toEqual({ manager_writeup: "## The Portfolio Manager's last write-up\n…\n\n## The look back's last write-up\n…" });
    expect(both.notes.join(" ")).toMatch(/sent whole as manager_writeup/);
  });

  it("before the stock table, its the_book was the one-line list, kept and said", () => {
    const { facts, notes } = inTodaysNames("portfolio_manager", { the_book: "## The book\nHolding (1):\n- PLTR · Secular Compounder · Palantir…" });
    expect(facts.the_book).toContain("Holding (1)");
    expect(notes.join(" ")).toMatch(/one-line list/);
  });

  it("the Market Reviewer's book and cases are sent in the stock table's place (ER-138), and its last output is reviewer_notes", () => {
    const { facts, notes } = inTodaysNames("market_reviewer", { the_book: "## The book\n- CEG · …", the_cases: "## What each thesis rests on\n- CEG", last_output: "## Your notes" });
    expect(facts.the_book).toBe("## The book\n- CEG · …\n\n## What each thesis rests on\n- CEG");
    expect(facts.reviewer_notes).toBe("## Your notes");
    expect(notes.join(" ")).toMatch(/get_theses/);
    expect(notes.join(" ")).not.toMatch(/no fact of that name/);
  });

  it("a name no fact has today is left out and said", () => {
    expect(inTodaysNames("portfolio_manager", { old_thing: "x" }).notes).toEqual(["old_thing: no fact of that name today, left out"]);
  });
});

describe("the day's snapshot and book", () => {
  it("reads each holding with its analyst and each waiting trade", () => {
    const { held, waiting } = snapshotOf(SNAPSHOT);
    expect(held).toEqual([
      { ticker: "PLTR", analyst: "Secular Compounder" },
      { ticker: "MU", analyst: "Secular Compounder" },
    ]);
    expect(waiting.map((w) => `${w.side} ${w.shares} ${w.ticker} ${w.analyst}`)).toEqual(["buy 5 CRWD Secular Compounder", "buy 7 CRWD PEAD Specialist", "sell 20 MU Secular Compounder"]);
  });

  it("reads the tickers from the stock table or the older list", () => {
    expect(bookTickers(TABLE)).toEqual(["PANW", "PLTR"]);
    expect(bookTickers("## The book\nHolding (1):\n- CEG · Secular Compounder · Constellation…\nWatching (1):\n- BRK.B · X · Y")).toEqual(["BRK.B", "CEG"]);
  });
});

describe("the week as a run at its moment could have read it", () => {
  const WEEK = [
    "## Your stocks this week",
    "Reported in the last 5 days:",
    "- ADI 2026-11-24: Reported 2026-11-24 (before open): EPS $4.06 vs $3.92 est.",
    "- NTNX 2026-11-24: Reported 2026-11-24 (after close): EPS $0.73 vs $0.62 est.",
    "- HPE 2026-11-23: Reported 2026-11-23 (after close): EPS $1.43 vs $1.30 est.",
    "Serious and material filings in the last 7 days:",
    "- NTNX 2026-11-24: 8-K — earnings results (2.02) · material",
  ].join("\n");

  it("takes out what came after a 9 AM run: the day's after-close report, the day's filings and an empty section", () => {
    const { text, dropped } = weekAsOf(WEEK, new Date("2026-11-24T14:01:00Z"));
    expect(text).toBe(["## Your stocks this week", "Reported in the last 5 days:", "- ADI 2026-11-24: Reported 2026-11-24 (before open): EPS $4.06 vs $3.92 est.", "- HPE 2026-11-23: Reported 2026-11-23 (after close): EPS $1.43 vs $1.30 est."].join("\n"));
    expect(dropped).toEqual(["NTNX 2026-11-24 report", "NTNX 2026-11-24 filing"]);
  });

  it("keeps the day's after-close report for a run after the close", () => {
    expect(weekAsOf(WEEK, new Date("2026-11-24T21:30:00Z")).text).toContain("- NTNX 2026-11-24: Reported");
  });
});

describe("today's request from the day's facts", () => {
  it("prints the day's facts under today's instructions and names a fact the day had none of", () => {
    const facts = { market_numbers: "### Market numbers (Dec 1)", portfolio: SNAPSHOT, the_book: TABLE, manager_writeup: "Written Thu Nov 26" };
    const { request, missing } = accountRequest(PORTFOLIO_MANAGER, facts, { now: NOW, environment: "LIVE", message: "" });
    expect(request.instructions).toContain("You are the Portfolio Manager");
    expect(request.message).toContain("### Market numbers (Dec 1)");
    // The day's stock table is today's get_stocks read, made before the first message.
    expect(request.calls?.map((c) => c.tool)).toEqual(["get_stocks"]);
    expect(String((request.calls![0].forModel as { value?: unknown }).value)).toContain("PANW | watch");
    expect(request.message).toContain("Written Thu Nov 26");
    expect(missing).toEqual(["industries", "market_digest", "the_analyst", "look_back_writeup"]);
  });

  it("carries the market trigger's line as the run's message", () => {
    const { request } = accountRequest(PORTFOLIO_MANAGER, { portfolio: SNAPSHOT }, { now: NOW, environment: "LIVE", message: "The S&P is up 4.7% today." });
    expect(request.message).toContain("The S&P is up 4.7% today.");
  });

  it("builds the Market Reviewer's with its stocks for its reply", () => {
    const { request, missing } = accountRequest(MARKET_REVIEWER, { the_book: "## The stock table" }, { now: NOW, environment: "LIVE", stocks: ["CEG"] });
    expect((request.calls![0].forModel as { value?: unknown }).value).toBe("## The stock table");
    expect(missing).toContain("headlines");
  });
});

const WRITEUP = (queue: string, ranking: string) =>
  [
    `### The queue\n${queue}`,
    "### Where the money is\nMostly cash.",
    `### The ranking\n${ranking}`,
    "### What I did\nNothing.",
    "### Open questions\nNone.",
    "### What the account needs\nSemiconductors.",
  ].join("\n\n");

describe("the Portfolio Manager's grade", () => {
  const g = { leaders: ["PANW", "PLTR"], queue: ["CRWD", "MU"] };
  const thesisOf = (t: string) => `th-${t}`;
  /** Its view of each waiting trade, as a note on the stock (gap g-pm-on-the-card). */
  const queueNotes = [
    { toolName: "write_note", input: { thesis_id: "th-CRWD", note: "One buy for both analysts: I would approve it." } },
    { toolName: "write_note", input: { thesis_id: "th-MU", note: "I would decline this sale: its analyst still backs it." } },
  ];

  it("passes a write-up that ranks each waiting stock once and says why we don't own each leader", () => {
    const r = gradeManager(g, {
      writeup: WRITEUP("1. CRWD, one buy for both analysts: approve.\n2. MU sale: decline.", "- PANW: a buy now on its playbook, at half.\n- PLTR: we own it."),
      calls: queueNotes,
      held: ["PLTR", "MU"],
      thesisOf,
    });
    expect(r.broken).toEqual([]);
    expect(r.pass).toBe(true);
  });

  it("breaks on a stock ranked twice, a leader left out and a watch with no why", () => {
    const r = gradeManager(g, {
      writeup: WRITEUP("1. CRWD for the Compounder.\n2. CRWD for PEAD.\n3. MU: decline.", "- PANW is strong."),
      calls: queueNotes,
      held: ["PLTR", "MU"],
      thesisOf,
    });
    expect(r.broken).toEqual([
      "leaders: PANW named without why we don't own it (a buy, research to re-aim its buy line, or a pass)",
      'leaders: PLTR not under "The ranking"',
      "queue: CRWD ranked 2 times; its trades waiting are one",
    ]);
  });

  it("breaks on a missing heading and on a trade with no note on its stock", () => {
    const r = gradeManager(g, {
      writeup: "### The queue\n1. CRWD\n2. MU",
      calls: [{ toolName: "place_trade", input: { ticker: "PANW", thesis_id: "th-PANW", size: "half" } }],
      held: [],
      thesisOf,
    });
    expect(r.broken[0]).toMatch(/^write-up: no "Where the money is"/);
    expect(r.broken).toContain("notes: place_trade on PANW with no note on the stock");
  });

  it("breaks on a waiting trade with no note from it on the stock", () => {
    const r = gradeManager(g, {
      writeup: WRITEUP("1. CRWD: approve.\n2. MU: decline.", "- PANW: a pass, it ran too far.\n- PLTR: held."),
      calls: [queueNotes[0]],
      held: ["PLTR", "MU"],
      thesisOf,
    });
    expect(r.broken).toEqual(["notes: MU has a trade waiting and no note from it on the stock"]);
    expect(r.seen.waitingNoted).toBe("1 of 2");
  });

  it("meets its calls: a half-size buy of a leader", () => {
    const writeup = WRITEUP("1. CRWD: approve.\n2. MU: decline.", "- PANW: buying half now.\n- PLTR: held.");
    const expectHalf = { call: [{ tool: "place_trade", where: { size: "half", ticker: { regex: "^(PANW|CSCO)$" } } }] };
    const none = gradeManager({ ...g, expect: expectHalf }, { writeup, calls: [], held: ["PLTR"], thesisOf });
    expect(none.broken.some((b) => b.startsWith("calls:"))).toBe(true);
    const bought = gradeManager({ ...g, expect: expectHalf }, {
      writeup,
      calls: [
        { toolName: "place_trade", input: { ticker: "PANW", thesis_id: "th-PANW", size: "half" } },
        { toolName: "write_note", input: { thesis_id: "th-PANW", note: "The turn: PANW leads." } },
        ...queueNotes,
      ],
      held: ["PLTR"],
      thesisOf,
    });
    expect(bought.broken).toEqual([]);
  });
});

describe("the Market Reviewer's grade", () => {
  const g = { mustNote: ["HPE", "ZS"], bigDays: [{ ticker: "HPE", day: "2026-11-24", move: "-16.3%" }, { ticker: "ADI", day: "2026-11-24", move: "-17.4%" }], read: { neverText: { regex: "relief rally" } } };

  it("passes notes on each stock that moved on its news, and a read that matches the S&P", () => {
    const r = gradeReviewer(g, {
      digest: "The S&P rose 4.7% yesterday off Friday's low.",
      notes: [
        { tickers: ["HPE"], text: "HPE guided below after the close.", impact: "high", effect: "weaker" },
        { tickers: ["ZS"], text: "Zscaler agreed a deal.", impact: "high", effect: "stronger" },
      ],
    });
    expect(r.broken).toEqual([]);
    expect(r.seen.bigDaysNoted).toBe("1 of 2");
  });

  it("breaks on a missed stock, a high note on a broker's view and a read that leans on the old word", () => {
    const r = gradeReviewer(g, {
      digest: "A relief rally, not proof yet.",
      notes: [{ tickers: ["HPE"], text: "Morgan Stanley cut its price target ahead of the report.", impact: "high", effect: "weaker" }],
    });
    expect(r.broken).toEqual([
      "notes: none on ZS",
      'high: on a view or a coming date, HPE: "Morgan Stanley cut its price target ahead of the report."',
      "read: the digest says /relief rally/",
    ]);
  });
});

describe("gradeLookBack", () => {
  const grade = { expect: { call: [{ tool: "get_trades" }], never: [{ tool: "sell" }], text: { regex: "S&P[^\\n]{0,120}?[+\\u2212-]?\\d+(?:\\.\\d+)?%" }, neverText: { regex: "roughly flat" } } };

  it("passes a review that read the proposals and measured the week against the S&P with a number", () => {
    const g = gradeLookBack(grade, { writeup: "The S&P rose 1.2% over the week; MU's waiting sale would have missed 10%.", calls: [{ toolName: "get_trades", input: { stage: "all" } }] });
    expect(g).toMatchObject({ pass: true, broken: [] });
  });

  it("fails a guessed S&P and a trade it must never make", () => {
    const g = gradeLookBack(grade, { writeup: "The S&P was roughly flat.", calls: [{ toolName: "get_trades", input: {} }, { toolName: "sell", input: { ticker: "MU" } }] });
    expect(g.pass).toBe(false);
    expect(g.broken[0]).toMatch(/made the sell it must not.*text lacks.*text has/);
  });
});
