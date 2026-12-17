/**
 * A trim's size is its size in every On fire mode.
 *
 * NVDA (PEAD, LIVE, 33 shares at $218.23) carried the setup's 2R partial,
 * "Trim if up 16.6% from what we paid", written at the fill. Here the owner has
 * set its size to 30%. Auto sells 30%. Send to Agent tells the analyst
 * "Trim 30%", and its sale sells 30% unless the run names another
 * size. The morning run reads the same sentence on the stock's trigger line.
 *
 * Real handlers; the model is captured, never called.
 */
import { prismaDouble, replayTool, thesisRow, agentConfigRow, accountRow, positionRow } from "@/lib/replay";
import { endedFailed } from "@/lib/replay/ended-failed";
import { triggerForAgent } from "@/lib/agent/triggers/format";

/** The first turn as the model is sent it: the text, or its up-front reads and the message (lib/agent/engine/calls.ts). */
const firstTurnText = (a: { prompt?: string; messages?: Array<{ content: unknown }> }) => a.prompt ?? (a.messages ?? []).map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n\n");

const PEAD = "cmnhxpjio000004jvox6kl6c7";
const TRIM = { id: "5fbb5cdb-e4b3-4559-8703-eaf75798ae79", action: "TRIM", source: "DEFAULT", predicate: { is: "above", value: 16.6, watch: "move", variable: "entry" }, rationale: "Up 16.6% from entry: 2R on a 8.3% stop.", trimPct: 30 };

const seed = (fireMode: string) => ({
  thesis: [thesisRow({ id: "cmtg9nbdy000204jpc6cwawgg", ticker: "NVDA", status: "HOLDING", direction: "LONG", horizon: "TARGET", analystId: PEAD, triggers: [{ ...TRIM, fireMode }] })],
  position: [positionRow({ id: "cmtha1mcg000804kyrns3lpjg", symbol: "NVDA", analystId: PEAD, environment: "LIVE", quantity: 33, initialQty: 33, avgCost: 218.2259, peakPrice: 255.1, openedAt: new Date("2026-08-31T13:53:39.975Z") })],
  agentConfig: [agentConfigRow({ id: PEAD, name: "PEAD Specialist", tradingEnvironment: "LIVE" })],
  account: [accountRow({ requireApprovalBuysLive: true, requireApprovalSellsLive: true })],
});

/** One fire through the trigger run: the tools' context, the trade tool called, and what the model was told. */
async function fire(fireMode: string) {
  const db = prismaDouble(seed(fireMode));
  const told: string[] = [];
  const toolCalls: Array<{ tool: string; args: Record<string, unknown> }> = [];
  const contexts: Array<Record<string, unknown>> = [];
  await jest.isolateModulesAsync(async () => {
    let handler: ((ctx: unknown) => Promise<unknown>) | undefined;
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    // The stock's row and chart (lib/agent/stock-part.ts), stood in: its live quote is a network read.
    jest.doMock("@/lib/agent/stock-part", () => ({ loadStockPart: async (t: string) => `## $${t}, its row and chart\n(a stand-in)` }));
    // The block's market numbers, stood in, so the run never asks a vendor for real.
    jest.doMock("@/lib/market-data/load-market-numbers", () => ({ loadMarketNumbers: async () => jest.requireActual("@/lib/agent/__fixtures__/market-numbers-standin").STANDIN_MARKET_NUMBERS }));
    jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: (_c: unknown, _t: unknown, fn: typeof handler) => ((handler = fn), {}), send: jest.fn() } }));
    jest.doMock("ai", () => ({ ...jest.requireActual("ai"),
      generateText: jest.fn(async (a: { system?: string; prompt?: string; messages?: Array<{ content: unknown }> }) => {
        told.push(String(a.system), firstTurnText(a));
        return { steps: [], response: { messages: [] }, text: "" };
      }),
      stepCountIs: () => () => false,
    }));
    jest.doMock("@/lib/agent/model", () => ({ toolsByName: (_m: string, names: readonly string[], set: Record<string, unknown>) => Object.fromEntries(names.filter((n) => set[n] != null).map((n) => [n, set[n]])), toolsForModel: (_m: string, _a: unknown, t: unknown) => t, modelFor: () => ({}) }));
    jest.doMock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => null }));
    jest.doMock("@/lib/agent/tools", () => ({
      createResearchTools: (ctx: Record<string, unknown>) => {
        contexts.push(ctx);
        const tool = (name: string) => ({ execute: jest.fn(async (args: Record<string, unknown>) => (toolCalls.push({ tool: name, args }), { ok: true, summary: "Proposed" })) });
        return { sell: tool("sell"), get_stocks: { execute: async () => ({ ok: false }) }, get_trades: { execute: async () => ({ ok: false }) } };
      },
    }));
    await import("@/lib/inngest/functions/tactical-run");
    await handler!({
      event: { data: { thesisId: "cmtg9nbdy000204jpc6cwawgg", triggerId: TRIM.id, analystId: PEAD, ticker: "NVDA", action: "TRIM", firedPrice: 254.6 } },
      step: { run: async (_n: string, fn: () => Promise<unknown>) => JSON.parse(JSON.stringify((await fn()) ?? null)), sendEvent: jest.fn() },
    }).catch(endedFailed);
  });
  for (const m of ["ai", "@/lib/agent/model", "@/lib/agent/tools", "@/lib/actions/api-keys.actions", "@/lib/inngest/client", "@/lib/prisma"]) jest.dontMock(m);
  return { told: told.join("\n"), toolCalls, contexts };
}

