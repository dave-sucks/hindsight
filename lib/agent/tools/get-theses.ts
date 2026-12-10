/**
 * get_theses — read the stocks held and watched, and those passed on or
 * dropped, at a depth (docs/plans/TOOLS.md §2, lib/agent/row-for-model.ts).
 *
 * One schema for every agent. Filters compose AND-style: `status` (any),
 * `tickers`, `ids`, `analyst`, `since` (a passed or dropped stock's day).
 *
 * The depth (`detail`), one rule in every run:
 *   - `line`: every live stock a line of the stock table, every passed or
 *     dropped one its line (lib/agent/passed-line.ts). A list defaults to it.
 *   - `row`: on a list, the stocks in a situation also come as rows, at the
 *     work list's depth, with what each situation asks once; the book's
 *     loader reads it so (lib/agent/context/the-book.ts).
 *   - `full`: everything a row has. A read by name defaults to it.
 *
 * An account run (the record's subject is the account) reads watched stocks
 * as rows or in full under its budget (`watchBudget`,
 * lib/agent/portfolio-manager/limits.ts). Capped at 50 stocks a read; the
 * passed and dropped lines at `limit`, with how many more.
 */

import { getStockGics, type StockGics } from "@/lib/universe/stock-gics";
import { FALLBACK_STOP_PCT, loadAutoStopFor } from "@/lib/trading/auto-stop";

import { levelSlotOf } from "@/lib/agent/triggers/price-levels";
import { isNotelessEdit } from "@/lib/agent/no-note";
import { z } from "zod";
import { triggerForAgent } from "@/lib/agent/triggers/format";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import { readPrice } from "@/lib/market-data/quote-age";
import { chartFacts } from "@/lib/market-data/indicator-snapshot";
import { BUY_FACTS, DEPTHS, inheritedOnce, LINE_FACTS, ROW_FACTS, rowForModel, SIZE_FACTS, type Depth } from "@/lib/agent/row-for-model";
import { buyLine, watchExpectation, type Expectation } from "@/lib/agent/expectation";
import { loadFillChart } from "@/lib/proposals/fill-chart";
import { lastReportLines } from "@/lib/agent/last-report";
import type { PriceStructure } from "@/lib/market-data/price-structure";
import { stockTableLines, type StockTable } from "@/lib/agent/stock-table";
import { lineContext, nextReports, stockTableFromFacts, watchStarts } from "@/lib/agent/stock-table-load";
import { lineStates } from "@/lib/agent/triggers/distance";
import { shapeOf } from "@/lib/agent/triggers/condition";
import { derivedNextReviewAt } from "@/lib/agent/triggers/defaults";
import type { Trigger } from "@/lib/agent/triggers/types";
import { guidanceCodes, listsTheStock, situationLabels, situationSaid, situationsFor, situationsTap, type SituationCode } from "@/lib/agent/situations";
import { guidanceFor } from "@/lib/agent/situation-skills";
import { runNoteLine } from "@/lib/agent/shared-notes";
import { loadStockFacts, type StockFacts } from "@/lib/agent/stock-facts";
import { monthAgoStreetRows, newestStreetRows } from "@/lib/market-data/street-consensus-store";
import type { StreetFacts } from "@/lib/market-data/street-consensus";
import { setupChecklist } from "@/lib/agent/knowledge/setup-checklist";
import { loadPlaybooks } from "@/lib/agent/knowledge/load-playbook";
import { getSetup } from "@/lib/agent/knowledge/setups";
import { soldReview, RECENTLY_SOLD_WINDOW_DAYS, type SoldReview } from "@/lib/agent/sold-review";
import { loadIndicatorSnapshots } from "@/lib/market-data/load-indicators";
import { opinionSummary } from "@/lib/agent/thesis-narrative";
import { researchAgeOf } from "@/lib/agent/thesis-research/research-age";
import { WATCHES_A_RUN, isAccountRun, watchBudget } from "@/lib/agent/portfolio-manager/limits";
import { endedOn, passedHeader, passedLine, passedPrices, type PassedFacts } from "@/lib/agent/passed-line";
import { dayBound, priceNowOf } from "@/lib/agent/proposal-line";
import { getLiveQuotes } from "@/lib/market-data/live-quote";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { etDateOf } from "@/lib/market-data/intraday-window";
import type { DayBar } from "@/lib/discovery/pick-grades";
import type { ToolContext } from "@/lib/agent/tool-context";

const LIVE_STATUSES = ["HOLDING", "WATCHING", "PROMOTED"] as const;
const ENDED_STATUSES = ["PASSED", "RETIRED"] as const;
const STATUS_VALUES = [...LIVE_STATUSES, ...ENDED_STATUSES] as const;
/** How many raw Activity lines a stock read in full carries, newest first. */
const HISTORY_LINES = 5;
/** The most stocks one read returns. */
const MAX_STOCKS = 50;

const schema = z.object({
  tickers: z.array(z.string()).optional().describe("Stocks by ticker (any case)."),
  ids: z.array(z.string()).optional().describe("Stocks by thesis id."),
  status: z
    .array(z.enum(STATUS_VALUES))
    .optional()
    .describe(
      "Leave it out for the stocks we hold and watch (HOLDING, WATCHING, PROMOTED). PASSED: a stock we researched and declined; RETIRED: one we no longer follow (sold, replaced or dropped). Each passed or dropped stock is a line: the day and why, that day's close, and the move since against the S&P.",
    ),
  analyst: z.string().optional().describe("One analyst's stocks, by its name or id."),
  since: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("A New York date, YYYY-MM-DD: the stocks passed on or dropped since then."),
  detail: z
    .enum(DEPTHS)
    .optional()
    .describe(
      "line: a line each. row: on a list, the stocks in a situation also come as rows, with the long texts by their first sentence, the triggers without their reasons and Activity since the last look. full: everything, the bull and bear cases, the 45 days of Activity and the raw log among it. Left out: full for stocks named by ticker or id, line for a list.",
    ),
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
      "Max stocks to return. Default 25 on one analyst's list, else 50; hard cap 50. Every stock in a situation is returned; the limit cuts only the quiet ones, and the passed and dropped lines, with how many more.",
    ),
});

type Args = z.infer<typeof schema>;

