/**
 * A holding's gap lines are priced from the gap its buy was made on, not the newest gap on the chart.
 *
 * AAON (PEAD Specialist, EPISODIC_PIVOT), 2026: the watch was written Nov 17 on the Nov 13 gap (open $83.88, up 6.4%
 * on the $78.80 close; low $78.64, mid $82.31, high $85.99), with "Buy if above $85.99" and "Stop watching if below
 * $67.72 · only on the close". On Dec 9 the stock gapped again on a $400M buyback (open $89.48 on an $86.49 close;
 * low $88.06, mid $90.49, high $92.92), not playbook news. The buy fired Dec 11 at 11:00 and 81 shares filled at
 * $86.39; the fill took the buy and the Stop watching off and wrote the owner's stop, "Sell if below $79.48". At
 * 11:20 After the buy put on H2, "a close below the gap day's middle", which code priced from the newest gap: $90.49,
 * above the buy, true the moment it was written. It fired at the 16:20 close pass (AAON closed $85.62) and the trigger
 * run wrote "held but shaky" about a level the stock never held. The stock's line is the Nov 13 gap's middle, $82.31.
 *
 * The rule (gapOfTheLines, lib/market-data/price-structure.ts): the gap up on the chart whose high, middle or low is a
 * price one of the stock's own lines names; else the newest gap up on the chart as it stood the day the stock's
 * thesis was written; else, as before, the newest gap up in the last 10 sessions. The chart's own gaps line, what a
 * watch's buy reads, is unchanged. Only the database and the bars are doubled: the chart is computed from AAON's
 * real daily bars, Nov 5 to Dec 10, after 30 flat sessions.
 */
import type { z } from "zod";
import { replayTool, thesisRow, positionRow, openingOrderRow, agentConfigRow, accountRow, triggerSentences, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import { PLAYBOOK_TEMPLATES } from "@/lib/agent/knowledge/playbook-templates";
import { playbookRefs, pricedTemplate } from "@/lib/agent/knowledge/playbooks";
import { computePriceStructure, gapOfTheLines, type DailyBar } from "@/lib/market-data/price-structure";
import type { Trigger } from "@/lib/agent/triggers/types";

/** AAON's sessions, Nov 5 to Dec 10, 2026: open, high, low, close, volume. */
const AAON = `
2026-11-05 55.61 56.8399 53.125 54.42 2613285
2026-11-06 58.15 58.78 54.3 57.19 1610061
2026-11-09 58.44 63.695 57.34 62.87 1848226
2026-11-10 71.64 80.19 67.72 75.01 5029527
2026-11-11 76.95 79.9299 75.87 76.33 1536653
2026-11-12 74.63 81.61 73.5 78.8 1301041
2026-11-13 83.88 85.99 78.6399 80.25 1463584
2026-11-16 78.88 82.15 76.37 78.2 1088284
2026-11-17 78.81 81.12 77 78.71 1029594
2026-11-18 78.79 80.34 76.41 79.8 1023699
2026-11-19 81.78 82.135 75.38 77.08 991501
2026-11-20 75.06 76.72 73.895 75.21 1607185
2026-11-23 81.23 82.565 78.715 80.16 959284
2026-11-24 79.11 79.16 74.76 75.05 1871019
2026-11-25 72.28 76.395 71.41 75.73 1191434
2026-11-27 78.17 78.17 75.135 75.9 380481
2026-11-30 77.65 80.15 77.08 79.85 1197810
2026-12-01 81.06 82.5 79.97 82.15 950088
2026-12-02 80.65 83.67 80.31 83.12 860056
2026-12-03 83.25 86.43 82.74 84.53 906238
2026-12-04 81.73 81.97 74.6 78.44 1852865
2026-12-07 79.495 85 77.3843 81.51 1636817
2026-12-08 83.475 86.58 82.48 86.49 1716703
2026-12-09 89.48 92.92 88.06 89.95 2387896
2026-12-10 88.58 89.552 82.19 82.69 1279471`
  .trim()
  .split("\n")
  .map((l) => {
    const [date, o, h, lo, c, v] = l.split(" ");
    return { date, open: +o, high: +h, low: +lo, close: +c, volume: +v } as DailyBar;
  });

/** Thirty flat sessions before, each opening on the prior close: no gap in them. */
const BEFORE: DailyBar[] = Array.from({ length: 30 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 8, 24 + Math.floor((i * 7) / 5)));
  return { date: d.toISOString().slice(0, 10), open: 55, high: 55.6, low: 54.5, close: 55, volume: 1_000_000 };
});
const BARS = [...BEFORE, ...AAON];
/** The live price when After the buy ran, 11:20 on Dec 11. */
const PRICE = 86.31;
const PAID = 86.3875;
const THESIS = "aaon";
/** Written Nov 17, 7:11 PM Eastern. */
const WRITTEN_NOV_17 = new Date("2026-11-18T00:11:00Z");

