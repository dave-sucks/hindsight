/**
 * get_positions — the account, then the positions we sold, one row each (positions design, PR 4). It opens with the
 * account in the portfolio snapshot's words (`snapshotText`, lib/portfolio/snapshot.ts): its value, cash, the day,
 * since the start, the money by sector and industry, and the day's buys and sales. A stock we hold is its row in
 * get_stocks; a position's trades are get_trades', by its id.
 *
 * Sold ones: the loader the Performance page reads (`loadClosedTrades`), since May 27, 2026, each with R, the S&P over
 * its days and what it gave back from its high: our record.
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
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { moveFrom } from "@/lib/discovery/pick-grades";
import { loadSpyAt } from "@/lib/market-data/spy-at";
import { firstBuysOf, type FirstBuy } from "@/lib/trading/first-buy";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { loadPortfolioSnapshot } from "@/lib/portfolio/load-snapshot";
import { snapshotText } from "@/lib/portfolio/snapshot";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a New York date, YYYY-MM-DD");

const schema = z.object({
  ticker: z.string().optional().describe("One stock."),
  analyst: z.string().optional().describe("One analyst's positions, by its name or id."),
  playbook: z.string().optional().describe("One playbook's, by its name or id; none, the positions on stocks with no playbook."),
  since: ymd.optional().describe("Sold on or after this New York date, YYYY-MM-DD."),
  until: ymd.optional().describe("Sold on or before this New York date, YYYY-MM-DD."),
  detail: z
    .enum(["line", "full"])
    .optional()
    .describe("line (the default): a row each. full: its high while held and who or what sold it too."),
  group: z
    .enum(["analyst", "playbook"])
    .optional()
    .describe("Totals by analyst or by playbook instead of a row each: the record (made or lost, win rate, average R, days held, given back from the high, the S&P over the same days)."),
  limit: z.number().int().min(1).max(50).optional().describe("Newest first: default 10, at most 50."),
});
type Args = z.infer<typeof schema>;

/** What the screen and the model read: the account, the record's line, the rows' facts and the totals'. */
interface PositionsData {
  items: ToolUIItem[];
  /** The account, in the snapshot's words. */
  account: string;
  header: string;
  rows: PositionRowFacts[];
  groups: PositionGroupFacts[];
  detail: "line" | "full";
  asOf: string;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10);

