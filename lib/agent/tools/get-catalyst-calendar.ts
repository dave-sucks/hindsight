/**
 * get_catalyst_calendar — dated FDA decisions, read from the companies' own
 * filings.
 *
 * The seat that trades dated binaries has never had a list to search: no
 * vendor we hold carries FDA decision dates, and the FDA cannot publish them.
 * The sponsor's 8-K is the primary source, so that is what this reads — see
 * lib/market-data/catalyst-calendar.
 *
 * Renders through the generic ToolUIRenderer: an opening generic row, a ticker
 * row per event, a closing row for what it couldn't reach. NEVER a per-tool
 * renderer — CLAUDE.md is explicit.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { searchCatalystEvents, type CatalystEvent } from "@/lib/market-data/catalyst-calendar";
import { CATALYST_WINDOW_DAYS } from "@/lib/agent/knowledge/setups";
import { getStockProfile } from "@/lib/actions/finnhub.actions";
import { checkUniverse } from "@/lib/agent/universe";

/** Decisions in the next 70 days — as far out as the pre-catalyst setup's window reaches. */
const DEFAULT_WINDOW: [number, number] = [0, CATALYST_WINDOW_DAYS[1]];
/**
 * For a stock we don't cover, the buy window: 21–70 days before the event.
 * Inside 21 days the playbook's watch ends and its buy can't fire, so a new
 * name there can't be bought (roadmap 13.2: the list reached 70 days for a
 * window that closes at 21, and the analyst holds none).
 */
const NEW_NAME_WINDOW: [number, number] = [CATALYST_WINDOW_DAYS[0], CATALYST_WINDOW_DAYS[1]];
/** Events checked against the analyst's size and sectors, one company profile each. */
const FENCE_CAP = 25;

function describe(e: CatalystEvent): string {
  if (e.datePrecision === "month" && e.eventDate) {
    const month = new Date(`${e.eventDate}T00:00:00Z`).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
    return `${e.company} · ${month} (month only — the filing gave no day) · announced ${e.announcedDate}`;
  }
  const when =
    e.daysAway == null
      ? "date unclear"
      : e.daysAway < 0
        ? `${-e.daysAway} days ago`
        : e.daysAway === 0
          ? "today"
          : e.daysAway === 1
            ? "tomorrow"
            : `in ${e.daysAway} days`;
  return `${e.company} · ${e.eventDate} (${when}) · announced ${e.announcedDate}`;
}

