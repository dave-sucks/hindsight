/**
 * get_positions — the positions, open or sold, one row each (positions design, PR 4). A position is shares we own or
 * owned in one stock through one analyst: it opens when a buy fills and closes with its last sale. Its trades stay rows
 * of the trade table: get_trades reads them, by the position's id.
 *
 * Open ones: the account's open positions, each at the app's one price (lib/market-data/live-quote.ts), its share of
 * the account of the account's value (lib/portfolio/load-account-value.ts). Sold ones: the loader the Performance page
 * reads (`loadClosedTrades`), since May 27, 2026, each with R, the S&P over its days and what it gave back from its
 * high. A position's thesis, and so its playbook, is the one its orders name (lib/trading/position-thesis.ts).
 *
 * The words are the position writer's (`positionColumns`, `positionLine`, `POSITION_GROUP_COLUMNS`,
 * lib/agent/position-line.ts): the run page draws them as its one table, the model reads each row as its line joined
 * from the same cells. It only reads.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import type { ToolContext } from "@/lib/agent/tool-context";
import { dayBound } from "@/lib/agent/proposal-line";
import { analystOf, isPlaybook, isReply, playbookOf, said } from "@/lib/agent/tools/get-trades";
import {
  positionColumns,
  positionGroupLine,
  positionLine,
  POSITION_GROUP_COLUMNS,
  type PositionGroupFacts,
  type PositionRowFacts,
} from "@/lib/agent/position-line";
import { soldByWords } from "@/lib/agent/sold-review";
import { buildTradeResults, resultsHeadline } from "@/lib/performance/trade-results";
import { giveBackPts, reasonName, setupName, tradeR, type ClosedTrade } from "@/lib/performance/setup-scorecard";
import { loadClosedTrades, SCORECARD_SINCE } from "@/lib/performance/load-setup-scorecard";
import { thesisOfPositions } from "@/lib/trading/position-thesis";
import { positionCosts } from "@/lib/trading/sale-result";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { moveBetween, type DayBar } from "@/lib/discovery/pick-grades";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { getLiveQuotes } from "@/lib/market-data/live-quote";
import { loadAccountValue } from "@/lib/portfolio/load-account-value";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a New York date, YYYY-MM-DD");

const schema = z.object({
  status: z.enum(["open", "sold", "both"]).optional().describe("open: the positions we hold. sold: the ones sold since May 27, 2026. both (the default)."),
  ticker: z.string().optional().describe("One stock."),
  analyst: z.string().optional().describe("One analyst's positions, by its name or id."),
  playbook: z.string().optional().describe("One playbook's, by its name or id; none, the positions on stocks with no playbook."),
  since: ymd.optional().describe("Bought (an open one) or sold (a sold one) on or after this New York date, YYYY-MM-DD."),
  until: ymd.optional().describe("Bought (an open one) or sold (a sold one) on or before this New York date, YYYY-MM-DD."),
  detail: z
    .enum(["line", "full"])
    .optional()
    .describe("line (the default): a row each. full: more cells on the row: the floor it opened with, its first buy, a sold one's high while held and who or what sold it."),
  group: z
    .enum(["analyst", "playbook"])
    .optional()
    .describe("Totals by analyst or by playbook instead of a row each: the open ones by count, value and gain; the sold ones as the record (made or lost, win rate, average R, days held, given back from the high, the S&P over the same days)."),
  limit: z.number().int().min(1).max(50).optional().describe("Sold ones, newest first: default 10, at most 50. Every open one is listed."),
});
type Args = z.infer<typeof schema>;

/** What the screen and the model read: the header, the rows' facts and the totals', and the time the open ones were priced. */
interface PositionsData {
  items: ToolUIItem[];
  header: string;
  rows: PositionRowFacts[];
  groups: PositionGroupFacts[];
  detail: "line" | "full";
  asOf: string;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10);
const money0 = (n: number) => `${n < 0 ? "-" : ""}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
const signed0 = (n: number) => `${Math.round(n) >= 0 ? "+" : "-"}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;

interface Filters {
  analystId: string | null;
  setupId: string | null;
  ticker: string | null;
  since: Date | null;
  until: Date | null;
}
const inWindow = (d: Date | null, f: Filters) => (!f.since || (d != null && d >= f.since)) && (!f.until || (d != null && d <= f.until));

