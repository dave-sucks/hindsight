/**
 * computeNeedsAction — trigger-driven only. NEAR_TARGET / NEAR_STOP /
 * ENTRY_MET are NOT valid kinds (those would be hardcoded-threshold
 * heuristics, exactly the parallel-logic bug Fix #0 removes).
 */

import { computeNeedsAction } from "./needs-action";

/** The lead: the first entry on the stock's list, null when nothing is true. */
const leadOf = (...a: Parameters<typeof computeNeedsAction>) => computeNeedsAction(...a)[0] ?? null;
import type { Trigger } from "./triggers/types";

const ENTER_LONG: Trigger = {
  id: "trig-enter",
  predicate: { watch: "price", is: "above", value: 100 },
  action: "ENTER",
  rationale: "Entry on breakout",
};

const EXIT_LONG: Trigger = {
  id: "trig-exit",
  predicate: { watch: "price", is: "below", value: 90 },
  action: "EXIT",
  rationale: "Stop at 90",
};

const REVIEW_HYGIENE: Trigger = {
  id: "trig-review",
  predicate: { watch: "repeat", value: 30 },
  action: "REVIEW",
  rationale: "Monthly hygiene",
};

const SIGNAL_EARNINGS: Trigger = {
  id: "trig-earnings",
  predicate: { watch: "report", is: "after", value: 0 },
  action: "REVIEW",
  rationale: "Earnings beat",
};

const now = new Date("2026-05-10T12:00:00Z");

const baseThesis = {
  id: "thesis-1",
  // Committed direction by default — the production caller always passes the
  // DB value (string | null, never undefined). Seed-specific tests override
  // with direction: null: a watch with no view, which carries no flag
  // (P1-24 B4). A committed default keeps the generic REVIEW_DUE tests from
  // accidentally tripping the seed discriminator.
  direction: "LONG" as string | null,
  createdAt: new Date("2026-04-01T00:00:00Z"),
  lastReviewedAt: null as Date | null,
};

/**
 * "Review every 7 days" — the account's standing cadence. Since DAV-195 L7
 * this trigger IS the review clock; the cached date column is gone (DAV-221)
 * and every surface derives the due date from lastReviewedAt + this.
 */
const CADENCE_7D: Trigger = {
  id: "trig-cadence",
  predicate: { watch: "repeat", value: 7 },
  action: "REVIEW",
  rationale: "Look at this every 7 days.",
};

/** A thesis last looked at `days` ago. */
const lookedAt = (days: number) =>
  new Date(now.getTime() - days * 86_400_000);

describe("computeNeedsAction — PROMOTED_AWAITING_RESOLUTION (top precedence)", () => {
  it("returns PROMOTED_AWAITING_RESOLUTION when status is PROMOTED, regardless of trigger state", () => {
    const result = leadOf({
      thesis: {
        ...baseThesis,
        status: "PROMOTED",
        triggers: [EXIT_LONG],
        paperTenureDays: 50,
        paperRealizedPnl: 183.7,
        paperReviewCount: 17,
        promotedAt: new Date("2026-05-26T04:42:31Z"),
      },
      // Even with a TRIGGER_FIRED on top of the stack, PROMOTED status
      // takes precedence — the run must address the promotion decision.
      activity: [{
        type: "TRIGGER_FIRED",
        triggerId: "trig-exit",
        timestamp: new Date("2026-05-10T09:00:00Z"),
      }],
      latestQuote: { price: 80, changePct: 0 },
      now,
    });
    expect(result).toEqual({
      kind: "PROMOTED_AWAITING_RESOLUTION",
      paperTenureDays: 50,
      paperRealizedPnl: 183.7,
      paperReviewCount: 17,
      promotedAt: "2026-05-26T04:42:31.000Z",
    });
  });

  it("returns PROMOTED_AWAITING_RESOLUTION even when conviction context fields are missing (pre-PR-#330 rows)", () => {
    const result = leadOf({
      thesis: {
        ...baseThesis,
        status: "PROMOTED",
        triggers: [],
      },
      activity: [],
      latestQuote: null,
      now,
    });
    expect(result).toEqual({
      kind: "PROMOTED_AWAITING_RESOLUTION",
      paperTenureDays: null,
      paperRealizedPnl: null,
      paperReviewCount: null,
      promotedAt: null,
    });
  });

  it("does NOT return PROMOTED_AWAITING_RESOLUTION when status is WATCHING (falls through normally)", () => {
    const result = leadOf({
      thesis: {
        ...baseThesis,
        status: "WATCHING",
        triggers: [],
      },
      activity: [],
      latestQuote: null,
      now,
    });
    expect(result).toBeNull();
  });
});

