/**
 * account-activity.test.ts — the homepage Activity is the stocks' Activity
 * lists cut to trades and watch status, named by stored fields. Every row is
 * a live-account row as stored (text cut to its opening): IOT's buy (10-15),
 * CORT's sale and the stop-watch that followed (10-20, 10-27), MSFT's
 * Auto-sell and return to watch (11-12, 11-13), NVDA's expired sale card
 * (11-12), MU's sale card still waiting (11-13), SMCI's dropped watch (10-19),
 * SNDK's pass (11-04), and CEG's sale
 * by your own click on paper, never a proposal (08-12), FEIM's half buy its
 * analyst proposed and withdrew, each with its run's note (12-11), and PRAX's
 * buy withdrawn when its analyst stopped watching (12-11). Beside them, the
 * attempts: GEV's sale trigger run that held (11-16) and HTFL's research the
 * Writer could not save (11-13).
 */
const orderFind = jest.fn();
const lineFind = jest.fn();
const refusalFind = jest.fn();
const runFind = jest.fn();
const thesisFind = jest.fn();
jest.mock("@/lib/prisma", () => ({
  prisma: {
    order: { findMany: (a: unknown) => orderFind(a) },
    thesisUpdate: { findMany: (a: unknown) => lineFind(a) },
    gateRejection: { findMany: (a: unknown) => refusalFind(a) },
    researchRun: { findMany: (a: unknown) => runFind(a) },
    agentConfig: { findMany: async () => [{ id: "cmmqxola3000004lbj7c11bfn" }] },
    // The stocks an attempt opens: GEV's thesis; HTFL was never written up.
    thesis: { findMany: (a: unknown) => thesisFind(a) },
  },
}));

import { loadAccountActivity, loadActivityPage } from "./account-activity.server";
import { accountActivityKind, accountActivityLine, attemptActivityLine, withProposalReason, type AccountActivityLine, type ActivityFilter } from "./account-activity";
import { activityFeed, type ProposalOrder } from "./activity-feed";
import { tradeLabel } from "@/lib/trade-tag";

const at = (iso: string) => new Date(iso);
const order = (o: Record<string, unknown>) => ({
  rationale: null, rejectionMessage: null, withdrawnReason: null, alpacaConfirmedAt: null, filledPrice: null, filledAt: null, triggerIds: [], ...o,
});

const ORDERS = [
  // IOT: a buy proposal, approved and filled.
  order({ id: "cmv9m90hs000b06l3xlg7n6ov", thesisId: "cmu062bge000004jtd1aqp304", symbol: "IOT", intent: "OPEN", side: "BUY", status: "FILLED", quantity: 300, expiresAt: at("2026-10-16T14:10:30.562Z"), filledPrice: 42.695, filledAt: at("2026-10-15T15:16:03.150Z"), alpacaConfirmedAt: at("2026-10-15T15:16:03.143Z"), createdAt: at("2026-10-15T14:10:30.084Z"), updatedAt: at("2026-10-15T15:20:13.410Z"), positionId: "cmv9m90g0000a06l3zv45o24s", position: { avgCost: 42.695 }, rationale: "Buying Samsara at $42.21." }),
  // CORT: the analyst's sale proposal, approved and filled.
  order({ id: "cmvfsv9si000207l2x9009qwp", thesisId: "cmuhp4n4e000e04kx3vkxm5lr", symbol: "CORT", intent: "CLOSE", side: "SELL", status: "FILLED", quantity: 43, expiresAt: at("2026-10-20T22:02:23.037Z"), filledPrice: 112.580465, filledAt: at("2026-10-20T13:45:44.474Z"), alpacaConfirmedAt: at("2026-10-20T13:45:44.424Z"), createdAt: at("2026-10-19T22:02:23.037Z"), updatedAt: at("2026-10-20T13:50:11.772Z"), positionId: "cmumrx45e000204kzra9s0ows", position: { avgCost: 116.0313 }, rationale: "Selling Corcept at ~$112." }),
  // NVDA: a sale card left to lapse.
  order({ id: "cmwdntsn8000o08lfc8r6qltx", thesisId: "cmtg9nbdy000204jpc6cwawgg", symbol: "NVDA", intent: "CLOSE", side: "SELL", status: "EXPIRED", quantity: 33, expiresAt: at("2026-11-13T14:45:26.432Z"), createdAt: at("2026-11-12T14:45:26.432Z"), updatedAt: at("2026-11-13T15:00:20.380Z"), positionId: "cmtha1mcg000804kyrns3lpjg", position: { avgCost: 218.2259 }, rationale: "Nvidia is down about 8% again today." }),
  // MSFT: the Auto-sell's card (an Auto-sell is a proposal while approvals are on), approved and filled.
  order({ id: "cmwdp2dva000c08i3gceyzuru", thesisId: "cmoh5nfsg008m04jubqafc6c6", symbol: "MSFT", intent: "CLOSE", side: "SELL", status: "FILLED", quantity: 17, expiresAt: at("2026-11-13T15:20:06.819Z"), filledPrice: 522.361, filledAt: at("2026-11-12T20:49:28.242Z"), alpacaConfirmedAt: at("2026-11-12T20:49:28.265Z"), createdAt: at("2026-11-12T15:20:06.819Z"), updatedAt: at("2026-11-12T20:50:06.466Z"), positionId: "cmuvp2d66000704jx65yspjo4", position: { avgCost: 531.0146 }, rationale: "Microsoft slipped again." }),
  // MU: a sale card a trigger made, still waiting for you.
  order({ id: "cmwf39e95000o08l8ifhn9e9c", thesisId: "cmv9nm3xo000o06l3om8r7ath", symbol: "MU", intent: "CLOSE", side: "SELL", status: "AWAITING_APPROVAL", quantity: 11, expiresAt: null, triggerIds: ["ba421f37-1a10-4fbd-aba8-cafc161c2c6e"], createdAt: at("2026-11-13T14:45:14.706Z"), updatedAt: at("2026-11-13T14:45:37.280Z"), positionId: "cmv9o0nhe000006lbmypszfe7", position: { avgCost: 911.415 }, rationale: "Micron is down about 2% again this morning to roughly $781." }),
  // CEG (paper): your own click, never a proposal.
  order({ id: "cmspjupqq000304jrxqdebi1p", thesisId: "thesis-ceg", symbol: "CEG", intent: "CLOSE", side: "SELL", status: "FILLED", quantity: 44, expiresAt: null, filledPrice: 281.430909, filledAt: at("2026-08-12T13:32:19.304Z"), createdAt: at("2026-08-12T03:48:35.608Z"), updatedAt: at("2026-08-12T13:35:07.261Z"), positionId: "cmsn6ntgy000z04l4pxx0rkqj", position: { avgCost: 271.58 } }),
  // FEIM: a trigger run's half buy, withdrawn by the morning run half an hour later; its note lands 0.3 s after the order's last write.
  order({ id: "cmxj32exd000508lczl0iihqs", thesisId: "cmxi6zow1000a07l3ittzclyw", symbol: "FEIM", intent: "OPEN", side: "BUY", status: "WITHDRAWN", quantity: 88, expiresAt: null, proposedAt: at("2026-12-11T14:30:36.123Z"), withdrawnReason: "its analyst withdrew it", createdAt: at("2026-12-11T14:30:36.016Z"), updatedAt: at("2026-12-11T15:00:48.900Z"), positionId: "cmxj32ex0000408lcmtdgbwga", position: null, rationale: "Buying FEIM half size after the Dec. 10 report day." }),
  // PRAX: a buy withdrawn nine seconds later, when its analyst stopped watching; no note on it.
  order({ id: "cmxj47qur000608l5gxe4vf8j", thesisId: "cmwfbxbuq000008kr9jw3zcv4", symbol: "PRAX", intent: "OPEN", side: "BUY", status: "WITHDRAWN", quantity: 10, expiresAt: null, proposedAt: at("2026-12-11T15:02:44.436Z"), withdrawnReason: "its analyst stopped watching the stock", createdAt: at("2026-12-11T15:02:44.379Z"), updatedAt: at("2026-12-11T15:02:53.446Z"), positionId: "cmxj47qul000508l5g6cploq0", position: null }),
];

