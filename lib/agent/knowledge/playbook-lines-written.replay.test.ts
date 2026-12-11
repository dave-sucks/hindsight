/**
 * Every playbook line, written by every path that writes one, is a trigger the trigger check can read: it parses with
 * `triggerSchema` (the gate `parseTriggersResilient` and the evaluator read through) and reads as its template's own
 * sentence, priced. A line that fails the gate is dropped on read and never fires.
 *
 * Dec 9, 4:28 PM ET: six watches moved onto COMPOUNDER_ACCUMULATION through edit_triggers' setup_id got its two buys
 * with the average in `value` ("above sma200", "Choose an average is rising"), the agent's form, not the stored one:
 * the move sent the Writer's watch lines straight to the save, where the Writer's go through its tool's schema first.
 * The paths: the move on a watch and on a holding (edit_triggers' setup_id), the Writer's save (writerPlaybookWrites,
 * through the trigger field its save tool parses with), the fill (armHeldLadderOnFill's floor) and After the buy's
 * adds (edit_triggers by reference on a holding, a line already on the stock re-priced). Only the database and the
 * chart are doubled.
 */
import type { z } from "zod";
import { prismaDouble, replayTool, thesisRow, positionRow, openingOrderRow, agentConfigRow, accountRow, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import { PLAYBOOK_TEMPLATES, type Template } from "@/lib/agent/knowledge/playbook-templates";
import { isTheFloorTemplate, playbookRefs, pricedTemplate, type FillPrices } from "@/lib/agent/knowledge/playbooks";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import { triggerSchema, triggersInputArraySchema } from "@/lib/agent/triggers/schema";
import type { PriceStructure } from "@/lib/market-data/price-structure";
import type { Trigger } from "@/lib/agent/triggers/types";

/** A chart with a number for every key: a base, a gap up and a report day, swings above and below the buy, a flush. */
const CHART = {
  price: 100, base: { pivot: 105, low: 90 }, range: { high20: 106, low20: 92, high52w: 120, low52w: 70 },
  swings: { lastHigh: { price: 112, date: "2026-11-01" }, lastLow: { price: 93, date: "2026-11-06" } },
  flush: { low: { price: 88, date: "2026-10-20" }, higherLow: { price: 93, date: "2026-11-06" } },
  gaps: [{ date: "2026-11-03", direction: "UP", pct: 6, volumeRatio: 2, low: 95, mid: 97, high: 99 }],
  reportDay: { reportDate: "2026-11-02", hour: "amc", date: "2026-11-03", pct: 7, openPct: 6, spyPct: -1, volumeRatio: 2.4, low: 95, mid: 97, high: 99, sessionsAgo: 2 },
} as unknown as PriceStructure;
const EVENT = new Date("2027-01-21T00:00:00Z");
const BUY = 100;
const SALE = 92;
const THESIS = "the_stock";

const PLAYBOOKS = Object.keys(PLAYBOOK_TEMPLATES) as Array<keyof typeof PLAYBOOK_TEMPLATES>;
/** Another playbook to move from. */
const other = (id: string) => PLAYBOOKS.find((p) => p !== id)!;
const say = (t: unknown) => sentenceOf({ ...(t as object), id: "" } as Trigger);

/** Each template's sentence, priced from `at`, by its reason: what a line written from it reads as. */
function pricedSentences(templates: Template[], at: FillPrices): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const t of templates) {
    const priced = pricedTemplate(t, at);
    if ("missing" in priced) continue;
    out.set(t.rationale, (out.get(t.rationale) ?? new Set()).add(say(priced.trigger)));
  }
  return out;
}

/**
 * Every trigger on the stock parses with `triggerSchema`, and each line written from the playbook (by its reason) reads
 * as its template, priced. Returns how many playbook lines it checked.
 */
