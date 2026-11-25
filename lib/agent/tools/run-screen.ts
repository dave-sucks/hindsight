/**
 * run_screen — a computed candidate list for one setup (DAV-255).
 *
 * Instead of a firehose of 900 names read by eye, the chat gets 5–15
 * names with the numbers: "reported this week, beat by 5%+, held the
 * gap, not on the book." The pool is what the vendors already give us —
 * the reported-earnings calendar for the earnings setups, today's movers
 * for the chart setups, plus the book on request — fenced to names not
 * already covered; the chart is read for each survivor (Alpaca bars, one
 * call per name, capped), and lib/discovery/screens.ts applies the
 * setup's own numbers. Every rejection is named.
 *
 * Renders via the generic ToolUIRenderer: one generic row for the count,
 * one ticker row per candidate with its screenRow, one generic row for
 * the rejections. NEVER a per-tool renderer (CLAUDE.md).
 *
 * Calls per run: 1 Finnhub calendar call (earnings setups) or 2 Alpaca
 * screener calls (chart setups); up to POOL_CAP Alpaca bar fetches plus
 * SPY once (cached). Nothing on the Finnhub quote budget.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { getDailyBars, type AlpacaCredentials } from "@/lib/alpaca";
import { getBenchmarkBars, CHART_SESSIONS } from "@/lib/market-data/benchmark-bars";
import { computePriceStructure, type PriceStructure } from "@/lib/market-data/price-structure";
import { fetchCalendarRows } from "@/lib/market-data/earnings-calendar";
import { getAlpacaMovers } from "@/lib/market-data/alpaca-screener";
import type { EarningsReport } from "@/lib/agent/triggers/earnings";
import { runScreen, screenSecondChance, MIN_EPS_ESTIMATE, type ScreenInput, type ScreenSetup } from "@/lib/discovery/screens";
import { PEAD_MIN_SURPRISE_PCT } from "@/lib/agent/knowledge/setups";
import { getStockProfile } from "@/lib/actions/finnhub.actions";
import { checkUniverse } from "@/lib/agent/universe";
import { getTickerHistory, formatTickerHistoryShort } from "@/lib/agent/context-bundle";
import { getSetup } from "@/lib/agent/knowledge/setups";

/** Bars are one call per name; this bounds a screen to a few seconds and a few dozen calls. */
export const POOL_CAP = 40;
/** The earnings pools read more names: the calendar is filtered to real beats before any bar is fetched. */
export const EARNINGS_POOL_CAP = 80;
/** Survivors checked against the analyst's fence (one company profile each). */
const FENCE_CAP = 20;
/** Penny names never pass a seat's liquidity floor. */
const PRICE_FLOOR = 5;

/**
 * 1-, 3- and 6-month returns from the closes we already have, measured the
 * same way the 5D/20D triggers measure: N sessions back to the last close.
 * Fewer sessions than the window → null, never a number measured off the
 * stock's first day of trading.
 */
function trailingFromCloses(closes: number[], price: number | null) {
  const last = price ?? closes[closes.length - 1] ?? null;
  if (last == null || !(last > 0)) return null;
  const at = (sessions: number) => {
    const base = closes[closes.length - 1 - sessions];
    return base != null && base > 0 ? ((last - base) / base) * 100 : null;
  };
  return { move1m: at(21), move3m: at(63), move6m: at(126) };
}

