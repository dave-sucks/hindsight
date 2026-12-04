/**
 * market-numbers.ts — the market's numbers, written by code: the S&P 500 and
 * the Nasdaq 100 (SPY, QQQ), the regime sizing uses (SPY against its 50- and
 * 200-day, lib/agent/regime.ts), how SPY has traded since its lowest close of
 * the last 20 sessions, the 11 sector funds best to worst on the day and over
 * 3 months against the S&P, how many are over their 50-day, VIXY's move (a fund of VIX futures: no plan we
 * hold serves the VIX index), and the book's stocks reporting in the next 14
 * days. get_market_context, every agent's Market and portfolio block and the
 * Market Reviewer's first message read these numbers, so none of them can
 * disagree. Numbers only, no view (expert review 2.3: the since-low and
 * breadth lines are the facts a trader reads a turn and a broad market from).
 * Pure: the loader is load-market-numbers.ts.
 */
import type { LiveQuoteResult } from "@/lib/market-data/live-quote";
import { readPrice, type PriceReading } from "@/lib/market-data/quote-age";
import { sma } from "@/lib/market-data/price-structure";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import { computeRegime, regimeLine, type RegimeReading } from "@/lib/agent/regime";
import { EARNINGS_LOOKAHEAD_DAYS, type EarningsReport } from "@/lib/agent/triggers/earnings";

export const INDEXES = [
  { symbol: "SPY", name: "S&P 500" },
  { symbol: "QQQ", name: "Nasdaq 100" },
] as const;
/** The 11 S&P sector funds, each with the word the text gives it. */
export const SECTORS: Record<string, string> = {
  XLK: "tech", XLF: "financials", XLV: "health care", XLY: "discretionary", XLP: "staples", XLE: "energy",
  XLI: "industrials", XLB: "materials", XLRE: "real estate", XLU: "utilities", XLC: "communications",
};
/** Every symbol priced, in the one quotes call. */
export const MARKET_SYMBOLS = [...INDEXES.map((i) => i.symbol), ...Object.keys(SECTORS), "VIXY"];
/** The funds the 06:30 chart snapshot keeps for the market numbers (SPY for the regime and its low, the sector funds for breadth): never a stock of ours. */
export const MARKET_FUNDS: readonly string[] = ["SPY", ...Object.keys(SECTORS)];
/** The sessions SPY's low is looked for in. */
export const LOW_LOOKBACK_SESSIONS = 20;

export interface IndexNumbers {
  symbol: string;
  name: string;
  price: number | null;
  /** The day's move; null when the prior close is unknown (never a made-up zero). */
  changePct: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  /** How old the price is (quote-age.ts). */
  reading: PriceReading;
}

export interface MarketNumbers {
  indexes: IndexNumbers[];
  regime: RegimeReading | null;
  /** The close the regime reads (YYYY-MM-DD), from the 06:30 snapshot. */
  regimeAsOf: string | null;
  /** Sector funds that were priced, best to worst. */
  sectors: { symbol: string; changePct: number }[];
  vixy: { price: number; changePct: number | null } | null;
  /** How SPY has traded since its lowest close of the last 20 sessions; null when its snapshot has no dates or volumes yet. */
  sinceLow: SinceLow | null;
  /** The sector funds over and under their 50-day, from the 06:30 snapshot; null when none was read. */
  breadth: Breadth | null;
  /** The sector funds over 3 months against the S&P, best to worst, from the 06:30 snapshot (expert review gap g-group-strength); null when none was read. */
  sectors3m?: SectorsOver3M | null;
  /** Held and watched stocks reporting in the next 14 days, soonest first; null when the calendar couldn't be read; absent when no book was asked. */
  reporting?: { ticker: string; held: boolean; date: string; hour: string | null }[] | null;
  /** Why a symbol has no price, in the vendor's words. */
  errors: string[];
}

/** SPY since its lowest close of the last LOW_LOOKBACK_SESSIONS sessions, all as of the snapshot's last close. */
export interface SinceLow {
  low: { date: string; close: number };
  /** The last close the snapshot holds. */
  last: { date: string; close: number };
  /** Sessions from the low to the last close; 0 when the last close is the low. */
  sessions: number;
  movePct: number;
  /** The low's own day when it is the last close, else the best day since: its move and its volume against the 20 sessions before it. */
  day: { date: string; changePct: number; volumeRatio: number | null } | null;
  /** The 20-day average now, which side the last close is on, how many closes in a row on that side, and the last close on that side before the run (null when not in the sessions read). */
  sma20: { value: number; above: boolean; run: number; runStart: string; before: string | null; read: number } | null;
  high52w: number;
}

/** Each sector fund's 3-month return minus SPY's, in percentage points, best to worst. */
export interface SectorsOver3M {
  asOf: string;
  funds: { symbol: string; vsSpy: number }[];
}

