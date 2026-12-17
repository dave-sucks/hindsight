/**
 * get_theses — read the stocks held and watched, and those passed on or
 * dropped, at a depth (lib/agent/row-for-model.ts).
 *
 * One schema for every agent. Filters compose AND-style: `status` (any),
 * `tickers`, `ids`, `analyst`, `playbook` (its name or id, or none),
 * `situation` (the stocks in one, by the name a row gives) and `since` (a
 * passed or dropped stock's day). `sort_by` orders a list by a move the table
 * already carries: the day's, or the one since the status began (Since).
 *
 * The reply is one list, `stocks`, at one depth (`detail`) for every stock in it.
 * Each depth carries the stock as get_stocks gives it at the same depth, by
 * get_stocks' code, then our record at that depth:
 *   - `line`: every stock a line of the stock table, at any status: the market
 *     columns get_stocks writes (`marketCells`), then ours; a passed or retired
 *     one says how it ended in its Status, the first sentence of its closing
 *     note, and the move since in its Since. A list defaults to it.
 *   - `row`, the decision read: every stock a block: its get_stocks line, its
 *     chart line and its data at row (`stockDataByTicker`: the chart's levels,
 *     the last report and the next, Wall Street, the valuation), then its
 *     thesis (lib/agent/row-for-model.ts), after what each situation in the
 *     read asks and the rules every stock inherits, once. A read by name
 *     defaults to it; the book reads its stocks in a situation so
 *     (lib/agent/context/the-book.ts).
 *   - `full`: the same at full: get_stocks' full data, and the research.
 * A stock named that we have no thesis on comes as get_stocks gives it at the
 * read's depth, and the reply says so.
 *
 * Capped at 50 stocks a read; the passed and retired ones, newest ended
 * first, at `limit`, with how many more.
 */

import { getStockGics, type StockGics } from "@/lib/universe/stock-gics";
import { FALLBACK_STOP_PCT, loadAutoStopFor } from "@/lib/trading/auto-stop";

import { levelSlotOf } from "@/lib/agent/triggers/price-levels";
import { z } from "zod";
import { triggerForAgent } from "@/lib/agent/triggers/format";
import { firesNextWords } from "@/lib/agent/triggers/evaluate";
import { defineTool } from "@/lib/agent/define-tool";
import { accountWide } from "@/lib/agent/analyst-scope";
import { prisma } from "@/lib/prisma";
import { readPrice } from "@/lib/market-data/quote-age";
import { chartFacts } from "@/lib/market-data/indicator-snapshot";
import { BUY_FACTS, DEPTHS, inheritedOnce, LINE_FACTS, livePrice, ROW_FACTS, rowForModel, rowLines, rowText, type Depth } from "@/lib/agent/row-for-model";
import { chartsText, tickerChartLine } from "@/lib/agent/chart-line";
import { thesesText } from "@/lib/agent/theses-text";
import { buyLine, watchExpectation, type Expectation } from "@/lib/agent/expectation";
import { loadFillChart } from "@/lib/proposals/fill-chart";
import { getStocks, stockDataByTicker, stockDataText } from "@/lib/agent/tools/get-stocks";
import { sortStockRowsBy, STOCK_SORTS, stockBlocks, stockTableLines, stockTableNote, thesesIn, type StockTable } from "@/lib/agent/stock-table";
import { endedTheses, lastSales, linesNow, marketCaps, nextReports, sinceCloseMoves, sinceStarts, stockTableFromFacts, tableReads, watchStarts } from "@/lib/agent/stock-table-load";
import type { StockRead } from "@/lib/agent/triggers/check-read";
import { derivedNextReviewAt } from "@/lib/agent/triggers/defaults";
import type { Trigger } from "@/lib/agent/triggers/types";
import { guidanceCodes, listsTheStock, situationLabels, situationNamed, situationSaid, situationsFor, situationsTap, SITUATIONS, type SituationCode } from "@/lib/agent/situations";
import { guidanceFor } from "@/lib/agent/situation-skills";
import { runNoteLine } from "@/lib/agent/shared-notes";
import { loadStockFacts, type StockFacts } from "@/lib/agent/stock-facts";
import { loadPlaybooks } from "@/lib/agent/knowledge/load-playbook";
import { getSetup, NO_SETUP_FITS, setupIndex } from "@/lib/agent/knowledge/setups";
import { saleAnswered, soldReview, RECENTLY_SOLD_WINDOW_DAYS } from "@/lib/agent/sold-review";
import { researchAgeOf } from "@/lib/agent/thesis-research/research-age";
import { ENDED_STATUSES, LIVE_STATUSES, THESIS_STATUSES } from "@/lib/thesis-status";
import { dayBound } from "@/lib/agent/proposal-line";
import type { ToolContext } from "@/lib/agent/tool-context";

/** How a retired stock ended, as stored (`retiredReason`): each a status a read may ask for alone. */
const RETIRED_AS = ["SOLD", "DROPPED", "REPLACED"] as const;

/** The most stocks one read returns. */
const MAX_STOCKS = 50;

