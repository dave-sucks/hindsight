/**
 * A sold stock back on watch takes its Sell lines off in the same step, so
 * "Sell if exists only on a holding" is true in the data, not only in the
 * ladder that reads it (2026-11-16).
 *
 * ANET, as production stores it on 2026-11-16 (read-only): sold 2026-09-01
 * on a stop, RETIRED (SOLD), still carrying its two Sell lines (below $184.50,
 * and 4% off the high). The way back to watch is update_thesis change_status
 * WATCHING on the sold row, through its real entry point (a sale itself
 * always retires the stock: thesis-flips.every-sale-retires.replay.test.ts).
 */
import { prismaDouble, replayTool, thesisRow, REPLAY_ANALYST_ID, triggerSentences } from "@/lib/replay";
import type { Trigger } from "@/lib/agent/triggers/types";

const ANET_ID = "cmt0zqjmc000504l5zq6djk32";
const TRIGGERS = [
  { id: "09a4a3f1-6a7d-4e39-9506-9f5cf0c50ed2", action: "EXIT", fireMode: "ASK_NOW", predicate: { is: "below", value: 184.5, watch: "price" }, rationale: "Hard stop at $175.99."},
  { id: "61c7c342-b7b5-47fc-8939-680fa3da5c9e", action: "REVIEW", fireMode: "NEXT_MORNING", predicate: { is: "above", value: 215, watch: "price" }, rationale: "Target $215 hit. Decide: close at target or trail higher with confidence intact."},
  { id: "f57a2801-773b-463b-ba5c-957d9989060d", action: "REVIEW", fireMode: "NEXT_MORNING", predicate: { is: "beat", value: 0, watch: "surprise" }, rationale: "Beat — possibly a reason to extend the target."},
  { id: "8bfc23b7-ab85-4034-a86b-6ebc3cb7a9c6", action: "REVIEW", fireMode: "NEXT_MORNING", predicate: { is: "miss", value: 3, watch: "surprise" }, rationale: "Miss ≥ 3% — re-evaluate target."},
  { id: "df7e2d95-dd24-422c-a506-d8728ed686ba", action: "EXIT", fireMode: "DO_IT", predicate: { is: "below", value: 4, watch: "move", variable: "peak" }, rationale: "Gave back 4% from the high."},
];
const ANET = { id: ANET_ID, ticker: "ANET", direction: "LONG", horizon: "TARGET", setupId: null, triggers: TRIGGERS, analystId: REPLAY_ANALYST_ID };
const sales = (ts: unknown) => (ts as Trigger[]).filter((t) => t.action === "EXIT");

describe("ANET back to watch: its Sell lines come off with the status", () => {
  it("update_thesis change_status WATCHING on the sold row takes both Sell lines off, each a line in Activity", async () => {
    const r = await replayTool("update-thesis", "updateThesis", {
      seed: { thesis: [thesisRow({ ...ANET, status: "RETIRED", retiredReason: "SOLD", closedAt: new Date("2026-09-01T17:48:11.563Z"), closeReason: "STOP" })] },
      args: { thesis_id: ANET_ID, change_status: "WATCHING", rationale: "The sale review: the drift case holds, so ANET goes back on watch for a reclaim." },
      ctx: { runMode: "MORNING_PLAN" },
      quotes: { ANET: 180 },
    });
    expect(r.refused).toBe(false);
    const row = r.db.store.thesis[0] as Record<string, unknown>;
    expect(row).toMatchObject({ status: "WATCHING", retiredReason: null });
    expect(triggerSentences(row).some((t) => t.startsWith("Sell if"))).toBe(false);
    expect(sales(row.triggers)).toEqual([]);
    expect((row.triggers as Trigger[]).map((t) => t.id)).toEqual(TRIGGERS.filter((t) => t.action !== "EXIT").map((t) => t.id));
    const ops = (r.result.data?.trigger_ops ?? []) as Array<{ op: string; ok: boolean; text: string }>;
    expect(ops.filter((o) => o.op === "remove" && o.ok).map((o) => o.text)).toEqual(["Removed: Sell if below $184.50", "Removed: Sell if below 4% from the high since we bought"]);
  });
});

