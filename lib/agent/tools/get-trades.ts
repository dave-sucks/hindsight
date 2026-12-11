/**
 * get_trades — the trades, proposed or done, one line each (ER-150, PR 3). It replaced list_proposals and
 * read_trade_results: a trade is one thing whether it waits for the owner, was answered or was closed.
 *
 * `stage` is where it stands: the Order's own status (AWAITING_APPROVAL, the default, waiting for the owner; FILLED,
 * REJECTED, EXPIRED, WITHDRAWN and the rest, his answers), `all`, or CLOSED: the positions closed and how each did,
 * the record by playbook and by analyst with the S&P and the give-back over the same days. The filters combine:
 * `intent`, `since` and `until` (the day it was proposed, or closed), `ticker`, `analyst` (name or id) and
 * `playbook` (name or id).
 *
 * The model reads lines: a proposal's (lib/agent/proposal-line.ts, the same line a replayed case reads) and a closed
 * trade's (`resultLines`). The run page draws the same trades in its one table. It only reads: approving or declining
 * is the owner's, on the card (docs/plans/TRADE_AS_PROPOSAL.md).
 *
 * Proposals: their facts from `proposalFactsOf` (lib/agent/proposal-facts-load.ts), the loader the replies of the
 * tools that act read too.
 * Closed trades: the builder /performance uses (lib/performance/trade-results.ts), so the chat and the page cannot
 * disagree about a win rate. Realized trade P&L only, never the account's return, which is measured against deposits
 * (lib/portfolio/contributions.ts).
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { loadClosedTrades, SCORECARD_SINCE } from "@/lib/performance/load-setup-scorecard";
import { buildTradeResults, closedTradeLine, CLOSED_TRADE_COLUMNS, lineOf, resultsHeadline, type Cell, type Column, type TradeResults } from "@/lib/performance/trade-results";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { prisma } from "@/lib/prisma";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import type { ToolContext } from "@/lib/agent/tool-context";
import { ORDER_WITH_ANALYST, proposalFactsOf } from "@/lib/agent/proposal-facts-load";
import { ORDER_INTENTS, ORDER_STATUSES, dayBound, isProposalFacts, proposalsHeader, proposalsTable, proposalsText, type ProposalDetail, type ProposalFacts } from "@/lib/agent/proposal-line";
import { NO_SETUP_FITS, setupIndex } from "@/lib/agent/knowledge/setups";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a New York date, YYYY-MM-DD");

/** Where a trade stands: an Order's own status, every proposal, or the positions closed. */
export const TRADE_STAGES = [...ORDER_STATUSES, "all", "CLOSED"] as const;

const schema = z.object({
  stage: z
    .enum(TRADE_STAGES)
    .optional()
    .describe(
      "Left out: the trades waiting for the owner now (AWAITING_APPROVAL). His answers: FILLED approved and filled, REJECTED declined, EXPIRED let run out, WITHDRAWN taken back by its analyst; all for every proposal. CLOSED: the positions closed, how each did, and the record by playbook and by analyst.",
    ),
  intent: z
    .enum(ORDER_INTENTS)
    .optional()
    .describe("Only buys (OPEN), adds (ADD), trims (PARTIAL_CLOSE), sales (CLOSE) or moves to another analyst (MOVE). Not with CLOSED."),
  since: ymd.optional().describe("Proposed (or, with CLOSED, closed) on or after this New York date, YYYY-MM-DD."),
  until: ymd.optional().describe("Proposed (or, with CLOSED, closed) on or before this New York date, YYYY-MM-DD."),
  ticker: z.string().optional().describe("One stock."),
  analyst: z.string().optional().describe("One analyst's trades, by its name or id."),
  playbook: z.string().optional().describe("One playbook's trades, by its name or id; none, the trades on stocks with no playbook."),
  detail: z.enum(["line", "full"]).optional().describe("line (the default): one line each. full: a proposal's reason and how it ended too."),
  limit: z.number().int().min(1).max(100).optional().describe(`Newest first: default 50 proposals, or 10 closed trades (at most 25).`),
});
type Args = z.infer<typeof schema>;

/** What the screen and the model read of proposals: the line's facts, the header's counts, and the screen's rows. */
interface ProposalsData {
  items: ToolUIItem[];
  status: string;
  proposals: ProposalFacts[];
  more: number;
}

type Reply = { summary: string; data: Record<string, unknown>; sources: [] };
const said = (text: string): Reply => ({ summary: text, data: { items: [{ kind: "generic" as const, text }] }, sources: [] });

