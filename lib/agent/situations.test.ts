/**
 * The work-flag list (needs-action.ts) and the situations read off it
 * (situations.ts): every kind true on a stock, the lead first as today, and
 * the listing rule that replaced get_stocks' isFullDetail.
 */
import { readFileSync, statSync } from "fs";
import path from "path";
import { computeNeedsAction, type NeedsActionInput } from "./needs-action";
import { guidanceCodes, listsTheStock, measuresOf, raisedBy, SITUATIONS, situationLabels, situationTags, situationsFor, type SituationCode, type SituationSources } from "./situations";
import type { Trigger } from "./triggers/types";

const NOW = new Date("2026-05-09T21:00:00Z"); // a Saturday: no session
const trig = (id: string, action: string, predicate: unknown): Trigger =>
  ({ id, action, predicate, rationale: "r"}) as unknown as Trigger;
const below = (v: number) => ({ watch: "price", is: "below", value: v });
const dayDrop = (v: number) => ({ watch: "move", is: "below", value: v, variable: "prev_close" });
const fire = (triggerId: string, hoursAgo = 2) => ({ type: "TRIGGER_FIRED", timestamp: new Date(NOW.getTime() - hoursAgo * 3_600_000), triggerId, runId: null });

function input(thesis: Partial<NeedsActionInput["thesis"]>, over: Partial<NeedsActionInput> = {}): NeedsActionInput {
  return {
    thesis: { id: "t", direction: "LONG", status: "HOLDING", triggers: [], createdAt: new Date("2026-04-01T00:00:00Z"), lastReviewedAt: new Date(NOW.getTime() - 24 * 3_600_000), ...thesis },
    latestQuote: { price: 100, changePct: 0 },
    now: NOW,
    ...over,
  };
}
function sources(i: NeedsActionInput, over: Partial<SituationSources> = {}): SituationSources {
  return {
    needs: computeNeedsAction(i),
    triggers: i.thesis.triggers,
    status: i.thesis.status ?? "HOLDING",
    actionability: null,
    buyBlockedByFull: false,
    ...over,
  };
}

describe("the work-flag list", () => {
  it("a floor too far leads a fired review, and the review stays on the list", () => {
    const i = input(
      { avgCost: 100, quantity: 1000, floorWidthPct: 10, triggers: [trig("floor", "EXIT", below(80)), trig("rev", "REVIEW", below(95))] },
      { activity: [fire("rev")], equity: 100_000 },
    );
    expect(computeNeedsAction(i).map((f) => f.kind)).toEqual(["FLOOR_TOO_FAR", "TRIGGER_FIRED"]);
  });

  it("every trigger true now is on the list in ladder order; the first leads", () => {
    // A review on the day's move: one on the price waits for its crossing's fire row.
    const i = input({ triggers: [trig("rev", "REVIEW", dayDrop(3)), trig("floor", "EXIT", below(80))] }, { latestQuote: { price: 75, changePct: -5 } });
    const list = computeNeedsAction(i);
    expect(list.map((f) => (f.kind === "TRIGGER_MATCHING_NOW" ? `${f.kind}:${f.action}` : f.kind))).toEqual([
      "TRIGGER_MATCHING_NOW:REVIEW",
      "TRIGGER_MATCHING_NOW:EXIT",
    ]);
  });

  it("fires beyond the lead ride inside it, never twice", () => {
    const i = input({ triggers: [trig("a", "EXIT", below(80)), trig("b", "REVIEW", below(95))] }, { activity: [fire("a", 1), fire("b", 3)] });
    const list = computeNeedsAction(i);
    expect(list.filter((f) => f.kind === "TRIGGER_FIRED")).toHaveLength(1);
    const lead = list[0];
    expect(lead.kind === "TRIGGER_FIRED" && lead.alsoFired?.map((x) => x.triggerId)).toEqual(["b"]);
  });

  it("nothing true: an empty list", () => {
    expect(computeNeedsAction(input({}))).toEqual([]);
  });
});

