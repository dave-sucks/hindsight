/**
 * get_news: the headlines on stocks since a time, from Alpaca's news, which files each story under its stock. Newest
 * first, with the site it ran on and the time. A read that fails says so, so it never looks like a quiet night.
 * Titles only: a story's text is the web search's. The Market Reviewer, the trigger run and the morning run read it
 * before their model starts (their records' calls); the News tab on a stock reads the same stories (readNews).
 */
import { isTradingDay, priorSessionCloseAt, sessionCloseAt } from "@/lib/market-hours";
import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import type { TableRow, ToolUIItem } from "@/lib/agent/tool-result";
import { etInstant } from "@/lib/market-data/intraday-window";
import { said } from "@/lib/agent/tools/get-trades";
import { companyNames, isAnothers } from "@/lib/agent/discovery/company-names";

/** The headlines shown per stock: the newest. */
export const HEADLINES_A_STOCK = 3;
/** A headline longer than this is cut. */
const TITLE_CHARS = 160;
const DAY_MS = 86_400_000;

export interface Headline {
  title: string;
  /** What it says, in a sentence or two. */
  summary: string;
  source: string;
  url: string;
  /** When it was published. */
  at: Date;
}

const day = (d: Date) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/New_York" }).replace(",", "");
const clock = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
/** When a story ran: its weekday and time, with the date once it is over six days old and the weekday alone could be read as this week's. */
const when = (d: Date, now: Date) =>
  now.getTime() - d.getTime() > 6 * DAY_MS ? `${day(d)} ${clock(d)}` : d.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).replace(",", "");
const cut = (s: string) => (s.length > TITLE_CHARS ? `${s.slice(0, TITLE_CHARS).trimEnd()}…` : s);
const stocks = (n: number) => `${n} ${n === 1 ? "stock" : "stocks"}`;

/**
 * The headlines under their heading: a line for each stock that had news (in the order given), then one line for the
 * count with none. A failed read (null) is always said as failed, never as a quiet night.
 */
export function headlinesText(read: ReadonlyMap<string, Pick<Headline, "title" | "source" | "at">[]> | null, since: Date, now: Date, limit = HEADLINES_A_STOCK): string {
  if (!read) return "The news on our stocks couldn't be read this run.";
  const withNews = [...read].filter(([, h]) => h.length);
  const quiet = read.size - withNews.length;
  return [
    `News since ${day(since)} (${clock(since)} ET), up to ${limit} a stock, newest first.`,
    ...withNews.map(([ticker, h]) => `- ${ticker}: ${h.map((x) => `${cut(x.title)} (${x.source}, ${when(x.at, now)})`).join(" · ")}`),
    ...(quiet ? [withNews.length ? `${stocks(quiet)} more had none.` : `None of the ${stocks(quiet)} read had a headline since then.`] : []),
  ].join("\n");
}

/** The New York date of an instant, YYYY-MM-DD: the day a feed is asked from. */
const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/** Where a read starts when `since` is left out: the close before the last closed session, so the news ahead of its open is in. */
export function defaultSince(now: Date): Date {
  // Until today's bell the last closed session is yesterday's, so it is one close further back.
  const stillTrading = isTradingDay(now) && now < sessionCloseAt(ymd(now));
  return sessionCloseAt(ymd(priorSessionCloseAt(stillTrading ? priorSessionCloseAt(now) : now)));
}

/** Where a story ran: its link's site ("prnewswire.com"), since Alpaca names one gatherer for all of them. */
function outlet(story: { url: string; source: string }): string {
  try {
    return new URL(story.url).hostname.replace(/^www\./, "");
  } catch {
    return story.source;
  }
}

/** The one read of company news: each stock's stories since `since` (Alpaca files each under its stock; another company's under the same ticker is left out, `isAnothers`), newest first, up to `limit`. Null when they couldn't be read. */
export async function readNews(tickers: string[], since: Date, now: Date, limit = HEADLINES_A_STOCK): Promise<Map<string, Headline[]> | null> {
  const { getStories } = await import("@/lib/alpaca");
  const [stories, names] = await Promise.all([
    getStories(tickers, since, now).catch((err) => {
      console.warn("[news]", err instanceof Error ? err.message : err);
      return null;
    }),
    companyNames(tickers),
  ]);
  if (!stories) return null;
  const read = new Map<string, Headline[]>(tickers.map((t) => [t, []]));
  for (const s of stories) {
    for (const t of s.symbols) {
      const mine = read.get(t);
      if (mine && mine.length < limit && !isAnothers(t, names.get(t), `${s.headline}\n${s.summary}`)) mine.push({ title: s.headline.replace(/\s+/g, " ").trim(), summary: s.summary, source: outlet(s), url: s.url, at: new Date(s.created_at) });
    }
  }
  return read;
}

