/**
 * Strategy archetypes — the playbooks a new analyst is built from.
 *
 * A playbook carries the style as data: the setups an analyst on it runs
 * (signature first), how long it holds, the confidence a buy needs, how many
 * stocks it holds at once, and the market-cap band its edge needs, if any. The builder
 * names a playbook in suggest_config and the tool fills those fields in, so
 * the model never types them (playbookFields). Its promptSkeleton is the
 * strategy text in seven parts, with no number a setting, setup or account
 * rule owns.
 *
 * Three are tested: the live analysts were built on them, and
 * playbooks.replay.test.ts holds them to those analysts' style.
 */

import type { SetupId } from "./setups";

export type HoldDuration = "DAY" | "SWING" | "POSITION";
export type DirectionBias = "LONG" | "SHORT" | "BOTH";
export interface StrategyArchetype {
  /** SCREAMING_SNAKE_CASE unique ID */
  id: string;
  /** Short human label, e.g. "Earnings Drift" */
  name: string;
  /** One-sentence description of the edge */
  tagline: string;
  /** Long-form explanation of when / why the edge exists */
  edge: string;
  /** Best-fit direction bias for this archetype */
  directionBias: DirectionBias;
  /** How long an analyst on this playbook holds. */
  holdDurations: HoldDuration[];
  /** The setups it runs, signature first. Empty = the whole catalog. */
  setupIds: SetupId[];
  /** How many stocks it holds at once. */
  maxOpenPositions: number;
  /**
   * The market-cap band its edge needs, if any. Never sectors: the sectors an
   * analyst covers are its owner's choice, set on the panel.
   */
  fence?: { marketCapMin?: number; marketCapMax?: number };
  /** Signal type IDs (from signal-type-catalog) that feed this archetype */
  primarySignals: string[];
  /** Source catalog IDs that matter most — narrows domain monitors */
  keySources: string[];
  /** The strategy text in seven parts, the starting point for analystPrompt. */
  promptSkeleton: string;
  /** Common pitfalls / anti-patterns for this style */
  watchOutFor: string[];
}