describe("the triggers that put a stock in front of its analyst", () => {
  it("every open fire, and what is true now; never a trigger that only waits", () => {
    const i = input({ triggers: [trig("floor", "EXIT", below(80)), trig("rev", "REVIEW", below(95)), trig("waits", "REVIEW", below(50))] }, { activity: [fire("floor", 1), fire("rev", 3)] });
    expect(raisedBy(sources(i))).toEqual(["floor", "rev"]);
    const now = input({ triggers: [trig("waits", "REVIEW", below(50)), trig("day", "REVIEW", dayDrop(3))] }, { latestQuote: { price: 95, changePct: -5 } });
    expect(raisedBy(sources(now))).toEqual(["day"]);
  });

  it("the review clock when it is due, and nothing when nothing is up", () => {
    const clock = trig("weekly", "REVIEW", { watch: "repeat", value: 7 });
    const lastReviewedAt = new Date(NOW.getTime() - 8 * 24 * 3_600_000);
    expect(raisedBy(sources(input({ triggers: [clock], lastReviewedAt })))).toEqual(["weekly"]);
    expect(raisedBy(sources(input({ triggers: [clock] })))).toEqual([]);
  });
});

describe("the situations a stock is in", () => {
  it("MU 10-07: a fired review; nearing an upside line is no situation of its own (no target of our own, 2026-11-16)", () => {
    const i = input({ triggers: [trig("rev", "REVIEW", below(95))] }, { activity: [fire("rev")] });
    expect(situationsFor(sources(i))).toEqual(["REVIEW_DUE"]);
  });

  it("ABT 10-07: a fired review on a watch is a review; the owner's hand edits that morning are no situation", () => {
    const i = input({ status: "WATCHING", triggers: [trig("rev", "REVIEW", below(115))] }, { activity: [fire("rev")] });
    expect(situationsFor(sources(i))).toEqual(["REVIEW_DUE"]);
  });

  it("a trigger on the Market Reviewer's high note is news, on a holding and on a watch", () => {
    const high = trig("note", "REVIEW", { watch: "note" });
    expect(situationsFor(sources(input({ triggers: [high] }, { activity: [fire("note")] })))).toEqual(["NEWS"]);
    expect(situationsFor(sources(input({ status: "WATCHING", triggers: [high] }, { activity: [fire("note")] })))).toEqual(["NEWS"]);
  });

  it("an earnings review riding inside a fired sale is a report too", () => {
    const report = trig("er", "REVIEW", { match: "all", conditions: [{ watch: "report", is: "after", value: 0 }, { watch: "move", is: "below", value: 3 }] });
    const i = input({ triggers: [trig("floor", "EXIT", below(80)), report] }, { activity: [fire("floor", 1), fire("er", 3)] });
    expect(situationsFor(sources(i))).toEqual(["SALE_FIRED", "REPORT"]);
  });

  it("a sale true now behind a review true now is on the list, second; a review on the day's move is news", () => {
    const i = input({ triggers: [trig("rev", "REVIEW", dayDrop(3)), trig("floor", "EXIT", below(80))] }, { latestQuote: { price: 75, changePct: -5 } });
    expect(situationsFor(sources(i))).toEqual(["NEWS", "SALE_FIRED"]);
  });

  // Expert review 3.3: the account's "down 7%" and "up 8%" looks got the routine-look skill ("nothing may have happened") 40 times from Nov 23.
  it("a review woken by a sharp move, heavy volume or a gap is news; a look at a level or an average is a review", () => {
    const look = (predicate: unknown) => situationsFor(sources(input({ triggers: [trig("t", "REVIEW", predicate)] }, { activity: [fire("t")] })));
    expect([
      look({ watch: "move", is: "below", value: 7, variable: "prev_close" }),
      look({ watch: "move", is: "above", value: 8, variable: "prev_close" }),
      look({ watch: "move", is: "below", value: 10, variable: "close_5d" }),
      look({ watch: "move", is: "below", value: 15, variable: "entry" }),
      look({ match: "all", conditions: [{ watch: "move", is: "below", value: 7, variable: "prev_close" }, { watch: "volume", value: 2 }] }),
      look({ watch: "gap", value: 4 }),
      look({ watch: "move", is: "near", value: 3, variable: "sma50" }),
      look({ watch: "price", is: "below", variable: "sma200" }),
    ]).toEqual([["NEWS"], ["NEWS"], ["NEWS"], ["NEWS"], ["NEWS"], ["NEWS"], ["REVIEW_DUE"], ["REVIEW_DUE"]]);
  });

  // Expert review 3.4-3: the review the day after an FDA date got the routine-look skill.
  it("a review counted after the event date is news; a window opening before it, or a count from the buy, is a review", () => {
    const look = (predicate: unknown) => situationsFor(sources(input({ triggers: [trig("t", "REVIEW", predicate)] }, { activity: [fire("t")] })));
    expect([
      look({ watch: "from_date", is: "after", value: 1, variable: "event" }),
      look({ watch: "from_date", is: "before", value: 60, variable: "event" }),
      look({ watch: "from_date", is: "after", value: 5, variable: "buy" }),
      look({ watch: "repeat", value: 30 }),
    ]).toEqual([["NEWS"], ["REVIEW_DUE"], ["REVIEW_DUE"], ["REVIEW_DUE"]]);
  });

  it("a trade's look is its trade's, whatever its trigger watches: an add on a big day is a possible add", () => {
    const add = input({ triggers: [trig("add", "ADD", { watch: "move", is: "above", value: 7, variable: "prev_close" })] }, { activity: [fire("add")] });
    expect(situationsFor(sources(add))).toEqual(["ADD_FIRED"]);
    const trail = input({ triggers: [trig("trail", "EXIT", { watch: "move", is: "below", value: 6, variable: "peak" })] }, { activity: [fire("trail")] });
    expect(situationsFor(sources(trail))).toEqual(["SALE_FIRED"]);
  });

  it("a report coming and a report out are two situations, by the side of the report the trigger watches", () => {
    const look = (predicate: unknown) => situationsFor(sources(input({ triggers: [trig("t", "REVIEW", predicate)] }, { activity: [fire("t")] })));
    expect([
      look({ watch: "report", is: "before", value: 5 }),
      look({ watch: "report", is: "after", value: 1 }),
      look({ watch: "report", is: "after", value: 0 }),
      look({ watch: "report", is: "after", value: 1 }),
    ]).toEqual([["REPORT_AHEAD"], ["REPORT"], ["REPORT"], ["REPORT"]]);
  });

  it("a filing review is a filing, a report review a report, neither a review; a sale fire on a stock we don't hold falls to REVIEW_DUE", () => {
    const filed = input({ triggers: [trig("8k", "REVIEW", { watch: "filing", value: "tier:MATERIAL" })] }, { activity: [fire("8k")] });
    expect(situationsFor(sources(filed))).toEqual(["FILING"]);
    const reported = input({ status: "WATCHING", triggers: [trig("er", "REVIEW", { watch: "report", is: "after", value: 0 })] }, { activity: [fire("er")] });
    expect(situationsFor(sources(reported))).toEqual(["REPORT"]);
    const watchedFloor = input({ status: "WATCHING", triggers: [trig("f", "EXIT", below(80))] }, { activity: [fire("f")] });
    expect(situationsFor(sources(watchedFloor))).toEqual(["REVIEW_DUE"]);
  });

  it("a watch with no view is in no situation: a wake that fired and a clock that came due go to the Writer, not to a run", () => {
    const wake = input({ status: "WATCHING", direction: null, triggers: [trig("w", "REVIEW", below(50))] }, { activity: [fire("w")] });
    expect([computeNeedsAction(wake), situationsFor(sources(wake)), listsTheStock(sources(wake))]).toEqual([[], [], false]);
    const seed = input({ status: "WATCHING", direction: null, lastReviewedAt: null, triggers: [trig("c", "REVIEW", { watch: "repeat", value: 7 })] });
    expect([computeNeedsAction(seed), situationsFor(sources(seed)), listsTheStock(sources(seed))]).toEqual([[], [], false]);
    // The same two with a view are reviews.
    expect(situationsFor(sources({ ...wake, thesis: { ...wake.thesis, direction: "LONG" } }))).toEqual(["REVIEW_DUE"]);
    expect(situationsFor(sources({ ...seed, thesis: { ...seed.thesis, direction: "LONG" } }))).toEqual(["REVIEW_DUE"]);
  });

  it("one situation per trigger action: a sale or trim, a buy, an add, anything else a review", () => {
    const held = (action: string) => situationsFor(sources(input({ triggers: [trig("t", action, below(120))] }, { activity: [fire("t")] })));
    const watched = (action: string) => situationsFor(sources(input({ status: "WATCHING", triggers: [trig("t", action, below(120))] }, { activity: [fire("t")] })));
    expect([held("EXIT"), held("TRIM"), watched("ENTER"), held("ADD"), held("REVIEW"), watched("REVIEW")]).toEqual([
      ["SALE_FIRED"], ["SALE_FIRED"], ["BUY_FIRED"], ["ADD_FIRED"], ["REVIEW_DUE"], ["REVIEW_DUE"],
    ]);
  });

  it("the row's other sources, each once, after the list", () => {
    const watch = input({ status: "WATCHING" });
    expect(situationsFor(sources(watch, { buyBlockedByFull: true, actionability: "ENTER_NOW" }))).toEqual(["BUY_FIRED"]);
    expect(situationsFor(sources(watch, { actionability: "ENTER_NOW" }))).toEqual(["BUY_FIRED"]);
    expect(situationsFor(sources(watch, { actionability: "STALE_PAST_CATALYST" }))).toEqual([]);
    expect(situationsFor(sources(watch, { soldReview: true }))).toEqual(["SOLD_ONE_REVIEW"]);
    expect(situationsFor(sources(input({ status: "PROMOTED" })))).toEqual(["PROMOTED_AWAITING"]);
  });

  it("a two-condition group is walked: both measures", () => {
    const group = { match: "all", conditions: [{ watch: "report", is: "after", value: 0 }, { watch: "move", is: "below", value: 3 }] };
    expect(measuresOf(group).map((m) => m.id)).toEqual(["report", "move"]);
  });
});