// The runs' notes stamped with an order (lib/proposals/auto-writeup.ts): FEIM's proposing trigger run's, and the morning run's that withdrew it.
const note = (n: Record<string, unknown>) => ({ summary: "", fieldChanges: {}, priceAtTime: null, positionAtTime: null, triggerId: null, signalIds: [], verdict: null, answersUpdateId: null, answers: null, triggerAction: null, triggerCondition: null, ...n });
const NOTES = [
  note({ id: "cmxj32qj2000908lcilbu5oy9", type: "UPDATED", timestamp: at("2026-12-11T14:30:51.085Z"), tradeId: "cmxj32exd000508lczl0iihqs", runId: "run-feim-trigger", run: { mode: "INTRADAY_TACTICAL", startedAt: at("2026-12-11T14:30:18.376Z"), agentConfig: { name: "PEAD Specialist" } }, rationale: "Buying FEIM half size after the Dec. 10 report day held above the gap." }),
  note({ id: "cmxj459yi000608l5r8oq23el", type: "UPDATED", timestamp: at("2026-12-11T15:00:49.194Z"), tradeId: "cmxj32exd000508lczl0iihqs", runId: "run-feim-morning", run: { mode: "MORNING_PLAN", startedAt: at("2026-12-11T15:00:13.906Z"), agentConfig: { name: "PEAD Specialist" } }, rationale: "I am pulling the half buy in FEIM and waiting." }),
];

const line = (l: Record<string, unknown>) => ({ priceAtTime: null, tradeId: null, runId: null, rationale: null, ...l });
const LINES = [
  line({ id: "cmv9olbjf000106l828avf3hh", thesisId: "cmu062bge000004jtd1aqp304", thesis: { ticker: "IOT" }, type: "STATUS_CHANGED", timestamp: at("2026-10-15T15:16:03.627Z"), summary: "Promoted IOT LONG WATCHING → HOLDING on approved proposal", fieldChanges: { status: { to: "HOLDING", from: "WATCHING" } }, tradeId: "cmv9m90g0000a06l3zv45o24s" }),
  line({ id: "cmvf7e00r000308i162buthms", thesisId: "cmukjqjf7000304l9a1dnqozl", thesis: { ticker: "SMCI" }, type: "STATUS_CHANGED", timestamp: at("2026-10-19T12:01:05.691Z"), summary: "Updated SMCI: WATCHING → RETIRED", rationale: "Watching Super Micro at $31.63. The CFO appointment filing is not the catalyst I needed.", fieldChanges: { status: { to: "RETIRED", from: "WATCHING" }, retiredReason: { to: "DROPPED", from: null } }, priceAtTime: 31.63 }),
  line({ id: "cmvgqkfvr000108l3662pqom6", thesisId: "cmuhp4n4e000e04kx3vkxm5lr", thesis: { ticker: "CORT" }, type: "CLOSED", timestamp: at("2026-10-20T13:45:45.063Z"), summary: "Closed CORT on approved proposal — MANUAL; belief intact, kept on watch", rationale: "Selling Corcept at ~$112.", fieldChanges: { status: { to: "WATCHING", from: "HOLDING" }, beliefSurvived: { to: true, from: null } } }),
  line({ id: "cmvqn0jdd000r08l09da6m0oa", thesisId: "cmuhp4n4e000e04kx3vkxm5lr", thesis: { ticker: "CORT" }, type: "STATUS_CHANGED", timestamp: at("2026-10-27T12:03:59.377Z"), summary: "Updated CORT: WATCHING → RETIRED", rationale: "Corcept closed at $87.13 on Oct. 26 after reporting positive BELLA ovarian-cancer data.", fieldChanges: { status: { to: "RETIRED", from: "WATCHING" }, retiredReason: { to: "DROPPED", from: null } }, priceAtTime: 87.125 }),
  // SNDK's first line, as the 20261117 migration stamps it.
  line({ id: "cmw1fb4pr000108le31olfmdd", thesisId: "cmw1fb4ot000008le7shta4vi", thesis: { ticker: "SNDK" }, type: "CREATED", timestamp: at("2026-11-04T01:13:44.607Z"), summary: "Passed on SNDK", rationale: "SanDisk reported fiscal Q1 2027 on October 29.", fieldChanges: { status: { from: null, to: "PASSED" } } }),
  line({ id: "cmwe0txx6000108ifn99v1dzr", thesisId: "cmoh5nfsg008m04jubqafc6c6", thesis: { ticker: "MSFT" }, type: "CLOSED", timestamp: at("2026-11-12T20:49:28.314Z"), summary: "Closed MSFT position on approved proposal — STOP", rationale: "Microsoft slipped again.", fieldChanges: { status: { to: "RETIRED", from: "HOLDING" }, retiredReason: { to: "SOLD", from: null } } }),
  line({ id: "cmweznpj6002a07jpaeedvr6w", thesisId: "cmoh5nfsg008m04jubqafc6c6", thesis: { ticker: "MSFT" }, type: "STATUS_CHANGED", timestamp: at("2026-11-13T13:04:24.066Z"), summary: "Updated MSFT: Entry set: $559.15, RETIRED → WATCHING", rationale: "Microsoft is flat since yesterday’s sale.", fieldChanges: { status: { to: "WATCHING", from: "RETIRED" }, retiredReason: { to: null, from: "SOLD" } }, priceAtTime: 523 }),
];