/** The depth a read asked for, or its default: full for stocks by name, line for a list. */
export function depthOf(input: Pick<Args, "detail" | "tickers" | "ids"> | undefined): Depth {
  const named = (input?.tickers?.length ?? 0) > 0 || (input?.ids?.length ?? 0) > 0;
  return input?.detail ?? (named ? "full" : "line");
}

/**
 * The read as the model reads it: each row at the read's depth (lib/agent/row-for-model.ts),
 * the rules every stock inherits once above rows at a row's depth, what each
 * situation asks once on a list with rows, the stock table and the passed and
 * dropped stocks as lines. The screen keeps its cards and the raw rows.
 */
export function thesesForModel(data: Record<string, unknown>, input: Partial<Args> | undefined): Record<string, unknown> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { cards: _cards, quiet_theses: _quiet, stocks, sold_to_review: soldRaw, passed: passedRaw, passed_more: passedMore, left_out: leftOut, manager, ...rest } = data;
  const depth = depthOf(input);
  const named = (input?.tickers?.length ?? 0) > 0 || (input?.ids?.length ?? 0) > 0;
  const rows = Array.isArray(rest.theses) ? (rest.theses as Array<Record<string, unknown>>) : [];
  const theses = rows.map((row) => rowForModel(row, { depth: depth === "row" ? "row" : "full" }));
  const inherited = depth === "row" ? inheritedOnce(rows) : [];
  const sold = Array.isArray(soldRaw) ? (soldRaw as Array<{ situations?: SituationCode[] }>) : [];
  // What each situation asks comes once with a list's rows: one text per code, the part for a stock we hold, for one
  // we watch, or both. A read by name gets each situation's name, on the row.
  const guidance =
    !named && depth !== "line"
      ? guidanceFor([
          ...rows.flatMap((r) => guidanceCodes(String(r.status), Array.isArray(r.situations) ? (r.situations as SituationCode[]) : []).map((code) => ({ code, held: r.status === "HOLDING" }))),
          ...sold.flatMap((x) => x.situations ?? []).map((code) => ({ code, held: false })),
        ])
      : {};
  const passed = Array.isArray(passedRaw) ? (passedRaw as PassedFacts[]) : null;
  const note = (manager as { note?: string } | undefined)?.note;
  return {
    ...rest,
    // A sold stock's situation by its name too, as on a row: the model reads no code.
    ...(sold.length > 0 ? { sold_to_review: sold.map((x) => ({ ...x, situations: (x.situations ?? []).map(situationSaid) })) } : {}),
    // By the situation's name, the words a row's tag opens with: the model reads no code (expert review F1-22).
    ...(Object.keys(guidance).length > 0 ? { guidance: Object.fromEntries(Object.entries(guidance).map(([code, text]) => [situationSaid(code as SituationCode), text])) } : {}),
    ...(inherited.length > 0 ? { inherited } : {}),
    theses,
    // The table's lines; a recorded read already in lines keeps them.
    ...(stocks ? { stocks: Array.isArray(stocks) ? stocks : stockTableLines(stocks as StockTable) } : {}),
    ...(passed ? { passed: [passedHeader(passed.length, typeof passedMore === "number" ? passedMore : 0), ...passed.map(passedLine)] } : {}),
    ...(note ? { note } : {}),
    // The last line of the read, when its cap left stocks out.
    ...(leftOut ? { left_out: leftOut } : {}),
  };
}