// Expert review 4.3-5: V (Nov 20) kept "Review if above 4.6% from our entry" and "Review 60 days after the buy" on its
// watch, and IOT (Dec 4) its 60-day review. Back on watch, every line that needs a position comes off: the lines the
// trigger tool refuses on a watch.
describe("a stock back on watch: every line that needs a position comes off", () => {
  const LINES = [
    { id: "v-sell", action: "EXIT", fireMode: "ASK_NOW", predicate: { watch: "price", is: "below", value: 300 }, rationale: "The floor." },
    { id: "v-trim", action: "TRIM", fireMode: "ASK_NOW", predicate: { watch: "price", is: "above", value: 380 }, rationale: "Trim into strength." },
    { id: "v-add", action: "ADD", fireMode: "ASK_NOW", predicate: { watch: "price", is: "above", value: 350 }, rationale: "Add on the breakout." },
    { id: "v-entry", action: "REVIEW", fireMode: "NEXT_MORNING", predicate: { watch: "move", is: "above", value: 4.6, variable: "entry" }, rationale: "Up 4.6% from our entry." },
    { id: "v-60", action: "REVIEW", fireMode: "NEXT_MORNING", predicate: { watch: "from_date", is: "after", value: 60, variable: "buy" }, rationale: "The 60-day check." },
    { id: "v-clock", action: "REVIEW", fireMode: "NEXT_MORNING", predicate: { watch: "repeat", value: 30 }, rationale: "The review clock." },
    { id: "v-look", action: "REVIEW", fireMode: "NEXT_MORNING", predicate: { watch: "price", is: "below", value: 310 }, rationale: "A price worth a look." },
  ];
  const V = { id: "cmv000000000000000000000v", ticker: "V", direction: "LONG", horizon: "TARGET", setupId: null, triggers: LINES, analystId: REPLAY_ANALYST_ID };

  it("takes off the sale, the trim, the add and the lines counted from our buy or our cost; keeps the clock and the price look", async () => {
    const r = await replayTool("update-thesis", "updateThesis", {
      seed: { thesis: [thesisRow({ ...V, status: "RETIRED", retiredReason: "SOLD", closedAt: new Date("2026-11-19T17:00:00Z"), closeReason: "STOP" })] },
      args: { thesis_id: V.id, change_status: "WATCHING", rationale: "The sale review: the case holds, so V goes back on watch." },
      ctx: { runMode: "MORNING_PLAN" },
      quotes: { V: 330 },
    });
    expect(r.refused).toBe(false);
    const row = r.db.store.thesis[0] as Record<string, unknown>;
    expect((row.triggers as Trigger[]).map((t) => t.id)).toEqual(["v-clock", "v-look"]);
    const ops = (r.result.data?.trigger_ops ?? []) as Array<{ op: string; ok: boolean; id: string }>;
    expect(ops.filter((o) => o.op === "remove" && o.ok).map((o) => o.id)).toEqual(["v-sell", "v-trim", "v-add", "v-entry", "v-60"]);
  });
});

// The lead's review of #1225: a promoted stock not bought again is watched again the same way.
describe("a promoted stock back on watch: its position lines come off too", () => {
  const LINES = [
    { id: "p-sell", action: "EXIT", fireMode: "ASK_NOW", predicate: { watch: "price", is: "below", value: 90 }, rationale: "The floor that came with the buy." },
    { id: "p-trim", action: "TRIM", fireMode: "ASK_NOW", predicate: { watch: "price", is: "above", value: 130 }, rationale: "Trim into strength." },
    { id: "p-add", action: "ADD", fireMode: "ASK_NOW", predicate: { watch: "price", is: "above", value: 115 }, rationale: "Add on the breakout." },
    { id: "p-60", action: "REVIEW", fireMode: "NEXT_MORNING", predicate: { watch: "from_date", is: "after", value: 60, variable: "buy" }, rationale: "The 60-day check." },
    { id: "p-buy", action: "ENTER", fireMode: "ASK_NOW", predicate: { watch: "price", is: "above", value: 105 }, rationale: "The buy." },
  ];
  const P = { id: "cmp000000000000000000000p", ticker: "KEYS", direction: "LONG", horizon: "TARGET", setupId: null, triggers: LINES, analystId: REPLAY_ANALYST_ID };

  it("watch_again on a PROMOTED stock takes off the sale, the trim, the add and the 60-day check; keeps the buy", async () => {
    const r = await replayTool("watch-again", "watchAgain", {
      seed: { thesis: [thesisRow({ ...P, status: "PROMOTED", promotedAt: new Date("2026-12-01T15:00:00Z") })] },
      args: { thesis_id: P.id },
      ctx: { runMode: "MORNING_PLAN" },
      quotes: { KEYS: 100 },
    });
    expect(r.refused).toBe(false);
    const row = r.db.store.thesis[0] as Record<string, unknown>;
    expect(row).toMatchObject({ status: "WATCHING", promotedAt: null });
    expect((row.triggers as Trigger[]).map((t) => t.id)).toEqual(["p-buy"]);
    const ops = (r.result.data?.trigger_ops ?? []) as Array<{ op: string; ok: boolean; id: string }>;
    expect(ops.filter((o) => o.op === "remove" && o.ok).map((o) => o.id)).toEqual(["p-sell", "p-trim", "p-add", "p-60"]);
  });
});
