/**
 * ThesisTimelineSection.test.ts — pins the Activity tab's pure helpers
 * (P1-33 slice 1, principal visual spec 2026-08-20):
 *
 *   - titleSegments: one consistent two-tone sentence per event —
 *     medium core ("Bought", "Trigger:") + light variable values
 *     ("10 shares at $832.84"). Stored summaries never render verbatim.
 *   - railDot: green = money in, red = money out, amber = proposal that
 *     didn't trade
 *   - ladderChangeLines: the trigger ops on a row, one chip each
 *
 * Fixtures mirror live production rows (XENE / EME / HPE arcs).
 */

import {
  reviewTitle,
  fireTitle,
  titleSegments,
  triggerPhrase,
  movedParts,
  dotFor,
  eventKind,
  ladderChangeLines,
  buildTimeline,
  proposalSpanSegments,
  toRow,
  dropRepeatedProse,
  relativeTimestamp,
  periodLabel,
  groupLabels,
  notAppliedLines,
  type TimelineItem,
} from "./thesis-timeline-utils";

// Minimal row factory matching the component's TimelineUpdate shape.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function row(partial: Record<string, unknown>): any {
  return {
    id: "u1",
    timestamp: "2026-07-09T12:10:31.000Z",
    type: "UPDATED",
    summary: "",
    rationale: null,
    fieldChanges: null,
    priceAtTime: null,
    positionAtTime: null,
    triggerId: null,
    signalIds: [],
    runId: null,
    tradeId: null,
    ...partial,
  };
}

function proposalFc(intent: string, quantity?: number) {
  return { proposal: { to: { intent, quantity } } };
}

// A trade's title is its kind ("Proposal:", "Order:", "Trade:") and then its sentence, the same sentence every surface
// writes (lib/trade-tag.ts); the rail's dot and the line's fade say where it stands. No badge.
describe("titleSegments — a trade is its kind, then its sentence", () => {
  it("a filled buy: Trade: Bought N shares, $X cost", () => {
    expect(
      titleSegments(
        row({
          type: "PROPOSAL_APPROVED",
          fieldChanges: proposalFc("OPEN", 10),
          priceAtTime: 832.84,
        }),
      ),
    ).toEqual({ primary: "Trade:", secondary: "Bought 10 shares, $8,328.40 cost", trade: { action: "BUY", state: "filled" } });
  });

  it("a filled close: Trade: Sold N shares for $X", () => {
    expect(
      titleSegments(
        row({
          type: "PROPOSAL_APPROVED",
          fieldChanges: proposalFc("CLOSE", 100),
          priceAtTime: 53.13,
        }),
      ),
    ).toEqual({ primary: "Trade:", secondary: "Sold 100 shares for $5,313.00", trade: { action: "SELL", state: "filled" } });
  });

  it("omits the dollars when no price is known", () => {
    expect(
      titleSegments(
        row({ type: "PROPOSAL_APPROVED", fieldChanges: proposalFc("ADD", 5) }),
      ),
    ).toEqual({ primary: "Trade:", secondary: "Added 5 shares", trade: { action: "ADD", state: "filled" } });
  });

  it("a proposal is its sentence, and how it ended", () => {
    expect(
      titleSegments(
        row({
          type: "PROPOSAL_REJECTED",
          fieldChanges: proposalFc("CLOSE", 75),
        }),
      ),
    ).toEqual({ primary: "Proposal:", secondary: "Declined — Sell 75 shares", trade: { action: "SELL", state: "ended" } });
    expect(
      titleSegments(
        row({ type: "PROPOSAL_EXPIRED", fieldChanges: proposalFc("OPEN", 74) }),
      ),
    ).toEqual({ primary: "Proposal:", secondary: "Expired — Buy 74 shares", trade: { action: "BUY", state: "ended" } });
    expect(
      titleSegments(row({ type: "PROPOSAL_EXPIRED", fieldChanges: proposalFc("ADD", 13) })).trade,
    ).toEqual({ action: "ADD", state: "ended" });
    expect(
      titleSegments(row({ type: "PROPOSAL_WITHDRAWN", summary: "Withdrawn", fieldChanges: proposalFc("PARTIAL_CLOSE", 9) })),
    ).toEqual({ primary: "Proposal:", secondary: "Withdrawn — Trim 9 shares", trade: { action: "TRIM", state: "ended" } });
    // Approved and sent, waiting for the open: an order, not a trade yet.
    expect(
      titleSegments(
        row({ type: "PROPOSAL_APPROVED", fieldChanges: { proposal: { to: { intent: "CLOSE", quantity: 31, status: "PENDING" } } } }),
      ),
    ).toEqual({ primary: "Order:", secondary: "Sell 31 shares", trade: { action: "SELL", state: "placed" } });
    // Waiting for you: the dot breathes and "Proposal:" shimmers; no words say it waits.
    expect(
      titleSegments(
        row({
          type: "PROPOSAL_PROPOSED",
          fieldChanges: {
            proposal: {
              to: { intent: "OPEN", quantity: 10, status: "AWAITING_APPROVAL" },
            },
          },
        }),
      ),
    ).toEqual({ primary: "Proposal:", secondary: "Buy 10 shares", trade: { action: "BUY", state: "proposed", kind: "Proposal" } });
    // The same line once it expired: faded (its Expired step says how it ended).
    expect(
      titleSegments(
        row({ type: "PROPOSAL_PROPOSED", fieldChanges: { proposal: { to: { intent: "OPEN", quantity: 10, status: "EXPIRED" } } } }),
      ),
    ).toEqual({ primary: "Proposal:", secondary: "Buy 10 shares", trade: { action: "BUY", state: "ended", kind: "Proposal" } });
    // An old line that names no order keeps its sentence on the plain dot: it can't say where it stands.
    expect(
      titleSegments(
        row({
          type: "PROPOSAL_PROPOSED",
          fieldChanges: proposalFc("CLOSE", 75),
        }),
      ),
    ).toEqual({ primary: "Proposal:", secondary: "Sell 75 shares" });
    expect(titleSegments(row({ type: "PROPOSAL_PROPOSED", fieldChanges: proposalFc("ADD", 5) })).secondary).toBe("Add 5 shares");
    expect(titleSegments(row({ type: "PROPOSAL_PROPOSED", fieldChanges: proposalFc("PARTIAL_CLOSE", 5) })).secondary).toBe("Trim 5 shares");
  });

  it("the price is the one proposed; the fill's once it filled", () => {
    const to = { intent: "OPEN", quantity: 162, proposedPrice: 43.02, filledPrice: 43.1 };
    expect(
      titleSegments(row({ type: "PROPOSAL_PROPOSED", priceAtTime: 44, fieldChanges: { proposal: { to: { ...to, status: "AWAITING_APPROVAL" } } } })).secondary,
    ).toBe("Buy 162 shares, $6,969.24 cost");
    expect(
      titleSegments(row({ type: "ORDER_FILLED", priceAtTime: 44, fieldChanges: { proposal: { to: { ...to, status: "FILLED" } } } })).secondary,
    ).toBe("Bought 162 shares, $6,982.20 cost");
  });

  it("a proposal that carries a review keeps its verdict for the line under the title (CRWD, Dec 3)", () => {
    const crwd = row({ type: "PROPOSAL_PROPOSED", verdict: "STRONGER", fieldChanges: { proposal: { to: { intent: "OPEN", quantity: 14, status: "AWAITING_APPROVAL" } } } });
    expect(titleSegments(crwd)).toEqual({ primary: "Proposal:", secondary: "Buy 14 shares", trade: { action: "BUY", state: "proposed", kind: "Proposal" } });
    expect(toRow({ kind: "event", row: crwd }).moved).toBe("Thesis stronger");
  });
});