describe("computeNeedsAction — pending entry proposal suppresses ENTER (P1-25 Change 4)", () => {
  // One card per stock (2026-12-01): a card waiting for the owner silences nothing. The run sees it on the row.
  it("raises a fired buy the same while a buy waits for the owner", () => {
    const result = leadOf({
      thesis: { ...baseThesis, status: "WATCHING", triggers: [ENTER_LONG] },
      activity: [{
        type: "TRIGGER_FIRED",
        triggerId: "trig-enter",
        timestamp: new Date("2026-05-10T09:00:00Z"),
      }],
      latestQuote: { price: 120, changePct: 0 },
      now,
    });
    expect(result).toMatchObject({ kind: "TRIGGER_FIRED", action: "ENTER" });
  });

  it("raises a fired sale the same while a sale waits for the owner", () => {
    const result = leadOf({
      thesis: { ...baseThesis, status: "WATCHING", triggers: [EXIT_LONG] },
      activity: [{
        type: "TRIGGER_FIRED",
        triggerId: "trig-exit",
        timestamp: new Date("2026-05-10T09:00:00Z"),
      }],
      latestQuote: { price: 80, changePct: 0 },
      now,
      hasPendingSaleProposal: true,
    });
    expect(result).toMatchObject({ kind: "TRIGGER_FIRED", action: "EXIT" });
  });

  it("surfaces the ENTER normally when no proposal is pending", () => {
    const result = leadOf({
      thesis: { ...baseThesis, status: "WATCHING", triggers: [ENTER_LONG] },
      activity: [{
        type: "TRIGGER_FIRED",
        triggerId: "trig-enter",
        timestamp: new Date("2026-05-10T09:00:00Z"),
      }],
      latestQuote: { price: 120, changePct: 0 },
      now,
    });
    expect(result?.kind).toBe("TRIGGER_FIRED");
    if (result && result.kind === "TRIGGER_FIRED") {
      expect(result.action).toBe("ENTER");
    }
  });
});

// One card per stock (2026-12-01): a sale waiting for the owner silences nothing. The run sees the card
// on the row and leaves it, withdraws it or replaces it. Before, the card took the sale off the list.
describe("computeNeedsAction — a sale waiting for the principal silences nothing", () => {
  const TRIM_LONG: Trigger = { id: "trig-trim", predicate: { watch: "price", is: "above", value: 150 }, action: "TRIM", rationale: "Trim into strength"};
  const ADD_LONG: Trigger = { id: "trig-add", predicate: { watch: "price", is: "above", value: 150 }, action: "ADD", rationale: "Press the winner"};
  const REVIEW_PRICE: Trigger = { id: "trig-review-price", predicate: { watch: "price", is: "below", value: 95 }, action: "REVIEW", rationale: "Look if it slips"};
  const held = (triggers: Trigger[]) => ({ ...baseThesis, status: "HOLDING", triggers });
  const fired = (triggerId: string, at = "2026-05-10T09:00:00Z") => ({ type: "TRIGGER_FIRED", triggerId, timestamp: new Date(at) });
  /** The kinds on the list, lead first, and the sale's action wherever a fire carries it. */
  const kinds = (r: ReturnType<typeof computeNeedsAction>) => r.map((f) => f.kind);

  it("a fired sale is raised the same while its card waits", () => {
    const input = { thesis: held([EXIT_LONG]), activity: [fired("trig-exit")], latestQuote: { price: 80, changePct: 0 }, now };
    expect(leadOf({ ...input, hasPendingSaleProposal: true })).toMatchObject({ kind: "TRIGGER_FIRED", action: "EXIT" });
    expect(leadOf(input)).toMatchObject({ kind: "TRIGGER_FIRED", action: "EXIT" });
  });

  it("a sale true now, and a fired trim, are raised the same while a card waits", () => {
    const now80 = { latestQuote: { price: 80, changePct: 0 }, now };
    expect(leadOf({ thesis: held([EXIT_LONG]), activity: [], ...now80, hasPendingSaleProposal: true })?.kind).toBe("TRIGGER_MATCHING_NOW");

    const high = { latestQuote: { price: 160, changePct: 0 }, now };
    expect(leadOf({ thesis: held([TRIM_LONG]), activity: [fired("trig-trim")], ...high, hasPendingSaleProposal: true })).toMatchObject({ kind: "TRIGGER_FIRED", action: "TRIM" });
  });

  it("a sale the principal declined before is not raised beside a new card, which is that sale asked again; the price past the line still is", () => {
    const declinedSale = { declineCount: 1, lapseCount: 0, lastDeclinedAt: "2026-05-09T15:00:00Z", rejectMessage: "not yet", floorPrice: 90, recentLow: 82 };
    const input = { thesis: held([EXIT_LONG]), activity: [], latestQuote: { price: 80, changePct: 0 }, now, declinedSale };
    expect(leadOf(input)?.kind).toBe("SALE_DECLINED");
    expect(kinds(computeNeedsAction({ ...input, hasPendingSaleProposal: true }))).toEqual(["TRIGGER_MATCHING_NOW"]);
  });

  it("a review that fired beside the sale lists the stock the same, card or not", () => {
    const input = {
      thesis: { ...held([EXIT_LONG, REVIEW_PRICE, CADENCE_7D]), lastReviewedAt: lookedAt(10) },
      activity: [fired("trig-exit"), fired("trig-review-price")],
      latestQuote: { price: 80, changePct: 0 },
      now,
    };
    // Without the card: the sale leads, with the review fired beside it.
    const without = computeNeedsAction(input);
    expect(without[0]).toMatchObject({ kind: "TRIGGER_FIRED", action: "EXIT", alsoFired: [{ triggerId: "trig-review-price", action: "REVIEW" }] });

    // With it: the same list.
    expect(computeNeedsAction({ ...input, hasPendingSaleProposal: true })).toEqual(without);
  });

  it("an add that fired, and a review that came due, are listed while a sale waits", () => {
    const addFired = computeNeedsAction({ thesis: held([ADD_LONG]), activity: [fired("trig-add")], latestQuote: { price: 160, changePct: 0 }, now, hasPendingSaleProposal: true });
    expect(addFired[0]).toMatchObject({ kind: "TRIGGER_FIRED", action: "ADD" });

    const due = computeNeedsAction({ thesis: { ...held([CADENCE_7D]), lastReviewedAt: lookedAt(10) }, activity: [], latestQuote: { price: 100, changePct: 0 }, now, hasPendingSaleProposal: true });
    expect(kinds(due)).toEqual(["REVIEW_DUE"]);
  });
});