/** The sector funds ranked over 3 months against the S&P, from their snapshots. Null when none was read. */
export function sectorsOver3MOf(funds: Map<string, IndicatorSnapshot> | null | undefined): SectorsOver3M | null {
  if (!funds) return null;
  let asOf = "";
  const ranked: { symbol: string; vsSpy: number }[] = [];
  for (const symbol of Object.keys(SECTORS)) {
    const s = funds.get(symbol);
    const v = s?.rsVsSpy?.["3M"];
    if (!s || v == null) continue;
    ranked.push({ symbol, vsSpy: v });
    if (s.asOf > asOf) asOf = s.asOf;
  }
  return ranked.length ? { asOf, funds: ranked.sort((a, b) => b.vsSpy - a.vsSpy) } : null;
}

export interface Breadth {
  asOf: string;
  over: string[];
  under: string[];
}

const pctOf = (a: number, b: number) => ((a - b) / b) * 100;

/** How SPY has traded since its low, from its snapshot's dated closes and volumes. Null on a snapshot written before it kept them. */
export function sinceLowOf(spy: IndicatorSnapshot | null): SinceLow | null {
  const { closes, dates, volumes } = spy ?? {};
  if (!spy || !closes || !dates || !volumes || closes.length < LOW_LOOKBACK_SESSIONS + 1 || dates.length !== closes.length || volumes.length !== closes.length) return null;
  const last = closes.length - 1;
  let lowAt = last;
  for (let k = last; k > last - LOW_LOOKBACK_SESSIONS; k--) if (closes[k] < closes[lowAt]) lowAt = k;
  const volumeRatio = (k: number) => {
    const avg = k >= 20 ? sma(volumes.slice(k - 20, k), 20) : null;
    return avg ? Math.round((volumes[k] / avg) * 10) / 10 : null;
  };
  const dayAt = (k: number) => ({ date: dates[k], changePct: pctOf(closes[k], closes[k - 1]), volumeRatio: volumeRatio(k) });
  let day: SinceLow["day"] = lowAt === last ? dayAt(last) : null;
  for (let k = lowAt + 1; k <= last; k++) if (!day || pctOf(closes[k], closes[k - 1]) > day.changePct) day = dayAt(k);

  // The 20-day average at each close the snapshot can compute it for.
  const avgAt = (k: number) => (k >= 19 ? sma(closes.slice(k - 19, k + 1), 20) : null);
  const now20 = avgAt(last);
  let sma20: SinceLow["sma20"] = null;
  if (now20 != null) {
    const side = (k: number) => closes[k] > (avgAt(k) as number);
    const above = side(last);
    let k = last;
    while (k - 1 >= 19 && side(k - 1) === above) k--;
    const runStart = k;
    let before: string | null = null;
    for (let j = runStart - 2; j >= 19; j--) {
      if (side(j) === above) {
        before = dates[j];
        break;
      }
    }
    sma20 = { value: now20, above, run: last - runStart + 1, runStart: dates[runStart], before, read: last - 19 + 1 };
  }
  return {
    low: { date: dates[lowAt], close: closes[lowAt] },
    last: { date: dates[last], close: closes[last] },
    sessions: last - lowAt,
    movePct: pctOf(closes[last], closes[lowAt]),
    day,
    sma20,
    high52w: spy.high52w,
  };
}

/** The sector funds over and under their 50-day, from their snapshots. Null when none was read. */
export function breadthOf(funds: Map<string, IndicatorSnapshot> | null | undefined): Breadth | null {
  if (!funds) return null;
  const over: string[] = [];
  const under: string[] = [];
  let asOf = "";
  for (const symbol of Object.keys(SECTORS)) {
    const s = funds.get(symbol);
    const close = s?.closes[s.closes.length - 1];
    const s50 = s?.sma[50];
    if (!s || close == null || s50 == null) continue;
    (close > s50 ? over : under).push(symbol);
    if (s.asOf > asOf) asOf = s.asOf;
  }
  return over.length + under.length ? { asOf, over, under } : null;
}