describe("fireTitle — a fire whose rule has since been removed says so", () => {
  // ABT 2026-10-07: "Review if below $110" fired at 10:05, and the rule was removed after.
  const fire = row({ type: "TRIGGER_FIRED", triggerId: "abt-110", summary: "Review if below $110 — deferred to the next daily review" });
  const rule = (id: string) => ({ id, action: "REVIEW", predicate: { watch: "price", is: "below", value: 110 } });

  it("marks the line once its rule is gone from the list", () => {
    expect(fireTitle(fire, [rule("other")])).toEqual({ primary: "Trigger:", secondary: "Review if below $110 (since removed)" });
    expect(fireTitle(fire, [])).toEqual({ primary: "Trigger:", secondary: "Review if below $110 (since removed)" });
  });

  it("leaves the line alone while the rule stands, or when there is no list to look in", () => {
    expect(fireTitle(fire, [rule("abt-110")])).toEqual({ primary: "Trigger:", secondary: "Review if below $110" });
    expect(fireTitle(fire)).toEqual({ primary: "Trigger:", secondary: "Review if below $110" });
    expect(fireTitle({ ...fire, triggerId: null }, [])).toEqual({ primary: "Trigger:", secondary: "Review if below $110" });
  });
});

describe("reviewTitle — what kind of review it was, from the trigger that fired", () => {
  // The resolved lists as the dossier serves them (inherited rules included), 2026-11-02.
  const triggers = [
    // CEG, its own: the morning run's 09:04 review answered it.
    { id: "ceg-before", action: "REVIEW", predicate: { watch: "report", is: "before", value: 5 } },
    // MSFT's own (its earnings-result review is gone: that measure was deleted Dec 4, expert review 1.2-7).
    { id: "msft-30d", action: "REVIEW", predicate: { watch: "repeat", value: 30 } },
    // WST's own: the Oct 21 60-day checkpoint.
    { id: "wst-60d", action: "REVIEW", predicate: { watch: "from_date", is: "after", value: 60, variable: "buy" } },
    // IOT's own: a report day and a 3% drop in one rule.
    { id: "iot-report-drop", action: "REVIEW", predicate: { match: "all", conditions: [{ watch: "report", is: "after", value: 0 }, { watch: "move", is: "below", value: 3, variable: "prev_close" }] } },
    // The account's rules every holding inherits.
    { id: "acct-filing", action: "REVIEW", predicate: { watch: "filing", variable: "tier:MATERIAL" } },
    { id: "acct-trail", action: "EXIT", predicate: { watch: "move", is: "below", value: 6, variable: "peak" } },
    // The analyst's 200-day rule, and IOT's own sale line.
    { id: "sma200", action: "REVIEW", predicate: { watch: "price", is: "below", variable: "sma200" } },
    { id: "iot-sale", action: "EXIT", predicate: { watch: "price", is: "below", value: 42.7 } },
    { id: "abbv-close", action: "REVIEW", predicate: { watch: "price", is: "below", value: 283.43, settings: { close: true } } },
  ];
  const review = (triggerId: string | null, extra: Record<string, unknown> = {}) => row({ type: "REVIEWED", summary: "Reviewed thesis — no changes", triggerId, ...extra });

  it("earnings: before the report, after it (a report day and a drop in one rule counts as after)", () => {
    expect(reviewTitle(review("ceg-before"), triggers)).toEqual({ primary: "Reviewed", secondary: "· Before earnings" });
    expect(reviewTitle(review("iot-report-drop"), triggers)).toEqual({ primary: "Reviewed", secondary: "· After earnings" });
    expect(reviewTitle(review("x"), [{ id: "x", action: "REVIEW", predicate: { watch: "report", is: "after", value: 1 } }])).toEqual({ primary: "Reviewed", secondary: "· After earnings" });
  });

  it("the clock, a date after the buy, a filing, the news", () => {
    expect(reviewTitle(review("msft-30d"), triggers)).toEqual({ primary: "Reviewed", secondary: "· On schedule" });
    expect(reviewTitle(review("wst-60d"), triggers)).toEqual({ primary: "Reviewed", secondary: "· 60 trading days after the buy" });
    expect(reviewTitle(review("acct-filing"), triggers)).toEqual({ primary: "Reviewed", secondary: "· New filing" });
    expect(reviewTitle(review("x"), [{ id: "x", action: "REVIEW", predicate: { watch: "note" } }])).toEqual({ primary: "Reviewed", secondary: "· News" });
  });

  it("a review trigger on a price or chart line: the trigger's own condition", () => {
    expect(reviewTitle(review("sma200"), triggers)).toEqual({ primary: "Reviewed", secondary: "· Below the 200-day average" });
    expect(reviewTitle(review("abbv-close"), triggers)).toEqual({ primary: "Reviewed", secondary: "· Below $283.43 · only on the close" });
  });

  it("a review after a sale line fired says the sale line whole (GEV's trail, IOT's sale line)", () => {
    expect(reviewTitle(review("acct-trail"), triggers)).toEqual({ primary: "Reviewed", secondary: "· Sell if down 6% from the high since we bought" });
    expect(reviewTitle(review("iot-sale"), triggers)).toEqual({ primary: "Reviewed", secondary: "· Sell if below $42.70" });
  });

  it("what the review decided leads, in place of Reviewed; a trade the tool refused says so, with the refusal under the title", () => {
    expect(reviewTitle(review("ceg-before", { verdict: "UNCHANGED", decision: "HOLD" }), triggers)).toEqual({ primary: "Hold", secondary: "· Before earnings" });
    expect(reviewTitle(review(null, { verdict: "STRONGER", decision: "KEEP_WATCHING" }), triggers)).toEqual({ primary: "Keep watching", secondary: null });
    const refused = review(null, { verdict: "STRONGER", decision: "BUY", decisionRefused: "No cash for this buy." });
    expect(reviewTitle(refused, triggers)).toEqual({ primary: "Buy blocked", secondary: null });
    expect(toRow({ kind: "event", row: refused }).moved).toBe("Thesis stronger · No cash for this buy.");
  });

  it("no trigger, a trigger since removed, or no list to look in: Reviewed", () => {
    expect(reviewTitle(review(null), triggers)).toEqual({ primary: "Reviewed", secondary: null });
    expect(reviewTitle(review("8e790d37-gone"), triggers)).toEqual({ primary: "Reviewed", secondary: null });
    expect(reviewTitle(review("ceg-before"))).toEqual({ primary: "Reviewed", secondary: null });
  });

  it("the verdict is the line under the title, not the title (the owner, Dec 4)", () => {
    expect(reviewTitle(review("ceg-before", { verdict: "WEAKER" }), triggers)).toEqual({ primary: "Reviewed", secondary: "· Before earnings" });
    expect(reviewTitle(review(null, { verdict: "STRONGER" }), triggers)).toEqual({ primary: "Reviewed", secondary: null });
    expect(toRow({ kind: "event", row: review("ceg-before", { verdict: "WEAKER" }) }).moved?.startsWith("Thesis weaker")).toBe(true);
    expect(toRow({ kind: "event", row: review("acct-trail", { verdict: "BROKEN" }) }).moved?.startsWith("Thesis broken")).toBe(true);
  });

  it("a review whose own line kept no trigger is titled from the fire folded into it", () => {
    const fire = row({ id: "f1", type: "TRIGGER_FIRED", triggerAction: "REVIEW", triggerCondition: { watch: "move", is: "above", value: 8, variable: "prev_close" } });
    expect(reviewTitle(review(null, { verdict: "STRONGER", folded: [fire] }))).toEqual({ primary: "Reviewed", secondary: "· Up 8% from yesterday's close" });
  });
});

