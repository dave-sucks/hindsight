/**
 * update-thesis-morning-run.replay.test.ts — the morning run's save, end to
 * end: four real morning calls, each as the one-job calls the morning run
 * makes now (asTheNewTools, 2026-11-18) sent through the SDK's loop to the
 * real tools, each on its row as it stood when the call was made
 * (lib/agent/__fixtures__/morning-save-2026-10.json), and the price a trigger
 * edit reads for itself.
 *
 * These October calls typed their prices. Every agent run prices from the
 * chart since review 4.2 (call D, 2026-12-02): a typed price in an add is
 * refused by the tool's schema, one in an edit by the tool with the fix, and
 * the rest of each call lands as before.
 */
import fixture from "@/lib/agent/__fixtures__/morning-save-2026-10.json";
import { oldLevelFieldsAsTriggerOps, replayTool, sendAsTheRunWould, thesisRow, positionRow, type Row, triggerSentences } from "@/lib/replay";
import type { Trigger } from "@/lib/agent/triggers/types";

const morning = { runMode: "MORNING_PLAN" };
const written = (db: { store: Record<string, Row[]> }) => (db.store.thesisUpdate ?? []).filter((u) => u.type !== "TRIGGER_FIRED");

type Ticker = "MU" | "ABT" | "DOCU" | "CORT";
type Entry = { call: Record<string, unknown>; price: number; position: { quantity: number; avgCost: number; peakPrice: number | null } | null; thesis: Row };
const entry = (t: Ticker) => fixture[t] as unknown as Entry;
const seedFor = (t: Ticker) => {
  const fx = entry(t);
  return { thesis: [thesisRow({ ...fx.thesis })], position: fx.position ? [positionRow({ symbol: t, ...fx.position })] : [] };
};

/** The recorded call with its level fields as the edits of their triggers (the fields went 2026-11-16). */
const callNow = (t: Ticker) => {
  const fx = entry(t);
  return oldLevelFieldsAsTriggerOps(fx.call, (fx.thesis.triggers ?? []) as unknown as Trigger[], String(fx.thesis.direction ?? "LONG"), { held: fx.thesis.status === "HOLDING" });
};

/** The call as the morning run makes it now, through the SDK's loop to the real tools (sendAsTheRunWould); each typed price comes back refused in trigger_ops. */
const sentVerbatim = (t: Ticker) => sendAsTheRunWould(callNow(t), { seed: seedFor(t), ctx: morning, quotes: { [t]: entry(t).price }, keepToolErrors: true });
const KEY_FIX = "A price is a chart key";
/** The adds refused for a typed price. */
const typedPrices = (save: { result: { data?: Record<string, unknown> | null } }) =>
  ((save.result.data?.trigger_ops ?? []) as Array<{ op: string; ok: boolean; reason?: string }>).filter((o) => o.op === "add" && !o.ok && o.reason?.includes("a run never types a price")).length;

const SAVE_LACKS = ["price_at_time", "snapshot", "scoring", "variant_view"];

