/**
 * A sale trigger fires once. While the price stays past its line it does not
 * fire again, and no new card is sent; the morning read keeps the holding on
 * its list (SALE_FIRED) every day, declined or not, until a new sale price
 * is set or the price is back. Once a market close (the 16:20 ET pass) finds it
 * false, it is ready, and the next break fires it.
 *
 * ASML (Secular Compounder, LIVE): its $1835 floor proposed a sale 2026-10-22
 * 13:45:42Z that expired 10-23 13:45:42Z. ASML never traded back near $1835, so
 * 10-23 fires nothing (it used to propose the sale again every day).
 *
 * NVDA (PEAD, floor $236): the 10-22 sale, declined; NVDA stayed near $212.
 * Two mornings list it, and the passes between send no card. IOT is the close
 * pass: its 10-23 high, $44.985 at 15:58 ET, came after the last 5-minute pass.
 *
 * Real handlers, rows and tape; doubled: the database, Alpaca, the model, the clock.
 */
import { prismaDouble, replayTool, thesisRow, agentConfigRow, accountRow, positionRow, type PrismaDouble } from "@/lib/replay";
import { endedFailed } from "@/lib/replay/ended-failed";

const SECULAR = "cmmqxola3000004lbj7c11bfn";
const PEAD = "cmnhxpjio000004jvox6kl6c7";
const ACCOUNT = "34f5c589-e216-4afe-9ee8-613c13f300e7";

const ASML_FLOOR = { id: "8e790d37-6e92-4eea-9b39-be8a537c471c", action: "EXIT", source: "AGENT", fireMode: "ASK_NOW", predicate: { is: "below", value: 1835, watch: "price" }, rationale: "Under the $1835 floor."};
// The 10-22 stamp: the 13:45 pass, before the 13:45:20 run it started (10-23's 13:45:17 fire proves it was no later).
const ASML_STAMP = "2026-10-22T13:45:05.000Z";
const NVDA_FLOOR = { id: "6306936b-bb02-4298-9ca0-90f586772512", action: "EXIT", source: "AGENT", fireMode: "ASK_NOW", predicate: { is: "below", value: 236, watch: "price" }, rationale: "Under the $236 floor.", lastFiredAt: "2026-10-23T14:25:05.000Z" };

const proposal = (id: string, positionId: string, symbol: string, qty: number, thesisId: string, createdAt: string, status = "AWAITING_APPROVAL") => ({
  id, positionId, userId: ACCOUNT, environment: "LIVE", symbol, side: "SELL", orderType: "MARKET", quantity: qty, status, intent: "CLOSE",
  closeReason: "STOP", closeSource: "agent", thesisId, createdAt: new Date(createdAt), expiresAt: new Date(new Date(createdAt).getTime() + 86_400_000), updatedAt: new Date(createdAt),
});

