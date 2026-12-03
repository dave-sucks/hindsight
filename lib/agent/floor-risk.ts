/**
 * floor-risk.ts — what a holding loses if its floor is hit, against the
 * account (DAV-344, QB ruling — Dave delegated).
 *
 * A new buy is sized so the floor loses about 1% of the account
 * (`sizeByRisk`: equity × riskPct × conviction ÷ |entry − stop|). Nothing
 * checked it again after the buy. CEG, Secular Compounder: priced in June at
 * $250 with a $220 floor; bought 2026-08-13 at $280.33, 10% above the plan,
 * the floor left at June's $220 — 21.5% under the fill. An add on 09-14 took
 * it to 39 shares at $276.90. On 09-30 the floor would have lost $2,219,
 * 2.0% of a $113,065 account, and twenty review fires in two weeks were each
 * answered "hold, business intact" — not one moved the floor.
 *
 * The rule: a holding whose floor would lose more than 1.5 times the
 * analyst's risk per trade (`riskPct`, 1% -> 1.5%) is flagged, and the next
 * run answers it (expert review 3.5-5: it moves with the analyst's sizing,
 * never a second number of its own). So is a holding with no working floor:
 * none on its triggers, or every one fired with the price still past it
 * (3.5-1, NVDA Dec 1). Then all of it is at risk, and the line says so in
 * dollars. The flag states the numbers; how to answer it is the floor-to-fix
 * skill's (lib/agent/engine/skills/floor-to-fix.md). A flag, never a refusal:
 * nothing here sells or moves a level.
 *
 * Measured from what we paid (Position.avgCost x quantity), the way the buy
 * was sized, not from today's price. Every fill, the first buy or an add,
 * rewrites the cost and the share count, so the first read after a fill is
 * checked against that fill.
 *
 * Pure. The floor is the tightest working protective exit the ladder holds
 * (ladder-health), inherited sell rules included.
 */

/** A holding's floor may risk at most this many times the analyst's risk per trade. */
export const FLOOR_RISK_MULTIPLE = 1.5;

/** The risk per trade when the analyst's is unknown: the default setting. */
export const DEFAULT_RISK_PCT = 1;

/** The most of the account a floor may risk, %: 1.5 x the risk per trade. */
export function floorRiskLimitPct(riskPct?: number | null): number {
  return FLOOR_RISK_MULTIPLE * (riskPct != null && riskPct > 0 ? riskPct : DEFAULT_RISK_PCT);
}

/** The chart numbers the flag names as places a floor could go. */
export interface FloorStructure {
  low20?: number | null;
  sma20?: number | null;
  sma50?: number | null;
  sma200?: number | null;
}

export interface FloorRisk {
  /** The working floor. Null when there is none: then all of it is at risk. */
  floorPrice: number | null;
  /** No floor on its triggers, or every one fired with the price still past it. */
  noWorkingFloor: boolean;
  avgCost: number;
  quantity: number;
  /** Dollars lost from cost if the floor is hit. Never negative. With no working floor, what we hold at today's price. */
  lossAtFloor: number;
  equity: number;
  /** lossAtFloor ÷ equity, percent, one decimal. */
  pctOfAccount: number;
  /** The most a floor may risk, % of the account (floorRiskLimitPct). */
  limitPct: number;
  /** Structure between the floor and the price, nearest the price first. */
  structureBelow: Array<{ label: string; price: number }>;
  /** The flag in one sentence, with the numbers. */
  line: string;
}

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const usd0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** "Dec 3", Eastern. */
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

/** "1.5%", "1%", "0.75%". */
const pctWords = (n: number) => `${Number(n.toFixed(2))}%`;

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * The flag, or null when the floor's loss fits (or there is not enough to
 * measure: no position size, no equity, no price).
 */