interface Filters {
  analystId: string | null;
  setupId: string | null;
  ticker: string | null;
  since: Date | null;
  until: Date | null;
}
const inWindow = (d: Date | null, f: Filters) => (!f.since || (d != null && d >= f.since)) && (!f.until || (d != null && d <= f.until));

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
async function soldRows(trades: ClosedTrade[], spOver: SpOver, full: boolean): Promise<PositionRowFacts[]> {
  const ids = trades.map((t) => t.id).filter((id): id is string => !!id);
  const sources = full ? await closeSourcesOf(ids) : new Map<string, string | null>();
  return trades.map((t): PositionRowFacts => ({
    id: t.id ?? "",
    symbol: t.symbol ?? "?",
    analyst: t.analyst,
    playbook: setupName(t.setupId),
    direction: t.direction,
    quantity: t.quantity ?? null,
    avgCost: t.entry,
    openedAt: t.openedAt,
    closedAt: t.closedAt,
    peakPrice: t.peak,
    closePrice: t.close,
    realizedPnl: t.realizedPnl ?? null,
    cost: t.cost ?? null,
    r: round1(tradeR(t)),
    spMove: spOver(t),
    giveBackPts: round1(giveBackPts(t)),
    closeReason: t.closeReason ? reasonName(t.closeReason) : null,
    ...(full ? { closedBy: soldByWords(t.closeReason ?? null, t.id ? (sources.get(t.id) ?? null) : null) } : {}),
  }));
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

/** The S&P over a position's days, a fraction; null when it isn't priced. */
type SpOver = (t: ClosedTrade) => number | null;

/** The S&P over each position's days, from SPY's price when its first buy filled to its price at the sale. */
async function loadSpOver(trades: ClosedTrade[], ctx: ToolContext): Promise<SpOver> {
  if (!trades.length) return () => null;
  const oldest = trades.map((t) => t.openedAt).reduce((m, d) => (d < m ? d : m));
  const [buys, bars] = await Promise.all([
    firstBuysOf(trades.flatMap((t) => t.id ?? [])).catch(() => new Map<string, FirstBuy>()),
    loadDailyBars([BENCHMARK], etDateOf(new Date(oldest.getTime() - 7 * 86_400_000))).catch(() => null),
  ]);
  const boughtAt = (t: ClosedTrade) => (t.id ? buys.get(t.id)?.at : null) ?? t.openedAt;
  const spyAt = await loadSpyAt(trades.flatMap((t) => [boughtAt(t), t.closedAt]), bars?.get(BENCHMARK) ?? [], ctx.alpacaCreds);
  return (t) => moveFrom(spyAt(boughtAt(t)), spyAt(t.closedAt));
}

/** The totals by analyst or playbook: the sold ones as the record. */
function groupsOf(by: "analyst" | "playbook", sold: ClosedTrade[], spOver: SpOver): PositionGroupFacts[] {
  const nameOf = (t: ClosedTrade) => (by === "analyst" ? t.analyst : setupName(t.setupId));
  return [...new Set(sold.map(nameOf))]
    .map((name): PositionGroupFacts => {
      const s = sold.filter((t) => nameOf(t) === name);
      const r = buildTradeResults(s);
      const gbs = s.map(giveBackPts).filter((g): g is number => g != null);
      const sps = s.map(spOver).filter((x): x is number => x != null);
      return {
        name,
        sold: s.length,
        made: r.realizedPnl,
        winRatePct: s.length ? r.winRatePct : null,
        avgR: r.avgR,
        avgHoldDays: s.length ? r.avgHoldDays : null,
        avgGiveBackPts: round1(mean(gbs)),
        spAvg: mean(sps),
      };
    })
    .sort((a, b) => b.sold - a.sold);
}

/** The record's line: what is listed, and the sold ones' record (`resultsHeadline`). */
function headerOf(args: Args, ctx: ToolContext, sold: ClosedTrade[], shown: number, scope: string): string {
  const window = [args.since ? `from ${args.since}` : `since ${SCORECARD_SINCE.toISOString().slice(0, 10)}`, args.until ? `to ${args.until}` : null].filter(Boolean).join(" ");
  const text = [resultsHeadline(buildTradeResults(sold), window, ctx.runEnvironment ?? "PAPER"), !args.group && shown < sold.length ? `The newest ${shown} are listed.` : null].filter(Boolean).join(" ");
  return scope ? `${scope} — ${text}` : text;
}

/** The run page's one table: the header, then the totals or a row each. */
function itemsOf(account: string, header: string, rows: PositionRowFacts[], groups: PositionGroupFacts[], by: Args["group"], detail: "line" | "full", now: Date): ToolUIItem[] {
  const top: ToolUIItem[] = [{ kind: "generic", text: account }, { kind: "generic", text: header }];
  if (by) {
    return [
      ...top,
      ...(groups.length
        ? [{ kind: "table" as const, columns: [...POSITION_GROUP_COLUMNS.map((c) => c.label), by === "analyst" ? "Analyst" : "Playbook"], align: [0, 1, 2, 3, 4, 5, 6], rows: groups.map((g) => ({ cells: [...POSITION_GROUP_COLUMNS.map((c) => c.cell(g)), g.name] })) }]
        : []),
    ];
  }
  const columns = positionColumns(now, detail);
  return [
    ...top,
    ...(rows.length
      ? [{ kind: "table" as const, columns: columns.map((c) => c.label), align: [2, 3, 4, 5], rows: rows.map((p) => ({ ticker: p.symbol, cells: columns.map((c) => c.cell(p)) })) }]
      : []),
  ];
}

/** Dates come back as text once a reply is stored: the writer reads them as dates. */
const asDate = (d: unknown): Date | null => (d instanceof Date ? d : typeof d === "string" ? new Date(d) : null);
export const revived = (p: PositionRowFacts): PositionRowFacts => ({ ...p, openedAt: asDate(p.openedAt), closedAt: asDate(p.closedAt) });

/** The reply as the model reads it: the account, the record's line, then the totals or a row each, in the writer's words. */
export function positionsText(data: Pick<PositionsData, "header" | "rows" | "groups" | "detail" | "asOf"> & { account?: string | null }): string {
  const now = asDate(data.asOf) ?? new Date();
  return [...(data.account ? [data.account, ""] : []), data.header, ...(data.groups ?? []).map(positionGroupLine), ...(data.rows ?? []).map((p) => positionLine(revived(p), now, data.detail ?? "line"))].join("\n");
}

async function read(args: Args, ctx: ToolContext) {
  const analyst = await analystOf(args.analyst, ctx.accountId!);
  if (isReply(analyst)) return analyst;
  const playbook = playbookOf(args.playbook);
  if (isReply(playbook)) return playbook;
  const now = new Date();
  const detail = args.detail ?? "line";
  const f: Filters = { analystId: analyst.id, setupId: playbook.id, ticker: args.ticker ? args.ticker.toUpperCase() : null, since: dayBound(args.since, false), until: dayBound(args.until, true) };

  const [snapshot, sold] = await Promise.all([
    loadPortfolioSnapshot({ accountId: ctx.accountId!, environment: ctx.runEnvironment === "LIVE" ? "LIVE" : "PAPER", now }).catch(() => null),
    soldTrades(ctx, f),
  ]);
  const account = snapshot ? snapshotText(snapshot) : "The account couldn't be read.";
  const shownSold = sold.slice(0, args.limit ?? 10);
  const spOver = await loadSpOver(args.group ? sold : shownSold, ctx);
  const rows = args.group ? [] : await soldRows(shownSold, spOver, detail === "full");
  const groups = args.group ? groupsOf(args.group, sold, spOver) : [];

  const scope = [analyst.name, args.playbook, f.ticker].filter(Boolean).join(" · ");
  const header = headerOf(args, ctx, sold, shownSold.length, scope);
  const data: PositionsData = { items: itemsOf(account, header, rows, groups, args.group, detail, now), account, header, rows, groups, detail, asOf: now.toISOString() };
  return { summary: header, data, sources: [] as [] };
}

export const getPositions = defineTool({
  description:
    "The account, then the positions we sold, one row each. The account: its value, cash, the day, since the start against the money put in, the money by sector and industry, and the day's buys and sales. " +
    "Each sold position: its buy and sale, what it made or lost (its trims included), the days held, R, the S&P over the same days, what it gave back from its high and why it closed; the analyst and the playbook; and its id. " +
    "A stock we hold is its row in get_stocks; a position's trades are get_trades', by its id. The filters combine; `group` gives the totals by analyst or playbook instead. " +
    "It reads the run's own account (PAPER unless the run is LIVE), and only reads. What the positions made is never the account's return, which is measured against deposits; sold ones go back to May 27, 2026.",
  schema,
  ui: "tool-ui" as const,
  groupId: "Reading",
  progressLabel: (args) =>
    args.ticker ? `Reading the account and the sales of $${args.ticker.toUpperCase()}` : args.group ? `Reading the account and the record by ${args.group}` : "Reading the account and the record",

  // The model reads the lines; the screen keeps its rows.
  forModel: (result) => {
    if (!result.ok) return result;
    const data = result.data as Partial<PositionsData> | undefined;
    if (!data || typeof data.header !== "string" || !Array.isArray(data.rows)) return result;
    return positionsText({ account: data.account ?? null, header: data.header, rows: data.rows, groups: data.groups ?? [], detail: data.detail ?? "line", asOf: data.asOf ?? new Date().toISOString() });
  },

  execute: async (args, ctx) => {
    if (!ctx.accountId) return said("No account in scope.");
    return read(args, ctx);
  },
});
