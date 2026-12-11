/**
 * row-for-model.test.ts — the one builder (Roadmap step 8): a quiet stock is
 * one line, a stock in a situation the short row, the full row by ticker or
 * by rule. Each line explains itself; the screen's source tags are stripped;
 * a line with nothing to say is left out. Built from one saved-row fixture
 * shaped like a real held row, written inline (no fixture file).
 */
import { inheritedOnce, rowForModel, stripSourceTags } from "@/lib/agent/row-for-model";

/** A waiting trade's line, as get_trades writes it (`proposalLine`): the row says the trade in these words. */
const SALE_LINE = "IOT · Sell 300 sh · Earnings Winners · proposed Oct 7 at $40.75 · waiting for the owner, until Oct 8's close · now $40.51, −0.6% since; S&P +0.2% · would realize +$435.00 · id o1";
const BUY_LINE = "IOT · Buy 20 sh · Earnings Winners · proposed Oct 6 at $42.10 · waiting for the owner, until Oct 9's close · now $40.51, −3.8% since; S&P +0.2% · id o3";

type Row = Record<string, unknown>;

/** A held stock whose floor fired, as get_theses saves it (dates as the saved thread holds them: ISO strings). */
const held = (): Row => ({
  id: "t_iot",
  ticker: "IOT",
  direction: "LONG",
  status: "HOLDING",
  horizon: "TARGET",
  setupId: "PEAD",
  conviction: "HIGH",
  coreBelief: "IOT drifts to $47 within 60 days. [STRUCTURED:Earnings History]",
  kpis: ["ARR customers grow 38% [WEB:https://example.com/a]", "Revisions continue up", "Q3 ARR under $120M"],
  snapshot: { text: "**First sentence** of the picture [STRUCTURED:Snapshot]. Second sentence says more. Third sentence goes on for a good while longer than the others to push the whole text well past three hundred characters, so that the short row has to stop at a sentence boundary, as the rule says, instead of cutting a word in half somewhere in the middle of this very long sentence. Fourth sentence.", citations: [] },
  bullCase: { bullets: [{ text: "**Clean beat:** EPS +25% [STRUCTURED:Earnings History]" }, { text: "Upgrades [WEB:https://example.com/b]" }] },
  bearCase: { bullets: [{ text: "FCF margin guided lower" }] },
  catalystDate: "2026-10-29T00:00:00.000Z",
  scoring: { composite: 8, entryQuality: { score: 2, note: "pullback to the 50-day" }, trendStrength: { score: 2, note: "above the 200-day" }, relativeStrength: { score: 2, note: "leads SPY" }, catalystFreshness: { score: 2, note: "reported 10 days ago" } },
  convictionRationale: "All four signals clean [STRUCTURED:Earnings History].",
  researchUpdatedAt: "2026-10-05T13:35:48.491Z",
  researchPriceThen: 39.55,
  researchAge: { daysOld: 2 },
  context: "WHAT'S BEEN SAID ON $IOT\nLast look: morning run, 10-06 08:00.",
  triggers: [
    { id: "t_floor", says: "Sell if below $40.80", rationale: "Under the breakout shelf.", fireMode: "ASK_NOW", lastFiredAt: "2026-10-07T14:40:15.751Z", setBy: "AGENT" },
    { id: "t_target", says: "Review if above $47", rationale: "The objective.", setBy: "PRINCIPAL" },
  ],
  inheritedTriggers: [
    { id: "a_trail", says: "Sell if 12% below the high since we bought", rationale: "Protect the gain.", level: "ANALYST" },
    { id: "acct_filing", says: "Review if it files something material with the SEC", rationale: "Read the filing first.", level: "ACCOUNT", lastFiredAt: "2026-10-01T13:00:00.000Z" },
  ],
  triggerCount: 4,
  needsAction: { kind: "TRIGGER_FIRED", triggerId: "t_floor", action: "EXIT", repeatLine: "This sale has fired 3 days running." },
  situations: ["SALE_FIRED", "REVIEW_DUE"],
  resolved: {
    currentPrice: 40.51, unrealizedGainPct: 3.7,
    ladderHealth: { gainPct: 3.7, floor: { triggerId: "t_floor", price: 40.8, flooredGainPct: 4.45, isTrail: false, label: "below $40.80" }, flooredGainPct: 4.45, hasTrail: false, nearestRung: { triggerId: "t_target", action: "REVIEW", price: 47, distancePct: 16.0, label: "above $47" }, daysSinceLadderEdit: 1, isUnprotectedGain: false, summary: "+3.7% from entry ($39.06 → $40.51); floor locks +4.4% — below $40.80; no trail; next rung REVIEW above $47 @ $47.00 (+16.0% away); ladder last edited 1d ago" },
    floorRisk: null, triggerState: "EXIT_FIRED", triggerDetail: "below $40.80 (now $40.51)", actionability: "ACTIVE_HOLD", supersededBy: null, staleness: "FRESH", resolvedAt: "2026-10-07T20:30:00.000Z", quoteAgeMs: 0,
  },
  setup: { id: "PEAD", name: "Post-earnings drift" },
  buyBlockedByFull: null,
  heldThroughFloor: null,
  unapprovedExitCount: 0,
  history: [{ id: "u1", type: "REVIEWED", timestamp: "2026-10-06T13:01:00.000Z", summary: "Reviewed IOT", priceAtTime: 40.2, fieldChanges: { status: { to: "HOLDING" } } }],
  position: { quantity: 300, avgCost: 39.062, openedAt: "2026-10-01T17:28:24.000Z", peakPrice: 42.845 },
  proposals: [{ id: "o1", side: "SELL", intent: "CLOSE", quantity: 300, createdAt: "2026-10-07T14:40:00.000Z", expiresAt: "2026-10-08T14:40:00.000Z", line: SALE_LINE }],
  price: { current: 40.51, dayChangePct: -0.74, asOf: "2026-10-07T20:00:00.000Z" },
  chart: { asOf: "2026-10-07", sma20: 39.7, sma50: 39.47, sma200: 33.68, rsi14: 56, move5dPct: 2.1, move20dPct: 6.4, high20: 44.21, low20: 36.4, high52w: 47.47, low52w: 20.1, volumeAvg20: 5_696_040, atr14: 1.99, rsVsSpy1M: -0.6, rsVsSpy3M: 6.1 },
});

