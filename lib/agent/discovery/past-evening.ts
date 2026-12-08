/**
 * The past-evening test (expert review 5.9-11): a discovery agent run on an
 * evening already gone, seeing only what was known that evening, so what it
 * picks can be graded against what happened next. Run by
 * scripts/discovery-past-evening.ts; nothing here runs in production.
 *
 * Its reads are stand-ins cut to that evening, each under its real tool's
 * name: the screen reads the table rebuilt as of that close
 * (screenRowsAsOf, lib/market-data/screen-table.ts); one stock's data is its
 * table row, its last 20 sessions and its reports through that day; the
 * calendar is the stored reports around that day; a web search sees only
 * pages published in the two weeks to that evening. The analyst, its
 * playbooks and its book are read as they are today.
 */
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { searchSignals } from "@/lib/intelligence/sonar";
import { screenStocksOver } from "@/lib/agent/tools/screen-stocks";
import type { ScreenStock } from "@/lib/discovery/stock-screen";
import type { DailyBar } from "@/lib/market-data/price-structure";
import type { ToolContext } from "@/lib/agent/tool-context";

/** A day `n` calendar days from `date`, "YYYY-MM-DD". */
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** 6:30 PM in New York on that day: the hour its schedule line runs (standard time, the season the test covers). */
export const eveningOf = (date: string) => new Date(`${date}T23:30:00Z`);

type ReportLine = { symbol: string; reportDate: string; hour: string | null; epsActual: number | null; epsEstimate: number | null; revenueActual: number | null; revenueEstimate: number | null };

const pct = (a: number | null, e: number | null) => (a != null && e != null && e !== 0 ? `${(((a - e) / Math.abs(e)) * 100).toFixed(1)}%` : "n/a");
const reportText = (r: ReportLine) =>
  r.epsActual == null
    ? `${r.reportDate}${r.hour ? ` ${r.hour}` : ""}: EPS est ${r.epsEstimate ?? "n/a"}`
    : `${r.reportDate}${r.hour ? ` ${r.hour}` : ""}: EPS ${r.epsActual} vs ${r.epsEstimate ?? "n/a"} est (${pct(r.epsActual, r.epsEstimate)}), revenue ${r.revenueActual ?? "n/a"} vs ${r.revenueEstimate ?? "n/a"} (${pct(r.revenueActual, r.revenueEstimate)})`;

/** One stock as of that evening: its table row, its last 20 sessions and its reports through that day. Pure, for the stand-in and its test. */
export function stockAsOfText(ticker: string, row: ScreenStock | undefined, bars: DailyBar[], reports: ReportLine[], date: string): string {
  if (!row) return `$${ticker} has no row in the table on the evening of ${date}: it didn't trade that day or isn't listed.`;
  const nums = Object.entries(row.values)
    .filter(([, v]) => v != null)
    .map(([k, v]) => `${k} ${v}`)
    .join(", ");
  const days = bars.slice(-20).map((b) => `${b.date} O ${b.open} H ${b.high} L ${b.low} C ${b.close} V ${Math.round(b.volume).toLocaleString("en-US")}`);
  const done = reports.filter((r) => r.reportDate <= date && r.epsActual != null).sort((a, b) => b.reportDate.localeCompare(a.reportDate)).slice(0, 4);
  return [
    `$${ticker} as of the ${date} close: $${row.close}, market cap ${row.marketCap != null ? `$${(row.marketCap / 1e9).toFixed(1)}B` : "n/a"}, ${row.sector ?? "no GICS sector"}.`,
    `Its numbers: ${nums}.`,
    `The last 20 sessions:\n${days.join("\n")}`,
    `Its reports through ${date}:\n${done.length ? done.map(reportText).join("\n") : "none stored"}`,
  ].join("\n\n");
}

/** The stand-ins for one past evening, under their real tools' names. */
export function pastEveningTools(ctx: ToolContext, date: string, table: ScreenStock[]): ToolSet {
  const byTicker = new Map(table.map((s) => [s.ticker, s]));
  const reportsOf = (where: object) =>
    prisma.reportResult.findMany({ where, orderBy: [{ reportDate: "asc" }, { symbol: "asc" }] }) as Promise<ReportLine[]>;
  return {
    screen_stocks: screenStocksOver({ table: async () => table, today: () => date })(ctx as never),
    get_stock_data: tool({
      description: `One stock as of the evening of ${date}: its price and every number the screen holds for it, its last 20 sessions, and its reports through that day.`,
      inputSchema: z.object({ ticker: z.string() }),
      execute: async ({ ticker }) => {
        const t = ticker.toUpperCase();
        const [bars, reports] = await Promise.all([
          prisma.dailyPrice.findMany({ where: { ticker: t, date: { lte: date } }, orderBy: { date: "desc" }, take: 20 }),
          reportsOf({ symbol: t }),
        ]);
        return stockAsOfText(t, byTicker.get(t), bars.reverse(), reports, date);
      },
    }),
    get_earnings_calendar: tool({
      description: `The earnings calendar as of the evening of ${date}. window "reported": who reported in the last N days, with results; "upcoming" (default): who reports in the next N days. scope "universe": the ones we don't hold or watch; "coverage" (default): only the ones we do; "all": every company.`,
      inputSchema: z.object({
        window: z.enum(["reported", "upcoming"]).optional(),
        days: z.number().int().min(1).max(30).optional(),
        scope: z.enum(["universe", "coverage", "all"]).optional(),
      }),
      execute: async ({ window = "upcoming", days = 7, scope = "coverage" }) => {
        const range = window === "reported" ? { gt: addDays(date, -days), lte: date } : { gt: date, lte: addDays(date, days) };
        const covered = new Set([...(ctx.watchlist ?? []), ...(ctx.positionTickers ?? [])].map((t) => t.toUpperCase()));
        const inScope = (t: string) => (scope === "all" ? true : scope === "coverage" ? covered.has(t) : !covered.has(t));
        const rows = (await reportsOf({ reportDate: range })).filter((r) => byTicker.has(r.symbol) && inScope(r.symbol));
        const shown = rows.map((r) => `$${r.symbol} ${window === "reported" ? reportText(r) : `${r.reportDate}${r.hour ? ` ${r.hour}` : ""}`}`);
        return `${rows.length} ${window === "reported" ? `reported in the ${days} days to ${date}` : `report in the ${days} days after ${date}`}:\n${shown.slice(0, 60).join("\n")}${rows.length > 60 ? `\n…and ${rows.length - 60} more` : ""}`;
      },
    }),
    web_search: tool({
      description: `Search the web as of the evening of ${date}: only pages published in the two weeks to that evening.`,
      inputSchema: z.object({ query: z.string() }),
      execute: async ({ query }) => {
        const out = await searchSignals(query, { between: { after: addDays(date, -14), before: addDays(date, 1) }, model: "sonar", maxTokens: 1024 });
        return out.signals.length ? out.signals.map((s) => `${s.headline}: ${s.summary}`).join("\n\n") : "Nothing found in that window.";
      },
    }),
  } as unknown as ToolSet;
}