describe("titleSegments — the rest of the grammar", () => {
  it("Trigger: <condition> with the action clause and ticker stripped", () => {
    expect(
      titleSegments(
        row({
          type: "TRIGGER_FIRED",
          summary: "Trailing 12% from high — exit position",
        }),
      ),
    ).toEqual({
      primary: "Trigger:",
      secondary: "Trailing 12% from high",
    });
  });

  it("Reviewed, regardless of the stored cadence prose", () => {
    expect(
      titleSegments(
        row({
          type: "REVIEWED",
          summary: "Reviewed HPE thesis — no changes (next review in 7d)",
        }),
      ),
    ).toEqual({ primary: "Reviewed", secondary: null });
  });

  it("Updated is the title; what changed is the line under it; principal edits say so", () => {
    const edit = row({
      type: "UPDATED",
      fieldChanges: {
        targetPrice: { from: 80, to: 95 },
        stopLoss: { from: 54, to: 62 },
      },
    });
    expect(titleSegments(edit)).toEqual({ primary: "Updated", secondary: null });
    expect(movedParts(edit)).toEqual(["Upside line now $95.00", "Floor now $62.00"]);
    expect(
      titleSegments(
        row({ type: "UPDATED", rationale: "[USER] Added a trigger" }),
      ).primary,
    ).toBe("Edited by you");
  });

  it("lifecycle rows: opened / closed / archived", () => {
    expect(
      titleSegments(
        row({
          type: "STATUS_CHANGED",
          fieldChanges: { status: { from: "WATCHING", to: "HOLDING" } },
        }),
      ),
    ).toEqual({ primary: "Position opened", secondary: null });
    expect(
      titleSegments(
        row({
          type: "CLOSED",
          summary: "Closed XENE position on approved proposal — STOP",
        }),
      ),
    ).toEqual({ primary: "Position closed", secondary: "stop" });
    expect(
      titleSegments(
        row({
          type: "STATUS_CHANGED",
          fieldChanges: {
            status: { from: "WATCHING", to: "RETIRED" },
            retiredReason: { from: null, to: "DROPPED" },
          },
        }),
      ),
    ).toEqual({ primary: "Stopped watching", secondary: null });
  });
});

describe("triggerPhrase", () => {
  it("strips deferral notes, signal suffixes, action clauses, tickers", () => {
    expect(
      triggerPhrase(
        "Scheduled review due on CYTK (HOLDING) — deferred to the next daily review",
      ),
    ).toBe("Scheduled review due");
    expect(
      triggerPhrase('Price above $817 — consider entry (signal: "Q2 beat")'),
    ).toBe("Price above $817");
    expect(triggerPhrase("Up 10% from entry — review")).toBe(
      "Up 10% from entry",
    );
  });
});

