/**
 * A card waits the owner's number of trading days (expert review 1.13-1, the
 * owner's yes 2026-12-05; 3 here, the default), over 30 days of production:
 * NVDA, CEG and PLTR from 2026-10-14 to 11-13
 * (__fixtures__/trigger-proposals-2026-10.json), and a trigger's buy and add on
 * the day each was proposed (ABBV, WST), and WST's buy whose trigger was taken
 * off after it fired (2026-11-17 → 11-20).
 *
 * Through the real entry points, in time order: the five-minute check at each
 * time it fired in production and its 16:20 ET close pass every day, the
 * trigger run each fire starts, the expiry sweep before every step, the
 * morning run's read where a morning run proposed the sale again, the decline
 * route where the owner declined, and the line edits as they happened.
 *
 * Before 11-13: each proposal lapsed after 24 hours and the standing order
 * asked again (NVDA 23, CEG 14, PLTR 16). From 11-13: one per break of the
 * line, withdrawn on a close back past it, else open until answered (NVDA's
 * open 20 days). Now: one per break, kept through a close back past the line,
 * ended by the owner's 3 trading days with an email to him; a card that stays
 * when another trigger fires keeps its own end.
 *
 * Doubled: the database, Alpaca's tape (the fixture's prices and bars), the
 * model (it proposes the sale where production's run did, else holds), the
 * clock and the mail.
 */
import fixture from "./__fixtures__/trigger-proposals-2026-10.json";
import { endedFailed } from "@/lib/replay/ended-failed";
import { prismaDouble, thesisRow, agentConfigRow, accountRow, positionRow, openingOrderRow, type PrismaDouble } from "@/lib/replay";

type Ev = [kind: string, at: string, ...rest: unknown[]];
type Stock = (typeof fixture.stocks)["NVDA"];

const mockState: { db: PrismaDouble | null; sell: boolean; ticker: string } = { db: null, sell: false, ticker: "" };

// The stock's row and chart (lib/agent/stock-part.ts), stood in: its live quote is a network read.
jest.mock("@/lib/agent/stock-part", () => ({ loadStockPart: async (t: string) => `## $${t}, its row and chart\n(a stand-in)` }));
jest.mock("@/lib/prisma", () => ({ get prisma() { return mockState.db; } }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: (_c: unknown, _t: unknown, fn: unknown) => fn, send: jest.fn(async () => undefined) } }));
jest.mock("@/lib/notify/proposal-push", () => ({ sendProposalPendingPush: async () => undefined }));
jest.mock("@/lib/emails/proposal-pending", () => ({ sendProposalPendingEmail: async () => undefined }));
const mockEnded: Array<{ ticker: string; intent: string | null }> = [];
jest.mock("@/lib/emails/card-ended", () => ({ sendCardEndedEmail: async (a: { ticker: string; intent: string | null }) => {
  mockEnded.push({ ticker: a.ticker, intent: a.intent });
  return true;
} }));
jest.mock("@/lib/agent/model", () => ({ toolsByName: (_m: string, names: readonly string[], set: Record<string, unknown>) => Object.fromEntries(names.filter((n) => set[n] != null).map((n) => [n, set[n]])), toolsForModel: (_m: string, _a: unknown, t: unknown) => t, modelFor: () => ({}) }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => null }));
jest.mock("@/lib/auth/session", () => ({ getSessionUser: async () => ({ id: "34f5c589-e216-4afe-9ee8-613c13f300e7" }) }));
jest.mock("@/lib/auth/account", () => ({ getAccountId: async () => "34f5c589-e216-4afe-9ee8-613c13f300e7", getUserRole: async () => "OWNER" }));
// The analyst: sells where production's trigger run proposed, else holds. An Auto fire's write-up has no trade tools.
jest.mock("ai", () => ({
  ...jest.requireActual("ai"),
  stepCountIs: () => () => false,
  generateText: jest.fn(async (a: { tools?: Record<string, { execute: (x: unknown, o: unknown) => Promise<unknown> }> }) => {
    if (mockState.sell && a.tools?.sell) await a.tools.sell.execute({ ticker: mockState.ticker }, { toolCallId: "sell", messages: [] });
    return { steps: [], response: { messages: [] }, text: "", usage: {} };
  }),
}));
// The trigger run's tools: the real sell with the context the run builds; the stock's read is skipped.
jest.mock("@/lib/agent/tools", () => ({
  createResearchTools: (ctx: Record<string, unknown>) => {
    const { sell } = jest.requireActual("@/lib/agent/tools/sell");
    return { get_theses: { execute: async () => ({ ok: false }) }, get_playbooks: jest.requireActual("@/lib/agent/__fixtures__/playbooks-stub").PLAYBOOKS_STUB, sell: sell({ ...ctx, groupId: (p: string) => p }) };
  },
}));

