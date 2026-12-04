/**
 * Position sizing — three plain settings on the analyst, one helper.
 *
 *   Smallest trade   (AgentConfig.minPositionSize)  — a buy is never less.
 *   Largest trade    (AgentConfig.maxPositionSize)  — a buy is never more;
 *                                                     HIGH conviction
 *                                                     buys exactly this.
 *   Most in one stock (AgentConfig.maxPositionTotal) — adding to a winner
 *                                                     stops here.
 *
 * Until 2026-09-08 there were two more numbers: `realMaxPosition`, a
 * "live promotion cap" that was a second largest-trade applying only to
 * live money (and only mattered when it was lower — one analyst), and a
 * hidden ×2 constant that decided how far adds could grow a position. Both
 * are gone: the cap folded into the largest trade, the constant became the
 * third setting so the principal can see and change it.
 *
 * The tool gate (place_trade / manage_position) and the Settings UI both
 * call these helpers, so the number on screen is the number that rejects
 * a trade.
 *
 * Since DAV-251 the three dollar limits are the CLAMP, not the picker: a
 * buy with no explicit size is sized by risk — how much is lost if the stop
 * hits — from the one setting `AgentConfig.riskPct` (sizeByRisk below).
 * MU was ~$16k over a 14% stop (−$2,290); at 1% risk the same trade is
 * ~$7k and costs ~$1,000 at the stop. Playbook E4.
 */

import type { Setup } from "@/lib/agent/knowledge/setups";

import {
  BINARY_RISK_MULTIPLIER,
  PORTFOLIO_HEAT_PCT,
  MAX_NAMES_PER_INDUSTRY,
} from "@/lib/agent/knowledge/setups";

export { PORTFOLIO_HEAT_PCT, MAX_NAMES_PER_INDUSTRY };

/**
 * Fallback per-entry cap when an analyst has no largest trade configured at
 * all. Matches place_trade's historical inline fallback.
 */
export const DEFAULT_POSITION_CAP = 5000;

/**
 * "Most in one stock" when the setting is unset (0/undefined): twice the
 * largest trade — the value every existing analyst was backfilled with.
 */
const DEFAULT_TOTAL_MULTIPLE = 2;

export interface PositionBandInput {
  /** AgentConfig.minPositionSize — the smallest trade. 0/undefined = no floor. */
  minPositionSize?: number;
  /** AgentConfig.maxPositionSize — the largest trade. */
  maxPositionSize?: number;
  /** AgentConfig.maxPositionTotal — most in one stock; an entry never exceeds it. */
  maxPositionTotal?: number;
}

export interface PositionBand {
  /** Smallest notional a single entry may be. 0 = no floor. */
  floor: number;
  /** Largest notional a single entry may be: the largest trade, or most in one stock when that is lower. */
  ceiling: number | null;
  /**
   * True when the configured smallest trade sits above the largest — a
   * misconfiguration; the band collapses to the largest trade instead of
   * refusing every buy as both too small and too big.
   */
  floorClampedByCeiling: boolean;
  /** True when most in one stock, not the largest trade, is the ceiling. */
  ceilingIsTotal?: boolean;
}

const positive = (n: number | undefined): number | null => (n != null && Number.isFinite(n) && n > 0 ? n : null);

export function positionBand(input: PositionBandInput): PositionBand {
  const { minPositionSize } = input;
  // An entry never exceeds most in one stock: a first buy above it would
  // refuse every add after it.
  const largest = positive(input.maxPositionSize);
  const total = positive(input.maxPositionTotal);
  const ceiling = largest != null && total != null ? Math.min(largest, total) : (largest ?? total);
  const rawFloor =
    minPositionSize != null && Number.isFinite(minPositionSize) && minPositionSize > 0
      ? minPositionSize
      : 0;
  const floorClampedByCeiling = ceiling != null && rawFloor > ceiling;
  return {
    floor: floorClampedByCeiling ? (ceiling as number) : rawFloor,
    ceiling,
    floorClampedByCeiling,
    ceilingIsTotal: total != null && (largest == null || total < largest),
  };
}