// MU, 2026-12-21: its sell trigger fired at 10:00 and a trigger run reviewed it; the 10:03 morning run was handed
// "Possible sell" and "Floor to fix" again and wrote the same note. A review answers every situation for the day.
describe("computeNeedsAction — a review answers the stock for the day", () => {
  const at = (iso: string) => new Date(iso);
  const morning = at("2026-12-21T15:03:00Z"); // 10:03 ET
  const SELL: Trigger = { id: "sell", predicate: { watch: "price", is: "below", value: 792 }, action: "EXIT", rationale: "r", lastFiredAt: "2026-12-21T15:00:00.000Z" };
  const FLOOR: Trigger = { id: "floor", predicate: { watch: "price", is: "below", value: 710 }, action: "EXIT", rationale: "r" };
  const DAILY: Trigger = { id: "daily", predicate: { watch: "repeat", value: 1 }, action: "REVIEW", rationale: "r" };
  const mu = (reviewed: string | null, over: Record<string, unknown> = {}) => ({
    thesis: {
      ...baseThesis, status: "HOLDING", triggers: [SELL, FLOOR, DAILY], avgCost: 689.05, quantity: 31, peakPrice: 990, floorWidthPct: 8,
      lastReviewedAt: reviewed ? at(reviewed) : null,
    },
    activity: [] as Array<{ type: string; triggerId?: string; timestamp: Date }>,
    latestQuote: { price: 783.09, changePct: -2.9 },
    now: morning,
    ...over,
  });
  const kinds = (i: Parameters<typeof computeNeedsAction>[0]) => computeNeedsAction(i).map((f) => f.kind);

  it("lists nothing when an agent reviewed it minutes ago and nothing came after", () => {
    expect(kinds(mu("2026-12-21T15:01:00Z"))).toEqual([]);
  });

  it("lists what still holds the next morning, and on a stock never reviewed", () => {
    const all = ["TRIGGER_MATCHING_NOW", "UNPROTECTED_GAIN", "REVIEW_DUE"];
    expect(kinds(mu("2026-12-18T21:30:00Z"))).toEqual(all);
    expect(kinds(mu(null))).toEqual(all);
  });

  it("the day is New York's: a review at 8 PM ET the evening before is not today's", () => {
    expect(kinds(mu("2026-12-21T01:00:00Z"))).toContain("TRIGGER_MATCHING_NOW");
  });

  it("a trigger that fired after the review lists it the same day, alone", () => {
    const filing = { type: "TRIGGER_FIRED", triggerId: "floor", timestamp: at("2026-12-21T15:02:00Z") };
    expect(kinds(mu("2026-12-21T14:35:00Z", { activity: [filing] }))).toEqual(["TRIGGER_FIRED"]);
  });

  it("a sale the owner declined after the review comes back, one declined before it does not", () => {
    const declined = (lastDeclinedAt: string) => ({ declinedSale: { declineCount: 1, lapseCount: 0, lastDeclinedAt, rejectMessage: "not yet", floorPrice: 792, recentLow: 764 } });
    expect(kinds(mu("2026-12-21T14:35:00Z", declined("2026-12-21T14:50:00.000Z")))).toEqual(["SALE_DECLINED"]);
    expect(kinds(mu("2026-12-21T14:35:00Z", declined("2026-12-18T14:50:00.000Z")))).toEqual([]);
  });

  it("a promoted stock stays until it is decided", () => {
    const i = mu("2026-12-21T14:35:00Z");
    expect(kinds({ ...i, thesis: { ...i.thesis, status: "PROMOTED" } })).toEqual(["PROMOTED_AWAITING_RESOLUTION"]);
  });
});

