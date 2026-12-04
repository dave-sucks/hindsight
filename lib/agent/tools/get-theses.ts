/**
 * get_theses — read the analyst's durable thesis library with optional
 * activity history.
 *
 * Replaces the ad-hoc Thesis lookups scattered across other tools.
 * Tactical mode wants ONE thesis (by ticker or id) with its recent
 * activity. Housekeeping wants ALL HOLDING + WATCHING theses with light
 * history. Discovery wants the catalog of WATCHING-status candidates.
 *
 * Filters compose AND-style:
 *   - status:    one or more ThesisStatus values
 *   - tickers:   restrict to these tickers
 *   - ids:       restrict to these thesis ids
 *   - horizon:   one or more horizon kinds
 *
 * Pagination: capped hard at 50 theses per call. The agent doesn't need
 * to see hundreds; if the analyst has that many open theses something is
 * wrong upstream.
 *
 * History: opt-in via include_history. When true, returns the most recent
 * N ThesisUpdate rows per thesis (newest first). Default N = 5; raise via
 * history_limit if you need more context.
 */

import { FALLBACK_STOP_PCT, loadAutoStopFor } from "@/lib/trading/auto-stop";

import { levelSlotOf } from "@/lib/agent/triggers/price-levels";
import { isNotelessEdit } from "@/lib/agent/no-note";
import { z } from "zod";
import { triggerForAgent } from "@/lib/agent/triggers/format";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import { readPrice } from "@/lib/market-data/quote-age";
import { chartFacts } from "@/lib/market-data/indicator-snapshot";
import { BUY_FACTS, inheritedOnce, LINE_FACTS, ROW_FACTS, rowForModel } from "@/lib/agent/row-for-model";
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
import { guidanceCodes, listsTheStock, situationLabels, situationsFor, situationsTap, type SituationCode } from "@/lib/agent/situations";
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
import { classifyResearchAge } from "@/lib/agent/thesis-research/staleness";
import type { Horizon } from "@/lib/agent/horizon-policy";
import { isManagerRun, managerPick, managerReadSchema } from "@/lib/agent/portfolio-manager/limits";

const STATUS_VALUES = [
  "HOLDING",
  "WATCHING",
  "PROMOTED",
  // RETIRED is the collapsed terminal (carries retiredReason SOLD /
  // INVALIDATED / REPLACED / DROPPED). PASSED = researched-and-declined.
  // Both queryable so the agent can pull terminal/declined names as
  // institutional memory.
  "RETIRED",
  "PASSED",
] as const;

const HORIZONS = ["CATALYST", "TARGET", "TRADE", "COMPOUNDER"] as const;