// GEV 11-16 09:30 ET: its sale line woke a trigger run, which wrote a note and proposed nothing; the two sale cards before it were answered days earlier.
const RUNS = [{ id: "cmwjd1sqv000607jqi87o8puo", mode: "INTRADAY_TACTICAL", status: "COMPLETE", startedAt: at("2026-11-16T14:30:21.127Z"), completedAt: at("2026-11-16T14:30:48.943Z"), agentConfigId: "cmmqxola3000004lbj7c11bfn", parameters: { ticker: "GEV", action: "EXIT" } }];
const RUN_ORDERS = [
  { symbol: "GEV", intent: "CLOSE", status: "EXPIRED", createdAt: at("2026-11-05T14:35:23.248Z"), updatedAt: at("2026-11-06T15:00:19.418Z") },
  { symbol: "GEV", intent: "CLOSE", status: "EXPIRED", createdAt: at("2026-11-06T14:40:23.713Z"), updatedAt: at("2026-11-07T15:00:22.660Z") },
];
const RUN_NOTES = [{ runId: "cmwjd1sqv000607jqi87o8puo", timestamp: at("2026-11-16T14:30:44.627Z"), rationale: "GE Vernova is down again to about $780, and I’m holding.", thesis: { ticker: "GEV" } }];
const OPEN_REFUSALS = [{ id: "cmwei7r59000502t04fhmno63", tool: "thesis_writer", ticker: "HTFL", summary: "Thesis research on $HTFL produced no thesis (refresh)", detail: "update_thesis refused: terminal_status", createdAt: at("2026-11-13T04:56:06.189Z") }];

// The fake reads as the database does: the rows inside every time range the query names, in the status
// asked for, newest first by the query's own order, so many.
type Range = { lte?: Date; gte?: Date; gt?: Date; lt?: Date };
type Args = { where: Record<string, unknown>; orderBy?: Record<string, "desc">; take?: number; distinct?: string[] };
function read<T extends object>(rows: T[], a: Args): T[] {
  const asked = a.where.status;
  const status = (typeof asked === "string" ? { in: [asked] } : (asked ?? {})) as { in?: string[]; notIn?: string[] };
  const of = (row: T, k: string) => (row as Record<string, unknown>)[k];
  // A list asked for on another field the row has (the stocks, the intents): the row's value is in it.
  const listed = (row: T) =>
    Object.entries(a.where).every(([k, v]) => k === "status" || !(k in row) || !Array.isArray((v as { in?: unknown } | null)?.in) || (v as { in: unknown[] }).in.includes(of(row, k)));
  const inRange = (row: T) =>
    Object.entries(a.where).every(([k, v]) => {
      const t = of(row, k);
      if (!(t instanceof Date)) return true;
      const r = v as Range;
      return (!r.lte || t <= r.lte) && (!r.gte || t >= r.gte) && (!r.gt || t > r.gt) && (!r.lt || t < r.lt);
    });
  const kept = rows.filter((row) => {
    const st = of(row, "status") as string;
    return inRange(row) && listed(row) && (!status.in || status.in.includes(st)) && (!status.notIn || !status.notIn.includes(st));
  });
  const key = a.orderBy ? Object.keys(a.orderBy)[0] : null;
  const sorted = key ? [...kept].sort((x, y) => (of(y, key) as Date).getTime() - (of(x, key) as Date).getTime()) : kept;
  return a.take != null ? sorted.slice(0, a.take) : sorted;
}
const ids = (a: Args, k: string) => ((a.where[k] ?? {}) as { in?: string[] }).in ?? [];
/** Lines a test adds to the stocks' lists. */
let moreLines: typeof LINES = [];

beforeEach(() => {
  moreLines = [];
  thesisFind.mockResolvedValue([{ id: "thesis-gev", ticker: "GEV", status: "HOLDING" }]);
  // HTFL's refusal is still open: the read is as of the morning after GEV's run.
  jest.spyOn(Date, "now").mockReturnValue(at("2026-11-17T00:00:00Z").getTime());
  orderFind.mockImplementation(async (a: Args) =>
    a.distinct ? [...new Set(ORDERS.map((o) => (o as { thesisId?: unknown }).thesisId))].map((thesisId) => ({ thesisId })) : "thesisId" in a.where ? read(ORDERS, a) : read(RUN_ORDERS, a),
  );
  lineFind.mockImplementation(async (a: Args) =>
    "runId" in a.where ? RUN_NOTES.filter((n) => ids(a, "runId").includes(n.runId)) : "tradeId" in a.where ? read(NOTES, a) : read([...LINES, ...moreLines], a),
  );
  refusalFind.mockImplementation(async (a: Args) => ((a.where.tool as { notIn?: unknown }).notIn ? read(OPEN_REFUSALS, a) : []));
  runFind.mockImplementation(async (a: Args) => ("id" in a.where ? RUNS.filter((r) => ids(a, "id").includes(r.id)) : read(RUNS, a)));
});
afterEach(() => jest.restoreAllMocks());

