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
import { waitingTradeWords, waitingVerb } from "@/lib/proposals/waiting-words";
import { gicsPlace } from "@/lib/universe/gics";

export interface SnapshotHolding {
  ticker: string;
  /** Signed: a short is negative. */
  shares: number;
  avgCost: number;
  /** The app's price, or null when no vendor priced it. */
  price: number | null;
  /** When that price printed (ISO): get_portfolio_context says in words when it isn't current. */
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
  ticker: string;
  shares: number;
  price: number;
  /** The close before that session: what a stock sold out that day is measured from. */
  prevClose: number | null;
  analyst: string | null;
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
    const value = h.price != null ? h.shares * h.price : h.brokerValue ?? h.shares * h.avgCost;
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

  const value = i.cash + lines.reduce((s, h) => s + h.value, 0);
  for (const h of lines) h.share = value > 0 ? ratio(h.value, value) : null;
  lines.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  return {
    day: i.day,
    live: i.live,
    at: i.at,
    value,
    cash: i.cash,
    dayChange: dayKnown ? { dollars: dayDollars, pct: ratio(dayDollars, value - dayDollars) } : null,
    lifetime: i.contributed != null && i.contributed > 0 ? { dollars: value - i.contributed, pct: ratio(value - i.contributed, i.contributed), contributed: i.contributed } : null,
    holdings: lines,
    trades: i.trades,
    waiting: i.waiting,
    unpriced,
  };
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
/** A long reason cut at its last full sentence inside 280 characters, so the list stays short. */
const gist = (note: string) => {
  const flat = note.replace(/\s+/g, " ").trim();
  if (flat.length <= 280) return flat;
  const head = flat.slice(0, 280);
  // A sentence ends at a lowercase letter, digit or closing mark before its stop; "U.S.", "Inc." and "vs." don't.
  const ends = [...head.matchAll(/(?<!\b(?:Inc|Corp|Co|Ltd|vs|etc|Mr|Ms|Dr|St|e\.g|i\.e))[a-z0-9)%"'”’][.!?](?=\s)/g)].map((m) => m.index! + 2);
  const cut = ends.filter((i) => i > 100).pop();
  return cut ? head.slice(0, cut) : `${head.slice(0, head.lastIndexOf(" "))}…`;
};

/** A holding's 5- and 20-day moves, and its outlook and conviction, a word each. */
function movesAndConviction(x: { move5dPct?: number | null; move20dPct?: number | null; conviction?: string | null; outlook?: string | null }): string {
  const moves = [x.move5dPct != null ? `5-day ${signedPct(x.move5dPct)}` : null, x.move20dPct != null ? `20-day ${signedPct(x.move20dPct)}` : null].filter(Boolean).join(", ");
  return `${moves ? ` · ${moves}` : ""}${x.outlook ? ` · outlook ${x.outlook.toLowerCase()}` : ""}${x.conviction ? ` · conviction ${x.conviction}` : ""}`;
}

/** A waiting trade: the stock, then the stock row's own words (lib/proposals/waiting-words.ts); a buy proposed before also says how often. */
function waitingLine(p: SnapshotProposal, brief = false): string {
  const verb = waitingVerb(p.side, p.intent);
  // Another analyst's, on an analyst's own read: what waits and whose. Its reason is its own analyst's to weigh.
  if (brief) return `- ${p.ticker}: ${verb}${p.shares != null ? ` ${p.shares} sh` : ""}${p.analyst ? ` · ${p.analyst}` : ""}`;
  const words = waitingTradeWords({
    verb,
    to: p.moveTo ?? null,
    qty: p.shares,
    placed: p.placedAt ? new Date(p.placedAt) : null,
    then: p.proposedPrice ?? null,
    now: p.price ?? null,
    first: p.firstSale ? { at: new Date(p.firstSale.at), price: p.firstSale.price, count: p.firstSale.count } : null,
  });
  // A sale's history is its first sale on the holding, when that was read; otherwise, and on a buy, how many times and since when.
  const again = !(p.side === "SELL" && p.firstSale) && p.times > 1 ? `; proposed ${p.times} times since ${dayLabel(nyDay(new Date(p.firstProposed)))}` : "";
  return `- ${p.ticker}: ${words}${again}${p.analyst ? ` · ${p.analyst}` : ""}` + (p.note ? `. Its reason: "${gist(p.note)}"` : "");
}

function holdingLine(h: HoldingLine, dayName: string, brief = false): string {
  // Another analyst's, on an analyst's own read: its share of the account, its day and its gain. The rest is its own analyst's.
  if (brief && h.price != null) {
    const day = h.noTradeThatDay ? `no trade on ${dayName}` : h.move != null ? signedPct(h.move) : "unknown";
    return `- ${h.ticker}: ${h.share!.toFixed(1)}% of the account · day ${day} · since bought ${h.sinceBought ? signedPct(h.sinceBought.pct) : "unknown"}${h.analyst ? ` · ${h.analyst}` : ""}`;
  }
  const who = `${movesAndConviction(h)}${h.analyst ? ` · ${h.analyst}` : ""}`;
  if (h.price == null) return `- ${h.ticker}: ${shares(h.shares)}, bought at ${usd(h.avgCost, true)}; no price, valued at the broker's ${usd(h.value)}${who}`;
  let day: string;
  if (h.noTradeThatDay) day = `no trade on ${dayName}`;
  else if (h.traded) day = `the stock ${h.move != null ? signedPct(h.move) : "unknown"}, these shares ${h.dayDollars != null ? signedUsd(h.dayDollars) : "unknown"} with that day's buys and sales`;
  else day = h.move != null && h.dayDollars != null ? `${signedPct(h.move)} (${signedUsd(h.dayDollars)})` : "unknown";
  return (
    `- ${h.ticker}: ${shares(h.shares)} at ${usd(h.price, true)} = ${usd(Math.abs(h.value))} (${h.share!.toFixed(1)}%)` +
    ` · day ${day}` +
    ` · since bought at ${usd(h.avgCost, true)}: ${h.sinceBought ? change(h.sinceBought) : "unknown"}${who}`
  );
}

/** When the snapshot's prices are from: "Wed, Nov 11 at the close", or the time while the market is open. */
export function snapshotWhen(s: Pick<PortfolioSnapshot, "day" | "live" | "at">): string {
  return s.live ? `${dayLabel(s.day)}, ${etTime(new Date(s.at))} ET (market open, latest prices)` : `${dayLabel(s.day)} at the close`;
}

const NOT_AN_END = new Set(["Inc", "Corp", "Co", "Ltd", "vs", "etc", "Mr", "Ms", "Dr", "St", "U.S", "e.g", "i.e"]);

/** A text's first sentence, whole. "U.S." and "Inc." don't end one. */
export function firstSentence(text: string | null | undefined): string | null {
  const flat = text?.replace(/\s+/g, " ").trim();
  if (!flat) return null;
  for (const m of flat.matchAll(/[.!?](?=\s)/g)) {
    const before = flat.slice(0, m.index);
    const word = before.split(" ").pop() ?? "";
    if (/[a-z0-9)%"'”’]$/.test(before) && !NOT_AN_END.has(word)) return flat.slice(0, m.index + 1);
  }
  return flat;
}

/** The read "portfolio" (lib/agent/engine/parts.ts): the snapshot under its heading, or the line that says it couldn't be read. */
export const portfolioPieceText = (s: PortfolioSnapshot | null, forAnalyst?: string | null): string =>
  `### Portfolio snapshot\n${s ? snapshotText(s, forAnalyst) : "The portfolio snapshot couldn't be read for this request."}`;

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

/**
 * The snapshot as every reader gets it: plain lines, no ids. `forAnalyst` is the analyst a morning run works for
 * (expert review F1-27): the account's value, cash, weights and the day's trades whole, its own holdings and waiting
 * trades in full, and each other analyst's holding and waiting trade in one short line. A trader on a desk with other
 * managers sees the firm's exposure and their own book, not their neighbor's order tickets.
 */
export function snapshotText(s: PortfolioSnapshot, forAnalyst?: string | null): string {
  // A stock two analysts hold names both ("A, B"): it is each one's own.
  const others = (analyst: string | null | undefined) => !!forAnalyst && !!analyst && !analyst.split(", ").includes(forAnalyst);
  const out: string[] = [`The account, ${snapshotWhen(s)}`];
  out.push(`Value ${usd(s.value, true)} · cash ${usd(s.cash, true)} (${ratio(s.cash, s.value).toFixed(1)}% of the account)`);
  const dayName = s.live ? "today" : dayLabel(s.day);
  out.push(
    `${s.live ? "Today" : dayName}: ${s.dayChange ? change(s.dayChange) : "couldn't be worked out (a price is missing)"} · ` +
      (s.lifetime ? `since the start: ${change(s.lifetime)} on ${usd(s.lifetime.contributed)} put in` : "since the start: couldn't be read"),
  );
  out.push("");
  out.push(s.holdings.length ? `Holdings (${s.holdings.length}), largest first${forAnalyst && s.holdings.some((h) => others(h.analyst)) ? "; another analyst's in brief" : ""}:` : "Holdings: none.");
  for (const h of s.holdings) out.push(holdingLine(h, dayName, others(h.analyst)));
  const beta = betaLine(s);
  if (beta) out.push(beta);
  const industries = industryLines(s);
  if (industries.length) out.push("", ...industries);
  out.push("");
  const on = s.live ? "today" : `on ${dayName}`;
  if (!s.trades.length) out.push(`Bought or sold ${on}: nothing.`);
  else {
    out.push(`Bought or sold ${on}:`);
    for (const t of s.trades)
      out.push(`- ${etTime(new Date(t.at))} ET: ${t.side === "BUY" ? "bought" : "sold"} ${shares(t.shares)} of ${t.ticker} at ${usd(t.price, true)}${t.analyst ? ` · ${t.analyst}` : ""}`);
  }
  out.push("");
  if (!s.waiting.length) out.push("Waiting for the owner's approval: nothing.");
  else {
    out.push("Waiting for the owner's approval (proposals, not trades, until approved):");
    for (const p of s.waiting) out.push(waitingLine(p, others(p.analyst)));
  }
  if (s.unpriced.length) out.push("", `No price for ${s.unpriced.join(", ")}: valued at the broker's figure, so the value is not exact.`);
  return out.join("\n");
}