const schema = z.object({
  tickers: z.array(z.string()).optional().describe("Stocks by ticker (any case)."),
  ids: z.array(z.string()).optional().describe("Stocks by thesis id."),
  status: z
    .array(z.enum([...THESIS_STATUSES, ...RETIRED_AS]))
    .optional()
    .describe(
      "Leave it out for the stocks we hold and watch (HOLDING, WATCHING, PROMOTED). PASSED: a stock we researched and declined; RETIRED: one we no longer follow, whichever way it ended: SOLD, DROPPED (we stopped watching it) or REPLACED (a newer thesis took its place), each also asked for alone. Each passed or retired one is a line of the same table: its Status says how it ended, Why it ended the first sentence of its closing note, its Since the move since that day's close against the S&P.",
    ),
  analyst: z.string().optional().describe("One analyst's stocks, by its name or id."),
  playbook: z.string().optional().describe("One playbook's stocks, by its name or id; none for the stocks with no playbook."),
  situation: z
    .array(z.string())
    .optional()
    .describe(`The stocks in any of these situations, by the name a row gives, at any status (a just sold stock is retired): ${Object.values(SITUATIONS).map((s) => s.name).join(", ")}.`),
  since: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("A New York date, YYYY-MM-DD: the stocks passed on or dropped since then."),
  detail: z
    .enum(DEPTHS)
    .optional()
    .describe(
      "How much of every stock in the reply, each with the stock as get_stocks gives it at the same depth. line: a line each, one table, to scan. row: a block each, to decide: what each situation in the read asks, once, then the stock's line, chart line, chart levels, last report and next, Wall Street and valuation, then the thesis whole, its triggers with their ids and reasons, a trade waiting with its reason, and Activity since the last look. full: to research: the stock's full data, and adds the company, the bull and bear cases and the 45 days of Activity. Left out: row for stocks named by ticker or id, line for a list.",
    ),
  sort_by: z
    .enum(STOCK_SORTS)
    .optional()
    .describe("A list's order, the stocks we hold first: by the day's move (day) or the move since the status began, since we first bought or since the watch began (since). Left out: by the day's move."),
  sort: z.enum(["asc", "desc"]).optional().describe("desc, the biggest first (the default), or asc."),
  note_ids: z
    .array(z.string())
    .max(10)
    .optional()
    .describe("Activity lines to read whole, by the [id …] at the end of the line, on a read by ticker or id."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_STOCKS)
    .optional()
    .describe(
      "Max stocks to return. Default 25 on one analyst's list, else 50; hard cap 50. Every stock in a situation is returned; the limit cuts only the quiet ones, and the passed and retired ones, newest ended first, with how many more.",
    ),
});

type Args = z.infer<typeof schema>;

/** The statuses asked for as a filter: a status as stored, or a retired stock by how it ended. */
function statusWhere(asked: readonly string[]): object {
  const plain = asked.filter((s) => !(RETIRED_AS as readonly string[]).includes(s));
  const ended = asked.filter((s) => (RETIRED_AS as readonly string[]).includes(s));
  const parts = [...(plain.length ? [{ status: { in: plain } }] : []), ...(ended.length ? [{ status: "RETIRED", retiredReason: { in: ended } }] : [])];
  return parts.length === 1 ? parts[0] : { OR: parts.length ? parts : [{ status: { in: [] } }] };
}

/** The read's playbook filter: one playbook's id, or none (no playbook, or none fits). */
type PlaybookWhere = { setupId: string } | { OR: [{ setupId: null }, { setupId: string }] };

/** The depth a read asked for, or its default: a row for stocks by name, line for a list. */
export function depthOf(input: Pick<Args, "detail" | "tickers" | "ids"> | undefined): Depth {
  const named = (input?.tickers?.length ?? 0) > 0 || (input?.ids?.length ?? 0) > 0;
  return input?.detail ?? (named ? "row" : "line");
}

/**
 * The read as the model reads it, one list (`stocks`). At line, the stock table's lines. At row and full, what the
 * columns mean, the rules every stock inherits and what each situation in the read asks, once each, then one block a
 * stock: the stock as get_stocks gives it at the read's depth, then our thesis on it, its own cells and its fields at
 * the read's depth (lib/agent/row-for-model.ts). A read saved before the reply said its depth and carried its rows in
 * the table is written from its own lists.
 */
export function thesesForModel(data: Record<string, unknown>, input: Partial<Args> | undefined): Record<string, unknown> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { cards: _cards, quiet_theses: _quiet, theses: _rows, stocks, sold_to_review: soldRaw, left_out: leftOut, detail: _detail, ...rest } = data;
  const { depth, saved, table, rows } = readOf(data, input);
  const atDepth = (row: Record<string, unknown>) => rowForModel(row, { depth: depth === "row" ? "row" : "full" });
  const inherited = depth !== "line" ? inheritedOnce(rows) : [];
  // A read saved before Dec 14 carried its just-sold stocks in a list of their own; a read now has them in `stocks`.
  const sold = Array.isArray(soldRaw) ? (soldRaw as Array<{ situations?: SituationCode[] }>) : [];
  // What each situation in the read asks comes once at row and full, however the stocks were picked: one text per code,
  // the part for a stock we hold, for one we watch, or both.
  const guidance =
    depth !== "line"
      ? guidanceFor([
          ...rows.flatMap((r) => guidanceCodes(String(r.status), Array.isArray(r.situations) ? (r.situations as SituationCode[]) : []).map((code) => ({ code, held: r.status === "HOLDING" }))),
          ...sold.flatMap((x) => x.situations ?? []).map((code) => ({ code, held: false })),
        ])
      : {};
  // A stock's thesis's fields in its block (the analyst and the situations are its own cells).
  const thesisLines = (thesis: Record<string, unknown>): string[] => rowLines(atDepth(thesis), ["analyst", "situations"]);
  const savedLines = table ? stockTableLines(table) : Array.isArray(stocks) ? (stocks as string[]) : [];
  const list =
    depth === "line"
      ? savedLines
      : !saved && table
        ? stockBlocks(table, (r) => (r.thesis ? thesisLines(r.thesis) : []))
        : [
            savedLines.join("\n"),
            // A read saved before each stock carried get_stocks' part: its chart lines from the chart it saved, by get_stocks' writer.
            chartsText(rows.flatMap((r) => tickerChartLine(String(r.ticker), r.chart && typeof r.chart === "object" ? (r.chart as Record<string, unknown>) : null, livePrice(r)) ?? [])),
            ...rows.map((r) => rowText(atDepth(r))),
          ].filter(Boolean);
  return {
    ...rest,
    detail: depth,
    // What the columns mean, once above the blocks; a line read's table says it on its first line.
    ...(depth !== "line" && !saved && table ? { about: stockTableNote(table, true) } : {}),
    ...(sold.length > 0 ? { sold_to_review: sold.map((x) => ({ ...x, situations: (x.situations ?? []).map(situationSaid) })) } : {}),
    // By the situation's name, the words a row's tag opens with: the model reads no code.
    ...(Object.keys(guidance).length > 0 ? { guidance: Object.fromEntries(Object.entries(guidance).map(([code, text]) => [situationSaid(code as SituationCode), text])) } : {}),
    ...(inherited.length > 0 ? { inherited } : {}),
    stocks: list,
    // The named stocks we have no thesis on, as get_stocks gives them; and the stocks past the most get_stocks reads in one call.
    ...(typeof data.no_thesis === "string" ? { no_thesis: data.no_thesis } : {}),
    ...(typeof data.stock_data_more === "string" ? { stock_data_more: data.stock_data_more } : {}),
    // The last line of the read, when its cap left stocks out.
    ...(leftOut ? { left_out: leftOut } : {}),
  };
}

