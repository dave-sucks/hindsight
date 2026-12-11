/**
 * A stock passed on or dropped (PASSED, RETIRED) as get_theses gives it at a
 * line's depth (docs/plans/TOOLS.md §2): the day it was passed or dropped and
 * why, that day's close, and the move since against the S&P. Pure, so the
 * live tool and the replay of a case (lib/agent/yardstick/frozen-reads.ts)
 * write the same line from the same facts.
 *
 * Every move since is from the last close the pass could have known
 * (`lastCloseAt`, lib/discovery/pick-grades.ts) to the price now: the live
 * price in the session, the last close after the bell (`priceNowOf`), the
 * same math as a proposal's line (lib/agent/proposal-line.ts).
 */
import { lastCloseAt, moveSince, type DayBar } from "@/lib/discovery/pick-grades";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { firstSentence } from "@/lib/portfolio/snapshot";
import type { PriceNow } from "@/lib/agent/proposal-line";

/** What a passed or dropped stock's line is written from. */
export interface PassedFacts {
  thesisId: string;
  ticker: string;
  status: "PASSED" | "RETIRED";
  /** Why it was retired: SOLD, REPLACED, DROPPED (INVALIDATED reads as dropped); null for a pass, or when not kept. */
  retiredReason: string | null;
  /** When it was passed on or dropped (ISO). */
  on: string;
  /** Its reason, as written (the close's reason, else the pass's Activity line). */
  why: string | null;
  analyst: string | null;
  /** The last close the pass could have known. */
  closeThen: { date: string; close: number } | null;
  now: PriceNow | null;
  /** The S&P (SPY) since, a fraction. */
  spSince: number | null;
}

/**
 * When a stock was passed on or dropped: its status change's Activity line, the
 * one date the live read and the replay both have. A row with no such line (from
 * before they were kept) reads its closedAt, else its last update.
 */
export function endedOn(x: { changedAt?: Date | null; closedAt?: Date | null; updatedAt: Date }): Date {
  return x.changedAt ?? x.closedAt ?? x.updatedAt;
}

/** Its prices, from the stored daily bars of the stock and of SPY and the prices now. */
export function passedPrices(on: Date, bars: readonly DayBar[], spy: readonly DayBar[], now: PriceNow | null, spyNow: number | null): Pick<PassedFacts, "closeThen" | "now" | "spSince"> {
  const then = lastCloseAt(bars, on);
  return { closeThen: then ? { date: then.date, close: then.close } : null, now, spSince: moveSince(spy, on, spyNow) };
}

const money = (n: number) => `$${n.toFixed(2)}`;
const signed = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}%`;
/** "Dec 8", a New York date or an instant. */
const day = (v: string) =>
  (/^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00Z`) : new Date(etDateOf(v) + "T12:00:00Z")).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** What happened to it, a word. */
function ended(p: Pick<PassedFacts, "status" | "retiredReason">): string {
  if (p.status === "PASSED") return "passed";
  switch (p.retiredReason) {
    case "SOLD":
      return "sold";
    case "REPLACED":
      return "replaced";
    default:
      return "dropped";
  }
}

/** One stock, one line: "ZS · passed Nov 12 at $212.40, Nov 11's close · Tech Leaders · Its reason. · now $230.00, +8.3% since; S&P +1.2% · id …". */
export function passedLine(p: PassedFacts): string {
  const then = p.closeThen;
  const at = then ? ` at ${money(then.close)}, ${day(then.date)}'s close` : "";
  const now = p.now
    ? `${p.now.close ? `${money(p.now.price)} at ${day(p.now.close)}'s close` : `now ${money(p.now.price)}`}${then && then.close > 0 ? `, ${signed(p.now.price / then.close - 1)} since` : ""}`
    : "no price now";
  const sp = `S&P ${p.spSince != null ? signed(p.spSince) : "not priced"}`;
  const why = firstSentence(p.why);
  return [p.ticker, `${ended(p)} ${day(p.on)}${at}`, p.analyst ?? null, why ? `"${why}"` : "no reason kept", `${now}; ${sp}`, `id ${p.thesisId}`].filter(Boolean).join(" · ");
}

/** The lines' heading: how many, newest first, and how many more the limit left out. */
export function passedHeader(shown: number, more: number): string {
  if (shown === 0) return "No stock passed on or dropped matches those filters.";
  return `${shown} stock${shown === 1 ? "" : "s"} passed on or dropped, newest first: the day and why, that day's close, the move since and the S&P since.${more > 0 ? ` ${more} more: narrow with since, tickers or analyst.` : ""}`;
}

/**
 * The same stocks as the run page's one table (components/ai-elements/tool-progress.tsx): the stock first, then
 * what happened and when, the prices and moves, the analyst and why last. The words are `passedLine`'s.
 */
export function passedTable(lines: readonly PassedFacts[]): { columns: string[]; align: number[]; rows: { ticker: string; cells: Array<string | { text: string; tone?: "pos" | "neg" }> }[] } {
  const move = (x: number | null) => (x == null ? "—" : x === 0 ? signed(x) : { text: signed(x), tone: x > 0 ? ("pos" as const) : ("neg" as const) });
  return {
    columns: ["Ended", "Close then", "Price", "Since", "S&P since", "Analyst", "Why"],
    align: [1, 2, 3, 4],
    rows: lines.map((p) => {
      const then = p.closeThen;
      return {
        ticker: p.ticker,
        cells: [
          `${ended(p)} ${day(p.on)}`,
          then ? `${money(then.close)}, ${day(then.date)}` : "—",
          p.now ? `${money(p.now.price)}${p.now.close ? `, ${day(p.now.close)}'s close` : ""}` : "—",
          move(p.now && then && then.close > 0 ? p.now.price / then.close - 1 : null),
          move(p.spSince),
          p.analyst ?? "—",
          firstSentence(p.why) ?? "no reason kept",
        ],
      };
    }),
  };
}
