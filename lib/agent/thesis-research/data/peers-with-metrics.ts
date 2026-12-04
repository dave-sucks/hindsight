/**
 * The stock's rivals side by side, read for the Writer's data block before it
 * writes (pull-data.ts): Finnhub's peer list, then each one's size, valuation,
 * revenue growth and return this year. A loader, not a tool: no agent looks it
 * up (expert review 4.4-1). Who leads the group is the Writer's call: no
 * made-up score and no 14-day RSI, which has no edge on a thesis's horizon
 * (expert review 4.4-10).
 *
 * Bounded fan-out (default 5 peers) to keep the quota sane.
 */

import { finnhub } from "@/lib/agent/research-helpers";
import { getBars } from "@/lib/alpaca";

export interface PeerMetrics {
  ticker: string;
  marketCap: number | null;
  peRatio: number | null;
  revenueGrowthYoYPct: number | null;
  ytdReturnPct: number | null;
}

async function fetchPeerMetrics(ticker: string): Promise<PeerMetrics> {
  // Candle data via Alpaca (Finnhub `/stock/candle` is paid-only post-2024).
  const todayISO = new Date().toISOString().slice(0, 10);
  const ytdStartISO = `${new Date().getUTCFullYear()}-01-01`;

  const [profileRes, metricRes, ytdBars] = await Promise.all([
    finnhub(`/stock/profile2?symbol=${ticker}`, 1),
    finnhub(`/stock/metric?symbol=${ticker}&metric=all`, 1),
    getBars(ticker, { start: ytdStartISO, end: todayISO }).catch(() => []),
  ]);

  const profile = profileRes.data as { marketCapitalization?: number } | null;
  const metric = metricRes.data as { metric?: Record<string, number> } | null;

  // Finnhub returns market cap in $M units.
  const marketCap = profile?.marketCapitalization != null ? profile.marketCapitalization * 1e6 : null;
  const peRatio = (metric?.metric?.peNormalizedAnnual ?? metric?.metric?.peBasicExclExtraTTM ?? null) as number | null;
  const revenueGrowthYoYPct = (metric?.metric?.revenueGrowthTTMYoy ?? metric?.metric?.revenueGrowth5Y ?? null) as number | null;
  const ytdReturnPct = ytdBars.length >= 2 ? ((ytdBars[ytdBars.length - 1].close - ytdBars[0].close) / ytdBars[0].close) * 100 : null;

  return { ticker, marketCap, peRatio, revenueGrowthYoYPct, ytdReturnPct };
}

/** The stock and its first `count` peers, each with its numbers; the stock alone when Finnhub has no peers. */
export async function loadPeers(ticker: string, count = 5): Promise<{ ticker: string; peers: string[]; comparison: PeerMetrics[]; errors: string[] }> {
  const T = ticker.toUpperCase();
  const peersRes = await finnhub(`/stock/peers?symbol=${T}`, 2);
  const errors: string[] = [];
  if (peersRes.error) errors.push(`peers: ${peersRes.error}`);

  const rawPeers = Array.isArray(peersRes.data) ? (peersRes.data as string[]) : [];
  const peers = rawPeers
    .map((p) => p.toUpperCase())
    .filter((p) => p && p !== T)
    .slice(0, count);

  const comparison = await Promise.all([T, ...peers].map((t) => fetchPeerMetrics(t)));
  return { ticker: T, peers, comparison, errors };
}
