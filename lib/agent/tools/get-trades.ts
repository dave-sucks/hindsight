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
 * trade's (`resultRows`). The run page draws the same trades in its one table. It only reads: approving or declining
 * is the owner's, on the card (docs/plans/TRADE_AS_PROPOSAL.md).
 *
 * Proposals: one batched live quote for every stock and SPY, and one read of the stored closes (`DailyPrice`).
 * Closed trades: the builder /performance uses (lib/performance/trade-results.ts), so the chat and the page cannot
 * disagree about a win rate. Realized trade P&L only, never the account's return, which is measured against deposits
 * (lib/portfolio/contributions.ts).
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { loadClosedTrades, SCORECARD_SINCE } from "@/lib/performance/load-setup-scorecard";
import { buildTradeResults, resultsHeadline, tradeLineText, type TradeResults } from "@/lib/performance/trade-results";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { prisma } from "@/lib/prisma";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import type { ToolContext } from "@/lib/agent/tool-context";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { getLiveQuotes } from "@/lib/market-data/live-quote";
import type { DayBar } from "@/lib/discovery/pick-grades";
import { wasProposed } from "@/lib/proposals/staged";
import { moveOf } from "@/lib/proposals/move-card";
import { ORDER_INTENTS, ORDER_STATUSES, dayBound, isProposalFacts, priceNowOf, proposalPrices, proposalsHeader, proposalsText, proposedOn, type PriceNow, type ProposalDetail, type ProposalFacts } from "@/lib/agent/proposal-line";
import { answeredAt } from "@/lib/thesis/activity-feed";
import { setupIndex } from "@/lib/agent/knowledge/setups";

/** Display tag per intent — TRIM reads better than PARTIAL_CLOSE in a chip. */
const INTENT_TAG: Record<string, string> = {
  OPEN: "BUY",
  ADD: "ADD",
  CLOSE: "SELL",
  PARTIAL_CLOSE: "TRIM",
  MOVE: "MOVE",
};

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
  playbook: z.string().optional().describe("One playbook's trades, by its name or id."),
  detail: z.enum(["line", "full"]).optional().describe("line (the default): one line each. full: a proposal's reason and how it ended too."),
  limit: z.number().int().min(1).max(100).optional().describe(`Newest first: default 50 proposals, or 10 closed trades (at most ${25}).`),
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

/** A playbook by its name or id; a miss names the playbooks there are. */
function playbookOf(name: string | undefined): { id: string | null } | Reply {
  if (!name?.trim()) return { id: null };
  const want = name.trim().toLowerCase();
  const hit = setupIndex().find((p) => p.id.toLowerCase() === want || p.name.toLowerCase() === want);
  return hit ? { id: hit.id } : said(`No playbook is named ${name}. The playbooks: ${setupIndex().map((p) => p.name).join(", ")}.`);
}

const isReply = (x: unknown): x is Reply => !!x && typeof x === "object" && "summary" in x;

/** Enough to answer "how are we doing" without pasting the whole book. */
const MAX_RECENT = 25;

type Row = { kind: "generic"; text: string } | { kind: "ticker"; ticker: string; tag?: string; text: string };

/**
 * The rows of a reply, under its first line: the playbooks, the analysts, and
 * each trade. The screen draws them; the model reads them as lines. A replayed
 * case's reply may carry only its trades.
 */
