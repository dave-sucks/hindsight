/**
 * get_news: the headlines on stocks since a time. Each stock's company news (Finnhub's /company-news, on the plan
 * we hold) is read and pooled, and a story is filed under each of our stocks its title names, as a wire desk files
 * a story by who it is about (gap g-reviewer-headlines): a feed carries roundups and other companies' news that
 * only mention the stock ("Natera Short Interest Climbs" under ABBV, Dec 3), and a story on one of ours can come in
 * another's feed ("Salesforce (CRM) Beats Q3" under IOT). Newest first, with the outlet and the time. Fail-soft: a
 * stock whose news can't be read (an error, a reply that isn't a list, or no reply by the 30-second deadline) is
 * named as unread, so a failed read never looks like a quiet night. Titles only: a story's text is the web search's.
 * The Market Reviewer, the trigger run and the morning run read it before their model starts (their records' calls).
 */
import { isTradingDay, priorSessionCloseAt, sessionCloseAt } from "@/lib/market-hours";
import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import type { TableRow, ToolUIItem } from "@/lib/agent/tool-result";
import { etInstant } from "@/lib/market-data/intraday-window";
import { said } from "@/lib/agent/tools/get-trades";

/** The headlines shown per stock: the newest. */
export const HEADLINES_A_STOCK = 3;
/** A headline longer than this is cut. */
const TITLE_CHARS = 160;
const DAY_MS = 86_400_000;

