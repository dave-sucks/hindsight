/**
 * web_search — migrated to defineTool().
 *
 * Live Perplexity Sonar search, LIVE_SEARCH_BUDGET searches a run (the
 * same for every run), tracked via a module-level Map keyed by runId.
 *
 * The model reads each result as text: its headline, sentiment, summary and
 * source names (`searchForModel`, docs/plans/TOOLS.md §0 point 6). The links
 * stay on the screen's rows and in `sources`.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { searchSignals } from "@/lib/intelligence/sonar";
import { toSourceRefs, sourceRefsToToolSources } from "@/lib/agent/tool-types";
import type { SignalItem, WebSearchToolData } from "@/lib/agent/tool-types";
import type { ToolResult } from "@/lib/agent/tool-result";

// Per-run search count — keyed by runId to scope budget to the current run.
const liveSearchCounts = new Map<string, number>();
/** Searches per run (a first search on a stock doesn't count against it). */
export const LIVE_SEARCH_BUDGET = 5;
// The stocks whose one news search this run has spent (voice.ts: look it up before a decision note).
const stockSearches = new Map<string, Set<string>>();
/** The reply budget a search asks Sonar for. */
export const SEARCH_REPLY_TOKENS = 4096;

/** A source's name, else its site's: never its link. */
function sourceName(r: { name: string; url: string }): string | null {
  if (r.name.trim()) return r.name.trim();
  try {
    return new URL(r.url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** What the model reads of a search: the summary line, then each result's headline, sentiment, summary and source names. */
export function searchForModel(result: ToolResult<unknown>): unknown {
  if (!result.ok) return result;
  const results = (result.data as { results?: SignalItem[] } | undefined)?.results ?? [];
  if (!results.length) return result.summary;
  const lines = results.map((r, i) => {
    const names = [...new Set(r.sources.map(sourceName).filter((n): n is string => !!n))];
    return `${i + 1}. ${r.headline}${r.sentiment ? ` (${r.sentiment.toLowerCase()})` : ""}\n${r.summary}${names.length ? `\nSources: ${names.join(", ")}` : ""}`;
  });
  return [result.summary, ...lines].join("\n\n");
}

export const webSearch = defineTool({
  description:
    "Searches the web for what is happening now: breaking news, recent developments, or a niche topic.",
  schema: z.object({
    query: z.string().describe("What to search for: name the company or ticker and what you want to know about it."),
    recency: z
      .enum(["hour", "day", "week", "month"])
      .optional()
      .describe("How recent the results should be. Default: day."),
    ticker: z
      .string()
      .optional()
      .describe("The stock, when this is its news search before a decision: one per stock per run, outside the run's search budget."),
  }),
  ui: "tool-ui" as const,
  forModel: searchForModel,

  progressLabel: (args) => {
    const q = args.query.trim();
    const truncated = q.length > 50 ? `${q.slice(0, 50)}…` : q;
    return `Searching the web for "${truncated}"`;
  },

  execute: async ({ query, recency = "day", ticker }, ctx) => {
    // Every run gets the same budget; there is no per-analyst setting.
    const budget = LIVE_SEARCH_BUDGET;
    const count = liveSearchCounts.get(ctx.runId) ?? 0;
    const searched = stockSearches.get(ctx.runId) ?? new Set<string>();
    const stock = ticker?.trim().toUpperCase().replace(/^\$/, "") || null;
    const stockSearch = stock != null && !searched.has(stock);

    if (!stockSearch && count >= budget) {
      return {
        summary: `Live search budget exhausted (${budget}/${budget} used).`,
        data: {
          query,
          resultCount: 0,
          budgetUsed: count,
          budgetMax: budget,
          results: [],
          allowed: false,
        } as WebSearchToolData & { allowed: boolean },
        sources: [],
      };
    }

    // A stock's one news search doesn't spend the run's budget; any other search does.
    if (stockSearch) stockSearches.set(ctx.runId, searched.add(stock));
    else liveSearchCounts.set(ctx.runId, count + 1);
    const newCount = stockSearch ? count : count + 1;

    // Room for the whole reply: at Sonar's default 1,024 tokens the JSON was cut off,
    // failed to parse and came back as no results (IOT, NVDA, SMCI on 2026-10-20).
    let sonarResult: Awaited<ReturnType<typeof searchSignals>>;
    try {
      sonarResult = await searchSignals(query, { recency, model: "sonar", maxTokens: SEARCH_REPLY_TOKENS });
    } catch (err) {
      // A failed search is not "nothing found" (the V write-up, 2026-11-19), and it spends nothing.
      if (stockSearch) searched.delete(stock);
      else liveSearchCounts.set(ctx.runId, count);
      const reason = err instanceof Error && err.message ? err.message : "the search service didn't answer";
      return {
        summary: `The search failed (${reason}), so nothing was checked. Try again (a shorter query helps), or say you couldn't check.`,
        data: { query, failed: true, reason, budgetUsed: count, budgetMax: budget, results: [] },
        sources: [],
      };
    }

    const results: SignalItem[] = sonarResult.signals.map((s) => ({
      headline: s.headline,
      summary: s.summary,
      tickers: s.tickers,
      themes: s.themes,
      sentiment: s.sentiment,
      urgency: s.urgency,
      sources: toSourceRefs(s.sourceNames, s.sourceUrls),
    }));

    return {
      summary: `Found ${results.length} result${results.length !== 1 ? "s" : ""} for "${query.slice(0, 60)}". Budget: ${newCount}/${budget}.`,
      data: {
        query,
        resultCount: results.length,
        budgetUsed: newCount,
        budgetMax: budget,
        results,
        tickers: results
          .filter((r) => r.tickers.length > 0)
          .map((r) => ({ ticker: r.tickers[0], tag: r.sentiment, summary: r.headline })),
      } as WebSearchToolData & { tickers: { ticker: string; tag: string; summary: string }[] },
      sources: sourceRefsToToolSources(results.flatMap((r) => r.sources)),
    };
  },
});