const FAKE = { doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] as const };
const ACCOUNT = fixture.account;
const ET = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/** Alpaca's answers at the moment: the snapshot of the last print and the day's bar, for the one stock. */
function tape(stock: Stock, ticker: string, at: Date, px: number | null) {
  const days = Object.keys(stock.bars).sort();
  const today = ET(at);
  const bar = (d: string) => {
    const [o, h, l, c] = (stock.bars as Record<string, number[]>)[d];
    return { t: `${d}T04:00:00Z`, o, h, l, c, v: 1_000_000 };
  };
  const minutes = Number(at.toLocaleTimeString("en-GB", { timeZone: "America/New_York", hour12: false }).slice(0, 5).replace(":", "."));
  const open = days.includes(today) && minutes >= 9.3;
  const prior = days.filter((d) => d < today);
  const last = prior.at(-1)!;
  let snapshot;
  if (!open) {
    // Before the bell: the last close, stamped at the bell.
    snapshot = { latestTrade: { p: bar(last).c, t: `${last}T20:00:00Z` }, dailyBar: bar(last), prevDailyBar: bar(prior.at(-2)!) };
  } else if (minutes >= 16) {
    snapshot = { latestTrade: { p: bar(today).c, t: `${today}T20:59:59Z` }, dailyBar: bar(today), prevDailyBar: bar(last) };
  } else {
    const b = bar(today);
    snapshot = { latestTrade: { p: px, t: at.toISOString() }, dailyBar: { ...b, h: Math.max(b.o, px!), l: Math.min(b.o, px!), c: px }, prevDailyBar: bar(last) };
  }
  (global as unknown as { fetch: unknown }).fetch = jest.fn(async (url: unknown) => {
    const u = new URL(String(url));
    const body = u.pathname.endsWith("/snapshots") ? { [ticker]: snapshot } : u.pathname.endsWith("/bars") ? { bars: open && minutes >= 16 ? { [ticker]: [bar(today)] } : {} } : {};
    return { ok: true, status: 200, headers: new Headers(), json: async () => body, text: async () => JSON.stringify(body) } as unknown as Response;
  });
}

function book(ticker: string, stock: Stock): PrismaDouble {
  const held = positionRow({ ...stock.position, userId: ACCOUNT, accountId: ACCOUNT, analystId: stock.analyst, symbol: ticker, environment: "LIVE", peakAt: new Date(stock.position.peakAt), openedAt: new Date(stock.position.openedAt) });
  return prismaDouble({
    account: [accountRow({ id: ACCOUNT, requireApprovalSellsLive: true, requireApprovalBuysLive: true, triggers: [], triggersSeededAt: new Date("2026-09-18T12:00:00Z") })],
    agentConfig: [agentConfigRow({ id: stock.analyst, accountId: ACCOUNT, userId: ACCOUNT, tradingEnvironment: "LIVE", triggers: stock.analystTriggers.map((t) => ({ ...t, rationale: "(not kept)" })) })],
    thesis: [
      thesisRow({
        id: stock.thesis, userId: ACCOUNT, accountId: ACCOUNT, ticker, status: "HOLDING", direction: "LONG", horizon: "COMPOUNDER",
        triggers: stock.triggers.map((t) => ({ ...t, rationale: "(not kept)" })),
        researchRun: { agentConfigId: stock.analyst, agentConfig: { enabled: true, name: "x", setupIds: [] } },
      }),
    ],
    position: [held],
    order: [openingOrderRow(held, stock.thesis)],
  });
}