/**
 * A read's depth and its theses: the depth it says, else the call's; its theses beside their table lines. A read saved
 * before the reply said its depth carried its rows in a list of their own (`theses`).
 */
function readOf(data: Record<string, unknown>, input: Partial<Args> | undefined) {
  const detail = data.detail;
  // A reply saved before it carried its depth: the depth its call asked for, else that day's default, full for stocks by name.
  const named = (input?.tickers?.length ?? 0) > 0 || (input?.ids?.length ?? 0) > 0;
  const depth: Depth = detail === "line" || detail === "row" || detail === "full" ? detail : (input?.detail ?? (named ? "full" : "line"));
  const table = data.stocks && typeof data.stocks === "object" && !Array.isArray(data.stocks) ? (data.stocks as StockTable) : null;
  const saved = detail === undefined;
  const rows = !saved ? thesesIn(data) : Array.isArray(data.theses) ? (data.theses as Array<Record<string, unknown>>) : [];
  return { depth, saved, table, rows };
}

/** Each stock's thesis as the model reads it in its block, at the read's depth (rowForModel); none at line. */
export function rowsForModel(data: Record<string, unknown>, input: Partial<Args> | undefined): Array<Record<string, unknown>> {
  const { depth, rows } = readOf(data, input);
  return depth === "line" ? [] : rows.map((r) => rowForModel(r, { depth: depth === "row" ? "row" : "full" }));
}

export { thesesText };

