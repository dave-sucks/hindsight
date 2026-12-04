/**
 * The industries leading the market (gap g-industry-leaders, with expert
 * review 5.7-4): every industry with 5 or more U.S.-listed stocks of $300
 * million or more, ranked by its stocks' median 3-month return minus the
 * S&P's, in points. Review 1.9d measured this ranking (117 industries then):
 * over 1 to 3 months the strongest fifth of industries beat the average
 * stock, and at a sharp turn it reversed. A fact to weigh, never a rule:
 * what an agent makes of it is in its instructions.
 *
 * The industries are Nasdaq's (its stock screener, the website JSON the Wall
 * Street targets come from too); the closes are Alpaca's split-adjusted daily
 * bars on two dates: the last completed session and the one 63 sessions
 * before it (M3, the 3 months of every other relative return), both read
 * off SPY's own bars. Read when an agent's context asks, not stored.
 */
import { getClosesOn, getDailyBars } from "@/lib/alpaca";
import { M3 } from "@/lib/market-data/price-structure";

/** The stocks counted: U.S.-listed, this market value or more. */
export const INDUSTRY_MIN_MARKET_CAP = 300_000_000;
/** An industry is ranked when this many of its stocks have both closes. */
export const INDUSTRY_MIN_STOCKS = 5;
/** The strongest industries shown. */
export const INDUSTRIES_SHOWN = 10;

export interface IndustryStock {
  symbol: string;
  industry: string;
}

export interface IndustryRank {
  industry: string;
  /** The median stock's 3-month return minus the S&P's, in points. */
  vsSpy: number;
  /** Its stocks with both closes. */
  stocks: number;
}

export interface IndustryLeaders {
  /** The two session dates (YYYY-MM-DD). */
  from: string;
  to: string;
  /** Every ranked industry, strongest first. */
  ranked: IndustryRank[];
  /** Each counted stock's industry, for naming ours. */
  industryOf: Map<string, string>;
}

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json",
};

/** Nasdaq's screener rows that count: a plain symbol, an industry, and the market value. */
export function industryUniverseOf(body: unknown): IndustryStock[] {
  const rows = (body as { data?: { rows?: unknown } } | null)?.data?.rows;
  if (!Array.isArray(rows)) throw new Error("the Nasdaq screener sent no rows");
  const out: IndustryStock[] = [];
  for (const r of rows as Array<{ symbol?: string; industry?: string; marketCap?: string }>) {
    const symbol = r.symbol?.trim().toUpperCase() ?? "";
    const industry = r.industry?.trim() ?? "";
    // Preferreds, units and share classes (BRK/A, ABR^D) are not the stock's common shares.
    if (!/^[A-Z]{1,5}$/.test(symbol) || !industry) continue;
    if (Number(r.marketCap) >= INDUSTRY_MIN_MARKET_CAP) out.push({ symbol, industry });
  }
  return out;
}

/** The U.S.-listed stocks with their industries, from Nasdaq's screener. Throws when it can't be read. */
export async function fetchIndustryUniverse(): Promise<IndustryStock[]> {
  const res = await fetch("https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=10000&download=true", {
    headers: HEADERS,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`the Nasdaq screener returned ${res.status}`);
  return industryUniverseOf(await res.json());
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Each industry's median 3-month return minus the S&P's, strongest first; an industry with fewer than 5 stocks read is left out. */
export function rankIndustries(universe: IndustryStock[], fromCloses: Map<string, number>, toCloses: Map<string, number>, spyReturnPct: number): IndustryRank[] {
  const returns = new Map<string, number[]>();
  for (const { symbol, industry } of universe) {
    const a = fromCloses.get(symbol);
    const b = toCloses.get(symbol);
    if (!a || !b) continue;
    returns.set(industry, [...(returns.get(industry) ?? []), ((b - a) / a) * 100]);
  }
  return [...returns]
    .filter(([, rs]) => rs.length >= INDUSTRY_MIN_STOCKS)
    .map(([industry, rs]) => ({ industry, vsSpy: median(rs) - spyReturnPct, stocks: rs.length }))
    .sort((a, b) => b.vsSpy - a.vsSpy);
}

/** The ranking as of the last completed session: Nasdaq's industries, Alpaca's closes. Throws when a vendor can't be read. */
export async function loadIndustryLeaders(now: Date): Promise<IndustryLeaders> {
  const [universe, spy] = await Promise.all([fetchIndustryUniverse(), getDailyBars("SPY", M3 + 1, undefined, now)]);
  if (spy.bars.length < M3 + 1) throw new Error(`SPY has ${spy.bars.length} daily bars, not the ${M3 + 1} 3 months take`);
  const first = spy.bars[0];
  const last = spy.bars[spy.bars.length - 1];
  const symbols = universe.map((s) => s.symbol);
  const [fromCloses, toCloses] = await Promise.all([getClosesOn(symbols, first.date), getClosesOn(symbols, last.date)]);
  return {
    from: first.date,
    to: last.date,
    ranked: rankIndustries(universe, fromCloses, toCloses, ((last.close - first.close) / first.close) * 100),
    industryOf: new Map(universe.map((s) => [s.symbol, s.industry])),
  };
}

const day = (ymd: string) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).replace(",", "");
const points = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;

/** The strongest industries under their heading, each with the stocks we hold or watch in it; null when ours couldn't be read, which is said. */
export function industryLeadersText(leaders: IndustryLeaders, ourStocks: string[] | null): string {
  const ours = new Map<string, string[]>();
  for (const t of ourStocks ?? []) {
    const industry = leaders.industryOf.get(t);
    if (industry) ours.set(industry, [...(ours.get(industry) ?? []), t]);
  }
  const top = leaders.ranked.slice(0, INDUSTRIES_SHOWN);
  return [
    "## Industries leading the market",
    `The ${leaders.ranked.length} industries with ${INDUSTRY_MIN_STOCKS} or more U.S.-listed stocks of $${INDUSTRY_MIN_MARKET_CAP / 1e6} million or more (Nasdaq's industry names), ranked by their stocks' median 3-month return minus the S&P's, in points, from the close on ${day(leaders.from)} to the close on ${day(leaders.to)}. The ${top.length} strongest, with the stocks we hold or watch in each:`,
    ...top.map((r, i) => `${i + 1}. ${r.industry} ${points(r.vsSpy)} (${r.stocks} stocks)${ourStocks ? `: ${ours.get(r.industry)?.join(", ") ?? "none of ours"}` : ""}`),
    ...(ourStocks ? [] : ["Which of our stocks are in each couldn't be read this run."]),
  ].join("\n");
}