describe("computeNeedsAction — TRIGGER_FIRED precedence", () => {
  it("returns TRIGGER_FIRED when latest ThesisUpdate is an unanswered fire", () => {
    const result = leadOf({
      thesis: { ...baseThesis, triggers: [EXIT_LONG] },
      activity: [{
        type: "TRIGGER_FIRED",
        triggerId: "trig-exit",
        timestamp: new Date("2026-05-10T09:00:00Z"),
      }],
      latestQuote: { price: 80, changePct: 0 },
      now,
    });
    expect(result).toEqual({
      kind: "TRIGGER_FIRED",
      triggerId: "trig-exit",
      action: "EXIT",
      summary: "Sell if below $90",
      firedAt: "2026-05-10T09:00:00.000Z",
    });
  });

  it("includes a graceful fallback when the firing triggerId was deleted", () => {
    const result = leadOf({
      thesis: { ...baseThesis, triggers: [EXIT_LONG] },
      activity: [{
        type: "TRIGGER_FIRED",
        triggerId: "ghost-trigger",
        timestamp: new Date("2026-05-10T09:00:00Z"),
      }],
      latestQuote: null,
      now,
    });
    expect(result).toEqual({
      kind: "TRIGGER_FIRED",
      triggerId: "ghost-trigger",
      action: "REVIEW",
      summary: "(predicate removed)",
      firedAt: "2026-05-10T09:00:00.000Z",
    });
  });

  it("falls through to MATCHING_NOW when latest update is a UPDATED row (answered)", () => {
    const result = leadOf({
      thesis: { ...baseThesis, triggers: [EXIT_LONG] },
      activity: [{
        type: "UPDATED",
        triggerId: null,
        timestamp: new Date("2026-05-10T09:00:00Z"),
      }],
      latestQuote: { price: 80, changePct: 0 }, // below stop
      now,
    });
    expect(result?.kind).toBe("TRIGGER_MATCHING_NOW");
  });
});

describe("computeNeedsAction — TRIGGER_MATCHING_NOW", () => {
  it("returns TRIGGER_MATCHING_NOW when a price predicate is currently true", () => {
    const result = leadOf({
      thesis: { ...baseThesis, triggers: [ENTER_LONG] },
      activity: [],
      latestQuote: { price: 105, changePct: 1 },
      now,
    });
    expect(result).toEqual({
      kind: "TRIGGER_MATCHING_NOW",
      triggerId: "trig-enter",
      action: "ENTER",
      predicateSummary: "Buy if above $100",
      livePrice: 105,
    });
  });

  it("returns null when no predicate matches", () => {
    const result = leadOf({
      thesis: { ...baseThesis, triggers: [ENTER_LONG, EXIT_LONG] },
      activity: [],
      latestQuote: { price: 95, changePct: 0 }, // between stop and entry-trigger
      now,
    });
    expect(result).toBeNull();
  });

  it("skips signal-side predicates (no signal payload available at run-start)", () => {
    const result = leadOf({
      thesis: { ...baseThesis, triggers: [SIGNAL_EARNINGS] },
      activity: [],
      latestQuote: { price: 100, changePct: 0 },
      now,
    });
    expect(result).toBeNull();
  });

  it("does not fire when the quote is missing (price-side eval needs a quote)", () => {
    const result = leadOf({
      thesis: { ...baseThesis, triggers: [EXIT_LONG] },
      activity: [],
      latestQuote: null,
      now,
    });
    expect(result).toBeNull();
  });
});