describe("movedParts — the line under a title says what a review or an edit changed", () => {
  it("nothing on pre-fix empty diffs, and nothing when the opinion was kept", () => {
    expect(movedParts(row({ fieldChanges: {} }))).toEqual([]);
    expect(movedParts(row({ fieldChanges: null }))).toEqual([]);
    expect(movedParts(row({ verdict: "UNCHANGED", fieldChanges: {} }))).toEqual([]);
  });

  it("says 'Research refreshed' when only research sections moved", () => {
    expect(movedParts(row({ fieldChanges: { snapshot: { from: "a", to: "b" } } }))).toEqual(["Research refreshed"]);
  });

  it("the outlook and conviction as they are now, then the opinion they explain", () => {
    expect(
      movedParts(row({ fieldChanges: { outlook: { from: "NEUTRAL", to: "BULLISH" }, conviction: { from: "LOW", to: "MEDIUM" }, outlookReason: { from: "a", to: "b" }, convictionRationale: { from: "a", to: "b" } } })),
    ).toEqual(["Outlook now Bullish", "Conviction now Medium", "Opinion updated"]);
    expect(movedParts(row({ fieldChanges: { outlookReason: { from: "a", to: "b" } } }))).toEqual(["Opinion updated"]);
    expect(movedParts(row({ fieldChanges: { outlook: { from: "BULLISH", to: null } } }))).toEqual(["Outlook now not rated"]);
    expect(movedParts(row({ fieldChanges: { outlook: { from: "BULLISH", to: "VERY_BULLISH" } } }))).toEqual(["Outlook now Very bullish"]);
  });

  it("CRWD, Dec 3: a review with its run's three trigger edits folded in counts every op once", () => {
    const edit = (id: string, ops: string[]) => row({ id, fieldChanges: { noNote: { from: null, to: true }, triggerOps: { from: null, to: ops.map((text) => ({ op: "add", text })) } } });
    const look = row({
      id: "look",
      verdict: "STRONGER",
      runId: "run-1",
      fieldChanges: { outlookReason: { from: "a", to: "b" } },
      folded: [edit("e1", ["Buy if above the 20-day high", "Stop watching if below $380"]), edit("e2", ["Review every 7 days"]), edit("e3", ["Review if earnings beat 5% or more"])],
    });
    expect(movedParts(look)).toEqual(["Opinion updated", "4 triggers changed"]);
    expect(toRow({ kind: "event", row: look }).chips.map((c) => c.text)).toEqual(["Buy if above the 20-day high", "Stop watching if below $380", "Review every 7 days", "Review if earnings beat 5% or more"]);
  });

  it("a proposal reads what the note it carries changed", () => {
    const proposed = row({ type: "PROPOSAL_PROPOSED", verdict: "STRONGER", fieldChanges: proposalFc("OPEN", 14), noteChanges: { outlook: { from: "NEUTRAL", to: "BULLISH" }, outlookReason: { from: "a", to: "b" } } });
    expect(toRow({ kind: "event", row: proposed }).moved).toBe("Thesis stronger · Outlook now Bullish · Opinion updated");
    expect(toRow({ kind: "event", row: row({ type: "PROPOSAL_PROPOSED", fieldChanges: proposalFc("OPEN", 14) }) }).moved).toBeNull();
  });
});

describe("one kind per row, then one table each", () => {
  // The stored type is not the event: STATUS_CHANGED is four of them and
  // UPDATED is two. eventKind resolves that ONCE; the title, the dot and the
  // prose-visible set all read the kind and never re-derive it.
  it("resolves the overloaded types", () => {
    const k = (type: string, fieldChanges?: unknown, rationale?: string) =>
      eventKind(row({ type, fieldChanges: fieldChanges as never, rationale: rationale as never }));
    expect(k("STATUS_CHANGED", { status: { from: "WATCHING", to: "HOLDING" } })).toBe("opened");
    expect(k("STATUS_CHANGED", { retiredReason: { to: "SOLD" } })).toBe("sold");
    expect(k("STATUS_CHANGED", { retiredReason: { to: "DROPPED" } })).toBe("dropped");
    expect(k("STATUS_CHANGED", { status: { to: "WATCHING" } })).toBe("back-to-watching");
    expect(k("UPDATED", {}, "The run's own words")).toBe("updated");
    expect(k("UPDATED", {}, "[USER] Principal set Price = 248")).toBe("edited-by-you");
    // Since 2026-10-06 your own edit's note is plain words; the row is marked in fieldChanges.
    expect(k("UPDATED", { source: { from: null, to: "USER" } }, "You added this trigger: Sell if below $150. It stands until you change it.")).toBe("edited-by-you");
  });

  it("the dot says where a trade stands, the same table every surface draws (lib/trade-tag.ts)", () => {
    // Done: solid, whichever side.
    expect(dotFor(row({ type: "STATUS_CHANGED", fieldChanges: { status: { from: "WATCHING", to: "HOLDING" } } }))).toBe("done");
    expect(dotFor(row({ type: "PROPOSAL_APPROVED", fieldChanges: proposalFc("ADD", 5) }))).toBe("done");
    expect(dotFor(row({ type: "CLOSED" }))).toBe("done");
    expect(dotFor(row({ type: "PROPOSAL_APPROVED", fieldChanges: proposalFc("PARTIAL_CLOSE", 5) }))).toBe("done");
    // Never traded: light gray, never yellow (NVDA's 28 lapsed sales read as 28 waiting ones, Dec 2).
    expect(dotFor(row({ type: "PROPOSAL_REJECTED" }))).toBe("ended");
    expect(dotFor(row({ type: "PROPOSAL_EXPIRED" }))).toBe("ended");
    expect(dotFor(row({ type: "PROPOSAL_WITHDRAWN" }))).toBe("ended");
    expect(dotFor(row({ type: "PROPOSAL_APPROVED", fieldChanges: { proposal: { to: { intent: "CLOSE", side: "SELL", status: "CANCELLED" } } } }))).toBe("ended");
    // Sent and not filled: yellow, still.
    expect(dotFor(row({ type: "PROPOSAL_APPROVED", fieldChanges: { proposal: { to: { intent: "CLOSE", side: "SELL", status: "PENDING" } } } }))).toBe("working");
    // A proposal's own line takes its order's look as it stands now: breathing only while it waits.
    const proposed = (status: string) =>
      dotFor(row({ type: "PROPOSAL_PROPOSED", fieldChanges: { proposal: { to: { intent: "OPEN", status } } } }));
    expect(proposed("AWAITING_APPROVAL")).toBe("open");
    expect(proposed("PENDING")).toBe("working");
    expect(proposed("EXPIRED")).toBe("ended");
    expect(proposed("FILLED")).toBe("done");
    expect(dotFor(row({ type: "TRIGGER_FIRED" }))).toBe("default");
    expect(dotFor(row({ type: "REVIEWED" }))).toBe("default");
  });
});