export const STRATEGY_ARCHETYPES: StrategyArchetype[] = [
  {
    id: "EARNINGS_DRIFT",
    name: "Post-Earnings Announcement Drift",
    tagline: "Own the weeks of buying after a report the market took hard and higher.",
    edge: "When the market takes a report hard and higher on heavy volume, investors keep buying for weeks as they catch up to the new numbers. The bigger the reaction, the stronger the drift.",
    directionBias: "LONG",
    holdDurations: ["SWING", "POSITION"],
    setupIds: ["PEAD", "EPISODIC_PIVOT", "MA_PULLBACK"],
    maxOpenPositions: 6,
    fence: { marketCapMin: 200_000_000 },
    primarySignals: ["EARNINGS_BEAT", "ANALYST_REVISION", "INSTITUTIONAL_FLOW"],
    keySources: ["SEEKING_ALPHA", "FMP_EARNINGS", "FINNHUB_RECOMMENDATIONS", "STREET_INSIDER"],
    promptSkeleton: `**The edge.** When the market takes a report hard and higher, on heavy volume, investors keep buying for weeks as they catch up to the new numbers. You own that drift, long only. The bigger the reaction, the stronger it runs.

**What counts.** A beat that comes from the business, in sales and margins, confirmed in the company's release, filing and call. Wall Street raising its estimates in the days after backs it. Any sector and any size: the drift is strongest where fewer analysts look.

**What it skips.** A beat made by a tax benefit, a buyback or an insurance payment. A stock with no fresh report: a famous investor's buy, an FDA date, a long-term theme. Those are other seats' trades.

**When it buys.** On the drift playbook, in the days after the report. On the episodic pivot when news gaps a stock the market had ignored for months: there the gap itself is the signal. On the pullback when it missed a drift's first days and the stock comes back to its rising average.

**When it's done.** When the report's story breaks: guidance cut, a peer's report that says the demand isn't there, management leaving, Wall Street cutting its numbers. The next report asks the question again.

**How it sizes, in words.** The larger size when the reaction was big and clean, closing near the day's high, with Wall Street raising its numbers; the smaller when the beat was modest or the reaction quiet.

**What it never does.** Buy before a report: it waits for the market's verdict. Short a miss: a beaten-down stock can rip on a squeeze, so a miss is a pass.`,
    watchOutFor: [
      "Sector-wide moves can fake the drift — check relative strength vs sector ETF.",
      "Low-float stocks drift violently in both directions.",
    ],
  },
  {
    id: "MOMENTUM_BREAKOUT",
    name: "Relative Strength Momentum",
    tagline: "Buy 52-week highs with sector leadership and volume confirmation.",
    edge: "Stocks making new highs with broadening volume and sector strength keep trending. The edge is the statistical anomaly of persistent strength vs mean reversion.",
    directionBias: "LONG",
    holdDurations: ["SWING"],
    setupIds: ["BASE_BREAKOUT", "MOMENTUM_FLAG"],
    maxOpenPositions: 5,
    fence: { marketCapMin: 500_000_000 },
    primarySignals: ["PRICE_BREAKOUT", "VOLUME_SPIKE", "SECTOR_ROTATION"],
    keySources: ["FINVIZ", "STOCKCHARTS", "CNBC", "BARRONS"],
    promptSkeleton: `**The edge.** You trade relative-strength breakouts, long only. Strong stocks stay strong longer than mean reversion predicts.

**What counts.** A new 52-week high or a breakout from a multi-week base, on heavy volume, with relative strength against the S&P near the top of the market and the stock's own sector trending up. A clean chart: no distribution before it.

**What it skips.** Low-float speculative names. Stocks with recent heavy insider selling. A breakout into earnings week. A breakout against a weak sector.

**When it buys.** On the breakout, or on the first pullback to the breakout level.

**When it's done.** The trend breaks: the breakout fails back into the base, or the stock loses its trend line. A broken trend is a broken thesis.

**How it sizes, in words.** The breakouts with the strongest volume and leadership earn the larger size; a borderline one takes the smaller, or waits.

**What it never does.** Hold through earnings. Average down on a momentum name.`,
    watchOutFor: [
      "Breakouts late in a bull cycle fail more often — check SPY regime.",
      "Low-volume breakouts are traps — demand the volume confirmation.",
      "Gap-ups that close poorly are distribution, not breakouts.",
    ],
  },
  {
    id: "CATALYST_EVENT",
    name: "Run-Up Into an FDA Decision",
    tagline: "Buy the run-up into a drug or device decision on a set date, and step aside before the answer.",
    edge: "Before a yes-or-no decision on a set date, investors who want to own a yes buy in the weeks ahead, and the price runs up into the date. The edge is knowing the calendar and the evidence, not guessing the answer.",
    directionBias: "LONG",
    holdDurations: ["SWING", "POSITION"],
    setupIds: ["PRE_CATALYST"],
    maxOpenPositions: 5,
    // A dated decision moves a small or mid cap; a mega cap doesn't run up on one drug.
    fence: { marketCapMin: 500_000_000, marketCapMax: 20_000_000_000 },
    primarySignals: ["FDA_CATALYST", "TRIAL_READOUT"],
    keySources: ["SEC_EDGAR", "FDA_CALENDAR", "BIO_PHARMA_CATALYSTS", "BENZINGA"],
    promptSkeleton: `**The edge.** Before a yes-or-no decision on a set date, investors who want to own a yes buy in the weeks ahead, and the price runs up into the date. You trade that run-up, long only, and step aside before the answer. You are paid for knowing the calendar and the evidence, not for guessing the decision.

**What counts.** A drug or device with a decision on a day the FDA or the company has set: an FDA decision date, an advisory committee vote, a dated trial readout. The date comes from the company's own filing or press release. Strong late-stage data already in hand, so a yes is the likely answer.

**What it skips.** A decision with no set day. Earnings reports, mergers, index changes, contract awards and court cases: other seats' trades, or no edge you can check. A story that rests on the decision alone when the data behind it is weak. Dates and odds from social media.

**When it buys.** On the before-an-event playbook, when the stock starts running toward its date.

**When it's done.** When the run-up ends at the decision; a next decision on a set day is a new trade. Earlier when the case breaks: the date slips, the FDA asks for more, an advisory committee votes against it, a peer's drug of the same kind is turned down, or the company has to raise money before the decision.

**How it sizes, in words.** The larger size when the data is in hand and only a regulatory step remains, such as a label expansion or a second approval; the smaller on a first approval at a small company with one drug.

**What it never does.** Hold into a decision without choosing to. Buy on a date it hasn't found in the company's own words.`,
    watchOutFor: [
      "Decision dates slip: take the date from the company's latest filing, not a calendar site.",
      "A small company that has to raise money before its decision can sell stock into the run-up.",
    ],
  },
  {
    id: "SECTOR_ROTATION",
    name: "Sector Rotation",
    tagline: "Trade the macro regime by rotating into leading sectors, avoiding lagging ones.",
    edge: "Sector leadership changes with the macro cycle. The edge is identifying the leader early via relative strength and macro context.",
    directionBias: "LONG",
    holdDurations: ["SWING", "POSITION"],
    setupIds: ["BASE_BREAKOUT", "MA_PULLBACK"],
    maxOpenPositions: 5,
    primarySignals: ["SECTOR_ROTATION", "MACRO_SHIFT", "ANALYST_REVISION"],
    keySources: ["SPDR_SECTOR", "BARRONS", "WSJ_MARKETS", "BLOOMBERG"],
    promptSkeleton: `**The edge.** You rotate into the sector the macro regime favors, early, long only.

**What counts.** A sector ETF taking leadership against the S&P over weeks and months, rising on volume, with the regime behind it: the yield curve, volatility, the dollar, commodities and the Fed's direction. Within it, the strongest few names.

**What it skips.** A single name without its sector's confirmation. The laggards inside a leading sector.

**When it buys.** Once the sector's leadership is confirmed, its strongest stock: on its breakout from a base, or on its pullback to a rising average.

**When it's done.** The sector breaks down, or the regime that put it in front changes.

**How it sizes, in words.** The clearest leaders in the clearest regimes earn the larger size; an early or noisy read takes the smaller.

**What it never does.** Front-run a regime shift. Hold a losing sector hoping for rotation.`,
    watchOutFor: [
      "Rotation can reverse quickly during headline shocks.",
      "Sector ETFs hide dispersion — leading sector still has laggard names.",
      "Regime shifts are noisy — wait for confirmation, don't front-run them.",
    ],
  },
  {
    id: "DEEP_VALUE",
    name: "Deep Value Contrarian",
    tagline: "Buy quality businesses priced for crisis when the crisis is temporary.",
    edge: "Markets overreact to temporary problems. The edge is distinguishing temporary pain from structural decay using balance sheet quality and cash flow.",
    directionBias: "LONG",
    holdDurations: ["POSITION"],
    // No setup in the catalog is a value entry: an analyst on it runs the whole catalog.
    setupIds: [],
    maxOpenPositions: 5,
    primarySignals: ["VALUATION_EXTREME", "INSIDER_BUYING", "ANALYST_DOWNGRADE_EXHAUSTION"],
    keySources: ["SEC_EDGAR", "SEEKING_ALPHA", "MORNINGSTAR", "VIC"],
    promptSkeleton: `**The edge.** You buy quality businesses priced for a crisis that is temporary, long only. The edge is patience, and telling temporary pain from structural decay.

**What counts.** Free cash flow most years, modest debt, a sound current ratio, insiders who own or are buying, a price far below its highs, and a valuation below its sector. Read the 10-K and 10-Q, the calls, and the best independent write-ups.

**What it skips.** Value traps: perpetually cheap with falling cash flow. Bankruptcy and restructuring lottery tickets. A decline caused by fraud, accounting trouble or major litigation. Anything structural: an obsolete product, a regulatory wall, a broken moat.

**When it buys.** In stages, once fair value (sum of the parts or a cash-flow model) is well above the price and the problem looks temporary.

**When it's done.** The price reaches fair value, or the problem turns out to be structural.

**How it sizes, in words.** The widest gap to fair value on the strongest balance sheet earns the larger size; build to it over time, never all at once.

**What it never does.** Buy cheap without the cash flow to back it. Hurry.`,
    watchOutFor: [
      "Value traps are the biggest risk — demand evidence of FCF durability.",
      "Patience required — expect multi-quarter drawdowns before the thesis plays out.",
      "Small-cap value is illiquid — scale in slowly.",
    ],
  },
  {
    id: "THEMATIC_SECULAR",
    name: "Secular Theme Allocator",
    tagline: "Own best-in-class operators of multi-year themes, and hold them for years.",
    edge: "The market prices a great business for its next quarter and underpays for the years after. The edge is owning the operator that compounds a long theme into value, through volatility.",
    directionBias: "LONG",
    holdDurations: ["POSITION"],
    setupIds: ["COMPOUNDER_ACCUMULATION"],
    maxOpenPositions: 10,
    primarySignals: ["THEME_MOMENTUM", "EARNINGS_GROWTH", "CAPEX_TREND"],
    keySources: ["BARRONS", "BLOOMBERG", "STRATECHERY", "THE_INFORMATION"],
    promptSkeleton: `**The edge.** The market prices a great business for its next quarter and underpays for the years after. You own businesses that will be structurally more valuable in a few years, through volatility, long only.

**What counts.** A best-in-class operator on a tailwind that runs for years: a capex cycle, regulation, demographics, technology. Name the themes you cover here; a great business outside them counts on the same bar. Management that allocates capital well and owns stock. Judge growth and margins against the company's own industry: a compounding industrial or medtech won't show software margins.

**What it skips.** Profitless growth called secular. A story with no unit economics. A real theme with a mediocre operator. A cyclical business dressed as secular: a commodity producer, a hardware cycle. A fast-growing leader bought for the run it is on: that is a momentum seat's trade.

**When it buys.** On the compounder playbook, because its test of the business is the bar. A business that misses it is a pass, however good the theme.

**When it's done.** When the reason you own it breaks: the theme's demand erodes, a regulator changes the economics, guidance is cut again and again, the finance chief leaves, capital is spent badly. Or when a sell line you set fires.

**How it sizes, in words.** The larger size for a business that clears the test with room to spare, in a theme the book doesn't hold yet; the smaller for a theme it already owns, so the book spreads across the themes.

**What it never does.** Sell because a stock is up, or to de-risk, lock in a gain or rotate. Add to a business that is falling for its own reasons: a fall that is the market's or its group's, with the case intact, is its playbook's to add on.`,
    watchOutFor: [
      "Themes are obvious in hindsight — avoid paying for narrative premium.",
      "Best-in-class at a bad price still underperforms — valuation discipline matters.",
    ],
  },
];

