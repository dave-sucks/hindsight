/**
 * Wall Street's price targets, ratings and EPS estimates: the targets from
 * SentiSense's free API, the buys, holds and sells from Finnhub's
 * recommendation trends, the estimates from Alpha Vantage's free API. This
 * file is the calls, the parsers and the words, with no database; the store is
 * street-consensus-store.ts.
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

/** One EpsEstimate row as stored, and as get_stocks carries it on `row.epsEstimate`: the analysts' average for the next quarter to report and for the fiscal year it is in, null where the source has none. */
export interface EpsEstimateFacts {
  ticker: string;
  /** New York date of the pull. */
  asOf: string;
  currency: string;
  quarterEnd: string | null;
  quarterEps: number | null;
  quarterEpsMonthAgo: number | null;
  yearEnd: string | null;
  yearEps: number | null;
  yearEpsMonthAgo: number | null;
}

/** One quarter or year of Alpha Vantage's EARNINGS_ESTIMATES. Its counts of analysts raising and cutting are not read: on 5 of 15 stocks they said the opposite of the average (2026-12-21). */
export interface EstimateRow {
  /** The period's last day. */
  date: string;
  /** "fiscal quarter" or "fiscal year". */
  horizon: string;
  eps_estimate_average: string | null;
  eps_estimate_average_30_days_ago: string | null;
}

