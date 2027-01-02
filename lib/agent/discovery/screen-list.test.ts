/** The list a discovery run's screen matched, kept on the run, and two runs' lists side by side. The database is stood in for. */
const mockEvents: Array<{ runId: string; type: string; title: string; payload: { matched: number; rows: unknown[] } }> = [];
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

import { compareLists, keepScreenList, SCREEN_LIST_CAP, SCREEN_LIST_EVENT, type ScreenList } from "./screen-list";

const list = (tickers: string[]): ScreenList => ({
  called: { filters: [{ column: "growth_change", min: 5 }], sort_by: "growth_change" },
  sortedBy: { by: "growth_change", direction: "desc" },
  asOf: "2026-12-30",
  total: 6000,
  matched: tickers.length,
  rows: tickers.map((ticker, i) => ({ rank: i + 1, ticker, values: { growth_change: 40 - i, operating_margin_change: undefined } })),
});

beforeEach(() => {
  mockEvents.length = 0;
  mockSaveFails = false;
});

describe("the screen's list, kept on a discovery run", () => {
  it("writes one event with the call, the close, the counts and every match in its rank", async () => {
    await keepScreenList({ runId: "run_1", runMode: "DISCOVERY" }, () => list(["MITK", "ZS"]));
    expect(mockEvents).toEqual([
      {
        runId: "run_1",
        type: SCREEN_LIST_EVENT,
        title: "Screen: 2 of 6000 matched",
        payload: {
          called: { filters: [{ column: "growth_change", min: 5 }], sort_by: "growth_change" },
          sortedBy: { by: "growth_change", direction: "desc" },
          asOf: "2026-12-30",
          total: 6000,
          matched: 2,
          // A value the row lacks is left out.
          rows: [
            { rank: 1, ticker: "MITK", values: { growth_change: 40 } },
            { rank: 2, ticker: "ZS", values: { growth_change: 39 } },
          ],
        },
      },
    ]);
  });

  it("writes none for a run of another mode, or with no saved run, and doesn't build the list", async () => {
    const build = jest.fn(() => list(["MITK"]));
    await keepScreenList({ runId: "run_1", runMode: "MORNING_PLAN" }, build);
    await keepScreenList({ runId: "run_1" }, build);
    await keepScreenList({ runId: "", runMode: "DISCOVERY" }, build);
    expect(mockEvents).toEqual([]);
    expect(build).not.toHaveBeenCalled();
  });

  it("keeps the first 500 of more, and still counts them all", async () => {
    await keepScreenList({ runId: "run_1", runMode: "DISCOVERY" }, () => list(Array.from({ length: SCREEN_LIST_CAP + 100 }, (_, i) => `T${i}`)));
    expect(mockEvents[0].payload.matched).toBe(600);
    expect(mockEvents[0].payload.rows).toHaveLength(500);
    expect(mockEvents[0].payload.rows.at(-1)).toEqual(expect.objectContaining({ rank: 500, ticker: "T499" }));
  });

  it("a save that fails is logged and doesn't throw", async () => {
    mockSaveFails = true;
    const logged = jest.spyOn(console, "error").mockImplementation(() => {});
    await expect(keepScreenList({ runId: "run_1", runMode: "DISCOVERY" }, () => list(["MITK"]))).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});

describe("two runs' lists for the same evening and analyst", () => {
  it("says which stocks only one matched, which both did, and where each run's picks ranked", () => {
    const out = compareLists(
      { lists: [list(["MITK", "ZS", "WOR"])], picks: [{ ticker: "ZS" }, { ticker: "MITK", turnedDown: true }] },
      // Two screens in one run: a stock's rank is its best.
      { lists: [list(["JBL", "ZS"]), list(["ZS", "AMPL"])], picks: [{ ticker: "ZS", turnedDown: false }, { ticker: "NTSK" }] },
    );
    expect(out).toEqual({
      onlyA: ["MITK", "WOR"],
      onlyB: ["JBL", "AMPL"],
      both: ["ZS"],
      pickedA: [{ ticker: "ZS", rank: 2 }],
      // Picked, and on none of its lists.
      pickedB: [
        { ticker: "ZS", rank: 1 },
        { ticker: "NTSK", rank: null },
      ],
    });
  });

  it("two runs that kept no list share nothing", () => {
    expect(compareLists({ lists: [], picks: [] }, { lists: [], picks: [] })).toEqual({ onlyA: [], onlyB: [], both: [], pickedA: [], pickedB: [] });
  });
});