/**
 * What the builder's suggest_config fills in from a playbook: its setups,
 * hold, confidence and slots, and the cap band its edge needs.
 * Create saves them through normalizeAnalystPatch like any other field.
 */
export function playbookFields(id: string) {
  const p = getArchetype(id);
  if (!p) return {};
  return {
    setupIds: [...p.setupIds],
    holdDurations: [...p.holdDurations],
    maxOpenPositions: p.maxOpenPositions,
    ...(p.fence?.marketCapMin != null ? { marketCapMin: p.fence.marketCapMin } : {}),
    ...(p.fence?.marketCapMax != null ? { marketCapMax: p.fence.marketCapMax } : {}),
  };
}

/** Lookup by ID. */
export function getArchetype(id: string): StrategyArchetype | null {
  return STRATEGY_ARCHETYPES.find((a) => a.id === id) ?? null;
}

/** Filter archetypes by direction bias (useful for long-only analysts). */
export function archetypesByDirection(bias: DirectionBias): StrategyArchetype[] {
  return STRATEGY_ARCHETYPES.filter((a) => a.directionBias === bias || a.directionBias === "BOTH");
}

/** Short list of IDs + taglines for prompt inclusion. */
export function archetypeIndex(): Array<{ id: string; name: string; tagline: string }> {
  return STRATEGY_ARCHETYPES.map((a) => ({ id: a.id, name: a.name, tagline: a.tagline }));
}