export const getTheses = defineTool({
  description:
    "Reads the stocks we hold and watch, and the ones we passed on or dropped, at a depth (detail): a line, a row, or full. The stock table is already in the first message of any run given the book: call this for stocks by ticker or id, several in one call, for a part of the list (one playbook, the stocks in a situation, sorted by a move), or for stocks passed on or dropped (status). " +
    "Every depth carries the stock as get_stocks gives it at the same depth, then our thesis. At row, to decide, a stock's block is its line, chart line, chart levels, last report and next, Wall Street with its month's change and valuation; then our thesis: the move since its status began, its position and situations, the floor and what it risks, every trigger with its id, its distance from the price and its reason, a trade waiting with its reason, the belief, the opinion, the KPIs, the conviction's reason and its Activity since the last look (`said`); full, to research, adds the stock's reports, financials and insiders, what the company does, the bull and bear cases and the 45 days of Activity. A stock we have no thesis on comes as get_stocks gives it. A stock sold in the last two weeks that no run has answered for is in the just sold situation, at its retired status.",
  schema,
  ui: "thesis-card" as const,
  // The screen draws the one list; the model reads the read as text at its depth (thesesForModel, thesesText).
  forModel: (result, input) => {
    if (!result.ok) return result;
    const data = result.data as Record<string, unknown> | undefined;
    if (!data) return result;
    return thesesText(result.summary, thesesForModel(data, input));
  },

  progressLabel: (args) => {
    if (args.tickers && args.tickers.length === 1) {
      return `Reading $${args.tickers[0].toUpperCase()}'s thesis`;
    }
    if (args.ids && args.ids.length === 1) {
      return "Reading a thesis";
    }
    return "Reading the theses";
  },

  execute: async (args, ctx) => {
    if (!ctx.userId) return { summary: "No user in scope: no stocks to read.", data: { count: 0 }, sources: [] };
    const named = !!((args.tickers && args.tickers.length > 0) || (args.ids && args.ids.length > 0));
    const depth = depthOf(args);
    // Rows are built at a row's depth or in full; a line is the table's.
    const rowDepth: Depth = depth === "row" ? "row" : "full";

    // Left out, the stocks we hold and watch. A passed or dropped stock is a line, unless it is named at a row's depth or in full.
    const asked = (args.status ?? [...LIVE_STATUSES]).map((s) => s.toString());
    const endedAsLines = asked.filter((s) => ([...ENDED_STATUSES, ...RETIRED_AS] as readonly string[]).includes(s) && !(named && depth !== "line"));
    const statuses = asked.filter((s) => !endedAsLines.includes(s));
    // One analyst's stocks: the one it names, else the run's own; the chat, pinned or not, reads every analyst's.
    let analystId: string | null = accountWide(ctx) ? null : (ctx.analystId ?? null);
    if (args.analyst?.trim()) {
      const want = args.analyst.trim().toLowerCase();
      const found = await prisma.agentConfig.findMany({ where: { accountId: ctx.accountId }, select: { id: true, name: true } });
      const hit = found.find((a) => a.id.toLowerCase() === want || a.name.toLowerCase() === want);
      if (!hit || (analystId && hit.id !== analystId)) {
        const names = found.map((a) => a.name).join(", ");
        return { summary: `No analyst of ours is named ${args.analyst}${analystId ? " on this run" : ""}. The analysts: ${names}.`, data: { count: 0 }, sources: [] };
      }
      analystId = hit.id;
    }
    // One playbook's stocks, by its name or id; none, the stocks with none: never filed under one, or filed under none fits (`playbookName` says both "none").
    let playbookWhere: PlaybookWhere | null = null;
    if (args.playbook?.trim()) {
      const want = args.playbook.trim().toLowerCase();
      const hit = setupIndex().find((s) => s.id.toLowerCase() === want || s.name.toLowerCase() === want);
      if (!hit && want !== "none") {
        return { summary: `No playbook is named ${args.playbook}. The playbooks: ${setupIndex().map((s) => s.name).join(", ")}; or none.`, data: { count: 0 }, sources: [] };
      }
      playbookWhere = hit ? { setupId: hit.id } : { OR: [{ setupId: null }, { setupId: NO_SETUP_FITS }] };
    }
    // The stocks in any of these situations, by the name a row gives or its code.
    const situationCodes = (args.situation ?? []).map((s) => situationNamed(s));
    const unknownSituation = (args.situation ?? []).find((_, i) => situationCodes[i] === null);
    if (unknownSituation !== undefined) {
      return { summary: `No situation is named ${unknownSituation}. The situations: ${Object.values(SITUATIONS).map((s) => s.name).join(", ")}.`, data: { count: 0 }, sources: [] };
    }
    const inSituation = situationCodes.length > 0 ? new Set(situationCodes as SituationCode[]) : null;
    // An account-wide read (no analyst) covers every analyst's book: the cap by default.
    const limit = Math.min(args.limit ?? (analystId ? 25 : MAX_STOCKS), MAX_STOCKS);

    // The theses passed on or retired that match, newest ended first, cut to the limit before anything loads: rows of
    // the same table, with how and why each ended in its Status and the move since in its Since.
    const ended = endedAsLines.length > 0 ? await endedRead(args, ctx, endedAsLines, analystId, limit, playbookWhere) : null;
    // The stocks just sold whose one review is still open: retired, in the "just sold" situation. A read of that
    // situation finds them at their retired status, unless it asked for other statuses only.
    const asksSold = !!inSituation?.has("SOLD_ONE_REVIEW") && (!args.status?.length || asked.some((s) => s === "RETIRED" || s === "SOLD"));
    const justSold = asksSold
      ? await openSoldReviews(ctx.userId, { analystId, playbookWhere, tickers: args.tickers, ids: args.ids, now: new Date() }).catch((err) => {
          console.warn("[get_theses] the just-sold read failed; the rest still returns:", err);
          return new Set<string>();
        })
      : new Set<string>();

    // When each live price printed — so the result can say how old it is.
    const priceAsOf: Record<string, string> = {};

    // The user's stocks, never another user's; one analyst's when the read is.
    const where: object = {
      userId: ctx.userId,
      AND: [statusWhere(statuses)],
      ...(analystId ? { researchRun: { agentConfigId: analystId } } : {}),
      ...(playbookWhere ?? {}),
      ...(args.tickers && args.tickers.length > 0
        ? {
            ticker: {
              in: args.tickers.map((t) => t.toUpperCase()),
              mode: "insensitive" as const,
            },
          }
        : {}),
      ...(args.ids && args.ids.length > 0 ? { id: { in: args.ids } } : {}),
    };

    // A list can't cut a stock in a situation: the close-out owes every one it lists. It takes the book to the hard cap,
    // and `limit` then trims the quiet stocks only.
    const take = named ? limit : MAX_STOCKS;
    const read = (w: object, n?: number) => prisma.thesis.findMany({
      where: w,
      orderBy: { updatedAt: "desc" },
      take: n,
      select: {
        id: true,
        ticker: true,
        direction: true,
        status: true,
        retiredReason: true,
        coreBelief: true,
        company: true,
        bullCase: true,
        bearCase: true,
        kpis: true,
        triggers: true,
        // Fire bookkeeping for inherited rungs: resolveThesisLadder overlays it so the fire state reads the same at every level.
        triggerState: true,
        catalystDate: true,
        lastReviewedAt: true,
        sourceKind: true,
        // Writer-side fields, read into the agent's context and the resolver's actionability decision tree.
        outlook: true,
        outlookReason: true,
        conviction: true,
        convictionRationale: true,
        createdAt: true,
        updatedAt: true,
        invalidatedAt: true,
        invalidReason: true,
        closedAt: true,
        closeReason: true,
        parentThesisId: true,
        promotedAt: true,
        paperTenureDays: true,
        paperRealizedPnl: true,
        paperReviewCount: true,
        // `researchUpdatedAt` is always selected (a cheap timestamp column) so every row carries its research's date
        // (`researchAge`). The heavy section blobs below stay gated.
        researchUpdatedAt: true,
        setupId: true,
        // On an account-wide read, each stock's analyst: its rules, its minimum score, its name on the row.
        researchRun: { select: { agentConfigId: true, agentConfig: { select: { name: true } } } },
      },
    });

    let theses = statuses.length === 0 ? [] : await read(where, take);
    // A read that reached its cap says how many stocks it left out; one count, only then.
    let matched = statuses.length > 0 && theses.length === take ? await prisma.thesis.count({ where }) : theses.length;
    // The ended ones load apart, already cut to the limit, so they never take a live stock's place or its room.
    const endedIds = new Set(ended?.ids ?? []);
    if (endedIds.size) {
      theses = [...theses, ...(await read({ userId: ctx.userId, id: { in: [...endedIds] } }))];
      matched += endedIds.size;
    }
    // The just-sold ones load the same way, past the limit: a stock in a situation is never cut.
    const soldIds = [...justSold].filter((id) => !theses.some((t) => t.id === id));
    if (soldIds.length) {
      theses = [...theses, ...(await read({ userId: ctx.userId, id: { in: soldIds } }))];
      matched += soldIds.length;
      for (const id of soldIds) endedIds.add(id);
    }

    // When the research was written and the price then: the writer's latest save on each stock, its date and its price
    // from the same row. The research text and the score are as old as that visit. A later save that touched a research
    // field is an edit, not a rewrite, so it must not pair its date with the old price.
    const researchWrittenByThesis = new Map<string, { at: Date; price: number }>();
    if (theses.length > 0) {
      const writerSaves = await prisma.thesisUpdate.findMany({
        where: { thesisId: { in: theses.map((t) => t.id) }, priceAtTime: { not: null }, run: { mode: "THESIS_WRITER" } },
        orderBy: { timestamp: "desc" },
        distinct: ["thesisId"],
        select: { thesisId: true, priceAtTime: true, timestamp: true },
      });
      for (const u of writerSaves) if (u.priceAtTime != null) researchWrittenByThesis.set(u.thesisId, { at: u.timestamp, price: u.priceAtTime });
    }

    // The newest writer run on each stock: a failed write-up is said on the row with its date, and a seed with no claim
    // reads "No write-up yet", so the morning run dispatches again instead of writing the claim itself. A writer run
    // names its stock in parameters.existingThesisId (a refresh, from dispatch) or parameters.thesisId (the persist step).
    const writerRunByThesis = new Map<string, { status: string; startedAt: Date }>();
    if (theses.length > 0) {
      const writerRuns = await prisma.researchRun.findMany({
        where: {
          mode: "THESIS_WRITER",
          OR: theses.flatMap((t) => [
            { parameters: { path: ["existingThesisId"], equals: t.id } },
            { parameters: { path: ["thesisId"], equals: t.id } },
          ]),
        },
        orderBy: { startedAt: "desc" },
        select: { status: true, startedAt: true, parameters: true },
      });
      for (const r of writerRuns) {
        const p = (r.parameters ?? {}) as { existingThesisId?: unknown; thesisId?: unknown };
        for (const id of [p.existingThesisId, p.thesisId]) {
          if (typeof id === "string" && !writerRunByThesis.has(id)) writerRunByThesis.set(id, { status: r.status, startedAt: r.startedAt });
        }
      }
    }

    // ── A stock's facts, loaded once (lib/agent/stock-facts.ts) ──
    // The live price and the work-flag list (work-inputs.ts), what's been said on each stock, the resolved envelope, a buy
    // into a full analyst and the situation sources. The thesis sheet reads the same function, so it shows what this read
    // shows. A read filtered to some tickers has a partial held list, so it counts the analyst's slots from its positions,
    // as the sheet does.
    const tickerFiltered = !!(args.tickers && args.tickers.length > 0);
    const facts = await loadStockFacts(theses, {
      userId: ctx.userId,
      analystId,
      runEnvironment: ctx.runEnvironment,
      alpacaCreds: ctx.alpacaCreds,
      accountId: ctx.accountId,
      // The slot cap is the run's analyst's: a read of another analyst's, or of every analyst's, counts none.
      maxOpenPositions: analystId === (ctx.analystId ?? null) ? ctx.maxOpenPositions : null,
      slots: tickerFiltered ? "positions" : "rows",
      fullNotes: args.note_ids,
      // A row's Activity is since the last look; in full, the 45 days.
      sinceLastLook: rowDepth === "row",
    });
    // A just-sold stock's open review is its situation (situationsFor reads `soldReview`).
    for (const id of justSold) {
      const src = facts.sources.get(id);
      if (src) facts.sources.set(id, { ...src, soldReview: true });
    }
    const load = facts.load;
    const reads = await tableReads(theses, facts, { userId: ctx.userId, creds: ctx.alpacaCreds });
    // The analysts' names, for a note to one of them.
    const analystNames = new Map(theses.map((t) => [t.researchRun?.agentConfigId ?? "", t.researchRun?.agentConfig?.name ?? ""] as const));
    Object.assign(priceAsOf, load.priceAsOf);
    const resolverPriceMap: Record<string, number> = load.livePrice;
    const ladderByThesisId = load.ladders;
    const needsActionByThesisId = new Map(Array.from(facts.needs, ([id, list]) => [id, list[0] ?? null] as const));
    const contextByThesisId = facts.context;
    const resolvedByThesisId = facts.resolved;
    const blockedByThesisId = facts.blocked;
    const setupOverrides = facts.setupOverrides;
    // The account's playbooks: a watch's row carries the triggers that come with its buy.
    const playbookOf = await loadPlaybooks(ctx.accountId);
    const resolverNow = facts.now;
    const situationsOf = (id: string): SituationCode[] => {
      const src = facts.sources.get(id);
      return src ? situationsFor(src) : [];
    };
    // Asked for stocks in a situation: the others go before the split, and the count is of the ones in one.
    if (inSituation) {
      theses = theses.filter((t) => situationsOf(t.id).some((c) => inSituation.has(c)));
      matched = theses.length;
    }
    /** Each situation as its one wording, by code: what the table, the stock's page and the row all print. */
    const situationTextOf = (id: string): Record<string, string> => {
      const src = facts.sources.get(id);
      return src ? Object.fromEntries(situationLabels(src).map((x) => [x.code, x.text])) : {};
    };

    // The stocks in a situation (lib/agent/situations.ts `listsTheStock`, read off the facts): the limit never cuts one.
    const listedIds = new Set<string>();
    for (const t of theses) {
      const sources = facts.sources.get(t.id)!;
      if (listsTheStock(sources)) listedIds.add(t.id);
      situationsTap.record?.({ thesisId: t.id, ticker: t.ticker, needsInput: load.inputs.get(t.id) ?? null, sources });
    }
    // Over the limit, the stocks in no situation go, newest-saved kept first.
    if (!named && theses.length > limit) {
      let room = Math.max(0, limit - listedIds.size);
      theses = theses.filter((t) => listedIds.has(t.id) || endedIds.has(t.id) || room-- > 0);
    }
    // The ones the cut left out: the live ones past the cap, and the ended ones past the limit.
    const leftOut = Math.max(0, matched - theses.length) + (ended?.more ?? 0);

    // When each watch began and at what price: with a holding's first buy, the table's Since.
    const starts = await watchStarts(theses.filter((t) => t.status !== "HOLDING").map((t) => t.id));
    // Every stock as one line of the table (lib/agent/stock-table.ts): on a list, and for stocks by name, whose rows say no
    // price, day or chart of their own (the table's line and the chart line say them).
    const stocks: StockTable | null =
      theses.length > 0
        ? stockTableFromFacts(theses, facts, {
            nameAnalyst: !analystId,
            reports: await nextReports(resolverNow, theses.map((t) => t.ticker)),
            starts: await sinceStarts(theses, facts.load.positions, { now: resolverNow, creds: ctx.alpacaCreds, watchStarts: starts }),
            sales: await lastSales(theses.filter((t) => t.status !== "HOLDING").map((t) => t.id)).catch(() => new Map<string, string>()),
            places: await getStockGics(theses.map((t) => t.ticker)).catch(() => new Map<string, StockGics>()),
            sinceClose: await sinceCloseMoves(facts.load, theses.map((t) => t.ticker), { creds: ctx.alpacaCreds, now: resolverNow }),
            caps: await marketCaps(theses.map((t) => t.ticker)),
            reads,
          })
        : null;

    // A sort asked for: the table's rows by that move, and the rows in the same order.
    if (stocks && args.sort_by) {
      stocks.rows = sortStockRowsBy(stocks.rows, args.sort_by, args.sort ?? "desc");
      const at = new Map(stocks.rows.map((r, i) => [r.ticker, i] as const));
      theses.sort((a, b) => (at.get(a.ticker) ?? Infinity) - (at.get(b.ticker) ?? Infinity));
    }
    // The read's depth is every stock's: at row or full each comes with its thesis, at line as its table line only.
    const fullTheses = depth === "line" ? [] : theses;

    // The analyst a stock belongs to, named on a read of every analyst's.
    const analystOf = (t: (typeof theses)[number]) => (analystId ? {} : { analyst: t.researchRun?.agentConfig?.name ?? null });


    // Each watch's chart now, read once in this call: its expectation reads it.
    const charts = new Map<string, ReturnType<typeof loadFillChart>>();
    const chartOf = (ticker: string): ReturnType<typeof loadFillChart> => {
      const key = ticker.toUpperCase();
      if (!charts.has(key)) charts.set(key, loadFillChart(key));
      return charts.get(key)!;
    };

    // A watch's expectation if bought at its buy line, from today's chart: only on a playbook that names one.
    const watchExpect = new Map<string, Expectation | "no buy">();
    // Each analyst's widest stop, which caps the stop the buy would get. A watch no analyst owns uses the account's.
    const widest = new Map<string, Promise<number>>();
    const widestOf = (analystId: string | null | undefined): Promise<number> => {
      const key = analystId ?? "";
      if (!widest.has(key)) widest.set(key, loadAutoStopFor({ analystId, accountId: ctx.accountId }).then((a) => a.pct).catch(() => FALLBACK_STOP_PCT));
      return widest.get(key)!;
    };
    await Promise.all(
      fullTheses
        .filter((t) => t.status === "WATCHING" && t.setupId && getSetup(t.setupId, setupOverrides)?.words.expects)
        .map(async (t) => {
          const setup = getSetup(t.setupId!, setupOverrides)!;
          const x = reads.get(t.id)?.ctx;
          if (!x) return;
          const buy = buyLine(load.ladders.get(t.id) ?? [], x, resolverPriceMap[t.ticker] ?? null);
          if (buy == null || !(buy > 0)) return void watchExpect.set(t.id, "no buy");
          const e = watchExpectation({ setup, buy, chart: await chartOf(t.ticker), templates: playbookOf ? playbookOf(setup.id) : null, widestPct: await widestOf(t.researchRun?.agentConfigId), event: t.catalystDate ? new Date(t.catalystDate) : null });
          if (e) watchExpect.set(t.id, e);
        }),
    );

    // At row or full, each stock as get_stocks gives it after its line: its chart line and its data at the same depth.
    const stockData = new Map<string, string>();
    let stockDataMore: string | null = null;
    if (fullTheses.length) {
      const tickers = [...new Set(fullTheses.map((t) => t.ticker.toUpperCase()))];
      const read: { texts: Map<string, string> | null; more: string | null; error?: string } = await stockDataByTicker(tickers, { detail: depth === "row" ? "row" : "full" }, ctx).catch((err: unknown) => {
        console.warn("[get_theses] the stocks' data couldn't be read:", err);
        return { texts: null, more: null, error: err instanceof Error ? err.message : String(err) };
      });
      stockDataMore = read.more;
      for (const T of tickers) {
        const data = read.texts ? (read.texts.get(T) ?? null) : `Its data couldn't be read: ${read.error ?? "no answer"}.`;
        stockData.set(T, stockDataText(T, { snap: load.indicators.get(T), price: resolverPriceMap[T] ?? null }, data));
      }
    }

    const enriched = fullTheses.map((t) => {
      // Resolved ladder, not the stored column: a thesis protected entirely by inherited rungs is not a zero-trigger thesis.
      const triggerCount = (ladderByThesisId.get(t.id) ?? []).length;
      return {
        // The stock's Activity, first: one list, the same for every agent (lib/agent/stock-context.ts). Null when nothing on it is read.
        context: contextByThesisId.get(t.id)?.text ?? null,
        ...t,
        ...analystOf(t),
        // The stock's own triggers, each as its sentence and id; one the owner set says when, and what it was (read off its Activity lines).
        triggers: (Array.isArray(t.triggers) ? (t.triggers as unknown as Trigger[]) : []).map((x) => {
          const set = contextByThesisId.get(t.id)?.ownerSets.get(x.id);
          return { ...forAgent(x), ...(set ? { ownerSetAt: set.at.toISOString(), ...(set.was ? { was: set.was } : {}) } : {}) };
        }),
        // A holding's own triggers besides its floor: none is said on its row (row-for-model.ts).
        ...(t.status === "HOLDING" ? { beyondTheFloor: (Array.isArray(t.triggers) ? (t.triggers as unknown as Trigger[]) : []).filter((x) => !(x.action === "EXIT" && levelSlotOf(x, t.direction) === "FLOOR")).length } : {}),
        triggerCount,
        needsAction: needsActionByThesisId.get(t.id) ?? null,
        // Every situation the stock is in, the lead's first.
        situations: situationsOf(t.id),
        situationText: situationTextOf(t.id),
        // The read-time resolved envelope. The agent reads `resolved.actionability` first to filter actionable rows;
        // `triggerDetail` shows trigger state vs current price; `supersededBy` flags rows killed by a newer sister thesis.
        resolved: resolvedByThesisId.get(t.id) ?? null,
        // Its buy fired (or is live) and the analyst is full: the portfolio decision, on the row. Null otherwise.
        buyBlockedByFull: blockedByThesisId.get(t.id)?.text ?? null,
        researchRun: undefined,
        // When the research was written and how many days ago: a fact the agent weighs, never a verdict.
        researchAge: researchAgeOf(t.researchUpdatedAt),
        // Unapproved close proposals on this held position (Order ledger), rejected by the user or left to lapse. Not on the
        // model's row (rowForModel leaves it out); a lapse is "ask me again", never a decline. 0 for non-HOLDING rows.
        unapprovedExitCount: load.unapprovedExitCount.get(t.id) ?? 0,
        researchWritten: (() => {
          const w = researchWrittenByThesis.get(t.id);
          return w ? { on: w.at.toISOString().slice(0, 10), price: w.price, daysAgo: Math.floor((Date.now() - w.at.getTime()) / 86_400_000) } : null;
        })(),
        // The newest writer run on the stock; the row says a failed one.
        writerRun: (() => {
          const r = writerRunByThesis.get(t.id);
          return r ? { status: r.status, startedAt: r.startedAt.toISOString() } : null;
        })(),
        // Held-through-floor context: recent protective (STOP) sales declined or left to lapse in the last 7d, counted
        // apart, plus the principal's verbatim reject message and the recent low (lowest low since the last ladder edit;
        // recent HIGH for SHORT). Informational only: use it to enrich the daily exit-proposal rationale ("3rd day under
        // your $860 floor; recent low $842; suggest $840 if you want the line moved"). Never a license to edit the floor:
        // protective levels ratchet one way (agents may raise, never lower); moving a line down is the principal's manual
        // act. Null when no recent protective declines.
        heldThroughFloor: facts.heldThroughFloor.get(t.id) ?? null,
        // The facts the row lacked: the open position, the orders awaiting approval, the chart numbers the trigger check
        // reads, and the rules the stock inherits from the analyst and the account. Saved for the screen and the run;
        // rowForModel decides what the model reads of them.
        ...rowFacts(t, load, resolverPriceMap[t.ticker] ?? null, reads.get(t.id), resolvedByThesisId.get(t.id)?.ladderHealth?.floor?.triggerId ?? null, watchExpect.get(t.id) ?? null),
      };
    });



    const activeCount = theses.filter(
      (t) => t.status === "HOLDING",
    ).length;
    const watchingCount = theses.filter(
      (t) => t.status === "WATCHING",
    ).length;
    const promotedCount = theses.filter(
      (t) => t.status === "PROMOTED",
    ).length;
    const passedCount = theses.filter((t) => t.status === "PASSED").length;
    const retiredCount = theses.filter((t) => t.status === "RETIRED").length;
    const inASituation = theses.filter((t) => listedIds.has(t.id)).length;
    const thesisById = new Map(enriched.map((t) => [t.id, t as Record<string, unknown>] as const));
    // A stock named that we have no thesis on, at any status: get_stocks' reply at the read's depth.
    const noThesis = await noThesisRead(args.tickers, theses, depth, ctx);
    const summary =
      theses.length === 0
        ? (noThesis?.summary ?? "No theses match those filters.")
        : `${theses.length} stock${theses.length === 1 ? "" : "s"}: ${activeCount} held, ${watchingCount} watching${promotedCount > 0 ? `, ${promotedCount} promoted` : ""}${passedCount > 0 ? `, ${passedCount} passed` : ""}${retiredCount > 0 ? `, ${retiredCount} retired` : ""}${
            inASituation > 0 && inASituation < theses.length ? `; ${inASituation} in a situation` : ""
          }.`;
    // A price that is missing or old is said in words (lib/market-data/quote-age).
    // The live stocks it shows (held, watched, promoted): the ones whose missing or old price it says in words.
    const liveTheses = theses.filter((t) => t.status === "HOLDING" || t.status === "WATCHING" || t.status === "PROMOTED");
    const priceWarnings = Array.from(new Set(liveTheses.map((t) => t.ticker)))
      .map((ticker) => {
        const price = resolverPriceMap[ticker];
        const at = priceAsOf[ticker];
        return readPrice({
          ticker,
          quote: typeof price === "number" && price > 0 ? { c: price, t: at ? new Date(at).getTime() / 1000 : undefined } : null,
          now: resolverNow,
        }).warning;
      })
      .filter((w): w is string => w != null);
    const summaryWithWarnings = (priceWarnings.length > 0 ? `⚠ ${priceWarnings.join(" ")} ` : "") + summary;

    return {
      summary: summaryWithWarnings,
      data: {
        ...(priceWarnings.length > 0 ? { priceWarnings } : {}),
        count: theses.length,
        active: activeCount,
        watching: watchingCount,
        // The notes every run reads once, at the top: the account's and the analyst's, while they last (lib/agent/shared-notes.ts).
        ...(facts.runNotes.length > 0 ? { notes: facts.runNotes.map((n) => runNoteLine(n, analystNames.get(n.analystId ?? "") ?? null)) } : {}),
        // The depth every stock was read at, so the page knows how to draw it.
        detail: depth,
        // The one list: each stock's table line, and at row or full its thesis and the stock's data beside it.
        ...(stocks
          ? {
              stocks: {
                ...stocks,
                rows: stocks.rows.map((r) => (r.id && thesisById.has(r.id) ? { ...r, thesis: thesisById.get(r.id)!, stockData: stockData.get(r.ticker.toUpperCase()) ?? null } : r)),
              },
            }
          : {}),
        ...(stockDataMore ? { stock_data_more: stockDataMore } : {}),
        ...(noThesis ? { no_thesis: noThesis.text } : {}),
        ...(leftOut > 0
          ? { left_out: `${leftOut} more stock${leftOut === 1 ? "" : "s"} match${leftOut === 1 ? "es" : ""} this read and ${leftOut === 1 ? "is" : "are"} not shown; ask for ${leftOut === 1 ? "it" : "them"} by ticker or status.` }
          : {}),
      },
      sources: [],
    };
  },
});