/**
 * The most this analyst may hold in one stock (cost basis + a pending add).
 * The setting when it is set; otherwise twice the largest trade. The
 * smallest-trade floor deliberately does NOT apply to adds — a $2k add onto
 * a $12k winner is a legitimate scale-in, not an undersized position.
 */
export function positionTotalCap(opts: {
  maxPositionSize?: number;
  maxPositionTotal?: number;
}): number {
  return positive(opts.maxPositionTotal) ?? (positive(opts.maxPositionSize) ?? DEFAULT_POSITION_CAP) * DEFAULT_TOTAL_MULTIPLE;
}

// ─── Entry size from the analyst's settings ─────────────────────────────────

/**
 * How much a new position is, in dollars: the analyst's own band, placed by
 * conviction. A normal thesis buys the smallest trade the analyst allows;
 * a HIGH conviction thesis buys the largest.
 *
 * This replaces `Thesis.targetSizePct` (DAV-237, 2026-09-08): a percent of
 * portfolio the AGENT wrote on every thesis, which nothing but two refusal
 * gates ever read — place_trade always sized from the agent's `notional`
 * and clamped it to this band. Two numbers from the model, one from the
 * principal, and the principal's was the only one that ever bound. CYTK's
 * 4% guess under a $5,000 floor blocked a real buy crossing on 09-08.
 */
export function entrySizeForConviction(opts: {
  conviction?: string | null;
  band: PositionBand;
}): number {
  const { floor, ceiling } = opts.band;
  const largest = ceiling ?? (floor > 0 ? floor : DEFAULT_POSITION_CAP);
  const smallest = floor > 0 ? floor : largest;
  return opts.conviction === "HIGH" ? largest : smallest;
}

// ─── Entry size from risk (DAV-251) ─────────────────────────────────────────

/** Risk per trade when an analyst has none set, % of equity (DAV-245 ruling 2). */
export const DEFAULT_RISK_PCT = 1;

/** A saved risk per trade, held to 0.1–3% so a typo (10 for 1.0) can't size a buy at ten times the risk. */
export function boundRiskPct(value: unknown): number {
  const n = value == null || value === "" ? NaN : Number(value);
  return Number.isFinite(n) ? Math.min(Math.max(n, 0.1), 3) : DEFAULT_RISK_PCT;
}

/** Conviction scales the risk, not the dollars (DAV-245 ruling 2). Constants, not settings. */
export const CONVICTION_RISK_MULTIPLIER: Record<string, number> = {
  LOW: 0.5,
  MEDIUM: 0.75,
  HIGH: 1,
};

/**
 * In a cautious or risk-off market new buys and adds are half size (playbook Part C; risk-off since expert
 * review 4.1: O'Neil and Minervini cut size as the market weakens, and full size in the weaker market was
 * backwards).
 */
export const WEAK_MARKET_SIZE_MULTIPLIER = 0.5;

/**
 * An add is half the entry's risk-sized shares (O'Neil's pyramid: 50% of
 * the position first, then 30%, then 20% — the first add is smaller than
 * the entry). One constant, not a setting (DAV-317).
 */
export const ADD_RISK_FRACTION = 0.5;

export type Regime = "RISK_ON" | "CAUTION" | "RISK_OFF";

/**
 * What the market does to a new buy's size: the one place it is decided. The
 * sizing below and the market line every agent reads (lib/agent/regime.ts)
 * both read it, so the line says what the app does.
 */
export function regimeSizeMultiplier(regime: Regime | null | undefined): number {
  return regime === "CAUTION" || regime === "RISK_OFF" ? WEAK_MARKET_SIZE_MULTIPLIER : 1;
}

/** The market's halving in the sizing line's words (" × 0.5 for a risk-off market"); empty when it does nothing. */
function regimeWords(regime: Regime | null | undefined): string {
  const mult = regimeSizeMultiplier(regime);
  if (mult === 1) return "";
  return ` × ${mult} for a ${regime === "RISK_OFF" ? "risk-off" : "cautious"} market`;
}

