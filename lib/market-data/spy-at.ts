/**
 * The S&P's price (SPY) at a past moment. A move that starts from an actual
 * price (a fill, a proposal's price, a watch's first) is set against the S&P
 * from the same minute: from the last close before it, a trade made late on a
 * big day is compared with a day of the market its own price already had.
 *
 * In the session it is the open of the five-minute bar the moment fell in.
 * Outside it, the last close, the price a stock has then too. A day that can't
 * be read falls back to the last close before the moment, logged.
 *
 * A finished day's bars are read once and kept: a past price doesn't change.
 * Today's are read each time.
 */
import { getFiveMinuteBars, type AlpacaCredentials, type FiveMinuteBar } from "@/lib/alpaca";
import { lastCloseAt, type DayBar } from "@/lib/discovery/pick-grades";
import { BENCHMARK } from "@/lib/discovery/pick-grades-load";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { isMarketOpen } from "@/lib/market-hours";

/** SPY's price at a moment; null when nothing is on record for it. */
export type SpyAt = (at: Date) => number | null;

const finished = new Map<string, Promise<FiveMinuteBar[]>>();

function barsOf(day: string, creds?: AlpacaCredentials): Promise<FiveMinuteBar[]> {
  const kept = finished.get(day);
  if (kept) return kept;
  const bars = getFiveMinuteBars(BENCHMARK, day, creds);
  if (day < etDateOf(new Date())) {
    finished.set(day, bars);
    bars.catch(() => finished.delete(day));
  }
  return bars;
}

/** SPY's price at each of these moments, read a day at a time; `closes` are its stored daily bars, for a moment outside the session. */
export async function loadSpyAt(moments: readonly Date[], closes: readonly DayBar[], creds?: AlpacaCredentials): Promise<SpyAt> {
  const days = [...new Set(moments.filter((at) => isMarketOpen(at)).map((at) => etDateOf(at)))];
  const byDay = new Map<string, FiveMinuteBar[]>();
  await Promise.all(
    days.map(async (day) => {
      try {
        byDay.set(day, await barsOf(day, creds));
      } catch (err) {
        console.warn(`[spy-at] ${day}: SPY's five-minute bars couldn't be read, so its last close stands in: ${err instanceof Error ? err.message : err}`);
      }
    }),
  );
  return (at) => {
    const bar = isMarketOpen(at) ? byDay.get(etDateOf(at))?.filter((b) => b.at <= at.getTime()).at(-1) : undefined;
    return bar?.open ?? lastCloseAt(closes, at)?.close ?? null;
  };
}