export const getTheses = defineTool({
  description:
    "Reads the stocks we hold and watch, and the ones we passed on or dropped, at a depth (detail): a line, a row, or full. The stock table is already in the first message of any run given the book: call this for one stock's full row by ticker or id, or for stocks passed on or dropped (status). " +
    "A row is a stock's situations, the position and floor, any trade waiting, every trigger with its id and its distance from the price, the chart, the belief, the opinion, the KPIs, its Activity (`said`) and Wall Street's view (`street`); full adds what the company does, the bull and bear cases, the playbook's checks, every trigger's reason, the whole 45 days of Activity and the raw log. `sold_to_review` lists stocks sold in the last two weeks that no run has answered for.",
  schema,
  ui: "thesis-card" as const,
  // The cards are the "Read theses" carousel: the same rows again in the
  // renderer's shape. The screen keeps them and the raw rows; the model reads
  // the rows at the read's depth (thesesForModel).
  forModel: (result, input) => {
    if (!result.ok) return result;
    const data = result.data as Record<string, unknown> | undefined;
    if (!data) return result;
    return { ...result, data: thesesForModel(data, input) };
  },

  progressLabel: (args) => {
    if (args.tickers && args.tickers.length === 1) {
      return `Reading thesis on $${args.tickers[0].toUpperCase()}`;
    }
    if (args.ids && args.ids.length === 1) {
      return `Reading thesis ${args.ids[0].slice(-8)}`;
    }
    return "Reading thesis library";
  },

  execute: async (args, ctx) => {
    if (!ctx.analystId && !ctx.userId) {
      return {
        summary: "No analyst context — cannot read theses.",
        data: { count: 0, theses: [] },
        sources: [],
      };
    }
    const named = !!((args.tickers && args.tickers.length > 0) || (args.ids && args.ids.length > 0));
    const depth = depthOf(args);
    // An account run reads stocks as rows under its budget (limits.ts), counted as before the one schema: the
    // stocks it names, any it doesn't hold; none returned, it is told so. Lines are not counted.
    let heldOpen: Set<string> | null = null;
    const held = async (): Promise<Set<string>> =>
      (heldOpen ??= new Set(
        (await prisma.position.findMany({ where: { accountId: ctx.accountId, environment: ctx.runEnvironment, status: "OPEN" }, select: { symbol: true } })).map((p) => p.symbol.toUpperCase()),
      ));
    let budgetNote: string | null = null;
    if (isAccountRun(ctx) && depth !== "line" && args.tickers && args.tickers.length > 0) {
      const pick = watchBudget(ctx, args.tickers, await held());
      if (pick.refused) return { summary: pick.refused, data: { count: 0, theses: [], manager: { note: pick.refused } }, sources: [] };
      budgetNote = pick.note ?? null;
      args = { ...args, tickers: pick.kept };
    }
    // Rows are built at a row's depth or in full; a line is the table's or a passed stock's.
    const rowDepth: Depth = depth === "row" ? "row" : "full";

    // Left out, the stocks we hold and watch. A passed or dropped stock is a line, unless it is named at a row's depth or in full.
    const asked = (args.status ?? [...LIVE_STATUSES]).map((s) => s.toString());
    const endedAsLines = asked.filter((s) => (ENDED_STATUSES as readonly string[]).includes(s) && !(named && depth !== "line"));
    const statuses = asked.filter((s) => !endedAsLines.includes(s));
    // One analyst's stocks: the run's own analyst, or the one it names on a run with none.
    let analystId: string | null = ctx.analystId ?? null;
    if (args.analyst?.trim()) {
      const want = args.analyst.trim().toLowerCase();
      const found = await prisma.agentConfig.findMany({ where: { accountId: ctx.accountId }, select: { id: true, name: true } });
      const hit = found.find((a) => a.id.toLowerCase() === want || a.name.toLowerCase() === want);
      if (!hit || (analystId && hit.id !== analystId)) {
        const names = found.map((a) => a.name).join(", ");
        return { summary: `No analyst of ours is named ${args.analyst}${analystId ? " on this run" : ""}. The analysts: ${names}.`, data: { count: 0, theses: [] }, sources: [] };
      }
      analystId = hit.id;
    }
    // An account-wide read (no analyst) covers every analyst's book: the cap by default.
    const limit = Math.min(args.limit ?? (analystId ? 25 : MAX_STOCKS), MAX_STOCKS);

    // The stocks passed on or dropped, a line each (lib/agent/passed-line.ts).
    const passed = endedAsLines.length > 0 ? await passedRead(args, ctx, endedAsLines, analystId, limit) : null;

    // When each live price printed — so the result can say how old it is.
    const priceAsOf: Record<string, string> = {};
    // Set when the live-quote fetch throws: every stock in a list comes as a row at the read's depth, so a data
    // outage can't hide one in a situation behind the quiet split.
    let priceFetchFailed = false;

    // Scope by analyst when present (the right thing for normal calls);
    // fall back to userId scope for any builder/editor or system call
    // path that lacks analystId. Never return cross-user theses.
    const where: object = {
      userId: ctx.userId,
      status: { in: statuses },
      ...(analystId ? { researchRun: { agentConfigId: analystId } } : {}),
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

    // A list can't cut a stock in a situation: the close-out owes every one it lists, and a cut by last save, made
    // before anyone knows which are work, lost three on a 28-stock book. It takes the book to the hard cap, and
    // `limit` then trims the quiet stocks only.
    const take = named ? limit : MAX_STOCKS;
    let theses = statuses.length === 0 ? [] : await prisma.thesis.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take,
      select: {
        id: true,
        ticker: true,
        direction: true,
        status: true,
        coreBelief: true,
        company: true,
        bullCase: true,
        bearCase: true,
        kpis: true,
        triggers: true,
        // Fire bookkeeping for inherited rungs — resolveThesisLadder
        // overlays it so the fire state reads the same at every level.
        triggerState: true,
        catalystDate: true,
        lastReviewedAt: true,
        sourceKind: true,
        // Conviction Expression v4 — writer-side fields (read into the
        // agent's context + the resolver's actionability decision tree).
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
        // `researchUpdatedAt` is ALWAYS selected (cheap timestamp column)
        // so every row carries its research's date (`researchAge`). The
        // heavy section blobs below stay gated.
        researchUpdatedAt: true,
        setupId: true,
        // On an account-wide read, each stock's analyst: its rules, its minimum score, its name on the row.
        researchRun: { select: { agentConfigId: true, agentConfig: { select: { name: true } } } },
      },
    });

    // A read that reached its cap says how many stocks it left out; one count, only then.
    const matched = statuses.length > 0 && theses.length === take ? await prisma.thesis.count({ where }) : theses.length;

    // When the research was written and the price then: the writer's latest
    // save on each stock, its date and its price from the same row. The
    // research text and the score are as old as that visit (SYK on
    // 2026-10-02: written at $348, the stock at $273, 51 days on). A later
    // save that touched a research field is an edit, not a rewrite (SYK
    // 2026-10-08 read "Written 2026-10-07 at $348.15", the August price
    // under an October date).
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

    // The newest writer run on each stock (step 12, part 1): a failed
    // write-up is said on the row with its date, and a seed with no claim
    // reads "No write-up yet", so the morning run dispatches again instead
    // of writing the claim itself. A writer run names its stock in
    // parameters.existingThesisId (a refresh, from dispatch) or
    // parameters.thesisId (the persist step).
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

    // ── A stock's facts, loaded once (lib/agent/stock-facts.ts) ─────────
    // The live price and the work-flag list (work-inputs.ts), what's been
    // said on each stock, the resolved envelope, a buy into a full analyst
    // and the situation sources. The thesis sheet reads the same function,
    // so it shows what this read shows. A read filtered to some tickers has
    // a partial held list, so it counts the analyst's slots from its
    // positions, as the sheet does.
    const tickerFiltered = !!(args.tickers && args.tickers.length > 0);
    const facts = await loadStockFacts(theses, {
      userId: ctx.userId,
      analystId: ctx.analystId,
      runEnvironment: ctx.runEnvironment,
      alpacaCreds: ctx.alpacaCreds,
      accountId: ctx.accountId,
      maxOpenPositions: ctx.maxOpenPositions,
      slots: tickerFiltered ? "positions" : "rows",
      fullNotes: args.note_ids,
      // A row's Activity is since the last look; in full, the 45 days.
      sinceLastLook: rowDepth === "row",
    });
    const load = facts.load;
    // The analysts' names, for a note to one of them.
    const analystNames = new Map(theses.map((t) => [t.researchRun?.agentConfigId ?? "", t.researchRun?.agentConfig?.name ?? ""] as const));
    const streetByTicker = await newestStreetRows(theses.map((t) => t.ticker)).catch(() => new Map<string, StreetFacts>());
    const streetMonthAgoByTicker = await monthAgoStreetRows(theses.map((t) => t.ticker)).catch(() => new Map<string, StreetFacts>());
    Object.assign(priceAsOf, load.priceAsOf);
    if (load.priceFetchFailed) priceFetchFailed = true;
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
    /** Each situation as its one wording, by code: what the table, the stock's page and the row all print. */
    const situationTextOf = (id: string): Record<string, string> => {
      const src = facts.sources.get(id);
      return src ? Object.fromEntries(situationLabels(src).map((x) => [x.code, x.text])) : {};
    };

    // The split: on a list, a row for each stock in a situation (at a row's
    // depth or in full) and a line for the quiet rest; stocks by name, a row
    // each unless the read asked for lines. Prices that failed to load make
    // every stock of a list a row. Which stocks are work is
    // lib/agent/situations.ts `listsTheStock`, read off the facts.
    const listedIds = new Set<string>();
    for (const t of theses) {
      const sources = facts.sources.get(t.id)!;
      if (listsTheStock(sources)) listedIds.add(t.id);
      situationsTap.record?.({ thesisId: t.id, ticker: t.ticker, needsInput: load.inputs.get(t.id) ?? null, sources });
    }
    // Over the limit, the quiet stocks go, newest-saved kept first; the work never does.
    if (!named && theses.length > limit) {
      let room = Math.max(0, limit - listedIds.size);
      theses = theses.filter((t) => listedIds.has(t.id) || room-- > 0);
    }
    const leftOut = Math.max(0, matched - theses.length);
    const work = (t: (typeof theses)[number]): boolean => depth !== "line" && (named || priceFetchFailed || listedIds.has(t.id));
    // The same budget on the rows a list or a read by id would open: by id, a stock left out is not returned; on a
    // list it stays a line of the table.
    const overBudget = new Set<string>();
    let budgetRefused: string | null = null;
    if (isAccountRun(ctx) && !(args.tickers && args.tickers.length > 0)) {
      const pick = watchBudget(ctx, theses.filter(work).map((t) => t.ticker), await held());
      for (const t of pick.left) overBudget.add(t);
      if (named) {
        theses = theses.filter((t) => !overBudget.has(t.ticker.toUpperCase()));
        budgetRefused = pick.refused ?? null;
        budgetNote = pick.refused ?? pick.note ?? null;
      } else if (pick.left.length) {
        budgetNote = `Not returned as rows: ${pick.left.join(", ")}. The limit is ${WATCHES_A_RUN} watched stocks a run; their lines are in the stock table.`;
      }
    }
    const isFullDetail = (t: (typeof theses)[number]): boolean => work(t) && !overBudget.has(t.ticker.toUpperCase());

    // When each watch began and at what price: the table's Since watch and a watch's row.
    const starts = await watchStarts(theses.filter((t) => t.status !== "HOLDING").map((t) => t.id));
    // Every stock as one line of the table, on a list, or stocks by name asked for as lines (lib/agent/stock-table.ts).
    const stocks: StockTable | null =
      theses.length > 0 && (!named || depth === "line")
        ? stockTableFromFacts(theses, facts, {
            nameAnalyst: !ctx.analystId,
            reports: await nextReports(resolverNow, theses.map((t) => t.ticker)),
            watchStarts: starts,
            places: await getStockGics(theses.map((t) => t.ticker)).catch(() => new Map<string, StockGics>()),
          })
        : null;

    const fullTheses = theses.filter((t) => isFullDetail(t));
    const quietTheses = theses.filter((t) => !isFullDetail(t));

    // A stock read in full: its raw Activity log, the newest HISTORY_LINES. One batched query, grouped per thesis on return. Avoids the
    // N+1 we'd get from a per-thesis findMany, even at limit=50.
    let historyByThesis = new Map<string, unknown[]>();
    if (depth === "full" && fullTheses.length > 0) {
      const allHistory = await prisma.thesisUpdate.findMany({
        where: { thesisId: { in: fullTheses.map((t) => t.id) } },
        orderBy: { timestamp: "desc" },
        // Pull HISTORY_LINES * count to be safe; we'll trim per thesis below.
        // The composite index on (thesisId, timestamp DESC) keeps this cheap.
        take: HISTORY_LINES * fullTheses.length,
        select: {
          id: true,
          thesisId: true,
          timestamp: true,
          type: true,
          summary: true,
          rationale: true,
          fieldChanges: true,
          priceAtTime: true,
          positionAtTime: true,
          triggerId: true,
          signalIds: true,
          runId: true,
          tradeId: true,
        },
      });
      historyByThesis = new Map();
      for (const t of fullTheses) historyByThesis.set(t.id, []);
      for (const h of allHistory) {
        const arr = historyByThesis.get(h.thesisId);
        if (arr && arr.length < HISTORY_LINES) arr.push(h);
      }
    }


    // The analyst a stock belongs to, named on an account-wide read only.
    const analystOf = (t: (typeof theses)[number]) =>
      ctx.analystId ? {} : { analyst: t.researchRun?.agentConfig?.name ?? null };

    // Compact index row — the roster line for a thesis nothing fired on.
    // Enough to reason about exposure and to decide whether to drill down
    // (get_theses(tickers: ["X"]) returns the full row), nothing more.
    const quietRows = quietTheses.map((t) => ({
      id: t.id,
      ticker: t.ticker,
      ...analystOf(t),
      status: t.status,
      direction: t.direction,
      setupId: t.setupId ?? null,
      outlook: t.outlook ?? null,
      outlookReason: t.outlookReason ?? null,
      conviction: t.conviction ?? null,
      company: t.company,
      coreBelief: t.coreBelief,
      // A seed's one line says "no write-up yet", or that its newest one failed.
      writerRun: (() => {
        const r = writerRunByThesis.get(t.id);
        return r ? { status: r.status, startedAt: r.startedAt.toISOString() } : null;
      })(),
      // What we paid, on a holding. A quiet row names no trigger: the full
      // row (get_theses(tickers: [...])) has them, each as its sentence.
      paid: t.status === "HOLDING" ? (load.positions.get(t.id)?.avgCost ?? null) : null,
      // The live price, even on a quiet row: one number per row; the
      // resolver already fetched it, so this costs a fetch of nothing.
      currentPrice: resolvedByThesisId.get(t.id)?.currentPrice ?? null,
      proposals: load.proposals.get(t.id) ?? [],
      // Derived, not stored (DAV-221): last actual review + the cadence on
      // the resolved ladder. Null = no scheduled review (soft watch).
      reviewDueAt: derivedNextReviewAt({
        status: t.status,
        lastReviewedAt: t.lastReviewedAt,
        createdAt: t.createdAt,
        triggers: ladderByThesisId.get(t.id) ?? [],
      }),
      catalystDate: t.catalystDate,
      // Resolved ladder, not the stored column — a thesis protected
      // entirely by inherited rungs is not a zero-trigger thesis.
      triggerCount: (ladderByThesisId.get(t.id) ?? []).length,
      researchAge: researchAgeOf(t.researchUpdatedAt),
      resolvedActionability: resolvedByThesisId.get(t.id)?.actionability ?? null,
      needsAction: null,
      situations: situationsOf(t.id),
    }));

    // Each stock's chart now, read once in this call: a watch's expectation and a stock's last report both read it.
    const charts = new Map<string, Promise<PriceStructure | null>>();
    const chartOf = (ticker: string): Promise<PriceStructure | null> => {
      const key = ticker.toUpperCase();
      if (!charts.has(key)) charts.set(key, loadFillChart(key));
      return charts.get(key)!;
    };

    // A watch's expectation if bought at its buy line, from today's chart
    // (expert review 2.4): only on a playbook that names one.
    const watchExpect = new Map<string, Expectation | "no buy">();
    // Each analyst's widest stop, which caps the stop the buy would get (expert review 1.12-1).
    // A watch no analyst owns uses the account's (g-audit-no-analyst-stop).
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
          const buy = buyLine(load.ladders.get(t.id) ?? [], lineContext(t, load, streetByTicker.get(t.ticker.toUpperCase()) ?? null), resolverPriceMap[t.ticker] ?? null);
          if (buy == null || !(buy > 0)) return void watchExpect.set(t.id, "no buy");
          const e = watchExpectation({ setup, buy, chart: await chartOf(t.ticker), templates: playbookOf ? playbookOf(setup.id) : null, widestPct: await widestOf(t.researchRun?.agentConfigId), event: t.catalystDate ? new Date(t.catalystDate) : null });
          if (e) watchExpect.set(t.id, e);
        }),
    );

    // A stock that reported in the last 10 trading days: its numbers and how the report day traded (expert review 1.6).
    const lastReports = await lastReportLines(fullTheses.map((t) => t.ticker), resolverNow, chartOf);

    const enriched = fullTheses.map((t) => {
      // Resolved ladder, not the stored column — see quietRows above.
      const triggerCount = (ladderByThesisId.get(t.id) ?? []).length;
      return {
        // The stock's Activity, first: one list, the same for every agent
        // (lib/agent/stock-context.ts). Null when nothing on it is read.
        context: contextByThesisId.get(t.id)?.text ?? null,
        ...t,
        ...analystOf(t),
        // The stock's own triggers, each as its sentence and id; one the owner set says when, and what it was (read off its Activity lines).
        triggers: (Array.isArray(t.triggers) ? (t.triggers as unknown as Trigger[]) : []).map((x) => {
          const set = contextByThesisId.get(t.id)?.ownerSets.get(x.id);
          return { ...triggerForAgent(x), ...(set ? { ownerSetAt: set.at.toISOString(), ...(set.was ? { was: set.was } : {}) } : {}) };
        }),
        // A holding's own triggers besides its floor: none is said on its row (row-for-model.ts).
        ...(t.status === "HOLDING" ? { beyondTheFloor: (Array.isArray(t.triggers) ? (t.triggers as unknown as Trigger[]) : []).filter((x) => !(x.action === "EXIT" && levelSlotOf(x, t.direction) === "FLOOR")).length } : {}),
        triggerCount,
        history: historyByThesis.get(t.id) ?? [],
        needsAction: needsActionByThesisId.get(t.id) ?? null,
        // Every situation the stock is in, the lead's first.
        situations: situationsOf(t.id),
        situationText: situationTextOf(t.id),
        lastReport: lastReports.get(t.ticker.toUpperCase()) ?? null,
        // Conviction Expression v4 — read-time resolved envelope. The
        // agent reads `resolved.actionability` first to filter actionable
        // rows; `triggerDetail` shows trigger state vs current price;
        // `supersededBy` flags rows killed by a newer sister thesis.
        resolved: resolvedByThesisId.get(t.id) ?? null,
        // The playbook the stock was written on, compact (DAV-253): its failure
        // signs and confirmation, and on a watch the playbook's "Sell if
        // below". Null on rows written before playbooks were named.
        setup: t.setupId ? setupChecklist(t.setupId, { overrides: setupOverrides, held: t.status === "HOLDING", templates: playbookOf ? playbookOf(t.setupId) : null }) : null,
        // Its buy fired (or is live) and the analyst is full: the portfolio
        // decision, on the row (DAV-286). Null otherwise.
        buyBlockedByFull: blockedByThesisId.get(t.id)?.text ?? null,
        researchRun: undefined,
        // When the research was written and how many days ago: a fact the
        // agent weighs, never a verdict.
        researchAge: researchAgeOf(t.researchUpdatedAt),
        // P1-28 (L2): unapproved close proposals on this held position (Order
        // ledger) — rejected by the user OR left to lapse. Not on the model's
        // row (rowForModel leaves it out); a lapse is "ask me again", never a
        // decline (2026-10-13). 0 for non-HOLDING rows.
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
        // P1-39 (principal ruling 2026-08-16): held-through-floor CONTEXT —
        // recent protective (STOP) sales declined or left to lapse in the
        // last 7d, counted apart (2026-10-13) + the principal's
        // verbatim reject message + the recent low (lowest low since the last
        // ladder edit; recent HIGH for SHORT). Informational only: use it to
        // enrich the daily exit-proposal rationale ("3rd day under your $860
        // floor; recent low $842; suggest $840 if you want the line moved").
        // NEVER a license to edit the floor — protective levels ratchet one
        // way (agents may raise, never lower); moving a line down is the
        // principal's manual act. null when no recent protective declines.
        heldThroughFloor: facts.heldThroughFloor.get(t.id) ?? null,
        // The facts the row lacked (step 8): the open position, the orders
        // awaiting approval, the price with the day's change, the chart
        // numbers the trigger check reads, and the rules the stock inherits
        // from the analyst and the account. Saved for the screen and the
        // run; rowForModel decides what the model reads of them.
        ...rowFacts(t, load, resolverPriceMap[t.ticker] ?? null, streetByTicker.get(t.ticker.toUpperCase()) ?? null, resolvedByThesisId.get(t.id)?.ladderHealth?.floor?.triggerId ?? null, starts.get(t.id) ?? null, watchExpect.get(t.id) ?? null),
        // Wall Street's ratings, target range and EPS consensus (StreetConsensus).
        street: streetByTicker.get(t.ticker.toUpperCase()) ?? null,
        streetMonthAgo: streetMonthAgoByTicker.get(t.ticker.toUpperCase()) ?? null,
      };
    });

    // Build ThesisCardData[] for the renderer — one card per thesis the
    // agent read. Same shape as record_thesis / update_thesis returns so
    // ThesisCardRenderer can fold them into the "Read theses" carousel.
    const cards = enriched.map((t) => {
      return {
        thesis_id: t.id,
        ticker: t.ticker,
        // P1-24: LONG | SHORT | null (null = unresearched seed; a pass stores
        // direction=null and is identified by status=PASSED).
        direction: t.direction as "LONG" | "SHORT" | null,
        reasoning_summary: opinionSummary(t),
        // The stock's own triggers, each as its sentence, and what we paid on a holding.
        triggers: t.triggers.map((x) => x.says),
        paid: t.status === "HOLDING" ? (load.positions.get(t.id)?.avgCost ?? null) : null,
        signal_types: [],
        company_name: null,
        status: t.status as
          | "HOLDING"
          | "WATCHING"
          | "PROMOTED"
          // RETIRED = terminal (retiredReason); PASSED = researched-declined
          // (a pass stores direction=null; status is the pass signal).
          | "RETIRED"
          | "PASSED",
        // PROMOTED-only context fields. Null on non-PROMOTED rows.
        promoted_at: t.promotedAt ? t.promotedAt.toISOString() : null,
        paper_tenure_days: t.paperTenureDays ?? null,
        paper_realized_pnl: t.paperRealizedPnl ?? null,
        paper_review_count: t.paperReviewCount ?? null,
        // Surface the per-thesis needsAction annotation so the
        // ThesisCardRenderer / read-theses-table can show an alert chip
        // on rows that need work today.
        needs_action: t.needsAction ?? null,
        // Each situation the stock is in, as its one wording.
        situations: Object.values(t.situationText),
        // When the research was written. Snake-case on the card surface to
        // match other agent-facing fields.
        research_age: t.researchAge,
      };
    });

    // ── The one review a sold stock gets (DAV-240) ────────────────────────
    // A sale joins this run's work list once, with its own facts, and the run
    // answers with the verbs it already has: keep watching with a re-entry
    // level, keep watching on a cadence, keep watching with nothing, or let it
    // go. Its own small query — a sold row is not part of the live book, and
    // pulling RETIRED rows into the main read would drag every one of them
    // through the resolver, the quote fetch and needsAction. Skipped on a
    // ticker-filtered drill-down and for callers that asked for an explicit
    // status scope. Fail-soft: the book still returns if this throws.
    const soldToReview: Array<{ thesis_id: string; ticker: string; sold_on: string; days_ago: number; ask: string; situations: SituationCode[] }> = [];
    if (!tickerFiltered && !(args.status && args.status.length > 0) && ctx.analystId) {
      try {
        const since = new Date(resolverNow.getTime() - RECENTLY_SOLD_WINDOW_DAYS * 86_400_000);
        const soldRows = await prisma.thesis.findMany({
          where: {
            userId: ctx.userId,
            status: "RETIRED",
            retiredReason: "SOLD",
            closedAt: { gte: since },
            researchRun: { agentConfigId: ctx.analystId },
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
        const soldPositions = soldRows.length
          ? await prisma.position.findMany({
              where: {
                analystId: ctx.analystId,
                symbol: { in: soldRows.map((r) => r.ticker) },
                status: "CLOSED",
                closedAt: { gte: since },
              },
              orderBy: { closedAt: "desc" },
              select: {
                id: true,
                symbol: true,
                closePrice: true,
                realizedPnl: true,
                avgCost: true,
                quantity: true,
              },
            })
          : [];
        const posBySymbol = new Map(soldPositions.map((p) => [p.symbol, p]));
        // Who sent each sale (the closing order), and the closes since it: the stock's and the S&P's (6:30 AM snapshot, no new quote).
        const closingOrders = soldPositions.length
          ? await prisma.order
              .findMany({
                where: { positionId: { in: soldPositions.map((p) => p.id) }, intent: "CLOSE", status: "FILLED" },
                orderBy: { createdAt: "desc" },
                select: { positionId: true, closeSource: true },
              })
              .catch(() => [])
          : [];
        const sourceByPosition = new Map<string, string | null>();
        for (const o of closingOrders) if (o.positionId && !sourceByPosition.has(o.positionId)) sourceByPosition.set(o.positionId, o.closeSource);
        const soldSnaps = soldRows.length ? await loadIndicatorSnapshots([...soldRows.map((r) => r.ticker.toUpperCase()), "SPY"], resolverNow).catch(() => new Map()) : new Map();
        for (const r of soldRows) {
          const pos = posBySymbol.get(r.ticker);
          const cost = pos ? Number(pos.avgCost) * Number(pos.quantity) : 0;
          const realized = pos?.realizedPnl != null ? Number(pos.realizedPnl) : null;
          const review: SoldReview | null = soldReview({
            ticker: r.ticker,
            status: "RETIRED",
            retiredReason: "SOLD",
            closedAt: r.closedAt,
            closeReason: r.closeReason,
            closeSource: pos ? (sourceByPosition.get(pos.id) ?? null) : null,
            stockCloses: soldSnaps.get(r.ticker.toUpperCase()) ?? null,
            spyCloses: soldSnaps.get("SPY") ?? null,
            exitPrice: pos?.closePrice != null ? Number(pos.closePrice) : null,
            realizedPnl: realized,
            realizedPnlPct: realized != null && cost > 0 ? (realized / cost) * 100 : null,
            catalystDate: r.catalystDate,
            // The close's own bookkeeping lands in the same second as the
            // close; only a row written AFTER it is an answer. An Auto trade's
            // write-up (tactical-run.ts) can land after the sale fills; it
            // describes the sale, so it is not the look back.
            answered: (() => {
              // An Auto trade's write-up, and a change saved with no note, are no answer to the sale.
              const last = r.updates.find((u) => (u.run?.parameters as { autoTrade?: unknown } | null)?.autoTrade !== true && !isNotelessEdit(u.fieldChanges));
              return !!(last && r.closedAt && last.timestamp.getTime() > r.closedAt.getTime() + 5_000);
            })(),
            now: resolverNow,
          });
          if (review) {
            soldToReview.push({
              thesis_id: r.id,
              ticker: r.ticker,
              sold_on: review.soldOn,
              days_ago: review.daysAgo,
              ask: review.text,
              situations: ["SOLD_ONE_REVIEW"],
            });
          }
        }
      } catch (err) {
        console.warn("[get_theses] sold-review scan failed; the book still returns:", err);
      }
    }

    const activeCount = theses.filter(
      (t) => t.status === "HOLDING",
    ).length;
    const watchingCount = theses.filter(
      (t) => t.status === "WATCHING",
    ).length;
    const promotedCount = theses.filter(
      (t) => t.status === "PROMOTED",
    ).length;
    const liveSummary =
      theses.length === 0
        ? passed ? null : (budgetRefused ?? "No theses match those filters.")
        : `${theses.length} stock${theses.length === 1 ? "" : "s"}: ${activeCount} held, ${watchingCount} watching${promotedCount > 0 ? `, ${promotedCount} promoted` : ""}${
            quietRows.length > 0 && enriched.length > 0
              ? `; ${enriched.length} in a situation, ${quietRows.length} quiet`
              : ""
          }.`;
    const summary = [liveSummary, passed ? passedHeader(passed.lines.length, passed.more) : null].filter(Boolean).join(" ");
    // A price that is missing or old is said in words (lib/market-data/
    // quote-age) — it used to come back as a blank or as if it were live.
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
    const summaryWithSold =
      (priceWarnings.length > 0 ? `⚠ ${priceWarnings.join(" ")} ` : "") +
      (soldToReview.length > 0
        ? `${summary} ${soldToReview.length} recently sold stock${soldToReview.length === 1 ? "" : "s"} (${soldToReview.map((x) => `$${x.ticker}`).join(", ")}) still need${soldToReview.length === 1 ? "s" : ""} a keep-watching-or-let-it-go decision.`
        : summary);

    return {
      summary: summaryWithSold,
      data: {
        ...(priceWarnings.length > 0 ? { priceWarnings } : {}),
        ...(budgetNote ? { manager: { note: budgetNote } } : {}),
        count: theses.length,
        active: activeCount,
        watching: watchingCount,
        // The notes every run reads once, at the top: the account's and the
        // analyst's, while they last (lib/agent/shared-notes.ts).
        ...(facts.runNotes.length > 0 ? { notes: facts.runNotes.map((n) => runNoteLine(n, analystNames.get(n.analystId ?? "") ?? null)) } : {}),
        // The rows: on a list the work list (the stocks in a situation), else the stocks named.
        theses: enriched,
        // The quiet stocks of a list, for the screen; the model reads them as the table's lines.
        quiet_theses: quietRows,
        ...(stocks ? { stocks } : {}),
        // Stocks sold in the last two weeks that no run has answered for
        // yet (DAV-240). One review each, then they clear.
        ...(soldToReview.length > 0 ? { sold_to_review: soldToReview } : {}),
        // The stocks passed on or dropped, their facts (the model reads each as its line).
        ...(passed ? { passed: passed.lines, passed_more: passed.more } : {}),
        ...(leftOut > 0
          ? { left_out: `${leftOut} more stock${leftOut === 1 ? "" : "s"} match${leftOut === 1 ? "es" : ""} this read and ${leftOut === 1 ? "is" : "are"} not shown; ask for ${leftOut === 1 ? "it" : "them"} by ticker or status.` }
          : {}),
        // ThesisCardData[] for ThesisCardRenderer — drives the
        // "Read theses" carousel in the chat: the rows, and a passed or dropped stock's line.
        cards: [...cards, ...(passed?.lines ?? []).map(passedCard)],
      },
      sources: [],
    };
  },
});