/** Alpha Vantage's reply for a stock, as received. Throws with no key or on a refusal. A refusal comes back as 200 with a message that repeats the key, so none of it is in the error. */
export async function alphaVantageReply(ticker: string): Promise<{ estimates?: EstimateRow[] }> {
  const key = process.env.ALPHA_VANTAGE_API_KEY;
  if (!key) throw new Error("ALPHA_VANTAGE_API_KEY is not set");
  const res = await fetch(`https://www.alphavantage.co/query?function=EARNINGS_ESTIMATES&symbol=${encodeURIComponent(ticker.toUpperCase())}&apikey=${key}`, {
    signal: AbortSignal.timeout(4_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`alphavantage HTTP ${res.status}`);
  const json = (await res.json()) as { estimates?: EstimateRow[] };
  if (!json.estimates && Object.keys(json).length > 0) throw new Error("alphavantage refused: the key, 25 a day or 1 a second");
  return json;
}

/** A stock's estimates, every quarter and year Alpha Vantage has; none is an answer. */
export async function alphaVantageEstimates(ticker: string): Promise<EstimateRow[]> {
  return (await alphaVantageReply(ticker)).estimates ?? [];
}

/** Of one stock's stored pulls, the latest stored before `moment`; null when none was. */
export function latestPullBefore<P extends { pulledAt: Date }>(pulls: P[], moment: Date): P | null {
  return pulls.filter((p) => p.pulledAt < moment).sort((a, b) => b.pulledAt.getTime() - a.pulledAt.getTime())[0] ?? null;
}

/** Whether a stored pull's payload carries the vendor's quarters and years, each with its last day and its horizon. */
export function hasEstimates(payload: unknown): payload is { estimates: Pick<EstimateRow, "date" | "horizon">[] } {
  const rows = (payload as { estimates?: unknown } | null)?.estimates;
  return Array.isArray(rows) && rows.every((r) => typeof r?.date === "string" && typeof r?.horizon === "string");
}

/**
 * The quarter the next report covers, and the fiscal year it is in: the last
 * quarter to end between the last report and the next, or with none between,
 * the first to end after the last report (the source dates quarters by month
 * end, and Costco reports the quarter to May 31 on May 27).
 */
export function readEstimates(rows: EstimateRow[], nextReport: string | null, lastReport: string | null): Omit<EpsEstimateFacts, "ticker" | "asOf" | "currency"> {
  const num = (v: string | null | undefined) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
  const of = (kind: "quarter" | "year") => rows.filter((r) => r.horizon.includes(kind)).sort((a, b) => a.date.localeCompare(b.date));
  const ahead = of("quarter").filter((q) => !lastReport || q.date > lastReport);
  const quarter = ahead.filter((q) => nextReport && q.date < nextReport).at(-1) ?? ahead[0];
  const year = quarter && of("year").find((y) => y.date >= quarter.date);
  return {
    quarterEnd: quarter?.date ?? null,
    quarterEps: num(quarter?.eps_estimate_average),
    quarterEpsMonthAgo: num(quarter?.eps_estimate_average_30_days_ago),
    yearEnd: year?.date ?? null,
    yearEps: num(year?.eps_estimate_average),
    yearEpsMonthAgo: num(year?.eps_estimate_average_30_days_ago),
  };
}

/** The estimates, unless the company has reported since they were pulled: their quarter is then not the next one. */
export function currentEstimate(e: EpsEstimateFacts | null | undefined, lastReport: string | null | undefined): EpsEstimateFacts | null {
  return e && (!lastReport || e.asOf > lastReport) ? e : null;
}

/** Each estimate and how it moved: "$4.97, from $3.83 30 days ago". */
export function estimateMoves(e: EpsEstimateFacts): { quarter: string | null; year: string | null } {
  const money = (v: number) => `${v <= -0.005 ? "-" : ""}${e.currency === "USD" ? "$" : `${e.currency} `}${Math.abs(v).toFixed(2)}`;
  const moved = (now: number | null, ago: number | null) =>
    now == null ? null : money(now) + (ago == null ? "" : money(ago) === money(now) ? ", unchanged in 30 days" : `, from ${money(ago)} 30 days ago`);
  return { quarter: moved(e.quarterEps, e.quarterEpsMonthAgo), year: moved(e.yearEps, e.yearEpsMonthAgo) };
}

/** The estimates in words: "quarter to Feb 2027 $4.97, from $3.83 30 days ago; year to Aug 2027 $22.09, …". The source can take a week or more to catch up with a report, and the words say so. */
export function estimateText(e: EpsEstimateFacts | null | undefined): string {
  if (!e) return "none on file";
  const month = (end: string) => new Date(`${end}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  const { quarter, year } = estimateMoves(e);
  const periods = [...(e.quarterEnd && quarter ? [`quarter to ${month(e.quarterEnd)} ${quarter}`] : []), ...(e.yearEnd && year ? [`year to ${month(e.yearEnd)} ${year}`] : [])];
  if (periods.length === 0) return "none on file";
  return `${periods.join("; ")} (as of ${e.asOf.slice(5)}; can trail a report by a week or more)`;
}

/** New York's date (YYYY-MM-DD). */
export function nyDay(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/** Whole dollars when the range tops $100, cents below: one format per line. */
const usdBy = (high: number) => (v: number) => (high >= 100 ? `$${Math.round(v).toLocaleString("en-US")}` : `$${v.toFixed(2)}`);

/** The row's Street line, from `row.street` (and `row.streetMonthAgo` when a month of rows exists) and `row.epsEstimate`: ratings, the target range and average, which way the average moved, the EPS estimates. Wall Street's numbers only; the house has no target to set beside them. */
export function streetLine(row: Record<string, unknown>): string | null {
  const s = row.street as StreetFacts | null | undefined;
  const estimate = row.epsEstimate as EpsEstimateFacts | null | undefined;
  const estimates = `EPS estimates: ${estimateText(estimate)}`;
  if (!s || typeof s !== "object" || typeof s.targetAvg !== "number") return estimate?.quarterEps != null ? estimates : null;
  const usd = usdBy(s.targetHigh);
  const ago = row.streetMonthAgo as StreetFacts | null | undefined;
  const moved = ago && typeof ago.targetAvg === "number" && Math.abs(ago.targetAvg - s.targetAvg) >= 0.005 ? `, from ${usd(ago.targetAvg)} a month ago` : "";
  return [
    `${s.buy} buy / ${s.hold} hold / ${s.sell} sell`,
    `targets ${usd(s.targetLow)}–${usd(s.targetHigh)}, avg ${usd(s.targetAvg)}${moved} (as of ${String(s.asOf).slice(5)})`,
    estimates,
  ].join(" · ");
}