/**
 * The stocks just sold whose one review is still open (`soldReview`, lib/agent/sold-review.ts): sold within the
 * window, and no run has answered since. One analyst's when the read is; by name when the read names stocks.
 */
async function openSoldReviews(
  userId: string,
  opts: { analystId: string | null; playbookWhere: PlaybookWhere | null; tickers?: string[]; ids?: string[]; now: Date },
): Promise<Set<string>> {
  const rows = await prisma.thesis.findMany({
    where: {
      userId,
      status: "RETIRED",
      retiredReason: "SOLD",
      closedAt: { gte: new Date(opts.now.getTime() - RECENTLY_SOLD_WINDOW_DAYS * 86_400_000) },
      ...(opts.playbookWhere ?? {}),
      ...(opts.analystId ? { researchRun: { agentConfigId: opts.analystId } } : {}),
      ...(opts.tickers?.length ? { ticker: { in: opts.tickers.map((t) => t.toUpperCase()), mode: "insensitive" as const } } : {}),
      ...(opts.ids?.length ? { id: { in: opts.ids } } : {}),
    },
    orderBy: { closedAt: "desc" },
    take: 20,
    select: {
      id: true,
      ticker: true,
      closedAt: true,
      closeReason: true,
      catalystDate: true,
      updates: {
        where: { type: { in: ["UPDATED", "REVIEWED", "STATUS_CHANGED"] } },
        orderBy: { timestamp: "desc" },
        // A few, so an Auto trade's write-up can be skipped below.
        take: 5,
        select: { timestamp: true, fieldChanges: true, run: { select: { parameters: true } } },
      },
    },
  });
  const open = new Set<string>();
  for (const r of rows) {
    const review = soldReview({
      ticker: r.ticker,
      status: "RETIRED",
      retiredReason: "SOLD",
      closedAt: r.closedAt,
      closeReason: r.closeReason,
      sale: null,
      catalystDate: r.catalystDate,
      answered: saleAnswered(r.closedAt, r.updates),
      now: opts.now,
    });
    if (review) open.add(r.id);
  }
  return open;
}