function book(ticker: "ASML" | "NVDA", orderStatus = "AWAITING_APPROVAL"): PrismaDouble {
  const asml = ticker === "ASML";
  const analyst = asml ? SECULAR : PEAD;
  return prismaDouble({
    // Seeded, with no rule of its own: this case is the floor alone, not the account's trail.
    account: [accountRow({ id: ACCOUNT, requireApprovalSellsLive: true, requireApprovalBuysLive: true, triggersSeededAt: new Date("2026-09-18T12:00:33Z") })],
    agentConfig: [agentConfigRow({ id: analyst, accountId: ACCOUNT, userId: ACCOUNT, name: asml ? "Secular Compounder" : "PEAD Specialist", tradingEnvironment: "LIVE" })],
    thesis: [
      thesisRow({
        id: asml ? "cmqooyvy8000004l5a9njg6n5" : "cmtg9nbdy000204jpc6cwawgg", userId: ACCOUNT, accountId: ACCOUNT, ticker, status: "HOLDING", direction: "LONG", horizon: "COMPOUNDER",
        triggers: [asml ? { ...ASML_FLOOR, lastFiredAt: ASML_STAMP } : NVDA_FLOOR],
        researchRun: { agentConfigId: analyst, agentConfig: { enabled: true, name: "x", setupIds: [] } },
      }),
    ],
    position: [
      asml
        ? positionRow({ id: "cmtn0hpa6000304juujs868k7", userId: ACCOUNT, accountId: ACCOUNT, analystId: SECULAR, symbol: "ASML", quantity: 5, avgCost: 1716.09, environment: "LIVE", openedAt: new Date("2026-09-04T14:23:33.865Z"), peakPrice: 1871.1, peakAt: new Date("2026-10-02T16:01:22.574Z"), troughPrice: 1550, troughAt: new Date("2026-10-23T13:35:06.302Z") })
        : positionRow({ id: "cmtha1mcg000804kyrns3lpjg", userId: ACCOUNT, accountId: ACCOUNT, analystId: PEAD, symbol: "NVDA", quantity: 33, avgCost: 218.2259, environment: "LIVE", openedAt: new Date("2026-08-31T13:53:39.975Z"), peakPrice: 242.505, peakAt: new Date("2026-10-06T15:01:01.219Z"), troughPrice: 210.18, troughAt: new Date("2026-10-23T13:35:06.302Z") }),
    ],
    order: [
      asml
        ? proposal("cmvjlg3ir000408l2ncicz5q6", "cmtn0hpa6000304juujs868k7", "ASML", 5, "cmqooyvy8000004l5a9njg6n5", "2026-10-22T13:45:42.457Z", orderStatus)
        : proposal("cmvjn28cy000a08jmzu6utmxk", "cmtha1mcg000804kyrns3lpjg", "NVDA", 33, "cmtg9nbdy000204jpc6cwawgg", "2026-10-22T14:30:54.793Z", orderStatus),
    ],
  });
}

/** Alpaca's snapshot at a pass: the print, the day so far, the prior close. */
const snap = (p: number, t: string, day: { o: number; h: number; l: number }, prevClose: number) => ({
  latestTrade: { p, t },
  dailyBar: { t: "2026-10-23T04:00:00Z", ...day, c: p },
  prevDailyBar: { t: "2026-10-22T04:00:00Z", o: prevClose, h: prevClose, l: prevClose, c: prevClose },
});

type Sent = { data: { ticker: string; triggerId: string; action: string; firedPrice: number | null; thesisId: string; analystId: string } };
const FAKE = { doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] as const };

async function pass(db: PrismaDouble, at: string, vendor: Record<string, unknown>) {
  const sent: Sent[] = [];
  let result: Record<string, unknown> = {};
  (global as unknown as { fetch: unknown }).fetch = jest.fn(async (url: unknown) => {
    const path = new URL(String(url)).pathname;
    const body = path.endsWith("/snapshots") ? vendor.snapshots : path.endsWith("/bars") ? { bars: vendor.bars } : undefined;
    if (body === undefined) throw new Error(`unexpected vendor call ${path}`);
    return { ok: true, status: 200, headers: new Headers(), json: async () => body, text: async () => "" } as unknown as Response;
  });
  jest.useFakeTimers({ now: new Date(at), doNotFake: [...FAKE.doNotFake] });
  try {
    await jest.isolateModulesAsync(async () => {
      let handler: ((ctx: unknown) => Promise<Record<string, unknown>>) | undefined;
      jest.doMock("@/lib/prisma", () => ({ prisma: db }));
      jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: (_c: unknown, _t: unknown, fn: typeof handler) => ((handler = fn), {}), send: jest.fn() } }));
      await import("@/lib/inngest/functions/trigger-evaluator");
      result = await handler!({ step: { run: async (_n: string, fn: () => Promise<unknown>) => fn(), sendEvent: async (_id: string, e: Sent) => void sent.push(e) } });
    });
  } finally {
    jest.useRealTimers();
  }
  return { sent, result };
}

