/**
 * The market's turn up (expert review 1.10-5) on SPY's own daily closes
 * (Alpaca, split-adjusted), Nov 18 2024 to Dec 3 2026. SPY closed 11.5% under
 * its high (779.09, Oct 6) on Nov 20 2026 (689.81), and 5.1% under it on Dec 1,
 * its first close back over its 20-day average (739.05). On ten years of these closes the
 * rule comes 11 times from 2017: 2018-02-23, 2018-11-06, 2020-04-06,
 * 2020-10-01, 2020-11-04, 2022-02-02, 2023-11-02, 2024-08-13, 2025-03-24,
 * 2026-04-06 and 2026-12-01; higher 60 days later 7 of 10.
 *
 * The trigger is the one the migration saves on every account, read out of it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { marketTurned, TURN_CLOSES } from "./market-turn";
import { marketCloses, readMarketTriggers } from "./market";
import { getDailyBars } from "@/lib/alpaca";
import type { Trigger } from "./types";

jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/alpaca", () => ({ getDailyBars: jest.fn() }));

const CLOSES: Array<[string, number]> = JSON.parse(readFileSync(join(__dirname, "__fixtures__/spy-closes-2024-11-2026-12.json"), "utf8"));
const MIGRATION = readFileSync(join(process.cwd(), "prisma/migrations/20261205000000_market_turn_trigger/migration.sql"), "utf8");
const SAVED: Trigger[] = JSON.parse(/SET DEFAULT '(\[.*\])';/.exec(MIGRATION)![1]);
const TURN = SAVED.find((t) => t.id === "market-turn")!;

/** SPY's closes through `day`, today's last. */
function through(day: string): number[] {
  const i = CLOSES.findIndex(([d]) => d === day);
  if (i < 0) throw new Error(`no close on ${day}`);
  return CLOSES.slice(0, i + 1).map(([, c]) => c);
}
const closeOf = (day: string) => new Date(`${day}T21:20:00Z`);
const midday = (day: string) => new Date(`${day}T17:00:00Z`);

describe("the S&P's turn up after a fall", () => {
  it("comes on Dec 1, the first close back over the 20-day after the November fall", () => {
    expect(marketTurned(through("2026-12-01"), 8)).toBe(true);
  });

  it("is silent on the fall and the rally inside it, and after the turn", () => {
    for (const day of ["2026-11-20", "2026-11-23", "2026-11-24", "2026-11-25", "2026-12-02", "2026-12-03"]) {
      expect([day, marketTurned(through(day), 8)]).toEqual([day, false]);
    }
  });

  it("is not read on fewer than two years of closes: a short walk makes every cross of the 20-day inside one fall a turn", () => {
    // On a 120-close window the old scan fired 2025-04-02 and again 2025-04-24, inside one fall.
    const window = (day: string) => through(day).slice(-120);
    expect([marketTurned(window("2025-04-02"), 8), marketTurned(window("2025-04-24"), 8)]).toEqual([false, false]);
    expect(marketTurned(through("2026-12-01").slice(-(TURN_CLOSES - 1)), 8)).toBe(false);
    expect(marketTurned(through("2026-12-01").slice(-TURN_CLOSES), 8)).toBe(true);
  });

  it("the close pass reads no closes when the vendor sends fewer than two years, and says so", async () => {
    const bars = (n: number) => CLOSES.slice(0, 509).slice(-n).map(([date, close]) => ({ date, close }));
    const log = jest.spyOn(console, "error").mockImplementation(() => {});
    (getDailyBars as jest.Mock).mockResolvedValueOnce({ bars: bars(120) });
    expect(await marketCloses(739.05, closeOf("2026-12-01"))).toBeNull();
    expect(log.mock.calls[0][0]).toMatch(/came back short: 121 of the 504/);
    (getDailyBars as jest.Mock).mockResolvedValueOnce({ bars: bars(TURN_CLOSES) });
    expect(await marketCloses(739.05, closeOf("2026-12-01"))).toEqual([...through("2026-11-30").slice(-TURN_CLOSES), 739.05]);
    log.mockRestore();
  });

  it("is silent when the fall it asks for is deeper than the market's", () => {
    expect(marketTurned(through("2026-12-01"), 12)).toBe(false);
  });

  it("the saved trigger fires on the Dec 1 close pass, once", () => {
    const day1 = readMarketTriggers([TURN], { changePct: 0.25, closes: through("2026-12-01") }, "CLOSE", closeOf("2026-12-01"));
    expect(day1.fired.map((t) => t.id)).toEqual(["market-turn"]);

    // The next close finds it false and marks it, so the next fall's turn can fire.
    const day2 = readMarketTriggers(day1.next, { changePct: 0.1, closes: through("2026-12-02") }, "CLOSE", closeOf("2026-12-02"));
    expect(day2.fired).toEqual([]);
    expect(day2.next[0].falseAtCloseAt).toBe(closeOf("2026-12-02").toISOString());
  });

  it("is not read on the five-minute passes: only the close counts", () => {
    const read = readMarketTriggers([TURN], { changePct: 0.25, closes: through("2026-12-01") }, "INTRADAY", midday("2026-12-01"));
    expect(read.fired).toEqual([]);
  });

  it("with the closes unread, the close pass fires nothing, and a turn that fired is not marked ready: unknown is not false", () => {
    const read = readMarketTriggers([TURN], { changePct: 0.25, closes: null }, "CLOSE", closeOf("2026-12-01"));
    expect(read.fired).toEqual([]);
    // The 16:20 pass fires it; a 16:25 pass that can't read the bars leaves it, so the 16:30 pass can't fire it again.
    const fired = readMarketTriggers([TURN], { changePct: 0.25, closes: through("2026-12-01") }, "CLOSE", closeOf("2026-12-01")).next;
    const unread = readMarketTriggers(fired, { changePct: 0.25, closes: null }, "CLOSE", new Date(closeOf("2026-12-01").getTime() + 5 * 60_000));
    expect(unread.next[0]).toEqual(fired[0]);
    const again = readMarketTriggers(unread.next, { changePct: 0.25, closes: through("2026-12-01") }, "CLOSE", new Date(closeOf("2026-12-01").getTime() + 10 * 60_000));
    expect(again.fired).toEqual([]);
  });

  it("the 2% fall and rise still fire on their days beside it", () => {
    const fall = readMarketTriggers(SAVED, { changePct: -2.09 }, "INTRADAY", midday("2026-11-20"));
    expect(fall.fired.map((t) => t.id)).toEqual(["market-fall"]);
    const rise = readMarketTriggers(SAVED, { changePct: 4.17 }, "INTRADAY", new Date("2026-11-23T14:35:00Z"));
    expect(rise.fired.map((t) => t.id)).toEqual(["market-rise"]);
  });
});