export const getCatalystCalendar = defineTool({
  description:
    "Dated FDA decisions, taken from the filings the companies themselves made — the PDUFA date a sponsor announced in its own 8-K, with the sentence it wrote and a link to the document. " +
    `For names you don't cover, defaults to decisions ${CATALYST_WINDOW_DAYS[0]}–${CATALYST_WINDOW_DAYS[1]} days out (the buy window), inside the analyst's size and sectors; for your own, the next ${CATALYST_WINDOW_DAYS[1]} days. Pass \`days\` for a different horizon, or \`from\`/\`to\` for a specific stretch ("the catalysts in June"). ` +
    "`scope: \"universe\"` (default) is names you don't already cover — the discovery set; `\"coverage\"` is your watchlist and holdings; `\"all\"` is both. " +
    `WHAT TO DO WITH A ROW: a dated event ${CATALYST_WINDOW_DAYS[0]}–${CATALYST_WINDOW_DAYS[1]} days out is a WATCH with a catalyst date and a review before it, not a buy today — and never enter the day before. ` +
    "Rank a label expansion, sNDA or supplemental approval ABOVE a first approval: a miss on the incremental kind costs 5–8%, while a first-approval binary on a single-asset company gaps straight through any stop. " +
    "Size at half, and if a 50% gap down would cost more than 0.5% of equity the position is too big. The exit is the event itself, or sell the run-up one to two weeks before it. " +
    "Having a date is not enough on its own — the event has to be the kind this seat trades.",
  schema: z.object({
    scope: z
      .enum(["universe", "coverage", "all"])
      .optional()
      .describe("'universe' (default) = names you don't cover. 'coverage' = your watchlist + holdings. 'all' = everything."),
    days: z
      .number()
      .int()
      .min(1)
      .max(365)
      .optional()
      .describe(`Decisions landing within this many days. Default: ${CATALYST_WINDOW_DAYS[0]}–${CATALYST_WINDOW_DAYS[1]} days out for names you don't cover (the buy window), 0–${CATALYST_WINDOW_DAYS[1]} for your own.`),
    from: z.string().optional().describe("Start of an explicit range, YYYY-MM-DD. Overrides `days`."),
    to: z.string().optional().describe("End of an explicit range, YYYY-MM-DD."),
    announced_within_days: z
      .number()
      .int()
      .min(7)
      .max(365)
      .optional()
      .describe("How far back to look for the announcement. Default 120 — a decision is usually announced months ahead."),
  }),
  ui: "tool-ui" as const,
  groupId: "Researching",

  progressLabel: (args) =>
    args.scope === "coverage" ? "Reading catalyst dates on your book" : "Reading catalyst dates from company filings",

  execute: async (args, ctx) => {
    const scope = args.scope ?? "universe";
    const c = ctx as { analystId?: string; sectors?: string[]; marketCapMin?: number | null; marketCapMax?: number | null; exclusionList?: string[] };
    // A dated decision is a trade only for an analyst with the pre-catalyst
    // playbook (AGIO, a label expansion, was sent to the drift analyst on
    // 2026-11-16 and landed with no playbook). No playbooks chosen = all.
    if (c.analystId) {
      const { prisma } = await import("@/lib/prisma");
      const a = await prisma.agentConfig.findUnique({ where: { id: c.analystId }, select: { name: true, setupIds: true } }).catch(() => null);
      if (a && a.setupIds.length > 0 && !a.setupIds.includes("PRE_CATALYST")) {
        throw new Error(`${a.name} has no pre-catalyst playbook, so a dated FDA decision isn't its trade. Find its stocks with run_screen on its own playbooks.`);
      }
    }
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
      ...(!args.days && !args.from ? { eventWindowDays: scope === "universe" ? NEW_NAME_WINDOW : DEFAULT_WINDOW } : {}),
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

    let events =
      scope === "universe"
        ? res.events.filter((e) => !covered.has(e.ticker.toUpperCase()))
        : res.events;

    // The analyst's size and sectors, on names it doesn't cover: the calendar
    // carries neither, so one company profile each, as run_screen checks.
    const outside: string[] = [];
    const fenced = scope === "universe" && ((c.sectors?.length ?? 0) > 0 || c.marketCapMin != null || c.marketCapMax != null);
    if (fenced) {
      const kept: CatalystEvent[] = [];
      for (const [i, e] of events.entries()) {
        if (i >= FENCE_CAP) break;
        const profile = await getStockProfile(e.ticker).catch(() => null);
        const capM = (profile as unknown as { marketCapitalization?: number } | null)?.marketCapitalization;
        const check = checkUniverse(
          { ticker: e.ticker, sector: profile?.finnhubIndustry ?? null, marketCap: capM != null ? capM * 1e6 : null },
          { sectors: c.sectors, marketCapMin: c.marketCapMin ?? null, marketCapMax: c.marketCapMax ?? null, exclusionList: c.exclusionList },
        );
        if (check.inUniverse) kept.push(e);
        else outside.push(`$${e.ticker} (${check.failedReasons.join("; ")})`);
      }
      events = kept;
    }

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

    const items: Array<{ kind: "generic"; text: string } | { kind: "ticker"; ticker: string; tag: string; text: string }> = [
      { kind: "generic", text: headline },
    ];
    for (const e of events) {
      items.push({ kind: "ticker", ticker: e.ticker, tag: e.kind, text: describe(e) });
    }
    if (outside.length) {
      items.push({ kind: "generic", text: `Outside the analyst's size or sectors (${outside.length}): ${outside.join(" · ")}` });
    }
    if (res.truncated) {
      items.push({
        kind: "generic",
        text: `EDGAR matched ${res.matched} announcements and the newest ${res.read} were read; older ones in the window weren't.`,
      });
    }

    return {
      summary: headline,
      data: { items, scope, count: events.length, events, outside, matched: res.matched, read: res.read, truncated: res.truncated },
      sources: events.slice(0, 8).map((e) => ({
        provider: "SEC EDGAR",
        title: `${e.ticker} — ${e.eventDate}`,
        url: e.url,
      })),
    };
  },
});
