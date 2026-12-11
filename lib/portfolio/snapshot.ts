/**
 * snapshot.ts — the portfolio snapshot: the one set of numbers about the
 * account that the 8 PM digest and the agents read. The account's value and
 * cash, the day's and lifetime P&L, every holding with its move that day and
 * since it was bought, the day's buys and sells, and the proposals waiting
 * for the owner. Written by code; no model touches a number in it.
 *
 * Prices are the app's one price (lib/market-data/live-quote.ts): the latest
 * trade in the session, the close outside it. The broker's own figures are
 * not used for prices: after the close it marks holdings at after-hours
 * trades and resets "today" to them (CEG at 10 PM on Nov 11: $271.81 and
 * −1.1% "today", against a $274.73 close, +2.6% on the day).
 *
 * Pure: the loader is load-snapshot.ts.
 */
import { saleMadeWords } from "@/lib/agent/position-line";
import { accountValueOf, holdingValue } from "@/lib/portfolio/account-value";
import { gicsPlace } from "@/lib/universe/gics";
import { fillLine } from "@/lib/agent/proposal-line";
import { accountCurves, periodChange, type AccountHistory, type PeriodChange } from "@/lib/portfolio/periods";

export interface SnapshotHolding {
  ticker: string;
  /** Signed: a short is negative. */
  shares: number;
  avgCost: number;
  /** The app's price, or null when no vendor priced it. */
  price: number | null;
  /** When that price printed (ISO). */
  priceAt?: string | null;
  /** The close before the price's session. Equal to the price when the stock didn't trade that day. */
  prevClose: number | null;
  /** The stock had no trade on the snapshot's day (a halt, or before its first print): its day is flat. */
  noTradeThatDay?: boolean;
  /** The broker's own value of the holding: used only when the app has no price. */
  brokerValue?: number | null;
  analyst: string | null;
  /** The 5- and 20-day moves (the measures a trigger reads) and the thesis's conviction; left off the line when not loaded. */
  move5dPct?: number | null;
  move20dPct?: number | null;
  conviction?: string | null;
  /** What its analyst expects of the stock from here, one word; left off the line when not loaded or not rated. The paragraph behind it is on the stock's own row (expert review 2.5-7). */
  outlook?: string | null;
  /** The stock's saved GICS sub-industry code (expert review 1.14-4); null until it is classified. */
  gics?: string | null;
  /** How much it moves for each 1% the S&P moves, from its last 90 sessions (the 06:30 chart snapshot's, expert review 1.14-5); left off when not loaded. */
  beta?: number | null;
}

export interface SnapshotTrade {
  /** ISO time of the fill. Strings, not Dates, so a snapshot passes through a job step unchanged. */
  at: string;
  side: "BUY" | "SELL";
  /** The order's intent (an add, a trim) and the position's direction: the trade's word, as `fillLine` says it. Absent on a snapshot saved before. */
  intent?: string | null;
  direction?: string | null;
  ticker: string;
  shares: number;
  price: number;
  /** The close before that session: what a stock sold out that day is measured from. */
  prevClose: number | null;
  analyst: string | null;
  /** A sale's: what it made against what the position paid a share (saleDollars, lib/trading/sale-result.ts). Absent on a buy, and on a snapshot saved before. */
  made?: number | null;
}

export interface SnapshotProposal {
  side: "BUY" | "SELL";
  /** A trim, an add or a move (the order's intent); a plain sale or buy otherwise. */
  intent?: string | null;
  /** On a move: the analyst it goes to. */
  moveTo?: string | null;
  ticker: string;
  shares: number;
  /** When this one was placed (ISO), and the price it was proposed at. */
  placedAt?: string | null;
  proposedPrice?: number | null;
  /** The stock's price now. */
  price?: number | null;
  /** On a sale: the first sale proposed on the holding since its last buy or add filled (ISO, its price, how many since). */
  firstSale?: { at: string; price: number | null; count: number } | null;
  /** When this stock's proposal on this side was first made, counting expired and declined ones (ISO). */
  firstProposed: string;
  /** How many times it has been proposed, this one included. */
  times: number;
  /** The analyst's reason, as written. */
  note: string | null;
  analyst: string | null;
}

