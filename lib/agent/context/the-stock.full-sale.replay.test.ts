/**
 * The Auto write-up after a full sale reads its stock (ER-150 item 7 review). The fill retires the thesis
 * (status RETIRED, retiredReason SOLD, lib/proposals/thesis-flips.ts) and can land before the write-up's context
 * is read. The stock up front is get_theses on the thesis's id at any status (lib/agent/context/the-stock.ts), so the
 * write-up still gets the stock's table line, its price and its row; a read by ticker among the live stocks finds
 * nothing.
 */
import { replayTool, thesisRow, positionRow, REPLAY_ACCOUNT_ID, REPLAY_ANALYST_ID, REPLAY_USER_ID } from "@/lib/replay";
import { THESIS_STATUSES } from "@/lib/thesis-status";
import type { ContextRun } from "./fact";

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

/** The run's get_theses: the tool as it is made, answering with the replay's read. */
async function getThesesOver(result: unknown) {
  let mod: typeof import("@/lib/agent/tools/get-theses") | undefined;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    mod = await import("@/lib/agent/tools/get-theses");
  });
  const real = mod!.getTheses({ runId: "r", userId: REPLAY_USER_ID, analystId: REPLAY_ANALYST_ID, runMode: "POST_TRADE_WRITEUP" } as never) as object;
  const asked: unknown[] = [];
  return { asked, tool: { ...real, execute: async (input: unknown) => (asked.push(input), result) } };
}

describe("the Auto write-up after a full sale: its stock, retired by the fill", () => {
  it("is read by its thesis's id at any status, and comes with its table line, its price and its row", async () => {
    const asked = { ids: ["t_mu"], status: [...THESIS_STATUSES], detail: "full" };
    const { result, crashed } = await replayTool("get-theses", "getTheses", { seed: seed(), args: asked, quotes: { MU: 650 } });
    expect(crashed).toBe(false);
    const { asked: calls, tool } = await getThesesOver(result);
    const run = {
      subject: { kind: "thesis", userId: REPLAY_USER_ID, accountId: REPLAY_ACCOUNT_ID, environment: "PAPER", analystId: REPLAY_ANALYST_ID, ticker: "MU", thesisId: "t_mu" },
      now: NOW,
      toolset: { get_theses: tool },
    } as unknown as ContextRun;
    const { theStock } = await import("./the-stock");
    const text = (await theStock.thesis!(run as never))!;

    // The context's read is the tool's, by the thesis's id at every status.
    expect(calls).toEqual([asked]);
    expect(text).toMatch(/^## \$MU, the stock and its thesis\n/);
    expect(text).not.toContain("No theses match those filters.");
    // Its table line, our status on it (the Status column) and its price, in the one group; then its row and its trigger.
    expect(text).toContain("\nTheses (1)\n");
    expect(text).not.toMatch(/\nWatching \(\d+\)\n/);
    expect(text).toMatch(/\nMU \| retired \(sold\) · "Sold at the floor\." \| [^\n]*\$650\.00/);
    expect(text).toContain("### MU · retired · ");
    expect(text).toContain("id: t_mu");
    expect(text).toContain("Sell if below $655");
  });

  it("is not found by its ticker among the live stocks, the read the stock up front made before", async () => {
    const { result } = await replayTool("get-theses", "getTheses", { seed: seed(), args: { tickers: ["MU"], detail: "full" }, quotes: { MU: 650 } });
    expect((result as { summary?: string }).summary).toBe("No theses match those filters.");
  });
});