/** The account's open positions, each priced now; the playbook its thesis names. */
async function openRows(ctx: ToolContext, f: Filters, full: boolean, now: Date): Promise<{ rows: PositionRowFacts[]; setupOf: Map<string, string | null> }> {
  const positions = await prisma.position.findMany({
    where: {
      accountId: ctx.accountId!,
      status: "OPEN",
      ...(ctx.runEnvironment ? { environment: ctx.runEnvironment } : {}),
      ...(f.analystId ? { analystId: f.analystId } : {}),
      ...(f.ticker ? { symbol: f.ticker } : {}),
    },
    select: {
      id: true, symbol: true, direction: true, quantity: true, avgCost: true, openedAt: true, peakPrice: true,
      realizedPnl: true, initialStop: true, analyst: { select: { name: true } },
    },
    orderBy: { openedAt: "asc" },
  });
  const kept = positions.filter((p) => inWindow(p.openedAt, f));
  const setupOf = await setupsOf(kept.map((p) => p.id));
  const mine = kept.filter((p) => !f.setupId || isPlaybook(setupOf.get(p.id), f.setupId));
  if (!mine.length) return { rows: [], setupOf };

  const creds = ctx.alpacaCreds ?? (await resolveAlpacaCredentials(ctx.userId, ctx.runEnvironment ?? "PAPER").catch(() => null)) ?? undefined;
  const ids = mine.map((p) => p.id);
  const [quotes, equity, costs, spy, firstBuys] = await Promise.all([
    getLiveQuotes([...new Set(mine.map((p) => p.symbol.toUpperCase()))], { caller: "other", creds, now }).catch(() => ({}) as Awaited<ReturnType<typeof getLiveQuotes>>),
    loadAccountValue(creds, now).catch(() => null),
    positionCosts(prisma, ids).catch(() => new Map<string, number>()),
    spyFrom(mine.map((p) => p.openedAt)),
    full ? firstBuysOf(ids) : Promise.resolve(new Map<string, { shares: number; price: number }>()),
  ]);
  const rows = mine.map((p): PositionRowFacts => {
    const q = quotes[p.symbol.toUpperCase()]?.quote ?? null;
    return {
      id: p.id,
      symbol: p.symbol,
      status: "open",
      analyst: p.analyst.name,
      playbook: setupName(setupOf.get(p.id) ?? null),
      direction: p.direction,
      quantity: p.quantity,
      avgCost: p.avgCost,
      openedAt: p.openedAt,
      closedAt: null,
      price: q?.c ?? null,
      dayPct: q?.dp ?? null,
      equity,
      peakPrice: p.peakPrice,
      closePrice: null,
      realizedPnl: p.realizedPnl,
      cost: costs.get(p.id) ?? null,
      r: null,
      spMove: spy.length ? moveBetween(spy, p.openedAt, now) : null,
      giveBackPts: null,
      closeReason: null,
      ...(full ? { initialStop: p.initialStop, firstBuy: firstBuys.get(p.id) ?? null } : {}),
    };
  });
  return { rows, setupOf };
}

/** The sold positions since May 27, 2026, newest first, the filters applied. */
async function soldTrades(ctx: ToolContext, f: Filters): Promise<ClosedTrade[]> {
  const all = await loadClosedTrades({
    accountId: ctx.accountId!,
    ...(ctx.runEnvironment ? { environment: ctx.runEnvironment } : {}),
    ...(f.analystId ? { analystId: f.analystId } : {}),
  });
  return all
    .filter((t) => inWindow(t.closedAt, f) && (!f.ticker || (t.symbol ?? "").toUpperCase() === f.ticker) && (!f.setupId || isPlaybook(t.setupId, f.setupId)))
    .sort((a, b) => b.closedAt.getTime() - a.closedAt.getTime());
}

