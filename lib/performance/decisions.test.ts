/**
 * The Decisions tab's rows from plain query results: one decision a day per
 * analyst and stock, the same decision on later days counted once, who made
 * it, and a review from before the decision was saved read by the same rule.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { gradePick, type DayBar } from "@/lib/discovery/pick-grades";
import { ENOUGH, resultsOf } from "./decision-terms";
import { BY_RULE, BY_UNKNOWN, BY_YOU, buildDecisions, type DecisionFact, type DecisionsRaw, type LineRow, type OrderRow } from "./decisions";

const at = (iso: string) => new Date(iso);
/** A morning run's review at 10:00 ET on a day in November. */
const review = (day: string, over: Partial<LineRow> = {}): LineRow => ({
  id: `l-${day}`, thesisId: "mu", ticker: "MU", at: at(`2026-11-${day}T15:05:00Z`), type: "REVIEWED",
  runId: `r-${day}`, mode: "MORNING_PLAN", runStarted: at(`2026-11-${day}T15:00:00Z`), runEnded: at(`2026-11-${day}T15:20:00Z`),
  analystId: "a1", held: false, decision: null, statusTo: null, retiredReason: null, triggerId: null, ...over,
});
const order = (day: string, over: Partial<OrderRow> = {}): OrderRow => ({
  id: `o-${day}`, thesisId: "mu", symbol: "MU", intent: "CLOSE", status: "FILLED", createdAt: at(`2026-11-${day}T15:10:00Z`), answeredAt: at(`2026-11-${day}T15:30:00Z`),
  proposed: true, byOwner: false, byRule: false, analystId: "a1", runId: null, ...over,
});
const raw = (over: Partial<DecisionsRaw>): DecisionsRaw => ({
  analysts: [{ id: "a1", name: "Tech Leaders" }, { id: "a2", name: "Biotech" }], lines: [], orders: [], modes: new Map(), withdrawnBy: new Map(), refusals: [], ...over,
});
const read = (over: Partial<DecisionsRaw>) => buildDecisions(raw(over), { byTicker: new Map(), spy: [] });
const brief = (over: Partial<DecisionsRaw>) => read(over).map((d) => [d.date, d.decision, d.by, d.days]);

describe("one decision", () => {
  it("counts the same decision on the next days it was looked at once, from its first day", () => {
    const rows = read({ lines: [review("02"), review("04"), review("09"), review("10", { held: true })] });
    expect(rows.map((d) => [d.date, d.last, d.days, d.decision])).toEqual([
      ["2026-11-10", "2026-11-10", 1, "Hold"], ["2026-11-02", "2026-11-09", 3, "Keep watching"],
    ]);
    expect(rows[0]).toMatchObject({ ticker: "MU", analyst: "Tech Leaders", by: "Morning run" });
  });

  it("counts a stock once a day for each analyst", () => {
    const later = review("02", { id: "l2", runId: "r2", mode: "INTRADAY_TACTICAL", at: at("2026-11-02T18:00:00Z") });
    const other = review("02", { id: "l3", runId: "r3", thesisId: "mu-b", analystId: "a2" });
    expect(read({ lines: [review("02"), later, other] }).map((d) => [d.analyst, d.days, d.by])).toEqual([["Tech Leaders", 1, "Morning run"], ["Biotech", 1, "Morning run"]]);
  });

  it("lets a trade stand over the hold of the same day, whichever came last", () => {
    const later = review("02", { id: "l2", runId: "r2", held: true, at: at("2026-11-02T18:00:00Z"), runStarted: at("2026-11-02T17:55:00Z"), runEnded: at("2026-11-02T18:05:00Z") });
    expect(brief({ lines: [review("02", { held: true }), later], orders: [order("02")] })).toEqual([["2026-11-02", "Sell", "Morning run", 1]]);
  });
});