describe("the situations for a person: the sheet's flag line", () => {
  it("MU 10-07: the fired review is the lead's, and the one label", () => {
    const i = input({ triggers: [trig("rev", "REVIEW", below(95))] }, { activity: [fire("rev")] });
    expect(situationLabels(sources(i))).toEqual([{ code: "REVIEW_DUE", name: "review", detail: "below $95", text: "Review · below $95", lead: true }]);
  });
  it("a sale on an earnings trigger is a sale: the decision was made when it was written", () => {
    const report = trig("er", "EXIT", { match: "all", conditions: [{ watch: "report", is: "after", value: 1 }, { watch: "price", is: "below", value: 90 }] });
    const i = input({ triggers: [report] }, { activity: [fire("er")] });
    expect(situationLabels(sources(i)).map((x) => [x.code, x.lead])).toEqual([["SALE_FIRED", true]]);
  });
  it("every code has a name of a few plain words", () => {
    expect(Object.keys(SITUATIONS)).toHaveLength(11);
    for (const { name } of Object.values(SITUATIONS)) expect(name.split(" ").length).toBeLessThanOrEqual(4);
  });
});

describe("which texts a stock calls for (the texts themselves: situation-skills.test.ts)", () => {
  it("a promoted stock calls for the promotion's text alone", () => {
    expect(guidanceCodes("PROMOTED", ["PROMOTED_AWAITING", "REVIEW_DUE", "NEWS"])).toEqual(["PROMOTED_AWAITING"]);
    expect(guidanceCodes("HOLDING", ["REVIEW_DUE", "ADD_FIRED"])).toEqual(["REVIEW_DUE", "ADD_FIRED"]);
  });
  it("a trigger run is not handed the look back at a sold stock: it can't put one back on watch", () => {
    const codes: SituationCode[] = ["SALE_FIRED", "REVIEW_DUE", "SOLD_ONE_REVIEW"];
    expect(guidanceCodes("HOLDING", codes, "INTRADAY_TACTICAL")).toEqual(["SALE_FIRED", "REVIEW_DUE"]);
    expect(guidanceCodes("HOLDING", codes, "MORNING_PLAN")).toEqual(codes);
    expect(guidanceCodes("HOLDING", codes)).toEqual(codes);
  });
});

