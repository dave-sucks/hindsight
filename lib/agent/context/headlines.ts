/**
 * headlines, "headlines on our stocks since the last close": each stock the
 * account holds and watches, with the headlines since the prior session's
 * close that name it in their title, newest first, at most HEADLINES_A_STOCK
 * each: the title, the outlet and the time. A desk's overnight wire filtered
 * to the book (expert review 5.8-2): the reader picks which to open and
 * searches those. Data, never advice.
 *
 * Every stock's feed (Finnhub's /company-news, on the plan we hold) is read
 * and pooled, and a story is filed under each of our stocks its title names,
 * as a wire desk files a story by who it is about (gap g-reviewer-headlines):
 * a feed carries roundups and other companies' news that only mention the
 * stock ("Natera Short Interest Climbs" under ABBV, Dec 3), and a story on
 * one of ours can come in another's feed ("Salesforce (CRM) Beats Q3" under
 * IOT; "Burry Plans To Bet Against PANW and CRWD" under ZTS, Dec 1).
 * Fail-soft: a stock whose news can't be read (an error, a reply that isn't a
 * list, or no reply by the 30-second deadline) is named as unread, so a failed
 * read never looks like a quiet night.
 */
import { priorSessionCloseAt, sessionCloseAt } from "@/lib/market-hours";
import type { Fact } from "./fact";
import { accountTickersOf } from "./rows";

/** The headlines shown per stock: the newest. */
export const HEADLINES_A_STOCK = 3;
/** A headline longer than this is cut. */
const TITLE_CHARS = 160;

export interface Headline {
  title: string;
  source: string;
  /** When it was published. */
  at: Date;
}

const when = (d: Date) =>
  d.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).replace(",", "");
const day = (d: Date) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/New_York" }).replace(",", "");
const clock = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
const cut = (s: string) => (s.length > TITLE_CHARS ? `${s.slice(0, TITLE_CHARS).trimEnd()}…` : s);
const stocks = (n: number) => `${n} ${n === 1 ? "stock" : "stocks"}`;

/**
 * The headlines under their heading: a line for each stock that had news (in
 * the order given, alphabetical), then one line for the count with none, then
 * the ones that couldn't be read. A failed read is always said as failed,
 * never as a quiet night.
 */
export function headlinesText(read: ReadonlyMap<string, Headline[]>, since: Date, failed: string[] = [], as: "block" | "reply" = "block", limit = HEADLINES_A_STOCK): string {
  const withNews = [...read].filter(([, h]) => h.length);
  const quiet = read.size - withNews.length;
  const lines = [
    ...(as === "block" ? ["## Headlines on our stocks since the last close"] : []),
    `News since ${as === "block" ? "the close on " : ""}${day(since)} (${clock(since)} ET) whose title names the company, up to ${limit} a stock, newest first.`,
    ...withNews.map(([ticker, h]) => `- ${ticker}: ${h.map((x) => `${cut(x.title)} (${x.source}, ${when(x.at)})`).join(" · ")}`),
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
 * - its company name without the legal ending ("Palo Alto Networks"), or its first word of four letters or more
 *   ("Palo", "Lilly" for Eli Lilly, "Vernova" for GE Vernova), unless the name starts with a common word ("General
 *   Dynamics") or that word is one ("MP Materials");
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
  const short = words.find((w) => w.replace(/\W/g, "").length >= 4);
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

/** The prior session's real close, 1:00 PM on a half day (the market calendar's): where the morning's read starts. */
export const lastCloseBefore = (now: Date) => sessionCloseAt(ymd(priorSessionCloseAt(now)));

/**
 * The one read of company news: each stock's feed since `since` (Finnhub), filed by the company a title names,
 * and the stocks whose feed couldn't be read. Both the Market Reviewer's block and get_news call it.
 */
export async function readNews(tickers: string[], since: Date, now: Date, limit = HEADLINES_A_STOCK): Promise<{ filed: Map<string, Headline[]>; failed: string[] }> {
  const { finnhub } = await import("@/lib/agent/research-helpers");
  const { prisma } = await import("@/lib/prisma");
  // A name that can't be read leaves the stock to its ticker.
  const rows = await Promise.resolve()
    .then(() => prisma.stockInfo.findMany({ where: { ticker: { in: tickers } }, select: { ticker: true, companyName: true } }))
    .catch(() => [] as { ticker: string; companyName: string }[]);
  const names = new Map(rows.map((r) => [r.ticker.toUpperCase(), r.companyName] as const));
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

export const headlines: Fact = {
  account: async (run) => {
    const book = await accountTickersOf(run, run.subject);
    if (!book.length) return null;
    const since = lastCloseBefore(run.now);
    const { filed, failed } = await readNews(book, since, run.now);
    return headlinesText(filed, since, failed);
  },
};
