/**
 * Wall Street's price targets and ratings: the targets from SentiSense's free
 * API, the buys, holds and sells from Finnhub's recommendation trends. This
 * file is the calls, the parser and the words, with no database; the store is
 * street-consensus-store.ts. No source we hold has estimate revisions or a
 * full year's EPS estimate, and the words say so.
 */

/** One StreetConsensus row as stored, and as get_stocks carries it on `row.street`. */
export interface StreetFacts {
  ticker: string;
  /** New York date SentiSense last refreshed the targets, not the day we asked. */
  asOf: string;
  targetLow: number;
  targetAvg: number;
  targetHigh: number;
  /** How many analysts set a target; the ratings are a separate, larger group. */
  analysts: number;
  buy: number;
  hold: number;
  sell: number;
}

/** One SentiSense call. Throws with no key, on a non-200, or after 2 seconds; the error never holds the key. */
async function sentisense(path: string, caching: Pick<RequestInit, "cache" | "next">): Promise<unknown> {
  const key = process.env.SENTISENSE_API_KEY;
  if (!key) throw new Error("SENTISENSE_API_KEY is not set");
  const res = await fetch(`https://app.sentisense.ai/api/v1${path}`, {
    headers: { "X-SentiSense-API-Key": key },
    signal: AbortSignal.timeout(2_000),
    ...caching,
  });
  if (!res.ok) throw new Error(`sentisense ${path} HTTP ${res.status}`);
  return res.json();
}

/** The stocks SentiSense follows, one call kept for a day: asking for one it doesn't costs a call and answers 404. */
export async function sentisenseStocks(): Promise<Set<string>> {
  const list = await sentisense("/stocks", { next: { revalidate: 86_400 } });
  if (!Array.isArray(list) || list.length === 0) throw new Error("sentisense /stocks: no list");
  return new Set(list as string[]);
}

/** A stock's targets now. Throws when any of them is missing. */
export async function sentisenseTargets(ticker: string) {
  return readTargets(await sentisense(`/analyst/${encodeURIComponent(ticker.toUpperCase())}/consensus`, { cache: "no-store" }));
}

export function readTargets(json: unknown): Pick<StreetFacts, "asOf" | "targetLow" | "targetAvg" | "targetHigh" | "analysts"> {
  const data = (json as { data?: Record<string, unknown> | null } | null)?.data;
  const num = (key: string) => {
    const v = data?.[key];
    if (typeof v !== "number" || !(v > 0)) throw new Error(`sentisense consensus: no ${key}`);
    return v;
  };
  const updated = new Date(String(data?.updatedAt));
  if (Number.isNaN(updated.getTime())) throw new Error("sentisense consensus: no updatedAt");
  return { asOf: nyDay(updated), targetLow: num("targetLow"), targetAvg: num("targetMean"), targetHigh: num("targetHigh"), analysts: num("numberOfAnalysts") };
}

/** Finnhub's /stock/recommendation, one row a month: the newest month as buys, holds and sells; null when it has none. */
export function readRatings(rows: unknown): { buy: number; hold: number; sell: number; period: string | null } | null {
  type Month = Partial<Record<"strongBuy" | "buy" | "hold" | "sell" | "strongSell", number>> & { period?: string };
  const [m] = (Array.isArray(rows) ? (rows as Month[]) : []).slice().sort((a, b) => (b.period ?? "").localeCompare(a.period ?? ""));
  if (!m) return null;
  const buy = (m.strongBuy ?? 0) + (m.buy ?? 0);
  const hold = m.hold ?? 0;
  const sell = (m.sell ?? 0) + (m.strongSell ?? 0);
  return buy + hold + sell > 0 ? { buy, hold, sell, period: m.period ?? null } : null;
}

/** New York's date (YYYY-MM-DD). */
export function nyDay(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/** Whole dollars when the range tops $100, cents below: one format per line. */
const usdBy = (high: number) => (v: number) => (high >= 100 ? `$${Math.round(v).toLocaleString("en-US")}` : `$${v.toFixed(2)}`);

/** The row's Street line, from `row.street` (and `row.streetMonthAgo` when a month of rows exists): ratings, the target range and average, which way the average moved. Wall Street's numbers only; the house has no target to set beside them. */
export function streetLine(row: Record<string, unknown>): string | null {
  const s = row.street as StreetFacts | null | undefined;
  if (!s || typeof s !== "object" || typeof s.targetAvg !== "number") return null;
  const usd = usdBy(s.targetHigh);
  const ago = row.streetMonthAgo as StreetFacts | null | undefined;
  const moved = ago && typeof ago.targetAvg === "number" && Math.abs(ago.targetAvg - s.targetAvg) >= 0.005 ? `, from ${usd(ago.targetAvg)} a month ago` : "";
  return [
    `${s.buy} buy / ${s.hold} hold / ${s.sell} sell`,
    `targets ${usd(s.targetLow)}–${usd(s.targetHigh)}, avg ${usd(s.targetAvg)}${moved} (as of ${String(s.asOf).slice(5)})`,
    "EPS estimate revisions: unknown, no source",
  ].join(" · ");
}