// One card per stock (2026-12-01): a sale waiting for the owner silences nothing; the run sees the card on the row.
describe("a sale card waiting for the principal silences nothing", () => {
  const sale = trig("sale", "EXIT", below(120));
  const waiting = { hasPendingSaleProposal: true };
  it("a stock with a fired sale is in the sale's situation, card or not", () => {
    const i = input({ triggers: [sale] }, { activity: [fire("sale")] });
    expect(situationsFor(sources(i))).toEqual(["SALE_FIRED"]);
    const card = sources({ ...i, ...waiting });
    expect(situationsFor(card)).toEqual(["SALE_FIRED"]);
    expect(listsTheStock(card)).toBe(true);
  });
  it("a review or an add beside it lists the stock with the sale among its situations", () => {
    const i = input({ triggers: [sale, trig("add", "ADD", { watch: "price", is: "above", value: 80 }), trig("rev", "REVIEW", { watch: "repeat", value: 7 })], lastReviewedAt: new Date(NOW.getTime() - 9 * 86_400_000) }, { activity: [fire("sale")] });
    const card = (over: Partial<SituationSources>) => sources({ ...i, ...waiting }, over);

    expect(situationsFor(card({}))).toEqual(situationsFor(sources(i)));
    expect(situationsFor(card({}))).toContain("SALE_FIRED");
    expect(listsTheStock(card({}))).toBe(true);
  });
});