const NOV_13 = { date: "2026-11-13", direction: "UP", low: 78.64, mid: 82.31, high: 85.99 };
const DEC_9 = { date: "2026-12-09", direction: "UP", low: 88.06, mid: 90.49, high: 92.92 };

/** What AAON carried when After the buy ran: the owner's stop from the fill, and the watch's report review. */
const HELD: Trigger[] = [
  { id: "floor", action: "EXIT", source: "PRINCIPAL", fireMode: "DO_IT", predicate: { watch: "price", is: "below", value: 79.48 }, rationale: "Sell if below $79.48. You set this." },
  { id: "report", action: "REVIEW", source: "AGENT", fireMode: "NEXT_MORNING", predicate: { watch: "report", is: "before", value: 7 }, rationale: "Review a week before the Q4 report." },
] as unknown as Trigger[];

const EP = PLAYBOOK_TEMPLATES.EPISODIC_PIVOT;
const gapMid = playbookRefs(EP).find((r) => JSON.stringify(r.template.predicate).includes("{gapDayMid}"))!;
const AFTER_BUY = { runMode: "AFTER_BUY", analystId: REPLAY_ANALYST_ID, runStock: { ticker: "AAON", thesisId: THESIS, triggerId: "" } };

describe("the gap a stock's lines were priced from (gapOfTheLines)", () => {
  it("AAON on Dec 11: the owner's stop names no gap, so the gap newest on the chart the day the watch was written, Nov 13", () => {
    expect(gapOfTheLines(BARS, { prices: [79.48], writtenOn: "2026-11-17" })).toMatchObject(NOV_13);
  });

  it("a line at the gap's low names it, whenever the thesis was written", () => {
    expect(gapOfTheLines(BARS, { prices: [78.64, 79.48], writtenOn: "2026-10-01" })).toMatchObject(NOV_13);
  });

  it("the buy line at the gap's high names it", () => {
    expect(gapOfTheLines(BARS, { prices: [85.99], writtenOn: null })).toMatchObject(NOV_13);
  });

  it("a thesis written after the second gap, with no line naming one, reads the second gap", () => {
    expect(gapOfTheLines(BARS, { prices: [], writtenOn: "2026-12-10" })).toMatchObject(DEC_9);
  });

  it("no line and no written day: none, and the chart's newest gap stands", () => {
    expect(gapOfTheLines(BARS, { prices: [], writtenOn: null })).toBeNull();
    expect(gapOfTheLines(BARS, { prices: [1], writtenOn: "2026-09-01" })).toBeNull();
  });

  it("the chart's own gaps line is unchanged: on Dec 11 the newest gap up is Dec 9, what a new watch's buy reads", () => {
    const chart = computePriceStructure({ bars: BARS, price: PRICE })!;
    expect(chart.gaps.find((g) => g.direction === "UP")).toMatchObject(DEC_9);
    expect(chart.linesGap).toBeUndefined();
    expect(pricedTemplate(gapMid.template, { chart, buy: PAID, sale: 79.48 })).toMatchObject({ trigger: { predicate: { value: 90.49 } } });
  });

  it("read with the stock's lines, the same chart prices the holding's review at the Nov 13 gap's middle, $82.31", () => {
    const chart = computePriceStructure({ bars: BARS, price: PRICE, lines: { prices: [79.48], writtenOn: "2026-11-17" } })!;
    expect(chart.linesGap).toMatchObject(NOV_13);
    expect(pricedTemplate(gapMid.template, { chart, buy: PAID, sale: 79.48 })).toMatchObject({ trigger: { predicate: { value: 82.31 } } });
  });
});