/** A passed or dropped stock on the screen: a card whose summary is its line. */
function passedCard(p: PassedFacts) {
  return {
    thesis_id: p.thesisId,
    ticker: p.ticker,
    direction: null,
    reasoning_summary: passedLine(p),
    triggers: [] as string[],
    paid: null,
    signal_types: [] as string[],
    company_name: null,
    status: p.status,
    promoted_at: null,
    paper_tenure_days: null,
    paper_realized_pnl: null,
    paper_review_count: null,
    needs_action: null,
    situations: [] as string[],
    research_age: null,
  };
}

/** The status change that passed on or dropped each stock, read off its Activity: its words, and a retirement's reason. */
async function endingsOf(ids: string[]): Promise<Map<string, { at: Date; why: string | null; retiredReason: string | null }>> {
  const rows = ids.length
    ? await prisma.thesisUpdate.findMany({
        where: { thesisId: { in: ids }, OR: ENDED_STATUSES.map((to) => ({ fieldChanges: { path: ["status", "to"], equals: to } })) },
        orderBy: { timestamp: "desc" },
        select: { thesisId: true, timestamp: true, rationale: true, fieldChanges: true },
      })
    : [];
  const out = new Map<string, { at: Date; why: string | null; retiredReason: string | null }>();
  for (const r of rows) {
    if (out.has(r.thesisId)) continue;
    const reason = (r.fieldChanges as { retiredReason?: { to?: unknown } } | null)?.retiredReason?.to;
    out.set(r.thesisId, { at: r.timestamp, why: r.rationale?.replace(/^\[USER\]\s*/, "") || null, retiredReason: typeof reason === "string" ? reason : null });
  }
  return out;
}

