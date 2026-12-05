/**
 * Stop when buying prices its floor off the price paid, at the fill, never off
 * the proposal's price, which can be a day old, nor the price at the approval:
 * the stock moves onto Holding at the fill (expert review 1.13-5), so an order
 * that works unfilled arms nothing. Through the approval (approveProposal) and
 * the fill job (reconcile-orders).
 *
 * IOT (PEAD Specialist), order cmv9m90hs000b06l3xlg7n6ov, 2026-10-15:
 * proposed at $42.21; approved 11:16:03 ET, when the last trade was $42.755;
 * 300 shares filled at $42.695. The ticket's floor $39.80, target $47. Stop
 * when buying on at 6%, as the account has it now. Only the database and the
 * broker are doubled.
 */

import { prismaDouble, thesisRow, agentConfigRow, accountRow, positionRow, REPLAY_ANALYST_ID, REPLAY_USER_ID, type PrismaDouble, triggerSentences } from "@/lib/replay";
import type { Trigger } from "@/lib/agent/triggers/types";

let db: PrismaDouble;
let quote = 42.755;
jest.mock("@/lib/prisma", () => ({
  get prisma() {
    return db;
  },
}));
jest.mock("@/lib/alpaca", () => ({
  getLatestPrice: async () => quote,
  // The account's cash: Use margin is off, so the approval checks the buy against it (lib/trading/margin.ts).
  getAccount: async () => ({ cash: "1000000" }),
  placeMarketOrder: async () => ({ id: "alpaca_order_IOT", status: "accepted" }),
  closePositionPartial: async () => null,
  getOrder: jest.fn(),
  getOrderByClientOrderId: jest.fn(),
}));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => undefined }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: jest.fn() } }));

import { approveProposal } from "./execute";
import { __test__ as reconcile } from "@/lib/inngest/functions/reconcile-orders";

const PROPOSED = 42.21;
const PAID = 42.695;
const REVIEW_7D = { id: "8fc79e5c-3682-48de-a0d9-03acce291d71", action: "REVIEW", source: "DEFAULT", fireMode: "NEXT_MORNING", predicate: { value: 7, watch: "repeat" }, rationale: "Look at this every 7 days, counting from the last real review."};

async function buy(opts: { at?: number; setting?: { on: boolean; pct: number }; floor?: Record<string, unknown>; stop?: number } = {}) {
  quote = opts.at ?? 42.755;
  const setting = opts.setting ?? { on: true, pct: 6 };
  const position = positionRow({ id: "cmv9m90g0000a06l3zv45o24s", symbol: "IOT", status: "PENDING_APPROVAL", environment: "LIVE", quantity: 300, avgCost: PROPOSED, targetPrice: 47 });
  db = prismaDouble({
    account: [accountRow({ autoStopOnBuy: setting.on, autoStopPct: setting.pct, setupOverrides: {} })],
    agentConfig: [agentConfigRow({ name: "PEAD Specialist", autoStopOnBuy: null, autoStopPct: null })],
    thesis: [thesisRow({ id: "thesis_IOT", ticker: "IOT", status: "WATCHING", direction: "LONG", horizon: "TARGET", setupId: "NONE", triggers: opts.floor ? [REVIEW_7D, opts.floor] : [REVIEW_7D] })],
    position: [position],
    // The double joins nothing: the order carries its position inline, as the approval reads it.
    order: [{ id: "cmv9m90hs000b06l3xlg7n6ov", positionId: position.id, userId: REPLAY_USER_ID, environment: "LIVE", symbol: "IOT", side: "BUY", orderType: "MARKET", quantity: 300, status: "AWAITING_APPROVAL", intent: "OPEN", floor: opts.stop ?? 39.8, idempotencyKey: "idem-IOT-1015", expiresAt: new Date(Date.now() + 3_600_000), position }],
  });
  await approveProposal("cmv9m90hs000b06l3xlg7n6ov", REPLAY_USER_ID);
  const approved = { floors: floors(), status: thesis().status };
  const order = (db.store.order as Array<Record<string, unknown>>)[0];
  await reconcile.applyFillByIntent(order as never, PAID, 300, new Date("2026-10-15T15:16:03Z"));
  return approved;
}

const thesis = () => (db.store.thesis as Array<Record<string, unknown>>)[0];
const position = () => (db.store.position as Array<Record<string, unknown>>)[0];
const floors = () => (thesis().triggers as Trigger[]).filter((t) => t.action === "EXIT").map((t) => ({ value: (t.predicate as { value: number }).value, fireMode: t.fireMode, source: t.source }));
const fillLine = () => (db.store.thesisUpdate as Array<{ summary: string; rationale: string; fieldChanges: { triggerOps?: { to: Array<{ text: string }> } } }>).find((u) => u.summary.startsWith("IOT stop when buying moved under what was paid"));

describe("IOT 2026-10-15, stop when buying on at 6%", () => {
  it("the approval arms nothing while the order works; the fill puts the floor 6% under the $42.695 paid, not the proposal's $42.21 or the $42.755 at the approval", async () => {
    const approved = await buy();
    expect(approved).toEqual({ floors: [], status: "WATCHING" });
    // The proposal's price would have put it at $39.68, the approval's at $40.19.
    expect(floors()).toEqual([{ value: 40.13, fireMode: "DO_IT", source: "PRINCIPAL" }]);
    expect(thesis()).toMatchObject({ status: "HOLDING" });
    expect(triggerSentences(thesis())).toContain("Sell if below $40.13");
    expect(position()).toMatchObject({ avgCost: PAID });
    // The floor is the trigger; the position keeps no copy (g-floor-copy).
    expect(position()).not.toHaveProperty("stopLoss");
    // Priced once, at the fill: nothing to move afterwards.
    expect(fillLine()).toBeUndefined();
  });

  it("made up, to show the gap: approved after it fell to $38 with a $35 ticket stop, the floor is 6% under what was paid, not under the price at the approval", async () => {
    // The ticket's stop is under the line, so the line is the floor (a closer ticket stop stays where it is, expert review 1.12-1).
    const approved = await buy({ at: 38, stop: 35 });
    expect(approved).toEqual({ floors: [], status: "WATCHING" });
    expect(floors()).toEqual([{ value: 40.13, fireMode: "DO_IT", source: "PRINCIPAL" }]);
  });

  it("an owner's floor above the line, which the proposal named as its stop, is left as it is at the approval and at the fill", async () => {
    const mine = { id: "owner_floor", action: "EXIT", source: "PRINCIPAL", fireMode: "ASK_NOW", predicate: { watch: "price", is: "below", value: 41.5 }, rationale: "Sell if below $41.50. You set this."};
    await buy({ floor: mine, stop: 41.5 });
    expect(floors()).toEqual([{ value: 41.5, fireMode: "ASK_NOW", source: "PRINCIPAL" }]);
    expect(fillLine()?.fieldChanges.triggerOps).toBeUndefined();
  });

  it("off: the fill moves nothing; the ticket's $39.80 stays", async () => {
    await buy({ setting: { on: false, pct: 6 } });
    expect(floors().map((f) => f.value)).toEqual([39.8]);
    expect(fillLine()?.fieldChanges.triggerOps).toBeUndefined();
  });
});
