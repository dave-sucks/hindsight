/**
 * get_market_movers — pull tool for today's biggest movers.
 *
 * The firm-market-sweep cron writes one aggregate Signal per category
 * (gainers, losers, most actives) per day from Alpaca's stock screener
 * (FMP removed 2026-09-08 — see lib/market-data/alpaca-screener.ts). This
 * tool is how any analyst reads them — the feeds subscription that once
 * routed them automatically was deleted 2026-09-11.
 *
 * Renders via the generic ToolUIRenderer (`ui: "tool-ui"`): the movers are
 * one `table` item, the run page's one table. The model reads its rows as a
 * ticker row a mover (`lines`), the % change in the tag and the price in the
 * text. NEVER add a per-tool renderer — the recurring-bugs guidance in
 * CLAUDE.md is explicit on that.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import { getAlpacaMovers, type MoverRow } from "@/lib/market-data/alpaca-screener";
import { fetchClosesBatch, trailingMoves } from "@/lib/market-data/movers";
import { loadCompanyList } from "@/lib/market-data/sec-filings";

const MOVER_PATHS: Record<"gainers" | "losers" | "active", { label: string }> = {
  gainers: { label: "Top gainers" },
  losers: { label: "Top losers" },
  active: { label: "Most active" },
};

export const getMarketMovers = defineTool({
  description:
    "Today's biggest movers in the market: gainers, losers or the most traded. " +
    "Every row also carries what the stock has done over 5 sessions, a month and six months, so a one-day pop reads " +
    "differently from a stock that has been climbing (the momentum-leader screen is the top stocks by 1-, 3- and 6-month return). " +
    "Three scopes: `scope: \"all\"` is every mover; `scope: \"universe\"` is the movers we don't hold or watch " +
    "(where new stocks come from); `scope: \"coverage\"` is only the movers among the stocks we hold or watch. Default is `all`.",
  schema: z.object({
    type: z
      .enum(["gainers", "losers", "active"])
      .describe("'gainers' = top % up, 'losers' = top % down, 'active' = highest volume."),
    scope: z
      .enum(["universe", "coverage", "all"])
      .optional()
      .describe(
        "'all' (the default): every mover. 'universe': the ones we don't hold or watch. 'coverage': only the stocks we hold or watch.",
      ),
  }),
  ui: "tool-ui" as const,
  groupId: "Researching",

  progressLabel: (args) => {
    const { label } = MOVER_PATHS[args.type];
    const scope = args.scope ?? "all";
    if (scope === "universe") return `Pulling ${label.toLowerCase()} outside your coverage`;
    if (scope === "coverage") return `Pulling ${label.toLowerCase()} on your book`;
    return `Pulling ${label.toLowerCase()}`;
  },

  // The page draws `items`; the model reads the reply as it always has, a row a mover.
  // `items` keeps its place among the keys, so the reply reads byte for byte as before.
  forModel: (result) => {
    if (!result.ok) return result;
    const { lines, ...rest } = result.data as { lines?: unknown } & Record<string, unknown>;
    return lines ? { ...result, data: { ...rest, items: lines } } : result;
  },

  execute: async (args, ctx) => {
    const scope = args.scope ?? "all";
    const { label } = MOVER_PATHS[args.type];

    // An empty top-list is never a real market state — surface the failure
    // to the agent rather than returning a list that reads like a calm day.
    const moversRes = await getAlpacaMovers(args.type, {
      top: 50,
      creds: (ctx as { alpacaCreds?: import("@/lib/alpaca").AlpacaCredentials }).alpacaCreds,
    });
    if (moversRes.error || !moversRes.data) {
      return {
        summary: `${label} unavailable — ${moversRes.error ?? "no data"}.`,
        data: {
          items: [{ kind: "generic" as const, text: `${label} unavailable: ${moversRes.error}` }],
          type: args.type,
          scope,
          count: 0,
          rows: [] as MoverRow[],
        },
        sources: [],
      };
    }
    const raw: MoverRow[] = moversRes.data ?? [];

    const pctOf = (m: MoverRow): number => m.percentChange ?? 0;

    // 2026-05-10 — scope semantics rewrite.
    //
    // PRIOR BUG: `scope:"universe"` intersected with watchlist+positions,
    // which is the OPPOSITE of what a discovery agent wants. The weekly
    // discovery cron called scope:"universe" and the tool returned 0
    // candidates because the analyst's watchlist+positions was a tiny
    // subset of their universe.
    //
    // FIX: three scopes —
    //   "all"      — full top-list (no filter). Default.
    //   "universe" — top-list MINUS the book (watchlist ∪ positions).
    //   "coverage" — top-list ∩ (watchlist ∪ positions) (book set —
    //                what the old "universe" used to mean).
    //
    // Sector/industry/marketCap fencing still requires per-ticker
    // enrichment (the screener doesn't return that data) and is
    // deferred — for discovery, the practical filter is "what's moving
    // that I don't already cover?", which is enough to surface useful
    // candidates the agent can drill into via get_stock_data.
    const watchlist = (ctx as { watchlist?: string[] })?.watchlist ?? [];
    const positionTickers = (ctx as { positionTickers?: string[] })?.positionTickers ?? [];
    const coverageSet = new Set(
      [...watchlist, ...positionTickers].map((t) => t.toUpperCase()),
    );
    const coveredSet = coverageSet;
    let filtered: MoverRow[];
    if (scope === "coverage") {
      filtered = coverageSet.size > 0
        ? raw.filter((m) => coverageSet.has(m.symbol.toUpperCase()))
        : raw;
    } else if (scope === "universe") {
      // 2026-05-13 — penny-stock + moonshot exclusion for universe scope.
      //
      // PRIOR BUG: scope:"universe" only excluded the analyst's
      // already-covered tickers; the raw gainers/losers screener returns
      // sub-$5 micro-cap moonshots like TDIC +127% / BWEN +117% / BZFD
      // +90% / CPHI / ERNA / AEHL that no momentum-semis analyst would
      // ever trade. Sector enrichment via per-ticker /profile lookups
      // is too expensive at tool-call time (50 API calls/run); a basic
      // price floor + extreme-move exclusion removes ~80% of the
      // garbage without any extra API cost.
      //
      // Rules: price >= $5 (kills penny stocks) and |% change| <= 50%
      // (kills moonshots — those are typically pump-and-dump or
      // reverse-merger catalysts, not the analyst's edge). Both have
      // explicit context fallback so analyst-config-driven overrides
      // can land later without touching the tool surface.
      const universePriceFloor =
        (ctx as { universePriceFloor?: number }).universePriceFloor ?? 5;
      const universeMaxPctMove =
        (ctx as { universeMaxPctMove?: number }).universeMaxPctMove ?? 50;
      filtered = raw.filter((m) => {
        if (coveredSet.size > 0 && coveredSet.has(m.symbol.toUpperCase())) return false;
        if (typeof m.price === "number" && m.price < universePriceFloor) return false;
        const pct = pctOf(m);
        if (Math.abs(pct) > universeMaxPctMove) return false;
        return true;
      });
    } else {
      filtered = raw;
    }

    // Sort by absolute % change so the most extreme moves bubble to the top
    // regardless of gainer/loser/active. Cap at 25 visible rows to keep the
    // tool row readable; full set still in data.rows for the agent.
    const sorted = [...filtered].sort((a, b) => Math.abs(pctOf(b)) - Math.abs(pctOf(a)));
    const VISIBLE_CAP = 25;
    const visible = sorted.slice(0, VISIBLE_CAP);
    const remaining = sorted.length - visible.length;

    // The run behind today's move — one batched daily-bars call for the whole
    // list. Today's % alone can't tell a shell's one-day pop from a leader
    // that has been climbing for a month, which is the distinction the
    // momentum setups are screened on.
    const [closes, companies] = await Promise.all([
      fetchClosesBatch(sorted.map((r) => r.symbol.toUpperCase()), new Date()),
      // The screener returns symbols only; SEC's day-cached list names them.
      loadCompanyList(),
    ]);
    const runOf = (row: MoverRow) =>
      row.price != null
        ? trailingMoves(closes.get(row.symbol.toUpperCase()), row.price)
        : { move5d: null, move1m: null, move6m: null };
    const fmtPct = (n: number | null) => (n == null ? null : `${n >= 0 ? "+" : ""}${n.toFixed(0)}%`);
    const runText = (row: MoverRow) => {
      const run = runOf(row);
      const parts: string[] = [];
      for (const [span, value] of [
        ["5D", fmtPct(run.move5d)],
        ["1M", fmtPct(run.move1m)],
        ["6M", fmtPct(run.move6m)],
      ] as Array<[string, string | null]>) {
        if (value) parts.push(`${span} ${value}`);
      }
      return parts.length ? ` · ${parts.join(" · ")}` : "";
    };

    const fenceNote =
      scope === "coverage"
        ? coverageSet.size > 0
          ? `fenced to your ${coverageSet.size} watchlist + position ticker(s)`
          : "no watchlist or open positions — returning full list"
        : scope === "universe"
          ? coveredSet.size > 0
            ? `excluding your ${coveredSet.size} already-covered ticker(s) — discovery set`
            : "no coverage to exclude — returning full list"
          : "full firm list";

    const headerText =
      sorted.length === 0
        ? `No ${label.toLowerCase()} matched (${fenceNote}).`
        : `${label}: ${sorted.length} name${sorted.length === 1 ? "" : "s"} (${fenceNote}).`;

    // What the model reads (`forModel`): a row a mover, its day in the tag.
    const lines: Array<
      | { kind: "generic"; text: string }
      | { kind: "ticker"; ticker: string; tag: string; text: string }
    > = [{ kind: "generic", text: headerText }];

    const nameOf = (row: MoverRow) => row.name ?? companies?.byTicker.get(row.symbol.toUpperCase())?.name ?? row.symbol;
    for (const row of visible) {
      const pct = pctOf(row);
      const sign = pct >= 0 ? "+" : "";
      const priceText = row.price != null ? ` · $${row.price.toFixed(2)}` : "";
      lines.push({
        kind: "ticker",
        ticker: row.symbol,
        tag: `${sign}${pct.toFixed(2)}%`,
        text: `${nameOf(row)}${priceText}${runText(row)}`,
      });
    }

    const more = remaining > 0 ? { kind: "generic" as const, text: `… and ${remaining} more (use get_stock_data on specific names).` } : null;
    if (more) lines.push(more);

    // What the page draws: the movers in the run page's one table, the numbers before the company's name.
    const toned = (n: number | null, text: string | null) => (n == null || text == null ? "—" : n === 0 ? text : { text, tone: n > 0 ? ("pos" as const) : ("neg" as const) });
    const items: ToolUIItem[] = [
      { kind: "generic", text: headerText },
      ...(visible.length
        ? [
            {
              kind: "table" as const,
              columns: ["Day", "Price", "5-day", "1-month", "6-month", "Company"],
              align: [0, 1, 2, 3, 4],
              rows: visible.map((row) => {
                const pct = pctOf(row);
                const run = runOf(row);
                return {
                  ticker: row.symbol,
                  cells: [
                    toned(pct, `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`),
                    row.price != null ? `$${row.price.toFixed(2)}` : "—",
                    toned(run.move5d, fmtPct(run.move5d)),
                    toned(run.move1m, fmtPct(run.move1m)),
                    toned(run.move6m, fmtPct(run.move6m)),
                    nameOf(row),
                  ],
                };
              }),
            },
          ]
        : []),
      ...(more ? [more] : []),
    ];

    return {
      summary: sorted.length
        ? `${label}: ${sorted.length} name${sorted.length === 1 ? "" : "s"} (${fenceNote}).`
        : `No ${label.toLowerCase()} (${fenceNote}).`,
      data: {
        items,
        type: args.type,
        scope,
        count: sorted.length,
        rows: sorted.map((row) => ({ ...row, ...runOf(row) })),
        lines,
      },
      sources: [
        {
          provider: "Alpaca",
          title: label,
          url: "https://docs.alpaca.markets/reference/mostactives",
        },
      ],
    };
  },
});
