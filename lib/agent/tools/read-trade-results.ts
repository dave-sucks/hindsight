/**
 * read_trade_results — how the closed book actually did (DAV-295).
 *
 * The chat could list theses, positions, proposals, filings, earnings and
 * screens, but nothing read realized results, so "how is the PEAD analyst
 * doing" or "which setup is working" could only be guessed from open
 * positions. This reads what /performance already computes — the same
 * builder, so the chat and the page cannot disagree about a win rate.
 *
 * Read-only. Renders through the generic ToolUIRenderer: a generic row for
 * the headline, then the run page's one table for the record by playbook,
 * by analyst, and the individual trades (`resultItems`). Never a per-tool
 * renderer (CLAUDE.md).
 *
 * Realized TRADE P&L only. Account return is measured against net
 * contributed capital (lib/portfolio/contributions.ts) because a deposit
 * raises equity without being a gain; the summary says so in words.
 *
 * Each trade carries the S&P over its days, from SPY's stored closes
 * (`DailyPrice`, one read; no vendor call). The model reads the rows as text
 * lines (`resultRows`, the same rows the screen draws).
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { loadClosedTrades, SCORECARD_SINCE } from "@/lib/performance/load-setup-scorecard";
import { buildTradeResults, resultsHeadline, tradeLineText, type TradeResults } from "@/lib/performance/trade-results";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { prisma } from "@/lib/prisma";
import type { ToolUIItem } from "@/lib/agent/tool-result";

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
        (s.avgGiveBackPts != null ? `, ${s.avgGiveBackPts.toFixed(1)}pts given back from the peak` : ""),
    });
  }
  if ((r.byAnalyst ?? []).length > 1) {
    for (const a of r.byAnalyst ?? []) {
      rows.push({ kind: "generic", text: `${a.analyst}: ${a.trades} trade${a.trades === 1 ? "" : "s"}, ${a.winRatePct}% win${a.avgR != null ? `, ${a.avgR >= 0 ? "+" : ""}${a.avgR}R` : ""}` });
    }
  }
  for (const t of recent) rows.push({ kind: "ticker", ticker: t.symbol, tag: t.gainPct >= 0 ? "Win" : "Loss", text: tradeLineText(t) });
  return rows;
}

type Cell = string | { text: string; tone?: "pos" | "neg" };
const toned = (n: number | null | undefined, text: string): Cell => (n == null || n === 0 ? text : { text, tone: n > 0 ? "pos" : "neg" });
const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}%`;
const rText = (r: number | null) => (r == null ? "—" : `${r >= 0 ? "+" : ""}${r}R`);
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
      columns: ["Trades", "Win rate", "Average R", "Days held", "Given back from the peak", "Playbook"],
      align: [0, 1, 2, 3, 4],
      rows: bySetup.map((s) => ({
        cells: [String(s.trades), `${s.winRatePct}%`, toned(s.avgR, rText(s.avgR)), `${s.avgHoldDays}d`, s.avgGiveBackPts != null ? `${s.avgGiveBackPts.toFixed(1)} pts` : "—", s.setup],
      })),
    });
  }
  if ((r.byAnalyst ?? []).length > 1) {
    items.push({
      kind: "table",
      columns: ["Trades", "Win rate", "Average R", "Analyst"],
      align: [0, 1, 2],
      rows: (r.byAnalyst ?? []).map((a) => ({ cells: [String(a.trades), `${a.winRatePct}%`, toned(a.avgR, rText(a.avgR)), a.analyst] })),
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

export const readTradeResultsTool = defineTool({
  description:
    "How the closed trades did: how many won, the average gain in multiples of the risk, days held, how much each gave back from its high, and the dollars made or lost, " +
    "overall, by playbook, by analyst, and the newest closed trades one by one, each with the S&P over the same days. " +
    "Use it for 'how have my trades done', 'how is the PEAD analyst doing', 'which playbook is working', " +
    "'what did we sell last week'. It only reads. It reports the run's own account (PAPER unless the run is LIVE) and says which. It covers trades closed since May 27, 2026, when the analysts were rebuilt; " +
    "earlier trades ran on analysts that no longer exist. These are the trades' own gains and losses, not the account's return, " +
    "which is measured against deposits.",
  schema: z.object({
    analyst: z
      .string()
      .optional()
      .describe("Limit to one analyst by name, e.g. 'PEAD Specialist'. Omit for every analyst on the account."),
    setup_id: z
      .string()
      .optional()
      .describe("Only one playbook, by its code: PEAD, MA_PULLBACK. Omit for every playbook."),
    days: z
      .number()
      .int()
      .positive()
      .max(400)
      .optional()
      .describe("Only trades closed in the last N days. Omit for everything since May 27, 2026."),
    limit: z
      .number()
      .int()
      .positive()
      .max(MAX_RECENT)
      .optional()
      .describe(`How many individual trades to list, newest first (default 10, max ${MAX_RECENT}).`),
  }),
  ui: "tool-ui",
  groupId: "research",

  // The model reads the rows as lines; the screen keeps its items.
  forModel: (result) => {
    if (!result.ok) return result;
    const data = result.data as { results?: Partial<TradeResults> } | undefined;
    if (!data?.results) return result;
    return resultRows(data.results, result.summary ?? "").map((row) => (row.kind === "ticker" ? `${row.ticker} ${row.tag ?? ""}: ${row.text}` : row.text)).join("\n");
  },

  execute: async (args, ctx) => {
    if (!ctx.accountId) {
      return { summary: "No account in scope.", data: { items: [{ kind: "generic" as const, text: "No account in scope." }] }, sources: [] };
    }
    const analystId = args.analyst
      ? (
          await prisma.agentConfig.findFirst({
            where: { accountId: ctx.accountId, name: { equals: args.analyst, mode: "insensitive" } },
            select: { id: true, name: true },
          })
        )?.id
      : undefined;
    if (args.analyst && !analystId) {
      const names = (await prisma.agentConfig.findMany({ where: { accountId: ctx.accountId }, select: { name: true } })).map((a) => a.name);
      return {
        summary: `No analyst called "${args.analyst}".`,
        data: { items: [{ kind: "generic" as const, text: `No analyst called "${args.analyst}". On this account: ${names.join(", ")}.` }] },
        sources: [],
      };
    }

    const all = await loadClosedTrades({
      accountId: ctx.accountId,
      ...(ctx.runEnvironment ? { environment: ctx.runEnvironment } : {}),
      ...(analystId ? { analystId } : {}),
    });
    const since = args.days != null ? new Date(Date.now() - args.days * 86_400_000) : null;
    const trades = all.filter(
      (t) =>
        (since == null || t.closedAt >= since) &&
        (args.setup_id == null || (t.setupId ?? "").toUpperCase() === args.setup_id.toUpperCase()),
    );

    const windowLabel = since
      ? `in the last ${args.days} days`
      : `since ${SCORECARD_SINCE.toISOString().slice(0, 10)}`;
    const scope = [args.analyst, args.setup_id].filter(Boolean).join(" · ");
    const limit = args.limit ?? 10;
    // SPY's closes from a week before the oldest trade listed opened: the S&P over each.
    const listed = [...trades].sort((a, b) => b.closedAt.getTime() - a.closedAt.getTime()).slice(0, limit);
    const oldest = listed.reduce((m, t) => (t.openedAt < m ? t.openedAt : m), new Date());
    const spy = listed.length
      ? ((await loadDailyBars([BENCHMARK], etDateOf(new Date(oldest.getTime() - 7 * 86_400_000))).catch(() => null))?.get(BENCHMARK) ?? [])
      : [];
    const r = buildTradeResults(trades, limit, spy);
    const headline = resultsHeadline(r, windowLabel);
    const first = scope ? `${scope} — ${headline}` : headline;
    return { summary: first, data: { items: resultItems(r, first), results: r }, sources: [] };
  },
});