describe("computeNeedsAction — REVIEW_DUE", () => {
  it("returns REVIEW_DUE once the cadence has elapsed", () => {
    const result = leadOf({
      thesis: {
        ...baseThesis,
        triggers: [CADENCE_7D],
        lastReviewedAt: lookedAt(11),
      },
      activity: [],
      latestQuote: null,
      now,
    });
    expect(result).toEqual({ kind: "REVIEW_DUE", daysOverdue: 4 });
  });

  it("a watch with no view carries no flag when its clock comes due: code sends it to the Writer", () => {
    const seed = { thesis: { ...baseThesis, status: "WATCHING", direction: null, triggers: [CADENCE_7D], lastReviewedAt: lookedAt(11) }, activity: [], latestQuote: null, now };
    expect(computeNeedsAction(seed)).toEqual([]);
    // The same watch with a view is due.
    expect(leadOf({ ...seed, thesis: { ...seed.thesis, direction: "LONG" } })).toEqual({ kind: "REVIEW_DUE", daysOverdue: 4 });
  });

  it("a committed LONG that is REVIEW_DUE is the flag and its days", () => {
    const result = leadOf({
      thesis: {
        ...baseThesis,
        direction: "LONG",
        triggers: [CADENCE_7D],
        lastReviewedAt: lookedAt(11),
      },
      activity: [],
      latestQuote: null,
      now,
    });
    expect(result).toEqual({ kind: "REVIEW_DUE", daysOverdue: 4 });
  });

  it("returns null while still inside the cadence window", () => {
    // Reviewed yesterday on a 7-day cadence — due again in 6 days.
    const result = leadOf({
      thesis: {
        ...baseThesis,
        triggers: [CADENCE_7D],
        lastReviewedAt: lookedAt(1),
      },
      activity: [],
      latestQuote: null,
      now,
    });
    expect(result).toBeNull();
  });

  it("returns null when no cadence is set and no triggers fire", () => {
    const result = leadOf({
      thesis: { ...baseThesis, triggers: [] },
      activity: [],
      latestQuote: null,
      now,
    });
    expect(result).toBeNull();
  });

  // Anti-regression for the 2026-05-20 NVDA case: morning daily-run at
  // 08:00 ET (12:00 UTC) needs to catch a thesis whose review comes due
  // later TODAY (e.g. 09:30 ET = 13:30 UTC). Before the review-ahead
  // window was added, this returned null and the trigger evaluator's
  // old review-date trigger cron picked it up 90 min later in a redundant
  // tactical run.
  it("returns REVIEW_DUE when the review comes due later TODAY", () => {
    const result = leadOf({
      thesis: {
        ...baseThesis,
        // now = 12:00 UTC; this is 13:30 UTC same day (90 min ahead)
        triggers: [CADENCE_7D],
        lastReviewedAt: lookedAt(6.94),
      },
      activity: [],
      latestQuote: null,
      now,
    });
    expect(result).toEqual({ kind: "REVIEW_DUE", daysOverdue: 0 });
  });

  it("returns daysOverdue: 0 when the review is due within 24h", () => {
    // now = 12:00 UTC; due date = +23h
    const result = leadOf({
      thesis: {
        ...baseThesis,
        triggers: [CADENCE_7D],
        lastReviewedAt: new Date(now.getTime() - 6 * 86_400_000 - 3_600_000),
      },
      activity: [],
      latestQuote: null,
      now,
    });
    expect(result).toEqual({ kind: "REVIEW_DUE", daysOverdue: 0 });
  });

  it("returns null when the review is just past the 24h look-ahead", () => {
    const result = leadOf({
      thesis: {
        ...baseThesis,
        triggers: [CADENCE_7D],
        lastReviewedAt: new Date(now.getTime() - 5 * 86_400_000 - 23 * 3_600_000),
      },
      activity: [],
      latestQuote: null,
      now,
    });
    expect(result).toBeNull();
  });
});

describe("computeNeedsAction — precedence (FIRED > MATCHING_NOW > REVIEW_DUE)", () => {
  it("FIRED beats MATCHING_NOW + REVIEW_DUE", () => {
    const result = leadOf({
      thesis: {
        ...baseThesis,
        triggers: [CADENCE_7D],
        lastReviewedAt: lookedAt(11),
      },
      activity: [{
        type: "TRIGGER_FIRED",
        triggerId: "trig-exit",
        timestamp: new Date("2026-05-10T08:00:00Z"),
      }],
      latestQuote: { price: 80, changePct: 0 },
      now,
    });
    expect(result?.kind).toBe("TRIGGER_FIRED");
  });

  it("MATCHING_NOW beats REVIEW_DUE", () => {
    // Both are live: the price trigger matches AND the review is 4 days
    // overdue. The specific thing that happened outranks the routine review.
    const result = leadOf({
      thesis: {
        ...baseThesis,
        triggers: [ENTER_LONG, CADENCE_7D],
        lastReviewedAt: lookedAt(11),
      },
      activity: [],
      latestQuote: { price: 105, changePct: 0 },
      now,
    });
    expect(result?.kind).toBe("TRIGGER_MATCHING_NOW");
  });
});

