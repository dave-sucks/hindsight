/**
 * The Performance page's rows: a run's ending, a fire's action and measure, a
 * refusal's reason, a proposal's answer and its score, a closed trade's result.
 * The fires, runs and refusals are three days of real ones (2026-12-02 to
 * 2026-12-04, cut to five stocks), as the queries return them.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { readFileSync } from "fs";
import { join } from "path";
import { gicsPlace } from "@/lib/universe/gics";
import { COMPLETED, NO_REASON } from "./agent-work-terms";
import type { OrderRow } from "./decisions";
import { buildProposals, fireAction, measureLabel, refusalReason, runEndOf, toFireFact, toRefusalFact, toRunFact, toTradeFact, type FireRow, type GateRow, type RunRow } from "./facts";
import { gainPct, reasonName } from "./setup-scorecard";
import { runStats, tally } from "./slice";

const FIXTURE = join(__dirname, "__fixtures__", "facts-rows-2026-12-04.json");
const DATES = new Set(["at", "createdAt", "completedAt", "startedAt"]);
const real = JSON.parse(readFileSync(FIXTURE, "utf8"), (k, v) => (DATES.has(k) && typeof v === "string" ? new Date(v) : v)) as {
  analysts: Array<{ id: string; name: string }>; runs: RunRow[]; fires: FireRow[]; gates: GateRow[];
};
const at = (iso: string) => new Date(iso);
const now = at("2026-12-04T21:30:00Z");
const names = [{ id: "a1", name: "Compounder" }];

describe("three days of real rows", () => {
  it("names each run by its kind and its analyst, with how long it took", () => {
    const runs = real.runs.map((r) => toRunFact(r, real.analysts, now));
    expect(tally(runs, (r) => r.type)).toEqual({ Trigger: 11, Morning: 10, "Portfolio Digest": 6, "Market Reviewer": 5, Writer: 2, "Portfolio Manager": 2, "After the buy": 1 });
    expect(tally(runs, (r) => r.analyst).Account).toBe(13); // the account's own runs: the reviewer, the digest, the manager
    expect(runStats(runs)).toMatchObject({ runs: 37, failed: 0, completedPct: 100, typicalSeconds: 34 });
    expect(runs.every((r) => r.tokens != null)).toBe(true);
  });

  it("names each fire's action", () => {
    expect(tally(real.fires.map((f) => toFireFact(f, real.analysts)), (f) => f.action)).toEqual({ Review: 11, Sell: 3, Buy: 2 });
  });

  it("names each refusal's tool, reason and run", () => {
    const refusals = real.gates.map((g) => toRefusalFact(g, real.analysts));
    expect(tally(refusals, (r) => r.tool)).toEqual({ edit_triggers: 7, complete_run: 3, place_trade: 1 });
    expect(tally(refusals, (r) => r.reason)).toEqual({ "trigger op refused": 7, "listed stock unanswered": 3, "no playbook": 1 });
    expect(tally(refusals, (r) => r.runType)).toEqual({ Writer: 6, Morning: 3, Trigger: 2 });
  });
});

describe("how a run ended", () => {
  const ended = (over: Partial<RunRow>) => runEndOf({ status: "COMPLETE", createdAt: at("2026-12-01T15:00:00Z"), startedAt: at("2026-12-01T15:00:00Z"), endReason: null, ...over }, now);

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
});

describe("reading a fire", () => {
  it("takes the action and the measure from the rule on the line, else from its sentence", () => {
    expect(fireAction({ triggerAction: null, summary: "Sell if below $236" })).toBe("EXIT");
    expect(fireAction({ triggerAction: null, summary: "MU plan set down — it closed below the floor" })).toBe("EXIT");
    expect(fireAction({ triggerAction: null, summary: "Buy if above $409 · only on the close" })).toBe("ENTER");
    expect(measureLabel({ watch: "move", is: "below", value: 6, variable: "peak" }, null)).toBe("Give-back off the high");
    expect(measureLabel({ watch: "price", is: "below", variable: "sma200" }, null)).toBe("Price vs an average");
    expect(measureLabel({ watch: "price", is: "below", value: 236 }, null)).toBe("Price vs a set price");
    expect(measureLabel(null, "Sell if down 12% from the high since we bought")).toBe("Give-back off the high");
  });
});

it("names a refusal by its code, or by its summary without the stock and the count", () => {
  const reason = (gateCode: string | null, summary: string) => refusalReason({ gateCode, summary });
  expect(reason("__exception__", "place_trade threw")).toBe("The tool threw an error");
  expect(reason("review_not_ended", "Nothing written on $ACN.")).toBe("review not ended");
  expect(reason(null, "Trade blocked: $CRWD — the sale breaks its playbook's rule")).toBe("the sale breaks its playbook's rule");
  expect(reason("complete_run refused: your read listed this stock as work.", "complete_run refused: 6 listed stocks unanswered")).toBe("listed stock unanswered");
  expect(reason(null, "")).toBe("No reason given");
  expect(reason(null, `Refused: ${"a long sentence ".repeat(8)}`)).toHaveLength(68);
});

describe("proposals", () => {
  const order = (id: string, over: Partial<OrderRow> = {}): OrderRow => ({
    id, thesisId: "t1", symbol: "ceg", intent: "CLOSE", status: "EXPIRED", createdAt: at("2026-11-02T14:00:00Z"), answeredAt: null, proposed: true, byOwner: false, byRule: false, analystId: "a1", runId: null, ...over,
  });
  // The first five weekdays after Nov 2 2026.
  const bars = (close: number) => ["02", "03", "04", "05", "06"].map((d) => ({ date: `2026-11-${d}`, open: 100, close }));
  const read = (orders: OrderRow[]) => buildProposals(orders, names, { byTicker: new Map([["CEG", bars(110)]]), spy: bars(100) });

  it("says how each stands, and leaves out an order that never was one", () => {
    const states = ["FILLED", "EXPIRED", "WITHDRAWN", "REJECTED", "AWAITING_APPROVAL", "PENDING", "CANCELLED"];
    expect(read(states.map((status) => order(status, { status }))).map((p) => p.end)).toEqual(["Filled", "Expired", "Withdrawn", "Declined", "Waiting", "Sent", "Cancelled"]);
    expect(read([order("o1", { proposed: false })])).toEqual([]);
    expect(read([order("o1", { intent: "PARTIAL_CLOSE" })])[0]).toMatchObject({ ticker: "CEG", action: "Trim", analyst: "Compounder", date: "2026-11-02" });
  });

  it("scores the same proposal made again once, from its first", () => {
    const next = (id: string, minutes: number, over: Partial<OrderRow> = {}) => order(id, { createdAt: new Date(+at("2026-11-02T14:00:00Z") + minutes * 60_000), ...over });
    const rows = read([next("o3", 20, { status: "FILLED" }), next("o2", 10), next("o1", 0), next("o4", 25, { analystId: "a2" })]);
    expect(rows.map((p) => [p.id, p.after[0]])).toEqual([["o1", 0.1], ["o2", null], ["o3", 0.1], ["o4", 0.1]]);
  });
});

describe("a closed trade's row", () => {
  it("carries the trade's result and everything it can be grouped by", () => {
    expect(toTradeFact({
      id: "p1", symbol: "CEG", thesisId: "t1", analystId: "a1", analyst: "Compounder", setupId: null, environment: "LIVE", direction: "LONG",
      entry: 100, initialStop: 92, close: 112, peak: 120, openedAt: at("2026-10-01T15:00:00Z"), closedAt: at("2026-10-21T02:00:00Z"), realizedPnl: 240, quantity: 20, outcome: "WIN", closeReason: "TARGET",
    }, new Map([["CEG", { place: gicsPlace("55105020")!, setBy: "AGENT" as const }]]))).toEqual({
      id: "p1", date: "2026-10-20", ticker: "CEG", thesisId: "t1", analystId: "a1", analyst: "Compounder", playbook: "none", endedBy: "Target", sector: "Utilities",
      gainPct: 12, realizedPnl: 240, outcome: "WIN",
    });
  });

  it("measures a short the other way round", () => {
    expect(gainPct({ direction: "SHORT", entry: 100, close: 90, peak: 104, realizedPnl: 500, quantity: 50 } as never)).toBe(10);
    // Trimmed: bought 20 at $100 ($2,000), +$300 over its sales, 10 shares at the close: +15%, not +30%.
    expect(gainPct({ entry: 100, realizedPnl: 300, quantity: 10, cost: 2000 } as never)).toBe(15);
  });

  it("names how a trade ended from its close reason", () => {
    expect([reasonName("STOP"), reasonName("THESIS_INVALIDATED"), reasonName(null)]).toEqual(["Stop", "Thesis invalidated", "Unknown"]);
  });
});
