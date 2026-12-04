/**
 * The market: the S&P 500's move on the day, SPY against its prior close, and
 * its turn up after a fall. The account's own measures: a trigger on one runs
 * the Portfolio Manager once for the account (../../market.ts), and no stock
 * carries it.
 */

import type { MeasureDef } from "../measure";

export const market: MeasureDef = {
  id: "market",
  type: "price",
  label: "S&P move",
  account: true,
  buttons: [
    { is: "below", label: "The S&P is down", means: "the S&P 500 is down that % or more from yesterday's close" },
    { is: "above", label: "The S&P is up", means: "the S&P 500 is up that % or more from yesterday's close" },
  ],
  value: { suffix: "% on the day", placeholder: "2", range: { what: "The S&P's move", unit: "%", over: 0, max: 20 } },
  actions: ["RUN_PORTFOLIO_MANAGER"],
  rises: (c) => (c.is === "above" ? true : c.is === "below" ? false : null),
  fresh: () => ({ watch: "market", is: "below" }),
  fits: (c) => c.value != null && (c.is === "above" || c.is === "below"),
  shape: "The S&P's move is down or up a % on the day.",
};

/**
 * The market's turn up after a fall (expert review 1.10-5, ../../market-turn.ts):
 * the S&P's first close back over its 20-day average after closing that % or
 * more under its 52-week high, once per fall. Read on the close, from two
 * years of SPY's daily closes.
 */
export const marketTurn: MeasureDef = {
  id: "market_turn",
  type: "price",
  label: "S&P turn",
  account: true,
  word: "Closes back over its 20-day after a fall of",
  value: { suffix: "% from its high", placeholder: "8", range: { what: "The fall before the turn", unit: "%", over: 0, max: 50 } },
  actions: ["RUN_PORTFOLIO_MANAGER"],
  onTheClose: true,
  reads: ["closes"],
  says: (c) => `the S&P closes back over its 20-day average for the first time after closing ${c.value ?? "a set"}% or more under its high`,
  rises: () => true,
  fresh: () => ({ watch: "market_turn", value: 8 }),
  fits: (c) => c.value != null && c.is == null,
  shape: "The S&P's turn up takes the % it fell from its high first.",
};
