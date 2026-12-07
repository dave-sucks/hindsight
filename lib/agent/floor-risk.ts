/**
 * floor-risk.ts — a holding's floor against the analyst's widest stop, and a
 * holding with no floor left that can sell (DAV-344; expert review F4).
 *
 * Every stop an agent writes on a stock we hold sits inside the analyst's
 * widest stop (the owner's "Stop when buying" %), measured from what we paid
 * (lib/agent/triggers/stop-cap.ts). A stop can still end up past it after it
 * was written: a buy that filled above its plan, an add that raised the
 * average cost. CEG, Secular Compounder: priced in June at $250 with a $220
 * floor, bought 2026-08-13 at $280.33, the floor left at June's $220, 21.5%
 * under the fill, and twenty reviews answered "hold, business intact".
 *
 * The rule is that same limit, read every morning: a floor further under the
 * average cost than the analyst's widest stop is flagged, with the price the
 * limit puts it at. A floor the owner set is his, as stop-cap's rule says,
 * and is never flagged (F4: in 30 days the old 1.5%-of-the-account check
 * flagged only the owner's own CEG, GEV and NVDA floors). A holding with no
 * working floor is flagged whoever set it (3.5-1, NVDA Dec 1): none on its
 * triggers, or every one fired with the price still past it, and the line
 * says in dollars what is at risk. The flag states the numbers; how to answer
 * it is the floor-to-fix skill's (lib/agent/engine/skills/floor-to-fix.md).
 * A flag, never a refusal: nothing here sells or moves a level.
 *
 * Pure. The floor is the tightest working protective exit the ladder holds
 * (ladder-health), inherited sell rules included.
 */

/** Whether the floor is the owner's: one he set on the stock, or a rule it inherits from his settings. Agents' and the buy's floors are not. */
export function isOwnersFloor(t: { source?: string | null; level?: string | null } | null | undefined): boolean {
  if (!t) return false;
  return t.source === "PRINCIPAL" || (t.level != null && t.level !== "THESIS");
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
  /** How far the floor sits under what we paid, %, one decimal. Null with no working floor. */
  underCostPct: number | null;
  /** The analyst's widest stop, % under what we paid. Null with no working floor. */
  widestStopPct: number | null;
  /** Structure between the floor and the price, nearest the price first. */
  structureBelow: Array<{ label: string; price: number }>;
  /** The flag in one sentence, with the numbers. */
  line: string;
}

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const usd0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** "Dec 3", Eastern. */
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

/** "10%", "8.5%". */
const pctWords = (n: number) => `${Number(n.toFixed(2))}%`;

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * The flag, or null when the floor sits inside the widest stop, is the
 * owner's, or there is not enough to measure (no position size, no price).
 */
export function floorTooFar(input: {
  ticker?: string;
  direction: string | null;
  avgCost: number | null;
  quantity: number | null;
  /** The working floor (ladder-health's `workingFloor`); null when there is none. */
  floorPrice: number | null;
  /** The working floor is the owner's (isOwnersFloor): never flagged for its distance. */
  floorIsOwners?: boolean;
  /** The floors that fired with the price still past them (ladder-health's `spentFloors`). */
  spentFloors?: Array<{ price: number; firedAt: string }>;
  /** The account's equity: the no-floor line's share of the account. */
  equity: number | null;
  currentPrice: number | null;
  /** The analyst's widest stop, % under what we paid (its "Stop when buying" %, else the account's). None: no distance check. */
  widestStopPct?: number | null;
  structure?: FloorStructure | null;
}): FloorRisk | null {
  const { avgCost, quantity, floorPrice } = input;
  if (avgCost == null || !(avgCost > 0) || quantity == null || !(quantity > 0)) return null;
  const equity = input.equity != null && input.equity > 0 ? input.equity : null;
  const working = floorPrice != null && floorPrice > 0 ? floorPrice : null;
  const price = input.currentPrice != null && input.currentPrice > 0 ? input.currentPrice : null;
  const short = input.direction === "SHORT";
  const widest = input.widestStopPct != null && input.widestStopPct > 0 ? input.widestStopPct : null;

  let lowest: number | null = null;
  let underCostPct: number | null = null;
  if (working != null) {
    // The same limit and the same measure as stop-cap: a long's floor no lower than
    // the widest stop under what we paid. The owner's floor is his; a short's stop has no cap.
    if (short || input.floorIsOwners || widest == null) return null;
    lowest = cents(avgCost * (1 - widest / 100));
    if (working >= lowest) return null;
    underCostPct = Math.round(((avgCost - working) / avgCost) * 1000) / 10;
  } else if (price == null || equity == null) {
    return null;
  }

  const lossAtFloor = working != null ? Math.max(0, avgCost - working) * quantity : quantity * price!;
  const pctOfAccount = equity != null ? Math.round((lossAtFloor / equity) * 1000) / 10 : 0;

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
      `${pctOfAccount.toFixed(1)}% of the ${usd0(equity!)} account.` +
      structureLine;
    return { floorPrice: null, noWorkingFloor: true, avgCost: cents(avgCost), quantity, lossAtFloor: cents(lossAtFloor), equity: equity!, pctOfAccount, underCostPct: null, widestStopPct: null, structureBelow, line };
  }

  // No stop under today's price fits inside the limit: the stop-cap refusal says the same.
  const noneFits = price != null && lowest! >= price ? ` No floor under today's ${usd(price)} fits inside it.` : "";
  const line =
    `${input.ticker ? `$${input.ticker}: the` : "The"} ${usd(working)} floor is ${underCostPct!.toFixed(1)}% under the ${usd(avgCost)} we paid, ` +
    `further than this analyst's widest stop of ${pctWords(widest!)} (${usd(lowest!)}).` +
    noneFits +
    structureLine;
  return { floorPrice: cents(working), noWorkingFloor: false, avgCost: cents(avgCost), quantity, lossAtFloor: cents(lossAtFloor), equity: equity ?? 0, pctOfAccount, underCostPct, widestStopPct: widest, structureBelow, line };
}