describe("buildTimeline — each line itself, identical neighbours folded", () => {
  // Newest-first, like the API returns.
  const fire = row({
    id: "f1",
    type: "TRIGGER_FIRED",
    triggerId: "t1",
    summary: "Trailing 12% from high — exit position",
    timestamp: "2026-08-18T11:10:00Z",
  });
  const answer = row({
    id: "r1",
    type: "UPDATED",
    triggerId: "t1",
    timestamp: "2026-08-18T11:10:30Z",
  });

  it("a fire and the review after it are two lines, as the agent reads them", () => {
    const items = buildTimeline([answer, fire], "all");
    expect(items.map((i) => i.kind)).toEqual(["event", "event"]);
  });

  it("folds ≥2 consecutive rows that print the same sentence; a row with prose never folds", () => {
    const due = (id: string, day: number) =>
      row({ id, type: "TRIGGER_FIRED", summary: "Scheduled review due on CYTK (HOLDING)", timestamp: `2026-08-${day}T12:00:00Z` });
    const items = buildTimeline([answer, due("q1", 17), due("q2", 16), fire], "all");
    expect(items.map((i) => i.kind)).toEqual(["event", "fold", "event"]);
    expect(toRow(items[1]).title.secondary).toBe("Scheduled review due ×2");
  });

  it("money filter keeps only proposal/lifecycle rows", () => {
    const bought = row({
      id: "b1",
      type: "PROPOSAL_APPROVED",
      fieldChanges: proposalFc("OPEN", 10),
    });
    const items = buildTimeline([answer, fire, bought], "money");
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe("event");
  });
});

describe("proposalSpanSegments", () => {
  const ev = (r: ReturnType<typeof row>): TimelineItem => ({ kind: "event", row: r });
  const proposedRow = (oid: string, status: string) =>
    row({ id: `order:${oid}:proposed`, type: "PROPOSAL_PROPOSED", fieldChanges: { proposal: { to: { orderId: oid, intent: "CLOSE", status } } } });

  it("dashes the rail between a Proposed line and the line it ended on", () => {
    const bought = row({ id: "order:o1:approved", type: "PROPOSAL_APPROVED" });
    const between = row({ id: "x", type: "REVIEWED" });
    const items = [ev(bought), ev(between), ev(proposedRow("o1", "FILLED"))];
    expect(proposalSpanSegments(items)).toEqual(new Map([[0, "ended"], [1, "ended"]]));
  });

  it("a proposal still waiting runs from its Proposed line up to the newest line", () => {
    const items = [ev(row({ id: "r2", type: "REVIEWED" })), ev(row({ id: "r1", type: "REVIEWED" })), ev(proposedRow("o2", "AWAITING_APPROVAL"))];
    expect(proposalSpanSegments(items)).toEqual(new Map([[0, "waiting"], [1, "waiting"]]));
  });

  it("a waiting one alone has nothing above it to run to", () => {
    expect(proposalSpanSegments([ev(proposedRow("o3", "AWAITING_APPROVAL"))])).toEqual(new Map());
  });

  it("where an ended stretch sits under a waiting one, the waiting one wins", () => {
    // NVDA, Nov 13: the waiting sale sits on top of the lapsed one before it.
    const expired = row({ id: "order:o4:expired", type: "PROPOSAL_EXPIRED" });
    const items = [ev(row({ id: "r", type: "REVIEWED" })), ev(proposedRow("o5", "AWAITING_APPROVAL")), ev(expired), ev(proposedRow("o4", "EXPIRED"))];
    expect(proposalSpanSegments(items)).toEqual(new Map([[0, "waiting"], [2, "ended"]]));
  });
});

describe("ladderChangeLines — the chips are the ops the caller sent (DAV-242)", () => {
  // FLIPPED 2026-09-09: the chips used to be a diff of two whole lists with
  // id-churn cancelled — the replace-all write made visible. One op, one chip.
  it("one chip per op, in the words the op was written in", () => {
    const lines = ladderChangeLines(
      row({
        fieldChanges: {
          triggerOps: {
            from: null,
            to: [
              { op: "edit", id: "t-floor", text: "Stop $64 → $71 (tightened)" },
              { op: "remove", id: "t-old", text: "Removed: sell below $110" },
              { op: "add", id: "t-new", text: "Added: review every 14 days" },
            ],
          },
        },
      }),
    );
    expect(lines).toEqual([
      { kind: "edit", text: "Stop $64 → $71 (tightened)" },
      { kind: "remove", text: "Removed: sell below $110" },
      { kind: "add", text: "Added: review every 14 days" },
    ]);
  });

  it("renders nothing for rows from before ops (a whole-list diff, or a count)", () => {
    expect(ladderChangeLines(row({ fieldChanges: { triggers: { from: [], to: [{ id: "x" }] } } }))).toEqual([]);
    expect(ladderChangeLines(row({ fieldChanges: { triggers: { from: 11, to: 14 } } }))).toEqual([]);
  });

  it("each change prints once: the op as a chip, everything else on the line under the title", () => {
    const u = row({
      fieldChanges: {
        triggerOps: { from: null, to: [{ op: "edit", id: "buy", text: "Entry $183 → $190" }] },
        entryPrice: { from: 183, to: 190 },
        conviction: { from: "MEDIUM", to: "HIGH" },
      },
    });
    // The op renders as a chip under the title; naming it here too printed
    // the same change twice — visible on CEG as "Edited by you Stop $220 →
    // $248" above a chip reading "Stop $220 → $248".
    expect(movedParts(u)).toEqual(["Conviction now High", "1 trigger changed"]);
    expect(ladderChangeLines(u).map((o) => o.text)).toEqual([
      "Entry $183 → $190",
    ]);
  });
});