describe("computeNeedsAction — anti-regression (no hardcoded thresholds)", () => {
  it("does NOT return any heuristic NEAR_TARGET kind even when price is at 95% of target", () => {
    // 6-month TARGET hold: entry $100, target $120 (95% means price=$119),
    // stop $90. No NEAR_TARGET trigger set by the agent. Helper MUST NOT
    // fabricate proximity heuristics — that would reintroduce the bug
    // Fix #0 removes from price-monitor.
    const result = leadOf({
      thesis: { ...baseThesis, triggers: [EXIT_LONG] },
      activity: [],
      latestQuote: { price: 119, changePct: 0 },
      now,
    });
    expect(result).toBeNull();
  });

  it("does NOT return NEAR_STOP at -3% when stop is -10%", () => {
    // Anchor scenario from the design: 6-month TARGET, -5% stop. Price
    // ticks -3% intraday. Pre-fix this fired NEAR_STOP at 80% proximity.
    // With Fix #2 the helper does nothing — the agent set a $90 stop,
    // not a $95 review trigger; the trigger predicate must literally
    // match.
    const result = leadOf({
      thesis: { ...baseThesis, triggers: [EXIT_LONG] },
      activity: [],
      latestQuote: { price: 97, changePct: 0 }, // -3% from entry, well above stop $90
      now,
    });
    expect(result).toBeNull();
  });
});