/** The real sell, in a trigger run woken (or not) by the trim. */
async function trim(args: Record<string, unknown>, firedTrim?: { ticker: string; pct: number }) {
  const { db } = await replayTool("sell", "sell", {
    seed: seed("ASK_NOW"),
    args: { ticker: "NVDA", ...args },
    ctx: { analystId: PEAD, runMode: "INTRADAY_TACTICAL", runEnvironment: "LIVE", ...(firedTrim ? { firedTrim } : {}) },
    quotes: { NVDA: 254.6 },
    mocks: { "@/lib/notify/proposal-push": () => ({ sendProposalPendingPush: async () => undefined }), "@/lib/emails/proposal-pending": () => ({ sendProposalPendingEmail: async () => undefined }) },
  });
  for (const m of ["@/lib/prisma", "@/lib/alpaca", "@/lib/actions/finnhub.actions", "@/lib/agent/research-helpers", "@/lib/inngest/client", "@/lib/notify/proposal-push", "@/lib/emails/proposal-pending"]) jest.dontMock(m);
  return db.store.order as Array<{ intent: string; quantity: number; status: string }>;
}

beforeEach(() => {
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("NVDA's trim, sized 30%, in every mode", () => {
  it("Auto sells 30% with no analyst deciding; the analyst is then asked to write it up, not to decide", async () => {
    const r = await fire("DO_IT");
    expect(r.toolCalls).toEqual([{ tool: "sell", args: expect.objectContaining({ ticker: "NVDA", percent: 30 }) }]);
    expect(r.told).toContain("## What your note says");
    expect(r.told).not.toContain("## Decision framework");
  });

  it("Send to Agent tells the analyst \"Trim 30%\", and its tools carry the size", async () => {
    const r = await fire("ASK_NOW");
    expect(r.told).toContain("Trim 30% if up 16.6% from what we paid");
    expect(r.told).toMatch(/A trigger fired on \$NVDA: "Trim 30% if [^"]+"/);
    expect(r.contexts.at(-1)).toMatchObject({ firedTrim: { ticker: "NVDA", pct: 30 } });
  });

  it("the run's sale with no size sells 30% (9 of 33 shares); a size it names stands; with no trim behind it, all of it", async () => {
    expect(await trim({}, { ticker: "NVDA", pct: 30 })).toMatchObject([{ intent: "PARTIAL_CLOSE", quantity: 9, status: "AWAITING_APPROVAL" }]);
    expect(await trim({ percent: 50 }, { ticker: "NVDA", pct: 30 })).toMatchObject([{ intent: "PARTIAL_CLOSE", quantity: 16 }]);
    expect(await trim({})).toMatchObject([{ intent: "CLOSE", quantity: 33 }]);
  });

  it("Flag for Review: the morning run's trigger line says the size", () => {
    expect(triggerForAgent({ ...TRIM, fireMode: "NEXT_MORNING" }).says).toBe("Trim 30% if up 16.6% from what we paid");
    expect(triggerForAgent({ ...TRIM, trimPct: undefined }).says).toBe("Trim 50% if up 16.6% from what we paid");
  });
});
