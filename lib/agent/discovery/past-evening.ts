/**
 * The past-evening test (expert review 5.9-11): a discovery agent run on an
 * evening already gone, seeing only what was known that evening, so what it
 * picks can be graded against what happened next. Run by
 * scripts/discovery-past-evening.ts; nothing here runs in production.
 *
 * Its reads are stand-ins cut to that evening, each under its real tool's
 * name: get_stocks reads the table rebuilt as of that close
 * (screenRowsAsOf, lib/market-data/screen-table.ts), with no live price or
 * movers, and a stock read in full is its table row, its last 20 sessions and
 * its reports through that day; a web search sees only
 * pages published by that evening, over its recency (a day by default),
 * through Perplexity's date filter: the model's own search, every agent's
 * since ER-132, can't be held to a past day, so the test keeps its own
 * search under the same name (lib/agent/model.ts `toolsByName` gives a
 * toolset's own `web_search` first); the SEC's filings are those filed by that day, and a filing
 * filed after it is not read. The analyst, its playbooks and its book are read as they
 * are today. Each stand-in has its real tool's description and inputs and
 * answers in its envelope (ToolResult), so the agent is sent what it is sent
 * on a real evening; only the answers are cut to that day.
 */
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { searchSignals } from "@/lib/intelligence/sonar";
import { getStocksOver, oursOn } from "@/lib/agent/tools/get-stocks";
import { snapshotsFromStoredYear, type MarketFacts } from "@/lib/agent/stock-table-load";
import { secFilingsOver, type SecFilingsSource } from "@/lib/agent/tools/get-sec-filings";
import { searchFilings } from "@/lib/market-data/sec-filings";
import { readFilingText } from "@/lib/market-data/filing-text";
import type { ScreenStock } from "@/lib/discovery/stock-screen";
import type { DailyBar } from "@/lib/market-data/price-structure";
import type { ToolContext } from "@/lib/agent/tool-context";
import type { ToolResult } from "@/lib/agent/tool-result";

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

/** How far back a web search reads for each of the real tool's recencies (its default is a day). */
const RECENCY_DAYS: Record<string, number> = { hour: 1, day: 1, week: 7, month: 30 };

/**
 * The SEC as of that evening: the search's window ends on it, a filing dated
 * after it is left out, and one is read only if it was filed by then (EDGAR
 * dates a filing made after 5:30 PM ET the next business day).
 */
export function secFilingsAsOf(date: string, live: Pick<SecFilingsSource, "search" | "read"> = { search: searchFilings, read: readFilingText }): SecFilingsSource {
  return {
    now: () => eveningOf(date),
    search: async (q) => {
      const res = await live.search(q);
      return { ...res, filings: res.filings.filter((f) => f.filedDate <= date) };
    },
    read: async (q) => {
      const r = await live.read(q);
      if (!r.ok) return r;
      const filed = r.filing.filedDate;
      if (filed && filed <= date) return r;
      return {
        ok: false,
        error: filed
          ? `It was filed ${filed}, after the evening of ${date}, so it wasn't known yet.`
          : `EDGAR gives no filing date for it, so it can't be shown to have been filed by the evening of ${date}.`,
      };
    },
  };
}

/** The stand-ins for one past evening, under their real tools' names, in place of `real`'s: one for each of these the run has. */
export function pastEveningTools(ctx: ToolContext, date: string, table: ScreenStock[], real: ToolSet): ToolSet {
  const byTicker = new Map(table.map((s) => [s.ticker, s]));
  const reportsOf = (where: object) =>
    prisma.reportResult.findMany({ where, orderBy: [{ reportDate: "asc" }, { symbol: "asc" }] }) as Promise<ReportLine[]>;
  const standIns: Record<string, () => unknown> = {
    get_stocks: () =>
      getStocksOver({
        table: async (tickers) => (tickers?.length ? table.filter((s) => tickers.includes(s.ticker)) : table),
        today: () => date,
        // That evening, after the close.
        now: () => new Date(`${date}T22:00:00Z`),
        ours: oursOn,
        // As of that evening: the close and its day's move from its screen row, the snapshot from its stored year through that day,
        // and the report date the screen table had; no live quote, no listing of its own day.
        market: async (tickers) => {
          const snaps = await snapshotsFromStoredYear(tickers, date);
          return new Map(
            tickers.map((t) => {
              const row = byTicker.get(t);
              const change = row?.values.changePct;
              const next = row?.values.nextReportDate;
              const facts: MarketFacts = {
                price: row?.close ?? null,
                priceAt: null,
                dayPct: typeof change === "number" ? change : null,
                dayVolume: null,
                snap: snaps.get(t) ?? null,
                marketCap: row?.marketCap ?? null,
                industry: null,
                ...(typeof next === "string" ? { report: next } : {}),
              };
              return [t, facts] as const;
            }),
          );
        },
        // Row and full alike: what was known that evening (its sessions and reports); the research reads are today's, not that evening's.
        deep: async (tickers) => {
          const texts = await Promise.all(
            tickers.map(async (t) => {
              const [bars, reports] = await Promise.all([
                prisma.dailyPrice.findMany({ where: { ticker: t, date: { lte: date } }, orderBy: { date: "desc" }, take: 20 }),
                reportsOf({ symbol: t }),
              ]);
              return stockAsOfText(t, byTicker.get(t), bars.reverse(), reports, date);
            }),
          );
          return `${texts.join("\n\n")}\n\nAs of a past evening: no Wall Street ratings or targets, no P/E.`;
        },
      })(ctx as never),
    get_sec_filings: () => secFilingsOver(secFilingsAsOf(date))(ctx as never),
  };
  const search = tool({
    description: "Searches the web for what is happening now: breaking news, recent developments, or a niche topic.",
    inputSchema: z.object({
      query: z.string().describe("What to search for: name the company or ticker and what you want to know about it."),
      recency: z.enum(["hour", "day", "week", "month"]).optional().describe("How recent the results should be. Default: day."),
    }),
    execute: async ({ query, recency = "day" }): Promise<ToolResult> => {
      const back = RECENCY_DAYS[recency] ?? 1;
      const out = await searchSignals(query, { between: { after: addDays(date, -back), before: addDays(date, 1) }, model: "sonar", maxTokens: 1024 });
      const text = out.signals.length ? out.signals.map((s) => `${s.headline}: ${s.summary}`).join("\n\n") : `Nothing found in the ${back === 1 ? "day" : `${back} days`} to ${date}.`;
      return { ok: true, ui: "tool-ui", summary: text, data: { items: [{ kind: "generic", text }] }, sources: [] };
    },
  });
  return { ...Object.fromEntries(Object.entries(standIns).filter(([name]) => name in real).map(([name, make]) => [name, make()])), web_search: search } as ToolSet;
}