export interface RiskSizingInput {
  /** Account equity, dollars. */
  equity: number;
  /** AgentConfig.riskPct — % of equity at risk on a normal (HIGH) buy. */
  riskPct?: number | null;
  conviction?: string | null;
  entry: number;
  stop: number;
  direction?: "LONG" | "SHORT";
  /** A dated binary event (PDUFA, readout) — risk is halved. */
  binary?: boolean;
  /** The stock's playbook: one the owner sized down (riskMultiplier with its riskWhy) is cut here (buyRiskCut). */
  setup?: Pick<Setup, "riskMultiplier" | "riskWhy"> | null;
  regime?: Regime | null;
  band: PositionBand;
}

export interface RiskSizing {
  shares: number;
  notional: number;
  /** Dollars lost if the stop hits, at the final size. */
  riskDollars: number;
  /** riskDollars as % of equity. */
  riskPctOfEquity: number;
  /** What the formula alone asked for, before the dollar limits. */
  formulaNotional: number;
  /** Which dollar limit moved the size, if one did. Only the largest trade does: a size under the smallest trade stays (expert review 4.1). */
  clampedBy: "LARGEST_TRADE" | null;
  /** True when the size is under the analyst's smallest trade: risk per trade wins, and the line says so. */
  underSmallest: boolean;
  /** One sentence for the proposal: the arithmetic, in dollars. */
  line: string;
}

const $ = (n: number) => `$${Math.round(n).toLocaleString()}`;

/** The stop-when-buying line: the buy price less the percent, in cents (lib/trading/auto-stop.ts). */
export function autoStopPrice(buyPrice: number, pct: number): number {
  return Math.round(buyPrice * (1 - pct / 100) * 100) / 100;
}

/**
 * The stop a buy is sized off. With stop when buying on, a long buy uses the
 * wider of the plan's floor and the setting's line, so a loss at the hard line
 * stays within the risk per trade. `line` says so when the setting widened it.
 */
export function sizingStop(input: {
  entry: number;
  stop: number;
  direction?: "LONG" | "SHORT";
  autoStop?: { on: boolean; pct: number } | null;
}): { stop: number; line: string | null } {
  const { entry, stop, autoStop } = input;
  if (!autoStop?.on || input.direction === "SHORT" || !(stop > 0 && stop < entry)) return { stop, line: null };
  const line = autoStopPrice(entry, autoStop.pct);
  if (!(line < stop)) return { stop, line: null };
  return {
    stop: line,
    line: `Sized off the ${autoStop.pct}% stop-when-buying line at $${line.toFixed(2)}, wider than the $${stop.toFixed(2)} floor.`,
  };
}

/**
 * The one cut for what a buy is: a bet into an all-or-nothing event
 * (BINARY_RISK_MULTIPLIER), or a playbook the owner sized down until it shows
 * an edge (its riskMultiplier, with the riskWhy the line says). Never both: the
 * smaller wins, so a pre-catalyst buy is halved once. The entry, the add and
 * the second half all read it.
 */
export function buyRiskCut(p: { binary?: boolean; setup?: Pick<Setup, "riskMultiplier" | "riskWhy"> | null }): { mult: number; words: string } {
  const binaryMult = p.binary ? BINARY_RISK_MULTIPLIER : 1;
  const playbookMult = p.setup?.riskWhy && p.setup.riskMultiplier > 0 && p.setup.riskMultiplier < 1 ? p.setup.riskMultiplier : 1;
  if (playbookMult < binaryMult) return { mult: playbookMult, words: ` × ${playbookMult} ${p.setup!.riskWhy}` };
  if (p.binary) return { mult: BINARY_RISK_MULTIPLIER, words: ` × ${BINARY_RISK_MULTIPLIER} for an all-or-nothing event` };
  return { mult: 1, words: "" };
}

