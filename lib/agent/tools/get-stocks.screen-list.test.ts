/** A screen inside a discovery run keeps every match on the run; the answer is the same either way. Over a stand-in source and database. */
const mockEvents: Array<{ runId: string; type: string; payload: Record<string, unknown> }> = [];
let mockSaveFails = false;
jest.mock("@/lib/prisma", () => ({
  prisma: {
    runEvent: {
      create: async ({ data }: { data: (typeof mockEvents)[number] }) => {
        if (mockSaveFails) throw new Error("the database is away");
        mockEvents.push(data);
      },
    },
  },
}));
jest.mock("@/lib/agent/gate-rejections", () => ({ recordGateRejection: jest.fn(), resolveGateRejections: jest.fn(), detectGateRejection: jest.fn() }));

import type { ScreenStock } from "@/lib/discovery/stock-screen";
import type { StockTable } from "@/lib/agent/stock-table";
import { getStocksOver } from "./get-stocks";

const stock = (ticker: string, values: ScreenStock["values"]): ScreenStock => ({ ticker, asOf: "2026-12-07", close: 100, marketCap: 5e9, sector: "Information Technology", gicsSubIndustry: "45301020", values });
const table = [stock("NVDA", { volumeRatio: 2.5, strengthRank: 28 }), stock("PANW", { volumeRatio: 1.05, strengthRank: 96 }), stock("MU", { volumeRatio: 0.84, strengthRank: 90 }), stock("SLOW", { volumeRatio: 0.2, strengthRank: 99 })];

type Reply = { ok: boolean; summary: string; data: { table?: StockTable } };
const screen = (ctx: Record<string, unknown>, args: Record<string, unknown>) =>
  (
    getStocksOver({
      table: async (tickers) => (tickers ? table.filter((r) => tickers.includes(r.ticker)) : table),
      today: () => "2026-12-08",
      now: () => new Date("2026-12-08T01:00:00Z"),
      ours: async () => new Map(),
      market: async () => new Map(),
      full: async () => ({ text: "", stocks: [] }),
    })({ userId: "u", accountId: "a", groupId: () => "g", ...ctx } as never) as unknown as { execute: (a: unknown, o: unknown) => Promise<Reply> }
  ).execute(args, { toolCallId: "t", messages: [] });

const ARGS = { filters: [{ column: "volume", min: 0.5 }], limit: 2 };
const shown = (r: Reply) => (r.data.table?.rows ?? []).map((row) => row.ticker);

beforeEach(() => {
  mockEvents.length = 0;
  mockSaveFails = false;
});

it("in a discovery run, keeps every match in its rank, past the rows the agent is shown", async () => {
  const reply = await screen({ runId: "run_1", runMode: "DISCOVERY" }, ARGS);
  expect(shown(reply)).toEqual(["PANW", "MU"]);
  expect(mockEvents).toHaveLength(1);
  expect(mockEvents[0]).toEqual(expect.objectContaining({ runId: "run_1", type: "discovery_screen_list" }));
  expect(mockEvents[0].payload).toEqual({
    called: expect.objectContaining({ filters: [expect.objectContaining({ column: "volume", min: 0.5 })], limit: 2 }),
    sortedBy: { by: "strength_rank", direction: "desc" },
    asOf: "2026-12-07",
    total: 4,
    matched: 3,
    rows: [
      { rank: 1, ticker: "PANW", values: { volume: 1.05, strength_rank: 96 } },
      { rank: 2, ticker: "MU", values: { volume: 0.84, strength_rank: 90 } },
      { rank: 3, ticker: "NVDA", values: { volume: 2.5, strength_rank: 28 } },
    ],
  });
});

it("keeps none in a run of another mode, or for stocks read by name, and answers the same", async () => {
  const inDiscovery = await screen({ runId: "run_1", runMode: "DISCOVERY" }, ARGS);
  mockEvents.length = 0;
  const inMorning = await screen({ runId: "run_2", runMode: "MORNING_PLAN" }, ARGS);
  await screen({ runId: "run_1", runMode: "DISCOVERY" }, { tickers: ["PANW", "MU"] });
  expect(mockEvents).toEqual([]);
  expect(inMorning.summary).toBe(inDiscovery.summary);
  expect(shown(inMorning)).toEqual(shown(inDiscovery));
});

it("a save that fails doesn't fail the screen", async () => {
  mockSaveFails = true;
  const logged = jest.spyOn(console, "error").mockImplementation(() => {});
  const reply = await screen({ runId: "run_1", runMode: "DISCOVERY" }, ARGS);
  expect(reply.ok).toBe(true);
  expect(shown(reply)).toEqual(["PANW", "MU"]);
  expect(logged).toHaveBeenCalled();
  logged.mockRestore();
});
