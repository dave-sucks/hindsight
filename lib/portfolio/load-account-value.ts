/**
 * The account's value now (account-value.ts), read from the broker's cash and shares and the app's prices
 * (lib/market-data/live-quote.ts): the same sum the portfolio snapshot makes, for a read that has no snapshot.
 */

import { getAccount, getAllPositions, type AlpacaCredentials } from "@/lib/alpaca";
import { getLiveQuotes } from "@/lib/market-data/live-quote";
import { accountValueOf } from "@/lib/portfolio/account-value";

/** The account's value now, read from the broker's cash and shares and the app's prices. Null when the broker can't
 * be read: a share of the account is then left unsaid, never divided by a guess.
 */
export async function loadAccountValue(creds?: AlpacaCredentials, now: Date = new Date()): Promise<number | null> {
  const [account, positions] = await Promise.all([getAccount(creds), getAllPositions(creds)]);
  const cash = parseFloat(account.cash);
  if (!Number.isFinite(cash)) return null;
  const tickers = positions.map((p) => p.symbol.toUpperCase());
  const quotes = tickers.length ? await getLiveQuotes(tickers, { caller: "other", creds, now }) : {};
  const value = accountValueOf(
    cash,
    positions.map((p) => {
      const size = Math.abs(parseFloat(p.qty)) || 0;
      const c = quotes[p.symbol.toUpperCase()]?.quote?.c;
      const broker = parseFloat(p.market_value);
      return {
        shares: p.side === "short" ? -size : size,
        avgCost: parseFloat(p.avg_entry_price),
        price: c != null && c > 0 ? c : null,
        brokerValue: Number.isFinite(broker) ? broker : null,
      };
    }),
  );
  return Number.isFinite(value) && value > 0 ? value : null;
}