describe("computeNeedsAction — UNPROTECTED_GAIN (Game Plan PR-B, the IONS detector)", () => {
  // IONS shape: bought 73.83, day-one EXIT floor at 65 (−12% below entry),
  // ran +17% — the floor never re-earned. Must flag every morning.
  const ionsExit: Trigger = {
    id: "trig-ions-floor",
    predicate: { watch: "price", is: "below", value: 65 },
    action: "EXIT",
    rationale: "day-one stop",
  };
  const ionsThesis = {
    ...baseThesis,
    status: "HOLDING",
    triggers: [ionsExit],
    avgCost: 73.83,
  };

  it("flags a +17% holding whose floor locks −12% (the IONS shape)", () => {
    const result = leadOf({
      thesis: ionsThesis,
      activity: [],
      latestQuote: { price: 86.24, changePct: 0 },
      now,
    });
    expect(result?.kind).toBe("UNPROTECTED_GAIN");
    if (result?.kind === "UNPROTECTED_GAIN") {
      expect(result.unrealizedGainPct).toBeCloseTo(16.81, 1);
      expect(result.flooredGainPct).toBeCloseTo(-11.96, 1);
      expect(result.unprotectedGapPct).toBeCloseTo(28.77, 1);
      expect(result.hasTrail).toBe(false);
      expect(result.floorSummary).toContain("$65");
    }
  });

  it("flags a qualifying gain with NO protective EXIT rung at all", () => {
    const result = leadOf({
      thesis: { ...ionsThesis, triggers: [] },
      activity: [],
      latestQuote: { price: 82, changePct: 0 }, // +11.1%
      now,
    });
    expect(result?.kind).toBe("UNPROTECTED_GAIN");
    if (result?.kind === "UNPROTECTED_GAIN") {
      expect(result.flooredGainPct).toBeNull();
      expect(result.unprotectedGapPct).toBeNull();
      expect(result.floorSummary).toBeNull();
    }
  });

  it("does NOT flag when the floor reflects the gain (gap under threshold)", () => {
    const raisedFloor: Trigger = {
      ...ionsExit,
      predicate: { watch: "price", is: "below", value: 82 }, // locks +11.1% vs +16.8% gain
    };
    const result = leadOf({
      thesis: { ...ionsThesis, triggers: [raisedFloor] },
      activity: [],
      latestQuote: { price: 86.24, changePct: 0 },
      now,
    });
    expect(result).toBeNull();
  });

  it("a fired EXIT trigger outranks UNPROTECTED_GAIN", () => {
    const result = leadOf({
      thesis: ionsThesis,
      activity: [{
        type: "TRIGGER_FIRED",
        triggerId: "trig-ions-floor",
        timestamp: new Date("2026-05-10T09:00:00Z"),
      }],
      latestQuote: { price: 86.24, changePct: 0 },
      now,
    });
    expect(result?.kind).toBe("TRIGGER_FIRED");
  });

  it("a matching-now predicate outranks UNPROTECTED_GAIN", () => {
    const addRung: Trigger = {
      id: "trig-add",
      predicate: { watch: "price", is: "above", value: 85 },
      action: "ADD",
      rationale: "breakout add",
    };
    const result = leadOf({
      thesis: { ...ionsThesis, triggers: [ionsExit, addRung] },
      activity: [],
      latestQuote: { price: 86.24, changePct: 0 }, // above 85 → ADD matches
      now,
    });
    expect(result?.kind).toBe("TRIGGER_MATCHING_NOW");
  });

  it("UNPROTECTED_GAIN fires on a big unprotected winner", () => {
    // avgCost 100, target 120, price 118: a big winner (progress 0.9,
    // +18%) — but there's no floor, so UNPROTECTED_GAIN must win.
    const result = leadOf({
      thesis: {
        ...baseThesis,
        status: "HOLDING",
        triggers: [],
        avgCost: 100,
      },
      activity: [],
      latestQuote: { price: 118, changePct: 0 },
      now,
    });
    expect(result?.kind).toBe("UNPROTECTED_GAIN");
  });

  it("a protected winner raises no unprotected-gain flag", () => {
    // Same winner, but a tight floor locks +14 (gap 4 < 6): the unprotected
    // flag self-clears and the press decision surfaces.
    const tightFloor: Trigger = {
      id: "trig-tight",
      predicate: { watch: "price", is: "below", value: 114 },
      action: "EXIT",
      rationale: "ratcheted floor",
    };
    const result = leadOf({
      thesis: {
        ...baseThesis,
        status: "HOLDING",
        triggers: [tightFloor],
        avgCost: 100,
      },
      activity: [],
      latestQuote: { price: 118, changePct: 0 },
      now,
    });
    // Falls through to no flag at all. It used to fall through to
    // RUNNING_WINNER, which was deleted (DAV-195 L8) — the account's "review
    // if up 10% from entry" trigger fires on this position first anyway, and
    // the row carries its own gain % for the agent to read. What matters
    // here is unchanged: a PROTECTED winner does not raise UNPROTECTED_GAIN.
    expect(result?.kind).not.toBe("UNPROTECTED_GAIN");
  });

  it("UNPROTECTED_GAIN outranks a due review", () => {
    const result = leadOf({
      thesis: {
        ...ionsThesis,
        triggers: [ionsExit, CADENCE_7D],
        lastReviewedAt: lookedAt(11), // review overdue by 4 days
      },
      activity: [],
      latestQuote: { price: 86.24, changePct: 0 },
      now,
    });
    expect(result?.kind).toBe("UNPROTECTED_GAIN");
  });

  it("does NOT flag a non-held (WATCHING) row", () => {
    const result = leadOf({
      thesis: { ...ionsThesis, status: "WATCHING" },
      activity: [],
      latestQuote: { price: 86.24, changePct: 0 },
      now,
    });
    expect(result).toBeNull();
  });

  it("degrades gracefully when avgCost or the quote is missing", () => {
    expect(
      leadOf({
        thesis: { ...ionsThesis, avgCost: null },
        activity: [],
        latestQuote: { price: 86.24, changePct: 0 },
        now,
      }),
    ).toBeNull();
    expect(
      leadOf({
        thesis: ionsThesis,
        activity: [],
        latestQuote: null,
        now,
      }),
    ).toBeNull();
  });

  it("counts a trail as protection via peakPrice: tight trail raises no flag", () => {
    const trail: Trigger = {
      id: "trig-trail",
      predicate: { watch: "move", is: "below", value: 5, variable: "peak" },
      action: "EXIT",
      rationale: "gain ratchet",
    };
    // peak 120, trail 5% → floor 114 locks +14; +18% gain → gap 4 → protected
    // (no flag — the gain is protected).
    const result = leadOf({
      thesis: {
        ...baseThesis,
        status: "HOLDING",
        triggers: [trail],
        avgCost: 100,
        peakPrice: 120,
      },
      activity: [],
      latestQuote: { price: 118, changePct: 0 },
      now,
    });
    // Falls through to no flag at all. It used to fall through to
    // RUNNING_WINNER, which was deleted (DAV-195 L8) — the account's "review
    // if up 10% from entry" trigger fires on this position first anyway, and
    // the row carries its own gain % for the agent to read. What matters
    // here is unchanged: a PROTECTED winner does not raise UNPROTECTED_GAIN.
    expect(result?.kind).not.toBe("UNPROTECTED_GAIN");
  });
});