export function buildMarketNumbers(i: {
  now: Date;
  quotes: Record<string, LiveQuoteResult>;
  spy: IndicatorSnapshot | null;
  /** The sector funds' 06:30 snapshots, by symbol; null or absent when they couldn't be read. */
  funds?: Map<string, IndicatorSnapshot> | null;
  /** The calendar's next report per stock; null when it couldn't be read. */
  upcoming?: Map<string, EarningsReport> | null;
  book?: { held: string[]; watched: string[] } | null;
}): MarketNumbers {
  const errors: string[] = [];
  const quoteOf = (symbol: string) => {
    const r = i.quotes[symbol];
    if (!r?.quote && r?.error) errors.push(r.error);
    return r?.quote && r.quote.c > 0 ? r.quote : null;
  };
  const indexes = INDEXES.map(({ symbol, name }) => {
    const q = quoteOf(symbol);
    return {
      symbol,
      name,
      price: q?.c ?? null,
      changePct: q?.dp ?? null,
      dayHigh: q ? q.h ?? q.c : null,
      dayLow: q ? q.l ?? q.c : null,
      reading: readPrice({ ticker: symbol, quote: q, quoteError: i.quotes[symbol]?.error, now: i.now }),
    };
  });
  const sectors = Object.keys(SECTORS)
    .map((symbol) => ({ symbol, changePct: quoteOf(symbol)?.dp ?? null }))
    .filter((s): s is { symbol: string; changePct: number } => s.changePct != null)
    .sort((a, b) => b.changePct - a.changePct);
  // Its day's move tracks fear; its price does not measure it (the fund bleeds value rolling futures).
  const v = quoteOf("VIXY");
  const vixy = v ? { price: v.c, changePct: v.dp ?? null } : null;

  const { book, upcoming } = i;
  const reporting = !book
    ? undefined
    : !upcoming
      ? null
      : [...new Set([...book.held, ...book.watched])]
          .flatMap((t) => (upcoming.has(t) ? [{ ticker: t, held: book.held.includes(t), date: upcoming.get(t)!.reportDate, hour: upcoming.get(t)!.hour }] : []))
          .sort((a, b) => a.date.localeCompare(b.date) || a.ticker.localeCompare(b.ticker));
  return {
    indexes,
    regime: computeRegime(i.spy),
    regimeAsOf: i.spy?.asOf ?? null,
    sinceLow: sinceLowOf(i.spy),
    sectors,
    breadth: breadthOf(i.funds),
    sectors3m: sectorsOver3MOf(i.funds),
    vixy,
    reporting,
    errors,
  };
}

const pct = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(2)}%`;
const dayOf = (ymd: string, weekday: "long" | "short") =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { weekday, month: "short", day: "numeric", timeZone: "UTC" });
/** "Thursday's close, Nov 12" for a day YYYY-MM-DD. */
const closeOf = (ymd: string) => {
  const [weekday, date] = dayOf(ymd, "long").split(", ");
  return `${weekday}'s close, ${date}`;
};
const etDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
/** How old an index's price is, in words: live, not current in the session, or which close. */
const whenOf = ({ reading: r }: IndexNumbers) =>
  r.live ? "live" : r.warning ? `not current (${r.ageMinutes ?? "?"} minutes old)` : r.asOf ? `at ${closeOf(etDay(r.asOf))}` : "of unknown age";
