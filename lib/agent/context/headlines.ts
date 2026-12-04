/**
 * headlines, "headlines on our stocks since the last close": each stock the
 * account holds and watches, with its company headlines since the prior
 * session's close (Finnhub's /company-news, on the plan we hold), newest
 * first, at most HEADLINES_A_STOCK each: the title, the outlet and the time.
 * A desk's overnight wire filtered to the book (expert review 5.8-2): the
 * reader picks which to open and searches those. Data, never advice.
 * Fail-soft: a stock whose news can't be read is named, so a quiet night is
 * never a failed read.
 */
import { priorSessionCloseAt } from "@/lib/market-hours";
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
const cut = (s: string) => (s.length > TITLE_CHARS ? `${s.slice(0, TITLE_CHARS).trimEnd()}…` : s);

/** The headlines under their heading: one stock a line, the stocks with news in the order given (alphabetical). */
export function headlinesText(byStock: ReadonlyMap<string, Headline[]>, since: Date, failed: string[] = []): string {
  const withNews = [...byStock].filter(([, h]) => h.length);
  const lines = [
    "## Headlines on our stocks since the last close",
    `Company news since the close on ${day(since)} (4:00 PM ET), up to ${HEADLINES_A_STOCK} a stock, newest first. A stock with none is left out.`,
    ...(withNews.length
      ? withNews.map(([ticker, h]) => `- ${ticker}: ${h.map((x) => `${cut(x.title)} (${x.source}, ${when(x.at)})`).join(" · ")}`)
      : ["- None of our stocks has a headline since then."]),
  ];
  if (failed.length) lines.push(`The news on ${failed.join(", ")} couldn't be read this run.`);
  return lines.join("\n");
}

interface RawNews {
  headline?: string;
  source?: string;
  datetime?: number;
}

/** A stock's headlines published after `since` and by `now`, newest first, one per title. */
export function pickHeadlines(raw: unknown, since: Date, now: Date): Headline[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return (raw as RawNews[])
    .filter((r) => r.headline?.trim() && typeof r.datetime === "number")
    .map((r) => ({ title: r.headline!.replace(/\s+/g, " ").trim(), source: r.source?.trim() || "unnamed", at: new Date(r.datetime! * 1000) }))
    .filter((h) => h.at > since && h.at <= now)
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .filter((h) => !seen.has(h.title.toLowerCase()) && !!seen.add(h.title.toLowerCase()))
    .slice(0, HEADLINES_A_STOCK);
}

export const headlines: Fact = {
  account: async (run) => {
    const book = await accountTickersOf(run, run.subject);
    if (!book.length) return null;
    const since = priorSessionCloseAt(run.now);
    const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const { finnhub } = await import("@/lib/agent/research-helpers");
    const failed: string[] = [];
    const byStock = new Map<string, Headline[]>();
    await Promise.all(
      book.map(async (ticker) => {
        const res = await finnhub(`/company-news?symbol=${encodeURIComponent(ticker)}&from=${ymd(since)}&to=${ymd(run.now)}`).catch((err) => ({ data: null, error: String(err) }));
        if (res.error) failed.push(ticker);
        byStock.set(ticker, pickHeadlines(res.data, since, run.now));
      }),
    );
    return headlinesText(new Map(book.map((t) => [t, byStock.get(t) ?? []])), since, failed.sort());
  },
};