describe("four real morning calls, sent verbatim through the SDK's loop to the morning run's save", () => {
  it("MU 10-02, held: sent price_at_time and the snapshot; the typed stop move $1,041 → $1,048 comes back with the key fix, the writer's snapshot stays", async () => {
    const { received, save } = await sentVerbatim("MU");
    for (const f of ["price_at_time", "snapshot"]) expect([f, f in entry("MU").call, f in received]).toEqual([f, true, false]);
    expect(save.crashed).toBe(false);
    expect(save.result.data?.refused_fields).toBeUndefined();
    expect(save.result.data?.trigger_ops).toEqual([expect.objectContaining({ id: "t4", ok: false, reason: expect.stringContaining(KEY_FIX) })]);
    const row = save.db.store.thesis[0];
    expect(row.snapshot).toEqual(entry("MU").thesis.snapshot);
    expect((row.triggers as Array<{ id: string; predicate: { value: number } }>).find((x) => x.id === "t4")?.predicate.value).toBe(1041);
    expect(written(save.db).filter((u) => u.rationale).map((u) => u.rationale)).toEqual([entry("MU").call.rationale]);
  });

  it("ABT 10-07, watched: sent price_at_time and the snapshot; the plan's three typed prices are refused, nothing on the row moves, the note lands", async () => {
    const { received, save, toolErrors } = await sentVerbatim("ABT");
    for (const f of ["price_at_time", "snapshot"]) expect([f, f in entry("ABT").call, f in received]).toEqual([f, true, false]);
    expect(toolErrors).toEqual([]);
    expect(typedPrices(save)).toBe(3);
    expect(save.crashed).toBe(false);
    const row = save.db.store.thesis[0];
    for (const price of ["$100.60", "$135", "$95.48"]) expect(triggerSentences(row).join(" | ")).not.toContain(price);
    expect(row.snapshot).toEqual(entry("ABT").thesis.snapshot);
    expect(row.triggers).toEqual(entry("ABT").thesis.triggers);
  });

  it("DOCU 10-07, sold the day before: back on watch lands (watch_again); its three typed prices are refused and its 14-day look lands; no ratio is a rule (2026-11-04)", async () => {
    const { received, calls, save, toolErrors } = await sentVerbatim("DOCU");
    expect(calls[0]).toBe("watch_again");
    expect(received).not.toHaveProperty("price_at_time");
    expect(toolErrors).toEqual([]);
    expect(typedPrices(save)).toBe(3);
    expect(save.crashed).toBe(false);
    const row = save.db.store.thesis[0];
    expect(row).toMatchObject({ status: "WATCHING", retiredReason: null });
    expect(triggerSentences(row).join(" | ")).not.toContain("$74.10");
    expect(triggerSentences(row)).toContain("Review every 14 days");
    expect(JSON.stringify(save.result)).not.toMatch(/\d\.\d\d:1|2:1 minimum/);
  });

  it("CORT 10-09, held: the snapshot, the scores and the variant view it rewrote never reach the save; the note and the conviction's reason land", async () => {
    const { received, save } = await sentVerbatim("CORT");
    for (const f of SAVE_LACKS) expect([f, f in entry("CORT").call, f in received]).toEqual([f, true, false]);
    expect(save.crashed).toBe(false);
    expect(save.refused).toBe(false);
    expect(save.result.data?.refused_fields).toBeUndefined();
    expect(save.result.data?.changed_fields).toEqual(["convictionRationale"]);
    const row = save.db.store.thesis[0];
    const before = entry("CORT").thesis;
    expect({ snapshot: row.snapshot, scoring: row.scoring, variantView: row.variantView }).toEqual({ snapshot: before.snapshot, scoring: before.scoring, variantView: before.variantView });
    expect(row.convictionRationale).toBe(entry("CORT").call.conviction_rationale);
    expect(written(save.db).filter((u) => u.rationale).map((u) => u.rationale)).toEqual([entry("CORT").call.rationale]);
  });
});

// A seed's view is the Writer's alone since 2026-11-18 (no agent sends a direction): its save, run in code.
describe("a seed's first research at HIGH through the Writer's save", () => {
  it("is stored as HIGH with no view that differs from Wall Street, and no outlook is invented", async () => {
    const seed = thesisRow({ id: "t_seed", ticker: "AAA", status: "WATCHING", direction: null, triggers: [] });
    const r = await replayTool("update-thesis", "updateThesis", {
      seed: { thesis: [seed] },
      args: {
        thesis_id: "t_seed",
        rationale: "First research: the pullback to the 50-day is the entry, the prior high the target.",
        direction: "LONG",
        horizon: "TARGET",
        add_triggers: [
          { predicate: { watch: "price", is: "below", value: 95 }, action: "ENTER", rationale: "The buy at $95." },
          { predicate: { watch: "price", is: "below", value: 88, settings: { close: true } }, action: "STOP_WATCHING", rationale: "Below $88 the setup is wrong." },
          { predicate: { watch: "price", is: "above", value: 130 }, action: "REVIEW", rationale: "At $130, take profit or let it run." },
        ],
        core_belief: "Orders re-accelerate into the second half and the stock re-rates to the prior high.",
        kpis: ["Orders grow again next quarter.", "Margins hold above 20%."],
        conviction: "HIGH",
        conviction_rationale: "The order data turned before the price did.",
      },
      ctx: { runMode: "THESIS_WRITER" },
      quotes: { AAA: 100 },
    });
    expect(r.refused).toBe(false);
    const row = r.db.store.thesis[0];
    expect(row).toMatchObject({ direction: "LONG", conviction: "HIGH", convictionRationale: "The order data turned before the price did." });
  });
});

