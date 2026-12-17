/**
 * A playbook's label (W1, H2) sent where a trigger's id goes: a label names a line of the playbook, never a trigger
 * on the stock, so the edit can't land. The refusal names the stock's trigger that came from that line, so the next
 * call can send its id (a run on ORCL took three calls to find it).
 */
import { replayTool, thesisRow, REPLAY_ANALYST_ID } from "@/lib/replay";

const REVIEW = "4d2b0000-1111-4aaa-8bbb-000000000001";
const BELOW_200 = "9c1e0000-2222-4aaa-8bbb-000000000002";
// Base breakout's W2, as the Writer's save wrote it on the watch.
const WEEKLY = { id: REVIEW, action: "REVIEW", fireMode: "ASK_NOW", source: "DEFAULT", playbook: "WATCH", predicate: { watch: "repeat", value: 7 }, rationale: "The base can extend and its pivot move." };
const OWN = { id: BELOW_200, action: "REVIEW", fireMode: "ASK_NOW", source: "AGENT", predicate: { watch: "price", is: "below", variable: "sma200" }, rationale: "Below the 200-day: read the business again." };

const run = (args: object, runMode = "MORNING") =>
  replayTool("edit-triggers", "editTriggers", {
    seed: { thesis: [thesisRow({ id: "orcl", ticker: "ORCL", status: "WATCHING", direction: "LONG", setupId: "BASE_BREAKOUT", triggers: [WEEKLY, OWN] })] },
    ctx: { runMode, analystId: REPLAY_ANALYST_ID },
    args: { thesis_id: "orcl", ...args },
    quotes: { ORCL: 180 },
  });
type Op = { id: string; ok: boolean; op: string; reason?: string };
const opsOf = (r: unknown) => ((r as { data?: { trigger_ops?: Op[] } }).data?.trigger_ops ?? []) as Op[];
const saved = (db: { store: Record<string, unknown[]> }) => (db.store.thesis[0] as { triggers: Array<{ id: string; rationale: string }> }).triggers;

describe("edit_triggers refuses a playbook's label for an id, naming the trigger that came from it", () => {
  it("an edit of W2 is refused with the id of the stock's weekly review, and nothing is saved", async () => {
    const { result, db } = await run({ edit: [{ id: "W2", rationale: "Two weeks on." }] });
    const [op] = opsOf(result);
    expect(op).toMatchObject({ op: "edit", id: "W2", ok: false });
    expect(op.reason).toContain("W2 is the playbook's name for its line");
    expect(op.reason).toContain("On $ORCL that line is trigger 4d2b");
    expect(op.reason).toContain("send 4d2b as the id");
    expect(saved(db).find((t) => t.id === REVIEW)?.rationale).toBe(WEEKLY.rationale);
  });

  it("a removal of W3, which the stock doesn't carry, says so and lists the stock's triggers", async () => {
    const { result, db } = await run({ remove: [{ id: "w3", reason: "Not needed." }] });
    const [op] = opsOf(result);
    expect(op).toMatchObject({ op: "remove", ok: false });
    expect(op.reason).toContain("$ORCL has no trigger from it");
    expect(op.reason).toContain("Its triggers are 4d2b");
    expect(op.reason).toContain("9c1e");
    expect(saved(db).map((t) => t.id)).toEqual([REVIEW, BELOW_200]);
  });

  it("a label the playbook doesn't have names the lines it does", async () => {
    const { result } = await run({ remove: [{ id: "H9", reason: "Gone." }] });
    expect(opsOf(result)[0].reason).toMatch(/has no H9: its lines are W1, W2, .*H1/);
  });

  it("a label beside a real edit: the real one lands, the label is refused", async () => {
    const { result, db } = await run({ edit: [{ id: "W2", rationale: "Two weeks on." }, { id: "9c1e", rationale: "Under the 200-day: read the quarter." }] });
    const ops = opsOf(result);
    expect(ops).toEqual(expect.arrayContaining([expect.objectContaining({ id: "W2", ok: false }), expect.objectContaining({ op: "edit", ok: true })]));
    expect(saved(db).find((t) => t.id === BELOW_200)?.rationale).toBe("Under the 200-day: read the quarter.");
    expect(saved(db).find((t) => t.id === REVIEW)?.rationale).toBe(WEEKLY.rationale);
  });
});