describe("the homepage Activity, from the live account's rows", () => {
  it("lists every step of each proposal, as the stock's Activity does, every change of watch status and every attempt, newest first", async () => {
    const feed = await loadAccountActivity({ accountId: "acct", environment: "LIVE" });
    expect(feed.map((l) => `${l.ticker} ${l.kind}`)).toEqual([
      "PRAX withdrawn",
      "PRAX proposed", // withdrawn nine seconds later: its Proposed line stays (ER-157)
      "FEIM withdrawn", // at the withdrawing run's note
      "FEIM proposed",
      "GEV held",
      "NVDA expired", // its deadline, the next morning
      "MU proposed", // still waiting
      "MSFT watching", // back on watch the morning after the sale
      "HTFL blocked",
      "MSFT sold", // the position closed: the sale's line says it
      "MSFT proposed",
      "NVDA proposed",
      "SNDK passed",
      "CORT stopped-watching",
      "CORT watching", // sold, kept on watch: the watch half of the sale's line
      "CORT sold",
      "CORT proposed",
      "SMCI stopped-watching",
      "IOT bought", // the position opened: the buy's line says it
      "IOT proposed",
      "CEG sold", // your own click, never a proposal: its fill is its one line
    ]);
    // The sale's reason is on the sale; the watch half says only what it changed.
    expect(feed.find((l) => l.ticker === "CORT" && l.kind === "watching")).toMatchObject({ text: "Back to watching", detail: null, trade: null });
    expect(feed.find((l) => l.ticker === "MU")).toMatchObject({ waiting: true, label: null, trade: { action: "SELL", state: "proposed", kind: "Proposal" }, text: "Sell 11 shares", thesisId: "cmv9nm3xo000o06l3om8r7ath" });
  });

  it("puts each run's note on its step, as the stock's Activity does: the proposing run's on Proposed, the withdrawing run's on Withdrawn (FEIM, PRAX, Dec 11)", async () => {
    const feed = await loadAccountActivity({ accountId: "acct", environment: "LIVE" });
    const step = (ticker: string, kind: string) => feed.find((l) => l.ticker === ticker && l.kind === kind)!;
    expect(step("FEIM", "proposed")).toMatchObject({ timestamp: "2026-12-11T14:30:36.016Z", detail: "Buying FEIM half size after the Dec. 10 report day held above the gap.", trade: { action: "BUY", state: "ended" } });
    expect(step("FEIM", "withdrawn")).toMatchObject({ timestamp: "2026-12-11T15:00:49.194Z", detail: "I am pulling the half buy in FEIM and waiting.", text: "Withdrawn — Buy 88 shares" });
    // A withdrawal with no run's note on it says none: never the reason it was proposed with.
    expect(step("PRAX", "withdrawn").detail).toBeNull();
    // Its Proposed line says the trade as it was proposed, never how it ended later: the Withdrawn line says that.
    expect(step("PRAX", "proposed")).toMatchObject({ timestamp: "2026-12-11T15:02:44.379Z", text: "Buy 10 shares" });
  });

  it("leaves off a refusal on a stock since closed or passed: nothing there can answer it", async () => {
    thesisFind.mockResolvedValue([{ id: "thesis-gev", ticker: "GEV", status: "HOLDING" }, { id: "thesis-htfl", ticker: "HTFL", status: "PASSED" }]);
    const feed = await loadAccountActivity({ accountId: "acct", environment: "LIVE" });
    expect(feed.some((l) => l.ticker === "HTFL")).toBe(false);
    expect(feed.find((l) => l.ticker === "GEV")).toMatchObject({ kind: "held" });
  });

  it("gives a sale its price and its gain on the cost it sold from", async () => {
    const feed = await loadAccountActivity({ accountId: "acct", environment: "LIVE" });
    const sale = (t: string) => feed.find((l) => l.ticker === t && l.kind === "sold")!;
    // Position.realizedPnl on these rows: CORT −148.385905, MSFT −147.1112.
    // The proposal's reason is on its Proposed line, as on the stock's tab; the sale is the fill.
    expect(sale("CORT")).toMatchObject({ trade: { action: "SELL", state: "filled" }, text: "Sold 43 shares for $4,840.96", detail: null, positionId: "cmumrx45e000204kzra9s0ows" });
    expect(feed.find((l) => l.ticker === "CORT" && l.kind === "proposed")).toMatchObject({ detail: "Selling Corcept at ~$112.", positionId: "cmumrx45e000204kzra9s0ows" });
    expect(sale("CORT").gain!.dollar).toBeCloseTo(-148.39, 2);
    expect(sale("CORT").gain!.pct).toBeCloseTo(-2.97, 2);
    expect(sale("MSFT").gain!.dollar).toBeCloseTo(-147.11, 2);
    expect(sale("CEG")).toMatchObject({ text: "Sold 44 shares for $12,382.96" });
    expect(sale("CEG").gain!.dollar).toBeCloseTo(433.44, 2);
    expect(feed.find((l) => l.kind === "bought")).toMatchObject({ ticker: "IOT", trade: { action: "BUY", state: "filled" }, text: "Bought 300 shares, $12,808.50 cost", gain: null });
  });

  it("says why a watch ended in the words on the line, and links a status change to its stock", async () => {
    const feed = await loadAccountActivity({ accountId: "acct", environment: "LIVE" });
    expect(feed.find((l) => l.ticker === "SMCI")).toMatchObject({ kind: "stopped-watching", text: "Watching Super Micro at $31.63. The CFO appointment filing is not the catalyst I needed.", positionId: null });
    expect(feed.find((l) => l.kind === "expired")).toMatchObject({ ticker: "NVDA", label: null, trade: { action: "SELL", state: "ended" }, text: "Expired — Sell 33 shares", waiting: false });
  });

  it("names an attempt as attemptOutcomes does, with its reason as written, and opens its run", async () => {
    const feed = await loadAccountActivity({ accountId: "acct", environment: "LIVE" });
    expect(feed.find((l) => l.ticker === "GEV")).toMatchObject({ kind: "held", label: null, trade: { action: "SELL", state: "ended", kind: "Skipped" }, text: "GE Vernova is down again to about $780, and I’m holding.", runId: "cmwjd1sqv000607jqi87o8puo", positionId: null });
    expect(feed.find((l) => l.ticker === "HTFL")).toMatchObject({ kind: "blocked", label: "Thesis research blocked", text: "update_thesis refused: terminal_status", runId: null });
  });

  it("loads only the book's orders that carry their stock, and only the lines that changed a status", async () => {
    await loadAccountActivity({ accountId: "acct", environment: "LIVE" });
    expect(orderFind.mock.calls.find((c) => "thesisId" in c[0].where)![0].where).toEqual({ thesisId: { not: null }, position: { accountId: "acct", environment: "LIVE" } });
    const where = lineFind.mock.calls.find((c) => !("runId" in c[0].where))![0].where;
    expect(where.fieldChanges.path).toEqual(["status"]);
    // A watch written on paper and bought live is on the live book.
    expect(where.OR[1].thesisId.in).toContain("cmoh5nfsg008m04jubqafc6c6");
  });
});