/**
 * The stocks passed on or dropped that a read asks for, newest first, `limit`
 * of them and how many more: each with the day and why, the last close it
 * knew, the price now and the S&P since (lib/agent/passed-line.ts). One batched
 * quote for the prices now (the live price in the session, the last close
 * after the bell), as list_proposals reads them.
 */
async function passedRead(
  args: Args,
  ctx: Pick<ToolContext, "userId" | "runEnvironment" | "alpacaCreds">,
  statuses: string[],
  analystId: string | null,
  limit: number,
): Promise<{ lines: PassedFacts[]; more: number }> {
  const since = dayBound(args.since, false);
  const where: object = {
    userId: ctx.userId,
    status: { in: statuses },
    ...(analystId ? { researchRun: { agentConfigId: analystId } } : {}),
    ...(args.tickers?.length ? { ticker: { in: args.tickers.map((t) => t.toUpperCase()), mode: "insensitive" as const } } : {}),
    ...(args.ids?.length ? { id: { in: args.ids } } : {}),
  };
  const found = await prisma.thesis.findMany({
    where,
    select: { id: true, ticker: true, status: true, retiredReason: true, closedAt: true, closeReason: true, invalidReason: true, updatedAt: true, researchRun: { select: { agentConfig: { select: { name: true } } } } },
  });
  // One date for a pass or a drop, the replay's too (lib/agent/passed-line.ts, endedOn): a pass is written with no
  // closedAt, and its updatedAt moves on any later edit. Filtered, sorted and cut on that date.
  const endings = await endingsOf(found.map((r) => r.id));
  const dated = found.map((r) => ({ r, on: endedOn({ changedAt: endings.get(r.id)?.at, closedAt: r.closedAt, updatedAt: r.updatedAt }) }));
  const all = dated.filter((x) => !since || x.on >= since).sort((a, b) => b.on.getTime() - a.on.getTime());
  const rows = all.slice(0, limit).map((x) => x.r);
  const total = all.length;
  if (rows.length === 0) return { lines: [], more: Math.max(0, total) };
  const onById = new Map(all.map((x) => [x.r.id, x.on]));
  const onOf = (r: (typeof rows)[number]) => onById.get(r.id)!;
  const symbols = [...new Set(rows.map((r) => r.ticker.toUpperCase()))];
  const nowAt = new Date();
  const oldest = rows.reduce((a, r) => (onOf(r) < a ? onOf(r) : a), nowAt);
  const creds = ctx.alpacaCreds ?? (await resolveAlpacaCredentials(ctx.userId, ctx.runEnvironment ?? "PAPER").catch(() => null)) ?? undefined;
  const [bars, quotes] = await Promise.all([
    loadDailyBars([...symbols, BENCHMARK], etDateOf(new Date(oldest.getTime() - 7 * 86_400_000))).catch(() => new Map<string, DayBar[]>()),
    getLiveQuotes([...symbols, BENCHMARK], { caller: "other", creds, now: nowAt }).catch(() => ({}) as Awaited<ReturnType<typeof getLiveQuotes>>),
  ]);
  const now = (symbol: string) => priceNowOf(quotes[symbol]?.quote, bars.get(symbol) ?? [], nowAt);
  const spy = bars.get(BENCHMARK) ?? [];
  const spyNow = now(BENCHMARK)?.price ?? null;
  const lines: PassedFacts[] = rows.map((r) => {
    const T = r.ticker.toUpperCase();
    const ending = endings.get(r.id);
    return {
      thesisId: r.id,
      ticker: T,
      status: r.status as PassedFacts["status"],
      retiredReason: r.retiredReason ?? ending?.retiredReason ?? null,
      on: onOf(r).toISOString(),
      why: r.closeReason ?? ending?.why ?? r.invalidReason ?? null,
      analyst: r.researchRun?.agentConfig?.name ?? null,
      ...passedPrices(onOf(r), bars.get(T) ?? [], spy, now(T), spyNow),
    };
  });
  return { lines, more: Math.max(0, total - lines.length) };
}