/** An analyst by its name or id on the account; a miss names the analysts there are. */
async function analystOf(name: string | undefined, accountId: string): Promise<{ id: string | null; name: string | null } | Reply> {
  if (!name?.trim()) return { id: null, name: null };
  const want = name.trim().toLowerCase();
  const all = await prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true } });
  const hit = all.find((a) => a.id.toLowerCase() === want || a.name.toLowerCase() === want);
  return hit ?? said(`No analyst of ours is named ${name}. On this account: ${all.map((a) => a.name).join(", ")}.`);
}

/** A playbook by its name or id, or none (`NO_SETUP_FITS`); a miss names the playbooks there are. */
export function playbookOf(name: string | undefined): { id: string | null } | Reply {
  if (!name?.trim()) return { id: null };
  const want = name.trim().toLowerCase();
  if (want === "none") return { id: NO_SETUP_FITS };
  const hit = setupIndex().find((p) => p.id.toLowerCase() === want || p.name.toLowerCase() === want);
  return hit ? { id: hit.id } : said(`No playbook is named ${name}. The playbooks: ${setupIndex().map((p) => p.name).join(", ")}; or none.`);
}

/** A stock's playbook is the one asked. None is a stock never filed under one, or filed under none fits: its row says "none" for both. */
export function isPlaybook(setupId: string | null | undefined, asked: string): boolean {
  const id = (setupId ?? "").toUpperCase();
  return asked === NO_SETUP_FITS ? !id || id === NO_SETUP_FITS : id === asked;
}

const isReply = (x: unknown): x is Reply => !!x && typeof x === "object" && "summary" in x;

/** Enough to answer "how are we doing" without pasting the whole book. */
const MAX_RECENT = 25;

const NOTHING_CLOSED = "Nothing closed in this window. Open positions are not results: they are in the portfolio.";
const pct = (x: number) => `${x >= 0 ? "+" : "\u2212"}${Math.abs(x).toFixed(1)}%`;
const toned = (n: number | null | undefined, text: string): Cell => (n == null || n === 0 ? text : { text, tone: n > 0 ? "pos" : "neg" });
const rText = (r: number | null) => (r == null ? "\u2014" : `${r >= 0 ? "+" : ""}${r}R`);
const spCell = (x: number | null | undefined): Cell => (x == null ? "\u2014" : toned(x, pct(x * 100)));
const dash = (x: string) => (x === "\u2014" ? null : x);
const giveBack = (pts: number | null | undefined) => (pts != null ? `${pts.toFixed(1)} pts` : "\u2014");

type SetupRecord = TradeResults["bySetup"][number];
type AnalystRecord = TradeResults["byAnalyst"][number];

/** The record by playbook, a row each: the page's table and, joined, the model's line (which leads with the playbook). */
const SETUP_COLUMNS: readonly Column<SetupRecord>[] = [
  { label: "Trades", cell: (s) => String(s.trades), said: (x) => `${x} trade${x === "1" ? "" : "s"}` },
  { label: "Win rate", cell: (s) => `${s.winRatePct}%`, said: (x) => `${x} win` },
  { label: "Average R", cell: (s) => toned(s.avgR, rText(s.avgR)), said: dash },
  { label: "Days held", cell: (s) => `${s.avgHoldDays}d`, said: (x) => `${x} held` },
  { label: "Given back from the peak", cell: (s) => giveBack(s.avgGiveBackPts), said: (x) => (x === "\u2014" ? null : `${x} given back from the peak`) },
  { label: "S&P same days", cell: (s) => spCell(s.spAvg), said: (x) => (x === "\u2014" ? null : `S&P ${x} over the same days`) },
  { label: "Playbook", cell: (s) => s.setup, said: () => null },
];

/** The record by analyst, a row each, the same way (the line leads with the analyst). */
const ANALYST_COLUMNS: readonly Column<AnalystRecord>[] = [
  { label: "Trades", cell: (a) => String(a.trades), said: (x) => `${x} trade${x === "1" ? "" : "s"}` },
  { label: "Win rate", cell: (a) => `${a.winRatePct}%`, said: (x) => `${x} win` },
  { label: "Average R", cell: (a) => toned(a.avgR, rText(a.avgR)), said: dash },
  { label: "Given back from the peak", cell: (a) => giveBack(a.avgGiveBackPts), said: (x) => (x === "\u2014" ? null : `${x} given back from the peak`) },
  { label: "S&P same days", cell: (a) => spCell(a.spAvg), said: (x) => (x === "\u2014" ? null : `S&P ${x} over the same days`) },
  { label: "Analyst", cell: (a) => a.analyst, said: () => null },
];