export interface Headline {
  title: string;
  source: string;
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
 * The headlines under their heading: a line for each stock that had news (in
 * the order given), then one line for the count with none, then
 * the ones that couldn't be read. A failed read is always said as failed,
 * never as a quiet night.
 */
export function headlinesText(read: ReadonlyMap<string, Headline[]>, since: Date, now: Date, failed: string[] = [], limit = HEADLINES_A_STOCK): string {
  const withNews = [...read].filter(([, h]) => h.length);
  const quiet = read.size - withNews.length;
  const lines = [
    `News since ${day(since)} (${clock(since)} ET) whose title names the company, up to ${limit} a stock, newest first.`,
    ...withNews.map(([ticker, h]) => `- ${ticker}: ${h.map((x) => `${cut(x.title)} (${x.source}, ${when(x.at, now)})`).join(" · ")}`),
  ];
  if (quiet) lines.push(withNews.length ? `${stocks(quiet)} more had none.` : `None of the ${stocks(quiet)} read had a headline since then.`);
  if (failed.length) {
    lines.push(
      read.size
        ? `The news on ${failed.join(", ")} couldn't be read this run.`
        : `The news on our stocks couldn't be read this run: none of the ${stocks(failed.length)} came back.`,
    );
  }
  return lines.join("\n");
}

interface RawNews {
  headline?: string;
  source?: string;
  datetime?: number;
}

/** A feed's headlines published after `since` and by `now`; null when the reply isn't a list (a failed read). */
export function feedHeadlines(raw: unknown, since: Date, now: Date): Headline[] | null {
  if (!Array.isArray(raw)) return null;
  return (raw as RawNews[])
    .filter((r) => r.headline?.trim() && typeof r.datetime === "number")
    .map((r) => ({ title: r.headline!.replace(/\s+/g, " ").trim(), source: r.source?.trim() || "unnamed", at: new Date(r.datetime! * 1000) }))
    .filter((h) => h.at > since && h.at <= now);
}

/** A company's legal ending, left off its name: "Salesforce, Inc." is Salesforce. */
const LEGAL = /[,.]?\s+(?:inc|incorporated|corp|corporation|co|company|companies|plc|n\.?v|b\.?v|s\.?a|ag|ltd|limited|holdings?|group|and)\.?$/i;
/**
 * Words a title uses for something other than a company: a name whose first word is one of these is matched whole
 * only, such a word is never a name's short word ("Materials" in "Applied Materials Is Up 31%" is not MP Materials),
 * and a name that is one of them alone ("Nasdaq") is matched only in its own stock's feed.
 */
const COMMON = new Set(["general", "american", "united", "international", "national", "global", "first", "angel", "nasdaq", "dow", "new", "advanced", "applied", "digital", "materials"]);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * How a title names one of our stocks, with `ownFeed` true for a story from that stock's own feed:
 * - its company name without the legal ending ("Palo Alto Networks"), or its first word of four letters or more, or
 *   of three with a digit ("Palo", "Lilly" for Eli Lilly, "Vernova" for GE Vernova, "A10" for A10 Networks), unless
 *   the name starts with a common word ("General Dynamics") or that word is one ("MP Materials");
 * - a name written as the company writes it, capital first ("Visa", not "student visa"; "Workday", not "a
 *   four-hour workday"), in any case after that ("PALO ALTO");
 * - a name that is itself a common word ("Nasdaq") only in its own feed, so its own stories count and an index's
 *   don't;
 * - its ticker as a word in capitals ("PANW"; one of one or two letters only as "(MU)", "$MU", "NYSE:MU", "MU Stock"
 *   or "MU Shares", since "MA" and "V" are also words).
 * Known misses, left as is: a story that names a company only by its people or products ("Jensen Huang" for
 * Nvidia, ELAHERE for AbbVie); a passing mention ("Outruns Visa & AmEx"), which does name it; and another company
 * that shares a word with one of ours, capital and all ("Constellation Brands" for Constellation Energy, "Lilly
 * Pulitzer", "Palo Alto" the city).
 */
export function namesIt(ticker: string, companyName: string | null): (title: string, ownFeed?: boolean) => boolean {
  const t = ticker.toUpperCase();
  let name = (companyName ?? "").trim().replace(/^the\s+/i, "");
  for (let i = 0; i < 3 && LEGAL.test(name); i++) name = name.replace(LEGAL, "").trim();
  const words = name.split(/\s+/).filter(Boolean);
  const common = (w: string | undefined) => COMMON.has((w ?? "").toLowerCase().replace(/\W/g, ""));
  const short = words.find((w) => w.replace(/\W/g, "").length >= 4 || /^[A-Z](?=.*\d)\w{2}$/.test(w));
  const ordinary = words.length === 1 && common(words[0]);
  const names = [name, short && !common(words[0]) && !common(short) ? short : null].filter((x): x is string => !!x && x.length >= 3);
  const byName = names.map((n) => ({ re: new RegExp(`(?<![\\w-])${escape(n)}(?![\\w-])`, "gi"), first: n[0] }));
  // Capital first, unless the company writes its name lower-case first ("eBay").
  const written = (m: string, first: string) => m[0] === first || m[0] !== m[0].toLowerCase();
  const T = escape(t);
  const byTicker =
    t.length >= 3
      ? new RegExp(`(?<![\\w-])\\$?${T}(?![\\w-])`)
      : new RegExp(`\\(${T}\\)|\\$${T}(?![\\w-])|:${T}(?![\\w-])|(?<![\\w$:(-])${T} (?:Stock|Shares)(?![\\w-])`);
  return (title, ownFeed = false) =>
    byTicker.test(title) || ((!ordinary || ownFeed) && byName.some(({ re, first }) => [...title.matchAll(re)].some((m) => written(m[0], first))));
}

/** Each stock's saved company name, for namesIt. A name that can't be read leaves the stock to its ticker. */
export async function companyNames(tickers: string[]): Promise<Map<string, string>> {
  const { prisma } = await import("@/lib/prisma");
  const rows = await Promise.resolve()
    .then(() => prisma.stockInfo.findMany({ where: { ticker: { in: tickers } }, select: { ticker: true, companyName: true } }))
    .catch(() => [] as { ticker: string; companyName: string }[]);
  return new Map(rows.map((r) => [r.ticker.toUpperCase(), r.companyName] as const));
}

/**
 * Each of our stocks' headlines from every feed read: the stories whose title names it (namesIt, told which came in
 * its own feed), newest first, one per title, at most HEADLINES_A_STOCK. A stock whose own feed was read and that
 * no title names has none.
 */
export function fileHeadlines(feeds: ReadonlyMap<string, Headline[]>, names: ReadonlyMap<string, string | null>, book: string[], limit = HEADLINES_A_STOCK): Map<string, Headline[]> {
  const pool = [...feeds].flatMap(([feed, hs]) => hs.map((h) => ({ h, feed }))).sort((a, b) => b.h.at.getTime() - a.h.at.getTime());
  const out = new Map<string, Headline[]>();
  for (const ticker of book) {
    const named = namesIt(ticker, names.get(ticker) ?? null);
    const seen = new Set<string>();
    const mine = pool
      .filter(({ h, feed }) => named(h.title, feed === ticker) && !seen.has(h.title.toLowerCase()) && !!seen.add(h.title.toLowerCase()))
      .map(({ h }) => h)
      .slice(0, limit);
    if (feeds.has(ticker) || mine.length) out.set(ticker, mine);
  }
  return out;
}

/** The whole read's deadline: a stock whose news isn't back by then couldn't be read. */
export const HEADLINES_DEADLINE_MS = 30_000;

/** The New York date of an instant, YYYY-MM-DD: the day a feed is asked from. */
const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/** Where a read starts when `since` is left out: the close before the last closed session, so the news ahead of its open is in. */
export function defaultSince(now: Date): Date {
  // Until today's bell the last closed session is yesterday's, so it is one close further back.
  const stillTrading = isTradingDay(now) && now < sessionCloseAt(ymd(now));
  return sessionCloseAt(ymd(priorSessionCloseAt(stillTrading ? priorSessionCloseAt(now) : now)));
}

/**
 * The one read of company news: each stock's feed since `since` (Finnhub), filed by the company a title names,
 * and the stocks whose feed couldn't be read. Both the Market Reviewer's block and get_news call it.
 */
export async function readNews(tickers: string[], since: Date, now: Date, limit = HEADLINES_A_STOCK): Promise<{ filed: Map<string, Headline[]>; failed: string[] }> {
  const { finnhub } = await import("@/lib/agent/research-helpers");
  const names = await companyNames(tickers);
  const read = new Map<string, Headline[]>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, HEADLINES_DEADLINE_MS);
  });
  await Promise.race([
    Promise.all(
      tickers.map(async (ticker) => {
        const res = await finnhub(`/company-news?symbol=${encodeURIComponent(ticker)}&from=${ymd(since)}&to=${ymd(now)}`).catch((err) => ({ data: null, error: String(err) }));
        const picked = res.error ? null : feedHeadlines(res.data, since, now);
        if (picked) read.set(ticker, picked);
      }),
    ),
    deadline,
  ]);
  clearTimeout(timer);
  // Snapshot at the deadline: a reply after it is not used.
  const done = new Map(tickers.filter((t) => read.has(t)).map((t) => [t, read.get(t)!]));
  return { filed: fileHeadlines(done, names, tickers, limit), failed: tickers.filter((t) => !done.has(t)) };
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
    "Headlines on stocks since a time, from Finnhub's company news: name the stocks (`tickers`), or take every stock we hold and watch (`ours`) or the ones in a situation (`situation`), " +
    "and `since` (a New York date, a time with its offset, or days back; left out, since the close before the last session). Each stock comes with the headlines whose title names its company, " +
    `newest first, up to ${HEADLINES_A_STOCK} (\`limit\`: up to 10), each with its outlet and time. A stock whose news couldn't be read is named as unread, never as quiet. ` +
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
    const { filed, failed } = await readNews(tickers, since, now, limit);
    const rows: TableRow[] = [...filed].flatMap(([ticker, hs]) => hs.map((h) => ({ ticker, cells: [h.title, h.source, when(h.at, now)] })));
    const items: ToolUIItem[] = rows.length
      ? [{ kind: "table", columns: ["Headline", "Source", "When"], rows }]
      : [{ kind: "generic", text: `No headlines since ${when(since, now)} ET.` }];
    if (failed.length) items.push({ kind: "generic", text: `The news on ${failed.join(", ")} couldn't be read.` });
    return { summary: headlinesText(filed, since, now, failed, limit), data: { items }, sources: [] };
  },
});