/** The theses passed on or retired that a read asks for, newest ended first, `limit` of them and how many more (the one cut, `endedTheses`, lib/agent/stock-table-load.ts). */
async function endedRead(
  args: Args,
  ctx: Pick<ToolContext, "userId">,
  statuses: string[],
  analystId: string | null,
  limit: number,
  playbookWhere: PlaybookWhere | null,
): Promise<{ ids: string[]; more: number }> {
  const where: object = {
    userId: ctx.userId,
    AND: [statusWhere(statuses)],
    ...(analystId ? { researchRun: { agentConfigId: analystId } } : {}),
    ...(playbookWhere ?? {}),
    ...(args.tickers?.length ? { ticker: { in: args.tickers.map((t) => t.toUpperCase()), mode: "insensitive" as const } } : {}),
    ...(args.ids?.length ? { id: { in: args.ids } } : {}),
  };
  return endedTheses(where, { limit, since: dayBound(args.since, false) });
}

/**
 * The tickers a read names that we have no thesis on at any status, as get_stocks gives them at the read's depth, after
 * a line saying so. Null when every named stock has one, or none was named.
 */
async function noThesisRead(tickers: string[] | undefined, found: ReadonlyArray<{ ticker: string }>, depth: Depth, ctx: ToolContext): Promise<{ summary: string; text: string } | null> {
  const asked = [...new Set((tickers ?? []).map((t) => t.trim().toUpperCase().replace(/^\$/, "")).filter(Boolean))];
  const unseen = asked.filter((t) => !found.some((x) => x.ticker.toUpperCase() === t));
  if (!unseen.length || !ctx.userId) return null;
  const known = await prisma.thesis.findMany({ where: { userId: ctx.userId, ticker: { in: unseen, mode: "insensitive" } }, select: { ticker: true } });
  const none = unseen.filter((t) => !known.some((k) => k.ticker.toUpperCase() === t));
  if (!none.length) return null;
  const said = `We have no thesis on ${none.map((t) => `$${t}`).join(", ")} yet.`;
  const tool = getStocks(ctx) as unknown as { execute: (a: unknown, o: unknown) => Promise<{ ok?: boolean; summary?: string; data?: { text?: unknown } }> };
  const reply = await tool
    .execute({ tickers: none, detail: depth }, { toolCallId: "get-theses-no-thesis", messages: [] })
    .catch((err: unknown) => ({ ok: false, summary: `It couldn't be read: ${err instanceof Error ? err.message : String(err)}.`, data: undefined }));
  const text = typeof reply.data?.text === "string" ? reply.data.text : (reply.summary ?? "");
  return { summary: said, text: [`${said} As get_stocks gives ${none.length === 1 ? "it" : "them"}:`, text].filter(Boolean).join("\n\n") };
}