describe("an expired proposal opens on the reason it was proposed (the owner, 2026-12-17)", () => {
  const line = (id: string, kind: AccountActivityLine["kind"], orderId: string | null, detail: string | null): AccountActivityLine => ({
    id, kind, ticker: "LLY", timestamp: "2026-12-17T14:30:00.000Z", text: "", detail, gain: null, waiting: false, positionId: null, orderId, thesisId: null, runId: null, label: null, trade: null,
  });

  it("its line carries its Proposed line's paragraph; a withdrawal keeps its own words or none (ER-157)", () => {
    const lines = withProposalReason([
      line("e", "expired", "o1", null),
      line("p", "proposed", "o1", "Lilly held the gap."),
      line("w", "withdrawn", "o2", null),
      line("p2", "proposed", "o2", "Buying the dip."),
      line("x", "expired", "o3", null),
    ]);
    expect(lines.map((l) => [l.id, l.detail])).toEqual([
      ["e", "Lilly held the gap."],
      ["p", "Lilly held the gap."],
      ["w", null],
      ["p2", "Buying the dip."],
      ["x", null], // its proposal isn't in the list: none
    ]);
  });
});

describe("an attempt that never became a proposal", () => {
  const attempt = (kind: "BLOCKED" | "FAILED" | "PASSED", label: string) =>
    attemptActivityLine({ id: "a", kind, ticker: "MU", label, reason: "the reason as written", at: at("2026-12-02T15:00:00Z"), runId: null, action: "SELL" });
  it("a blocked or failed trade is its trade's badge, red, with its reason as written", () => {
    expect(attempt("BLOCKED", "Sell blocked")).toMatchObject({ kind: "blocked", label: null, trade: { action: "SELL", state: "blocked" }, text: "the reason as written" });
    expect(attempt("FAILED", "Sell failed")).toMatchObject({ kind: "failed", label: null, trade: { action: "SELL", state: "blocked" } });
  });
  it("a fire the analyst let go is its trade's badge as Skipped, faded, with the analyst's reason under it (the owner, 2026-12-08)", () => {
    expect(attempt("PASSED", "Skipped · Sell")).toMatchObject({ kind: "held", label: null, trade: { action: "SELL", state: "ended", kind: "Skipped" }, text: "the reason as written" });
  });
});

describe("the one filter reads stored fields, never words", () => {
  it("a stock the close took off the watchlist (stop-watching.ts's line) is a stopped watch", () => {
    expect(accountActivityKind({ type: "TRIGGER_FIRED", fieldChanges: { status: { from: "WATCHING", to: "RETIRED" }, retiredReason: { from: null, to: "DROPPED" } } })).toBe("stopped-watching");
  });
  it("a fire, a review and a note are not on it, whatever they say", () => {
    expect(accountActivityKind({ type: "TRIGGER_FIRED", fieldChanges: {} })).toBeNull();
    expect(accountActivityKind({ type: "REVIEWED", fieldChanges: {} })).toBeNull();
    expect(accountActivityKind({ type: "UPDATED", fieldChanges: { stopLoss: { from: 40, to: 42 } } })).toBeNull();
  });
});

describe("the Runs page's Activity tab pages back through all of it", () => {
  const BOOK = { accountId: "acct", environment: "LIVE" as const };
  const walk = async (filter: ActivityFilter, take: number) => {
    const lines: AccountActivityLine[] = [];
    let before: Date | null = null;
    for (let pages = 1; pages <= 60; pages += 1) {
      const page = await loadActivityPage(BOOK, { before, filter, take });
      lines.push(...page.items);
      if (!page.next) return { lines, pages };
      before = new Date(page.next);
    }
    throw new Error("never reached the start of the book");
  };

  it.each<ActivityFilter>(["all", "trades", "proposals", "watch", "attempts"])("%s: pages of one, two or three rows read every line once, newest first", async (filter) => {
    const whole = (await loadActivityPage(BOOK, { filter, take: 1000 })).items;
    expect(whole.length).toBeGreaterThan(0);
    for (const take of [1, 2, 3]) expect((await walk(filter, take)).lines.map((l) => l.id)).toEqual(whole.map((l) => l.id));
  });

  it("a page holds a few weeks, not the whole book", async () => {
    const { pages } = await walk("all", 2);
    expect(pages).toBeGreaterThan(3);
  });

  it("each filter is its own cut of the same list", async () => {
    const all = (await loadActivityPage(BOOK, { take: 1000 })).items;
    const of = async (filter: ActivityFilter) => (await loadActivityPage(BOOK, { filter, take: 1000 })).items.map((l) => `${l.ticker} ${l.kind}`);
    expect(await of("trades")).toEqual(["MSFT sold", "CORT sold", "IOT bought", "CEG sold"]);
    expect(await of("proposals")).toEqual([
      "PRAX withdrawn", "PRAX proposed", "FEIM withdrawn", "FEIM proposed", "NVDA expired", "MU proposed", "MSFT proposed", "NVDA proposed", "CORT proposed", "IOT proposed",
    ]);
    expect(await of("attempts")).toEqual(["GEV held", "HTFL blocked"]);
    expect((await of("watch")).length + 16).toBe(all.length);
    // The homepage is the first rows of the same list.
    expect((await loadAccountActivity(BOOK)).map((l) => l.id)).toEqual(all.map((l) => l.id));
  });

  it("lines written at one instant are never split across pages", async () => {
    // Three watches a migration wrote in one transaction, as 05-13 23:12:37.352 has ten.
    const instant = at("2026-11-01T12:00:00.000Z");
    moreLines = ["AAA", "BBB", "CCC"].map((ticker) => ({
      ...LINES[1], id: `tie-${ticker}`, thesisId: `thesis-${ticker}`, thesis: { ticker }, timestamp: instant, summary: `Updated ${ticker}: WATCHING → RETIRED`,
    }));
    const whole = (await loadActivityPage(BOOK, { filter: "watch", take: 1000 })).items;
    expect(whole.filter((l) => l.id.startsWith("tie-"))).toHaveLength(3);
    for (const take of [1, 2]) expect((await walk("watch", take)).lines.map((l) => l.id)).toEqual(whole.map((l) => l.id));
  });

  it("each source reads only at or before the cursor", async () => {
    const before = at("2026-11-12T00:00:00Z");
    const page = await loadActivityPage(BOOK, { before, take: 2 });
    expect(page.items.every((l) => l.timestamp <= before.toISOString())).toBe(true);
    const lastCall = <T>(m: jest.Mock, pick: (a: Args) => boolean) => m.mock.calls.map((c) => c[0] as Args).filter(pick).at(-1) as T & Args;
    // An order written before the cursor and answered after it is read whole; the rest by their last write.
    expect(lastCall(orderFind, (a) => "thesisId" in a.where && !!a.take).where.updatedAt).toEqual({ lte: before });
    expect(lastCall(orderFind, (a) => "thesisId" in a.where && "createdAt" in a.where).where).toMatchObject({ createdAt: { lte: before }, updatedAt: { gt: before } });
    expect(lastCall(lineFind, (a) => "fieldChanges" in a.where).where.timestamp).toEqual({ lte: before });
    expect(lastCall(runFind, (a) => !("id" in a.where)).where.startedAt).toEqual({ lte: before });
  });
});

