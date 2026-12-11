/**
 * get_catalyst_calendar — dated FDA decisions, read from the companies' own
 * filings.
 *
 * The seat that trades dated binaries has never had a list to search: no
 * vendor we hold carries FDA decision dates, and the FDA cannot publish them.
 * The sponsor's 8-K is the primary source, so that is what this reads — see
 * lib/market-data/catalyst-calendar.
 *
 * Renders through the generic ToolUIRenderer: an opening generic row, the
 * events as the run page's one table (a row each, the stock first), a closing
 * row for what it couldn't reach. The model reads the same rows as lines.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { searchCatalystEvents, type CatalystEvent } from "@/lib/market-data/catalyst-calendar";
import { itemsText } from "@/lib/agent/reply-lines";
import type { ToolUIItem } from "@/lib/agent/tool-result";

/** The tool's own default: decisions in the next 100 days, past the longest buying window any playbook reads today. */
const DEFAULT_WINDOW: [number, number] = [0, 100];

/** How far the event is, in words: the month alone when the filing gave no day. */
function whenOf(e: CatalystEvent): string {
  if (e.datePrecision === "month") return "month only, the filing gave no day";
  if (e.daysAway == null) return "date unclear";
  if (e.daysAway < 0) return `${-e.daysAway} days ago`;
  if (e.daysAway === 0) return "today";
  return e.daysAway === 1 ? "tomorrow" : `in ${e.daysAway} days`;
}

/** The event's date as the filing gave it: a day, or a month. */
function dateOf(e: CatalystEvent): string {
  if (!e.eventDate) return "\u2014";
  if (e.datePrecision !== "month") return e.eventDate;
  return new Date(`${e.eventDate}T00:00:00Z`).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** The events as the run page's one table: a row each, the stock first. */
export function eventsTable(events: readonly CatalystEvent[]) {
  return {
    kind: "table" as const,
    columns: ["Event", "Date", "When", "Company", "Announced"],
    rows: events.map((e) => ({ ticker: e.ticker, cells: [e.kind, dateOf(e), whenOf(e), e.company, e.announcedDate] })),
  };
}

export const getCatalystCalendar = defineTool({
  description:
    "Dated FDA decisions, taken from the companies' own filings: the decision date a sponsor announced in its 8-K, with the sentence it wrote and a link to the document. " +
    "Defaults to decisions landing in the next 100 days; pass `days` for another horizon, or `from`/`to` for a stretch (\"the catalysts in June\"). " +
    "It leaves out what no filing dated: advisory committee meetings, and trial readouts a company gave only a season for.",
  schema: z.object({
    scope: z
      .enum(["universe", "coverage", "all"])
      .optional()
      .describe("'universe' (the default): the stocks we don't hold or watch. 'coverage': only the stocks we hold or watch. 'all': both."),
    days: z
      .number()
      .int()
      .min(1)
      .max(365)
      .optional()
      .describe("Decisions landing within this many days. Default 100."),
    from: z.string().optional().describe("Start of an explicit range, YYYY-MM-DD. Overrides `days`."),
    to: z.string().optional().describe("End of an explicit range, YYYY-MM-DD."),
    announced_within_days: z
      .number()
      .int()
      .min(7)
      .max(365)
      .optional()
      .describe("How far back to look for the announcement. Default 120: a decision is usually announced months ahead."),
  }),
  ui: "tool-ui" as const,
  // The model reads the reply's rows or its sentence, never the raw data (lib/agent/reply-lines.ts).
  forModel: itemsText,
  groupId: "Researching",

  progressLabel: (args) =>
    args.scope === "coverage" ? "Reading catalyst dates on your book" : "Reading catalyst dates from company filings",

  execute: async (args, ctx) => {
    const scope = args.scope ?? "universe";
    const covered = new Set(
      [
        ...((ctx as { watchlist?: string[] }).watchlist ?? []),
        ...((ctx as { positionTickers?: string[] }).positionTickers ?? []),
      ].map((t) => t.toUpperCase()),
    );

    const res = await searchCatalystEvents({
      now: new Date(),
      ...(args.from || args.to ? { from: args.from, to: args.to } : {}),
      ...(args.days && !args.from ? { eventWindowDays: [0, args.days] as [number, number] } : {}),
      ...(!args.days && !args.from ? { eventWindowDays: DEFAULT_WINDOW } : {}),
      ...(args.announced_within_days ? { announcedWithinDays: args.announced_within_days } : {}),
      // A fence of your own names is a cheaper read than the whole market.
      ...(scope === "coverage" && covered.size ? { tickers: [...covered] } : {}),
    });

    if (res.error) {
      return {
        summary: `Catalyst dates unavailable — ${res.error}. This is not "nothing scheduled".`,
        data: { items: [{ kind: "generic" as const, text: `Catalyst dates unavailable: ${res.error}` }], events: [], error: res.error },
        sources: [],
      };
    }

    const events =
      scope === "universe"
        ? res.events.filter((e) => !covered.has(e.ticker.toUpperCase()))
        : res.events;

    const fence =
      scope === "universe"
        ? covered.size
          ? `outside your ${covered.size} covered name(s)`
          : "whole market"
        : scope === "coverage"
          ? "your watchlist and holdings"
          : "whole market";

    const headline =
      events.length === 0
        ? `No FDA decisions announced for this window (${fence}).`
        : `${events.length} dated FDA decision${events.length === 1 ? "" : "s"} (${fence}), read from each company's own filing.`;

    const items: ToolUIItem[] = [{ kind: "generic", text: headline }, ...(events.length ? [eventsTable(events)] : [])];
    if (res.truncated) {
      items.push({
        kind: "generic",
        text: `EDGAR matched ${res.matched} announcements and the newest ${res.read} were read; older ones in the window weren't.`,
      });
    }

    return {
      summary: headline,
      data: { items, scope, count: events.length, events, matched: res.matched, read: res.read, truncated: res.truncated },
      sources: events.slice(0, 8).map((e) => ({
        provider: "SEC EDGAR",
        title: `${e.ticker} — ${e.eventDate}`,
        url: e.url,
      })),
    };
  },
});
