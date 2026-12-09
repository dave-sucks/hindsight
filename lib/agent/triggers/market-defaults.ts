/**
 * The account's three market triggers as every account starts with them
 * (the `Account.marketTriggers` column default, prisma/schema.prisma): the
 * S&P down 2% on the day, up 2%, and its turn up after a fall of 8%. Each
 * runs the Portfolio Manager once for the account (./market.ts). Settings →
 * Triggers shows one row for each, and turns one back on from here.
 * Client-safe.
 */
import { measureOf, shapeOf, isGroup, type When } from "./condition";
import type { Trigger } from "./types";

export const MARKET_TRIGGER_DEFAULTS: readonly Trigger[] = [
  {
    id: "market-fall",
    predicate: { watch: "market", is: "below", value: 2 },
    action: "RUN_PORTFOLIO_MANAGER",
    rationale: "A broad fall moves every holding at once, so the Portfolio Manager reviews the whole account the same day.",
    source: "DEFAULT",
  },
  {
    id: "market-rise",
    predicate: { watch: "market", is: "above", value: 2 },
    action: "RUN_PORTFOLIO_MANAGER",
    rationale: "A broad rise sets off buys on several stocks at once, so the Portfolio Manager reviews the whole account the same day.",
    source: "DEFAULT",
  },
  {
    id: "market-turn",
    predicate: { watch: "market_turn", value: 8 },
    action: "RUN_PORTFOLIO_MANAGER",
    rationale: "Traders buy the turn, not the fall: the first close back over the 20-day after a fall is when the account decides how much to put back to work.",
    source: "DEFAULT",
  },
];

/**
 * Why a trigger can't be one of the account's market triggers: it reads the
 * S&P (one condition, a market measure) and runs the Portfolio Manager. Null
 * when it can. The stored shape checks each number's range.
 */
export function marketTriggerProblem(t: { predicate: When; action: string }): string | null {
  const w = shapeOf(t.predicate);
  if (!w || isGroup(w) || !measureOf(w).account) return "A market trigger reads the S&P: its move on the day, or its turn up after a fall.";
  if (t.action !== "RUN_PORTFOLIO_MANAGER") return "A market trigger runs the Portfolio Manager for the account.";
  return null;
}
