/**
 * SPY's price at a past moment (./spy-at.ts), on its own tape of Nov 19 and 20, 2026, when it fell 2.0% and 3.6%.
 * Only the vendor is a stand-in.
 */
const getFiveMinuteBars = jest.fn();
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/alpaca", () => ({ getFiveMinuteBars: (...a: unknown[]) => getFiveMinuteBars(...a) }));

const CLOSES = [
  { date: "2026-11-18", open: 733.37, close: 730.2 },
  { date: "2026-11-19", open: 737.46, close: 715.87 },
  { date: "2026-11-20", open: 713.56, close: 689.81 },
];
const bar = (iso: string, open: number, close = open) => ({ at: Date.parse(iso), open, close });
const TAPE: Record<string, ReturnType<typeof bar>[]> = {
  "2026-11-19": [bar("2026-11-19T16:00:00Z", 729.12), bar("2026-11-19T20:30:00Z", 716.78)],
  "2026-11-20": [bar("2026-11-20T14:30:00Z", 713.61), bar("2026-11-20T20:30:00Z", 692.68), bar("2026-11-20T20:35:00Z", 690.24), bar("2026-11-20T20:55:00Z", 689.98, 690.81)],
};

/** The module read fresh, so no case keeps another's days. */
async function load(moments: string[], closes = CLOSES) {
  const { loadSpyAt } = await import("./spy-at");
  const at = await loadSpyAt(moments.map((m) => new Date(m)), closes);
  return moments.map((m) => at(new Date(m)));
}

let warn: jest.SpyInstance;
beforeEach(() => {
  jest.resetModules();
  getFiveMinuteBars.mockReset().mockImplementation(async (_symbol: string, day: string) => TAPE[day] ?? []);
  warn = jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

describe("SPY's price at a moment", () => {
  it("in the session, the open of the five minutes it fell in, never the close before the day", async () => {
    // 3:31 PM on the day it fell 3.6%: $692.68, not Nov 19's $715.87.
    expect(await load(["2026-11-20T20:31:55Z", "2026-11-19T16:03:29Z"])).toEqual([692.68, 729.12]);
  });

  it("before the open and after the bell, the last close, with nothing read", async () => {
    expect(await load(["2026-11-20T14:02:00Z", "2026-11-20T21:30:00Z"])).toEqual([715.87, 689.81]);
    expect(getFiveMinuteBars).not.toHaveBeenCalled();
  });

  it("after the bell and before the evening stores the day's close, the day's last bar, never the day before's close", async () => {
    // The 4:20 PM close pass, read before 5:30 PM.
    expect(await load(["2026-11-20T21:21:00Z"], CLOSES.slice(0, 2))).toEqual([690.81]);
  });

  it("on a half day, the bell is 1:00 PM: that day's close from then on", async () => {
    const closes = [{ date: "2026-12-23", open: 733, close: 735.5 }, { date: "2026-12-24", open: 736.62, close: 740.23 }];
    expect(await load(["2026-12-24T18:30:00Z"], closes)).toEqual([740.23]);
    expect(getFiveMinuteBars).not.toHaveBeenCalled();
  });

  it("reads a finished day once, however many moments and reads", async () => {
    await load(["2026-11-20T14:31:00Z", "2026-11-20T20:31:55Z"]);
    await load(["2026-11-20T20:36:00Z"]);
    expect(getFiveMinuteBars).toHaveBeenCalledTimes(1);
  });

  it("falls back to the last close before it when the day can't be read, and asks again next time", async () => {
    getFiveMinuteBars.mockRejectedValueOnce(new Error("rate limited"));
    expect(await load(["2026-11-20T20:31:55Z"])).toEqual([715.87]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(await load(["2026-11-20T20:31:55Z"])).toEqual([692.68]);
  });
});