/** The most stocks one read names. */
export const NEWS_STOCKS = 30;

const schema = z.object({
  tickers: z.array(z.string()).max(NEWS_STOCKS).optional().describe('The stocks to read, e.g. ["MU", "PANW"]. Any stock, ours or not.'),
  ours: z.boolean().optional().describe("True for every stock we hold and watch, instead of naming them."),
  situation: z.array(z.string()).optional().describe("Our stocks in any of these situations, by the name a get_stocks row gives, instead of naming them."),
  since: z
    .string()
    .optional()
    .describe("Published after this time: a New York date, YYYY-MM-DD (from its midnight), a date and time with its offset, e.g. 2026-12-14T16:00:00-05:00, or days back from now, e.g. 7d. Left out: since the close before the last session."),
  limit: z.number().int().min(1).max(10).optional().describe(`Headlines a stock, newest first, 1 to 10: by default ${HEADLINES_A_STOCK}.`),
});

/** `since` as an instant: a New York date is its midnight, "7d" is seven days before now; anything else must carry its offset. Null when it is none of them. */
function instantOf(since: string, now: Date): Date | null {
  const t = since.trim();
  const back = /^(\d{1,3})d$/i.exec(t);
  if (back) return new Date(now.getTime() - Number(back[1]) * DAY_MS);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return etInstant(t, 0);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(t)) return null;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const getNews = defineTool({
  description:
    "Headlines on stocks since a time, from Alpaca's news: name the stocks (`tickers`), or take every stock we hold and watch (`ours`) or the ones in a situation (`situation`), " +
    "and `since` (a New York date, a time with its offset, or days back; left out, since the close before the last session). Each stock comes with its headlines, " +
    `newest first, up to ${HEADLINES_A_STOCK} (\`limit\`: up to 10), each with its outlet and time. News that couldn't be read is said as unread, never as quiet. ` +
    "Titles only: to read a story, search the web.",
  schema,
  ui: "tool-ui" as const,
  groupId: "Reading",
  progressLabel: (args) => (args.ours ? "Reading the news on our stocks" : args.situation?.length ? "Reading the news on our stocks in a situation" : `Reading the news on ${(args.tickers ?? []).join(", ")}`),

  // The model reads the text; the screen keeps a row a headline.
  forModel: (result) => (result.ok ? result.summary : result),

  execute: async (args, ctx) => {
    const now = new Date();
    const since = args.since ? instantOf(args.since, now) : defaultSince(now);
    if (!since) return said(`"${args.since}" is not a time. Give a New York date, YYYY-MM-DD, a date and time with its offset, like 2026-12-14T16:00:00-05:00, or days back, like 7d.`);
    if (since >= now) return said("That time is not past yet: give a time before now.");

    let tickers = [...new Set((args.tickers ?? []).map((t) => t.trim().toUpperCase()).filter(Boolean))];
    if (args.ours) {
      if (!ctx.accountId) return said("No account in scope: name the stocks in `tickers`.");
      const { accountStocks } = await import("@/lib/agent/account-stocks");
      tickers = (await accountStocks({ accountId: ctx.accountId, environment: ctx.runEnvironment ?? "PAPER" })).tickers;
      if (!tickers.length) return said("We hold and watch no stocks yet.");
    } else if (args.situation?.length) {
      // The stocks get_stocks lists in them, by its own read: the run's analyst's, or every analyst's when the run has none.
      const { readOurStocks } = await import("@/lib/agent/tools/our-stocks");
      const read = await readOurStocks({ situation: args.situation, detail: "line" }, ctx);
      tickers = [...new Set(("stocks" in read.data ? (read.data.stocks?.rows ?? []) : []).map((r) => r.ticker))];
      if (!tickers.length) return said(read.summary);
    }
    if (!tickers.length) return said("Name the stocks in `tickers`, pass `ours` for every stock we hold and watch, or `situation` for the ones in a situation.");

    const limit = args.limit ?? HEADLINES_A_STOCK;
    const read = await readNews(tickers, since, now, limit);
    if (!read) return said(headlinesText(null, since, now));
    const rows: TableRow[] = [...read].flatMap(([ticker, hs]) => hs.map((h) => ({ ticker, cells: [h.title, h.source, when(h.at, now)] })));
    const items: ToolUIItem[] = rows.length
      ? [{ kind: "table", columns: ["Headline", "Source", "When"], rows }]
      : [{ kind: "generic", text: `No headlines since ${when(since, now)} ET.` }];
    return { summary: headlinesText(read, since, now, limit), data: { items }, sources: [] };
  },
});