describe("a proposal's line is its trade's label, then the one sentence every surface writes, from its order", () => {
  // Live orders as stored, their reasons cut to the opening.
  const order = (o: Partial<ProposalOrder> & Pick<ProposalOrder, "id" | "status" | "intent" | "side" | "quantity" | "symbol">): ProposalOrder => ({
    rationale: null, rejectionMessage: null, withdrawnReason: null, alpacaConfirmedAt: null, filledPrice: null, filledAt: null, expiresAt: null, triggerIds: ["t"],
    createdAt: at("2026-11-24T20:20:12.982Z"), updatedAt: at("2026-11-25T22:00:40.589Z"), positionId: "pos", ...o,
  });
  const PANW = order({ id: "cmwwgybtc000r08lbeys3zqvi", status: "WITHDRAWN", intent: "OPEN", side: "BUY", quantity: 14, symbol: "PANW", rationale: "Palo Alto got back above the post-earnings gap floor today,", withdrawnReason: "closed back above $350.52 at $403.96", createdAt: at("2026-11-25T23:40:37.944Z"), updatedAt: at("2026-12-01T02:20:14.240Z") });
  const PLTR = order({ id: "cmx3end9s001p08jqokwczksn", status: "WITHDRAWN", intent: "CLOSE", side: "SELL", quantity: 38, symbol: "PLTR", withdrawnReason: "closed back above $172.23 at $180.55" });
  const CEG = order({ id: "cmw9ftpss000207l2pci1wohy", status: "EXPIRED", intent: "ADD", side: "BUY", quantity: 13, symbol: "CEG", triggerIds: [], expiresAt: at("2026-11-10T15:50:21.157Z") });
  const KEYS = order({ id: "cmwuucqn3000408kwcd9w1sl4", status: "REJECTED", intent: "CLOSE", side: "SELL", quantity: 28, symbol: "KEYS", rejectionMessage: "(your comment)", alpacaConfirmedAt: at("2026-11-25T22:00:40.576Z") });
  const MU = order({ id: "cmx4sntvm000h08l390ycoa70", status: "AWAITING_APPROVAL", intent: "CLOSE", side: "SELL", quantity: 31, symbol: "MU", rationale: "Micron is down about 29% from the late-October high" });
  // Every step the stock's Activity shows; a proposal's line here is how it ended, or its Proposed line while it waits.
  const steps = (o: ProposalOrder) => activityFeed({ updates: [], orders: [o] }).flatMap((i) => accountActivityLine(i, o.symbol) ?? []);
  const line = (o: ProposalOrder) => steps(o).find((l) => l.kind !== "proposed") ?? steps(o)[0];
  const named = (o: ProposalOrder) => [line(o).trade, line(o).text];
  const ended = (action: string) => ({ action, state: "ended" });

  it("a withdrawn buy and sale, an expired add, a declined sale, a waiting sale: the label is the proposal, the sentence says the trade and how it ended (lib/trade-tag.ts)", () => {
    expect([PANW, PLTR, CEG, KEYS, MU].map(named)).toEqual([
      [ended("BUY"), "Withdrawn — Buy 14 shares"],
      [ended("SELL"), "Withdrawn — Sell 38 shares"],
      [ended("ADD"), "Expired — Add 13 shares"],
      [ended("SELL"), "Declined — Sell 28 shares"],
      // Nothing says it waits for you: its dot breathes.
      [{ action: "SELL", state: "proposed", kind: "Proposal" }, "Sell 31 shares"],
    ]);
    expect([PANW, KEYS, MU].map((o) => tradeLabel(line(o).trade!))).toEqual(["Proposal · Buy", "Proposal · Sell", "Proposal · Sell"]);
    expect([PANW, KEYS, MU].map((o) => line(o).label)).toEqual([null, null, null]);
    // The hover keeps the paragraph: the proposal's reason on its Proposed line, your words on a decline; a withdrawal with no run's note has none.
    expect(steps(PANW).map((l) => [l.kind, l.detail])).toEqual([["withdrawn", null], ["proposed", "Palo Alto got back above the post-earnings gap floor today,"]]);
    expect(line(KEYS).detail).toBe("(your comment)");
  });

  it("the sentence carries the dollars at the price it was proposed at, the same words the card and the Transactions write (IOT, 2026-12-04)", () => {
    const IOT = order({ id: "cmx_iot_buy", status: "AWAITING_APPROVAL", intent: "OPEN", side: "BUY", quantity: 162, symbol: "IOT", proposedPrice: 43.02 });
    expect(named(IOT)).toEqual([{ action: "BUY", state: "proposed", kind: "Proposal" }, "Buy 162 shares, $6,969.24 cost"]);
    expect(named({ ...IOT, status: "EXPIRED" })).toEqual([ended("BUY"), "Expired — Buy 162 shares, $6,969.24 cost"]);
    expect(named({ ...MU, proposedPrice: 404 })).toEqual([{ action: "SELL", state: "proposed", kind: "Proposal" }, "Sell 31 shares for $12,524.00"]);
  });

  it("a withdrawal shows why in its own words, whoever wrote them, and invents none", () => {
    // The close pass's words, a new trade that replaced the waiting one, and the analyst's own withdrawal.
    expect(named({ ...MU, status: "WITHDRAWN", withdrawnReason: "replaced by a trim of 5 shares" })).toEqual([ended("SELL"), "Withdrawn — Sell 31 shares"]);
    expect(named({ ...MU, status: "WITHDRAWN", withdrawnReason: "its analyst withdrew it" })).toEqual([ended("SELL"), "Withdrawn — Sell 31 shares"]);
    expect(named({ ...MU, status: "WITHDRAWN", withdrawnReason: null })).toEqual([ended("SELL"), "Withdrawn — Sell 31 shares"]);
  });

  it("an approved order waiting for the open is an order; once it fills it is a trade; a trim is a trim", () => {
    const placed = line({ ...MU, status: "PENDING", alpacaConfirmedAt: at("2026-12-02T01:00:00Z") });
    expect(placed).toMatchObject({ kind: "approved", label: null, trade: { action: "SELL", state: "placed" }, text: "Sell 31 shares" });
    expect(tradeLabel(placed.trade!)).toBe("Order · Sell");
    const sold = line({ ...MU, status: "FILLED", filledPrice: 404.5, alpacaConfirmedAt: at("2026-12-02T14:30:01Z") });
    expect(sold).toMatchObject({ kind: "sold", label: null, trade: { action: "SELL", state: "filled" }, text: "Sold 31 shares for $12,539.50" });
    expect(tradeLabel(sold.trade!)).toBe("Trade · Sell");
    expect(named({ ...MU, intent: "PARTIAL_CLOSE", quantity: 10 })).toEqual([{ action: "TRIM", state: "proposed", kind: "Proposal" }, "Trim 10 shares"]);
  });

  it("a move to another analyst is a proposal to move, named by where it goes, never shares or 'a trade' (CSCO, 2026-12-04)", () => {
    // The live CSCO card: PEAD Specialist's holding, proposed to Tech Leaders.
    const CSCO = order({ id: "cmx_csco_move", status: "AWAITING_APPROVAL", intent: "MOVE", side: "MOVE", quantity: 35, symbol: "CSCO", move: { toAnalystId: "a2", toAnalyst: "Tech Leaders", fromAnalyst: "PEAD Specialist", setupId: "BASE_BREAKOUT" } });
    expect(line(CSCO)).toMatchObject({ kind: "proposed", waiting: true, label: null, trade: { action: "MOVE", state: "proposed", kind: "Proposal" }, text: "Move to Tech Leaders" });
    expect(tradeLabel(line(CSCO).trade!)).toBe("Proposal · Move");
    expect(named({ ...CSCO, status: "APPROVED", alpacaConfirmedAt: at("2026-12-05T15:00:00Z") })).toEqual([{ action: "MOVE", state: "filled" }, "Approved — Move to Tech Leaders"]);
    expect(named({ ...CSCO, status: "REJECTED" })).toEqual([ended("MOVE"), "Declined — Move to Tech Leaders"]);
  });
});