function expectReadable(triggers: unknown[], expected: Map<string, Set<string>>): number {
  let checked = 0;
  for (const t of triggers) {
    const parsed = triggerSchema.safeParse(t);
    expect({ trigger: t, parses: parsed.success, why: parsed.success ? null : parsed.error.issues[0]?.message }).toMatchObject({ parses: true });
    const want = expected.get((t as { rationale?: string }).rationale ?? "");
    if (!want || !parsed.success) continue;
    const sentence = sentenceOf(parsed.data as Trigger);
    expect({ rationale: (t as Trigger).rationale, sentence, isItsTemplate: want.has(sentence) }).toEqual({ rationale: (t as Trigger).rationale, sentence, isItsTemplate: true });
    checked++;
  }
  return checked;
}

async function editTriggersSchema(ctx: Record<string, unknown>): Promise<z.ZodTypeAny> {
  let schema!: z.ZodTypeAny;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    const { editTriggers } = await import("@/lib/agent/tools/edit-triggers");
    schema = (editTriggers({ runId: "r", userId: "u", accountId: "a", ...ctx } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
  });
  return schema;
}

async function editTriggers(row: Partial<Row>, args: Record<string, unknown>, ctx: Record<string, unknown>, position = false) {
  // A holding's position, linked to the thesis by its opening order, as every one is.
  const held = positionRow({ symbol: "AXGN", analystId: REPLAY_ANALYST_ID, status: "OPEN", avgCost: BUY, quantity: 10 });
  const r = await replayTool("edit-triggers", "editTriggers", {
    seed: {
      thesis: [thesisRow({ id: THESIS, ticker: "AXGN", direction: "LONG", analystId: REPLAY_ANALYST_ID, catalystDate: EVENT, ...row })],
      agentConfig: [agentConfigRow()],
      account: [accountRow()],
      ...(position ? { position: [held], order: [openingOrderRow(held, THESIS)] } : {}),
    },
    args,
    ctx,
    quotes: { AXGN: BUY },
    mocks: { "@/lib/proposals/fill-chart": () => ({ loadFillChart: async () => CHART }) },
  });
  return (r.db.store.thesis.find((t) => t.id === THESIS)!.triggers ?? []) as unknown[];
}

const floor = { id: "floor", action: "EXIT", predicate: { watch: "price", is: "below", value: SALE }, rationale: "The floor named with the buy.", source: "AGENT" };
const runCtx = { runMode: "RESEARCH_RUN", analystId: REPLAY_ANALYST_ID };
const watchLines = (templates: Template[]) => templates.filter((t) => t.writtenOn === "WATCH");
const holdingLines = (templates: Template[]) => templates.filter((t) => t.writtenOn !== "WATCH");

