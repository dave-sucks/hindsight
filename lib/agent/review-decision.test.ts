/**
 * What a review decided (lib/agent/review-decision.ts): the mapping, and the
 * save when a run completes, through the real endRun. Shaped on Dec 2026
 * runs: ICE's buy refused and never landed (Dec 17), CRWD's refused and then
 * placed (Dec 10), and stops, which take a reason and no verdict.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { prismaDouble } from "@/lib/replay";
import { decisionOf, type ReviewFacts } from "./review-decision";

const facts = (over: Partial<ReviewFacts>): ReviewFacts => ({ status: "WATCHING", ended: null, traded: null, refused: null, waiting: false, ...over });
const REFUSED = { decision: "BUY" as const, reason: "No cash for this buy." };

describe("decisionOf", () => {
  it.each([["OPEN", "BUY"], ["ADD", "ADD"], ["PARTIAL_CLOSE", "TRIM"], ["CLOSE", "SELL"]])("a trade it made (%s) is %s", (traded, decision) => {
    expect(decisionOf(facts({ status: "HOLDING", traded }))).toEqual({ decision, refused: null });
  });
  it("ending the watch, or a pass", () => {
    expect(decisionOf(facts({ status: "RETIRED", ended: "STOP_WATCHING" }))).toEqual({ decision: "STOP_WATCHING", refused: null });
    expect(decisionOf(facts({ status: "PASSED", ended: "PASS" }))).toEqual({ decision: "PASS", refused: null });
  });
  it("none of those: Hold on a holding, Keep watching on a watch", () => {
    expect(decisionOf(facts({ status: "HOLDING" }))).toEqual({ decision: "HOLD", refused: null });
    expect(decisionOf(facts({}))).toEqual({ decision: "KEEP_WATCHING", refused: null });
  });
  it("a refused trade is the decision, with the refusal beside it; one that landed after is the trade", () => {
    expect(decisionOf(facts({ refused: REFUSED }))).toEqual({ decision: "BUY", refused: REFUSED.reason });
    expect(decisionOf(facts({ refused: REFUSED, traded: "OPEN" }))).toEqual({ decision: "BUY", refused: null });
  });
  it("a trade another run left waiting adds no new decision", () => {
    expect(decisionOf(facts({ status: "HOLDING", waiting: true }))).toBeNull();
  });
});

const RUN = "run_1";
const AT = new Date("2026-12-22T15:10:00Z");
type Row = Record<string, unknown>;
const thesis = (id: string, status: string): Row => ({ id, ticker: id.toUpperCase(), status });
const line = (thesisId: string, over: Row = {}): Row => ({ id: `u_${thesisId}`, thesisId, runId: RUN, type: "REVIEWED", verdict: "UNCHANGED", fieldChanges: {}, timestamp: AT, ...over });
const order = (thesisId: string, over: Row = {}): Row => ({ id: `o_${thesisId}`, thesisId, runId: RUN, intent: "CLOSE", status: "AWAITING_APPROVAL", proposedAt: AT, createdAt: AT, ...over });
const refusal = (ticker: string, over: Row = {}): Row => ({ id: `g_${ticker}`, runId: RUN, tool: "place_trade", ticker, summary: "Not placed", detail: "No cash for this buy.", resolvedAt: null, createdAt: AT, ...over });

/** Ends the run and returns each line's saved decision. */
async function endWith(seed: Record<string, Row[]>, ending: "COMPLETED" | "failed" = "COMPLETED"): Promise<Record<string, unknown>> {
  const db = prismaDouble({ researchRun: [{ id: RUN, status: "RUNNING" }], ...seed });
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    const { COMPLETED, endRun } = await import("./run-end");
    expect(await endRun(RUN, ending === "failed" ? { failed: "missing_output", note: "No note." } : COMPLETED)).toBe(true);
  });
  jest.dontMock("@/lib/prisma");
  return Object.fromEntries((db.store.thesisUpdate as Row[]).map((u) => [u.id, u.decisionRefused ? [u.decision, u.decisionRefused] : (u.decision ?? null)]));
}

describe("saved when the run ends", () => {
  it("each stock's review gets its own: a sale proposed, a hold, a watch kept, a buy refused", async () => {
    expect(await endWith({
      thesis: [thesis("ceg", "HOLDING"), thesis("mu", "HOLDING"), thesis("nvda", "WATCHING"), thesis("ice", "WATCHING")],
      thesisUpdate: [line("ceg"), line("mu"), line("nvda"), line("ice")],
      order: [order("ceg")],
      gateRejection: [refusal("ICE")],
    })).toEqual({ u_ceg: "SELL", u_mu: "HOLD", u_nvda: "KEEP_WATCHING", u_ice: ["BUY", "No cash for this buy."] });
  });

  it("a refusal the run then answered is the buy it placed", async () => {
    expect(await endWith({
      thesis: [thesis("crwd", "WATCHING")],
      thesisUpdate: [line("crwd")],
      order: [order("crwd", { intent: "OPEN" })],
      gateRejection: [refusal("CRWD", { resolvedAt: AT })],
    })).toEqual({ u_crwd: "BUY" });
  });

  it("a stop takes no verdict, so its own line saves the decision", async () => {
    expect(await endWith({
      thesis: [thesis("zs", "RETIRED")],
      thesisUpdate: [line("zs", { type: "STATUS_CHANGED", verdict: null, fieldChanges: { status: { from: "WATCHING", to: "RETIRED" }, retiredReason: { from: null, to: "DROPPED" } } })],
    })).toEqual({ u_zs: "STOP_WATCHING" });
  });

  it("a sale another run left waiting, and a note with no verdict, save none", async () => {
    expect(await endWith({
      thesis: [thesis("eme", "HOLDING"), thesis("v", "HOLDING")],
      thesisUpdate: [line("eme"), line("v", { verdict: null })],
      order: [order("eme", { runId: "run_other" })],
    })).toEqual({ u_eme: null, u_v: null });
  });

  it("a trade it took back, a move, and an order cancelled before it was a proposal are not its trade", async () => {
    expect(await endWith({
      thesis: [thesis("a", "HOLDING"), thesis("b", "HOLDING"), thesis("c", "WATCHING")],
      thesisUpdate: [line("a"), line("b"), line("c")],
      order: [order("a", { status: "WITHDRAWN" }), order("b", { intent: "MOVE" }), order("c", { intent: "OPEN", status: "CANCELLED", proposedAt: null })],
      runEvent: [{ id: "e", runId: RUN, type: "trade_withdrawn", payload: { orderIds: ["o_a"] } }],
    })).toEqual({ u_a: "HOLD", u_b: "HOLD", u_c: "KEEP_WATCHING" });
  });

  it("a run that did not finish saves none", async () => {
    expect(await endWith({ thesis: [thesis("mu", "HOLDING")], thesisUpdate: [line("mu")] }, "failed")).toEqual({ u_mu: null });
  });
});