export interface SnapshotInputs {
  /** The session the prices are from, as YYYY-MM-DD in New York. */
  day: string;
  /** True while the market is open: prices are live, not the close. */
  live: boolean;
  /** When the prices were read (ISO). */
  at: string;
  cash: number;
  /** Money put in, net of withdrawals; null when it couldn't be read. */
  contributed: number | null;
  holdings: SnapshotHolding[];
  /** Fills on `day`. */
  trades: SnapshotTrade[];
  /** Stocks with a fill on `day` whose price wasn't recorded: their day can't be worked out. */
  unrecordedFills?: string[];
  waiting: SnapshotProposal[];
  /**
   * The broker's record of the account's value and its deposits and
   * withdrawals: the week, month and year are worked out from it the way the
   * dashboard header works them out (periodChange, periods.ts). Null or left
   * out when it couldn't be read.
   */
  history?: AccountHistory | null;
}

type Change = { dollars: number; pct: number };

export interface HoldingLine extends SnapshotHolding {
  value: number;
  share: number | null;
  /** The stock's own move that day, price against the prior close. */
  move: number | null;
  /** What these shares made that day, buys and sales at their own prices included. Null when it can't be worked out. */
  dayDollars: number | null;
  /** Bought or sold that day. */
  traded: boolean;
  sinceBought: Change | null;
}

export interface PortfolioSnapshot {
  day: string;
  live: boolean;
  at: string;
  value: number;
  cash: number;
  /** The day's change across every stock that was held or traded, against the prior close. Null when one can't be worked out. */
  dayChange: Change | null;
  /** Value less the money put in. */
  lifetime: (Change & { contributed: number }) | null;
  /** The past 7, 30 and 365 days, net of deposits: the dashboard header's 1W, 1M and 1Y. Null when the account's history or the money put in couldn't be read. */
  periods: { week: PeriodChange; month: PeriodChange; year: PeriodChange } | null;
  holdings: HoldingLine[];
  trades: SnapshotTrade[];
  waiting: SnapshotProposal[];
  /** Holdings with no price: valued at the broker's figure, so the value is not exact. */
  unpriced: string[];
}

const ratio = (part: number, base: number) => (base !== 0 ? (part / base) * 100 : 0);

/**
 * A stock's day: what its shares are worth now, less what they were worth at
 * the prior close, less what was paid for that day's buys, plus what that
 * day's sales brought in. Right for an add to a stock held overnight, several
 * buys, and a buy and a sale the same day; null when a price it needs is missing.
 */
function stockDay(sharesNow: number, price: number | null, prior: number | null, trades: SnapshotTrade[]): number | null {
  const bought = trades.filter((t) => t.side === "BUY");
  const sold = trades.filter((t) => t.side === "SELL");
  const sharesAtOpen = sharesNow - bought.reduce((s, t) => s + t.shares, 0) + sold.reduce((s, t) => s + t.shares, 0);
  if (sharesNow !== 0 && price == null) return null;
  if (sharesAtOpen !== 0 && (prior == null || prior <= 0)) return null;
  return (
    sharesNow * (price ?? 0) -
    sharesAtOpen * (prior ?? 0) -
    bought.reduce((s, t) => s + t.shares * t.price, 0) +
    sold.reduce((s, t) => s + t.shares * t.price, 0)
  );
}

