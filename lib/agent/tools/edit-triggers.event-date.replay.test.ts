/**
 * ER-98: a line that reads the event date, saved on a stock with no event date, can never fire. The save takes it
 * (the agent decides) and its reply says so, with the line and the count. AVAV, Dec 9: the PEAD Specialist's Writer
 * wrote "Review 1 to 5 days after the event date" meaning its next report; AVAV has no event date. Its line as stored.
 */
import { replayTool, thesisRow, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import type { Trigger } from "@/lib/agent/triggers/types";

const THESIS = "avav_watch";
const AVAV_LINE = {
  action: "REVIEW",
  fireMode: "NEXT_MORNING",
  predicate: { is: "after", value: 1, watch: "from_date", settings: { until: 5 }, variable: "event" },
  rationale: "Re-checks the Q2 thesis at the next report.",
};
const call = (row: Partial<Row> = {}) =>
  replayTool("edit-triggers", "editTriggers", {
    seed: { thesis: [thesisRow({ id: THESIS, ticker: "AVAV", status: "WATCHING", direction: "LONG", analystId: REPLAY_ANALYST_ID, catalystDate: null, triggers: [], ...row })] },
    args: { thesis_id: THESIS, add: [AVAV_LINE] },
    ctx: { runMode: "RESEARCH_RUN", analystId: REPLAY_ANALYST_ID },
    quotes: { AVAV: 200 },
  });

describe("a line on the event date, on a stock with none (ER-98)", () => {
  it("is saved, and the reply says it can't fire until the stock has an event date", async () => {
    const r = await call();
    expect(r.refused).toBe(false);
    const saved = r.db.store.thesis[0].triggers as Trigger[];
    expect(saved.some((t) => (t.predicate as { variable?: string }).variable === "event")).toBe(true);
    const means = (r.result.data as { what_this_means?: string[] }).what_this_means ?? [];
    const line = means.find((m) => m.startsWith("AVAV has no event date"));
    expect(line).toMatch(/^AVAV has no event date, so this line on it reads one and can't fire until it has one: "Review .*event date.*"\. Set catalyst_date to the date the company announced, or write the line on a date the stock has \(its next report\)\.$/);
    expect(r.result.summary).toContain("AVAV has no event date");
  });

  it("with an event date the same save says nothing about it", async () => {
    const r = await call({ catalystDate: new Date("2027-03-03T00:00:00Z") });
    expect(r.refused).toBe(false);
    expect(String(r.result.summary)).not.toContain("no event date");
  });
});