export function resultRows(r: Partial<TradeResults>, first: string): Row[] {
  const recent = r.recent ?? [];
  const rows: Row[] = [{ kind: "generic", text: first }];
  if ((r.trades ?? recent.length) === 0) {
    rows.push({ kind: "generic", text: "Nothing closed in this window. Open positions are not results: they are in the portfolio." });
  }
  for (const s of r.bySetup ?? []) {
    rows.push({
      kind: "generic",
      text:
        `${s.setup}: ${s.trades} trade${s.trades === 1 ? "" : "s"}, ${s.winRatePct}% win` +
        (s.avgR != null ? `, ${s.avgR >= 0 ? "+" : ""}${s.avgR}R` : "") +
        `, ${s.avgHoldDays}d held` +
        (s.avgGiveBackPts != null ? `, ${s.avgGiveBackPts.toFixed(1)}pts given back from the peak` : "") +
        (s.spAvg != null ? `, S&P ${pct(s.spAvg * 100)} over the same days` : ""),
    });
  }
  if ((r.byAnalyst ?? []).length > 1) {
    for (const a of r.byAnalyst ?? []) {
      rows.push({
        kind: "generic",
        text:
          `${a.analyst}: ${a.trades} trade${a.trades === 1 ? "" : "s"}, ${a.winRatePct}% win${a.avgR != null ? `, ${a.avgR >= 0 ? "+" : ""}${a.avgR}R` : ""}` +
          (a.avgGiveBackPts != null ? `, ${a.avgGiveBackPts.toFixed(1)}pts given back from the peak` : "") +
          (a.spAvg != null ? `, S&P ${pct(a.spAvg * 100)} over the same days` : ""),
      });
    }
  }
  for (const t of recent) rows.push({ kind: "ticker", ticker: t.symbol, tag: t.gainPct >= 0 ? "Win" : "Loss", text: tradeLineText(t) });
  return rows;
}