export function buildSnapshot(i: SnapshotInputs): PortfolioSnapshot {
  const unrecorded = new Set(i.unrecordedFills ?? []);
  const tradesOf = (t: string) => i.trades.filter((x) => x.ticker === t);
  let dayDollars = 0;
  let dayKnown = unrecorded.size === 0;
  const unpriced: string[] = [];

  const lines: HoldingLine[] = i.holdings.map((h) => {
    const trades = tradesOf(h.ticker);
    if (h.price == null) unpriced.push(h.ticker);
    const value = holdingValue(h);
    const day = unrecorded.has(h.ticker) ? null : stockDay(h.shares, h.price, h.prevClose, trades);
    if (day == null) dayKnown = false;
    else dayDollars += day;
    const cost = Math.abs(h.shares) * h.avgCost;
    const gain = h.price != null && h.avgCost > 0 ? h.shares * (h.price - h.avgCost) : null;
    return {
      ...h,
      value,
      share: null,
      move: h.price != null && h.prevClose != null && h.prevClose > 0 ? ratio(h.price - h.prevClose, h.prevClose) : null,
      dayDollars: day,
      traded: trades.length > 0,
      sinceBought: gain != null && cost > 0 ? { dollars: gain, pct: ratio(gain, cost) } : null,
    };
  });

  // A stock sold out that day is in no holding: its day is what the sale made against the prior close.
  const held = new Set(i.holdings.map((h) => h.ticker));
  for (const t of new Set(i.trades.map((x) => x.ticker).filter((x) => !held.has(x)))) {
    const trades = tradesOf(t);
    const day = unrecorded.has(t) ? null : stockDay(0, null, trades.find((x) => x.prevClose != null)?.prevClose ?? null, trades);
    if (day == null) dayKnown = false;
    else dayDollars += day;
  }

  // The account's value, the one divisor of every share of the account (lib/portfolio/account-value.ts).
  const value = accountValueOf(i.cash, i.holdings);
  for (const h of lines) h.share = value > 0 ? ratio(h.value, value) : null;
  lines.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const dayChange = dayKnown ? { dollars: dayDollars, pct: ratio(dayDollars, value - dayDollars) } : null;
  return {
    day: i.day,
    live: i.live,
    at: i.at,
    value,
    cash: i.cash,
    dayChange,
    lifetime: i.contributed != null && i.contributed > 0 ? { dollars: value - i.contributed, pct: ratio(value - i.contributed, i.contributed), contributed: i.contributed } : null,
    periods: periodsOf(i, value, dayChange?.dollars ?? null),
    holdings: lines,
    trades: i.trades,
    waiting: i.waiting,
    unpriced,
  };
}

/** The week, month and year from the account's history, ending at the snapshot's value: the same curves and the same function as the dashboard header. */
function periodsOf(i: SnapshotInputs, value: number, dayDollars: number | null): PortfolioSnapshot["periods"] {
  if (!i.history || i.contributed == null || i.contributed <= 0) return null;
  const curves = accountCurves(i.history, { value, day: i.day, dayChange: dayDollars });
  if (curves.pnl.length < 2) return null;
  const account = { totalPnl: value - i.contributed, netContributed: i.contributed };
  const now = Date.parse(i.at);
  return { week: periodChange("1W", curves, account, now), month: periodChange("1M", curves, account, now), year: periodChange("1Y", curves, account, now) };
}

// ── The text every reader gets ───────────────────────────────────────────────

const usd = (n: number, cents = false) =>
  `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })}`;