const handler = async (path: string) => (await import(path)) as Record<string, (ctx: unknown) => Promise<unknown>>;
const step = { run: async (_n: string, fn: () => Promise<unknown>) => JSON.parse(JSON.stringify((await fn()) ?? null)), sendEvent: jest.fn() };

/** The month for one stock, in order; what it leaves behind. */
async function month(ticker: "NVDA" | "CEG" | "PLTR", extra: Ev[] = []) {
  const stock = fixture.stocks[ticker] as Stock;
  const db = book(ticker, stock);
  mockState.db = db;
  mockState.ticker = ticker;
  const { triggerEvaluator } = await handler("@/lib/inngest/functions/trigger-evaluator");
  const { proposalExpiry } = await handler("@/lib/inngest/functions/proposal-expiry");
  const { tacticalRun } = await handler("@/lib/inngest/functions/tactical-run");
  const { POST: decline } = (await import("@/app/api/proposals/[orderId]/reject/route")) as { POST: (r: Request, c: unknown) => Promise<Response> };
  const { getTheses } = await import("@/lib/agent/tools/get-theses");
  const { sell } = await import("@/lib/agent/tools/sell");

  const mornings: Array<{ at: string; ok: boolean; situations: string[] | null }> = [];
  const events: Ev[] = [...(stock.events as Ev[]), ...extra, ["trail-on", fixture.trail.from] as Ev].sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const thesis = () => db.store.thesis[0] as { triggers: Array<Record<string, unknown>> };
  for (const [kind, at, ...rest] of events) {
    const now = new Date(at);
    jest.setSystemTime(now);
    tape(stock, ticker, now, kind === "pass" ? (rest[0] as number) : null);
    if (kind === "trail-on") (db.store.account[0] as Record<string, unknown>).triggers = [{ ...fixture.trail.trigger, rationale: "(not kept)" }];
    else if (kind === "analyst-trail-off") (db.store.agentConfig[0] as Record<string, unknown>).triggers = [];
    else if (kind === "edit") {
      const t = thesis().triggers.find((x) => x.id === rest[0])!;
      const change = rest[1] as { value?: number; fireMode?: string };
      if (change.value != null) t.predicate = { ...(t.predicate as object), value: change.value };
      if (change.fireMode) t.fireMode = change.fireMode;
    } else if (kind === "decline") {
      const card = (db.store.order as Array<Record<string, unknown>>).find((o) => o.status === "AWAITING_APPROVAL" && o.side === "SELL");
      // The double carries a relation inline: the decline reads the order's position.
      if (card) card.position = db.store.position[0];
      if (card) await decline(new Request(`http://x/api/proposals/${card.id}/reject`, { method: "POST", body: "{}" }), { params: Promise.resolve({ orderId: card.id }) });
    } else {
      await proposalExpiry({ step });
      if (kind === "pass" || kind === "close") {
        const sent: Array<{ data: Record<string, unknown> }> = [];
        await triggerEvaluator({ step: { ...step, sendEvent: async (_id: string, e: { data: Record<string, unknown> }) => void sent.push(e) } });
        for (const e of sent) {
          jest.setSystemTime(new Date(now.getTime() + 15_000));
          mockState.sell = rest[1] === "sell";
          await tacticalRun({ event: { data: e.data }, step }).catch(endedFailed);
        }
      } else if (kind === "morning") {
        // A morning run proposed the sale again here. It reads the stock; it sells if the read hands it a sale signal.
        const ctx = { runId: `morning-${at}`, userId: ACCOUNT, accountId: ACCOUNT, analystId: stock.analyst, runMode: "MORNING_PLAN", runEnvironment: "LIVE", groupId: (p: string) => p };
        const read = (await getTheses(ctx as never).execute!({ tickers: [ticker] } as never, { toolCallId: "read", messages: [] })) as { ok?: boolean; data?: { stocks?: { rows?: Array<{ thesis?: { situations?: string[] } }> } } };
        // The stock's thesis, beside its line in the read's one list.
        const thesis = read.data?.stocks?.rows?.[0]?.thesis;
        mornings.push({ at, ok: read.ok === true, situations: thesis?.situations ?? null });
        if (thesis?.situations?.includes("SALE_FIRED")) {
          await sell(ctx as never).execute!({ ticker } as never, { toolCallId: "sell", messages: [] });
        }
      }
    }
  }
  const proposals = (db.store.order as Array<Record<string, unknown>>).filter((o) => o.side === "SELL");
  const runs = (db.store.researchRun as Array<Record<string, unknown>>).filter((r) => r.mode === "INTRADAY_TACTICAL");
  return {
    db,
    proposals: proposals.map((o) => ({
      at: (o.createdAt as Date).toISOString().slice(0, 16),
      status: o.status,
      triggerIds: o.triggerIds,
      endsAt: (o.expiresAt as Date | null)?.toISOString().slice(0, 16) ?? null,
      proposedPrice: o.proposedPrice ?? null,
      line: (o.firedLine as { sentence: string } | null)?.sentence ?? null,
    })),
    runs: runs.length,
    mornings,
  };
}

