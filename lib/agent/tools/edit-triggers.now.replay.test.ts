/**
 * Review 4.2 (edit_triggers), the reply's facts, through the real tool on a
 * trigger run: the call ends with the stock's triggers against the price
 * (`now`), each saved line says what a fire does, an id the stock doesn't have
 * comes back with the stock's ids, and a removal says why.
 *
 * PANW 2026-11-30, morning run at $393.29: the buy re-sent at $350.52 sat
 * 10.9% under the price and a cent above "Stop watching if below $350.51 ·
 * only on the close", and the reply said "Buy: wording updated". BWXT
 * 2026-11-19: a Stop watching line saved with "worth reviewing immediately",
 * and nothing said a fire ends the watch with no run. 4 tries since Nov 17
 * named an id the stock doesn't carry and were told only that.
 */
import type { z } from "zod";
import { replayTool, thesisRow, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import { splitRefused } from "@/lib/agent/triggers/each";

const THESIS = "panw_watch";
const RUN = { runMode: "INTRADAY_TACTICAL", analystId: REPLAY_ANALYST_ID, runStock: { ticker: "PANW", thesisId: THESIS, triggerId: "" } };
const WATCH = [
  { id: "buy", action: "ENTER", source: "AGENT", predicate: { watch: "price", is: "below", value: 350.52 }, rationale: "The pullback to the October shelf." },
  { id: "sw", action: "STOP_WATCHING", source: "AGENT", predicate: { watch: "price", is: "below", value: 350.51, settings: { close: true } }, rationale: "A close under the shelf breaks the base." },
];
const call = (args: Record<string, unknown>) =>
  replayTool("edit-triggers", "editTriggers", {
    seed: { thesis: [thesisRow({ id: THESIS, ticker: "PANW", status: "WATCHING", direction: "LONG", analystId: REPLAY_ANALYST_ID, triggers: WATCH as Row[] })] },
    args,
    ctx: RUN,
    quotes: { PANW: 393.29 },
  });
const data = (r: Awaited<ReturnType<typeof call>>) => r.result.data as { now?: string[]; trigger_ops?: Array<{ id: string; ok: boolean; saved?: string; reason?: string }> };

describe("the reply ends with the stock's triggers against the price", () => {
  it("PANW 11-30: a buy's reason edit comes back with the buy 10.9% under the price and its Stop watching line beside it", async () => {
    const r = await call({ edit: [{ id: "buy", rationale: "Still the October shelf." }] });
    expect(data(r).now).toEqual([
      "PANW now, $393.29:",
      "Buy if below $350.52: $350.52, $42.77 (10.9%) under the price.",
      "Stop watching if below $350.51 · only on the close: $350.51, $42.78 (10.9%) under the price.",
    ]);
  });

  it("BBIO 11-19: taking the buy off says the watch has no buy left (with why it came off)", async () => {
    const r = await call({ remove: [{ id: "buy", reason: "No price worth waiting for until the readout." }] });
    expect(data(r).now?.at(-1)).toBe("No buy: nothing on PANW can buy it.");
  });
});

describe("each saved line says what a fire does", () => {
  it("BWXT 11-19: a Stop watching line says the stock leaves the watchlist and no agent looks", async () => {
    const r = await call({ add: [{ action: "STOP_WATCHING", predicate: { watch: "price", is: "below", value: 360, settings: { close: true } }, rationale: "Worth reviewing immediately." }] });
    const saved = data(r).trigger_ops?.find((o) => o.ok)?.saved ?? "";
    expect(saved).toContain("· when it fires: the stock leaves the watchlist and no agent looks —");
  });
});

describe("an id the stock doesn't carry", () => {
  it("comes back with the stock's own ids and sentences", async () => {
    const r = await call({ edit: [{ id: "the-buy-trigger-id", rationale: "x" }] });
    expect(data(r).trigger_ops?.[0].reason).toBe(
      'Trigger the-buy-trigger-id is not on this stock. Its triggers are buy ("Buy if below $350.52"); sw ("Stop watching if below $350.51 · only on the close").',
    );
  });
});

describe("a removal says why", () => {
  it("the schema asks for the reason", async () => {
    let schema!: z.ZodTypeAny;
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
      const { editTriggers } = await import("./edit-triggers");
      schema = (editTriggers({ runId: "r", userId: "u", accountId: "a", ...RUN } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
    });
    const refused = (remove: unknown[]) => splitRefused(schema.parse({ remove }) as never).refused;
    expect(refused([{ id: "buy" }])).toEqual([expect.objectContaining({ op: "remove", id: "buy", ok: false, reason: expect.stringMatching(/^reason: /) })]);
    expect(refused([{ id: "buy", reason: "The base broke." }])).toEqual([]);
  });
});

describe("a line's distance in normal days", () => {
  it("GEV 12-17: a line saved at $765 under $802 comes back 4.6% under, 0.8 of GEV's $46 normal day", async () => {
    const r = await replayTool("edit-triggers", "editTriggers", {
      seed: { thesis: [thesisRow({ id: "gev_watch", ticker: "GEV", status: "WATCHING", direction: "LONG", analystId: REPLAY_ANALYST_ID, triggers: [] })] },
      args: { add: [{ action: "ENTER", predicate: { watch: "price", is: "below", value: 765 }, rationale: "The pullback to the breakout shelf." }] },
      ctx: { ...RUN, runStock: { ticker: "GEV", thesisId: "gev_watch", triggerId: "" } },
      quotes: { GEV: 802 },
      mocks: { "@/lib/market-data/load-indicators": () => ({ loadIndicatorSnapshots: async () => new Map([["GEV", { atr14: 46 }]]) }) },
    });
    expect(data(r).now?.[1]).toBe("Buy if below $765: $765.00, $37.00 (4.6%) under the price, 0.8 of a normal day's $46.00 move.");
  });
});