// The owner's chat types a price from the owner's words; a morning run's typed price comes back with the key fix.
describe("the price a typed buy move reads for itself (the owner's chat)", () => {
  const chat = { runMode: "PRINCIPAL_CHAT" };
  const watch = () =>
    thesisRow({
      id: "t_w", ticker: "AAA", status: "WATCHING", direction: "LONG",
      triggers: [
        { id: "buy", action: "ENTER", source: "AGENT", predicate: { watch: "price", is: "below", value: 100 }, rationale: "Buy the pullback to $100." },
        { id: "tgt", action: "REVIEW", source: "AGENT", predicate: { watch: "price", is: "above", value: 140 }, rationale: "Target $140." },
        { id: "flr", action: "EXIT", source: "AGENT", predicate: { watch: "price", is: "below", value: 90 }, rationale: "Floor $90." },
      ],
    });
  const moveTheBuy = { thesis_id: "t_w", edit: [{ id: "buy", level: 96, rationale: "Reclaim of the $96 shelf." }] };

  it("with a quote, the buy keeps its side as it moves, and the reply says it is true now", async () => {
    const r = await replayTool("edit-triggers", "editTriggers", { seed: { thesis: [watch()] }, args: moveTheBuy, ctx: chat, quotes: { AAA: 94 } });
    expect(r.result.data?.trigger_ops).toEqual([expect.objectContaining({ id: "buy", ok: true })]);
    expect(r.result.data?.now).toEqual(expect.arrayContaining([expect.stringMatching(/^Buy if below \$96: .*already true: it fires at the next trigger check/)]));
    const buy = (r.db.store.thesis[0].triggers as Array<{ id: string; predicate: { is: string; value: number } }>).find((t) => t.id === "buy");
    expect(buy?.predicate).toMatchObject({ is: "below", value: 96 });
  });

  // Since the agent's copy has no card (expert review 4.3-1), a missing price shows the bare triggers and says so: no distance is guessed.
  it("no quote: the buy still moves on its own side; with no price, the triggers come back as sentences and no distance is guessed", async () => {
    const r = await replayTool("edit-triggers", "editTriggers", { seed: { thesis: [watch()] }, args: moveTheBuy, ctx: chat, quotes: {} });
    expect(r.result.data?.trigger_ops).toEqual([expect.objectContaining({ id: "buy", ok: true })]);
    expect(r.result.data?.now).toEqual(["AAA: no price right now, so the distances are missing:", "Buy if below $96.", "Review if above $140.", "Sell if below $90."]);
    const buy = (r.db.store.thesis[0].triggers as Array<{ id: string; predicate: { is: string; value: number } }>).find((t) => t.id === "buy");
    expect(buy?.predicate).toMatchObject({ is: "below", value: 96 });
  });

  it("the morning run's typed move is refused with the key fix, and the buy stays (review 4.2, call D)", async () => {
    const r = await replayTool("edit-triggers", "editTriggers", { seed: { thesis: [watch()] }, args: moveTheBuy, ctx: morning, quotes: { AAA: 94 } });
    expect(r.result.data?.trigger_ops).toEqual([expect.objectContaining({ id: "buy", ok: false, reason: expect.stringContaining(KEY_FIX) })]);
    const buy = (r.db.store.thesis[0].triggers as Array<{ id: string; predicate: { value: number } }>).find((t) => t.id === "buy");
    expect(buy?.predicate.value).toBe(100);
  });
});

describe("DOCU 10-07: back on watch (step 12, part 3; the ratio is not a rule since 2026-11-04)", () => {
  it("the sold fill is not read as a buy: with its typed plan refused, the watch has no buy, never one from the fill", async () => {
    const { save } = await sentVerbatim("DOCU");
    expect(typedPrices(save)).toBe(3);
    const row = save.db.store.thesis[0];
    expect(row).toMatchObject({ status: "WATCHING" });
    expect(triggerSentences(row).join(" | ")).not.toMatch(/Buy if (above|below) \$74\.10/);
  });
});