describe("Show reviews (the owner, 2026-12-28)", () => {
  // The live account's runs and lines of 12-24 and 12-28, notes cut to their opening.
  const ANF_UP = { match: "all", conditions: [{ is: "above", value: 4, watch: "move", variable: "prev_close" }, { value: 2, watch: "volume" }] };
  const CEG_BELOW = { is: "below", value: 278, watch: "price" };
  const run = (id: string, mode: string, startedAt: string, parameters: Record<string, unknown> = {}) => ({ id, mode, status: "COMPLETE", startedAt: at(startedAt), completedAt: new Date(at(startedAt).getTime() + 60_000), agentConfigId: "cmmqxola3000004lbj7c11bfn", parameters });
  const REVIEW_RUNS = [
    run("run-ceg", "INTRADAY_TACTICAL", "2026-12-28T14:45:12.971Z", { ticker: "CEG", action: "EXIT", triggerId: "t-ceg" }),
    run("run-anf", "INTRADAY_TACTICAL", "2026-12-28T15:00:30.172Z", { ticker: "ANF", action: "REVIEW", triggerId: "t-anf" }),
    run("run-morning", "MORNING_PLAN", "2026-12-28T15:00:18.976Z"),
  ];
  const saved = (id: string, ticker: string, runId: string, timestamp: string, l: Record<string, unknown>) => ({ ...note({ id, type: "REVIEWED", timestamp: at(timestamp), tradeId: null, runId, rationale: null }), thesisId: `thesis-${ticker}`, thesis: { ticker }, ...l });
  const REVIEW_LINES = [
    saved("ceg-fire", "CEG", "run-ceg", "2026-12-28T14:45:13.173Z", { type: "TRIGGER_FIRED", triggerId: "t-ceg", triggerAction: "EXIT", triggerCondition: CEG_BELOW }),
    saved("ceg", "CEG", "run-ceg", "2026-12-28T14:45:23.111Z", { triggerId: "t-ceg", triggerAction: "EXIT", triggerCondition: CEG_BELOW, verdict: "UNCHANGED", decision: "HOLD", rationale: "CEG slipped back under your $278 line this morning." }),
    saved("anf-fire", "ANF", "run-anf", "2026-12-28T15:00:30.295Z", { type: "TRIGGER_FIRED", triggerId: "t-anf", triggerAction: "REVIEW", triggerCondition: ANF_UP }),
    saved("anf", "ANF", "run-anf", "2026-12-28T15:00:40.333Z", { triggerId: "t-anf", triggerAction: "REVIEW", triggerCondition: ANF_UP, verdict: "UNCHANGED", decision: "KEEP_WATCHING", rationale: "ANF is up 5% to $195.75." }),
    saved("jbl", "JBL", "run-morning", "2026-12-28T15:00:46.651Z", { triggerId: "t-jbl", triggerAction: "REVIEW", triggerCondition: { value: 7, watch: "repeat" }, verdict: "UNCHANGED", decision: "HOLD" }),
    saved("anf-morning", "ANF", "run-morning", "2026-12-28T15:01:07.501Z", { verdict: "UNCHANGED", decision: "KEEP_WATCHING" }),
  ];
  let lines = REVIEW_LINES;
  let waiting: typeof RUN_ORDERS = [];
  beforeEach(() => {
    lines = REVIEW_LINES;
    waiting = [];
    jest.spyOn(Date, "now").mockReturnValue(at("2026-12-28T20:00:00Z").getTime());
    lineFind.mockImplementation(async (a: Args) => {
      const w = a.where as { verdict?: unknown; run?: { mode?: string } };
      if (w.verdict) return read(lines.filter((l) => (l as { verdict?: unknown }).verdict != null && (l as unknown as { type: string }).type !== "TRIGGER_FIRED"), a);
      return "runId" in a.where ? read(lines, a) : [];
    });
    runFind.mockImplementation(async (a: Args) => read(REVIEW_RUNS, a).filter((r) => !("id" in a.where) || ids(a, "id").includes(r.id)));
    orderFind.mockImplementation(async (a: Args) => ("thesisId" in a.where ? [] : waiting));
    refusalFind.mockResolvedValue([]);
    thesisFind.mockResolvedValue([]);
  });
  const BOOK = { accountId: "acct", environment: "LIVE" as const };
  const of = async (filter: ActivityFilter) => (await loadActivityPage(BOOK, { filter, take: 1000 })).items;

  it("each review says the trigger it answered and what it decided, its note on the hover; one no trigger woke says its decision", async () => {
    const items = await of("reviews");
    expect(items.map((l) => [l.ticker, l.text])).toEqual([
      ["ANF", "Reviewed: Keep watching"],
      ["JBL", "Reviewed: every 7 days — Hold"],
      ["ANF", "Reviewed: up 4% from yesterday's close and on 2× normal volume or more — Keep watching"],
    ]);
    expect(items[2]).toMatchObject({ kind: "reviewed", detail: "ANF is up 5% to $195.75.", thesisId: "thesis-ANF", trade: null });
  });

  it("a sale the analyst let go is its Skipped row, with the trigger that fired and its reason on the hover, and no review beside it", async () => {
    expect((await of("attempts")).map((l) => [l.ticker, l.kind, l.text, l.detail])).toEqual([["CEG", "held", "Reviewed possible Sell: below $278", "CEG slipped back under your $278 line this morning."]]);
    expect((await of("reviews")).some((l) => l.ticker === "CEG")).toBe(false);
  });

  it("a sale already waiting for you, however long, makes its review a review and no Skipped row", async () => {
    waiting = [{ symbol: "CEG", intent: "CLOSE", status: "AWAITING_APPROVAL", createdAt: at("2026-12-18T15:00:00Z"), updatedAt: at("2026-12-18T15:00:00Z") }];
    lines = REVIEW_LINES.map((l) => ((l as unknown as { id: string }).id === "ceg" ? { ...l, decision: null } : l));
    expect(await of("attempts")).toEqual([]);
    expect((await of("reviews")).at(-1)).toMatchObject({ ticker: "CEG", text: "Reviewed possible Sell: below $278" });
    // The orders read reaches back to any still live when the run began, not a number of days.
    expect(orderFind.mock.calls.map((c) => c[0] as Args).filter((a) => !("thesisId" in a.where)).every((a) => JSON.stringify(a.where.OR).includes("AWAITING_APPROVAL"))).toBe(true);
  });

  it("a review that traded or stopped the watch is not on it, and a line from before decisions were saved invents none", async () => {
    const change = (id: string, l: Record<string, unknown>) => REVIEW_LINES.map((x) => ((x as unknown as { id: string }).id === id ? { ...x, ...l } : x));
    lines = change("jbl", { tradeId: "an-order" });
    expect((await of("reviews")).some((l) => l.ticker === "JBL")).toBe(false);
    lines = change("jbl", { fieldChanges: { status: { from: "WATCHING", to: "RETIRED" } } });
    expect((await of("reviews")).some((l) => l.ticker === "JBL")).toBe(false);
    lines = change("jbl", { decision: null });
    expect((await of("reviews")).find((l) => l.ticker === "JBL")!.text).toBe("Reviewed: every 7 days");
    lines = change("jbl", { decision: null, triggerId: null, triggerAction: null, triggerCondition: null });
    expect((await of("reviews")).find((l) => l.ticker === "JBL")!.text).toBe("Reviewed");
  });

  it("pages read every review once; a note saved twice in one run is one review", async () => {
    lines = [...REVIEW_LINES, { ...REVIEW_LINES[4], id: "jbl-again", timestamp: at("2026-12-28T15:01:10.000Z") } as (typeof REVIEW_LINES)[number]];
    const whole = (await of("reviews")).map((l) => l.id);
    expect(whole).toEqual(["jbl-again", "anf-morning", "anf"]);
    for (const take of [1, 2, 3]) {
      const walked: string[] = [];
      let before: Date | null = null;
      for (;;) {
        const page = await loadActivityPage(BOOK, { filter: "reviews", take, before });
        walked.push(...page.items.map((l) => l.id));
        if (!page.next) break;
        before = new Date(page.next);
      }
      expect(walked).toEqual(whole);
    }
  });

  it("off, All activity has no review; on, it is everything the filter lists, in time order, and its pages read every line once", async () => {
    // A watch ended between two reviews.
    lineFind.mockImplementation(async (a: Args) => {
      const w = a.where as { verdict?: unknown };
      if (w.verdict) return read(lines.filter((l) => (l as { verdict?: unknown }).verdict != null), a);
      return "runId" in a.where ? read(lines, a) : "fieldChanges" in a.where ? read([{ ...LINES[1], timestamp: at("2026-12-28T15:00:43.000Z") }], a) : [];
    });
    expect((await of("all")).map((l) => `${l.ticker} ${l.kind}`)).toEqual(["SMCI stopped-watching", "CEG held"]);
    const whole = (await loadActivityPage(BOOK, { take: 1000, reviews: true })).items;
    expect(whole.map((l) => `${l.ticker} ${l.kind}`)).toEqual(["ANF reviewed", "JBL reviewed", "SMCI stopped-watching", "ANF reviewed", "CEG held"]);
    for (const take of [1, 2, 3]) {
      const walked: string[] = [];
      let before: Date | null = null;
      for (;;) {
        const page = await loadActivityPage(BOOK, { take, before, reviews: true });
        walked.push(...page.items.map((l) => l.id));
        if (!page.next) break;
        before = new Date(page.next);
      }
      expect(walked).toEqual(whole.map((l) => l.id));
    }
  });
});