describe.each(PLAYBOOKS)("%s's lines, as each path writes them, parse and read as their template", (id) => {
  const templates = PLAYBOOK_TEMPLATES[id];

  it("the move on a watch (edit_triggers' setup_id): every one of its watch lines goes on, readable", async () => {
    const schema = await editTriggersSchema(runCtx);
    const after = await editTriggers({ status: "WATCHING", setupId: other(id), triggers: [] }, schema.parse({ thesis_id: THESIS, setup_id: id }) as Record<string, unknown>, runCtx);
    const expected = pricedSentences(watchLines(templates), { chart: CHART, buy: null, sale: null });
    expect(expectReadable(after, expected)).toBe(watchLines(templates).filter((t) => !("missing" in pricedTemplate(t, { chart: CHART, buy: null, sale: null }))).length);
  });

  it("the move on a holding (edit_triggers' setup_id): its holding lines go on, readable", async () => {
    const schema = await editTriggersSchema(runCtx);
    const after = await editTriggers({ status: "HOLDING", setupId: other(id), triggers: [floor] }, schema.parse({ thesis_id: THESIS, setup_id: id }) as Record<string, unknown>, runCtx, true);
    const lines = holdingLines(templates).filter((t) => !isTheFloorTemplate(t));
    const expected = pricedSentences(lines, { chart: CHART, buy: BUY, sale: SALE });
    // The chart prices every one of them, and the stock has only its floor: each goes on.
    expect(expectReadable(after, expected)).toBe(lines.length);
  });

  it("the Writer's save (writerPlaybookWrites, through its save tool's trigger field): its watch lines, readable", async () => {
    let add: Array<Record<string, unknown>> = [];
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
      jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: jest.fn(() => ({})), send: jest.fn() } }));
      const { writerPlaybookWrites } = await import("@/lib/agent/run-thesis-writer");
      add = writerPlaybookWrites({ direction: "LONG", setup_id: id, catalyst_date: EVENT.toISOString().slice(0, 10) }, { priceStructure: CHART }, null, () => templates).add;
    });
    // The pure writer's own output is what the stock is sent: a stored trigger, before any tool parses it.
    const expected = pricedSentences(watchLines(templates), { chart: CHART, buy: null, sale: null });
    expect(expectReadable(add, expected)).toBe(add.length);
    // And as record_thesis / update_thesis save it, through their trigger field.
    expect(expectReadable(triggersInputArraySchema.parse(add), expected)).toBe(add.length);
  });

  it("the fill (armHeldLadderOnFill): the floor named with the buy goes on as the playbook's floor reads, and the watch's other lines stay readable", async () => {
    const watch = await editTriggers({ status: "WATCHING", setupId: other(id), triggers: [] }, (await editTriggersSchema(runCtx)).parse({ thesis_id: THESIS, setup_id: id }) as Record<string, unknown>, runCtx);
    const db = prismaDouble({
      thesis: [thesisRow({ id: THESIS, ticker: "AXGN", status: "WATCHING", direction: "LONG", setupId: id, analystId: REPLAY_ANALYST_ID, triggers: watch })],
      agentConfig: [agentConfigRow({ autoStopOnBuy: null, autoStopPct: null })],
      account: [accountRow({ autoStopOnBuy: false })],
      thesisUpdate: [],
    } as never);
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: db }));
      const { armHeldLadderOnFill } = await import("@/lib/proposals/thesis-flips");
      await armHeldLadderOnFill({ analystId: REPLAY_ANALYST_ID, ticker: "AXGN", fillPrice: BUY, stopLoss: SALE, stopReason: "The floor named with the buy.", positionId: "p", via: "place_trade" });
    });
    const held = db.store.thesis.find((t) => t.id === THESIS)!;
    expect(held.status).toBe("HOLDING");
    const at = { chart: CHART, buy: BUY, sale: SALE };
    const floorTemplate = templates.find(isTheFloorTemplate);
    const expected = pricedSentences(watchLines(templates), { chart: CHART, buy: null, sale: null });
    if (floorTemplate) expected.set("The floor named with the buy.", new Set([say((pricedTemplate(floorTemplate, at) as { trigger: unknown }).trigger)]));
    // Every line on the stock is the playbook's: the watch's Reviews it kept, and the floor.
    expect(expectReadable(held.triggers as unknown[], expected)).toBe((held.triggers as unknown[]).length);
    if (floorTemplate) expect((held.triggers as Trigger[]).map((t) => sentenceOf(t))).toContain(say((pricedTemplate(floorTemplate, at) as { trigger: unknown }).trigger));
  });

  it("After the buy's adds (each holding line by its reference; the floor already on is re-priced): readable", async () => {
    const refs = playbookRefs(templates).filter((r) => r.template.writtenOn !== "WATCH").map((r) => ({ playbook_trigger: r.ref }));
    if (!refs.length) return;
    const ctx = { runMode: "AFTER_BUY", analystId: REPLAY_ANALYST_ID, runStock: { ticker: "AXGN", thesisId: THESIS, triggerId: "" } };
    const after = await editTriggers({ status: "HOLDING", setupId: id, triggers: [floor] }, { thesis_id: THESIS, add: refs }, ctx, true);
    const expected = pricedSentences(holdingLines(templates), { chart: CHART, buy: BUY, sale: SALE });
    expect(expectReadable(after, expected)).toBe(refs.length);
  });
});
