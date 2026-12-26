/**
 * A flag holding's "a close back under the flag's high" is priced from the high its buy broke out over, not the newest
 * 20-day high: once the stock has broken out, that one is the breakout's own, above what we paid.
 *
 * PANW (Tech Leaders, MOMENTUM_FLAG), December 2026: the buy waited above $481.24, the Dec 8 high, and fired Dec 22 at
 * $485.84. The stock had traded to $503.50 on Dec 18, so code would have written "Sell if below $503.50 · only on the
 * close" on a holding bought under it, true at its first close. Only the database and the bars are doubled: the chart is
 * computed from PANW's real daily bars, Nov 18 to Dec 21, after 30 flat sessions.
 */
import type { z } from "zod";
import { replayTool, thesisRow, thesisUpdateRow, positionRow, openingOrderRow, agentConfigRow, accountRow, triggerSentences, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import { PLAYBOOK_TEMPLATES } from "@/lib/agent/knowledge/playbook-templates";
import { playbookRefs, pricedTemplate } from "@/lib/agent/knowledge/playbooks";
import { computePriceStructure, type DailyBar } from "@/lib/market-data/price-structure";
import type { Trigger } from "@/lib/agent/triggers/types";

/** PANW's sessions, Nov 18 to Dec 21, 2026: open, high, low, close, volume. */
const PANW = `
2026-11-18 313.75 342.36 311.63 339.92 17242876
2026-11-19 355.81 370 350.52 361.73 19192927
2026-11-20 359.04 366.79 341.501 343.32 12545581
2026-11-23 361.82 367.24 350.51 353.43 10183091
2026-11-24 349 358.88 346.44 352.99 5998818
2026-11-25 339 358.275 337.23 356.14 6695894
2026-11-27 343.44 367.258 338.57 366.76 5334875
2026-11-30 379.005 411.85 378.01 403.96 12303572
2026-12-01 394.46 404.8 386.445 397.57 7752243
2026-12-02 391.63 407.05 386.45 404.58 5736800
2026-12-03 446.39 474.29 444.9125 461.91 20069662
2026-12-04 461.285 473.95 455.07 466.61 9416480
2026-12-07 474.28 476 445.46 455.14 9395452
2026-12-08 459.67 481.24 458 471.11 10143729
2026-12-09 458.49 466.98 451.24 455.87 8101367
2026-12-10 447.55 461.15 437.3 439.12 6661244
2026-12-11 441 458.42 432.5 439.82 8199792
2026-12-14 427.59 452.33 425.4 430.13 6007971
2026-12-15 436.175 448.115 420.49 439.64 6097268
2026-12-16 449.52 459.26 439.7 455.27 7477638
2026-12-17 462.59 466.89 451.73 465.99 5936179
2026-12-18 479.685 503.5 479.33 487.45 15423348
2026-12-21 499.5 501.66 479.29 493.26 7455476`
  .trim()
  .split("\n")
  .map((l) => {
    const [date, o, h, lo, c, v] = l.split(" ");
    return { date, open: +o, high: +h, low: +lo, close: +c, volume: +v } as DailyBar;
  });

const BEFORE: DailyBar[] = Array.from({ length: 30 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 9, 5 + Math.floor((i * 7) / 5)));
  return { date: d.toISOString().slice(0, 10), open: 312, high: 315, low: 309, close: 312, volume: 6_000_000 };
});
const PRICE = 485.84;
const CHART = computePriceStructure({ bars: [...BEFORE, ...PANW], price: PRICE })!;
const THESIS = "panw";
const OPENED = new Date("2026-12-22T15:30:00Z");

/** The buy as it fired on Dec 22, word for word. */
const THE_BUY = { match: "all", conditions: [{ is: "above", value: 481.24, watch: "price" }, { value: 1.5, watch: "volume" }, { is: "below", value: 505.3, watch: "price" }] };
/** A pullback buy: it names no price. */
const A_PULLBACK = { match: "all", conditions: [{ is: "near", value: 2, watch: "move", variable: "sma50" }, { is: "above", watch: "trend", variable: "sma50" }] };

