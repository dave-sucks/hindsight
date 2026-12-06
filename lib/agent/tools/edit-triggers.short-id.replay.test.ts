/**
 * A short id through the whole tool (expert review F2-3): edit_triggers on a
 * stock with two triggers whose ids share their first 4 characters, from the
 * call to the saved row and the reply.
 */
import { replayTool, thesisRow, REPLAY_ANALYST_ID } from "@/lib/replay";

const A = "7f3a1c00-1111-4aaa-8bbb-000000000001";
const B = "7f3a9d00-2222-4aaa-8bbb-000000000002";
const BELOW_200 = { id: A, action: "REVIEW", fireMode: "ASK_NOW", source: "AGENT", predicate: { watch: "price", is: "below", variable: "sma200" }, rationale: "Below the 200-day: review the business." };
const MONTHLY = { id: B, action: "REVIEW", fireMode: "ASK_NOW", source: "AGENT", predicate: { watch: "repeat", value: 30 }, rationale: "A month on: read the quarter again." };

const run = (args: object) =>
  replayTool("edit-triggers", "editTriggers", {
    seed: { thesis: [thesisRow({ id: "pltr", ticker: "PLTR", status: "WATCHING", direction: "LONG", triggers: [BELOW_200, MONTHLY] })] },
    ctx: { runMode: "MORNING", analystId: REPLAY_ANALYST_ID },
    args: { thesis_id: "pltr", ...args },
    quotes: { PLTR: 180 },
  });
type Op = { id: string; ok: boolean; op: string; reason?: string };
const opsOf = (r: unknown) => ((r as { data?: { trigger_ops?: Op[] } }).data?.trigger_ops ?? []) as Op[];
const saved = (db: { store: Record<string, unknown[]> }) => (db.store.thesis[0] as { triggers: Array<{ id: string; rationale: string }> }).triggers;

describe("edit_triggers takes a short id end to end", () => {
  it("an edit by 7f3a9 saves on that trigger, leaves the look-alike, and the reply names it 7f3a9", async () => {
    const { result, db } = await run({ edit: [{ id: "7f3a9", rationale: "Six weeks on: the next report is closer." }] });
    expect(opsOf(result)).toEqual([expect.objectContaining({ op: "edit", id: "7f3a9", ok: true })]);
    expect(saved(db).find((t) => t.id === B)?.rationale).toBe("Six weeks on: the next report is closer.");
    expect(saved(db).find((t) => t.id === A)?.rationale).toBe(BELOW_200.rationale);
  });

  it("a removal by 7f3a1 takes off that trigger alone", async () => {
    const { result, db } = await run({ remove: [{ id: "7f3a1", reason: "The monthly read covers it." }] });
    expect(opsOf(result)).toEqual([expect.objectContaining({ op: "remove", id: "7f3a1", ok: true })]);
    expect(saved(db).map((t) => t.id)).toEqual([B]);
  });

  it("7f3a alone is refused with both named, and nothing is saved", async () => {
    const { result, db } = await run({ remove: [{ id: "7f3a", reason: "Gone." }] });
    const [op] = opsOf(result);
    expect(op.ok).toBe(false);
    expect(op.reason).toContain("7f3a starts 2 of this stock's triggers: 7f3a1");
    expect(saved(db).map((t) => t.id)).toEqual([A, B]);
  });
});
