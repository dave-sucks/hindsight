/**
 * The owner's stop, put back under his name (MU, Dec 4): a Holding refresh reworded his "Sell if below $710" and it
 * was marked as the agent's, before an agent could only raise his stop. Put back through the owner's own write path:
 * the same id, price and fire history, his words, his again, and the Activity line the lead wrote for it.
 */
import { prismaDouble, thesisRow, REPLAY_ACCOUNT_ID, REPLAY_USER_ID } from "@/lib/replay";

const FLOOR = "ba421f37-1a10-4fbd-aba8-cafc161c2c6e";
// MU's floor as the 10:35 PM refresh left it (production, read Dec 4).
const taken = {
  id: FLOOR,
  action: "EXIT",
  source: "AGENT",
  fireMode: "ASK_NOW",
  predicate: { is: "below", value: 710, watch: "price" },
  rationale: "Floor at $710 — below here the report comes from behind a larger loss than the case justifies.",
  lastFiredAt: "2026-12-04T15:10:08.563Z",
  falseAtCloseAt: "2026-12-04T21:20:03.595Z",
};
const review = { id: "mu-report", action: "REVIEW", source: "AGENT", fireMode: "NEXT_MORNING", predicate: { watch: "report", is: "after", value: 1 }, rationale: "The Dec. 17 report is the first hard read." };
const LINE = "Your stop, put back under your name: a research refresh had reworded it on Dec 4 and it was marked as the agent's. Same price.";

describe("applyTriggerPutBack — MU's $710", () => {
  it("is his again, in his words, at the same price, with its id and fire history; the Activity line is the one given", async () => {
    const db = prismaDouble({
      thesis: [thesisRow({ id: "mu", ticker: "MU", status: "HOLDING", direction: "LONG", triggers: [review, taken] })],
    });
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: db }));
      jest.doMock("@/lib/actions/finnhub.actions", () => ({ getStockQuote: jest.fn(async () => ({ c: 727.08, t: Math.floor(Date.now() / 1000) })) }));
      const { applyTriggerPutBack } = await import("./thesis-edit");
      await applyTriggerPutBack("mu", FLOOR, { accountId: REPLAY_ACCOUNT_ID, actorUserId: REPLAY_USER_ID }, LINE);
    });
    jest.dontMock("@/lib/prisma");
    jest.dontMock("@/lib/actions/finnhub.actions");
    const triggers = (db.store.thesis[0] as { triggers: Array<Record<string, unknown>> }).triggers;
    expect(triggers).toEqual([review, { ...taken, source: "PRINCIPAL", rationale: "Sell if below $710. You set this." }]);
    const update = (db.store.thesisUpdate as Array<{ summary: string; fieldChanges: { source: unknown } }>).at(-1)!;
    expect(update.summary).toBe(LINE);
    expect(update.fieldChanges.source).toEqual({ from: null, to: "USER" });
  });
});

/**
 * PLTR, Dec 1: an agent raised his "Sell if below $170" to $172.23 and the stop was marked as the agent's. Put back
 * his at $172.23 with the words an agent's raise writes today (`raisedNote`): his words, the number moved, and the
 * raise said as the agent's. Its mode (Auto) stays.
 */
describe("applyTriggerPutBack — PLTR's $172.23, raised by an agent from his $170", () => {
  const STOP = "21976408-e091-49d6-9411-649feba59fdf";
  // PLTR's stop as production holds it (read Dec 5).
  const raised = {
    id: STOP,
    action: "EXIT",
    source: "AGENT",
    fireMode: "DO_IT",
    predicate: { is: "below", value: 172.23, watch: "price" },
    rationale:
      "The old $170 line was written before today's rebound. If the stock gives back this move and loses the 38.2% retracement near $172, it would mean this bounce failed and the next test is lower.",
  };
  const PLTR_LINE = "Your stop, put back under your name: an agent had raised it from $170 to $172.23 on Dec 1 and it was marked as the agent's. Same price.";

  it("is his again at $172.23, on Auto, in the words an agent's raise writes today", async () => {
    const { raisedNote } = await import("@/lib/agent/triggers/ops");
    const words = raisedNote("Sell if below $170. You set this.", 170, 172.23, undefined, "Sell if below $172.23. You set this.");
    expect(words).toBe("Sell if below $172.23. You set this. An agent raised it from $170.");
    const db = prismaDouble({
      thesis: [thesisRow({ id: "pltr", ticker: "PLTR", status: "HOLDING", direction: "LONG", triggers: [raised] })],
    });
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: db }));
      jest.doMock("@/lib/actions/finnhub.actions", () => ({ getStockQuote: jest.fn(async () => ({ c: 180, t: Math.floor(Date.now() / 1000) })) }));
      const { applyTriggerPutBack } = await import("./thesis-edit");
      await applyTriggerPutBack("pltr", STOP, { accountId: REPLAY_ACCOUNT_ID, actorUserId: REPLAY_USER_ID }, PLTR_LINE, words);
    });
    jest.dontMock("@/lib/prisma");
    jest.dontMock("@/lib/actions/finnhub.actions");
    const triggers = (db.store.thesis[0] as { triggers: Array<Record<string, unknown>> }).triggers;
    expect(triggers).toEqual([{ ...raised, source: "PRINCIPAL", rationale: words }]);
    const update = (db.store.thesisUpdate as Array<{ summary: string }>).at(-1)!;
    expect(update.summary).toBe(PLTR_LINE);
  });
});