/** The trigger run for one fire: did it reach the analyst, or drop the fire as a duplicate? */
async function trigger(db: PrismaDouble, at: string, data: Sent["data"]) {
  let modelCalls = 0;
  let returned: Record<string, unknown> = {};
  jest.useFakeTimers({ now: new Date(at), doNotFake: [...FAKE.doNotFake] });
  try {
    await jest.isolateModulesAsync(async () => {
      let handler: ((ctx: unknown) => Promise<Record<string, unknown>>) | undefined;
      jest.doMock("@/lib/prisma", () => ({ prisma: db }));
      jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: (_c: unknown, _t: unknown, fn: typeof handler) => ((handler = fn), {}), send: jest.fn() } }));
      jest.doMock("ai", () => ({ asSchema: () => ({}), generateText: jest.fn(async () => ((modelCalls += 1), { steps: [], response: { messages: [] }, text: "" })), stepCountIs: () => () => false }));
      jest.doMock("@/lib/agent/model", () => ({ toolsByName: (_m: string, names: readonly string[], set: Record<string, unknown>) => Object.fromEntries(names.filter((n) => set[n] != null).map((n) => [n, set[n]])), toolsForModel: (_m: string, _a: unknown, t: unknown) => t, modelFor: () => ({}) }));
      jest.doMock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => null }));
      // The stock's data (stock_data) is pulled before the call: none here, so every request counted is the model's.
      jest.doMock("@/lib/agent/thesis-research/pull-data", () => ({ pullThesisData: async () => null }));
      // The stock's row and chart (lib/agent/stock-part.ts), stood in: its live quote is a network read.
      jest.doMock("@/lib/agent/stock-part", () => ({ loadStockPart: async (t: string) => `## $${t}, its row and chart\n(a stand-in)` }));
      jest.doMock("@/lib/agent/tools", () => ({ createResearchTools: () => ({ get_theses: { execute: async () => ({ ok: false }) }, get_playbooks: jest.requireActual("@/lib/agent/__fixtures__/playbooks-stub").PLAYBOOKS_STUB }) }));
      await import("@/lib/inngest/functions/tactical-run");
      returned = await handler!({ event: { data }, step: { run: async (_n: string, fn: () => Promise<unknown>) => JSON.parse(JSON.stringify((await fn()) ?? null)), sendEvent: jest.fn() } }).catch(endedFailed);
    });
  } finally {
    jest.useRealTimers();
    for (const m of ["ai", "@/lib/agent/model", "@/lib/agent/tools", "@/lib/actions/api-keys.actions", "@/lib/inngest/client", "@/lib/prisma"]) jest.dontMock(m);
  }
  return { modelCalls, returned };
}

const floor = (db: PrismaDouble) => ((db.store.thesis[0].triggers as Array<{ lastFiredAt?: string }>)[0]).lastFiredAt;
const fired = (sent: Sent[]) => sent.map((e) => [e.data.ticker, e.data.triggerId, e.data.firedPrice]);

const OLD_ENV = process.env;
beforeEach(() => {
  process.env = { ...OLD_ENV, ALPACA_API_KEY: "PKTEST", ALPACA_API_SECRET: "secret" };
  jest.spyOn(console, "warn").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  process.env = OLD_ENV;
  jest.restoreAllMocks();
  // replayTool's doubles stay registered after it returns; the next pass must reach the vendor double above.
  for (const m of ["@/lib/prisma", "@/lib/alpaca", "@/lib/actions/finnhub.actions", "@/lib/agent/research-helpers", "@/lib/inngest/client", "@/lib/notify/proposal-push", "@/lib/emails/proposal-pending"]) jest.dontMock(m);
});

const ASML_DAY = { o: 1550.485, l: 1550 };
const ASML_1345 = { snapshots: { ASML: snap(1567.19, "2026-10-23T13:45:00Z", { ...ASML_DAY, h: 1568.76 }, 1560.54) } };
const ASML_1350 = { snapshots: { ASML: snap(1566.085, "2026-10-23T13:50:00Z", { ...ASML_DAY, h: 1573.07 }, 1560.54) } };

