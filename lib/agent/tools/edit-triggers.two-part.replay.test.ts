/**
 * A number edit on a trigger of two conditions moves the one that isn't a
 * window. SRRK, 2026-12-02 10:10 ET, Catalyst Event PM's morning run
 * cmx69h8yj001v08kzfb2y99pi: its weekly review says to move the buy up to the
 * newest 20-day high, and it sent 54.88 for "Buy if above $52.25 and within 70
 * days before the event date". No agent can name a condition, so the edit was
 * refused as "no number to change". The call below is the recorded one; the
 * triggers are the stored ones before it.
 */
import { replayTool, thesisRow, REPLAY_ANALYST_ID } from "@/lib/replay";

const ID = "929ef251-1751-4a69-b837-baa58b7bfeed";
const WINDOW = { is: "before", value: 70, watch: "from_date", variable: "event" };
const BUY = { id: ID, action: "ENTER", fireMode: "ASK_NOW", source: "AGENT", predicate: { match: "all", conditions: [{ is: "above", value: 52.25, watch: "price" }, WINDOW] }, rationale: "A close above $52.25 would be the stock's first close above its November swing high." };
const BREAKOUT = { id: "breakout", action: "ENTER", fireMode: "ASK_NOW", source: "DEFAULT", predicate: { match: "all", conditions: [{ is: "above", value: 360.83, watch: "price" }, { value: 1.5, watch: "volume" }, { is: "below", value: 378.87, watch: "price" }] }, rationale: "The base's pivot plus 0.1–0.3%, and at most 5% past it." };
const RATIONALE = "The stock already cleared the old $52.25 swing high and is now testing the current 20-day high around $54.88; moving the review trigger up keeps it focused on a fresh show of strength rather than a level price left behind.";

const run = (trigger: object, edit: object) =>
  replayTool("edit-triggers", "editTriggers", {
    seed: { thesis: [thesisRow({ id: "srrk", ticker: "SRRK", status: "WATCHING", direction: "LONG", setupId: "PRE_CATALYST", triggers: [trigger] })] },
    ctx: { runMode: "MORNING", analystId: REPLAY_ANALYST_ID },
    args: { thesis_id: "srrk", edit: [edit], setup_id: "PRE_CATALYST" },
    quotes: { SRRK: 55.1 },
  });
const opOf = (r: unknown, id: string) => (r as { data?: { trigger_ops?: Array<{ id: string; ok: boolean; text: string; reason?: string }> } }).data?.trigger_ops?.find((o) => id.startsWith(o.id)); // the reply names it by its short id (short-id.ts)
const conditions = (db: { store: Record<string, unknown[]> }) => (db.store.thesis[0] as { triggers: Array<{ predicate: { conditions: unknown[] } }> }).triggers[0].predicate.conditions;

describe("a number edit on a trigger of two conditions", () => {
  it("moves SRRK's price and keeps its window", async () => {
    const { result, db } = await run(BUY, { id: ID, value: 54.88, rationale: RATIONALE });
    const op = opOf(result, ID);
    expect(op).toEqual(expect.objectContaining({ ok: true, text: expect.stringContaining("$52.25 → $54.88") }));
    expect(conditions(db)).toEqual([{ is: "above", value: 54.88, watch: "price" }, WINDOW]);
  });

  it("a trigger with more than one such number is refused with what it is and the fix, and stays", async () => {
    const { result, db } = await run(BREAKOUT, { id: "breakout", value: 365, rationale: "The pivot moved up." });
    const op = opOf(result, "breakout");
    expect(op?.ok).toBe(false);
    expect(op?.reason).toContain("This trigger has 3 numbers and an edit can't tell which one moves");
    expect(op?.reason).toContain("Remove it and add the trigger you mean.");
    expect(conditions(db)).toEqual(BREAKOUT.predicate.conditions);
  });
});
