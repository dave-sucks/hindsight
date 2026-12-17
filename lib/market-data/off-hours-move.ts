/**
 * How a stock has traded since its last close, while the market is shut: the
 * move a trader reads before the open (gap g-reviewer-premarket).
 *
 * At 9:00 the live price (live-quote.ts) is the last close, on purpose: a
 * trigger never fires on an out-of-hours print. So a stock falling before
 * the open on news showed no move to the Market Reviewer (MU, Dec 7: down
 * 5.9% by 8:59 on a broker's downgrade, its row silent). This is a separate
 * fact, read beside the price and never as it: nothing trades on it.
 *
 * From the consolidated tape's minute bars after the close (after hours,
 * overnight and before the open), starting a minute after the bell: the
 * bell's own minute holds the closing auction (1.7M MU shares on Dec 7),
 * which is the close, not trading after it. The price is the volume-weighted
 * price of the last 30 minutes that traded, so one stray print (SMMT's $19.81
 * at 4:00 AM, Sept 29) can't stand as the move, and the shares traded since
 * the close come with it, so a thin move reads as thin. The last trade
 * comes with it too: the stock's header shows it beside the close, where the
 * owner reads the price as any broker shows it.
 */
import { MARKET_DATA_FEED } from "@/lib/alpaca";
import { fetchAllBarPages, type AlpacaBar } from "@/lib/market-data/alpaca-bar-pages";

export interface OffHoursMove {
  /** The price now against the close, in percent. */
  pct: number;
  /** Shares traded since the close. */
  shares: number;
  /** The close's day, "Fri, Dec 4". */
  since: string;
  /** The last trade since the close (its minute's close) and when, against the close: the price the stock's header shows beside it. */
  last: { price: number; at: string; change: number; changePct: number };
}

/** A stock's last close and its bell, which the move is measured from. */
export interface LastClose {
  close: number;
  /** The bell the close printed at. */
  at: Date;
}

type Bar = Pick<AlpacaBar, "t" | "c" | "v"> & { vw?: number };

/** How far back from the last bar that traded the price is averaged. */
const PRICE_WINDOW_MS = 30 * 60_000;
/** The bell's own minute is the closing auction. */
const AFTER_THE_BELL_MS = 60_000;

const closeDay = (at: Date) => at.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/New_York" });

/** The move in `bars` (one stock's minute bars) since `last`. Null when nothing traded after its bell. Pure. */
export function offHoursMove(bars: readonly Bar[], last: LastClose): OffHoursMove | null {
  if (!(last.close > 0)) return null;
  const from = last.at.getTime() + AFTER_THE_BELL_MS;
  const after = bars
    .map((b) => ({ at: new Date(b.t).getTime(), price: b.vw ?? b.c, c: b.c, v: b.v }))
    .filter((b) => Number.isFinite(b.at) && b.at >= from && b.v > 0 && b.price > 0)
    .sort((a, b) => a.at - b.at);
  if (after.length === 0) return null;
  const end = after[after.length - 1].at;
  const recent = after.filter((b) => b.at > end - PRICE_WINDOW_MS);
  const recentShares = recent.reduce((s, b) => s + b.v, 0);
  const price = recent.reduce((s, b) => s + b.price * b.v, 0) / recentShares;
  const newest = after[after.length - 1];
  return {
    pct: ((price - last.close) / last.close) * 100,
    shares: after.reduce((s, b) => s + b.v, 0),
    since: closeDay(last.at),
    last: {
      price: newest.c,
      at: new Date(newest.at).toISOString(),
      change: Math.round((newest.c - last.close) * 10_000) / 10_000,
      changePct: ((newest.c - last.close) / last.close) * 100,
    },
  };
}

/**
 * Each stock's move since its last close, up to `now`, from one bars request (every page). A stock that hasn't
 * traded since is absent; when Alpaca can't be read, the map is empty and the rows are sent without it.
 */
export async function getOffHoursMoves(closes: ReadonlyMap<string, LastClose>, now: Date = new Date()): Promise<Map<string, OffHoursMove>> {
  const out = new Map<string, OffHoursMove>();
  const keyId = process.env.ALPACA_API_KEY;
  const secretKey = process.env.ALPACA_API_SECRET;
  if (!keyId || !secretKey || closes.size === 0) return out;
  const earliest = Math.min(...[...closes.values()].map((c) => c.at.getTime()));
  try {
    const url =
      `https://data.alpaca.markets/v2/stocks/bars?symbols=${encodeURIComponent([...closes.keys()].join(","))}` +
      `&timeframe=1Min&start=${new Date(earliest + AFTER_THE_BELL_MS).toISOString()}&end=${now.toISOString()}&limit=10000&feed=${MARKET_DATA_FEED}`;
    const pages = await fetchAllBarPages(
      url,
      { headers: { "APCA-API-KEY-ID": keyId, "APCA-API-SECRET-KEY": secretKey }, cache: "no-store", signal: AbortSignal.timeout(15_000) },
      "off-hours-moves",
    );
    if (!pages) return out;
    for (const [symbol, last] of closes) {
      const move = offHoursMove(pages.bySymbol[symbol] ?? [], last);
      if (move) out.set(symbol, move);
    }
  } catch (err) {
    console.warn(`[off-hours-moves] couldn't be read: ${err instanceof Error ? err.message : err}`);
  }
  return out;
}