const schema = z.object({
  status: z
    .array(z.enum(STATUS_VALUES))
    .optional()
    .describe(
      "Filter by status. Default = the live coverage book (HOLDING + WATCHING + PROMOTED). Pass explicitly to include RETIRED/PASSED for historical lookups (RETIRED = terminal, carries retiredReason SOLD/INVALIDATED/REPLACED/DROPPED; PASSED = researched-and-declined names).",
    ),
  tickers: z
    .array(z.string())
    .optional()
    .describe("Restrict to these tickers (case-insensitive)."),
  ids: z
    .array(z.string())
    .optional()
    .describe("Restrict to these thesis ids."),
  horizon: z
    .array(z.enum(HORIZONS))
    .optional()
    .describe("Restrict to these horizon kinds."),
  include_research: z
    .boolean()
    .optional()
    .describe("Also return each row's bull and bear cases. Ask when you are re-reading the case itself."),
  include_history: z
    .boolean()
    .optional()
    .describe(
      "The raw activity log, returned for a read of named stocks (tickers or ids). Each row's `said` already carries the last 3 reviews, 3 news notes, 3 of the owner's notes and the last decline.",
    ),
  history_limit: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .describe("Max ThesisUpdate rows per thesis when include_history is true. Default 5."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .describe(
      "Max stocks to return. Default 25, or 50 on a read with no analyst; hard cap 50. Every stock in a situation is returned; the limit cuts only the quiet ones.",
    ),
  detail: z
    .enum(["actionable", "book"])
    .optional()
    .describe(
      "\"actionable\" (the default): every stock is a line of the `stocks` table, and a stock in a situation is also a row in `theses`. \"book\": every stock as a row.",
    ),
});

export const getTheses = defineTool({
  description:
    "Read the stocks held and watched. A morning run's book is already in its first message: call this for one stock's full history (by ticker or id), or for a stock that isn't in it. `stocks` is every stock as one line of a table in two groups, Held and Watching: its first line says what the columns are, and each group starts with its name and its own column names. A stock in a situation, and any stock asked for by ticker or id, is also a row in `theses`, the same row whatever its situation: its situations by name, its Activity, newest first (`said`), the price, when we started watching it, the position and its floor, any proposal waiting, every trigger with its id and, for a trigger with a price, that price today and how far the stock is from it, the belief, the opinion (the analyst's full view at the price then), the KPIs, the reason for its conviction, the playbook's checks, the chart numbers, Wall Street's view (`street`) and when the research was written. The morning run's own list carries `guidance`, what each situation asks, once. What the company does comes on a read by ticker or id. On the morning list, the rules a stock inherits from its analyst and the account that haven't fired on it are listed once, in `inherited`, instead of on each stock. The bull and bear cases come only with include_research, and the raw activity log with include_history on a read by ticker or id. `sold_to_review` lists stocks sold in the last two weeks that no run has answered for. Filter by ticker/id/status/horizon as needed.",
  schema,
  // The Portfolio Manager asks by ticker, a limited number of stocks a run (portfolio-manager/limits.ts).
  schemaFor: (ctx, base) => (isManagerRun(ctx) ? managerReadSchema : base),
  ui: "thesis-card" as const,
  // The cards are the "Read theses" carousel: the same rows again in the
  // renderer's shape, with the research text a second time. 14–26% of the
  // read in the recorded cases, re-sent on every later step. The screen
  // keeps them; the model reads the rows.
  //
  // The raw history comes back only on a read of named stocks: 29% of the
  // morning read on 2026-10-02, and the row's `context` already sums it up.
  // The bull and bear cases come with
  // include_research. A run left to ask for more rarely does
  // (now-needs-research, 0/12), so what a look needs is on the row itself.
  forModel: (result, input, ctx) => {
    if (!result.ok) return result;
    const data = result.data as Record<string, unknown> | undefined;
    if (!data) return result;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { cards, ...rest } = data;
    const named = !!((input?.tickers?.length ?? 0) > 0 || (input?.ids?.length ?? 0) > 0);
    if (!Array.isArray(rest.theses)) return { ...result, data: rest };
    // The one builder (lib/agent/row-for-model.ts): the same row for every stock and every reader; the long research and the raw history only when asked for.
    const rows = rest.theses as Array<Record<string, unknown>>;
    // One analyst's whole list: the company waits for a read by ticker, and the rules every stock inherits that haven't fired are said once, above the rows.
    const list = !named && !!ctx.analystId && !isManagerRun(ctx);
    const theses = rows.map((row) => rowForModel(row, { research: !!input?.include_research, history: named && !!input?.include_history, list }));
    const inherited = list ? inheritedOnce(rows) : [];
    if (isManagerRun(ctx)) {
      // The Portfolio Manager asks by ticker: the rows, and which of its watches were left out.
      const note = (rest.manager as { note?: string } | undefined)?.note;
      return { ...result, data: { theses, ...(note ? { note } : {}) } };
    }
    const sold = Array.isArray(rest.sold_to_review) ? (rest.sold_to_review as Array<{ situations?: SituationCode[] }>) : [];
    // What each situation asks goes to the run that answers the list, the
    // morning run on its own read; a read by ticker and every other reader
    // get each situation's name, on the row. One text per code: the part for
    // a stock we hold, for one we watch, or both when the list has both.
    const guidance =
      !named && ctx.runMode === "MORNING_PLAN"
        ? guidanceFor([
            ...rows.flatMap((r) =>
              guidanceCodes(String(r.status), Array.isArray(r.situations) ? (r.situations as SituationCode[]) : []).map((code) => ({ code, held: r.status === "HOLDING" })),
            ),
            ...sold.flatMap((x) => x.situations ?? []).map((code) => ({ code, held: false })),
          ])
        : {};
    // The model reads every stock in the table; the quiet rows stay with the screen and the saved run.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { left_out: leftOut, quiet_theses: _quiet, note: _note, stocks, ...restOfRead } = rest;
    return {
      ...result,
      data: {
        ...restOfRead,
        ...(Object.keys(guidance).length > 0 ? { guidance } : {}),
        ...(inherited.length > 0 ? { inherited } : {}),
        theses,
        ...(stocks ? { stocks: stockTableLines(stocks as StockTable) } : {}),
        ...(!named && input?.include_history
          ? { historyNote: "The raw activity log comes back on a read of named stocks: get_theses(tickers: [\"X\"], include_history: true). Each row's `said` already carries the last 3 reviews, the news and the owner's notes and declines." }
          : {}),
        // The last line of the read, when its cap left stocks out.
        ...(leftOut ? { left_out: leftOut } : {}),
      },
    };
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
    let manager: { note?: string } | null = null;
    if (isManagerRun(ctx)) {
      const open = await prisma.position.findMany({ where: { accountId: ctx.accountId, environment: ctx.runEnvironment, status: "OPEN" }, select: { symbol: true } });
      const pick = managerPick(ctx, args, new Set(open.map((p) => p.symbol.toUpperCase())));
      if (pick.refused) return { summary: pick.refused, data: { count: 0, theses: [], manager: { note: pick.refused } }, sources: [] };
      manager = { note: pick.note };
      args = { tickers: pick.tickers };
    }
    if (!ctx.analystId && !ctx.userId) {
      return {
        summary: "No analyst context — cannot read theses.",
        data: { count: 0, theses: [] },
        sources: [],
      };
    }

    // Default scope is the live coverage book = the rows the closeout
    // contract expects a tool call on this run: ACTIVE (held) + WATCHING
    // (waiting for entry trigger) + PROMOTED (waiting for first-live-run
    // decision). All three need to surface by default; the agent has to
    // resolve every PROMOTED row this run or fail the closeout gate.
    const statuses = (args.status ?? ["HOLDING", "WATCHING", "PROMOTED"]).map((s) =>
      s.toString(),
    );
    // An account-wide read (the chat with no analyst) covers every analyst's book: the cap by default.
    const limit = Math.min(args.limit ?? (ctx.analystId ? 25 : 50), 50);
    const histLimit = Math.min(args.history_limit ?? 5, 50);

    // ── Row weight (2026-08-13 morning-cost fix) ────────────────────────
    // The trigger-gated daily-run design (THESIS_GAME_PLAN / MORNING_RUN_V2)
    // says only fired/due theses get reviewed — but this tool was shipping
    // the FULL book (narrative excerpts + triggers + resolved envelope,
    // ~4k tokens/thesis) on the morning run's opening read, and that
    // payload rode in the model's context for every subsequent step.
    // Measured 2026-08-13: 21 theses → ~91k tokens in one tool result →
    // ~820k of a 1.03M-token run. Under "actionable" detail, quiet rows
    // (needsAction=null, non-PROMOTED) collapse to one-line index entries.
    // Any explicit scope (ticker/id/status/horizon filter, history or
    // research includes) is a deliberate drill-down and stays full-weight,
    // as does every non-MORNING_PLAN caller.
    // A ticker/id-targeted read is ALWAYS a full-detail drill-down, even if
    // the caller (or a model copying its earlier args) also passes
    // detail:"actionable" — otherwise the drill-down the prompt recommends
    // could never reach the full row (review finding #4).
    const explicitTarget = !!(
      (args.tickers && args.tickers.length > 0) ||
      (args.ids && args.ids.length > 0)
    );
    // History and research come back only on a read of named stocks, so
    // asking for them on the whole book is not a reason to send every row
    // full: 27 of 40 morning opening reads in September did exactly that,
    // because this tool's own description invited it, and each read ran
    // 180,000-330,000 characters (docs/plans/AGENT_ARCHITECTURE.md, 2.3).
    const explicitScope =
      explicitTarget ||
      !!(
        (args.status && args.status.length > 0) ||
        (args.horizon && args.horizon.length > 0)
      );
    // The same default for every door (step 8): a stock in a situation is a
    // row, a quiet stock one line, whoever reads. A read by ticker or id, or
    // filtered by status or horizon, lists every row it matched.
    const detailMode: "actionable" | "book" = explicitTarget || explicitScope ? "book" : (args.detail ?? "actionable");
    // Set when the live-quote fetch throws — forces full-book detail so a
    // data outage can't hide actionable rows behind the quiet split.
    let priceFetchFailed = false;
    // When each live price printed — so the result can say how old it is.
    const priceAsOf: Record<string, string> = {};

    // Scope by analyst when present (the right thing for normal calls);
    // fall back to userId scope for any builder/editor or system call
    // path that lacks analystId. Never return cross-user theses.
    const where: object = {
      userId: ctx.userId,
      status: { in: statuses },
      ...(ctx.analystId
        ? { researchRun: { agentConfigId: ctx.analystId } }
        : {}),
      ...(args.tickers && args.tickers.length > 0
        ? {
            ticker: {
              in: args.tickers.map((t) => t.toUpperCase()),
              mode: "insensitive" as const,
            },
          }
        : {}),
      ...(args.ids && args.ids.length > 0 ? { id: { in: args.ids } } : {}),
      ...(args.horizon && args.horizon.length > 0
        ? { horizon: { in: args.horizon } }
        : {}),
    };

    // The default read can't cut a stock in a situation: the close-out owes every one it lists, and a cut by last
    // save, made before anyone knows which are work, lost three on a 28-stock book. It takes the book to the hard
    // cap, and `limit` then trims the quiet stocks only.
    const take = detailMode === "actionable" ? 50 : limit;
    let theses = await prisma.thesis.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take,
      select: {
        id: true,
        ticker: true,
        direction: true,
        status: true,
        horizon: true,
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
        // so every response can carry the computed `researchAge` field
        // for the agent. Daily-run and tactical prompts read it to decide
        // whether to dispatch a refresh before trading (Phase 2). The
        // heavy section blobs below stay gated.
        researchUpdatedAt: true,
        setupId: true,
        // On an account-wide read, each stock's analyst: its rules, its minimum score, its name on the row.
        researchRun: { select: { agentConfigId: true, agentConfig: { select: { name: true } } } },
      },
    });

    // A read that reached its cap says how many stocks it left out; one count, only then.
    const matched = theses.length === take ? await prisma.thesis.count({ where }) : theses.length;

    // History: one batched query, grouped per thesis on return. Avoids the
    // N+1 we'd get from a per-thesis findMany, even at limit=50.
    let historyByThesis = new Map<string, unknown[]>();
    if (args.include_history && explicitTarget && theses.length > 0) {
      const allHistory = await prisma.thesisUpdate.findMany({
        where: { thesisId: { in: theses.map((t) => t.id) } },
        orderBy: { timestamp: "desc" },
        // Pull histLimit * count to be safe; we'll trim per thesis below.
        // The composite index on (thesisId, timestamp DESC) keeps this cheap.
        take: histLimit * theses.length,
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
      for (const t of theses) historyByThesis.set(t.id, []);
      for (const h of allHistory) {
        const arr = historyByThesis.get(h.thesisId);
        if (arr && arr.length < histLimit) arr.push(h);
      }
    }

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

    // Actionable-detail split: full rows for the work list, one-line index
    // entries for the quiet rest; "book" mode, and prices that failed to
    // load, keep everything full. Which stocks are work is
    // lib/agent/situations.ts `listsTheStock`, read off the facts.
    const listedIds = new Set<string>();
    for (const t of theses) {
      const sources = facts.sources.get(t.id)!;
      if (listsTheStock(sources)) listedIds.add(t.id);
      situationsTap.record?.({ thesisId: t.id, ticker: t.ticker, needsInput: load.inputs.get(t.id) ?? null, sources });
    }
    // Over the limit, the quiet stocks go, newest-saved kept first; the work never does.
    if (detailMode === "actionable" && theses.length > limit) {
      let room = Math.max(0, limit - listedIds.size);
      theses = theses.filter((t) => listedIds.has(t.id) || room-- > 0);
    }
    const leftOut = Math.max(0, matched - theses.length);
    const isFullDetail = (t: (typeof theses)[number]): boolean =>
      detailMode === "book" || priceFetchFailed || listedIds.has(t.id);

    // When each watch began and at what price: the table's Since watch and a watch's row.
    const starts = await watchStarts(theses.filter((t) => t.status !== "HOLDING").map((t) => t.id));
    // Every stock as one line of the table, on a read of the whole list (lib/agent/stock-table.ts).
    const stocks: StockTable | null =
      detailMode === "actionable"
        ? stockTableFromFacts(theses, facts, {
            nameAnalyst: !ctx.analystId,
            reports: await nextReports(resolverNow, theses.map((t) => t.ticker)),
            watchStarts: starts,
          })
        : null;

    const fullTheses = theses.filter((t) => isFullDetail(t));
    const quietTheses = theses.filter((t) => !isFullDetail(t));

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
      horizon: t.horizon,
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
      // Derived, not stored (DAV-221): last actual look + the cadence on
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
      researchAge: classifyResearchAge(
        t.researchUpdatedAt,
        t.horizon as Horizon | null,
        t.status,
      ),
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
        .filter((t) => t.status === "WATCHING" && t.setupId && getSetup(t.setupId, setupOverrides)?.expectation)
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
        // Agent must see freshness of the deep research without doing date
        // math. Horizon-tuned per STALE_DAYS_BY_HORIZON. Soft input to the
        // agent's REVIEW decision — no Layer-1 gate keys off it.
        researchAge: classifyResearchAge(
          t.researchUpdatedAt,
          t.horizon as Horizon | null,
          t.status,
        ),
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
        hold_duration: undefined,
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
        // Phase 1 read-side fix: research-age annotation for prompt
        // rendering + future Phase-2 staleness gate. Snake-case on the
        // card surface to match other agent-facing fields.
        research_age: t.researchAge,
      };
    });

    // ── The one look a sold stock gets (DAV-240) ────────────────────────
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
    const summary =
      theses.length === 0
        ? "No theses match those filters."
        : `${theses.length} stock${theses.length === 1 ? "" : "s"}: ${activeCount} held, ${watchingCount} watching${promotedCount > 0 ? `, ${promotedCount} promoted` : ""}${
            quietRows.length > 0
              ? `; ${enriched.length} in a situation, ${quietRows.length} quiet`
              : ""
          }.`;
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
        ...(manager ? { manager } : {}),
        count: theses.length,
        active: activeCount,
        watching: watchingCount,
        // The notes every run reads once, at the top: the account's and the
        // analyst's, while they last (lib/agent/shared-notes.ts).
        ...(facts.runNotes.length > 0 ? { notes: facts.runNotes.map((n) => runNoteLine(n, analystNames.get(n.analystId ?? "") ?? null)) } : {}),
        // Full rows: the work list (needsAction non-null / PROMOTED), or
        // the whole book under detail="book".
        theses: enriched,
        // One-line roster entries for quiet rows (actionable mode only —
        // empty array under "book"). Drill down on any of them with
        // get_theses(tickers: ["X"]).
        quiet_theses: quietRows,
        ...(stocks ? { stocks } : {}),
        // Stocks sold in the last two weeks that no run has answered for
        // yet (DAV-240). One look each, then they clear.
        ...(soldToReview.length > 0 ? { sold_to_review: soldToReview } : {}),
        ...(leftOut > 0
          ? { left_out: `${leftOut} more stock${leftOut === 1 ? "" : "s"} match${leftOut === 1 ? "es" : ""} this read and ${leftOut === 1 ? "is" : "are"} not shown; ask for ${leftOut === 1 ? "it" : "them"} by ticker, status or horizon.` }
          : {}),
        // ThesisCardData[] for ThesisCardRenderer — drives the
        // "Read theses" carousel in the chat (full-detail rows only).
        cards,
      },
      sources: [],
    };
  },
});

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
): Record<(typeof ROW_FACTS)[number] | (typeof LINE_FACTS)[number] | (typeof BUY_FACTS)[number], unknown> {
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
