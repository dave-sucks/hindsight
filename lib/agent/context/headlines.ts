/**
 * headlines, "headlines on our stocks since the last close": each stock the
 * account holds and watches, with its company headlines since the prior
 * session's close (Finnhub's /company-news, on the plan we hold), newest
 * first, at most HEADLINES_A_STOCK each: the title, the outlet and the time.
 * A desk's overnight wire filtered to the book (expert review 5.8-2): the
 * reader picks which to open and searches those. Data, never advice.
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
export function headlinesText(read: ReadonlyMap<string, Headline[]>, since: Date, failed: string[] = []): string {
  const withNews = [...read].filter(([, h]) => h.length);
  const quiet = read.size - withNews.length;
  const lines = [
    "## Headlines on our stocks since the last close",
    `Company news since the close on ${day(since)} (${clock(since)} ET), up to ${HEADLINES_A_STOCK} a stock, newest first.`,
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

/** A stock's headlines published after `since` and by `now`, newest first, one per title; null when the reply isn't a list (a failed read). */
export function pickHeadlines(raw: unknown, since: Date, now: Date): Headline[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  return (raw as RawNews[])
    .filter((r) => r.headline?.trim() && typeof r.datetime === "number")
    .map((r) => ({ title: r.headline!.replace(/\s+/g, " ").trim(), source: r.source?.trim() || "unnamed", at: new Date(r.datetime! * 1000) }))
    .filter((h) => h.at > since && h.at <= now)
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .filter((h) => !seen.has(h.title.toLowerCase()) && !!seen.add(h.title.toLowerCase()))
    .slice(0, HEADLINES_A_STOCK);
}

/** The whole read's deadline: a stock whose news isn't back by then couldn't be read. */
export const HEADLINES_DEADLINE_MS = 30_000;

export const headlines: Fact = {
  account: async (run) => {
    const book = await accountTickersOf(run, run.subject);
    if (!book.length) return null;
    // The prior session's real close: 1:00 PM on a half day (the market calendar's).
    const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const since = sessionCloseAt(ymd(priorSessionCloseAt(run.now)));
    const { finnhub } = await import("@/lib/agent/research-helpers");
    const read = new Map<string, Headline[]>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, HEADLINES_DEADLINE_MS);
    });
    await Promise.race([
      Promise.all(
        book.map(async (ticker) => {
          const res = await finnhub(`/company-news?symbol=${encodeURIComponent(ticker)}&from=${ymd(since)}&to=${ymd(run.now)}`).catch((err) => ({ data: null, error: String(err) }));
          const picked = res.error ? null : pickHeadlines(res.data, since, run.now);
          if (picked) read.set(ticker, picked);
        }),
      ),
      deadline,
    ]);
    clearTimeout(timer);
    // Snapshot at the deadline: a reply after it is not used.
    const done = new Map(book.filter((t) => read.has(t)).map((t) => [t, read.get(t)!]));
    return headlinesText(done, since, book.filter((t) => !done.has(t)));
  },
};