/** A sold position's row, from the closed trade the Performance page reads. */
async function soldRows(trades: ClosedTrade[], spy: readonly DayBar[], full: boolean): Promise<PositionRowFacts[]> {
  const ids = trades.map((t) => t.id).filter((id): id is string => !!id);
  const [costs, firstBuys, sources] = await Promise.all([
    positionCosts(prisma, ids).catch(() => new Map<string, number>()),
    full ? firstBuysOf(ids) : Promise.resolve(new Map<string, { shares: number; price: number }>()),
    full ? closeSourcesOf(ids) : Promise.resolve(new Map<string, string | null>()),
  ]);
  return trades.map((t): PositionRowFacts => ({
    id: t.id ?? "",
    symbol: t.symbol ?? "?",
    status: "sold",
    analyst: t.analyst,
    playbook: setupName(t.setupId),
    direction: t.direction,
    quantity: t.quantity ?? null,
    avgCost: t.entry,
    openedAt: t.openedAt,
    closedAt: t.closedAt,
    price: null,
    dayPct: null,
    equity: null,
    peakPrice: t.peak,
    closePrice: t.close,
    realizedPnl: t.realizedPnl ?? null,
    cost: t.id ? (costs.get(t.id) ?? null) : null,
    r: round1(tradeR(t)),
    spMove: spy.length ? moveBetween(spy, t.openedAt, t.closedAt) : null,
    giveBackPts: round1(giveBackPts(t)),
    closeReason: t.closeReason ? reasonName(t.closeReason) : null,
    ...(full
      ? { closedBy: soldByWords(t.closeReason ?? null, t.id ? (sources.get(t.id) ?? null) : null), initialStop: t.initialStop, firstBuy: t.id ? (firstBuys.get(t.id) ?? null) : null }
      : {}),
  }));
}

/** Each position's playbook: its thesis's, the thesis its orders name. */
async function setupsOf(positionIds: string[]): Promise<Map<string, string | null>> {
  const thesisOf = await thesisOfPositions(positionIds);
  const theses = thesisOf.size
    ? await prisma.thesis.findMany({ where: { id: { in: [...new Set(thesisOf.values())] } }, select: { id: true, setupId: true } })
    : [];
  const setup = new Map(theses.map((t) => [t.id, t.setupId]));
  return new Map(positionIds.map((id) => [id, setup.get(thesisOf.get(id) ?? "") ?? null]));
}

/** Each position's first filled buy: its shares and price. */
async function firstBuysOf(positionIds: string[]): Promise<Map<string, { shares: number; price: number }>> {
  if (!positionIds.length) return new Map();
  const orders = await prisma.order.findMany({
    where: { positionId: { in: positionIds }, intent: "OPEN", status: "FILLED" },
    orderBy: { createdAt: "asc" },
    select: { positionId: true, filledQty: true, quantity: true, filledPrice: true },
  });
  const out = new Map<string, { shares: number; price: number }>();
  for (const o of orders) {
    if (!o.positionId || out.has(o.positionId) || o.filledPrice == null) continue;
    out.set(o.positionId, { shares: o.filledQty ?? o.quantity, price: o.filledPrice });
  }
  return out;
}

/** Who sent each position's closing sale: the owner, its analyst or a trigger (the closing order's closeSource). */
async function closeSourcesOf(positionIds: string[]): Promise<Map<string, string | null>> {
  if (!positionIds.length) return new Map();
  const orders = await prisma.order.findMany({
    where: { positionId: { in: positionIds }, intent: "CLOSE", status: "FILLED" },
    orderBy: { createdAt: "desc" },
    select: { positionId: true, closeSource: true },
  });
  const out = new Map<string, string | null>();
  for (const o of orders) if (o.positionId && !out.has(o.positionId)) out.set(o.positionId, o.closeSource);
  return out;
}

/** SPY's closes from a week before the oldest buy: the S&P over each position's days. */
async function spyFrom(openedAts: Date[]): Promise<DayBar[]> {
  if (!openedAts.length) return [];
  const oldest = openedAts.reduce((m, d) => (d < m ? d : m));
  return ((await loadDailyBars([BENCHMARK], etDateOf(new Date(oldest.getTime() - 7 * 86_400_000))).catch(() => null))?.get(BENCHMARK) ?? []) as DayBar[];
}

