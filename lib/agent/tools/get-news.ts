/**
 * get_news — the headlines on stocks since a time: each stock's company news
 * (Finnhub's /company-news, on the plan we hold), filed under the stocks a
 * title names, newest first, with the outlet and the time. The one read of it
 * is `readNews` and the one writer of its text is `headlinesText`
 * (lib/agent/context/headlines.ts), which the Market Reviewer's headlines
 * block prints too. A feed that couldn't be read is named, never a quiet night.
 * It reads titles only: a story's text is the web search's.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import type { TableRow, ToolUIItem } from "@/lib/agent/tool-result";
import { HEADLINES_A_STOCK, headlinesText, lastCloseBefore, readNews } from "@/lib/agent/context/headlines";
import { etInstant } from "@/lib/market-data/intraday-window";
import { said } from "@/lib/agent/tools/get-trades";

/** The most stocks one read names. */
export const NEWS_STOCKS = 30;

const schema = z.object({
  tickers: z.array(z.string()).max(NEWS_STOCKS).optional().describe('The stocks to read, e.g. ["MU", "PANW"]. Any stock, ours or not.'),
  ours: z.boolean().optional().describe("True for every stock we hold and watch, instead of naming them."),
  since: z
    .string()
    .optional()
    .describe("Published after this time: a New York date, YYYY-MM-DD (from its midnight), or a date and time with its offset, e.g. 2026-12-14T16:00:00-05:00. Left out: since the last close."),
  limit: z.number().int().min(1).max(10).optional().describe(`Headlines a stock, newest first, 1 to 10: by default ${HEADLINES_A_STOCK}.`),
});

/** `since` as an instant: a New York date is its midnight; anything else must carry its offset. Null when it is neither. */
function instantOf(since: string): Date | null {
  const t = since.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return etInstant(t, 0);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(t)) return null;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d;
}

const clock = (d: Date) => d.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).replace(",", "");

export const getNews = defineTool({
  description:
    "Headlines on stocks since a time, from Finnhub's company news: name the stocks (`tickers`) or take every stock we hold and watch (`ours`), " +
    "and `since` (a New York date or a time with its offset; left out, since the last close). Each stock comes with the headlines whose title names its company, " +
    `newest first, up to ${HEADLINES_A_STOCK} (\`limit\`: up to 10), each with its outlet and time. A stock whose news couldn't be read is named as unread, never as quiet. ` +
    "Titles only: to read a story, search the web.",
  schema,
  ui: "tool-ui" as const,
  groupId: "Reading",
  progressLabel: (args) => (args.ours ? "Reading the news on our stocks" : `Reading the news on ${(args.tickers ?? []).join(", ")}`),

  // The model reads the text; the screen keeps a row a headline.
  forModel: (result) => (result.ok ? result.summary : result),

  execute: async (args, ctx) => {
    const now = new Date();
    const since = args.since ? instantOf(args.since) : lastCloseBefore(now);
    if (!since) return said(`"${args.since}" is not a time. Give a New York date, YYYY-MM-DD, or a date and time with its offset, like 2026-12-14T16:00:00-05:00.`);
    if (since >= now) return said("That time is not past yet: give a time before now.");

    let tickers = [...new Set((args.tickers ?? []).map((t) => t.trim().toUpperCase()).filter(Boolean))];
    if (args.ours) {
      if (!ctx.accountId) return said("No account in scope: name the stocks in `tickers`.");
      const { accountStocks } = await import("@/lib/agent/context/rows");
      tickers = (await accountStocks({ accountId: ctx.accountId, environment: ctx.runEnvironment ?? "PAPER" })).tickers;
      if (!tickers.length) return said("We hold and watch no stocks yet.");
    }
    if (!tickers.length) return said("Name the stocks in `tickers`, or pass `ours` for every stock we hold and watch.");

    const limit = args.limit ?? HEADLINES_A_STOCK;
    const { filed, failed } = await readNews(tickers, since, now, limit);
    const rows: TableRow[] = [...filed].flatMap(([ticker, hs]) => hs.map((h) => ({ ticker, cells: [h.title, h.source, clock(h.at)] })));
    const items: ToolUIItem[] = rows.length
      ? [{ kind: "table", columns: ["Headline", "Source", "When"], rows }]
      : [{ kind: "generic", text: `No headlines since ${clock(since)} ET.` }];
    if (failed.length) items.push({ kind: "generic", text: `The news on ${failed.join(", ")} couldn't be read.` });
    return { summary: headlinesText(filed, since, failed, "reply", limit), data: { items }, sources: [] };
  },
});