/** A quiet watched stock as get_theses saves it. */
const quiet = (): Row => ({
  id: "t_docu", ticker: "DOCU", status: "WATCHING", direction: "LONG", horizon: "TARGET", setupId: "PEAD", conviction: "MEDIUM", composite: 8,
  coreBelief: "A long belief that the line leaves out.", paid: null, currentPrice: 70.03,
  reviewDueAt: "2026-10-20T12:00:00.000Z", catalystDate: null, triggerCount: 6, researchAge: { daysOld: 9 }, resolvedActionability: "WAIT_FOR_TRIGGER", needsAction: null, situations: [],
});

describe("the research line's write-up facts (step 12, part 1)", () => {
  const seed = { id: "t_x", ticker: "XYZ", status: "WATCHING", direction: null, horizon: "COMPOUNDER", situations: ["FIRST_RESEARCH"] };
  const research = (row: Row, size: "row" | "full" = "full") => (rowForModel(row, { depth: size }) as Row).research;
  it("a seed with no claim: no write-up yet, and the date when the last one failed", () => {
    expect(research(seed)).toBe("No write-up yet.");
    expect(research({ ...seed, writerRun: { status: "FAILED", startedAt: "2026-10-05T12:01:07.188Z" } })).toBe("No write-up yet; the last write-up failed 2026-10-05.");
    expect(research({ ...seed, writerRun: { status: "FAILED", startedAt: "2026-10-05T12:01:07.188Z" } }, "row")).toBe("No write-up yet; the last write-up failed 2026-10-05.");
    expect(research({ ...seed, writerRun: { status: "COMPLETE", startedAt: "2026-10-05T12:01:07.188Z" } })).toBe("No write-up yet.");
  });
  it("a stock with research whose newest write-up failed says both", () => {
    expect(research({ ...held(), writerRun: { status: "FAILED", startedAt: "2026-10-08T12:01:07.188Z" } })).toBe("Written 2026-10-05 at $39.55, 2 days ago. The newest write-up failed 2026-10-08.");
    expect(research(held())).toBe("Written 2026-10-05 at $39.55, 2 days ago.");
  });
});