/** A trigger as the agents read it, and for one that fired, when it fires next (the fire rule's words). */
function forAgent(x: Parameters<typeof triggerForAgent>[0]) {
  const next = firesNextWords(x as unknown as Trigger);
  return { ...triggerForAgent(x), ...(next ? { firesNext: next } : {}) };
}

/**
 * The facts for one row, off the one load (work-inputs.ts). Numbers and dates, no sentences: the builder writes the words.
 */
function rowFacts(
  t: { id: string; ticker: string; status: string; direction: string | null },
  load: StockFacts["load"],
  currentPrice: number | null,
  read: StockRead | undefined,
  floorTriggerId: string | null,
  watchExpect: Expectation | "no buy" | null = null,
): Record<(typeof ROW_FACTS)[number] | (typeof LINE_FACTS)[number] | (typeof BUY_FACTS)[number], unknown> {
  const pos = load.positions.get(t.id);
  const snap = load.indicators.get(t.ticker.toUpperCase());
  const ladder = load.ladders.get(t.id) ?? [];
  return {
    position: pos ? { quantity: pos.quantity, avgCost: pos.avgCost, openedAt: pos.openedAt, peakPrice: pos.peakPrice } : null,
    proposals: load.proposals.get(t.id) ?? [],
    // The chart's numbers the row reads a trade's last close from; the chart line is get_stocks', beside the row.
    chart: snap ? chartFacts(snap, currentPrice) : null,
    // The ladder's inherited rungs, each as its sentence with the level it comes from; the stock's own are `triggers`.
    inheritedTriggers: ladder
      .filter((x) => ((x as { level?: string }).level ?? "THESIS") !== "THESIS")
      .map((x) => ({ ...forAgent(x), level: (x as { level?: string }).level })),
    // Each trigger's lines today off the trigger check's own read, and what keeps a reached one from being true.
    lines: linesNow(ladder, read),
    // A watch with no buy trigger, own or inherited: said on its row.
    hasBuy: ladder.some((r) => r.action === "ENTER"),
    // The holding's floor (the tightest protective sale, ladder-health) and the account it is weighed against.
    floorId: t.status === "HOLDING" ? floorTriggerId : null,
    equity: t.status === "HOLDING" ? load.equity : null,
    // What the buy expected (a holding: kept on the order that opened it), or a watch's if bought at its buy line.
    expectation: t.status === "HOLDING" ? (load.expectations.get(t.id) ?? null) : watchExpect,
    // Another thesis's trade waiting on the ticker, with the account it is weighed against.
    waitingElsewhere: (load.otherCards.get(t.id) ?? []).map((c) => ({ ...c, createdAt: c.createdAt.toISOString(), equity: load.equity })),
  };
}

export { BUY_FACTS, LINE_FACTS, ROW_FACTS, rowForModel };