describe("toRow — one shape for every item", () => {
  it("Bought/Sold show their description without a click (principal ask)", () => {
    const bought = toRow({
      kind: "event",
      row: row({
        type: "PROPOSAL_APPROVED",
        fieldChanges: proposalFc("OPEN", 37),
        priceAtTime: 183.83,
        rationale: "Entry trigger validated; structure intact.",
      }),
    });
    expect(bought.title).toEqual({
      primary: "Trade:",
      secondary: "Bought 37 shares, $6,801.71 cost",
      trade: { action: "BUY", state: "filled" },
    });
    expect(bought.showDescription).toBe(true);
    expect(bought.description).toBe("Entry trigger validated; structure intact.");
    expect(bought.dot).toBe("done");
  });

  it("a review shows its note without a click", () => {
    const reviewed = toRow({
      kind: "event",
      row: row({ type: "REVIEWED", rationale: "Nothing moved." }),
    });
    expect(reviewed.showDescription).toBe(true);
    expect(reviewed.description).toBe("Nothing moved.");
  });

  it("every transaction shows its reasoning, proposals included", () => {
    for (const type of [
      "PROPOSAL_PROPOSED",
      "PROPOSAL_APPROVED",
      "PROPOSAL_REJECTED",
      "PROPOSAL_EXPIRED",
      "STATUS_CHANGED",
      "CLOSED",
    ]) {
      expect(
        toRow({ kind: "event", row: row({ type, rationale: "why" }) })
          .showDescription,
      ).toBe(true);
    }
  });

  it("a scalar edit is said once, on the line under the title, never as a chip", () => {
    const updated = toRow({
      kind: "event",
      row: row({
        type: "UPDATED",
        fieldChanges: { targetPrice: { from: 120, to: 130 } },
        rationale: "Target heal.",
      }),
    });
    expect(updated.title).toEqual({ primary: "Updated", secondary: null });
    expect(updated.moved).toBe("Upside line now $130.00");
    expect(updated.chips).toEqual([]);
  });

  it("ladder edits become typed changes (add / remove / edit)", () => {
    const withLadder = toRow({
      kind: "event",
      row: row({
        type: "UPDATED",
        fieldChanges: {
          triggerOps: { from: null, to: [{ op: "add", id: "t1", text: "Added: sell below $64" }] },
        },
      }),
    });
    expect(withLadder.chips).toEqual([
      { kind: "add", text: "Added: sell below $64" },
    ]);
  });

  it("your words on a decline say they are yours, in the paragraph's style; [USER] markers are stripped", () => {
    const declined = toRow({
      kind: "event",
      row: row({
        type: "PROPOSAL_REJECTED",
        fieldChanges: {
          proposal: { to: { intent: "CLOSE", quantity: 75, userMessage: "Holding this one." } },
        },
      }),
    });
    expect(declined.description).toBe("Submitted by you: “Holding this one.”");

    // CRWD, Dec 3: every step of a declined order carries your words; the Proposed line keeps its analyst's note.
    const proposed = toRow({
      kind: "event",
      row: row({
        type: "PROPOSAL_PROPOSED",
        rationale: "CrowdStrike is up about 10% this morning and I proposed the buy.",
        fieldChanges: { proposal: { to: { intent: "OPEN", quantity: 16, status: "REJECTED", userMessage: "Declined: this was a +12% earnings gap." } } },
      }),
    });
    expect(proposed.description).toBe("CrowdStrike is up about 10% this morning and I proposed the buy.");

    const edit = toRow({
      kind: "event",
      row: row({ type: "UPDATED", rationale: "[USER] Set the floor at $64." }),
    });
    expect(edit.description).toBe("Set the floor at $64.");
  });

  it("a fold row carries one date, in the same field every other row uses", () => {
    // toRow reads the clock, and a date only drops its year within the same year.
    jest.useFakeTimers({ now: new Date("2026-08-28T15:00:00Z") });
    let folded: ReturnType<typeof toRow>;
    try {
      folded = toRow({
        kind: "fold",
        items: [
          { kind: "event", row: row({ id: "a", type: "REVIEWED", timestamp: "2026-08-14T12:00:00Z" }) },
          { kind: "event", row: row({ id: "b", type: "REVIEWED", timestamp: "2026-08-13T12:00:00Z" }) },
        ],
      });
    } finally {
      jest.useRealTimers();
    }
    expect(folded.fold).toBe(true);
    expect(folded.when).toBe("Aug 14");
    expect(folded.title).toEqual({ primary: "Reviewed", secondary: "×2" });
  });

  // A row with its own write-up is never "the same row twice".
  it("never folds rows that carry prose", () => {
    const items = buildTimeline(
      [
        row({ id: "a", type: "UPDATED", rationale: "First paragraph.", timestamp: "2026-08-14T12:00:00Z" }),
        row({ id: "b", type: "UPDATED", rationale: "Second paragraph.", timestamp: "2026-08-13T12:00:00Z" }),
      ],
      "all",
    );
    expect(items.map((i) => i.kind)).toEqual(["event", "event"]);
  });
});

describe("relativeTimestamp — precision decays with age", () => {
  const now = new Date("2026-08-21T15:00:00Z");
  const at = (iso: string) => relativeTimestamp(iso, now);

  it("uses minutes then hours within the same day", () => {
    expect(at("2026-08-21T14:59:30Z")).toBe("now");
    expect(at("2026-08-21T14:45:00Z")).toBe("15m");
    expect(at("2026-08-21T12:00:00Z")).toBe("3h");
  });

  it("names yesterday, then the weekday, for the last week", () => {
    expect(at("2026-08-20T12:00:00Z")).toMatch(/^Yesterday /);
    // 4 days back → weekday + clock, not a bare date.
    expect(at("2026-08-17T12:00:00Z")).toMatch(/^[A-Z][a-z]{2} /);
  });

  it("falls back to a bare date past a week, with the year when it differs", () => {
    expect(at("2026-08-01T12:00:00Z")).toBe("Aug 1");
    expect(at("2025-11-03T12:00:00Z")).toBe("Nov 3, 2025");
  });
});

describe("price on the row model", () => {
  it("carries the quote on every row: a trade's title says its dollars, the right side its price", () => {
    expect(
      toRow({
        kind: "event",
        row: row({ type: "TRIGGER_FIRED", priceAtTime: 186.45 }),
      }).price,
    ).toBe(186.45);
    // "Bought 37 shares, $6,801.71 cost", and $183.83 on the right.
    expect(
      toRow({
        kind: "event",
        row: row({
          type: "PROPOSAL_APPROVED",
          fieldChanges: proposalFc("OPEN", 37),
          priceAtTime: 183.83,
        }),
      }).price,
    ).toBe(183.83);
  });
});

