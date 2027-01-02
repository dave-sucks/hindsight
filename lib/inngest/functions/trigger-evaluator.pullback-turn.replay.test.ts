/**
 * The pullback's buy waits for the turn (expert review 1.4, 2026-12-02): within 2% of the 50-day, above
 * the 200-day, and up 1% on the day. Before, the buy was the touch alone, and on a falling day it fired
 * mid-drop: CPA on Fri 2026-11-20 at 2:30 PM, $137.44, down 2.3% with the S&P down 3.6%. The run passed,
 * and the turn came on Mon 11-23 as a gap out of the band, so the buy never fired again.
 *
 * The evaluator's own cron handler, on one database, with each day's 06:30 snapshot from production and
 * its five-minute checks from the SIP 5-minute bars (the checks that decide the day: the open, the low and
 * high, every one near the 50-day, the last). NDAQ on 2026-10-09 is a turn inside the band.
 * lib/agent/__fixtures__/pullback-turn-2026-11.json. Each 50-day was rising that day, worked out from the daily bars.
 */
import raw from "@/lib/agent/__fixtures__/pullback-turn-2026-11.json";
import { prismaDouble, thesisRow, agentConfigRow, accountRow, REPLAY_ACCOUNT_ID, type PrismaDouble } from "@/lib/replay";
import { PLAYBOOK_TEMPLATES, type Template } from "@/lib/agent/knowledge/playbook-templates";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";

type Row = Record<string, unknown>;
type Day = { ticker: string; day: string; snapshot: IndicatorSnapshot; checks: Array<{ at: string; price: number }>; close: number };
const fx = raw as unknown as { theses: Record<string, { id: string; analyst: string; analystId: string; horizon: string }>; days: Day[] };

const NEW_BUY = PLAYBOOK_TEMPLATES.MA_PULLBACK.find((t) => t.action === "ENTER")!;
const OLD_BUY: Template = { ...NEW_BUY, predicate: { watch: "move", is: "near", value: 2, variable: "sma50" } };
const buyRow = (t: Template) => ({ id: "buy", action: "ENTER", predicate: t.predicate, rationale: t.rationale, fireMode: "ASK_NOW", playbook: "WATCH", source: "AGENT" });

function book(ticker: string, buy: Template): PrismaDouble {
  const th = fx.theses[ticker];
  return prismaDouble({
    thesis: [
      thesisRow({
        id: th.id,
        ticker,
        direction: "LONG",
        status: "WATCHING",
        horizon: th.horizon,
        setupId: "MA_PULLBACK",
        createdAt: new Date("2026-09-01T00:00:00Z"),
        triggers: [buyRow(buy)],
        researchRun: { agentConfigId: th.analystId, agentConfig: { name: th.analyst, setupIds: [], enabled: true } },
      }),
    ],
    agentConfig: [agentConfigRow({ id: th.analystId, accountId: REPLAY_ACCOUNT_ID, triggers: [], enabled: true })],
    // Seeded with no rules, so only the stock's own buy is checked.
    account: [accountRow({ triggers: [], triggersSeededAt: new Date("2026-09-01T00:00:00Z") })],
  });
}