const signedUsd = (n: number) => `${n >= 0 ? "+" : "−"}${usd(Math.abs(n))}`;
/** A % with its sign, one decimal: "+4.2%", "−3.2%". */
export const signedPct = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}%`;
const change = (c: Change) => `${signedPct(c.pct)} (${signedUsd(c.dollars)})`;
const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const nyDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const etTime = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
const shares = (n: number) => {
  const size = Math.abs(n);
  return `${Number.isInteger(size) ? size : size.toFixed(4)} share${size === 1 ? "" : "s"}${n < 0 ? " short" : ""}`;
};
/** When the snapshot's prices are from: "Wed, Nov 11 at the close", or the time while the market is open. */
export function snapshotWhen(s: Pick<PortfolioSnapshot, "day" | "live" | "at">): string {
  return s.live ? `${dayLabel(s.day)}, ${etTime(new Date(s.at))} ET (market open, latest prices)` : `${dayLabel(s.day)} at the close`;
}

/** Words whose period doesn't end a sentence: a company's suffix, a title, a month ("Oct. 14"), "No. 1". */
const NOT_AN_END = new Set([
  "Inc", "Corp", "Co", "Ltd", "vs", "etc", "Mr", "Ms", "Dr", "St", "Jr", "Sr", "No", "approx", "e.g", "i.e",
  "Jan", "Feb", "Mar", "Apr", "Jun", "Jul", "Aug", "Sep", "Sept", "Oct", "Nov", "Dec",
]);

/**
 * A text's first sentence, whole: the one cut every reader uses (the
 * snapshot's waiting reasons, a row's belief, a stock's older Activity lines,
 * a passed stock's why). "Oct.", "Inc.", "U.S." and an initial ("J.") don't
 * end one; "the FDA." does.
 */
export function firstSentence(text: string | null | undefined): string | null {
  const flat = text?.replace(/\s+/g, " ").trim();
  if (!flat) return null;
  for (const m of flat.matchAll(/[.!?](?=\s)/g)) {
    const before = flat.slice(0, m.index);
    const word = before.split(" ").pop() ?? "";
    const abbreviation = NOT_AN_END.has(word) || /^[A-Z]$/.test(word) || (m[0] === "." && word.includes("."));
    if (/[A-Za-z0-9)%"'”’]$/.test(before) && !abbreviation) return flat.slice(0, m.index + 1);
  }
  return flat;
}

/** The read "portfolio" (lib/agent/engine/parts.ts): the snapshot under its heading, or the line that says it couldn't be read. */
export const portfolioPieceText = (s: PortfolioSnapshot | null): string =>
  `### Portfolio snapshot\n${s ? snapshotText(s) : "The portfolio snapshot couldn't be read for this request."}`;

/**
 * How hard the account swings with the market (expert review 1.14-5): each
 * holding's beta against the S&P from its last 90 sessions, weighed by its
 * value, over the account (cash moves nothing) and over the stocks alone.
 * Null with no holdings, or none with a beta; a holding without one is named.
 */
export function betaLine(s: Pick<PortfolioSnapshot, "holdings" | "value">): string | null {
  const known = s.holdings.filter((h) => h.beta != null);
  if (!known.length || !(s.value > 0)) return null;
  const weighed = known.reduce((a, h) => a + h.value * h.beta!, 0);
  const gross = known.reduce((a, h) => a + Math.abs(h.value), 0);
  const missing = s.holdings.filter((h) => h.beta == null).map((h) => h.ticker);
  return (
    `The account moves about ${(weighed / s.value).toFixed(1)}% for each 1% the S&P moves (the stocks alone ${(weighed / gross).toFixed(1)}%), from each holding's last 90 trading days.` +
    (missing.length ? ` Left out, with too little history: ${missing.join(", ")}.` : "")
  );
}

/**
 * The holdings by GICS sector, each sector's industries under its total with
 * their stocks, largest first (expert review 1.14-4): how much of the account
 * is in each kind of company. A stock not classified yet is listed apart.
 * Facts, never limits (the owner's call, Dec 4). Empty with no holdings.
 */