/**
 * shares = (equity × riskPct × conviction × cut × regime) ÷ |entry − stop|,
 * clamped inside the analyst's smallest / largest trade.
 *
 * Returns null when there is no usable stop distance (stop on the wrong side
 * of entry, or equity unknown) — the caller falls back to the band placed by
 * conviction and says so. Never refuses: over the largest trade it is capped
 * and the line says so. Under the smallest trade it stays at the risk rule's
 * size and the line says so (expert review 4.1, the owner's call): raising it
 * put PRAX's all-or-nothing FDA bet at $823 at risk when the rule meant $376.
 * The smallest trade still sizes a buy the risk rule can't size (no floor, no
 * account reading: entrySizeForConviction).
 */
export function sizeByRisk(input: RiskSizingInput): RiskSizing | null {
  const { equity, entry, stop, band } = input;
  const isLong = input.direction !== "SHORT";
  const perShare = isLong ? entry - stop : stop - entry;
  if (!(equity > 0) || !(entry > 0) || !(perShare > 0)) return null;

  const riskPct = input.riskPct != null && input.riskPct > 0 ? input.riskPct : DEFAULT_RISK_PCT;
  const conviction = (input.conviction ?? "MEDIUM").toUpperCase();
  const convictionMult = CONVICTION_RISK_MULTIPLIER[conviction] ?? CONVICTION_RISK_MULTIPLIER.MEDIUM;
  const cut = buyRiskCut(input);
  const regimeMult = regimeSizeMultiplier(input.regime);

  const targetRisk = equity * (riskPct / 100) * convictionMult * cut.mult * regimeMult;
  const formulaShares = Math.floor(targetRisk / perShare);
  const formulaNotional = formulaShares * entry;

  let shares = formulaShares;
  let clampedBy: RiskSizing["clampedBy"] = null;
  if (band.ceiling != null && formulaNotional > band.ceiling) {
    shares = Math.floor(band.ceiling / entry);
    clampedBy = "LARGEST_TRADE";
  }
  shares = Math.max(1, shares);
  const notional = shares * entry;
  const riskDollars = shares * perShare;
  const riskPctOfEquity = (riskDollars / equity) * 100;
  const underSmallest = clampedBy == null && band.floor > 0 && notional < band.floor;

  // In plain words (lib/agent/voice.ts): the shares and dollars first,
  // then the arithmetic, every number kept.
  const word = conviction.toLowerCase();
  const math =
    `${riskPct}% of the ${$(equity)} account` +
    (convictionMult === 1 ? ` at ${word} conviction` : ` × ${convictionMult} for ${word} conviction`) +
    cut.words +
    regimeWords(input.regime) +
    ` = ${$(targetRisk)} at risk, over $${perShare.toFixed(2)} to the stop`;
  const atStop = `At the stop this loses ${$(riskDollars)}, ${riskPctOfEquity.toFixed(2)}% of the account`;
  let line: string;
  if (clampedBy === "LARGEST_TRADE") {
    line =
      `${shares} shares, ${$(notional)}, capped at ${band.ceilingIsTotal ? "the most this analyst may hold in one stock" : "this analyst's largest trade"}. ` +
      `Risk alone said ${formulaShares} shares (${$(formulaNotional)}): ${math}. ${atStop}.`;
  } else if (underSmallest) {
    line =
      `${shares} shares, ${$(notional)}, sized by risk: ${math}. ` +
      `That is under this analyst's smallest trade (${$(band.floor)}); the risk per trade decides the size.`;
  } else {
    line = `${shares} shares, ${$(notional)}, sized by risk: ${math}.`;
  }
  return { shares, notional, riskDollars, riskPctOfEquity, formulaNotional, clampedBy, underSmallest, line };
}

/**
 * The second half of a playbook that buys in two equal halves (`addSize: "SAME_AS_FIRST"`): the dollars of the
 * holding's filled OPEN order, cut as any buy is (buyRiskCut) or in a cautious or risk-off market, and never over the
 * largest trade. `orders` are the holding's filled orders. Null once it has a filled add, or when the first buy
 * can't be read: that add takes the ordinary half-risk size.
 */
