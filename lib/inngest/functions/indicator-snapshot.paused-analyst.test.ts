import { MARKET_FUNDS } from "@/lib/market-data/market-numbers";
/**
 * The 6:30 chart numbers cover what the five-minute check reads: a paused analyst's held stock too (its
 * sales are still checked), never its watched ones. Rows: Momentum Breakout (paused) held MRVL. And a
 * stock sold in the last two weeks, whose Just sold look reads what it did since (expert review 3.5-7).
 */
import { prismaDouble, thesisRow } from "@/lib/replay";

const run = (enabled: boolean) => ({ agentConfigId: enabled ? "active" : "cmmofy6t3000004l7858o1xma", agentConfig: { name: "x", setupIds: [], enabled } });

it("charts a paused analyst's held stock, not its watched one, and a stock sold in the last two weeks", async () => {
  const db = prismaDouble({
    thesis: [
      thesisRow({ id: "mrvl", ticker: "MRVL", status: "HOLDING", researchRun: run(false) }),
      thesisRow({ id: "panw", ticker: "PANW", status: "WATCHING", researchRun: run(false) }),
      thesisRow({ id: "iot", ticker: "IOT", status: "WATCHING", researchRun: run(true) }),
      thesisRow({ id: "keys", ticker: "KEYS", status: "RETIRED", retiredReason: "SOLD", closedAt: new Date(Date.now() - 3 * 86_400_000), researchRun: run(true) }),
      thesisRow({ id: "smmt", ticker: "SMMT", status: "RETIRED", retiredReason: "SOLD", closedAt: new Date(Date.now() - 30 * 86_400_000), researchRun: run(true) }),
    ],
  });
  let tickers: unknown;
  await jest.isolateModulesAsync(async () => {
    let handler: ((ctx: unknown) => Promise<unknown>) | undefined;
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: (_c: unknown, _t: unknown, fn: typeof handler) => ((handler = fn), {}) } }));
    await import("./indicator-snapshot");
    await handler!({
      step: {
        run: async (name: string, fn: () => Promise<unknown>) => {
          if (name !== "book-tickers") throw new Error("stop");
          return (tickers = await fn());
        },
      },
    }).catch(() => undefined);
  });
  // SPY and the 11 sector funds ride along for the market numbers.
  // The stocks, then SPY and every fund in the GICS table (the funds board, expert review 1.14-10).
  expect(tickers).toEqual([...new Set(["IOT", "KEYS", "MRVL", ...MARKET_FUNDS])].sort());
});