export function industryLines(s: Pick<PortfolioSnapshot, "holdings" | "value">): string[] {
  if (!s.holdings.length) return [];
  const sectors = new Map<string, { name: string; value: number; industries: Map<string, { name: string; value: number; tickers: string[] }> }>();
  const unclassified: string[] = [];
  for (const h of s.holdings) {
    const place = gicsPlace(h.gics);
    if (!place) {
      unclassified.push(h.ticker);
      continue;
    }
    const sec = sectors.get(place.sector.code) ?? { name: place.sector.name, value: 0, industries: new Map() };
    sec.value += h.value;
    const ind = sec.industries.get(place.industry.code) ?? { name: place.industry.name, value: 0, tickers: [] };
    ind.value += h.value;
    ind.tickers.push(h.ticker);
    sec.industries.set(place.industry.code, ind);
    sectors.set(place.sector.code, sec);
  }
  const share = (v: number) => (s.value > 0 ? `${ratio(v, s.value).toFixed(1)}% of the account` : usd(v));
  const bySize = <T extends { value: number }>(xs: Iterable<T>) => [...xs].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const out = ["By sector and industry (GICS), largest first:"];
  for (const sec of bySize(sectors.values())) {
    out.push(`- ${sec.name}: ${share(sec.value)}`);
    for (const ind of bySize(sec.industries.values())) out.push(`  - ${ind.name}: ${share(ind.value)} · ${ind.tickers.join(", ")}`);
  }
  if (unclassified.length) out.push(`- Not classified yet: ${unclassified.join(", ")}`);
  return out;
}

/** The week, month and year in a line, net of deposits; a period that reaches back to the account's first day is "since the start", said once on the line above. */
function periodsLine(p: PortfolioSnapshot["periods"]): string {
  if (!p) return "Past week, month and year: couldn't be read";
  const one = (name: string, c: PeriodChange) => `past ${name}: ${c.sinceStart ? `the account is under a ${name} old` : change(c)}`;
  const line = [one("week", p.week), one("month", p.month), one("year", p.year)].join(" · ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/**
 * The snapshot as every reader gets it: plain lines, no ids. The account's value, cash, its day, week, month, year and since the start,
 * how hard it swings with the market, its sectors and industries, and the day's buys and sales. Each holding and each
 * trade waiting for the owner is said once elsewhere (ER-150, PR 5): a holding is its row in the stock table
 * (`the_book`), a waiting trade its line in `waiting_trades` and the table's "Waiting for you" cell.
 */
export function snapshotText(s: PortfolioSnapshot): string {
  const out: string[] = [`The account, ${snapshotWhen(s)}`];
  out.push(`Value ${usd(s.value, true)} · cash ${usd(s.cash, true)} (${ratio(s.cash, s.value).toFixed(1)}% of the account)`);
  const dayName = s.live ? "today" : dayLabel(s.day);
  out.push(
    `${s.live ? "Today" : dayName}: ${s.dayChange ? change(s.dayChange) : "couldn't be worked out (a price is missing)"} · ` +
      (s.lifetime ? `since the start: ${change(s.lifetime)} on ${usd(s.lifetime.contributed)} put in` : "since the start: couldn't be read"),
  );
  out.push(periodsLine(s.periods));
  const beta = betaLine(s);
  if (beta) out.push("", beta);
  const industries = industryLines(s);
  if (industries.length) out.push("", ...industries);
  out.push("");
  const on = s.live ? "today" : `on ${dayName}`;
  if (!s.trades.length) out.push(`Bought or sold ${on}: nothing.`);
  else {
    out.push(`Bought or sold ${on}:`);
    for (const t of s.trades)
      // A fill in the trade line's words (fillLine, lib/agent/proposal-line.ts): the one way a fill is said.
      out.push(`- ${etTime(new Date(t.at))} ET: ${fillLine({ symbol: t.ticker, intent: t.intent ?? null, side: t.side, direction: t.direction, shares: t.shares, price: t.price })}${t.made != null ? ` · ${saleMadeWords(t.made)}` : ""}${t.analyst ? ` · ${t.analyst}` : ""}`);
  }
  if (s.unpriced.length) out.push("", `No price for ${s.unpriced.join(", ")}: valued at the broker's figure, so the value is not exact.`);
  return out.join("\n");
}
