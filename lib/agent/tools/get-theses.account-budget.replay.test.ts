/**
 * get-theses.account-budget.replay.test.ts — an account run (the Portfolio
 * Manager, the look back) reads stocks by name under its budget, counted as
 * before the one schema (`managerPick`, lib/agent/portfolio-manager/limits.ts,
 * ER-127): every holding, and 8 other stocks a run; the ones left out are
 * named. Stand-in stocks.
 *
 * Through the real get_theses execute and its real model-output hook.
 */
import { replayTool, thesisRow, positionRow, REPLAY_USER_ID } from "@/lib/replay";

const NOW = new Date("2026-12-09T22:00:00Z");
const watched = Array.from({ length: 10 }, (_, i) => `W${i}`);

it("a read by name gets every holding and 8 stocks it doesn't hold, and names the ones left out", async () => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  try {
    const seed = {
      thesis: [thesisRow({ id: "t_held", ticker: "HELD", status: "HOLDING" }), ...watched.map((t) => thesisRow({ id: `t_${t}`, ticker: t, status: "WATCHING" }))],
      position: [positionRow({ id: "p_held", symbol: "HELD", status: "OPEN" })],
    };
    const ctx = { userId: REPLAY_USER_ID, analystId: undefined, runMode: "PORTFOLIO_MANAGER", subject: "account" };
    const args = { tickers: [...watched, "HELD"] };
    const { result, crashed } = await replayTool("get-theses", "getTheses", { seed: seed as never, args, ctx, quotes: {} });
    if (crashed) throw new Error(`get_theses crashed: ${JSON.stringify(result).slice(0, 1500)}`);
    const { getTheses } = await import("@/lib/agent/tools/get-theses");
    const tool = getTheses({ runId: "r", ...ctx } as never) as unknown as {
      toModelOutput: (o: { toolCallId: string; input: unknown; output: unknown }) => { value: { data: Record<string, unknown> } };
    };
    const { data } = tool.toModelOutput({ toolCallId: "c1", input: args, output: result }).value;
    expect((data.theses as Array<{ stock: string }>).map((t) => t.stock.split(" · ")[0]).sort()).toEqual([...watched.slice(0, 8), "HELD"].sort());
    expect(data.note).toBe("Not returned: W8, W9. The limit is 8 watched stocks a run.");
  } finally {
    jest.useRealTimers();
  }
});
