/**
 * load-market-numbers.ts — reads what the market numbers are made of
 * (market-numbers.ts): one quotes call for the indexes, the sector funds and
 * VIXY; and the 06:30 indicator snapshot's rows for SPY (the regime and its
 * low) and the 11 sector funds (how many are over their 50-day). Read only;
 * never throws: a part that can't be read comes back empty and the text says so.
 */
import type { AlpacaCredentials } from "@/lib/alpaca";
import { getLiveQuotes } from "@/lib/market-data/live-quote";
import { loadIndicatorSnapshots } from "@/lib/market-data/load-indicators";
import { buildMarketNumbers, MARKET_FUNDS, MARKET_SYMBOLS, type MarketNumbers } from "@/lib/market-data/market-numbers";

const warn = (what: string) => (err: unknown) => {
  console.warn(`[market-numbers] ${what} couldn't be read: ${err instanceof Error ? err.message : err}`);
  return null;
};

export async function loadMarketNumbers(args: { now?: Date; creds?: AlpacaCredentials } = {}): Promise<MarketNumbers> {
  const now = args.now ?? new Date();
  const [quotes, charts] = await Promise.all([
    // The trigger check has first claim on quotes (quote-budget.ts).
    getLiveQuotes(MARKET_SYMBOLS, { caller: "other", creds: args.creds, now }),
    loadIndicatorSnapshots([...MARKET_FUNDS], now).catch(warn("the market funds' snapshots")),
  ]);
  return buildMarketNumbers({ now, quotes, spy: charts?.get("SPY") ?? null, funds: charts });
}