/** A table of the run page from its columns: the labels once, a row of cells each, the number columns aligned. */
function tableFrom<T>(columns: readonly Column<T>[], xs: readonly T[], align: number[], ticker?: (x: T) => string): ToolUIItem {
  return {
    kind: "table",
    columns: columns.map((c) => c.label),
    align,
    rows: xs.map((x) => ({ ...(ticker ? { ticker: ticker(x) } : {}), cells: columns.map((c) => c.cell(x)) })),
  };
}

/**
 * The closed trades, one set of columns each for the record by playbook, by analyst and the trades
 * (`CLOSED_TRADE_COLUMNS`, lib/performance/trade-results.ts): the run page draws them as its one table
 * (`resultItems`), the model reads each row as its line joined from the same cells (`resultLines`).
 */
export function resultItems(r: Partial<TradeResults>, first: string): ToolUIItem[] {
  const recent = r.recent ?? [];
  const bySetup = r.bySetup ?? [];
  const byAnalyst = r.byAnalyst ?? [];
  return [
    { kind: "generic", text: first },
    ...((r.trades ?? recent.length) === 0 ? [{ kind: "generic" as const, text: NOTHING_CLOSED }] : []),
    ...(bySetup.length ? [tableFrom(SETUP_COLUMNS, bySetup, [0, 1, 2, 3, 4, 5])] : []),
    ...(byAnalyst.length > 1 ? [tableFrom(ANALYST_COLUMNS, byAnalyst, [0, 1, 2, 3, 4])] : []),
    ...(recent.length ? [tableFrom(CLOSED_TRADE_COLUMNS, recent, [1, 2, 3, 4, 5, 6, 7], (t) => t.symbol)] : []),
  ];
}

/** The same reply as the model reads it: the first line, then each row of each table as its line. */
export function resultLines(r: Partial<TradeResults>, first: string): string[] {
  const recent = r.recent ?? [];
  const byAnalyst = r.byAnalyst ?? [];
  return [
    first,
    ...((r.trades ?? recent.length) === 0 ? [NOTHING_CLOSED] : []),
    ...(r.bySetup ?? []).map((s) => lineOf(SETUP_COLUMNS, s, `playbook ${s.setup}`)),
    ...(byAnalyst.length > 1 ? byAnalyst.map((a) => lineOf(ANALYST_COLUMNS, a, a.analyst)) : []),
    ...recent.map(closedTradeLine),
  ];
}

/** The proposals: waiting, answered or every one, a line each. */
async function proposalsRead(args: Args, ctx: ToolContext, analystId: string | null, setupId: string | null) {
    const status = args.stage ?? "AWAITING_APPROVAL";
    const take = args.limit ?? 50;
    const since = dayBound(args.since, false);
    const until = dayBound(args.until, true);

    // Order carries userId + positionId but NOT accountId — scope through
    // the position relation. (Getting this wrong is what broke read_database.)
    // A date bound reads when it was proposed: its card's time, else when the order was saved (proposedOn).
    const range = since || until ? { ...(since ? { gte: since } : {}), ...(until ? { lte: until } : {}) } : null;
    // A playbook's trades: the orders on its stocks' theses; none's, also an order on no thesis.
    const none = setupId === NO_SETUP_FITS;
    const onTheses = setupId
      ? (await prisma.thesis.findMany({ where: { userId: ctx.userId, ...(none ? { OR: [{ setupId: null }, { setupId }] } : { setupId }) }, select: { id: true } })).map((t) => t.id)
      : null;
    const where = {
      position: {
        accountId: ctx.accountId,
        ...(analystId ? { analystId } : {}),
      },
      ...(status === "all" ? {} : { status }),
      ...(args.intent ? { intent: args.intent } : {}),
      ...(args.ticker ? { symbol: args.ticker.toUpperCase() } : {}),
      ...(ctx.runEnvironment ? { environment: ctx.runEnvironment } : {}),
      AND: [
        // A cancel order is no proposal.
        { OR: [{ intent: null }, { intent: { not: "CANCEL" } }] },
        ...(range ? [{ OR: [{ proposedAt: range }, { proposedAt: null, createdAt: range }] }] : []),
        ...(onTheses ? [none ? { OR: [{ thesisId: null }, { thesisId: { in: onTheses } }] } : { thesisId: { in: onTheses } }] : []),
      ],
    };
    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: ORDER_WITH_ANALYST,
        orderBy: { createdAt: "desc" },
        take,
      }),
      prisma.order.count({ where }),
    ]);

    const proposals = await proposalFactsOf(orders, ctx);
    const more = Math.max(0, total - proposals.length);

    const header = proposalsHeader(proposals.length, status, more);
    const items: ToolUIItem[] = [
      { kind: "generic", text: header },
      // The run page's one table, from the same facts and in the same words as the model's lines.
      ...(proposals.length ? [{ kind: "table" as const, ...proposalsTable(proposals) }] : []),
    ];

    const data: ProposalsData = { items, status, proposals, more };
    return { summary: header, data, sources: [] as [] };
}