// ── The sheet header leads with the latest note (DAV-304) ────────────────────
// The header does not get its own grammar: it calls `titleSegments` on the one
// most recent ThesisUpdate row, exactly as the timeline does for every row.
// Replay: SMMT's real top-of-log row on 2026-09-21 — the +$1,157.94 sale —
// and ETN's, the "full — waiting" review that changed nothing.
describe("the most recent durable event, worded once", () => {
  it("SMMT's sale reads as a sale", () => {
    const smmt = row({
      id: "cmube4bxw000204kxgvatmgdb",
      type: "PROPOSAL_APPROVED",
      timestamp: "2026-09-21T15:18:44.852Z",
      summary: "Approved CLOSE on SMMT — submitted to Alpaca (idem=63d4c566)",
      priceAtTime: null,
      fieldChanges: {
        proposal: {
          from: { status: "AWAITING_APPROVAL", orderId: "cmubdn37i000d04jv1ky7jip0", quantity: 450 },
          to: {
            intent: "CLOSE",
            status: "APPROVED",
            orderId: "cmubdn37i000d04jv1ky7jip0",
            quantity: 450,
          },
        },
      },
    });
    expect(titleSegments(smmt)).toEqual({ primary: "Trade:", secondary: "Sold 450 shares", trade: { action: "SELL", state: "filled" } });
  });

  it("ETN's review that changed nothing still says a run looked", () => {
    const etn = row({
      id: "cmub7cjb4002b04l8u3e4moti",
      type: "UPDATED",
      timestamp: "2026-09-21T12:09:10.336Z",
      summary: "Updated ETN thesis",
      priceAtTime: 424.77,
      fieldChanges: {},
    });
    expect(titleSegments(etn).primary).toBe("Updated");
  });
});

describe("prose is not printed twice in a row", () => {
  // ISRG: Proposed, then Expired, then the episode that staged it — all
  // three carry the ORIGINAL rationale, stacked.
  it("drops the repeat and keeps the row", () => {
    const same = "I am buying $ISRG here because the entry level confirmed.";
    // Not adjacent: the episode that staged the order sits between the
    // Proposed row and the Expired row, and all three carry the original.
    const out = dropRepeatedProse([
      { ...baseRow(), key: "proposed", description: same, showDescription: true },
      { ...baseRow(), key: "episode", description: "A different paragraph.", showDescription: true },
      { ...baseRow(), key: "expired", description: same, showDescription: true },
    ]);
    expect(out.map((r) => r.description)).toEqual([same, "A different paragraph.", null]);
    expect(out[2].showDescription).toBe(false);
    expect(out[2].key).toBe("expired");
  });
});

function baseRow() {
  return {
    key: "",
    type: "UPDATED",
    dot: "default" as const,
    title: { primary: "Updated", secondary: null },
    moved: null,
    fired: [],
    chips: [],
    price: null,
    description: null as string | null,
    showDescription: false,
    when: "",
    runId: null,
    orderId: null,
    fold: false,
  };
}

describe("a review that changed nothing still shows its note", () => {
  const show = (r: ReturnType<typeof row>) =>
    toRow({ kind: "event", row: r }).showDescription;

  it("a review that recorded nothing shows its paragraph — trigger or no trigger", () => {
    // Standalone: the review clock came round and the run wrote a
    // re-attestation.
    expect(show(row({ type: "REVIEWED", rationale: "Still holds." }))).toBe(true);
    expect(show(row({ type: "UPDATED", fieldChanges: {}, rationale: "Still holds." }))).toBe(true);
    // Answering a fire: same rule, via the episode's outcome.
    const items = buildTimeline(
      [
        row({ id: "r", type: "UPDATED", fieldChanges: {}, rationale: "Still holds.", timestamp: "2026-09-18T12:00:00Z" }),
        row({ id: "f", type: "TRIGGER_FIRED", summary: "Price below the 200-day — review", timestamp: "2026-09-17T13:35:00Z" }),
      ],
      "all",
    );
    expect(toRow(items[0]).showDescription).toBe(true);
  });

  it("a review that changed something still shows it", () => {
    expect(
      show(row({ type: "UPDATED", fieldChanges: { stopLoss: { from: 54, to: 62 } }, rationale: "Floor up." })),
    ).toBe(true);
  });

  it("a proposal shows its note", () => {
    expect(show(row({ type: "PROPOSAL_PROPOSED", fieldChanges: proposalFc("OPEN", 16), rationale: "I am buying here because…" }))).toBe(true);
  });
});

describe("what a call asked for and did not get", () => {
  // The ASML close-out: the note landed, "back to watching" did not (update_thesis's notApplied).
  const notApplied = {
    notApplied: { from: null, to: [{ field: "change_status", to: "WATCHING", why: "the position is still open", reason: "change_status: WATCHING puts back…" }] },
  };

  it("reads as one muted chip in plain words", () => {
    expect(notAppliedLines(row({ type: "REVIEWED", fieldChanges: notApplied }))).toEqual([
      { kind: "not-applied", text: "Not applied: back to watching — the position is still open" },
    ]);
    expect(notAppliedLines(row({ fieldChanges: { notApplied: { from: null, to: [{ field: "target_price", to: 2400, why: "you set it by hand at 8:05 AM" }] } } }))).toEqual([
      { kind: "not-applied", text: "Not applied: upside line $2400 — you set it by hand at 8:05 AM" },
    ]);
  });

  it("sits under the row, said on the line under the title, and the review is still a review", () => {
    const reviewed = row({ type: "REVIEWED", fieldChanges: notApplied });
    const r = toRow({ kind: "event", row: reviewed });
    expect(r.chips).toEqual([{ kind: "not-applied", text: "Not applied: back to watching — the position is still open" }]);
    expect(r.moved).toBe("1 not applied");
    expect(isLook(reviewed)).toBe(true);
  });
});

// ── The owner's row design, 2026-10-30 ───────────────────────────────────────

import { isLook, withPriceChanges } from "./thesis-timeline-utils";