describe("ASML 10-22 → 10-23: a floor that fired does not fire again while the price stays below it", () => {
  it("13:45:17, 25 s before yesterday's proposal expires: nothing fires", async () => {
    const db = book("ASML");
    const { sent, result } = await pass(db, "2026-10-23T13:45:17Z", ASML_1345);
    expect(result).toMatchObject({ session: "INTRADAY", firings: 0 });
    expect(sent).toEqual([]);
    expect(floor(db)).toBe(ASML_STAMP);
  });

  it("13:50, the proposal expired: nothing fires, no run, no new card (it proposed the sale again every day until 2026-11-17)", async () => {
    const db = book("ASML");
    await pass(db, "2026-10-23T13:45:17Z", ASML_1345);
    const { sent } = await pass(db, "2026-10-23T13:50:05Z", ASML_1350);
    expect(sent).toEqual([]);
    expect(floor(db)).toBe(ASML_STAMP);
    expect(db.store.order).toHaveLength(1);
  });

  it("13:50, the stock's row no longer lists the expired proposal, so the analyst isn't told a sale is waiting", async () => {
    jest.useFakeTimers({ now: new Date("2026-10-23T13:50:20Z"), doNotFake: [...FAKE.doNotFake] });
    try {
      const at1345 = await replayTool("get-theses", "getTheses", { seed: book("ASML").store, args: { tickers: ["ASML"] }, ctx: { userId: ACCOUNT, analystId: SECULAR, runEnvironment: "LIVE" }, quotes: { ASML: 1566.085 } });
      // ASML's thesis, beside its line in the read's one list.
      const row = (at1345.result.data as { stocks: { rows: Array<{ thesis?: Record<string, unknown> }> } }).stocks.rows[0].thesis ?? {};
      expect(row.proposals ?? []).toEqual([]);
    } finally {
      jest.useRealTimers();
    }
  });

  it("once a close went back above $1835 it fires again, and a sale declined 45 minutes earlier holds nothing back: the run reaches the analyst", async () => {
    const db = book("ASML", "REJECTED");
    (db.store.thesis[0].triggers as Array<Record<string, unknown>>)[0].falseAtCloseAt = "2026-10-22T20:20:05.000Z";
    (db.store.order[0] as Record<string, unknown>).updatedAt = new Date("2026-10-23T13:00:00Z");
    const { sent } = await pass(db, "2026-10-23T13:45:17Z", ASML_1345);
    expect(fired(sent)).toEqual([["ASML", ASML_FLOOR.id, 1567.19]]);
    expect(floor(db)).toBe("2026-10-23T13:45:17.000Z");
    const run = await trigger(db, "2026-10-23T13:45:30Z", sent[0].data);
    // Until 2026-11-17 a decline in the last four hours skipped the run after the fire was stamped: the break was spent until a close.
    expect(run.returned.skipped).toBeUndefined();
    expect(run.modelCalls).toBeGreaterThan(0);
  });
});

const NVDA_DAY = { o: 210.99, l: 210.18 };
/** The morning read of the stock: its situations, at the price before the open. */
async function morning(db: PrismaDouble, at: string, price: number) {
  jest.useFakeTimers({ now: new Date(at), doNotFake: [...FAKE.doNotFake] });
  try {
    const read = await replayTool("get-theses", "getTheses", { seed: db.store, args: { tickers: ["NVDA"] }, ctx: { userId: ACCOUNT, accountId: ACCOUNT, analystId: PEAD, runEnvironment: "LIVE", runMode: "MORNING_PLAN" }, quotes: { NVDA: price } });
    // NVDA's thesis, beside its line in the read's one list.
    return (read.result.data as { stocks: { rows: Array<{ thesis?: { situations?: string[] } }> } }).stocks.rows[0].thesis?.situations ?? [];
  } finally {
    jest.useRealTimers();
    for (const m of ["@/lib/prisma", "@/lib/alpaca", "@/lib/actions/finnhub.actions", "@/lib/agent/research-helpers", "@/lib/inngest/client"]) jest.dontMock(m);
  }
}

const NVDA_PASS = (at: string, p: number) => ({ snapshots: { NVDA: snap(p, at, { ...NVDA_DAY, h: 213.85 }, 212.21) } });
const NVDA_CLOSE = (day: string, c: number) => ({ snapshots: {}, bars: { NVDA: [{ t: `${day}T04:00:00Z`, o: 212, h: Math.max(c, 213), l: 210.18, c, v: 150_000_000 }] } });