/** The positions closed: the record overall, by playbook and by analyst, and the newest trades one by one. */
async function closedRead(args: Args, ctx: ToolContext, analyst: { id: string | null; name: string | null }, setupId: string | null) {
  const all = await loadClosedTrades({
    accountId: ctx.accountId!,
    ...(ctx.runEnvironment ? { environment: ctx.runEnvironment } : {}),
    ...(analyst.id ? { analystId: analyst.id } : {}),
  });
  const since = dayBound(args.since, false);
  const until = dayBound(args.until, true);
  const trades = all.filter(
    (t) =>
      (!since || t.closedAt >= since) &&
      (!until || t.closedAt <= until) &&
      (!args.ticker || (t.symbol ?? "").toUpperCase() === args.ticker.toUpperCase()) &&
      (!setupId || isPlaybook(t.setupId, setupId)),
  );
  const windowLabel = since || until
    ? [args.since ? `from ${args.since}` : `since ${SCORECARD_SINCE.toISOString().slice(0, 10)}`, args.until ? `to ${args.until}` : null].filter(Boolean).join(" ")
    : `since ${SCORECARD_SINCE.toISOString().slice(0, 10)}`;
  const scope = [analyst.name, args.playbook, args.ticker?.toUpperCase()].filter(Boolean).join(" · ");
  const limit = Math.min(args.limit ?? 10, MAX_RECENT);
  // SPY's closes from a week before the oldest trade opened: the S&P over each, and over each group's.
  const oldest = trades.reduce((m, t) => (t.openedAt < m ? t.openedAt : m), new Date());
  const spy = trades.length
    ? ((await loadDailyBars([BENCHMARK], etDateOf(new Date(oldest.getTime() - 7 * 86_400_000))).catch(() => null))?.get(BENCHMARK) ?? [])
    : [];
  const r = buildTradeResults(trades, limit, spy);
  const headline = resultsHeadline(r, windowLabel);
  const first = scope ? `${scope} — ${headline}` : headline;
  return { summary: first, data: { items: resultItems(r, first), results: r }, sources: [] as [] };
}

export const getTrades = defineTool({
  description:
    "The trades, proposed or done, one line each. Left out, the ones waiting for the owner now: the stock, side and shares, analyst, the date and price proposed, when it ends, the price now, the move since and the S&P over the same days, and its id. " +
    "A stage reads his answers (the fill's price, what his answer made or lost in dollars on its shares) or CLOSED: how the closed trades did, overall, by playbook and by analyst (win rate, the average gain in multiples of the risk, days held, what each gave back from its high, the S&P over the same days), and the newest closed trades one by one. " +
    "The filters combine. It reads the run's own account (PAPER unless the run is LIVE), and only reads: approving or declining is the owner's, on the card. A closed trade's dollars are its own gain or loss, never the account's return, which is measured against deposits; it covers trades closed since May 27, 2026.",
  schema,
  ui: "tool-ui" as const,
  groupId: "Reading",
  progressLabel: (args) =>
    args.stage === "CLOSED"
      ? "Reading the closed trades"
      : args.ticker
        ? `Checking trades on $${args.ticker.toUpperCase()}`
        : (args.stage ?? "AWAITING_APPROVAL") === "AWAITING_APPROVAL"
          ? "Checking the approval queue"
          : "Listing trades",

  // The model reads the lines; the screen keeps its rows.
  forModel: (result, input) => {
    if (!result.ok) return result;
    const data = result.data as (Partial<ProposalsData> & { results?: Partial<TradeResults> }) | undefined;
    if (data?.results) {
      return resultLines(data.results, result.summary ?? "").join("\n");
    }
    if (!data || !Array.isArray(data.proposals) || !data.proposals.every(isProposalFacts)) return result;
    return proposalsText({ proposals: data.proposals, status: data.status ?? "AWAITING_APPROVAL", more: data.more ?? 0 }, (input?.detail ?? "line") as ProposalDetail);
  },

  execute: async (args, ctx) => {
    if (!ctx.accountId) return said("No account in scope.");
    const analyst = await analystOf(args.analyst, ctx.accountId);
    if (isReply(analyst)) return analyst;
    const playbook = playbookOf(args.playbook);
    if (isReply(playbook)) return playbook;
    return args.stage === "CLOSED" ? closedRead(args, ctx, analyst, playbook.id) : proposalsRead(args, ctx, analyst.id, playbook.id);
  },
});