const BELL: Record<string, string> = { bmo: " before the open", amc: " after the close" };
const signedPct = (n: number, places = 1) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(places)}%`;
const sessionsWord = (n: number) => `${n} session${n === 1 ? "" : "s"}`;
/** "tech", "tech and energy", "tech, energy and utilities". */
const andList = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** How SPY has traded since its low, as one line without its "- ": the facts a trader reads a turn from, with no view. */
export function sinceLowText(l: SinceLow): string {
  const day = l.day;
  const volume = (d: NonNullable<SinceLow["day"]>) => (d.volumeRatio != null ? `, on ${d.volumeRatio.toFixed(1)}× its 20-day average volume` : "");
  const upDown = (n: number) => `${n >= 0 ? "up" : "down"} ${Math.abs(n).toFixed(1)}%`;
  const parts: string[] = [];
  if (l.sessions === 0) {
    parts.push(
      `The S&P since its low: ${closeOf(l.last.date)}, $${l.last.close.toFixed(2)}, was its lowest in ${LOW_LOOKBACK_SESSIONS} sessions` +
        (day ? `, ${upDown(day.changePct)} on the day${volume(day)}` : "") +
        ".",
    );
  } else {
    parts.push(
      `The S&P since its low: its lowest close in ${LOW_LOOKBACK_SESSIONS} sessions was $${l.low.close.toFixed(2)} on ${dayOf(l.low.date, "short")}, and it is ${upDown(l.movePct)} in ${sessionsWord(l.sessions)} since.`,
    );
    if (day) parts.push(`Best day since: ${signedPct(day.changePct)} on ${dayOf(day.date, "short")}${volume(day)}.`);
  }
  const a = l.sma20;
  if (a) {
    const side = a.above ? "above" : "under";
    const avg = `its 20-day average ($${a.value.toFixed(2)})`;
    if (a.run === 1) {
      parts.push(`${dayOf(a.runStart, "short")} was its first close ${side} ${avg} ${a.before ? `since ${dayOf(a.before, "short")}` : `in the ${a.read} sessions read`}.`);
    } else {
      parts.push(`It has closed ${side} ${avg} for ${sessionsWord(a.run)}, since ${dayOf(a.runStart, "short")}.`);
    }
  }
  const off = pctOf(l.last.close, l.high52w);
  parts.push(off >= -0.05 ? `It closed at its 52-week high ($${l.high52w.toFixed(2)}).` : `It is ${Math.abs(off).toFixed(1)}% under its 52-week high ($${l.high52w.toFixed(2)}).`);
  return parts.join(" ");
}

/** The sector funds over their 50-day, as one line without its "- ". */
export function breadthText(b: Breadth): string {
  const read = b.over.length + b.under.length;
  const total = Object.keys(SECTORS).length;
  const fewer = read < total ? `${b.over.length} of the ${read} read` : `${b.over.length} of ${total}`;
  const named = (xs: string[]) => andList(xs.map((x) => SECTORS[x]));
  const which = b.under.length === 0 ? "" : b.over.length === 0 ? "" : b.under.length <= b.over.length ? ` (${named(b.under)} under)` : ` (${named(b.over)} above)`;
  return `Sector funds above their 50-day average: ${fewer}${which}, as of ${closeOf(b.asOf)}.`;
}

/** The numbers as lines, one fact a line, each opening with "- " so no line reads as a heading. */
/** What the regime line measures, in plain words, said on the line itself so no agent's text restates it (expert review 5.8). */
export const REGIME_WORDS = "That word says where the S&P sits against its 50-day and 200-day averages, and it changes weeks after the market turns: whether the market has turned is in the lines below.";

export function marketNumbersText(n: MarketNumbers): string {
  const priced = n.indexes.filter((x) => x.price != null);
  // One stamp for the line when every index is priced and of the same age; otherwise each carries its own.
  const one = priced.length === n.indexes.length && new Set(priced.map(whenOf)).size === 1;
  const index = (x: IndexNumbers) =>
    x.price == null
      ? `${x.name} (${x.symbol}) couldn't be priced`
      : `${x.name} (${x.symbol}) $${x.price.toFixed(2)}${x.changePct != null ? ` ${pct(x.changePct)}` : ""}${one ? "" : `, ${whenOf(x)}`}`;
  const sectorCount = Object.keys(SECTORS).length;
  const lines = [
    `- ${n.indexes.map(index).join(" · ")}${one && priced.length ? `, ${whenOf(priced[0])}` : ""}.`,
    n.regime
      ? `- ${regimeLine(n.regime, n.regimeAsOf ? `as of ${closeOf(n.regimeAsOf)}` : null)} ${REGIME_WORDS}`
      : "- The regime is unavailable: no SPY reading in the daily indicator snapshot.",
    n.sinceLow ? `- ${sinceLowText(n.sinceLow)}` : "- How the S&P has traded since its low couldn't be read: the morning chart snapshot has no dated closes for SPY yet.",
    n.sectors.length
      ? `- Sectors on the day, best to worst${n.sectors.length < sectorCount ? ` (${n.sectors.length} of ${sectorCount} priced)` : ""}: ${n.sectors.map((s) => `${s.symbol} ${SECTORS[s.symbol]} ${pct(s.changePct)}`).join(", ")}.`
      : "- The sector funds couldn't be priced.",
    n.breadth ? `- ${breadthText(n.breadth)}` : "- The sector funds against their 50-day average couldn't be read: none is in the morning chart snapshot.",
    n.sectors3m
      ? `- Sectors over 3 months against the S&P (the fund's return minus the S&P's, in points), best to worst, as of ${closeOf(n.sectors3m.asOf)}: ${n.sectors3m.funds.map((f) => `${f.symbol} ${SECTORS[f.symbol]} ${signedPct(f.vsSpy).replace("%", "")}`).join(", ")}${n.sectors3m.funds.length < sectorCount ? ` (${n.sectors3m.funds.length} of ${sectorCount} read)` : ""}.`
      : "- The sector funds over 3 months couldn't be read: none is in the morning chart snapshot.",
    n.vixy?.changePct != null ? `- VIXY, a fund of VIX futures (not the VIX itself): ${pct(n.vixy.changePct)} on the day.` : "- VIXY's day move couldn't be read.",
  ];
  if (n.reporting === null) lines.push("- Report dates for our stocks couldn't be read for this request.");
  else if (n.reporting?.length === 0) lines.push(`- None of our held or watched stocks reports in the next ${EARNINGS_LOOKAHEAD_DAYS} days.`);
  else if (n.reporting)
    lines.push(
      `- Our stocks reporting in the next ${EARNINGS_LOOKAHEAD_DAYS} days: ${n.reporting
        .map((r) => `${r.ticker} (${r.held ? "held" : "watched"}) ${dayOf(r.date, "short")}${BELL[r.hour ?? ""] ?? ""}`)
        .join("; ")}.`,
    );
  return lines.join("\n");
}