export function floorTooFar(input: {
  ticker?: string;
  direction: string | null;
  avgCost: number | null;
  quantity: number | null;
  /** The working floor (ladder-health's `workingFloor`); null when there is none. */
  floorPrice: number | null;
  /** The floors that fired with the price still past them (ladder-health's `spentFloors`). */
  spentFloors?: Array<{ price: number; firedAt: string }>;
  equity: number | null;
  currentPrice: number | null;
  /** The analyst's risk per trade, %; the flag's line is 1.5 times it. */
  riskPct?: number | null;
  structure?: FloorStructure | null;
}): FloorRisk | null {
  const { avgCost, quantity, floorPrice, equity } = input;
  if (avgCost == null || !(avgCost > 0) || quantity == null || !(quantity > 0)) return null;
  if (equity == null || !(equity > 0)) return null;
  const working = floorPrice != null && floorPrice > 0 ? floorPrice : null;
  const price = input.currentPrice != null && input.currentPrice > 0 ? input.currentPrice : null;
  if (working == null && price == null) return null;

  const short = input.direction === "SHORT";
  const limitPct = floorRiskLimitPct(input.riskPct);
  const riskWords = pctWords(input.riskPct != null && input.riskPct > 0 ? input.riskPct : DEFAULT_RISK_PCT);
  const lossAtFloor = working != null ? Math.max(0, short ? working - avgCost : avgCost - working) * quantity : quantity * price!;
  const pct = (lossAtFloor / equity) * 100;
  if (working != null && pct <= limitPct) return null;
  const pctOfAccount = Math.round(pct * 10) / 10;

  // Where a floor could go: structure between the floor (or nothing) and the
  // price, on the side the floor sits. The swing low is not in the daily
  // snapshot: get_stock_data has it.
  const at = price ?? avgCost;
  const s = input.structure ?? {};
  const candidates: Array<{ label: string; price: number | null | undefined }> = [
    { label: "20-day low", price: s.low20 },
    { label: "20-day average", price: s.sma20 },
    { label: "50-day average", price: s.sma50 },
    { label: "200-day average", price: s.sma200 },
  ];
  const structureBelow = candidates
    .filter((c): c is { label: string; price: number } => c.price != null && c.price > 0)
    .filter((c) => (short ? c.price > at && (working == null || c.price < working) : c.price < at && (working == null || c.price > working)))
    .map((c) => ({ label: c.label, price: cents(c.price) }))
    .sort((a, b) => (short ? a.price - b.price : b.price - a.price));
  const structureLine = structureBelow.length
    ? ` Structure ${short ? "above" : "below"} the ${usd(at)} price: ${structureBelow.map((x) => `${x.label} ${usd(x.price)}`).join(", ")}.`
    : "";
  const who = input.ticker ? `$${input.ticker}: ` : "";

  if (working == null) {
    // NVDA, Dec 1: its $148 floor had fired, the price sat under it, and the stock read as protected.
    const spent = input.spentFloors ?? [];
    const why = spent.length
      ? `${spent.length > 1 ? "its floors at " : "its floor at "}${spent.map((f) => `${usd(f.price)} (fired ${day(f.firedAt)})`).join(" and ")} ${spent.length > 1 ? "are" : "is"} passed, and a fired floor sells nothing more until a close back ${short ? "under" : "over"} it`
      : "nothing on its triggers sells it";
    const line =
      `${who}No working floor: ${why}. All ${usd0(lossAtFloor)} of the ${quantity} shares is at risk, ` +
      `${pctOfAccount.toFixed(1)}% of the ${usd0(equity)} account.` +
      structureLine;
    return { floorPrice: null, noWorkingFloor: true, avgCost: cents(avgCost), quantity, lossAtFloor: cents(lossAtFloor), equity, pctOfAccount, limitPct, structureBelow, line };
  }

  const line =
    `${input.ticker ? `$${input.ticker}: at` : "At"} the ${usd(working)} floor, ${quantity} shares bought at an average ${usd(avgCost)} lose ${usd0(lossAtFloor)} — ` +
    `${pctOfAccount.toFixed(1)}% of the ${usd0(equity)} account, over the ${pctWords(limitPct)} a floor may risk (1.5 times the ${riskWords} a buy risks).` +
    structureLine;
  return { floorPrice: cents(working), noWorkingFloor: false, avgCost: cents(avgCost), quantity, lossAtFloor: cents(lossAtFloor), equity, pctOfAccount, limitPct, structureBelow, line };
}