const FLOOR = { id: "floor", action: "EXIT", source: "SYSTEM", fireMode: "DO_IT", predicate: { watch: "price", is: "below", value: 446.97 }, rationale: "8% under the buy." } as unknown as Trigger;
const refs = playbookRefs(PLAYBOOK_TEMPLATES.MOMENTUM_FLAG);
const failedFlag = refs.find((r) => r.template.action === "EXIT" && JSON.stringify(r.template.predicate).includes("{flagHigh}"))!;
const theBuy = refs.find((r) => r.template.action === "ENTER")!;
const AFTER_BUY = { runMode: "AFTER_BUY", analystId: REPLAY_ANALYST_ID, runStock: { ticker: "PANW", thesisId: THESIS, triggerId: "" } };

/** After the buy puts the failed-flag line on PANW, whose buy answered `fired` (null: no trigger led to it) and was made on `boughtOn`. */
async function afterTheBuy(fired: unknown, boughtOn = "MOMENTUM_FLAG") {
  let schema!: z.ZodTypeAny;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    const { editTriggers } = await import("@/lib/agent/tools/edit-triggers");
    schema = (editTriggers({ runId: "r", userId: "u", accountId: "a", ...AFTER_BUY } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
  });
  const held = positionRow({ symbol: "PANW", analystId: REPLAY_ANALYST_ID, status: "OPEN", avgCost: PRICE, quantity: 10, openedAt: OPENED });
  return replayTool("edit-triggers", "editTriggers", {
    seed: {
      thesis: [thesisRow({ id: THESIS, ticker: "PANW", status: "HOLDING", direction: "LONG", setupId: "MOMENTUM_FLAG", analystId: REPLAY_ANALYST_ID, triggers: [FLOOR] } as Partial<Row>)],
      position: [held],
      order: [openingOrderRow(held, THESIS, { expectation: { setupId: boughtOn, from: PRICE, to: 583, tradingDays: 30, floor: 446.97 }, ...(fired ? { triggerIds: ["buy"] } : {}) })],
      thesisUpdate: fired ? [thesisUpdateRow({ id: "fire", thesisId: THESIS, type: "TRIGGER_FIRED", triggerId: "buy", triggerAction: "ENTER", triggerCondition: fired, timestamp: OPENED })] : [],
      agentConfig: [agentConfigRow()],
      account: [accountRow()],
    },
    args: schema.parse({ thesis_id: THESIS, add: [{ playbook_trigger: failedFlag.ref, reason: "A close back inside the flag says the breakout failed." }] }) as Record<string, unknown>,
    ctx: AFTER_BUY,
    quotes: { PANW: PRICE },
    mocks: { "@/lib/proposals/fill-chart": () => ({ loadFillChart: async () => CHART }) },
  });
}
const sentences = (r: Awaited<ReturnType<typeof afterTheBuy>>) => triggerSentences(r.db.store.thesis.find((t) => t.id === THESIS)!);

describe("a flag holding's failed-flag sale", () => {
  it("sits at the $481.24 the buy broke out over, under the $485.84 paid, not at the breakout's own $503.50", async () => {
    expect(CHART.range.high20).toBe(503.5);
    const r = await afterTheBuy(THE_BUY);
    expect(r.crashed).toBe(false);
    expect(r.refused).toBe(false);
    expect(sentences(r)).toContain("Sell if below $481.24 · only on the close");
    expect(sentences(r)).toContain("Sell if below $446.97");
  });

  it.each([
    ["a buy no trigger led to", null, "MOMENTUM_FLAG"],
    ["a buy whose trigger named no price", A_PULLBACK, "MOMENTUM_FLAG"],
    ["a stock bought on a breakout, on the flag now", THE_BUY, "BASE_BREAKOUT"],
  ])("%s reads the newest 20-day high", async (_, fired, boughtOn) => {
    expect(sentences(await afterTheBuy(fired, boughtOn))).toContain("Sell if below $503.50 · only on the close");
  });

  it("a watch's buy is priced from the newest 20-day high", () => {
    expect(pricedTemplate(theBuy.template, { chart: CHART, buy: null, sale: null })).toMatchObject({ trigger: { predicate: { conditions: [{ value: 503.5 }, { value: 1.5 }, { value: 528.68 }] } } });
  });
});