type Cell = string | { text: string; tone?: "pos" | "neg" };
const toned = (n: number | null | undefined, text: string): Cell => (n == null || n === 0 ? text : { text, tone: n > 0 ? "pos" : "neg" });
const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}%`;
const rText = (r: number | null) => (r == null ? "—" : `${r >= 0 ? "+" : ""}${r}R`);
const spCell = (x: number | null | undefined): Cell => (x == null ? "—" : toned(x, pct(x * 100)));
const shortDay = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

/**
 * The same reply as the run page draws it: the first line, then the record by
 * playbook and by analyst and the trades, each in the run page's one table,
 * the numbers before the names. The model reads `resultRows` as lines.
 */
export function resultItems(r: Partial<TradeResults>, first: string): ToolUIItem[] {
  const recent = r.recent ?? [];
  const items: ToolUIItem[] = [{ kind: "generic", text: first }];
  if ((r.trades ?? recent.length) === 0) {
    items.push({ kind: "generic", text: "Nothing closed in this window. Open positions are not results: they are in the portfolio." });
  }
  const bySetup = r.bySetup ?? [];
  if (bySetup.length) {
    items.push({
      kind: "table",
      columns: ["Trades", "Win rate", "Average R", "Days held", "Given back from the peak", "S&P same days", "Playbook"],
      align: [0, 1, 2, 3, 4, 5],
      rows: bySetup.map((s) => ({
        cells: [String(s.trades), `${s.winRatePct}%`, toned(s.avgR, rText(s.avgR)), `${s.avgHoldDays}d`, s.avgGiveBackPts != null ? `${s.avgGiveBackPts.toFixed(1)} pts` : "—", spCell(s.spAvg), s.setup],
      })),
    });
  }
  if ((r.byAnalyst ?? []).length > 1) {
    items.push({
      kind: "table",
      columns: ["Trades", "Win rate", "Average R", "Given back from the peak", "S&P same days", "Analyst"],
      align: [0, 1, 2, 3, 4],
      rows: (r.byAnalyst ?? []).map((a) => ({ cells: [String(a.trades), `${a.winRatePct}%`, toned(a.avgR, rText(a.avgR)), a.avgGiveBackPts != null ? `${a.avgGiveBackPts.toFixed(1)} pts` : "—", spCell(a.spAvg), a.analyst] })),
    });
  }
  if (recent.length) {
    items.push({
      kind: "table",
      columns: ["Result", "Gain", "R", "Entry", "Exit", "Days held", "Made or lost", "S&P same days", "Closed", "Playbook"],
      align: [1, 2, 3, 4, 5, 6, 7],
      rows: recent.map((t) => ({
        ticker: t.symbol,
        cells: [
          t.gainPct >= 0 ? "Win" : "Loss",
          toned(t.gainPct, pct(t.gainPct)),
          toned(t.r, rText(t.r)),
          `$${t.entry.toFixed(2)}`,
          `$${t.close.toFixed(2)}`,
          `${t.daysHeld}d`,
          t.realizedPnl != null ? toned(t.realizedPnl, `${t.realizedPnl >= 0 ? "+" : "−"}$${Math.abs(t.realizedPnl).toFixed(2)}`) : "—",
          t.spMove != null ? toned(t.spMove, pct(t.spMove * 100)) : "not priced",
          `${shortDay(t.closedAt)}${t.closeReason ? ` (${t.closeReason.toLowerCase()})` : ""}`,
          t.setup,
        ],
      })),
    });
  }
  return items;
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
    const where = {
      position: {
        accountId: ctx.accountId,
        ...(analystId ? { analystId } : {}),
      },
      ...(status === "all" ? {} : { status }),
      ...(args.intent ? { intent: args.intent } : {}),
      ...(args.ticker ? { symbol: args.ticker.toUpperCase() } : {}),
      // A playbook's trades: the orders on its stocks' theses.
      ...(setupId ? { thesisId: { in: (await prisma.thesis.findMany({ where: { userId: ctx.userId, setupId }, select: { id: true } })).map((t) => t.id) } } : {}),
      ...(ctx.runEnvironment ? { environment: ctx.runEnvironment } : {}),
      AND: [
        // A cancel order is no proposal.
        { OR: [{ intent: null }, { intent: { not: "CANCEL" } }] },
        ...(range ? [{ OR: [{ proposedAt: range }, { proposedAt: null, createdAt: range }] }] : []),
      ],
    };
    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: { position: { include: { analyst: { select: { name: true } } } } },
        orderBy: { createdAt: "desc" },
        take,
      }),
      prisma.order.count({ where }),
    ]);

    // The prices: each stock's and SPY's stored closes from a week before the
    // oldest (its price then, when the proposal price wasn't saved, and the
    // S&P's start), and one batched live quote for all of them: the price in
    // the session, the last close after the bell (lib/market-data/live-quote.ts).
    const symbols = [...new Set(orders.map((o) => o.symbol.toUpperCase()))];
    const nowAt = new Date();
    let bars = new Map<string, DayBar[]>();
    let quotes: Awaited<ReturnType<typeof getLiveQuotes>> = {};
    if (orders.length > 0) {
      const oldest = new Date(Math.min(...orders.map((o) => proposedOn(o).getTime())));
      const from = etDateOf(new Date(oldest.getTime() - 7 * 86_400_000));
      const creds = ctx.alpacaCreds ?? (await resolveAlpacaCredentials(ctx.userId, ctx.runEnvironment ?? "PAPER")) ?? undefined;
      [bars, quotes] = await Promise.all([
        loadDailyBars([...symbols, BENCHMARK], from).catch(() => new Map<string, DayBar[]>()),
        getLiveQuotes([...symbols, BENCHMARK], { caller: "other", creds, now: nowAt }),
      ]);
    }
    /** The price now: the quote (live in the session, else its session's close), or the last stored close. */
    const priceNow = (symbol: string): PriceNow | null => priceNowOf(quotes[symbol]?.quote, bars.get(symbol) ?? [], nowAt);
    const spy = bars.get(BENCHMARK) ?? [];
    const spyNow = priceNow(BENCHMARK)?.price ?? null;

    const proposals: ProposalFacts[] = orders.map((o) => ({
      id: o.id,
      symbol: o.symbol.toUpperCase(),
      intent: o.intent,
      side: o.side,
      direction: o.position.direction,
      quantity: o.quantity,
      analyst: o.position.analyst?.name ?? null,
      analystId: o.position.analystId,
      moveTo: moveOf(o.move)?.toAnalyst ?? null,
      status: o.status,
      proposed: wasProposed(o),
      createdAt: o.createdAt.toISOString(),
      proposedAt: o.proposedAt?.toISOString() ?? null,
      answeredAt: wasProposed(o) ? (answeredAt(o)?.toISOString() ?? null) : null,
      proposedPrice: o.proposedPrice,
      // The S&P over the same days as the move: from the fill once filled.
      ...proposalPrices(proposedOn(o), bars.get(o.symbol.toUpperCase()) ?? [], spy, priceNow(o.symbol.toUpperCase()), spyNow, (o.status === "FILLED" && o.filledPrice != null ? o.filledAt : null) ?? proposedOn(o)),
      rationale: o.rationale,
      rejectionMessage: o.rejectionMessage,
      withdrawnReason: o.withdrawnReason,
      filledPrice: o.filledPrice,
      filledAt: o.filledAt?.toISOString() ?? null,
      expiresAt: o.expiresAt?.toISOString() ?? null,
    }));
    const more = Math.max(0, total - proposals.length);

    // The page's rows, in the run page's one table: what each would do to its position at today's price.
    const money = (n: number) => `${n < 0 ? "-" : "+"}$${Math.abs(n).toFixed(2)}`;
    const toned = (n: number, text: string) => (n === 0 ? text : { text, tone: n > 0 ? ("pos" as const) : ("neg" as const) });
    const word = (tag: string) => tag.charAt(0) + tag.slice(1).toLowerCase();
    const rows = orders.map((o) => {
      const pos = o.position;
      const currentPrice = priceNow(o.symbol.toUpperCase())?.price ?? pos.avgCost;
      const isLong = pos.direction === "LONG";
      const perShare = isLong ? currentPrice - pos.avgCost : pos.avgCost - currentPrice;
      const realizes = o.intent === "CLOSE" || o.intent === "PARTIAL_CLOSE" ? toned(perShare, money(perShare * o.quantity)) : "—";
      let stage: string;
      if (o.status === "AWAITING_APPROVAL" && o.expiresAt) {
        const hours = (o.expiresAt.getTime() - nowAt.getTime()) / 3_600_000;
        stage = hours <= 0 ? "expired" : `expires in ${hours.toFixed(1)}h`;
      } else if (o.status === "AWAITING_APPROVAL") {
        stage = `waiting ${Math.max(0, (nowAt.getTime() - o.createdAt.getTime()) / 3_600_000).toFixed(1)}h`;
      } else {
        stage = o.status.toLowerCase();
      }
      return {
        ticker: o.symbol,
        cells: [
          word(INTENT_TAG[o.intent ?? ""] ?? o.side),
          String(o.quantity),
          `$${currentPrice.toFixed(2)}`,
          toned(perShare, `${money(perShare * pos.quantity)} (${pos.avgCost > 0 ? ((perShare / pos.avgCost) * 100).toFixed(1) : "0.0"}%)`),
          realizes,
          o.environment === "LIVE" ? `${stage} · live` : stage,
          pos.analyst?.name ?? "—",
        ],
      };
    });
    const header = proposalsHeader(proposals.length, status, more);
    const items: ToolUIItem[] = [
      { kind: "generic", text: header },
      ...(rows.length ? [{ kind: "table" as const, columns: ["Side", "Shares", "Price now", "Position P&L", "Realizes", "Stage", "Analyst"], align: [1, 2, 3, 4], rows }] : []),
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
      (!setupId || (t.setupId ?? "").toUpperCase() === setupId),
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
      return resultRows(data.results, result.summary ?? "").map((row) => (row.kind === "ticker" ? `${row.ticker} ${row.tag ?? ""}: ${row.text}` : row.text)).join("\n");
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