/** The totals by analyst or playbook: the open ones by count, value and gain; the sold ones as the record. */
function groupsOf(by: "analyst" | "playbook", open: PositionRowFacts[], sold: ClosedTrade[], spy: readonly DayBar[]): PositionGroupFacts[] {
  const nameOfOpen = (p: PositionRowFacts) => (by === "analyst" ? p.analyst : p.playbook);
  const nameOfSold = (t: ClosedTrade) => (by === "analyst" ? t.analyst : setupName(t.setupId));
  const names = [...new Set([...open.map(nameOfOpen), ...sold.map(nameOfSold)])];
  return names
    .map((name): PositionGroupFacts => {
      const o = open.filter((p) => nameOfOpen(p) === name);
      const priced = o.filter((p) => p.price != null && p.quantity != null);
      const s = sold.filter((t) => nameOfSold(t) === name);
      const r = buildTradeResults(s, 0);
      const gbs = s.map(giveBackPts).filter((g): g is number => g != null);
      const sps = spy.length ? s.map((t) => moveBetween(spy, t.openedAt, t.closedAt)).filter((x): x is number => x != null) : [];
      const sign = (p: PositionRowFacts) => (p.direction === "SHORT" ? -1 : 1);
      return {
        name,
        open: o.length,
        worth: o.length && priced.length === o.length ? priced.reduce((a, p) => a + p.quantity! * p.price!, 0) : null,
        gain: o.length && priced.length === o.length ? priced.reduce((a, p) => a + sign(p) * p.quantity! * (p.price! - p.avgCost), 0) : null,
        sold: s.length,
        made: r.realizedPnl,
        winRatePct: s.length ? r.winRatePct : null,
        avgR: r.avgR,
        avgHoldDays: s.length ? r.avgHoldDays : null,
        avgGiveBackPts: round1(mean(gbs)),
        spAvg: mean(sps),
      };
    })
    .sort((a, b) => b.open + b.sold - (a.open + a.sold));
}

/** The first line: what is listed, the open ones' worth and gain, and the sold ones' record (`resultsHeadline`). */
function headerOf(args: Args, ctx: ToolContext, open: PositionRowFacts[], sold: ClosedTrade[], shown: number, scope: string): string {
  const status = args.status ?? "both";
  const parts: string[] = [];
  if (status !== "sold") {
    const priced = open.filter((p) => p.price != null && p.quantity != null);
    const worth = priced.reduce((a, p) => a + p.quantity! * p.price!, 0);
    const gain = priced.reduce((a, p) => a + (p.direction === "SHORT" ? -1 : 1) * p.quantity! * (p.price! - p.avgCost), 0);
    parts.push(
      open.length
        ? `${open.length} open position${open.length === 1 ? "" : "s"}${priced.length ? `, worth ${money0(worth)} (${signed0(gain)})${priced.length < open.length ? ` for the ${priced.length} priced` : ""}` : ""}.`
        : "No open positions.",
    );
  }
  if (status !== "open") {
    const window = [args.since ? `from ${args.since}` : `since ${SCORECARD_SINCE.toISOString().slice(0, 10)}`, args.until ? `to ${args.until}` : null].filter(Boolean).join(" ");
    parts.push(resultsHeadline(buildTradeResults(sold, 0), window, ctx.runEnvironment ?? "PAPER"));
    if (!args.group && shown < sold.length) parts.push(`The newest ${shown} are listed.`);
  }
  const text = parts.join(" ");
  return scope ? `${scope} — ${text}` : text;
}

/** The run page's one table: the header, then the totals or a row each. */
function itemsOf(header: string, rows: PositionRowFacts[], groups: PositionGroupFacts[], by: Args["group"], detail: "line" | "full", now: Date): ToolUIItem[] {
  if (by) {
    return [
      { kind: "generic", text: header },
      ...(groups.length
        ? [{ kind: "table" as const, columns: [...POSITION_GROUP_COLUMNS.map((c) => c.label), by === "analyst" ? "Analyst" : "Playbook"], align: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], rows: groups.map((g) => ({ cells: [...POSITION_GROUP_COLUMNS.map((c) => c.cell(g)), g.name] })) }]
        : []),
    ];
  }
  const columns = positionColumns(now, detail);
  return [
    { kind: "generic", text: header },
    ...(rows.length
      ? [{ kind: "table" as const, columns: columns.map((c) => c.label), align: [2, 3, 4, 5], rows: rows.map((p) => ({ ticker: p.symbol, cells: columns.map((c) => c.cell(p)) })) }]
      : []),
  ];
}