const OLD_ENV = process.env;
beforeEach(() => {
  mockEnded.length = 0;
  process.env = { ...OLD_ENV, ALPACA_API_KEY: "PKTEST", ALPACA_API_SECRET: "secret" };
  jest.useFakeTimers({ now: new Date("2026-10-14T12:00:00Z"), doNotFake: [...FAKE.doNotFake] });
  for (const m of ["log", "warn", "info", "error"] as const) jest.spyOn(console, m).mockImplementation(() => {});
});
afterEach(() => {
  process.env = OLD_ENV;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const FLOOR = { NVDA: "6306936b-bb02-4298-9ca0-90f586772512", CEG: "cafcc57b-4b0c-47ee-b2c2-d4cd6e0b942e", PLTR: "21976408-e091-49d6-9411-649feba59fdf" };
const TRAIL = fixture.trail.trigger.id;
/** NVDA's analyst's 12% trail, inherited. */
const ANALYST_TRAIL = { NVDA: "f552414c-ff2a-455d-b779-d5401ac9ea98" };

jest.setTimeout(120_000);

describe("a card over 2026-10-14 → 11-13, waiting 3 trading days", () => {
  it("NVDA: the break of $236 waits Wed to Mon's close and ends; the 12% trail's card waits Fri to Wed (main before 11-13: 23 proposals)", async () => {
    const r = await month("NVDA");
    expect(r.proposals).toEqual([
      // The floor's card, priced when it fired. The 10-19 morning run's sale found it waiting (one card per stock): no second card.
      { at: "2026-10-14T18:01", status: "EXPIRED", triggerIds: [FLOOR.NVDA], endsAt: "2026-10-19T20:00", proposedPrice: 220.55, line: "below $236" },
      // The analyst's 12% trail, and the account's 6% trail on the same card: it keeps its own end, three trading days from Friday.
      { at: "2026-10-23T15:01", status: "EXPIRED", triggerIds: [ANALYST_TRAIL.NVDA, TRAIL], endsAt: "2026-10-28T20:00", proposedPrice: 212.975, line: "down 12% from the high since we bought" },
      // The 11-02 morning run proposed the sale again (no trigger, so no fired line); declined 11-03.
      { at: "2026-11-02T13:01", status: "REJECTED", triggerIds: [], endsAt: "2026-11-05T21:00", proposedPrice: 204.64, line: null },
    ]);
    // Each card that ran out told the owner.
    expect(mockEnded).toEqual([{ ticker: "NVDA", intent: "CLOSE" }, { ticker: "NVDA", intent: "CLOSE" }]);
    expect(r.runs).toBe(3);
    // The four mornings production proposed it again: the read lists the sale, with the card on the row to leave, withdraw or replace.
    const sale = ["SALE_FIRED"];
    const both = ["SALE_FIRED", "REVIEW_DUE"];
    expect(r.mornings).toEqual([
      { at: "2026-10-19T12:01:00Z", ok: true, situations: sale },
      { at: "2026-10-26T12:01:20Z", ok: true, situations: both },
      { at: "2026-10-27T12:02:10Z", ok: true, situations: both },
      { at: "2026-11-02T13:01:45Z", ok: true, situations: both },
    ]);
  });

  it("CEG: the floor's card ends Mon 10-19, the 6% trail's ends Thu 10-29; nothing came down at a close (main before 11-13: 14 proposals)", async () => {
    const r = await month("CEG");
    expect(r.proposals).toEqual([
      { at: "2026-10-14T13:45", status: "EXPIRED", triggerIds: [FLOOR.CEG], endsAt: "2026-10-19T20:00", proposedPrice: 286.175, line: "below $287.30" },
      { at: "2026-10-26T13:30", status: "EXPIRED", triggerIds: [TRAIL], endsAt: "2026-10-29T20:00", proposedPrice: 252.43, line: "down 6% from the high since we bought" },
    ]);
    expect(r.runs).toBe(2);
  });

  it("PLTR: closes back above $196 no longer take the card down; three cards, the last waiting on the $170 line (11-13 rule: 4 cards, 3 withdrawn)", async () => {
    const r = await month("PLTR");
    expect(r.proposals).toEqual([
      // Auto-sell at $196 (set 10-23); PLTR closed $196.75 and the card stayed. The trail fired 10-26 beside it and joined it.
      { at: "2026-10-23T18:40", status: "EXPIRED", triggerIds: [FLOOR.PLTR, TRAIL], endsAt: "2026-10-28T20:00", proposedPrice: 195.84, line: "below $196" },
      { at: "2026-10-29T14:15", status: "EXPIRED", triggerIds: [FLOOR.PLTR], endsAt: "2026-11-03T21:00", proposedPrice: 195.39, line: "below $196" },
      { at: "2026-11-13T15:15", status: "AWAITING_APPROVAL", triggerIds: [FLOOR.PLTR], endsAt: "2026-11-18T21:00", proposedPrice: 166.01, line: "below $170" },
    ]);
    expect(r.runs).toBe(11);
  });
});

// A trigger's buy and add, as the run stages them, on the day each was proposed: the close pass is the whole test.
// The rows were staged before cards had an end, so the first sweep gives each the full wait from then.
describe("a trigger's buy and add wait through the close", () => {
  const SECULAR = "cmmqxola3000004lbj7c11bfn";
  const DAY = (o: number, h: number, l: number, c: number) => [o, h, l, c];
  async function closePass(db: PrismaDouble, ticker: string, bars: Record<string, number[]>, at: string) {
    mockState.db = db;
    jest.setSystemTime(new Date(at));
    tape({ bars } as unknown as Stock, ticker, new Date(at), null);
    const { triggerEvaluator } = await handler("@/lib/inngest/functions/trigger-evaluator");
    const { proposalExpiry } = await handler("@/lib/inngest/functions/proposal-expiry");
    await proposalExpiry({ step });
    await triggerEvaluator({ step: { ...step, sendEvent: async () => undefined } });
    return db;
  }
  const order = (over: Record<string, unknown>) => ({ userId: ACCOUNT, environment: "LIVE", side: "BUY", orderType: "MARKET", status: "AWAITING_APPROVAL", expiresAt: null, closeReason: null, closeSource: null, ...over });

  it("ABBV 10-19: the buy above $285.42, proposed at $285.76, closed at $282.68: it waits, to Thursday's close", async () => {
    const ENTER = { id: "9e61601d", action: "ENTER", source: "AGENT", fireMode: "ASK_NOW", predicate: { watch: "price", is: "above", value: 285.42 }, rationale: "(not kept)", lastFiredAt: "2026-10-19T13:35:05.000Z" };
    const db = prismaDouble({
      account: [accountRow({ id: ACCOUNT, requireApprovalSellsLive: true, requireApprovalBuysLive: true, triggers: [], triggersSeededAt: new Date("2026-09-18T12:00:00Z") })],
      agentConfig: [agentConfigRow({ id: SECULAR, accountId: ACCOUNT, userId: ACCOUNT, tradingEnvironment: "LIVE", triggers: [] })],
      thesis: [thesisRow({ id: "cmum2st7y000504jfkeagglf2", userId: ACCOUNT, accountId: ACCOUNT, ticker: "ABBV", status: "WATCHING", direction: "LONG", horizon: "COMPOUNDER", triggers: [ENTER], researchRun: { agentConfigId: SECULAR, agentConfig: { enabled: true, name: "x", setupIds: [] } } })],
      position: [positionRow({ id: "cmvfarefv000308l7lvdj2szy", userId: ACCOUNT, accountId: ACCOUNT, analystId: SECULAR, symbol: "ABBV", status: "PENDING_APPROVAL", quantity: 34, avgCost: 286.43, environment: "LIVE", openedAt: new Date("2026-10-19T13:35:29Z") })],
      order: [order({ id: "cmvfarei2000408l7y6iddnph", positionId: "cmvfarefv000308l7lvdj2szy", thesisId: "cmum2st7y000504jfkeagglf2", symbol: "ABBV", intent: "OPEN", quantity: 34, triggerIds: [ENTER.id], proposedPrice: 285.76, createdAt: new Date("2026-10-19T13:35:29Z") })],
    });
    await closePass(db, "ABBV", { "2026-10-16": DAY(283.61, 286.64, 282.955, 285.42), "2026-10-19": DAY(284.23, 287.93, 282.59, 282.68) }, "2026-10-19T20:20:05Z");
    expect(db.store.order[0]).toMatchObject({ status: "AWAITING_APPROVAL", expiresAt: new Date("2026-10-22T20:00:00Z") });
    expect(db.store.position[0]).toMatchObject({ status: "PENDING_APPROVAL" });
  });

  it("WST 10-29: the add on a 7% day, proposed at $432.50; it closed up 3.2%: the 7% day happened, and the add waits", async () => {
    const ADD = { id: "1aba586f-cd45-4bbd-82da-d651f1e2802a", action: "ADD", source: "DEFAULT", fireMode: "ASK_NOW", predicate: { is: "above", value: 7, watch: "move", variable: "prev_close" }, rationale: "(not kept)"};
    const db = prismaDouble({
      account: [accountRow({ id: ACCOUNT, requireApprovalSellsLive: true, requireApprovalBuysLive: true, triggers: [ADD], triggersSeededAt: new Date("2026-09-18T12:00:00Z") })],
      agentConfig: [agentConfigRow({ id: SECULAR, accountId: ACCOUNT, userId: ACCOUNT, tradingEnvironment: "LIVE", triggers: [] })],
      thesis: [thesisRow({ id: "cmsplcu9u000004l71leub93x", userId: ACCOUNT, accountId: ACCOUNT, ticker: "WST", status: "HOLDING", direction: "LONG", horizon: "COMPOUNDER", triggers: [], triggerState: { [ADD.id]: { firedAt: "2026-10-29T15:25:05.000Z" } }, researchRun: { agentConfigId: SECULAR, agentConfig: { enabled: true, name: "x", setupIds: [] } } })],
      position: [positionRow({ id: "cmt1h3x8p001604jlbxnkzwpb", userId: ACCOUNT, accountId: ACCOUNT, analystId: SECULAR, symbol: "WST", status: "OPEN", quantity: 20, avgCost: 355.28, environment: "LIVE", peakPrice: 438.27, openedAt: new Date("2026-08-20T19:55:54Z") })],
      order: [order({ id: "cmvtp3cpx000208jsyarhgkiv", positionId: "cmt1h3x8p001604jlbxnkzwpb", thesisId: "cmsplcu9u000004l71leub93x", symbol: "WST", intent: "ADD", quantity: 11, triggerIds: [ADD.id], proposedPrice: 432.5, createdAt: new Date("2026-10-29T15:25:28Z") })],
    });
    await closePass(db, "WST", { "2026-10-28": DAY(396.95, 404.985, 396.83, 403.64), "2026-10-29": DAY(420.69, 438.27, 415.32, 416.67) }, "2026-10-29T20:20:05Z");
    expect(db.store.order[0]).toMatchObject({ status: "AWAITING_APPROVAL", expiresAt: new Date("2026-11-03T21:00:00Z") });
    expect(db.store.position[0]).toMatchObject({ status: "OPEN" });
  });

  // WST as stored on 2026-11-20: the buy "Buy if below $415.14" fired 11-17 at 15:55 ET and proposed 18 shares;
  // the watch rewrite took that trigger off 11-19 at 23:00 UTC ("Cleared for the rewrite") and put the
  // playbook's watch triggers on. The proposal pointed at a trigger no longer on the stock, so no close could
  // find it false, and it waited. The 11-20 bar is Alpaca's as read that afternoon.
  const WST = {
    thesis: "cmsplcu9u000004l71leub93x",
    gone: "1d09278f-b9cd-4601-97e1-e00c8e64a010",
    triggers: [
      { id: "d5751a2b-4215-457a-8628-f31e76cf54a5", action: "ENTER", source: "DEFAULT", fireMode: "ASK_NOW", playbook: "WATCH", predicate: { match: "all", conditions: [{ is: "above", value: 438.27, watch: "price", settings: { close: true } }, { value: 1.5, watch: "volume" }] }, rationale: "(not kept)" },
      { id: "e1b590c6-f0e9-414a-b40c-d04d8ace6246", action: "REVIEW", source: "DEFAULT", fireMode: "NEXT_MORNING", playbook: "WATCH", predicate: { value: 30, watch: "repeat" }, rationale: "(not kept)" },
      { id: "c27a560c-b25e-4e49-8b5e-cf28eb2d0711", action: "STOP_WATCHING", source: "DEFAULT", fireMode: "ASK_NOW", playbook: "WATCH", predicate: { is: "below", watch: "price", settings: { close: true }, variable: "sma200" }, rationale: "(not kept)" },
      { id: "b2529163-0902-4973-8c14-e3efbebb6622", action: "REVIEW", source: "AGENT", fireMode: "NEXT_MORNING", predicate: { is: "after", value: 1, watch: "report" }, rationale: "(not kept)" },
      { id: "ac52fd97-ed59-48e8-a93d-ebd667c7d120", action: "ENTER", source: "AGENT", fireMode: "ASK_NOW", predicate: { is: "above", watch: "price", settings: { close: true }, variable: "sma20" }, rationale: "(not kept)" },
    ],
    bars: { "2026-11-19": DAY(407.08, 407.08, 389.25, 396.69), "2026-11-20": DAY(387.71, 400.9, 387.71, 390.515) },
  };
  const wstBook = (over: { enabled?: boolean; triggerIds?: string[] } = {}) =>
    prismaDouble({
      account: [accountRow({ id: ACCOUNT, requireApprovalSellsLive: true, requireApprovalBuysLive: true, triggers: [], triggersSeededAt: new Date("2026-09-18T12:00:00Z") })],
      agentConfig: [agentConfigRow({ id: SECULAR, accountId: ACCOUNT, userId: ACCOUNT, tradingEnvironment: "LIVE", enabled: over.enabled ?? true, triggers: [] })],
      thesis: [thesisRow({ id: WST.thesis, userId: ACCOUNT, accountId: ACCOUNT, ticker: "WST", status: "WATCHING", direction: "LONG", horizon: "COMPOUNDER", setupId: "COMPOUNDER_ACCUMULATION", triggers: WST.triggers, researchRun: { agentConfigId: SECULAR, agentConfig: { enabled: over.enabled ?? true, name: "x", setupIds: [] } } })],
      position: [positionRow({ id: "cmwkvix4h000308l7zdkju8ou", userId: ACCOUNT, accountId: ACCOUNT, analystId: SECULAR, symbol: "WST", status: "PENDING_APPROVAL", quantity: 18, avgCost: 414.355, environment: "LIVE", openedAt: new Date("2026-11-17T15:55:19.217Z") })],
      order: [order({ id: "cmwkvix4u000408l7vsokb6nz", positionId: "cmwkvix4h000308l7zdkju8ou", thesisId: WST.thesis, symbol: "WST", intent: "OPEN", quantity: 18, triggerIds: over.triggerIds ?? [WST.gone], proposedPrice: 414.355, createdAt: new Date("2026-11-17T15:55:19.212Z") })],
    });

  it("WST 11-17: the buy whose trigger the watch rewrite took off waits too: taking it back is its analyst's call", async () => {
    const db = wstBook();
    await closePass(db, "WST", WST.bars, "2026-11-20T21:20:05Z");
    expect(db.store.order[0]).toMatchObject({ status: "AWAITING_APPROVAL", expiresAt: new Date("2026-11-25T21:00:00Z") });
    expect(db.store.position[0]).toMatchObject({ status: "PENDING_APPROVAL" });
  });

  it("a paused analyst's buy whose trigger is still on the stock waits: the pause leaves the buy off the ladder, it doesn't take it off the stock", async () => {
    const db = wstBook({ enabled: false, triggerIds: ["ac52fd97-ed59-48e8-a93d-ebd667c7d120"] });
    await closePass(db, "WST", WST.bars, "2026-11-20T21:20:05Z");
    expect(db.store.order[0]).toMatchObject({ status: "AWAITING_APPROVAL" });
    expect(db.store.position[0]).toMatchObject({ status: "PENDING_APPROVAL" });
  });

  // A proposal no trigger made waits the same way: the close pass never reads it.
  it.each([
    ["staged with an end", { expiresAt: new Date("2026-10-22T20:00:00Z") }],
    ["staged with none", { proposedAt: new Date("2026-10-19T13:35:29Z") }],
  ])("a proposal no trigger made is not taken down by the close pass: %s", async (_name, when) => {
    const db = prismaDouble({
      thesis: [thesisRow({ id: "t-chat", userId: ACCOUNT, accountId: ACCOUNT, ticker: "ABBV", status: "WATCHING", direction: "LONG", triggers: [], researchRun: { agentConfigId: SECULAR, agentConfig: { enabled: true, name: "x", setupIds: [] } } })],
      position: [positionRow({ id: "p-chat", userId: ACCOUNT, accountId: ACCOUNT, analystId: SECULAR, symbol: "ABBV", status: "PENDING_APPROVAL", quantity: 34, avgCost: 286.43, environment: "LIVE" })],
      order: [order({ id: "o-chat", positionId: "p-chat", thesisId: "t-chat", symbol: "ABBV", intent: "OPEN", quantity: 34, createdAt: new Date("2026-10-19T13:35:29Z"), ...when })],
    });
    await closePass(db, "ABBV", { "2026-10-16": DAY(283.61, 286.64, 282.955, 285.42), "2026-10-19": DAY(284.23, 287.93, 282.59, 282.68) }, "2026-10-19T20:20:05Z");
    expect(db.store.order[0]).toMatchObject({ status: "AWAITING_APPROVAL" });
  });
});