describe("listsTheStock: today's rule", () => {
  const watch = input({ status: "WATCHING" });
  it("each source that listed a stock before lists it", () => {
    expect(listsTheStock(sources(input({ triggers: [trig("f", "EXIT", below(120))] })))).toBe(true); // a work flag
    expect(listsTheStock(sources(watch, { buyBlockedByFull: true }))).toBe(true);
    for (const label of ["ENTER_NOW", "PROMOTED_DECIDE_TODAY"]) expect(listsTheStock(sources(watch, { actionability: label }))).toBe(true);
  });
  it("what did not list a stock still does not; a catalyst date behind us no longer does (2026-11-13)", () => {
    expect(listsTheStock(sources(watch))).toBe(false);
    expect(listsTheStock(sources(watch, { actionability: "STALE_PAST_CATALYST" }))).toBe(false);
    expect(listsTheStock(sources(input({})))).toBe(false);
    expect(listsTheStock(sources(watch, { actionability: "WAIT_FOR_TRIGGER" }))).toBe(false);
  });
});

// ─── The live book, replayed ─────────────────────────────────────────────────

const FIXTURE = path.join(__dirname, "__fixtures__/situations-live-book.jsonl");
type Stored = {
  ticker: string;
  listed: boolean;
  lead: [string, string | null, string | null] | null;
  codes: string[];
  in: Record<string, unknown> & { thesis: Record<string, unknown>; now: string };
  src: Omit<SituationSources, "needs" | "triggers">;
};
const stocks: Stored[] = readFileSync(FIXTURE, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const date = (v: unknown) => (v == null ? (v as null | undefined) : new Date(v as string));

function revive(s: Stored): NeedsActionInput {
  const t = s.in.thesis;
  const rows = (v: unknown) => (v as Array<Record<string, unknown>> | undefined)?.map((r) => ({ ...r, timestamp: new Date(r.timestamp as string) }));
  return {
    thesis: {
      ...t,
      createdAt: new Date(t.createdAt as string),
      lastReviewedAt: date(t.lastReviewedAt) as Date | null,
      triggers: t.triggers as Trigger[],
    } as NeedsActionInput["thesis"],
    activity: rows(s.in.activity) as NeedsActionInput["activity"],
    recentUpdates: rows(s.in.recentUpdates) as NeedsActionInput["recentUpdates"],
    latestQuote: s.in.price != null ? { price: s.in.price as number, changePct: 0 } : null,
    now: new Date(s.in.now),
    declinedSale: s.in.declinedSale as NeedsActionInput["declinedSale"],
    equity: s.in.equity as number | null,
  };
}

describe("the live book after the close, replayed", () => {
  afterAll(() => jest.useRealTimers());

  it("is small: under the 80 KB cap", () => {
    expect(statSync(FIXTURE).size).toBeLessThanOrEqual(80_000);
    expect(stocks.filter((s) => s.listed).length).toBeGreaterThanOrEqual(10);
  });

  // Recorded 2026-10-08, before plan checks, stale research and "no setup
  // named" were deleted (2026-11-13): those codes are dropped from what main
  // said, and three stocks a plan check alone listed are quiet now.
  // "A note to answer" went too (2026-11-19): the owner's hand edits and answers stay in Activity and put no stock on a
  // list, so GEV and MSFT, which only the owner's word listed, are quiet now, and ABT keeps its other situation.
  const DELETED = new Set(["PLAN_PROBLEM", "STALE_RESEARCH", "NO_SETUP_NAMED", "YOUR_WORD_UNANSWERED", "PINNED_NOTE"]);
  const LISTED_BY_A_PLAN_CHECK = new Set(["SMCI", "SYK", "GD", "GEV", "MSFT"]);
  // MU's ADD_FIRED came from three quarters of the way to its target, which went with the target (2026-11-16).
  const NEAR_TARGET = new Set(["MU"]);
  // A review answers a stock for the day (2026-12-21), and both were reviewed that morning. ASML's sale was declined
  // the day before and fired again after the review, so the fire leads; MU's floor had fired before it, so only the
  // review that fired after it is left.
  const LEADS_NOW: Record<string, Stored["lead"]> = { ASML: ["TRIGGER_FIRED", "EXIT", "t2"] };
  // MU's review fired on "up 4% from yesterday's close": a review woken by a % move is news (expert review 3.3, 2026-12-03).
  const MOVE_IS_NEWS = new Set(["MU"]);
  const MERGED_CODE: Readonly<Record<string, SituationCode>> = {
    BUY_BLOCKED_FULL: "BUY_FIRED", PROTECTIVE_SALE: "SALE_FIRED", BUY_ARRIVES: "BUY_FIRED", ADD_OR_WINNER: "ADD_FIRED",
    EARNINGS: "REPORT", QUIET_WATCH_WOKE: "REVIEW_DUE", FIRST_RESEARCH: "REVIEW_DUE",
  };
  it.each(stocks.map((s) => [s.ticker, s] as const))("%s: listed as main listed it, with main's lead and its situations", (_t, s) => {
    // Anything that reads the wall clock reads the recorded day.
    jest.useFakeTimers({ now: new Date(s.in.now) });
    const i = revive(s);
    const needs = computeNeedsAction(i);
    const lead = needs[0];
    expect(lead ? [lead.kind, "action" in lead ? lead.action : null, "triggerId" in lead ? lead.triggerId : null] : null).toEqual(LEADS_NOW[s.ticker] ?? s.lead);
    const src: SituationSources = { ...s.src, needs, triggers: i.thesis.triggers };
    expect(listsTheStock(src)).toBe(s.listed && !LISTED_BY_A_PLAN_CHECK.has(s.ticker));
    // Recorded before the merge (2026-11-15): each saved code is the one it is now.
    const codes = s.codes.filter((c) => !DELETED.has(c) && !(c === "ADD_FIRED" && NEAR_TARGET.has(s.ticker)));
    const expected = [...new Set(codes.map((c) => MERGED_CODE[c] ?? c).map((c) => (c === "REVIEW_DUE" && MOVE_IS_NEWS.has(s.ticker) ? "NEWS" : c)))];
    expect(situationsFor(src)).toEqual(expected);
  });
});

describe("a seed's claim is the writer's (step 12, part 1)", () => {
  // MA as the chat minted it on 2026-09-29: no view, no claim, a strength wake and a 45-day review clock.
  const ma = (now: Date) =>
    input(
      {
        id: "cmum2tf9m000d04jfv0szuiap",
        status: "WATCHING",
        direction: null,
        lastReviewedAt: null,
        createdAt: new Date("2026-09-29T02:47:48.106Z"),
        triggers: [
          trig("e3c45d50-56de-4a17-9bf1-91e9c69c56ee", "REVIEW", { watch: "strength", value: 0, settings: { window: "6M" } }),
          trig("a2e0f9b5-8b48-4e7a-b91e-7bc2bb350006", "REVIEW", { watch: "repeat", value: 45 }),
        ],
      },
      { now },
    );

  it("MA, a live watch with no view and a review clock: due or not, it is in no situation; the Writer gets it", () => {
    for (const now of ["2026-11-14T13:00:00Z", "2026-10-09T13:00:00Z"]) {
      const src = sources(ma(new Date(now)));
      expect([now, situationsFor(src), listsTheStock(src)]).toEqual([now, [], false]);
    }
  });

  it("with a view, the same row with its clock due is a review", () => {
    const due = ma(new Date("2026-11-14T13:00:00Z"));
    expect(situationsFor(sources({ ...due, thesis: { ...due.thesis, direction: "LONG" } }))).toEqual(["REVIEW_DUE"]);
  });
});

describe("MA 2026-10-09: a fired review on a watch with no view is no situation, whatever its clock", () => {
  // MA's row and the strength wake's fire at 13:30:17 UTC, as stored.
  const ma = input(
    {
      id: "cmum2tf9m000d04jfv0szuiap",
      status: "WATCHING",
      direction: null,
      lastReviewedAt: null,
      createdAt: new Date("2026-09-29T02:47:48.106Z"),
      triggers: [
        trig("e3c45d50-56de-4a17-9bf1-91e9c69c56ee", "REVIEW", { watch: "strength", value: 0, settings: { window: "6M" } }),
        trig("a2e0f9b5-8b48-4e7a-b91e-7bc2bb350006", "REVIEW", { watch: "repeat", value: 45 }),
      ],
    },
    { now: new Date("2026-10-09T14:00:00Z"), activity: [{ type: "TRIGGER_FIRED", timestamp: new Date("2026-10-09T13:30:17.414Z"), triggerId: "e3c45d50-56de-4a17-9bf1-91e9c69c56ee", runId: null }] },
  );
  it("with its own clock: none, and the stock is off the list", () => {
    expect([situationsFor(sources(ma)), listsTheStock(sources(ma))]).toEqual([[], false]);
  });
  it("without a clock of its own the same fire is none too", () => {
    const quiet = { ...ma, thesis: { ...ma.thesis, triggers: ma.thesis.triggers.slice(0, 1) } };
    expect(situationsFor(sources(quiet))).toEqual([]);
  });
  it("a review fired on a stock with a view is REVIEW_DUE", () => {
    const withView = { ...ma, thesis: { ...ma.thesis, direction: "LONG" } };
    expect(situationsFor(sources(withView))).toEqual(["REVIEW_DUE"]);
  });
});

describe("one tag for a situation on a stock: the decision on the table, then why", () => {
  // MU 2026-11-23: its sale read "sale signal" in the stock table, "Trigger fired: Sell if below $804" on its page and "SALE_FIRED (sale signal)" on its row.
  it("a fired trigger is its action as the decision and its condition as the why, the same for the table, the page and the row", () => {
    const i = input({ status: "HOLDING", triggers: [trig("floor", "EXIT", below(804))] }, { activity: [fire("floor")] });
    expect(situationLabels(sources(i)).map((x) => x.text)).toEqual(["Possible sell · below $804"]);
  });
  // The docs drew "its review clock" as a second thing beside triggers. It is the stock's "Review every N days" trigger, and reads as it.
  it("a review that came due is a review, with its clock trigger and how late it is", () => {
    const clock = trig("clock", "REVIEW", { watch: "repeat", value: 30 });
    const s: SituationSources = { needs: [{ kind: "REVIEW_DUE", daysOverdue: 3 }], triggers: [clock], status: "HOLDING", actionability: null, buyBlockedByFull: false, soldReview: false };
    expect(situationLabels(s).map((x) => x.text)).toEqual(["Review · every 30 days, 3 days overdue"]);
  });
  // A review that watches earnings and a filing together is an earnings report and a filing. The stock shows one tag.
  it("one trigger that raises two situations shows one tag, and both codes get it", () => {
    const both = { match: "all", conditions: [{ watch: "report", is: "after", value: 1 }, { watch: "filing", variable: "tier:MATERIAL" }] };
    const i = input({ status: "HOLDING", triggers: [trig("both", "REVIEW", both)] }, { activity: [fire("both")] });
    expect(situationLabels(sources(i)).map((x) => x.code)).toEqual(["REPORT", "FILING"]);
    expect(situationTags(sources(i))).toEqual(["Review · traded its report in the last 1 trading day and filed something material with the SEC"]);
  });
  // MSFT-style add rule and a 30% trim: the tag says the move as a person would, and a trim keeps its size.
  it("says a move on the day in plain words, and a trim with its size", () => {
    const add = input({ status: "HOLDING", triggers: [trig("add", "ADD", { watch: "move", is: "above", value: 7, variable: "prev_close" })] }, { activity: [fire("add")] });
    expect(situationTags(sources(add))).toEqual(["Possible add · up 7% on the day"]);
    const trim = input({ status: "HOLDING", triggers: [{ ...trig("trim", "TRIM", { watch: "price", is: "above", value: 150 }), trimPct: 30 }] }, { activity: [fire("trim")] });
    expect(situationTags(sources(trim))).toEqual(["Possible trim 30% · above $150"]);
  });
  it("a code check keeps its name, then its fact", () => {
    const s: SituationSources = { needs: [{ kind: "FLOOR_TOO_FAR", underCostPct: 20.5, widestStopPct: 10 } as never], triggers: [], status: "HOLDING", actionability: null, buyBlockedByFull: false, soldReview: false };
    expect(situationLabels(s).map((x) => x.text)).toEqual(["Floor to fix · 20.5% under what we paid, widest stop 10%"]);
  });
  it("a situation with nothing to add is its name alone", () => {
    const s: SituationSources = { needs: [], triggers: [], status: "RETIRED", actionability: null, buyBlockedByFull: false, soldReview: true };
    expect(situationLabels(s)).toEqual([{ code: "SOLD_ONE_REVIEW", name: "just sold", detail: null, text: "Just sold", lead: false }]);
  });
});

describe("a situation as an agent reads it named (expert review F1-22)", () => {
  it("is its name with a capital, the words its tag opens with, never its code", () => {
    const { SITUATIONS, situationSaid } = jest.requireActual("./situations") as typeof import("./situations");
    expect(situationSaid("SALE_FIRED")).toBe("Possible sell");
    expect(situationSaid("REVIEW_DUE")).toBe("Review");
    expect(situationSaid("FILING")).toBe("SEC filing");
    for (const code of Object.keys(SITUATIONS) as Array<keyof typeof SITUATIONS>) {
      expect(situationSaid(code)).not.toMatch(/[A-Z]{2,}_[A-Z]/);
      expect(situationSaid(code).toLowerCase()).toBe(SITUATIONS[code].name.toLowerCase());
    }
  });
});

describe("the situation an agent names (expert review F1-22)", () => {
  it("is found by its name as a row says it, in any case, or by its code", () => {
    const { SITUATIONS, situationNamed, situationSaid } = jest.requireActual("./situations") as typeof import("./situations");
    for (const code of Object.keys(SITUATIONS) as Array<keyof typeof SITUATIONS>) {
      expect(situationNamed(situationSaid(code))).toBe(code);
      expect(situationNamed(SITUATIONS[code].name.toUpperCase())).toBe(code);
      expect(situationNamed(code)).toBe(code);
    }
    expect(situationNamed("  review ")).toBe("REVIEW_DUE");
    expect(situationNamed("no such thing")).toBeNull();
    expect(situationNamed(undefined)).toBeNull();
  });
});