async function editTriggersSchema(ctx: Record<string, unknown>): Promise<z.ZodTypeAny> {
  let schema!: z.ZodTypeAny;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    const { editTriggers } = await import("@/lib/agent/tools/edit-triggers");
    schema = (editTriggers({ runId: "r", userId: "u", accountId: "a", ...ctx } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
  });
  return schema;
}

/** After the buy's call on AAON, word for word: H2 with its reason. The thesis was written on `createdAt`. */
async function afterTheBuyAdds(createdAt: Date) {
  const schema = await editTriggersSchema(AFTER_BUY);
  const held = positionRow({ symbol: "AAON", analystId: REPLAY_ANALYST_ID, status: "OPEN", avgCost: PAID, quantity: 81 });
  return replayTool("edit-triggers", "editTriggers", {
    seed: {
      thesis: [thesisRow({ id: THESIS, ticker: "AAON", status: "HOLDING", direction: "LONG", setupId: "EPISODIC_PIVOT", analystId: REPLAY_ANALYST_ID, triggers: HELD, createdAt } as Partial<Row>)],
      position: [held],
      order: [openingOrderRow(held, THESIS)],
      agentConfig: [agentConfigRow()],
      account: [accountRow()],
    },
    args: schema.parse({
      thesis_id: THESIS,
      add: [{ playbook_trigger: gapMid.ref, reason: "A close below the gap day's middle would say this reclaim is failing even before the hard floor breaks, so I want a same-day look before the loss widens." }],
    }) as Record<string, unknown>,
    ctx: AFTER_BUY,
    quotes: { AAON: PRICE },
    // The bars are AAON's; the chart is computed from them as the loader does, with the lines the caller sends.
    mocks: { "@/lib/proposals/fill-chart": () => ({ loadFillChart: async (_ticker: string, lines?: Parameters<typeof computePriceStructure>[0]["lines"]) => computePriceStructure({ bars: BARS, price: PRICE, lines }) }) },
  });
}

const stored = (r: Awaited<ReturnType<typeof afterTheBuyAdds>>) => r.db.store.thesis.find((t) => t.id === THESIS)!;
const now = (r: Awaited<ReturnType<typeof afterTheBuyAdds>>) => ((r.result.data as { now?: string[] } | undefined)?.now ?? []).join("\n");

describe("After the buy's H2 on AAON, Dec 11, 2026", () => {
  it("the holding's review line is priced at the Nov 13 gap's middle, $82.31, under the $86.39 buy", async () => {
    const r = await afterTheBuyAdds(WRITTEN_NOV_17);
    expect(r.crashed).toBe(false);
    expect(r.refused).toBe(false);
    const after = triggerSentences(stored(r));
    expect(after).toContain("Review if below $82.31 · only on the close");
    expect(after.join("\n")).not.toContain("90.49");
    // The floor the fill wrote is as it was.
    expect(after).toContain("Sell if below $79.48");
    expect(now(r)).toContain("Review if below $82.31 · only on the close: $82.31, $4.00 (4.6%) under the price.");
  });

  it("a thesis written Dec 10, with no line naming a gap, reads the Dec 9 gap, and the reply says the line is already true, in numbers", async () => {
    const r = await afterTheBuyAdds(new Date("2026-12-10T15:00:00Z"));
    expect(r.crashed).toBe(false);
    expect(triggerSentences(stored(r))).toContain("Review if below $90.49 · only on the close");
    expect(now(r)).toContain("Review if below $90.49 · only on the close: $90.49, $4.18 (4.8%) above the price; true at today's price: it fires at the 4:20 PM check if the stock closes past it.");
  });
});