// Old research is not work by itself (2026-11-13: the "research stale" flag
// was deleted). WST on 2026-11-13: research 65 days old, reviewed on its own
// clock, nothing fired — it came back every morning and never cleared.
describe("computeNeedsAction — old research alone puts nothing on the list", () => {
  it("an 80-day-old compounder watch reviewed today, nothing fired: no flag", () => {
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
    const clock = { id: "clock", predicate: { watch: "repeat", value: 30 }, action: "REVIEW", rationale: "cadence" } as Trigger;
    const result = leadOf({
      thesis: { id: "t1", direction: "LONG", status: "WATCHING", triggers: [clock], createdAt: daysAgo(200), lastReviewedAt: daysAgo(0) },
      activity: [],
      latestQuote: null,
      now: new Date(),
    });
    expect(result).toBeNull();
  });
});

describe("computeNeedsAction — a day count from the buy is not the review clock", () => {
  // "Review 60 trading days after the buy" is an ordinary trigger: it fires through
  // the evaluator and arrives as TRIGGER_FIRED. It must not make the row
  // REVIEW_DUE on its own, and it must not be mistaken for a review cadence.
  const SIXTY_AFTER_BUY: Trigger = {
    id: "trig-sixty",
    predicate: { watch: "from_date", is: "after", value: 60, variable: "buy" },
    action: "REVIEW",
    rationale: "The 60-day business checkpoint.",
  };
  it("a watch with only a buy-count review and no clock is quiet", () => {
    const result = leadOf({
      thesis: { ...baseThesis, status: "WATCHING", triggers: [SIXTY_AFTER_BUY], lastReviewedAt: lookedAt(90) },
      activity: [],
      latestQuote: null,
      now,
    });
    expect(result).toBeNull();
  });
  it("the review clock next to it still decides REVIEW_DUE", () => {
    const result = leadOf({
      thesis: { ...baseThesis, status: "HOLDING", triggers: [SIXTY_AFTER_BUY, CADENCE_7D], lastReviewedAt: lookedAt(8) },
      activity: [],
      latestQuote: null,
      now,
    });
    expect(result?.kind).toBe("REVIEW_DUE");
  });
});

describe("no working floor (expert review 3.5-1)", () => {
  const heldNvda = (triggers: Trigger[]) => ({
    ...baseThesis, status: "HOLDING", triggers, avgCost: 205, quantity: 40, peakPrice: null,
  });
  const spent: Trigger = { ...EXIT_LONG, predicate: { watch: "price", is: "below", value: 148 }, lastFiredAt: "2026-05-08T15:00:00Z" } as Trigger;

  it("a holding whose only floor fired with the price still under it is a floor to fix, all of it at risk", () => {
    const list = computeNeedsAction({ thesis: heldNvda([spent]), activity: [], latestQuote: { price: 140, changePct: -1 }, now, equity: 113_000 });
    const floor = list.find((f) => f.kind === "FLOOR_TOO_FAR");
    expect(floor).toMatchObject({ kind: "FLOOR_TOO_FAR", noWorkingFloor: true, floorPrice: null, lossAtFloor: 5600, pctOfAccount: 5 });
  });

  it("a holding with no floor at all is flagged the same, however small", () => {
    const list = computeNeedsAction({ thesis: { ...heldNvda([]), quantity: 2 }, activity: [], latestQuote: { price: 140, changePct: 0 }, now, equity: 113_000 });
    expect(list.map((f) => f.kind)).toEqual(["FLOOR_TOO_FAR"]);
  });

  it("a floor inside the analyst's widest stop is not flagged; past it, an agent's floor is and the owner's is not", () => {
    // $175 is 14.6% under the $205 we paid.
    const agents = { ...EXIT_LONG, source: "AGENT", predicate: { watch: "price", is: "below", value: 175 } } as Trigger;
    const at = (floorWidthPct: number, floor: Trigger) => ({ thesis: { ...heldNvda([floor]), floorWidthPct }, activity: [], latestQuote: { price: 180, changePct: 0 }, now, equity: 113_000 });
    expect(computeNeedsAction(at(15, agents))).toEqual([]);
    expect(computeNeedsAction(at(10, agents))).toMatchObject([{ kind: "FLOOR_TOO_FAR", noWorkingFloor: false, underCostPct: 14.6, widestStopPct: 10 }]);
    expect(computeNeedsAction(at(10, { ...agents, source: "PRINCIPAL" } as Trigger))).toEqual([]);
  });
});