/** Dates come back as text once a reply is stored: the writer reads them as dates. */
const asDate = (d: unknown): Date | null => (d instanceof Date ? d : typeof d === "string" ? new Date(d) : null);
export const revived = (p: PositionRowFacts): PositionRowFacts => ({ ...p, openedAt: asDate(p.openedAt), closedAt: asDate(p.closedAt) });

/** The reply as the model reads it: the first line, then the totals or a row each, in the writer's words. */
export function positionsText(data: Pick<PositionsData, "header" | "rows" | "groups" | "detail" | "asOf">): string {
  const now = asDate(data.asOf) ?? new Date();
  return [data.header, ...(data.groups ?? []).map(positionGroupLine), ...(data.rows ?? []).map((p) => positionLine(revived(p), now, data.detail ?? "line"))].join("\n");
}

async function read(args: Args, ctx: ToolContext) {
  const analyst = await analystOf(args.analyst, ctx.accountId!);
  if (isReply(analyst)) return analyst;
  const playbook = playbookOf(args.playbook);
  if (isReply(playbook)) return playbook;
  const now = new Date();
  const status = args.status ?? "both";
  const detail = args.detail ?? "line";
  const f: Filters = { analystId: analyst.id, setupId: playbook.id, ticker: args.ticker ? args.ticker.toUpperCase() : null, since: dayBound(args.since, false), until: dayBound(args.until, true) };

  const [open, sold] = await Promise.all([
    status !== "sold" ? openRows(ctx, f, detail === "full", now).then((o) => o.rows) : Promise.resolve([]),
    status !== "open" ? soldTrades(ctx, f) : Promise.resolve([]),
  ]);
  const limit = args.limit ?? 10;
  const shownSold = sold.slice(0, limit);
  const spy = await spyFrom((args.group ? sold : shownSold).map((t) => t.openedAt));
  const rows = args.group ? [] : [...open, ...(await soldRows(shownSold, spy, detail === "full"))];
  const groups = args.group ? groupsOf(args.group, open, sold, spy) : [];

  const scope = [analyst.name, args.playbook, f.ticker].filter(Boolean).join(" · ");
  const header = headerOf(args, ctx, open, sold, shownSold.length, scope);
  const data: PositionsData = { items: itemsOf(header, rows, groups, args.group, detail, now), header, rows, groups, detail, asOf: now.toISOString() };
  return { summary: header, data, sources: [] as [] };
}

export const getPositions = defineTool({
  description:
    "The positions, open or sold, one row each: the shares and what we paid, an open one's price now, what it is worth, its gain and the day's move in dollars, its share of the account, when it was bought and the high since; a sold one's buy and sale, what it made or lost (its trims included), the days held, R, the S&P over the same days, what it gave back from its high and why it closed; the analyst and the playbook; and its id. " +
    "A position's trades are get_trades', by its id. The filters combine; `group` gives the totals by analyst or playbook instead. " +
    "It reads the run's own account (PAPER unless the run is LIVE), and only reads. What the positions made is never the account's return, which is measured against deposits; sold ones go back to May 27, 2026.",
  schema,
  ui: "tool-ui" as const,
  groupId: "Reading",
  progressLabel: (args) =>
    args.ticker ? `Reading the positions in $${args.ticker.toUpperCase()}` : args.group ? `Totting up the positions by ${args.group}` : "Reading the positions",

  // The model reads the lines; the screen keeps its rows.
  forModel: (result) => {
    if (!result.ok) return result;
    const data = result.data as Partial<PositionsData> | undefined;
    if (!data || typeof data.header !== "string" || !Array.isArray(data.rows)) return result;
    return positionsText({ header: data.header, rows: data.rows, groups: data.groups ?? [], detail: data.detail ?? "line", asOf: data.asOf ?? new Date().toISOString() });
  },

  execute: async (args, ctx) => {
    if (!ctx.accountId) return said("No account in scope.");
    return read(args, ctx);
  },
});
