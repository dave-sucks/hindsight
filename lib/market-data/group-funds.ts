/**
 * group-funds: each stock's group fund as the trigger check reads it (expert review 1.15,
 * g-group-turn-measure). The fund is the stock's GICS industry's, else its sector's
 * (`gicsFundFor`, the one place a stock's fund is chosen); its numbers are its own 06:30
 * snapshot, the funds the morning job keeps (`MARKET_FUNDS`). A stock not yet classified,
 * or a fund whose numbers didn't load, has none: its group's-fund conditions read false.
 */
import { gicsFundFor } from "@/lib/universe/gics";
import { getStockGics } from "@/lib/universe/stock-gics";
import { ensureIndicatorSnapshots } from "@/lib/market-data/ensure-snapshots";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";

/** Each ticker's group fund and that fund's snapshot; a ticker with no fund is missing from the map. */
export async function loadGroupFunds(tickers: readonly string[], now: Date = new Date()): Promise<Map<string, { symbol: string; snapshot: IndicatorSnapshot }>> {
  const out = new Map<string, { symbol: string; snapshot: IndicatorSnapshot }>();
  if (tickers.length === 0) return out;
  const gics = await getStockGics(tickers);
  const fundOf = new Map<string, string>();
  for (const [ticker, g] of gics) {
    const f = gicsFundFor(g.place.subIndustry.code);
    if (f) fundOf.set(ticker, f.fund);
  }
  if (fundOf.size === 0) return out;
  const snaps = await ensureIndicatorSnapshots([...new Set(fundOf.values())], { now });
  for (const [ticker, symbol] of fundOf) {
    const snapshot = snaps.get(symbol);
    if (snapshot) out.set(ticker, { symbol, snapshot });
  }
  return out;
}