describe("who decided", () => {
  const modes = new Map([["t1", "INTRADAY_TACTICAL"], ["c1", "PRINCIPAL_CHAT"]]);
  it("reads a trade's from the run saved on it, else the review open when it was made", () => {
    expect(brief({ orders: [order("02", { runId: "c1" })], modes })).toEqual([["2026-11-02", "Sell", "Your chat", 1]]);
    expect(brief({ lines: [review("02", { held: true })], orders: [order("02")] })).toEqual([["2026-11-02", "Sell", "Morning run", 1]]);
    expect(brief({ orders: [order("02")] })).toEqual([["2026-11-02", "Sell", BY_UNKNOWN, 1]]);
  });

  it("is the trigger itself on an Auto sale, even one a later run found waiting", () => {
    expect(brief({ orders: [order("02", { byRule: true, runId: "t1" })], modes })).toEqual([["2026-11-02", "Sell", BY_RULE, 1]]);
  });

  it("is you on your own order, and on a watch you stopped", () => {
    const stopped = review("03", { type: "STATUS_CHANGED", runId: null, mode: null, statusTo: "RETIRED", retiredReason: "DROPPED" });
    expect(brief({ lines: [stopped], orders: [order("02", { byOwner: true, intent: "ADD" })] })).toEqual([["2026-11-03", "Stop watching", BY_YOU, 1], ["2026-11-02", "Add", BY_YOU, 1]]);
  });

  it("is the trigger itself when a trigger stopped the watch, and the Writer on its pass", () => {
    const stopped = review("03", { type: "STATUS_CHANGED", runId: null, mode: null, triggerId: "x", statusTo: "RETIRED", retiredReason: "DROPPED" });
    const passed = review("02", { type: "CREATED", mode: "THESIS_WRITER", statusTo: "PASSED" });
    expect(brief({ lines: [stopped, passed] })).toEqual([["2026-11-03", "Stop watching", BY_RULE, 1], ["2026-11-02", "Pass", "Writer", 1]]);
  });
});

describe("a review's decision", () => {
  it("is the one saved", () => {
    expect(brief({ lines: [review("02", { decision: "HOLD" })] })).toEqual([["2026-11-02", "Hold", "Morning run", 1]]);
  });

  it("is the trade the tool refused, when the run never landed it", () => {
    const refusals = [{ runId: "r-02", ticker: "MU", tool: "place_trade", reason: "no cash" }];
    expect(brief({ lines: [review("02")], refusals })).toEqual([["2026-11-02", "Buy", "Morning run", 1]]);
  });

  it("is none while another run's trade waits", () => {
    const waiting = order("02", { answeredAt: at("2026-11-04T15:00:00Z"), runId: "t1" });
    expect(brief({ lines: [review("03", { held: true })], orders: [waiting], modes: new Map([["t1", "INTRADAY_TACTICAL"]]) })).toEqual([["2026-11-02", "Sell", "Trigger run", 1]]);
  });

  it("is a hold when the run took its own sale back", () => {
    expect(brief({ lines: [review("02", { held: true })], orders: [order("02", { status: "CANCELLED" })], withdrawnBy: new Map([["o-02", new Set(["r-02"])]]) })).toEqual([["2026-11-02", "Hold", "Morning run", 1]]);
  });

  it("is none on a stock already stopped or passed", () => {
    const stopped = review("02", { statusTo: "RETIRED", retiredReason: "DROPPED" });
    expect(brief({ lines: [stopped, review("03")] })).toEqual([["2026-11-02", "Stop watching", "Morning run", 1]]);
  });

  it("leaves out an order the broker refused before it was a proposal", () => {
    expect(brief({ orders: [order("02", { proposed: false, status: "REJECTED" })] })).toEqual([]);
  });
});

describe("resultsOf", () => {
  // Thirty weekdays from Mon Nov 2 2026: 21 days have passed, 42 have not.
  const dates: string[] = [];
  for (const d = at("2026-11-02T12:00:00Z"); dates.length < 30; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() % 6) dates.push(d.toISOString().slice(0, 10));
  const bars = (close: number): DayBar[] => dates.map((date) => ({ date, open: 100, close }));
  const row = (close: number) => ({ grade: gradePick(at("2026-11-02T14:00:00Z"), bars(close), bars(100), [21, 42]) }) as DecisionFact;

  it("gives the average, the middle and how many beat the S&P, and leaves 42 days out until they pass", () => {
    const r = resultsOf([...Array.from({ length: ENOUGH - 1 }, () => row(99)), row(200)]);
    expect(r[21]).toMatchObject({ graded: ENOUGH, beat: 1, enough: true });
    expect(r[21].avgExcess).toBeCloseTo(0.091);
    expect(r[21].middle).toBeCloseTo(-0.01);
    expect(r[42]).toMatchObject({ graded: 0, middle: null, enough: false });
  });

  it("says there are too few below the least it shows", () => {
    expect(resultsOf([row(110)])[21]).toMatchObject({ graded: 1, enough: false });
  });
});