describe("the row in full", () => {
  const row = rowForModel(held()) as Row;

  it("has the keys in reading order and nothing that is empty", () => {
    expect(Object.keys(row)).toEqual([
      // Expert review 2.1 (Dec 2): the numbers first, then the case, then the Activity.
      "stock", "id", "situations", "price", "position", "triggers", "proposal_waiting",
      "repeat", "catalyst", "chart",
      "belief", "research", "kpis", "conviction_rationale", "bull_case", "bear_case", "said",
    ]);
  });

  it("writes each line with its units", () => {
    expect(row.stock).toBe("IOT · held · long · Post-earnings drift · outlook not rated yet · conviction HIGH");
    expect(row.situations).toEqual(["Possible sell", "Review"]);
    expect(row.said).toMatch(/^WHAT'S BEEN SAID ON \$IOT/);
    expect(row.position).toBe("300 sh at $39.06 → $40.51 (+3.7%), worth $12,153; bought Oct 1, 6 days ago; high since we bought $42.85, now 5.4% under it");
    expect(row.proposal_waiting).toBe(SALE_LINE);
    expect(row.price).toBe("$40.51, -0.7% today (10-07 16:00 ET)");
    // The levels are the triggers: no plan line, no protection line.
    expect(row).not.toHaveProperty("plan");
    expect(row).not.toHaveProperty("protection");
    expect(row.triggers).toEqual([
      // An agent's own trigger says nothing of who set it (expert review 2.1); the owner's still does.
      'Sell if below $40.80 · fired 10-07 10:40 ET · "Under the breakout shelf." [id t_fl]',
      'Review if above $47 · set by hand · "The objective." [id t_ta]',
      "Sell if 12% below the high since we bought · inherited",
      'Review if it files something material with the SEC · inherited · fired 10-01 09:00 ET · "Read the filing first." [id acct]',
    ]);
    expect(row.belief).toBe("IOT drifts to $47 within 60 days.");
    expect(row.kpis).toEqual(["ARR customers grow 38%", "Revisions continue up", "Q3 ARR under $120M"]);
    expect(row.conviction_rationale).toBe("All four signals clean.");
    // The playbook is named on the stock line; the row carries no second name (ER-150 review).
    expect(row).not.toHaveProperty("setup");
    expect(row.chart).toBe("as of the 2026-10-07 close: 20d $39.70 · 50d $39.47 · 200d $33.68 · RSI 56 (14-day, from the closes and the live price) · 20d range $36.40–$44.21 · 52w high $47.47, the price 14.7% under it · ATR $1.99 (4.9% of the price) · vs the S&P 1M -0.6% / 3M +6.1% · 20d avg volume 5.7M · 5d +2.1% · 20d +6.4%");
    expect(row.research).toBe("Written 2026-10-05 at $39.55, 2 days ago.");
    expect(row.catalyst).toBe("2026-10-29");
    expect(row.repeat).toBe("This sale has fired 3 days running.");
  });

  // One card per stock (lib/proposals/one-card.ts): every run on the stock reads its waiting trade whole.
  it("a trade a trigger made says its line as get_trades gives it, the trigger behind it and its reason; one a trigger made that is gone says so", () => {
    const card = { id: "o2", side: "SELL", intent: "CLOSE", quantity: 300, createdAt: "2026-10-07T14:40:00.000Z", expiresAt: null, proposedPrice: 40.75, triggerIds: ["t_floor"], rationale: "The shelf broke on volume [WEB:x].", line: SALE_LINE };
    const fromTrigger = rowForModel({ ...held(), proposals: [card] }) as Row;
    expect(fromTrigger.proposal_waiting).toBe(`${SALE_LINE}; made by "Sell if below $40.80". Its reason: The shelf broke on volume.`);
    const gone = rowForModel({ ...held(), proposals: [{ ...card, triggerIds: ["t_removed"], rationale: null }] }) as Row;
    expect(gone.proposal_waiting).toBe(`${SALE_LINE}; made by a trigger no longer on the stock`);
    // A row read before the line was kept: the same writer, from what the row holds (the S&P not priced).
    const old = rowForModel({ ...held(), proposals: [{ ...card, line: undefined, rationale: null }] }) as Row;
    expect(old.proposal_waiting).toBe(
      'IOT · Sell 300 sh · this analyst · proposed Oct 7 at $40.75 · waiting for the owner · now $40.51, −0.6% since; S&P not priced · would realize +$434.40 · id o2; made by "Sell if below $40.80"',
    );
  });

  // Expert review 1.13-4: a waiting buy says its order, its days left, and the last close against its line, limit and floor.
  it("a waiting buy says its line, its order, and the last close against the line it fired on, its limit and its floor", () => {
    const buy = {
      id: "o3", side: "BUY", intent: "OPEN", quantity: 20, createdAt: "2026-10-06T14:40:00.000Z", expiresAt: "2026-10-09T20:00:00.000Z",
      proposedPrice: 42.1, triggerIds: [],
      firedLine: { sentence: "Buy if above", price: 42.1, lines: [{ low: 42, high: null, fires: "above" }] },
      limitPrice: 43.36, orderWords: "Limit $43.36, Day", floor: 38, line: BUY_LINE,
    };
    const r = rowForModel({ ...held(), position: null, proposals: [buy], chart: { ...(held().chart as object), lastClose: 40.51 } }) as Row;
    expect(r.proposal_waiting).toBe(
      `${BUY_LINE}; its order Limit $43.36, Day; ` +
        "the last close (Oct 7), $40.51: 3.5% under the line it fired on ($42.00), back on the other side · 6.6% under its limit ($43.36) · 6.6% over its floor ($38.00)",
    );
  });

  it("an inherited rule carries its id only once it has fired; the stock's own rules always do", () => {
    const lines = row.triggers as string[];
    const unfired = lines.find((l) => l.startsWith("Sell if 12% below the high"))!;
    const fired = lines.find((l) => l.startsWith("Review if it files"))!;
    expect(unfired).not.toContain("[id");
    expect(fired).toMatch(/\[id acct\]$/);
    for (const own of lines.filter((l) => !l.includes("· inherited"))) expect(own).toMatch(/\[id t_\w+\]$/);
  });

  it("carries no score notes, no raw facts, no bookkeeping and no source tags", () => {
    for (const k of ["snapshot", "bullCase", "bearCase", "convictionRationale", "outlookReason", "resolved", "needsAction", "triggerState", "researchAge", "unapprovedExitCount", "inheritedTriggers", "proposals", "coreBelief", "context"]) {
      expect(row).not.toHaveProperty(k);
    }
    expect(JSON.stringify(row)).not.toMatch(/\[(STRUCTURED|WEB)/);
    expect(JSON.stringify(row)).not.toContain("**");
  });

  it("notes the paper record on a promoted stock and a floor risk when they exist; no rule from code on a LOW holding; no plan checks", () => {
    // A rule lives in a trigger, a playbook or a situation the owner can read, never in a line the read adds.
    const low = rowForModel({ ...held(), conviction: "LOW" }) as Row;
    expect(low).not.toHaveProperty("note");
    const promoted = rowForModel({ ...held(), status: "PROMOTED", paperTenureDays: 41, paperRealizedPnl: 812.5, paperReviewCount: 3, position: null }) as Row;
    expect(promoted.paper_record).toBe("held 41 days on paper, realized $812.50, 3 reviews");
    expect(promoted).not.toHaveProperty("position");
    const checked = rowForModel(
      { ...held(), status: "WATCHING", position: null, resolved: { ...(held().resolved as Row), planSanity: [{ kind: "ENTRY_STALE", text: "The buy level $39.55 was set 30 days ago and hasn't filled." }], floorRisk: { line: "At the $40.80 floor, 300 shares lose $1,200 — 1.8% of the account." } } },
    ) as Row;
    // A row saved before plan checks were deleted (2026-11-13) still carries them; the model never reads one.
    expect(checked).not.toHaveProperty("plan_checks");
    expect(checked.floor_risk).toBe("At the $40.80 floor, 300 shares lose $1,200 — 1.8% of the account.");
    expect(checked).not.toHaveProperty("plan");
    expect(checked).not.toHaveProperty("protection");
  });
});

describe("the row in full, and at a row's depth (docs/plans/TOOLS.md §2)", () => {
  it("in full carries the bull and bear cases (the retired research summary is never sent) and the history", () => {
    const row = rowForModel(held()) as Row;
    expect(row.bull_case).toEqual(["Clean beat: EPS +25%", "Upgrades"]);
    expect(row.bear_case).toEqual(["FCF margin guided lower"]);
    expect(row.conviction_rationale).toBe("All four signals clean.");
    expect("snapshot" in row).toBe(false);
    expect(row.research).toBe("Written 2026-10-05 at $39.55, 2 days ago.");
    // Each line its time, what changed and the price then: no ids, no stored fields.
    // The Activity is said once, as `said` (activityRead); the raw log is no second read of it (ER-150, PR 5).
    expect("history" in row).toBe(false);
    // The cases sit with the view, after the numbers.
    expect(Object.keys(row).indexOf("bull_case")).toBeGreaterThan(Object.keys(row).indexOf("chart"));
    expect(Object.keys(row).indexOf("bull_case")).toBeGreaterThan(Object.keys(row).indexOf("conviction_rationale"));
  });

  it("at a row's depth leaves the full-only fields out, cuts the long texts and drops the trigger reasons", () => {
    const long = {
      ...held(),
      coreBelief: "IOT drifts to $47 within 60 days. Revisions keep coming.",
      outlookReason: "Bullish at $40.51: the drift holds.\n\nThe second paragraph, the detail.",
      proposals: [{ id: "o2", side: "SELL", intent: "CLOSE", quantity: 300, createdAt: "2026-10-07T14:40:00.000Z", expiresAt: null, proposedPrice: 40.75, triggerIds: ["t_floor"], rationale: "The shelf broke on volume. A second sentence." }],
    };
    const row = rowForModel(long, { depth: "row" }) as Row;
    for (const k of ["bull_case", "bear_case", "history", "company", "supersededBy", "paper_record"]) expect([k, k in row]).toEqual([k, false]);
    // A cut text ends "…": the row says it is short of the whole.
    expect(row.belief).toBe("IOT drifts to $47 within 60 days. …");
    expect(row.opinion).toBe("Bullish at $40.51: the drift holds. …");
    expect(String(row.proposal_waiting)).toMatch(/Its reason: The shelf broke on volume\. …$/);
    expect(row.triggers).toEqual([
      "Sell if below $40.80 · fired 10-07 10:40 ET [id t_fl]",
      "Review if above $47 · set by hand [id t_ta]",
      // An inherited rule that fired stays on its row, with its id and no reason; one that hasn't is said once above the rows.
      "Review if it files something material with the SEC · inherited · fired 10-01 09:00 ET [id acct]",
    ]);
    const full = rowForModel(long) as Row;
    expect(full.belief).toBe(long.coreBelief);
    expect(String(full.proposal_waiting)).toMatch(/A second sentence\.$/);
  });
});

/** The seven research sections in the shapes the writer saved until 2026-11-03, when it stopped writing them (parse-sections.ts). */
const research = {
  recentCatalysts: { text: "Raised guidance on Sept 3 [WEB:https://example.com/r].", citations: [{ url: "https://example.com/r", kind: "WEB", domain: "example.com" }] },
  fundamentals: { text: "**Revenue +30%** year on year [STRUCTURED:Financials].", citations: [{ kind: "STRUCTURED", title: "Financials" }] },
  latestEarnings: { bullets: [{ text: "EPS beat by 25% [STRUCTURED:Earnings History]", citation: { kind: "STRUCTURED", title: "Earnings History" } }, { text: "Revenue beat by 5%" }] },
  catalystsAndEvents: { bullets: [{ text: "Q3 report in December [WEB:https://example.com/c]" }] },
  analystConsensus: { text: "Targets $51 to $58 [WEB:https://example.com/a].", citations: [] },
  insiderTechnical: { text: "No open-market buys in 90 days [STRUCTURED:Insider Activity].", citations: [] },
  researchData: "Raw notes [STRUCTURED:Snapshot] with numbers.",
};
const FROZEN = Object.keys(research);

describe("what nothing rewrites any more", () => {
  it("no row carries the research sections, named or not, review or not", () => {
    for (const [codes, opts] of [[[], { depth: "full" }], [["REVIEW_DUE"]], [["REVIEW_DUE"], { depth: "row" }]] as const) {
      const row = rowForModel({ ...held(), ...research, situations: [...codes] }, opts) as Row;
      for (const k of FROZEN) expect([k, row[k]]).toEqual([k, undefined]);
    }
  });
});

describe("the playbook on a row", () => {
  // The stock line names it; its text is the playbook's own, up front or one read away (ER-150).
  it("is its name on the stock line, and none of its text", () => {
    const withLines = { ...held(), ...research, setup: { ...(held().setup as Row), lines: ["Post-earnings drift (PEAD): a summary.", "What qualifies: a beat."] } };
    for (const depth of ["row", "full"] as const) {
      const row = rowForModel(withLines, { depth }) as Row;
      expect(row).not.toHaveProperty("playbook_checks");
      expect(row).not.toHaveProperty("setup");
      expect(JSON.stringify(row)).not.toContain("What qualifies: a beat.");
    }
  });
});

describe("stripSourceTags", () => {
  it("removes the screen's citations and markdown bold and nothing else", () => {
    expect(stripSourceTags("**Bold:** a claim [STRUCTURED:Earnings History] [WEB:https://x.y/z] and more.")).toBe("Bold: a claim and more.");
  });
});

// Expert review 2.1 and 2.2 (Dec 2, 2026): the row said what a stock did, not where its lines are.
// NDAQ's only buy was 8.8% under the price; EME had no buy at all; MU was 21.4% of the account, its price under its $804 floor.
describe("where the lines are (expert review 2.1, 2.2)", () => {
  // IOT as get_theses now saves it: each price line priced by the trigger check's reader, the floor, the account.
  const priced = (): Row => ({
    ...held(),
    lines: {
      t_floor: [{ low: 40.8, high: 40.8, fires: "below", typed: true, met: true, toLinePct: 0, pastPct: -0.71 }],
      t_target: [{ low: 47, high: 47, fires: "above", typed: true, met: false, toLinePct: 16.02, pastPct: null }],
      a_trail: [{ low: 37.7, high: 37.7, fires: "below", typed: false, met: false, toLinePct: -6.94, pastPct: null }],
    },
    floorId: "t_floor",
    equity: 120_000,
    chart: { ...(held().chart as Row), sma50Slope: "RISING" },
  });

  it("says each price trigger's distance, and an average's or a trail's dollars today", () => {
    expect((rowForModel(priced()) as Row).triggers).toEqual([
      'Sell if below $40.80 · met now, the price 0.7% under it · fired 10-07 10:40 ET · "Under the breakout shelf." [id t_fl]',
      'Review if above $47 · 16.0% above the price · set by hand · "The objective." [id t_ta]',
      "Sell if 12% below the high since we bought · today $37.70, 6.9% under the price · inherited",
      'Review if it files something material with the SEC · inherited · fired 10-01 09:00 ET · "Read the filing first." [id acct]',
    ]);
  });

  it("gives a holding its weight, its days held, how far under its high it is, and its floor with the loss at it against the account", () => {
    const row = rowForModel(priced()) as Row;
    expect(row.position).toBe("300 sh at $39.06 → $40.51 (+3.7%), worth $12,153, 10.1% of the account; bought Oct 1, 6 days ago; high since we bought $42.85, now 5.4% under it");
    expect(row.floor).toBe("$40.80: the price 0.7% under it; at it the position keeps $521 of gain, 0.4% of the account.");
    expect(rowForModel({ ...priced(), floorId: null }) as Row).toHaveProperty("floor", "None: no sale trigger protects this holding.");
  });

  // MU, Dec 6: over Tech Leaders' most in one stock. The setting limits new buys and adds, not what the book holds (g-over-most-in-one).
  it("says how far a holding is over its analyst's most in one stock, neutrally; inside it, nothing", () => {
    expect((rowForModel({ ...priced(), mostInOne: 10_000 }) as Row).position).toBe(
      "300 sh at $39.06 → $40.51 (+3.7%), worth $12,153, 10.1% of the account; $2,153 over this analyst's $10,000 most in one stock, which limits new buys and adds, not a holding's size; bought Oct 1, 6 days ago; high since we bought $42.85, now 5.4% under it",
    );
    expect((rowForModel({ ...priced(), mostInOne: 16_000 }) as Row).position).not.toContain("most in one stock");
  });

  it("says the 50-day's direction, how far the price is from the 52-week high, and the ATR as a % of the price", () => {
    const chart = (rowForModel(priced()) as Row).chart as string;
    expect(chart).toContain("50d $39.47, rising");
    expect(chart).toContain("52w high $47.47, the price 14.7% under it");
    expect(chart).toContain("ATR $1.99 (4.9% of the price)");
    const atHigh = rowForModel({ ...priced(), price: { current: 48, dayChangePct: 1, asOf: "2026-10-07T20:00:00.000Z" } }) as Row;
    expect(atHigh.chart).toContain("52w high $47.47, the price 1.1% over it, a new high");
  });

  it("says when a watch began, at what price, and the move since; a holding says nothing of it", () => {
    const watch = { ...priced(), status: "WATCHING", position: null, floorId: null, watchedSince: { at: "2026-09-28T14:00:00.000Z", price: 32.5 } };
    expect((rowForModel(watch) as Row).watched).toBe("Watched since Sep 28 at $32.50: +24.6%.");
    expect(rowForModel({ ...priced(), watchedSince: { at: "2026-09-28T14:00:00.000Z", price: 32.5 } }) as Row).not.toHaveProperty("watched");
  });

  it("says a watch has no buy trigger", () => {
    const watch = { ...priced(), status: "WATCHING", position: null, floorId: null, triggers: [{ id: "t_rev", says: "Review every 30 days", setBy: "DEFAULT" }], hasBuy: false };
    expect((rowForModel(watch) as Row).triggers).toContain("No buy trigger.");
    expect((rowForModel({ ...watch, hasBuy: true }) as Row).triggers).not.toContain("No buy trigger.");
    expect(rowForModel(watch) as Row).not.toHaveProperty("floor");
  });

  it("at a row's depth, leaves the company to a read in full and says an unfired inherited rule once, above the rows", () => {
    const withCompany = { ...priced(), company: "Sells fleet telematics; revenue is subscription." };
    const listed = rowForModel(withCompany, { depth: "row" }) as Row;
    expect(listed).not.toHaveProperty("company");
    expect(listed.triggers).not.toContain("Sell if 12% below the high since we bought · today $37.70, 6.9% under the price · inherited");
    // A rule that fired stays on its row with its id.
    expect((listed.triggers as string[]).some((t) => t.includes("[id acct]"))).toBe(true);
    expect(rowForModel(withCompany) as Row).toHaveProperty("company");
    expect(inheritedOnce([withCompany, { ...quiet(), inheritedTriggers: [{ id: "a_buy", says: "Review if within 5 days before earnings", level: "ACCOUNT" }] }])).toEqual([
      "Every holding also inherits these rules from its analyst and the account: Sell if 12% below the high since we bought.",
      "Every watch also inherits these rules from its analyst and the account: Review if within 5 days before earnings.",
    ]);
  });
});