/**
 * The facts for one row, off the one load (work-inputs.ts). Numbers and
 * dates, no sentences: the builder writes the words.
 */
function rowFacts(
  t: { id: string; ticker: string; status: string; direction: string | null },
  load: StockFacts["load"],
  currentPrice: number | null,
  street: StreetFacts | null,
  floorTriggerId: string | null,
  watchStart: { at: Date; price: number } | null,
  watchExpect: Expectation | "no buy" | null = null,
): Record<(typeof ROW_FACTS)[number] | (typeof LINE_FACTS)[number] | (typeof BUY_FACTS)[number] | (typeof SIZE_FACTS)[number], unknown> {
  const pos = load.positions.get(t.id);
  const snap = load.indicators.get(t.ticker.toUpperCase());
  const dayChange = load.dayChange[t.ticker];
  const ladder = load.ladders.get(t.id) ?? [];
  // Each trigger's line today, priced where the trigger check and edit_triggers price it (lib/agent/triggers/distance.ts).
  const x = lineContext(t, load, street);
  const lines = Object.fromEntries(
    ladder.flatMap((r) => {
      const w = shapeOf(r.predicate);
      const priced = w ? lineStates(w, x) : [];
      return priced.length ? [[r.id, priced] as const] : [];
    }),
  );
  return {
    position: pos ? { quantity: pos.quantity, avgCost: pos.avgCost, openedAt: pos.openedAt, peakPrice: pos.peakPrice } : null,
    proposals: load.proposals.get(t.id) ?? [],
    price:
      currentPrice != null && currentPrice > 0
        ? { current: currentPrice, dayChangePct: typeof dayChange === "number" ? dayChange : null, asOf: load.priceAsOf[t.ticker] ?? null }
        : null,
    chart: snap ? chartFacts(snap, currentPrice) : null,
    // The ladder's inherited rungs, each as its sentence with the level it
    // comes from; the stock's own are `triggers`.
    inheritedTriggers: ladder
      .filter((x) => ((x as { level?: string }).level ?? "THESIS") !== "THESIS")
      .map((x) => ({ ...triggerForAgent(x), level: (x as { level?: string }).level })),
    lines,
    // A watch with no buy trigger, own or inherited: said on its row.
    hasBuy: ladder.some((r) => r.action === "ENTER"),
    // The holding's floor (the tightest protective sale, ladder-health) and the account it is weighed against.
    floorId: t.status === "HOLDING" ? floorTriggerId : null,
    equity: t.status === "HOLDING" ? load.equity : null,
    // The analyst's most in one stock: the position line says how far a holding is over it, as a plain fact.
    mostInOne: t.status === "HOLDING" ? (load.mostInOne.get(t.id) ?? null) : null,
    // When the watch began and the price then (its first saved price).
    watchedSince: t.status !== "HOLDING" && watchStart ? { at: watchStart.at.toISOString(), price: watchStart.price } : null,
    // What the buy expected (a holding: kept on the order that opened it), or a watch's if bought at its buy line (expert review 2.4).
    expectation: t.status === "HOLDING" ? (load.expectations.get(t.id) ?? null) : watchExpect,
    // Another thesis's trade waiting on the ticker, with the account it is weighed against.
    waitingElsewhere: (load.otherCards.get(t.id) ?? []).map((c) => ({ ...c, createdAt: c.createdAt.toISOString(), equity: load.equity })),
    // A waiting sale's first proposal since the last buy or add filled.
    firstSale: (() => {
      const f = load.firstSale.get(t.id);
      return f ? { at: f.at.toISOString(), price: f.price, count: f.count } : null;
    })(),
  };
}

export { BUY_FACTS, LINE_FACTS, ROW_FACTS, rowForModel };