describe("a review is titled Reviewed; everything else that happened keeps its own title", () => {
  it("a review, an update that changed nothing, or any run's line with a verdict is a review", () => {
    expect(isLook(row({ type: "REVIEWED", rationale: "Holding." }))).toBe(true);
    expect(isLook(row({ type: "UPDATED", fieldChanges: {}, rationale: "Holding." }))).toBe(true);
    // CRWD, Dec 3: the review that moved the outlook is still a review, and says what it moved under its title.
    expect(isLook(row({ type: "UPDATED", verdict: "STRONGER", fieldChanges: { outlook: { from: "NEUTRAL", to: "BULLISH" } }, rationale: "Broke out." }))).toBe(true);
  });

  it("a plan change with no verdict, a fire, a proposal, your edit and your note are not", () => {
    expect(isLook(row({ type: "UPDATED", fieldChanges: { triggerOps: { to: [{ op: "edit", text: "Stop $220 → $248" }] } } }))).toBe(false);
    expect(isLook(row({ type: "UPDATED", fieldChanges: { targetPrice: { from: 80, to: 95 } } }))).toBe(false);
    expect(isLook(row({ type: "TRIGGER_FIRED", summary: "Sell if below $868" }))).toBe(false);
    expect(isLook(row({ type: "PROPOSAL_PROPOSED", fieldChanges: proposalFc("CLOSE", 9) }))).toBe(false);
    expect(isLook(row({ type: "UPDATED", fieldChanges: { source: { to: "USER" }, triggerOps: { to: [{ op: "remove", text: "Removed: Review if above $52" }] } } }))).toBe(false);
    expect(isLook(row({ type: "NOTE", rationale: "Holding into the report." }))).toBe(false);
  });
});

describe("each priced row carries its move from the row before it in time", () => {
  const at = (price: number | null, id: string) => toRow({ kind: "event", row: row({ id, type: "TRIGGER_FIRED", summary: "Sell if below $868", priceAtTime: price }) });

  it("newest first: the move is measured against the next older priced row; the oldest has none", () => {
    const rows = withPriceChanges([at(881.14, "a"), at(null, "b"), at(848.6, "c"), at(855.12, "d")]);
    expect(rows[0].priceChange).toEqual({ dollars: expect.closeTo(32.54, 2), pct: expect.closeTo(3.83, 2) });
    expect(rows[1].priceChange).toBeNull();
    expect(rows[2].priceChange).toEqual({ dollars: expect.closeTo(-6.52, 2), pct: expect.closeTo(-0.76, 2) });
    expect(rows[3].priceChange).toBeNull();
  });

  it("a row at the same price as the one before it shows no move, not a 0.00% up arrow", () => {
    const rows = withPriceChanges([at(848.6, "a"), at(848.6, "b"), at(850, "c")]);
    expect(rows[0].priceChange).toBeNull();
    expect(rows[1].priceChange).toEqual({ dollars: expect.closeTo(-1.4, 2), pct: expect.closeTo(-0.16, 2) });
  });

});

describe("period labels — Today, Yesterday, This week, the month, then the year", () => {
  // A Friday afternoon; the rows' own times show only on hover, so the labels carry the time.
  const now = new Date("2026-10-30T18:00:00Z");
  const at = (iso: string) => periodLabel(iso, now);

  it("names the period a row falls in", () => {
    expect(at("2026-10-30T14:20:00Z")).toBe("Today");
    expect(at("2026-10-29T14:15:00Z")).toBe("Yesterday");
    expect(at("2026-10-26T14:00:00Z")).toBe("This week");
    expect(at("2026-10-20T14:00:00Z")).toBe("October");
    expect(at("2026-09-28T14:00:00Z")).toBe("September");
    expect(at("2025-11-03T14:00:00Z")).toBe("November 2025");
    expect(at("2025-10-01T14:00:00Z")).toBe("2025");
    expect(at("2024-03-09T14:00:00Z")).toBe("2024");
  });

  it("labels only where the period changes, newest first", () => {
    expect(
      groupLabels(
        ["2026-10-30T14:20:00Z", "2026-10-30T14:15:00Z", "2026-10-29T14:15:00Z", "2026-10-29T13:55:00Z", "2026-10-26T14:00:00Z", "2026-10-20T14:00:00Z", "2026-10-02T14:00:00Z", "2026-09-28T14:00:00Z"],
        now,
      ),
    ).toEqual(["Today", null, "Yesterday", null, "This week", "October", null, "September"]);
  });

  it("starts at whatever period the first row is in when nothing is recent", () => {
    expect(groupLabels(["2026-09-28T14:00:00Z", "2026-09-02T14:00:00Z", "2026-08-14T14:00:00Z"], now)).toEqual(["September", null, "August"]);
  });
});

describe("reviewTitle — the rule kept on the line (2026-11-03)", () => {
  const LIST = [{ id: "r1", action: "REVIEW", predicate: { watch: "price", is: "below", value: 42.7 } }];
  it("a line that kept its rule is titled from it, even after the rule left the stock's list", () => {
    expect(reviewTitle(row({ type: "REVIEWED", triggerId: "gone", triggerAction: "REVIEW", triggerCondition: { watch: "report", is: "before", value: 5 } }), LIST))
      .toEqual({ primary: "Reviewed", secondary: "· Before earnings" });
    expect(reviewTitle(row({ type: "REVIEWED", triggerId: "gone", triggerAction: "EXIT", triggerCondition: { watch: "price", is: "below", value: 42.7 }, verdict: "UNCHANGED" }), LIST))
      .toEqual({ primary: "Reviewed", secondary: "· Sell if below $42.70" });
    expect(reviewTitle(row({ type: "REVIEWED", triggerId: "gone", triggerAction: "REVIEW", triggerCondition: { watch: "repeat", value: 7 } }), LIST))
      .toEqual({ primary: "Reviewed", secondary: "· On schedule" });
  });
  it("the kept rule beats the live list, which may have been edited since", () => {
    expect(reviewTitle(row({ type: "REVIEWED", triggerId: "r1", triggerAction: "REVIEW", triggerCondition: { watch: "from_date", is: "after", value: 60, variable: "buy" } }), LIST))
      .toEqual({ primary: "Reviewed", secondary: "· 60 trading days after the buy" });
  });
  it("an older line with nothing kept still looks its rule up by id; one since removed is Reviewed alone", () => {
    expect(reviewTitle(row({ type: "REVIEWED", triggerId: "r1" }), LIST)).toEqual({ primary: "Reviewed", secondary: "· Below $42.70" });
    expect(reviewTitle(row({ type: "REVIEWED", triggerId: "gone" }), LIST)).toEqual({ primary: "Reviewed", secondary: null });
  });
});
