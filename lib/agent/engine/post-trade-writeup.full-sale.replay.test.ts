/**
 * The Auto write-up after a full sale reads its stock (ER-150 item 7 review). The fill retires the thesis
 * (status RETIRED, retiredReason SOLD, lib/proposals/thesis-flips.ts) and can land before the write-up's context
 * is read. Its up-front call is get_stocks on the thesis's id at any status (lib/agent/engine/agents/post-trade-writeup.ts),
 * so the write-up still gets the stock's table line, its price and its row; a read by ticker among the live stocks finds
 * only its market row.
 */
import { replayTool, thesisRow, positionRow, REPLAY_ACCOUNT_ID, REPLAY_ANALYST_ID, REPLAY_USER_ID } from "@/lib/replay";
import { THESIS_STATUSES } from "@/lib/thesis-status";
import type { UpFrontRun } from "./types";
import { makeCalls } from "./calls";
import { POST_TRADE_WRITEUP } from "./agents/post-trade-writeup";

jest.setTimeout(30_000);

const NOW = new Date("2026-11-20T16:00:00Z");
beforeEach(() => jest.useFakeTimers({ now: NOW, doNotFake: ["setTimeout", "setInterval", "setImmediate", "clearTimeout", "clearInterval", "nextTick", "queueMicrotask"] }));
afterEach(() => jest.useRealTimers());

/** MU, sold in full at $650 this morning: the fill has retired its thesis and closed its position. */
const seed = () => ({
  thesis: [
    thesisRow({
      id: "t_mu", ticker: "MU", status: "RETIRED", retiredReason: "SOLD", closedAt: new Date("2026-11-20T15:31:00Z"), closeReason: "Sold at the floor.",
      triggers: [{ id: "trg_floor", action: "EXIT", source: "AGENT", predicate: { watch: "price", is: "below", value: 655 }, rationale: "Below the 50-day." }],
    }),
  ],
  position: [positionRow({ id: "pos_mu", symbol: "MU", status: "CLOSED", quantity: 0, initialQty: 20, avgCost: 600, closedAt: new Date("2026-11-20T15:31:00Z"), closePrice: 650, realizedPnl: 1000 })],
});

/** The run's get_stocks: the tool as it is made, answering with the replay's read. */
async function getStocksOver(result: unknown) {
  let mod: typeof import("@/lib/agent/tools/get-stocks") | undefined;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    mod = await import("@/lib/agent/tools/get-stocks");
  });
  const real = mod!.getStocks({ runId: "r", userId: REPLAY_USER_ID, analystId: REPLAY_ANALYST_ID, runMode: "POST_TRADE_WRITEUP" } as never) as object;
  const asked: unknown[] = [];
  return { asked, tool: { ...real, execute: async (input: unknown) => (asked.push(input), result) } };
}

describe("the Auto write-up after a full sale: its stock, retired by the fill", () => {
  it("is read by its thesis's id at any status, and comes with its table line, its price and its row", async () => {
    const asked = { ids: ["t_mu"], status: [...THESIS_STATUSES], detail: "row" };
    const { result, crashed } = await replayTool("get-stocks", "getStocks", { seed: seed(), args: asked, quotes: { MU: 650 } });
    expect(crashed).toBe(false);
    const { asked: calls, tool } = await getStocksOver(result);
    const run = {
      subject: { kind: "thesis", userId: REPLAY_USER_ID, accountId: REPLAY_ACCOUNT_ID, environment: "PAPER", analystId: REPLAY_ANALYST_ID, ticker: "MU", thesisId: "t_mu" },
      now: NOW,
      // Its other up-front reads answer nothing here.
      toolset: { ...Object.fromEntries((POST_TRADE_WRITEUP.calls ?? []).map((c) => [c.tool, { execute: async () => ({ ok: false }) }])), get_stocks: tool },
    } as unknown as UpFrontRun;
    const made = await makeCalls(POST_TRADE_WRITEUP, run);
    const read = made.find((c) => c.tool === "get_stocks")!;
    const text = String((read.forModel as { value?: unknown }).value);

    // The up-front read is the tool's, by the thesis's id at every status.
    expect(calls).toEqual([expect.objectContaining(asked)]);
    expect(text).not.toContain("No theses match those filters.");
    // Its block: its table cells, our status on it (the Status column) and its price; then its thesis and its trigger.
    expect(text).toContain("\n### MU\n");
    expect(text).not.toMatch(/\nWatching \(\d+\)\n/);
    expect(text).toMatch(/^Status: sold$/m);
    expect(text).toMatch(/\n### MU\n[\s\S]*\$650\.00/);
    expect(text).toContain("id: t_mu");
    expect(text).toContain("Sell if below $655");
  });

  it("is not found by its ticker among the live stocks, the read the stock up front made before: that read is MU's market row alone (ER-189)", async () => {
    const { result } = await replayTool("get-stocks", "getStocks", { seed: seed(), args: { tickers: ["MU"], detail: "full" }, quotes: { MU: 650 } });
    expect((result as { summary?: string }).summary).toBe("1 stock.");
    expect(JSON.stringify((result as { data?: unknown }).data)).not.toContain("t_mu");
  });
});
