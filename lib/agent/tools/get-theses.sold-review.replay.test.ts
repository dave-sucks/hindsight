/**
 * get-theses.sold-review.replay.test.ts — a stock just sold reaches the run once, in the one list (DAV-240, ER-150).
 *
 * A sale retires its thesis; until a run answers it, the stock is in the "just sold" situation at its retired status.
 * A read of that situation finds it, a block like any other: Status sold, the day it was sold and the move since,
 * the sale and who sold it in its Position, the catalyst on its row, and what the situation asks once above. A read
 * of the book's held and watched stocks leaves it out. What counts as a run's answer to a sale is sold-review.ts's
 * (`saleAnswered`, sold-review.test.ts). Stand-in stock and numbers.
 *
 * Through the real get_theses execute and its real model-output hook.
 */
import { openingOrderRow, positionRow, replayTool, thesisRow, thesisUpdateRow, REPLAY_ANALYST_ID, REPLAY_USER_ID } from "@/lib/replay";
import { saleAnswered } from "@/lib/agent/sold-review";

const NOW = new Date("2026-12-09T22:00:00Z");
const SOLD_AT = new Date("2026-12-09T02:00:00Z");
const CATALYST = new Date("2027-02-03T00:00:00Z");
const day = (date: string, close: number, ticker: string) => ({ id: `${ticker}_${date}`, ticker, date, open: close, close, high: close, low: close, volume: 1_000_000 });

function seed(updates: unknown[] = []) {
  const sold = positionRow({ id: "pos_sss", symbol: "SSS", status: "CLOSED", quantity: 450, initialQty: 450, avgCost: 14.3499, closePrice: 16.9232, realizedPnl: 1157.94, openedAt: new Date("2026-10-01T14:00:00Z"), closedAt: SOLD_AT, closeReason: "STOP", closeSource: "price_monitor" });
  return {
    thesis: [
      thesisRow({ id: "t_sss", ticker: "SSS", status: "RETIRED", retiredReason: "SOLD", closedAt: SOLD_AT, closeReason: "STOP", catalystDate: CATALYST, updates }),
      thesisRow({ id: "t_ccc", ticker: "CCC", status: "WATCHING" }),
    ],
    thesisUpdate: [
      thesisUpdateRow({ id: "u_sss", thesisId: "t_sss", type: "STATUS_CHANGE", timestamp: SOLD_AT, rationale: "The floor sold it.", fieldChanges: { status: { from: "HOLDING", to: "RETIRED" }, retiredReason: { to: "SOLD" } } }),
    ],
    position: [sold],
    order: [openingOrderRow(sold, "t_sss")],
    dailyPrice: [day("2026-12-08", 16.9, "SSS"), day("2026-12-09", 17.5, "SSS"), day("2026-12-08", 600, "SPY"), day("2026-12-09", 606, "SPY")],
  };
}

/** What the read's own answer check was given and said, each call. */
const seen: Array<{ closedAt: unknown; updates: number; answered: boolean }> = [];

async function read(args: Record<string, unknown>, updates: unknown[] = []) {
  seen.length = 0;
  jest.useFakeTimers({ now: NOW, doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  try {
    const { result, crashed, db } = await replayTool("get-theses", "getTheses", { seed: seed(updates) as never, args, ctx: { userId: REPLAY_USER_ID, analystId: REPLAY_ANALYST_ID, runMode: "MORNING_PLAN" }, quotes: {}, mocks: { "@/lib/agent/sold-review": () => {
      const real = jest.requireActual("@/lib/agent/sold-review") as typeof import("@/lib/agent/sold-review");
      return { ...real, saleAnswered: (closedAt: Date | null, rows: Parameters<typeof real.saleAnswered>[1]) => {
        const answered = real.saleAnswered(closedAt, rows);
        seen.push({ closedAt, updates: rows.length, answered });
        return answered;
      } };
    } } });
    if (crashed) throw new Error(`get_theses crashed: ${JSON.stringify(result).slice(0, 1500)}`);
    const { thesesForModel } = await import("@/lib/agent/tools/get-theses");
    const { thesesText } = await import("@/lib/agent/theses-text");
    const data = result.data as Record<string, unknown>;
    return { db, data, text: thesesText((result as { summary?: string }).summary, thesesForModel(data, args as never)) };
  } finally {
    jest.useRealTimers();
  }
}

describe("a stock just sold, in the one list", () => {
  it("a read of the just sold situation finds it at its retired status, one block with the sale and who sold it", async () => {
    const { data, text } = await read({ situation: ["just sold"], detail: "row" });
    expect(text).toContain("\n### SSS\n");
    expect(text).toMatch(/^Status: sold$/m);
    expect(text).toMatch(/^Situation: Just sold$/m);
    expect(text).toMatch(/^Position: sold 450 sh Dec 8 at \$16\.92, made \+\$1,158 \(\+17\.9%\); its floor sold it$/m);
    // What the situation asks, once above the blocks.
    expect(text).toContain("What each situation asks:");
    expect(text).toMatch(/\nJust sold: /);
    // The live watch in no situation is not in it, and there is no second list.
    expect(text).not.toContain("### CCC");
    expect(data.sold_to_review).toBeUndefined();
  });

  it("a read of the held and watched stocks leaves it out", async () => {
    const { data, text } = await read({});
    expect(text).not.toMatch(/^SSS \| /m);
    expect(data.sold_to_review).toBeUndefined();
  });

  it("a sale a run has answered is no longer in the situation", async () => {
    const answer = { type: "UPDATED", timestamp: new Date(SOLD_AT.getTime() + 3_600_000), fieldChanges: { note: "Keep watching for the February decision." }, run: { parameters: { runMode: "MORNING_PLAN" } } };
    // Every filter the double runs over the stock's Activity list, and what it kept.
    const reads: number[] = [];
    const activity = new Proxy([answer], {
      get(target, key, receiver) {
        if (key === "filter") return (f: (x: unknown, i: number, a: unknown[]) => boolean) => { const kept = target.filter(f); reads.push(kept.length); return kept; };
        return Reflect.get(target, key, receiver);
      },
    });
    const { db, text } = await read({ situation: ["just sold"], detail: "row" }, activity as unknown as unknown[]);
    // The scan's own query on the same rows: the answer comes back, and it counts.
    const thesis = (db as unknown as { thesis: { findMany: (a: unknown) => Promise<Array<{ closedAt: Date; updates: Array<{ timestamp: Date }> }>> } }).thesis;
    const [row] = await thesis.findMany({ where: { id: "t_sss" }, select: { closedAt: true, updates: { where: { type: { in: ["UPDATED", "REVIEWED", "STATUS_CHANGED"] } }, orderBy: { timestamp: "desc" }, take: 5, select: { timestamp: true, fieldChanges: true, run: { select: { parameters: true } } } } } });
    expect(row.updates).toHaveLength(1);
    expect(saleAnswered(row.closedAt, row.updates)).toBe(true);
    // And the read's own check was given the same answer.
    expect({ seen, reads }).toEqual({ seen: [{ closedAt: SOLD_AT, updates: 1, answered: true }], reads: [1, 1] });
    expect(text).not.toContain("### SSS");
  });

  it("a read that asked for other statuses only leaves it out", async () => {
    const { text } = await read({ situation: ["just sold"], status: ["WATCHING"], detail: "row" });
    expect(text).not.toContain("### SSS");
  });
});
