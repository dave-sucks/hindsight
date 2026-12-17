/**
 * Expert review 4.3, through the tools: what write_note and set_catalyst_date
 * answer, and what the model reads of it (`modelSaw`, the tool's forModel copy).
 * - NVDA, Dec 4: a note with verdict WEAKER came back "Reviewed NVDA thesis: no
 *   changes", with a card of empty fields and its triggers as bare sentences.
 * - BBIO, Nov 25: its FDA date moved to Feb 4, 2027; nothing said its review after
 *   the decision now fell on Feb 5, or which of its playbook's lines were off.
 */
import { replayTool, thesisRow, positionRow, REPLAY_ANALYST_ID } from "@/lib/replay";

const NVDA_ID = "cmnvda00000000000000000001";
const nvda = () => ({
  thesis: [
    thesisRow({
      id: NVDA_ID,
      ticker: "NVDA",
      status: "HOLDING",
      direction: "LONG",
      conviction: "MEDIUM",
      outlook: "BULLISH",
      outlookReason: "Data-center demand keeps the estimates rising.",
      analystId: REPLAY_ANALYST_ID,
      triggers: [
        { id: "nv-floor", action: "EXIT", fireMode: "ASK_NOW", predicate: { watch: "price", is: "below", value: 148 }, rationale: "Under the base." },
        { id: "nv-clock", action: "REVIEW", fireMode: "NEXT_MORNING", predicate: { watch: "repeat", value: 7 }, rationale: "The weekly look." },
      ],
    }),
  ],
  position: [positionRow({ symbol: "NVDA", analystId: REPLAY_ANALYST_ID, quantity: 20, avgCost: 170, status: "OPEN" })],
});
const NOTE = {
  thesis_id: NVDA_ID,
  note: "Hyperscaler capex guides were trimmed for next year, and the stock fell with the group; the data-center case is weaker though not broken.",
  verdict: "WEAKER",
  outlook: "NEUTRAL",
  opinion: [{ old_text: "Data-center demand keeps the estimates rising.", new_text: "Neutral until the next guide shows whether the capex trim reaches GPU orders." }],
};
const morning = { runMode: "MORNING_PLAN", analystId: REPLAY_ANALYST_ID };

describe("write_note's answer (4.3-1, 4.3-2)", () => {
  it("NVDA, Dec 4: says the note, its verdict and the outlook move were saved; the model reads no card and the triggers against the price", async () => {
    const r = await replayTool("write-note", "writeNoteTool", { seed: nvda(), ctx: morning, args: NOTE, quotes: { NVDA: 180 } });
    expect(r.refused).toBe(false);
    expect(r.result.summary).toMatch(/^Note saved on NVDA: verdict WEAKER; conviction stays medium; outlook bullish to neutral\./);
    // The chat's screen still draws the card.
    expect((r.result.data as Record<string, unknown>).card).toBeDefined();
    const saw = r.modelSaw as { data: Record<string, unknown> };
    expect(saw.data).not.toHaveProperty("card");
    const now = saw.data.now as string[];
    expect(now[0]).toBe("NVDA now, $180.00:");
    expect(now.some((l) => l.startsWith("Sell if below $148") && l.includes("under the price"))).toBe(true);
  });

  it("with no price, the triggers come back as their sentences under a line that says the price is missing", async () => {
    const r = await replayTool("write-note", "writeNoteTool", { seed: nvda(), ctx: morning, args: NOTE, quotes: {} });
    expect(r.refused).toBe(false);
    const now = (r.modelSaw as { data: Record<string, unknown> }).data.now as string[];
    expect(now[0]).toBe("NVDA: no price right now, so the distances are missing:");
    expect(now).toContain("Sell if below $148.");
  });
});

describe("set_catalyst_date's answer (4.3-6)", () => {
  const BBIO_ID = "cmbbio00000000000000000001";
  const bbio = () => ({
    thesis: [
      thesisRow({
        id: BBIO_ID,
        ticker: "BBIO",
        status: "WATCHING",
        direction: "LONG",
        horizon: "CATALYST",
        setupId: "PRE_CATALYST",
        analystId: REPLAY_ANALYST_ID,
        catalystDate: new Date("2027-01-15T00:00:00.000Z"),
        triggers: [{ id: "bb-after", action: "REVIEW", fireMode: "NEXT_MORNING", predicate: { watch: "from_date", is: "after", value: 1, variable: "event" }, rationale: "The decision's day after." }],
      }),
    ],
  });

  it("BBIO, Nov 25: the review after the decision falls on Feb 5, 2027, and the playbook's lines it lacks are named; no card for the model", async () => {
    const r = await replayTool("set-catalyst-date", "setCatalystDate", {
      seed: bbio(),
      ctx: morning,
      args: { thesis_id: BBIO_ID, catalyst_date: "2027-02-04T00:00:00.000Z" },
      quotes: { BBIO: 60 },
    });
    expect(r.refused).toBe(false);
    const saw = r.modelSaw as { data: Record<string, unknown> };
    expect(saw.data).not.toHaveProperty("card");
    const lines = saw.data.counts_from_the_date as string[];
    expect(lines[0]).toBe("Review 1 day after the event date: fires Feb 5, 2027.");
    expect(lines.slice(1).length).toBeGreaterThan(0);
    for (const l of lines.slice(1)) expect(l).toMatch(/^Not on BBIO, from its playbook: .+ \[W\d+\]\.$/);
  });
});
