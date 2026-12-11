/**
 * The Performance page's rows, built from three days of real ones
 * (2026-12-02 to 2026-12-04, cut to five stocks: every run that isn't one
 * stock's, and each row of MU, DOCU, IOT, CSCO and GEV, as the queries return
 * them) and then counted by ./slice the way the page does.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { readFileSync } from "fs";
import { join } from "path";
import { AGENTS } from "@/lib/agent/engine/agents";
import type { GateRow, OrderRow, Raw, RunRow, UpdateRow } from "./agent-work";
import { gicsPlace } from "@/lib/universe/gics";
import { COMPLETED, NO_REASON, buildFacts, lookKind, peakGainPct, proposalEnd, refusalReason, runEndOf, toTradeFact } from "./facts";
import { gainPct } from "./setup-scorecard";
import { reasonName } from "./setup-scorecard";
import { byStock, byTrigger, funnelOf, runStats, sameDayPairs, tally, unanswered } from "./slice";

const FIXTURE = join(__dirname, "__fixtures__", "facts-rows-2026-12-04.json");
const DATES = new Set(["at", "createdAt", "completedAt", "startedAt", "resolvedAt"]);
const real = JSON.parse(readFileSync(FIXTURE, "utf8"), (k, v) => (DATES.has(k) && typeof v === "string" ? new Date(v) : v)) as Raw;
const now = new Date("2026-12-04T21:30:00Z");

describe("three days of real rows", () => {
  const f = buildFacts(real, { days: 7, since: new Date("2026-12-01T21:30:00Z"), now });
  const proposal = new Map(f.proposals.map((p) => [p.id, p]));

  it("stays small, and reads every morning run's list", () => {
    expect(readFileSync(FIXTURE).length).toBeLessThan(60_000);
    expect(f.range).toEqual({ days: 7, since: "2026-12-01", until: "2026-12-04" });
    expect(f.reads).toEqual({ morningRuns: 10, read: 10 });
  });

  it("makes one row per run that owes an output, and none for a chat", () => {
    expect(real.runs.filter((r) => r.mode === "PRINCIPAL_CHAT")).toHaveLength(1);
    expect(f.runs).toHaveLength(real.runs.length - 1);
    expect(tally(f.runs, (r) => r.type)).toEqual({
      Trigger: 11, Morning: 10, "Portfolio Digest": 6, "Market Reviewer": 5, Writer: 2, "Portfolio Manager": 2, "After the buy": 1,
    });
    expect(tally(f.runs, (r) => r.end)).toEqual({ [COMPLETED]: 37 });
    expect(tally(f.runs, (r) => r.analyst).Account).toBe(13); // the account's own runs: the reviewer, the digest, the manager
  });

  it("gives each run its time, its steps against its agent's limit, and what it used", () => {
    const limit = (id: string) => AGENTS.find((a) => a.id === id)?.maxSteps;
    const of = (type: string) => f.runs.find((r) => r.type === type);
    expect(of("Morning")?.stepLimit).toBe(limit("morning_run"));
    expect(of("Trigger")?.stepLimit).toBe(limit("trigger_run"));
    expect(of("Writer")?.stepLimit).toBe(limit("writer"));
    expect(f.runs.every((r) => r.stepLimit != null && r.seconds != null && r.steps != null && r.tokens != null && r.model)).toBe(true);
    const s = runStats(f.runs);
    // The five Market Reviewer runs take their one step by design.
    expect(s).toMatchObject({ runs: 37, completed: 37, failed: 0, open: 0, completedPct: 100, atStepLimit: 0 });
    expect([s.typicalSeconds, s.slowSeconds]).toEqual([34, 170]);
    expect(runStats(f.runs.filter((r) => r.type === "Writer")).typicalSeconds).toBe(170);
  });

  it("makes one row per fire, with its action, how it was handled and what came of it", () => {
    expect(f.fires).toHaveLength(16);
    expect(tally(f.fires, (x) => x.action)).toEqual({ Review: 11, Sell: 3, Buy: 2 });
    expect(tally(f.fires, (x) => x.onFire)).toEqual({ "Send to Agent": 12, "Flag for Review": 4 });
    expect(tally(f.fires, (x) => x.outcome)).toEqual({ trade: 8, note: 6, refused: 2 });
    expect(tally(f.fires, (x) => x.level)).toEqual({ Account: 6, Stock: 5, "Stock (removed)": 3, Analyst: 1, "Analyst or account (removed)": 1 });
    // Each fire flagged for review was answered by the first run to write on the stock after it. MU's of Dec 2: the
    // morning run of the analyst it was with then (it moved to another on Dec 3). MU's two of Dec 3, a day its analyst
    // didn't run: the next morning's trigger run on MU, which proposed a sale. DOCU's: a trigger run five minutes later.
    expect(f.fires.filter((x) => x.onFire === "Flag for Review").map((x) => [x.ticker, x.date, x.looked, x.outcome])).toEqual([
      ["MU", "2026-12-02", true, "note"], ["MU", "2026-12-03", true, "trade"], ["MU", "2026-12-03", true, "trade"], ["DOCU", "2026-12-04", true, "refused"],
    ]);
    expect(f.fires.filter((x) => !x.looked)).toEqual([]);
  });

  it("follows the fires to their proposals: two DOCU triggers fired into one run and share its buy", () => {
    // MU's two flagged fires share the sale proposal of the run that answered them; a shared proposal counts once.
    expect(funnelOf(f.fires, proposal)).toEqual({ fires: 16, looked: 16, proposals: 5, approved: 2, filled: 2, expired: 0, declined: 1, withdrawn: 1, waiting: 1 });
    const docu = f.fires.filter((x) => x.ticker === "DOCU" && x.orders.length);
    expect(docu).toHaveLength(2);
    expect(new Set(docu.flatMap((x) => x.orders)).size).toBe(1);
    expect(funnelOf(f.fires.filter((x) => x.action === "Sell"), proposal)).toMatchObject({ fires: 3, proposals: 2, filled: 0, declined: 1, withdrawn: 1 });
  });

  it("makes one row per stock a run considered: each stock on a morning list, and each trigger run", () => {
    expect(tally(f.looks, (l) => l.by)).toEqual({ "Trigger run": 11, "Morning run": 6 });
    expect(tally(f.looks, (l) => l.kind)).toEqual({ Review: 9, Sell: 6, Buy: 2 });
    expect(tally(f.looks, (l) => l.outcome)).toEqual({ note: 9, trade: 6, plan: 1, refused: 1 });
    expect(tally(f.looks, (l) => l.situations)).toEqual({ review: 8, "possible sell": 6, "floor to fix": 2, "possible buy": 2, "just sold": 1 });
    expect(unanswered(f.looks)).toEqual([]);
    // MU moved from one analyst to another on the 3rd: a review is its run's analyst's.
    expect(f.looks.filter((l) => l.ticker === "MU" && l.by === "Morning run").map((l) => [l.date, l.analyst])).toEqual([
      ["2026-12-02", "Secular Compounder"], ["2026-12-04", "Tech Leaders"],
    ]);
  });

  it("makes one row per proposal, with how it ended and where it came from", () => {
    expect(f.proposals.map((p) => [p.ticker, p.kind, p.end, p.from]).sort()).toEqual([
      ["CSCO", "Buy", "Filled", "Trigger"], ["DOCU", "Buy", "Waiting", "Trigger"], ["GEV", "Trim", "Waiting", "Morning run"],
      ["IOT", "Sell", "Filled", "Trigger"], ["IOT", "Sell", "Withdrawn", "Trigger"], ["MU", "Sell", "Declined", "Trigger"],
    ]);
    expect(f.proposals.every((p) => p.proposed)).toBe(true);
  });

  it("makes one row per refusal, from every tool, with a short reason to group by", () => {
    expect(tally(f.refusals, (r) => r.tool)).toEqual({ edit_triggers: 7, complete_run: 3, place_trade: 1 });
    expect(tally(f.refusals, (r) => r.reason)).toEqual({ "trigger op refused": 7, "listed stock unanswered": 3, "no playbook": 1 });
    expect(tally(f.refusals, (r) => r.runType)).toEqual({ Writer: 6, Morning: 3, Trigger: 2 });
    expect(f.refusals.every((r) => r.answered && !r.thrown)).toBe(true);
    // The old Agent work tab read only the trade tools' refusals; those rows are still there for its outcome rule.
    expect(real.refusals).toHaveLength(1);
  });

  it("ranks the stocks and the triggers the page lists as most active", () => {
    expect(byStock(f.fires, f.looks, f.proposals).map((r) => [r.ticker, r.fires, r.looks, r.proposals, r.filled, r.waiting])).toEqual([
      ["MU", 6, 5, 1, 0, 0], ["IOT", 3, 5, 2, 1, 0], ["DOCU", 4, 2, 1, 0, 1], ["CSCO", 2, 2, 1, 1, 0], ["GEV", 1, 3, 1, 0, 1],
    ]);
    const top = byTrigger(f.fires, proposal)[0];
    expect(top).toMatchObject({ ticker: "MU", sentence: "Review if above 7% from our entry", fires: 2, days: 2, streak: 2, onFire: "Flag for Review", proposals: 1 });
    expect(byTrigger(f.fires, proposal)).toHaveLength(15);
  });

  it("finds the rules that fired on one stock the same day", () => {
    const pairs = sameDayPairs(f.fires);
    expect(pairs[0]).toEqual({
      a: "Account: Review, before a report", b: "Account: Review, move from yesterday's close + volume", stockDays: 2, tickers: ["DOCU", "IOT"],
    });
    expect(pairs.every((p) => p.a !== p.b && p.stockDays >= 1)).toBe(true);
  });
});

// ── The rules, one at a time ─────────────────────────────────────────────

const at = (iso: string) => new Date(iso);
const run = (id: string, over: Partial<RunRow> = {}): RunRow => ({
  id, mode: "MORNING_PLAN", analystId: "a1", status: "COMPLETE", createdAt: at("2026-12-01T15:00:00Z"), completedAt: at("2026-12-01T15:02:00Z"),
  parentRunId: null, thesisId: null, action: null, auto: false, startedAt: at("2026-12-01T15:00:00Z"), endReason: null, endNote: null, ...over,
});
const upd = (id: string, over: Partial<UpdateRow>): UpdateRow => ({
  id, thesisId: "t1", at: at("2026-12-01T15:01:00Z"), type: "REVIEWED", runId: "m1", tradeId: null, triggerId: null,
  triggerAction: null, condition: null, summary: null, keys: [], realOps: false, ...over,
});
const raw = (over: Partial<Raw>): Raw => ({
  analysts: [{ id: "a1", name: "Compounder" }], levels: { analyst: ["an1"], account: ["ac1"] },
  runs: [run("m1")], reads: [], updates: [], orders: [], theses: [{ id: "t1", ticker: "CEG", status: "HOLDING", analystId: "a1", triggerIds: ["s1"], inheritedIds: [] }],
  refusals: [], gates: [], ...over,
});
const facts = (over: Partial<Raw>) => buildFacts(raw(over), { days: 7, since: at("2026-11-27T21:30:00Z"), now });

describe("how a run ended", () => {
  const ended = (over: Partial<RunRow>) => runEndOf(run("r", over), now);

  it("is Completed, or the reason it failed in the run page's words", () => {
    expect(ended({})).toEqual({ end: COMPLETED, failed: false });
    expect(ended({ status: "FAILED", endReason: "step_limit" })).toEqual({ end: "Hit its step limit", failed: true });
    expect(ended({ status: "FAILED", endReason: "missing_output" })).toEqual({ end: "Ended without its output", failed: true });
    expect(ended({ status: "FAILED", endReason: null })).toEqual({ end: NO_REASON, failed: true });
  });

  it("reads a run left open past its time limit as timed out, and a young one as still going", () => {
    expect(ended({ status: "RUNNING", startedAt: at("2026-12-04T21:00:00Z") })).toEqual({ end: "Timed out", failed: true });
    expect(ended({ status: "RUNNING", startedAt: at("2026-12-04T21:25:00Z") })).toEqual({ end: "Running", failed: false });
    expect(ended({ status: "PENDING", startedAt: at("2026-12-04T21:25:00Z") })).toEqual({ end: "Waiting to start", failed: false });
  });

  it("carries a failed run's reason and its one line onto its row, and onto the reviews it owed", () => {
    const f = facts({
      runs: [run("m1", { status: "FAILED", endReason: "step_limit", endNote: "Stopped at step 65 with 4 stocks unanswered." }), run("c1", { mode: "PRINCIPAL_CHAT" })],
      reads: [{ runId: "m1", list: "read", thesisId: null, ticker: null, codes: [] }, { runId: "m1", list: "work", thesisId: "t1", ticker: "CEG", codes: ["PROTECTIVE_SALE", "STALE_RESEARCH"] }],
    });
    expect(f.runs).toEqual([expect.objectContaining({ id: "m1", type: "Morning", end: "Hit its step limit", failed: true, note: "Stopped at step 65 with 4 stocks unanswered.", seconds: 120 })]);
    // A list saved under a code merged since counts as the one it is now; a code deleted since is not a situation.
    expect(f.looks).toEqual([expect.objectContaining({ ticker: "CEG", by: "Morning run", kind: "Sell", situations: ["possible sell"], outcome: "nothing", runEnd: "Hit its step limit" })]);
    expect(unanswered(f.looks)).toEqual([expect.objectContaining({ ticker: "CEG", mornings: 1, ends: { "Hit its step limit": 1 } })]);
    expect(f.reads).toEqual({ morningRuns: 0, read: 1 });
  });
});

describe("what a fire led to", () => {
  const flagged = upd("f1", { type: "TRIGGER_FIRED", runId: null, triggerId: "s1", triggerAction: "REVIEW", summary: "Review 60 days after the buy", at: at("2026-12-01T14:30:00Z") });

  it("answers a fire flagged for review with its analyst's next morning run, where no saved list names the stock", () => {
    const f = facts({ updates: [flagged, upd("u1", {})] });
    expect(f.fires).toEqual([expect.objectContaining({ onFire: "Flag for Review", action: "Review", level: "Stock", looked: true, outcome: "note", analyst: "Compounder" })]);
  });

  it("leaves one with no morning run after it pending, and one the morning run wrote nothing on not looked at", () => {
    expect(facts({ updates: [{ ...flagged, at: at("2026-12-01T16:00:00Z") }] }).fires[0]).toMatchObject({ looked: false, outcome: "pending" });
    expect(facts({ updates: [flagged] }).fires[0]).toMatchObject({ looked: false, outcome: "nothing" });
  });

  it("takes the first run to write on the stock after a flagged fire: a trigger run that day, before the stock's morning run", () => {
    const f = facts({
      // The stock's analyst doesn't run that morning. A trigger run changes the stock's triggers that afternoon; the next morning's run writes nothing on it.
      runs: [
        run("r1", { mode: "INTRADAY_TACTICAL", thesisId: "t1", action: "REVIEW", createdAt: at("2026-12-01T19:50:00Z"), completedAt: at("2026-12-01T19:52:00Z") }),
        run("m2", { createdAt: at("2026-12-02T15:00:00Z"), completedAt: at("2026-12-02T15:02:00Z") }),
      ],
      reads: [{ runId: "m2", list: "quiet", thesisId: "t1", ticker: "CEG", codes: [] }],
      updates: [flagged, upd("u1", { runId: "r1", type: "UPDATED", keys: ["triggerOps"], realOps: true, at: at("2026-12-01T19:51:00Z") })],
    });
    expect(f.fires).toEqual([expect.objectContaining({ onFire: "Flag for Review", looked: true, outcome: "plan" })]);
  });

  it("follows a stock that moved to another analyst: the morning run that had it on its list answers", () => {
    const f = facts({
      analysts: [{ id: "a1", name: "Compounder" }, { id: "a2", name: "Tech Leaders" }],
      // The stock is with a2 now. When it fired it was on a1's list; a2's run that morning started first and never had it.
      theses: [{ id: "t1", ticker: "MU", status: "HOLDING", analystId: "a2", triggerIds: ["s1"], inheritedIds: [] }],
      runs: [run("m9", { analystId: "a2" }), run("m1", { createdAt: at("2026-12-01T15:00:05Z") })],
      reads: [{ runId: "m1", list: "work", thesisId: "t1", ticker: "MU", codes: ["REVIEW_DUE"] }],
      updates: [flagged, upd("u1", {})],
    });
    expect(f.fires).toEqual([expect.objectContaining({ analyst: "Tech Leaders", looked: true, outcome: "note" })]);
  });

  it("stops at the stock's next morning run, and never counts a run about another stock or the account's own", () => {
    const f = facts({
      theses: [...raw({}).theses, { id: "t2", ticker: "GEV", status: "HOLDING", analystId: "a1", triggerIds: [], inheritedIds: [] }],
      runs: [
        run("r2", { mode: "INTRADAY_TACTICAL", thesisId: "t2", action: "EXIT", createdAt: at("2026-12-01T14:40:00Z"), completedAt: at("2026-12-01T14:42:00Z") }),
        run("mr", { mode: "MARKET_REVIEWER", analystId: null, createdAt: at("2026-12-01T14:50:00Z"), completedAt: at("2026-12-01T14:51:00Z") }),
        run("m1"),
        run("r1", { mode: "INTRADAY_TACTICAL", thesisId: "t1", action: "REVIEW", createdAt: at("2026-12-02T19:50:00Z"), completedAt: at("2026-12-02T19:52:00Z") }),
      ],
      reads: [{ runId: "m1", list: "work", thesisId: "t1", ticker: "CEG", codes: ["REVIEW_DUE"] }],
      // The owner sold the stock by hand while the other stock's run was going: not that run's order. The Market
      // Reviewer's news note is not an analyst's answer. The morning run that listed the stock wrote nothing on it,
      // and the trigger run a day later comes after it.
      orders: [{ id: "o1", thesisId: "t1", symbol: "CEG", intent: "CLOSE", status: "FILLED", createdAt: at("2026-12-01T14:41:00Z"), proposed: false }],
      updates: [flagged, upd("u0", { runId: "mr", at: at("2026-12-01T14:50:30Z") }), upd("u1", { runId: "r1", at: at("2026-12-02T19:51:00Z") })],
    });
    expect(f.fires).toEqual([expect.objectContaining({ ticker: "CEG", looked: false, outcome: "nothing", orders: [] })]);
  });

  it("counts a fire with its own run as looked at, and names a watch a sale line stopped", () => {
    const f = facts({
      runs: [run("m1"), run("r1", { mode: "INTRADAY_TACTICAL", thesisId: "t1", action: "EXIT" }), run("r2", { mode: "INTRADAY_TACTICAL", thesisId: "t1", action: "EXIT", auto: true })],
      updates: [
        upd("f1", { type: "TRIGGER_FIRED", runId: "r1", triggerId: "an1", triggerAction: "EXIT", summary: "Sell if below 8% from our entry" }),
        upd("f2", { type: "TRIGGER_FIRED", runId: "r2", triggerId: "ac1", triggerAction: "EXIT", summary: "Sell if below $300" }),
        upd("f3", { type: "TRIGGER_FIRED", runId: null, triggerId: "s1", triggerAction: "STOP_WATCHING", summary: "Stop watching if below $74.15", at: at("2026-12-01T16:00:00Z") }),
      ],
    });
    expect(f.fires.map((x) => [x.action, x.onFire, x.level, x.looked, x.outcome])).toEqual([
      ["Sell", "Send to Agent", "Analyst", true, "nothing"], ["Sell", "Auto", "Account", true, "nothing"], ["Stop watching", "Stopped watching", "Stock", false, "pending"],
    ]);
    expect(f.looks.map((l) => [l.by, l.kind, l.situations])).toEqual([["Trigger run", "Sell", ["possible sell"]], ["Trigger run", "Sell", ["possible sell"]]]);
  });

  it("names what a morning review was about from its situations", () => {
    expect(lookKind(["REVIEW_DUE", "SALE_FIRED"])).toBe("Sell");
    expect(lookKind(["BUY_FIRED"])).toBe("Buy");
    expect(lookKind(["ADD_FIRED", "REVIEW_DUE"])).toBe("Add");
    expect(lookKind([])).toBe("Review");
  });
});

describe("proposals and refusals", () => {
  const order = (id: string, over: Partial<OrderRow> = {}): OrderRow => ({
    id, thesisId: "t1", symbol: "CEG", intent: "CLOSE", status: "EXPIRED", createdAt: at("2026-12-01T15:01:00Z"), proposed: true, ...over,
  });

  it("says how each proposal stands, and tells the owner's no from the broker's", () => {
    expect(["FILLED", "EXPIRED", "WITHDRAWN", "AWAITING_APPROVAL", "PENDING", "CANCELLED"].map((status) => proposalEnd({ status, proposed: true }))).toEqual([
      "Filled", "Expired", "Withdrawn", "Waiting", "Sent", "Cancelled",
    ]);
    expect(proposalEnd({ status: "REJECTED", proposed: true })).toBe("Declined");
    expect(proposalEnd({ status: "REJECTED", proposed: false })).toBe("Refused by the broker");
  });

  it("says where a proposal came from: a trigger's run, a morning run, or neither", () => {
    const f = facts({
      runs: [run("m1"), run("r1", { mode: "INTRADAY_TACTICAL", thesisId: "t2", action: "ENTER", createdAt: at("2026-12-02T15:00:00Z"), completedAt: at("2026-12-02T15:01:00Z") })],
      theses: [
        { id: "t1", ticker: "CEG", status: "HOLDING", analystId: "a1", triggerIds: [], inheritedIds: [] }, { id: "t2", ticker: "MU", status: "WATCHING", analystId: "a1", triggerIds: ["b1"], inheritedIds: [] },
        { id: "t3", ticker: "IOT", status: "HOLDING", analystId: null, triggerIds: [], inheritedIds: [] },
      ],
      reads: [{ runId: "m1", list: "work", thesisId: "t1", ticker: "CEG", codes: ["REVIEW_DUE"] }],
      updates: [upd("f1", { type: "TRIGGER_FIRED", thesisId: "t2", runId: "r1", triggerId: "b1", triggerAction: "ENTER", summary: "Buy if above $700", at: at("2026-12-02T15:00:00Z") })],
      orders: [
        order("o1", { intent: "PARTIAL_CLOSE" }), order("o2", { thesisId: "t2", symbol: "MU", intent: "OPEN", status: "FILLED", createdAt: at("2026-12-02T15:00:30Z") }),
        order("o3", { thesisId: "t3", symbol: "IOT", status: "REJECTED", proposed: false, createdAt: at("2026-12-03T18:00:00Z") }),
      ],
    });
    expect(f.proposals.map((p) => [p.ticker, p.kind, p.end, p.from, p.proposed, p.analyst])).toEqual([
      ["CEG", "Trim", "Expired", "Morning run", true, "Compounder"], ["MU", "Buy", "Filled", "Trigger", true, "Compounder"],
      ["IOT", "Sell", "Refused by the broker", "Other", false, "Account"],
    ]);
  });

  it("names a refusal by its code, or by its summary without the stock and the count", () => {
    const reason = (gateCode: string | null, summary: string) => refusalReason({ gateCode, summary });
    expect(reason("__exception__", "place_trade threw")).toEqual({ reason: "The tool threw an error", thrown: true });
    expect(reason("review_not_ended", "Nothing written on $ACN.")).toEqual({ reason: "review not ended", thrown: false });
    expect(reason(null, "Trade blocked: $CRWD — the sale breaks its playbook's rule").reason).toBe("the sale breaks its playbook's rule");
    expect(reason("complete_run refused: your read listed this stock as work.", "complete_run refused: 6 listed stocks unanswered").reason).toBe("listed stock unanswered");
    expect(reason(null, "").reason).toBe("No reason given");
    expect(reason(null, `Refused: ${"a long sentence ".repeat(8)}`).reason).toHaveLength(68);
  });

  it("makes a row for every tool's refusal, answered or still open", () => {
    const gate = (id: string, over: Partial<GateRow> = {}): GateRow => ({
      id, runId: "m1", thesisId: "t1", ticker: "ceg", tool: "write_note", gateCode: "review_not_ended", summary: "Nothing written on $CEG.",
      at: at("2026-12-01T15:01:00Z"), resolvedAt: null, analystId: "a1", ...over,
    });
    const f = facts({ gates: [gate("g1"), gate("g2", { tool: "place_trade", gateCode: "__exception__", ticker: null, resolvedAt: at("2026-12-01T15:01:30Z"), analystId: null })] });
    expect(f.refusals).toEqual([
      expect.objectContaining({ tool: "write_note", reason: "review not ended", thrown: false, runType: "Morning", analyst: "Compounder", ticker: "CEG", answered: false }),
      expect.objectContaining({ tool: "place_trade", reason: "The tool threw an error", thrown: true, analyst: "Compounder", ticker: "CEG", answered: true }),
    ]);
  });
});

describe("a closed trade's row", () => {
  it("carries the trade's result and everything it can be grouped by", () => {
    const t = toTradeFact({
      id: "p1", symbol: "CEG", thesisId: "t1", analystId: "a1", analyst: "Compounder", setupId: null, environment: "LIVE", direction: "LONG",
      entry: 100, initialStop: 92, close: 112, peak: 120, openedAt: at("2026-10-01T15:00:00Z"), closedAt: at("2026-10-21T02:00:00Z"), realizedPnl: 240, quantity: 20, outcome: "WIN", closeReason: "TARGET",
    });
    expect(t).toEqual({
      id: "p1", symbol: "CEG", thesisId: "t1", analystId: "a1", analyst: "Compounder", playbook: "none", closedOn: "2026-10-20", endedBy: t.endedBy,
      sector: "Not classified", industry: "Not classified",
      gainPct: 12, bestPct: 20, giveBackPts: 8, r: 1.5, days: 19, realizedPnl: 240, outcome: "WIN",
    });
    expect(t.endedBy).toBe("Target");
  });

  it("is grouped by the stock's saved GICS sector and industry (expert review 1.14-7)", () => {
    const place = gicsPlace("55105020")!;
    const t = toTradeFact(
      { symbol: "ceg", analyst: "Compounder", setupId: null, environment: "LIVE", direction: "LONG", entry: 100, initialStop: null, close: 112, peak: null, openedAt: at("2026-10-01T15:00:00Z"), closedAt: at("2026-10-21T02:00:00Z") },
      new Map([["CEG", { place, setBy: "AGENT" as const }]]),
    );
    expect([t.sector, t.industry]).toEqual(["Utilities", "Independent Power and Renewable Electricity Producers"]);
  });

  it("measures a short the other way round, and never calls a best gain negative", () => {
    const short = { direction: "SHORT", entry: 100, close: 90, peak: 104, realizedPnl: 500, quantity: 50 };
    expect(gainPct(short as never)).toBe(10);
    // Trimmed: bought 20 at $100 ($2,000), +$300 over its sales, 10 shares at the close: +15%, not +30%.
    expect(gainPct({ entry: 100, realizedPnl: 300, quantity: 10, cost: 2000 } as never)).toBe(15);
    expect(peakGainPct(short as never)).toBe(0);
    expect(peakGainPct({ direction: "LONG", entry: 100, close: 90, peak: null } as never)).toBeNull();
  });

  it("names how a trade ended from its close reason", () => {
    expect([reasonName("STOP"), reasonName("THESIS_INVALIDATED"), reasonName(null)]).toEqual(["Stop", "Thesis invalidated", "Unknown"]);
  });
});