/** One pass of the trigger check at `at` with the stock at `price`. Returns the events sent. */
async function check(db: PrismaDouble, d: Day, at: Date, price: number): Promise<Row[]> {
  const sent: Row[] = [];
  const pc = d.snapshot.closes.at(-1)!;
  jest.useFakeTimers({
    now: at,
    doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"],
  });
  try {
    await jest.isolateModulesAsync(async () => {
      let handler: ((ctx: unknown) => Promise<Row>) | undefined;
      jest.doMock("@/lib/prisma", () => ({ prisma: db }));
      jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: (_c: unknown, _t: unknown, fn: typeof handler) => ((handler = fn), {}), send: jest.fn() } }));
      jest.doMock("@/lib/agent/research-helpers", () => ({
        finnhub: async (path: string) =>
          path.startsWith(`/quote?symbol=${d.ticker}`)
            ? { data: { c: price, pc, o: pc, dp: ((price - pc) / pc) * 100, t: Math.floor(at.getTime() / 1000) } }
            : { data: null },
      }));
      jest.doMock("@/lib/alpaca", () => ({ getTodaySessionBars: async () => ({ [d.ticker]: { close: price, high: price, low: price, volume: 1_000_000 } }) }));
      jest.doMock("@/lib/market-data/ensure-snapshots", () => ({ ensureIndicatorSnapshots: async () => new Map([[d.ticker, d.snapshot]]) }));
      jest.doMock("@/lib/agent/triggers/earnings", () => ({ ...jest.requireActual("@/lib/agent/triggers/earnings"), fetchEarningsWindow: async () => ({ reported: new Map(), upcoming: new Map() }) }));
      jest.doMock("@/lib/market-data/sec-filings", () => ({ ...jest.requireActual("@/lib/market-data/sec-filings"), fetchBookFilings: async () => ({ byTicker: new Map() }) }));
      await import("@/lib/inngest/functions/trigger-evaluator");
      await handler!({ step: { run: async (_n: string, fn: () => Promise<unknown>) => fn(), sendEvent: async (_id: string, e: { data: Row }) => void sent.push(e.data) } });
    });
  } finally {
    jest.useRealTimers();
  }
  return sent;
}

/** Each day's checks in order, then the 16:20 ET close pass at the day's close: when the buy fired, at what price. */
async function replay(ticker: string, buy: Template): Promise<Array<{ at: string; price: number }>> {
  const db = book(ticker, buy);
  const fires: Array<{ at: string; price: number }> = [];
  for (const d of fx.days.filter((x) => x.ticker === ticker)) {
    for (const c of d.checks) {
      const sent = await check(db, d, new Date(c.at), c.price);
      for (const e of sent) if (e.action === "ENTER") fires.push({ at: c.at, price: Number(e.firedPrice) });
    }
    const closePass = new Date(`${d.day}T${d.day < "2026-11-01" ? "20" : "21"}:20:05Z`);
    for (const e of await check(db, d, closePass, d.close)) if (e.action === "ENTER") fires.push({ at: closePass.toISOString(), price: Number(e.firedPrice) });
  }
  return fires;
}

describe("the buy as it was, the touch alone: it fires mid-drop", () => {
  it("CPA, Fri 11-20: fires at 2:30 PM ET at $137.44, down 2.3% on the day, as it did in production; nothing on Mon 11-23", async () => {
    expect(await replay("CPA", OLD_BUY)).toEqual([{ at: "2026-11-20T19:30:00Z", price: 137.44 }]);
  });

  it("LUXE, Fri 11-20: fires at 10:30 AM ET at $9.88, down 6.4% on the day", async () => {
    expect(await replay("LUXE", OLD_BUY)).toEqual([{ at: "2026-11-20T15:30:00Z", price: 9.88 }]);
  });

  it("NDAQ, 10-09: fires at the 9:35 AM ET check at $93.08, before the turn", async () => {
    expect(await replay("NDAQ", OLD_BUY)).toEqual([{ at: "2026-10-09T13:35:00Z", price: 93.08 }]);
  });
});

describe("the buy that waits for the turn: within 2% of a rising 50-day, above the 200-day, up 1% on the day", () => {
  it("CPA and LUXE: silent on the crash (11-20) and on the rally (11-23), when both opened outside the band", async () => {
    expect(await replay("CPA", NEW_BUY)).toEqual([]);
    expect(await replay("LUXE", NEW_BUY)).toEqual([]);
  });

  it("NDAQ, 10-09: fires at 10:50 AM ET at $93.34, the first check up 1% on the day while near its rising 50-day", async () => {
    expect(await replay("NDAQ", NEW_BUY)).toEqual([{ at: "2026-10-09T14:50:00Z", price: 93.34 }]);
  });
});