export function secondHalfSize(p: {
  orders: Array<{ intent: string | null; filledQty: number | null; filledPrice: number | null }>;
  binary: boolean;
  setup?: Pick<Setup, "riskMultiplier" | "riskWhy"> | null;
  regime: Regime | null;
  ceiling: number | null;
}): { notional: number; line: string } | null {
  const opens = p.orders.filter((o) => o.intent === "OPEN");
  if (opens.length !== 1 || p.orders.some((o) => o.intent === "ADD")) return null;
  const first = (opens[0].filledQty ?? 0) * (opens[0].filledPrice ?? 0);
  if (!Number.isFinite(first) || !(first > 0)) return null;
  const cut = buyRiskCut(p);
  const halved = first * cut.mult * regimeSizeMultiplier(p.regime);
  const capped = p.ceiling != null && halved > p.ceiling;
  const notional = Math.round((capped ? (p.ceiling as number) : halved) * 100) / 100;
  const line =
    `Add: ${$(notional)}, the second half, from the ${$(first)} the first half cost` +
    cut.words +
    regimeWords(p.regime) +
    (capped ? ", capped at this analyst's largest trade" : "") +
    ".";
  return { notional, line };
}

/**
 * The stop's two rules can't both hold: the playbook's closest distance, in ATR, is past the analyst's widest
 * stop, so every stop breaks one of them. The refusal says so once, with no stop left to try. Null when a legal
 * stop exists or the ATR is unknown.
 */
export function noLegalFloor(p: { setup: Setup; entry: number; atr: number | null; widestPct: number }): string | null {
  const { minAtr } = p.setup.sale;
  if (p.atr == null || !(p.atr > 0) || !(p.entry > 0)) return null;
  const closest = minAtr * p.atr;
  const pct = (closest / p.entry) * 100;
  if (pct <= p.widestPct) return null;
  return `the stock moves too much for this analyst's ${p.widestPct}% widest stop right now: ${minAtr} ATR is $${closest.toFixed(2)}, ${pct.toFixed(1)}% of the $${p.entry.toFixed(2)} buy, so no stop can be at least ${minAtr} ATR away and within ${p.widestPct}%. Keep watching it until its daily range narrows`;
}

/**
 * The rules for the sale a buy names (`sell_if_below`): at least the playbook's closest distance in ATR from the
 * buy (the account's override applies), and never wider than the analyst's widest stop (its stop-when-buying %,
 * expert review 1.12-1). Null when the sale keeps them; the ATR rule is skipped when the ATR is unknown.
 */
export function saleRuleProblem(p: { setup: Setup; entry: number; stop: number; atr: number | null; widestPct: number }): string | null {
  const dist = Math.abs(p.entry - p.stop);
  const $ = (n: number) => `$${n.toFixed(2)}`;
  const { minAtr } = p.setup.sale;
  if (p.atr != null && p.atr > 0 && dist < minAtr * p.atr) {
    return `the sale ${$(p.stop)} is ${(dist / p.atr).toFixed(2)} ATR from the ${$(p.entry)} buy (ATR ${$(p.atr)}). ${p.setup.name} needs it at least ${minAtr} ATR away — inside that it sells on an ordinary day's movement. Put it under real structure at least ${$(minAtr * p.atr)} from the buy`;
  }
  // To the hundredth of a percent, so a sale at exactly the widest % ($377.20 under a $410 buy, 8%) keeps it.
  if (Math.round((dist / p.entry) * 10_000) / 100 > p.widestPct) {
    return `the sale ${$(p.stop)} is ${((dist / p.entry) * 100).toFixed(1)}% from the buy, and this analyst's widest stop is ${p.widestPct}% (the owner's setting): no lower than ${$(autoStopPrice(p.entry, p.widestPct))}. Where the chart's line is deeper than that, the stop sits at the widest inside it, or the buy waits for a closer price, or passes; the stop doesn't go wider`;
  }
  return null;
}