describe("NVDA, its sale declined: the floor fires once, and the morning keeps listing it", () => {
  it("while its proposal waits: no run, as before", async () => {
    const db = book("NVDA");
    const { sent } = await pass(db, "2026-10-23T14:30:05Z", NVDA_PASS("2026-10-23T14:30:00Z", 212.895));
    expect(sent).toEqual([]);
  });

  it("declined, two mornings later: each morning lists the sale, and the passes between send no card", async () => {
    const db = book("NVDA", "REJECTED");
    expect(await morning(db, "2026-10-26T12:01:00Z", 212.975)).toContain("SALE_FIRED");
    expect((await pass(db, "2026-10-26T14:30:30Z", NVDA_PASS("2026-10-26T14:30:29Z", 212.975))).sent).toEqual([]);
    expect((await pass(db, "2026-10-26T20:20:05Z", NVDA_CLOSE("2026-10-26", 211.4))).sent).toEqual([]);
    expect(await morning(db, "2026-10-27T12:02:00Z", 211.4)).toContain("SALE_FIRED");
    expect((await pass(db, "2026-10-27T14:30:30Z", NVDA_PASS("2026-10-27T14:30:29Z", 210.9))).sent).toEqual([]);
    expect(db.store.order.map((o) => (o as { status: string }).status)).toEqual(["REJECTED"]);
    expect(floor(db)).toBe(NVDA_FLOOR.lastFiredAt);
  });

  it("fired and held with no sale proposed: on the morning list until a close finds it false, whatever the price that morning", async () => {
    const db = book("NVDA");
    db.store.order.length = 0;
    expect(await morning(db, "2026-10-26T12:01:00Z", 212.975)).toContain("SALE_FIRED");
    expect(await morning(db, "2026-10-26T12:01:00Z", 236.5)).toContain("SALE_FIRED");
  });

  it("a close back above $236 makes it ready; the next break fires it and the run reaches the analyst", async () => {
    const db = book("NVDA", "REJECTED");
    await pass(db, "2026-10-26T20:20:05Z", NVDA_CLOSE("2026-10-26", 237.1));
    expect((db.store.thesis[0].triggers as Array<{ falseAtCloseAt?: string }>)[0].falseAtCloseAt).toBe("2026-10-26T20:20:05.000Z");
    expect(await morning(db, "2026-10-27T12:02:00Z", 237.1)).not.toContain("SALE_FIRED");
    const { sent } = await pass(db, "2026-10-27T14:30:30Z", NVDA_PASS("2026-10-27T14:30:29Z", 235.4));
    expect(fired(sent)).toEqual([["NVDA", NVDA_FLOOR.id, 235.4]]);
    const run = await trigger(db, "2026-10-27T14:30:45Z", sent[0].data);
    expect(run.modelCalls).toBeGreaterThan(0);
  });
});

describe("IOT 10-23: the close pass takes the day's high", () => {
  const IOT_BAR = { bars: { IOT: [{ t: "2026-10-23T04:00:00Z", o: 43.65, h: 44.985, l: 43.22, c: 44.92, v: 3105939 }] }, snapshots: {} };
  const iot = (over: Record<string, unknown> = {}) =>
    prismaDouble({
      thesis: [],
      position: [positionRow({ id: "cmv9m90g0000a06l3zv45o24s", analystId: PEAD, symbol: "IOT", quantity: 300, avgCost: 42.695, environment: "LIVE", openedAt: new Date("2026-10-15T15:16:02.775Z"), peakPrice: 44.95, peakAt: new Date("2026-10-23T18:20:05Z"), troughPrice: 39.06, troughAt: new Date("2026-10-16T19:00:54.316Z"), ...over })],
    });

  it("16:20 ET: the high since we bought becomes $44.985, the 15:58 print the last 5-minute pass missed", async () => {
    const db = iot();
    await pass(db, "2026-10-23T20:20:05Z", IOT_BAR);
    expect(db.store.position[0]).toMatchObject({ peakPrice: 44.985, peakAt: new Date("2026-10-23T20:20:05Z"), troughPrice: 39.06 });
  });

  it("a position bought that day is left alone: the day's high may predate the buy", async () => {
    const db = iot({ openedAt: new Date("2026-10-23T15:00:00Z"), peakPrice: 44.5 });
    await pass(db, "2026-10-23T20:20:05Z", IOT_BAR);
    expect(db.store.position[0]).toMatchObject({ peakPrice: 44.5 });
  });

  it("a mark is never lowered", async () => {
    const db = iot({ peakPrice: 45.32 });
    await pass(db, "2026-10-23T20:20:05Z", IOT_BAR);
    expect(db.store.position[0]).toMatchObject({ peakPrice: 45.32, troughPrice: 39.06 });
  });
});
