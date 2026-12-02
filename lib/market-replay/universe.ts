/**
 * The liquid universe a market replay screens each morning: a US common
 * stock over a market-cap floor and a dollar-volume floor, both read from the
 * sessions before that day. Pure.
 */
import type { DailyBar } from "@/lib/market-data/price-structure";

/** Market cap that morning, in dollars: today's cap scaled by the price then. Share count is taken as today's. */
export const MIN_MARKET_CAP = 1e9;
/** Average dollar volume over the last 50 completed sessions. */
export const MIN_DOLLAR_VOLUME = 20e6;
export const DOLLAR_VOLUME_SESSIONS = 50;

export const UNIVERSE_WORDS = `US common stocks and REITs listed on the NYSE, Nasdaq or NYSE American, with a market cap of at least $${MIN_MARKET_CAP / 1e9}B and an average dollar volume of at least $${MIN_DOLLAR_VOLUME / 1e6}M over the last ${DOLLAR_VOLUME_SESSIONS} sessions, both as of the session before each day`;

/** A stock's listing today: its market cap and the price that cap is at. */
export interface Listing {
  marketCap: number;
  price: number;
}

/**
 * Is the stock in the universe on the morning of bars[i].date: `i` is the
 * day's index in its own split-adjusted bars, so bars[0..i-1] are the
 * sessions known that morning. The cap scales today's with the last close
 * known then (split-adjusted bars are in today's shares).
 */
export function liquidOn(bars: DailyBar[], i: number, listing: Listing): boolean {
  if (i < DOLLAR_VOLUME_SESSIONS || !(listing.price > 0)) return false;
  const last = bars[i - 1];
  if ((listing.marketCap * last.close) / listing.price < MIN_MARKET_CAP) return false;
  let dollars = 0;
  for (let j = i - DOLLAR_VOLUME_SESSIONS; j < i; j++) dollars += bars[j].close * bars[j].volume;
  return dollars / DOLLAR_VOLUME_SESSIONS >= MIN_DOLLAR_VOLUME;
}