export const runScreenTool = defineTool({
  description:
    "A computed candidate list for one setup, with the numbers — how the analysts find stocks. " +
    "`setup: \"PEAD\"`: reported in the last N days (default 7), EPS beat ≥ 5% on a real estimate, revenue not missed, and a finished reaction day that says buyers believed it (up 3%+ on 2×+ volume, closing in the top half of its range), inside its first 3 days, not already 10%+ past the reaction day's high. A report whose reaction day hasn't finished is listed, not passed. " +
    "`\"EPISODIC_PIVOT\"`: gapped up 8%+ on 3×+ volume in the last 10 sessions and held. " +
    "`\"MA_PULLBACK\"`: an uptrend beating SPY over 3 months, within 3% of its rising 20- or 50-day on light volume. " +
    "`\"BASE_BREAKOUT\"`: Trend Template, a tight base under a clear pivot. " +
    "`\"MOMENTUM_FLAG\"`: already up 30%+ over a month or a quarter, still in an uptrend, wide daily range, resting on a rising average — the leader that has been climbing for weeks rather than the stock that moved today. " +
    "The pool is the calendar (earnings setups) or today's movers (chart setups), minus names already covered, inside the analyst's sectors and size; `scope: \"book\"` screens your own watchlist and holdings instead; `scope: \"reported\"` (MA_PULLBACK only) screens stocks that reported in the last N days (default 30) and whose reaction passed, now back on a rising average: the second chance. " +
    "Each candidate row carries its `screenRow` and our history with it — put its numbers in dispatch_thesis_research's brief. Every name that failed is listed with the reason.",
  schema: z.object({
    setup: z.enum(["PEAD", "EPISODIC_PIVOT", "MA_PULLBACK", "BASE_BREAKOUT", "MOMENTUM_FLAG"]),
    scope: z
      .enum(["universe", "book", "reported"])
      .optional()
      .describe("'universe' (default) = the pool minus names you already cover. 'book' = your watchlist and holdings only (a pullback on a stock we already watch). 'reported' = MA_PULLBACK over stocks that reported recently and whose reaction passed (the second chance)."),
    days: z.number().int().min(1).max(30).optional().describe("Earnings pools: how many calendar days back to look for reports. Default 7; 30 for 'reported'."),
  }),
  ui: "tool-ui" as const,
  groupId: "Researching",

  progressLabel: (args) => `Screening for ${getSetup(args.setup)?.name ?? args.setup}`,

  execute: async (args, ctx) => {
    const setup = args.setup as ScreenSetup;
    const scope = args.scope ?? "universe";
    if (scope === "reported" && setup !== "MA_PULLBACK") {
      throw new Error(`scope "reported" is the second chance, a pullback after a report: use it with setup "MA_PULLBACK". For ${setup}, use scope "universe".`);
    }
    const earnings = setup === "PEAD" || setup === "EPISODIC_PIVOT" || scope === "reported";
    const days = args.days ?? (scope === "reported" ? 30 : 7);
    const now = new Date();
    const c = ctx as {
      alpacaCreds?: AlpacaCredentials; watchlist?: string[]; positionTickers?: string[]; exclusionList?: string[];
      sectors?: string[]; marketCapMin?: number | null; marketCapMax?: number | null; analystId?: string; accountId?: string;
    };
    const creds = c.alpacaCreds;
    const watchlist = (c.watchlist ?? []).map((t) => t.toUpperCase());
    const positionTickers = (c.positionTickers ?? []).map((t) => t.toUpperCase());
    const covered = new Set([...watchlist, ...positionTickers]);
    const exclusions = new Set((c.exclusionList ?? []).map((t) => t.toUpperCase()));
    const setupName = getSetup(setup)?.name ?? setup;

    // ── The pool ─────────────────────────────────────────────────────────
    const notes: string[] = [];
    let pool: Array<{ ticker: string; report?: EarningsReport | null }> = [];
    if (earnings) {
      const from = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
      const to = now.toISOString().slice(0, 10);
      const rows = (await fetchCalendarRows({ from, to }).catch(() => [] as EarningsReport[])).filter((r) => r.epsActual != null);
      if (rows.length === 0) notes.push(`No reported earnings ${from} → ${to} (or the calendar was unavailable).`);
      // Before any bar is fetched: a real beat only for the drift screens
      // (the episodic pivot is about the gap, whatever the numbers), one row
      // a company, common stock only, the biggest companies first. Sorting by
      // surprise put a +1,213% preferred and a $0.51 stock at the top
      // (2026-11-18): revenue expected is the calendar's only size.
      const beat = (r: EarningsReport) =>
        r.epsEstimate != null && Math.abs(r.epsEstimate) >= MIN_EPS_ESTIMATE && (r.surprisePct ?? -Infinity) >= PEAD_MIN_SURPRISE_PCT &&
        !(r.revenueActual != null && r.revenueEstimate != null && r.revenueEstimate > 0 && r.revenueActual < r.revenueEstimate);
      const seen = new Set<string>();
      pool = rows
        .filter((r) => /^[A-Z]{1,5}$/.test(r.symbol) && (setup === "EPISODIC_PIVOT" || beat(r)))
        .sort((a, b) => (b.revenueEstimate ?? 0) - (a.revenueEstimate ?? 0) || b.reportDate.localeCompare(a.reportDate))
        .filter((r) => (seen.has(r.symbol) ? false : (seen.add(r.symbol), true)))
        .map((r) => ({ ticker: r.symbol, report: r }));
    } else {
      const [gainers, active] = await Promise.all([
        getAlpacaMovers("gainers", { top: 50, creds }),
        getAlpacaMovers("active", { top: 50, creds }),
      ]);
      if (gainers.error && active.error) notes.push(`Movers unavailable: ${gainers.error}`);
      const seen = new Set<string>();
      for (const m of [...(gainers.data ?? []), ...(active.data ?? [])]) {
        const t = m.symbol.toUpperCase();
        if (seen.has(t)) continue;
        if (m.price != null && m.price < PRICE_FLOOR) continue;
        seen.add(t);
        pool.push({ ticker: t });
      }
      if (setup === "MOMENTUM_FLAG" && scope !== "book") {
        // The honest limit of this pool (DAV-287). Today's movers only
        // contain a leader on the day it happens to move; a stock up 200%
        // over a month that is quiet today cannot appear here. The ranked
        // universe that fixes it is the Signals lane's half of the ticket.
        notes.push(
          "Pool: today's movers, so this finds leaders that are ALSO moving today. A leader resting quietly is not in this pool yet — the ranked universe is still to be built. Screening `scope:\"book\"` covers names you already watch.",
        );
      }
    }

    // ── The fence ────────────────────────────────────────────────────────
    if (scope === "book") {
      const inPool = new Set(pool.map((p) => p.ticker));
      for (const t of covered) if (!inPool.has(t)) pool.push({ ticker: t });
      pool = pool.filter((p) => covered.has(p.ticker));
    } else {
      pool = pool.filter((p) => !covered.has(p.ticker));
    }
    pool = pool.filter((p) => !exclusions.has(p.ticker));
    const cap = earnings ? EARNINGS_POOL_CAP : POOL_CAP;
    const truncated = pool.length > cap;
    pool = pool.slice(0, cap);

    // ── The chart, one call per name ─────────────────────────────────────
    // Finished sessions only: getDailyBars leaves out today's bar until the
    // close pass (16:20 ET), so a reaction is never read mid-day.
    const spy = await getBenchmarkBars("SPY", creds).catch(() => undefined);
    const spyBars = spy ?? null;
    const inputs: ScreenInput[] = await Promise.all(
      pool.map(async (p) => {
        let structure: PriceStructure | null = null;
        let bars: ScreenInput["bars"] = [];
        try {
          const own = await getDailyBars(p.ticker, CHART_SESSIONS, creds, now);
          bars = own.bars;
          structure = computePriceStructure({ bars: own.bars, price: null, spyBars: spy });
        } catch {
          structure = null;
        }
        const closes = bars.map((b) => b.close);
        return {
          ticker: p.ticker,
          structure,
          report: p.report ?? null,
          bars,
          spyBars,
          // The run, from the bars already fetched for the chart — no extra
          // calls. The momentum screen ranks on these (DAV-287); every other
          // screen ignores them.
          trailing: trailingFromCloses(closes, structure?.price ?? null),
        };
      }),
    );

    const screened = scope === "reported" ? screenSecondChance(inputs) : runScreen(setup, inputs);

    // ── The analyst's sectors and size, on the survivors ─────────────────
    // The calendar and the movers carry no sector or market cap: one company
    // profile per survivor, the same check get_stock_data makes.
    const fenced = scope !== "book" && ((c.sectors?.length ?? 0) > 0 || c.marketCapMin != null || c.marketCapMax != null);
    const passed: typeof screened.passed = [];
    const rejected = [...screened.rejected];
    for (const [i, row] of screened.passed.entries()) {
      if (fenced && i < FENCE_CAP) {
        const profile = await getStockProfile(row.ticker).catch(() => null);
        if (!profile?.name) {
          // A preferred share, a fund or a unit has no company profile: NFEGP passed as a +1,213% beat (2026-11-16).
          rejected.push({ ticker: row.ticker, setup: row.setup, reason: "no company profile on record (a preferred share, a fund or a unit), so its size and sector can't be checked" });
          continue;
        }
        // Finnhub's profile gives the market cap in millions, as marketCapitalization (get_stock_data reads it the same way).
        const capM = (profile as unknown as { marketCapitalization?: number } | null)?.marketCapitalization;
        const marketCap = capM != null ? capM * 1e6 : null;
        const check = checkUniverse(
          { ticker: row.ticker, sector: profile?.finnhubIndustry ?? null, marketCap },
          { sectors: c.sectors, marketCapMin: c.marketCapMin ?? null, marketCapMax: c.marketCapMax ?? null, exclusionList: c.exclusionList },
        );
        if (!check.inUniverse) {
          rejected.push({ ticker: row.ticker, setup: row.setup, reason: `outside the analyst's fence: ${check.failedReasons.join("; ")}` });
          continue;
        }
      } else if (fenced) {
        continue;
      }
      passed.push(row);
    }
    const top = passed.slice(0, 15);

    // ── Our history with each, on its row ────────────────────────────────
    const history = new Map<string, string>();
    if (c.analystId) {
      await Promise.all(
        top.map(async (r) => {
          const h = await getTickerHistory({ analystId: c.analystId!, accountId: c.accountId, ticker: r.ticker }).catch(() => null);
          const line = h ? formatTickerHistoryShort(h) : null;
          if (line) history.set(r.ticker, line);
        }),
      );
    }
    const rowText = (r: { ticker: string; screenRow: string }) => (history.has(r.ticker) ? `${r.screenRow}; ours: ${history.get(r.ticker)}` : r.screenRow);

    // ── Rows ─────────────────────────────────────────────────────────────
    const poolName = scope === "book" ? " (your book)" : scope === "reported" ? " that reported in the last " + days + " days, outside your coverage" : " outside your coverage";
    const headline =
      `${setupName}: ${top.length} candidate${top.length === 1 ? "" : "s"} from a pool of ${pool.length}${poolName}` +
      (truncated ? ` (the first ${cap} read; the rest wait)` : "") +
      `.` +
      (notes.length ? ` ${notes.join(" ")}` : "");
    const items: Array<{ kind: "generic"; text: string } | { kind: "ticker"; ticker: string; tag: string; text: string }> = [
      { kind: "generic", text: headline },
      ...top.map((r) => ({ kind: "ticker" as const, ticker: r.ticker, tag: setup, text: rowText(r) })),
    ];
    if (rejected.length) {
      const shown = rejected.slice(0, 12).map((r) => `${r.ticker}: ${r.reason}`);
      items.push({
        kind: "generic",
        text: `Didn't pass (${rejected.length}): ${shown.join(" · ")}${rejected.length > 12 ? ` · and ${rejected.length - 12} more` : ""}`,
      });
    }
    items.push({
      kind: "generic",
      text: `To research one: dispatch_thesis_research(ticker, brief: <why, and the row's numbers>). The writer checks the setup against the chart itself.`,
    });

    return {
      summary: headline,
      data: {
        items,
        setup,
        scope,
        poolSize: pool.length,
        candidates: top.map((r) => ({ ticker: r.ticker, setup: r.setup, screenRow: rowText(r) })),
        rejected,
      },
      sources: [],
    };
  },
});
