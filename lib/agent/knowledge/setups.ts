/**
 * setups.ts — the playbooks: the buy patterns an analyst trades.
 *
 * docs/plans/TRADING_PLAYBOOK.md Part D (D1–D12) as data. Each entry says
 * what the pattern is, which horizons and seats it fits, what must be true
 * first, how a buy is confirmed, the sell price's two numbers (the widest and
 * the closest, in ATR), the size note and what failure looks like. Its
 * triggers are its templates (`triggers`, the seed of Settings → Playbook,
 * ./playbook-templates); every rule a trigger carries lives there, never here.
 *
 * Read through read_knowledge_library (topic "setup"). A thesis records the
 * pattern it was written on in `Thesis.setupId`. Nothing here refuses
 * anything.
 *
 * The numbers are the playbook's, blessed by Dave on DAV-245 (2026-09-11).
 * They live at the top of this file so one edit changes them everywhere.
 */


import { etTradingDayDate } from "@/lib/market-hours";
import { applySetupOverride, type SetupOverrides } from "./setup-overrides";
import type { Condition, When } from "@/lib/agent/triggers/condition";
import { PLAYBOOK_TEMPLATES, type Template } from "./playbook-templates";

// ── The numbers (DAV-245 ruling 1: playbook defaults accepted) ───────────

/** A breakout's, flag's or PEAD buy's sale is never wider than this from the buy (O'Neil 7–8%), on every horizon. */
export const TRADE_STOP_MAX_PCT = 8;
/** A stop closer than this many ATR(14) to entry is inside the noise. */
export const MIN_STOP_ATR = 1;
/** Breakout-day volume vs the average that makes a breakout real. */
export const BREAKOUT_VOLUME_RATIO = 1.5;
/** Do not buy more than this far past the pivot / entry condition. */
export const CHASE_LIMIT_PCT = 5;
/** A breakout buy expects the stock this far above its pivot (O'Neil's 20–25%), its trim's price (expert review 1.3). */
export const BREAKOUT_EXPECTED_PCT = 20;
/** Sum of open risk if every stop hits, as % of equity (Elder). */
export const PORTFOLIO_HEAT_PCT = 6;
/** Most names held in one industry group. */
export const MAX_NAMES_PER_INDUSTRY = 2;
/** The widest a compounder's floor may sit under its buy. */
export const COMPOUNDER_STOP_MAX_PCT = 15;
/** A compounder that is still up on the buy and gives back this much from its high is a sale (the Secular Compounder's rule). */
export const COMPOUNDER_GIVEBACK_PCT = 15;

/** Binary catalysts (PDUFA, readouts) risk this share of normal (DAV-245 ruling 2). */
export const BINARY_RISK_MULTIPLIER = 0.5;
/** Held through a binary decision, a fall of HOLD_THROUGH_GAP_PCT may not cost more than this % of equity. */
export const BINARY_MAX_GAP_LOSS_PCT = 0.5;
/** The fall a position held through a yes-or-no decision is sized for: rejections fell a median 62% the next day (expert review 1.8, 40 FDA decisions 2022–25). */
export const HOLD_THROUGH_GAP_PCT = 60;
/** A run-up buy sells this many days before its event (the Before an event playbook's sale). */
export const PRE_CATALYST_SELL_DAYS = 7;
/** What a run-up buy expects by the sale: up this % from the buy (expert review 1.8: 17 of 33 buys reached it; the median best was +24%). */
export const PRE_CATALYST_EXPECTED_PCT = 20;
/** An episodic-pivot gap: at least this big at the open… */
export const EP_GAP_MIN_PCT = 8;
/** …on at least this multiple of average volume. */
export const EP_GAP_MIN_VOLUME_RATIO = 3;
/** PEAD: EPS surprise at least this… */
export const PEAD_MIN_SURPRISE_PCT = 5;
/** …entered this many sessions after the print. */
export const PEAD_ENTRY_WINDOW: [number, number] = [1, 3];
/** PEAD: reaction-day volume vs the 20-day average. */
export const PEAD_REACTION_VOLUME_RATIO = 2;
/** PEAD: a buy more than this far past its buy line (the report day's middle) is a chase. */
export const PEAD_MAX_RUN_PAST_GAP_PCT = 10;
/** Pullback: price within this % of the 20/50-day arms the entry. */
export const PULLBACK_NEAR_SMA_PCT = 2;
/**
 * How close to the event a pre-catalyst entry stops being one (QB ruling
 * 2026-09-26). The run-up trade sells 1–2 weeks before the date, so a buy
 * still unfilled three weeks out is a trade that never started; entering
 * there is holding the coin flip by accident.
 */
export const PRE_CATALYST_ENTRY_CUTOFF_DAYS = 21;
/**
 * Pre-catalyst: the entry window before a dated event, in days — opens 70
 * out, closes at the cutoff above. One window (QB ruling on DAV-338,
 * 2026-09-29): this said 14 while the cutoff stopped every buy at 21.
 */
export const CATALYST_WINDOW_DAYS: [number, number] = [PRE_CATALYST_ENTRY_CUTOFF_DAYS, 70];
/** Insider cluster: buyers within the window. */
export const INSIDER_MIN_BUYERS = 3;
export const INSIDER_WINDOW_DAYS = 30;
export const INSIDER_STOP_MAX_PCT = 12;
// ── Types ─────────────────────────────────────────────────────────────────

export type Horizon = "TRADE" | "TARGET" | "CATALYST" | "COMPOUNDER";

/**
 * A `{name}` the writer fills from the chart or the calendar at write time.
 * Every name used in a template is defined in PLACEHOLDERS.
 */
export type Placeholder = `{${string}}`;

/**
 * A playbook's floor words in code (playbookFloor): the key they name, the most % under the buy they
 * allow, and the other level they take when it is higher (a % under the buy); or, with no key, one ATR
 * under the average the playbook's own buy trigger names.
 */
export type SaleFloor =
  | { key: Placeholder; maxPct?: number; orHigher?: { pctUnder: number } }
  /** One ATR under the average the playbook's buy trigger names, or under the buy when that is lower. */
  | { atrUnderBuyAverage: true; maxPct?: number };

/**
 * An entry condition with holes: the condition shape (lib/agent/triggers/condition),
 * with a value allowed to be a `{placeholder}` the writer fills from the chart.
 */
/** Where a buy should get to: a chart key priced at the buy, or a % above the buy. */
export type ExpectedTo = Placeholder | { pct: number };
/** By when: about N trading days from the buy, or N days before the stock's event date. */
export type ExpectedBy = { tradingDays: number } | { daysBeforeEvent: number };

/** An expectation's target in words: "the prior high", "+20% from the buy". */
export function expectedToWords(to: ExpectedTo): string {
  return typeof to === "string" ? (PLACEHOLDER_NAMES[to as keyof typeof PLACEHOLDER_NAMES] ?? "a move") : `+${to.pct}% from the buy`;
}

/** An expectation's deadline in words: "in about 10 trading days", "by 7 days before the event". */
export function expectedByWords(by: ExpectedBy): string {
  return "tradingDays" in by ? `in about ${by.tradingDays} trading days` : `by ${by.daysBeforeEvent} days before the event`;
}

export type TemplateCondition = Omit<Condition, "value"> & { value?: number | Placeholder };
export type TemplatePredicate = TemplateCondition | { match: "all"; conditions: TemplateCondition[] };

export interface Setup {
  /** Stable id stored on Thesis.setupId. */
  id: SetupId;
  /** The playbook section, e.g. "D1". */
  code: string;
  name: string;
  /**
   * ENTRY: a buy pattern with its own entry condition.
   * SCREEN: finds names; the entry comes from one of `entryVia`.
   */
  role: "ENTRY" | "SCREEN";
  horizons: Horizon[];
  /** What must be true before the pattern applies (trend, regime, fundamentals). */
  preconditions: string[];
  entry: {
    /** For a SCREEN: the playbooks with a buy of their own whose triggers it uses. */
    entryVia?: SetupId[];
    /** What else must be true on the day (checked by the tactical run). */
    confirmation: string[];
    /** Max % past the level a buy may be placed; null = no chase rule. */
    chaseLimitPct: number | null;
    /**
     * Days after the report inside which this entry applies — the same
     * count the after-earnings kind evaluates (the report day is 0). Past
     * the last day the setup no longer applies and the writer is told so
     * (HPE 2026-09-15: written as PEAD 13 days after the print, with no
     * plan the drift rules could price).
     */
    windowDays?: [number, number];
  };
  /**
   * The sell price's numbers, read on the sell price a buy names (saleRuleProblem): the widest from the buy price, % (null = no cap), on every stock on the playbook whatever its horizon, and the closest, in ATR(14).
   * `floor`: the floor's own words in code, which price the floor when a buy names none (playbookFloor); none when the words name no key.
   */
  sale: { maxPct: number | null; minAtr: number; floor?: SaleFloor };
  /**
   * What a buy on the playbook expects: the price it should reach, either a
   * chart key code prices at the buy (../knowledge/playbooks.ts fillValue) or a
   * % above the buy, and by when (ExpectedTo, ExpectedBy). The buy's floor is
   * where it is wrong. Unset until the playbook's review writes it; a
   * stock on a playbook with none says nothing about it (lib/agent/expectation.ts).
   */
  expectation?: { to: ExpectedTo; by: ExpectedBy };
  /** How an add is sized: half a new buy by risk (unset), or for the second half the dollars of the filled first buy (secondHalfSize). */
  addSize?: "SAME_AS_FIRST";
  /** Multiplies the risk-per-trade (1.0 normal; binary events 0.5). */
  riskMultiplier: number;
  /** Why a playbook below 1 is cut, as the buy's sizing line says it ("for a gap buy, …"); the cut applies only with it (lib/agent/position-sizing.ts buyRiskCut). */
  riskWhy?: string;
  sizing: string;
  failureSigns: string[];
  /** The playbook's paragraph, condensed. */
  summary: string;
  /**
   * One sentence for the owner: how long we hold, how we buy and how we sell, from what the
   * playbook's triggers do. Shown on the Thesis tab beside the playbook's name; no agent reads it.
   * The compounder's comes with its second half (expert review 1.5).
   */
  line?: string;
  /** The triggers the playbook writes on a stock, the seed of Settings → Playbook (./playbook-templates). */
  triggers: Template[];
}

// ── The keys code prices ──────────────────────────────────────────────────

/** Where each key comes from, in the words of the stock's chart block: code writes its number (fillValue in ./playbooks). */
export const PLACEHOLDERS: Record<Placeholder, string> = {
  "{pivot}": "the pivot on the chart's Base line",
  "{pivotChase}": `the pivot × ${1 + CHASE_LIMIT_PCT / 100}, the most a buy chases`,
  "{pivotExpected}": `the pivot × ${1 + BREAKOUT_EXPECTED_PCT / 100}, what a breakout buy expects`,
  "{flagHigh}": "the 20-day high on the chart's Range line",
  "{gapDayHigh}": "the high of the newest gap up on the chart's Gaps line",
  "{gapDayMid}": "the middle of that gap day",
  "{gapDayLow}": "the low of that gap day, the market's own line",
  "{reportDayMid}": "the middle of the report day (the first session that traded the last report) on the chart's Report day line",
  "{reportDayLow}": "the low of the report day, the market's own line on the report",
  "{swingLow}": "the last swing low on the chart's Swings line",
  "{high20}": "the 20-day high on the chart's Range line",
  "{baseLow}": "the low on the chart's Base line",
  "{priorHigh}": "the last swing high on the chart's Swings line, when it is above the buy",
  "{priorHighOrTwiceRisk}": "the last swing high when it is above the buy, else the buy price + 2 × (the buy price − the sell price)",
  "{twiceRisk}": "the buy price + 2 × (the buy price − the sell price)",
  "{low52}": "the 52-week low on the chart's Range line",
  "{flagLow}": "the 20-day low on the chart's Range line",
  "{price}": "today's price",
  "{sellPrice}": "the sell price: the one named with the buy (place_trade's sell_if_below), on a stock we hold its Sell if below trigger",
};

/** Each `{placeholder}` by name, as a trigger's sentence says it. */
export const PLACEHOLDER_NAMES: Record<Placeholder, string> = {
  "{pivot}": "the base's high",
  "{pivotChase}": `the chase limit (${CHASE_LIMIT_PCT}% above the base's high)`,
  "{pivotExpected}": `${BREAKOUT_EXPECTED_PCT}% above the base's high`,
  "{flagHigh}": "the flag's high",
  "{gapDayHigh}": "the gap day's high",
  "{gapDayMid}": "the gap day's middle",
  "{gapDayLow}": "the gap day's low",
  "{reportDayMid}": "the report day's middle",
  "{reportDayLow}": "the report day's low",
  "{swingLow}": "the last swing low",
  "{high20}": "the 20-day high",
  "{baseLow}": "the base's low",
  "{priorHigh}": "the prior high",
  "{priorHighOrTwiceRisk}": "the prior high, else twice the risk above the buy",
  "{twiceRisk}": "twice the risk above the buy",
  "{low52}": "the 52-week low",
  "{flagLow}": "the flag's low",
  "{price}": "today's price",
  "{sellPrice}": "the sell price",
};

// ── The catalog ───────────────────────────────────────────────────────────

export const SETUP_IDS = [
  "BASE_BREAKOUT",
  "MOMENTUM_FLAG",
  "EPISODIC_PIVOT",
  "PEAD",
  "MA_PULLBACK",
  "RSI2_BOUNCE",
  "RS_52W_HIGH",
  "PRE_CATALYST",
  "INSIDER_CLUSTER",
  "ESTIMATE_REVISION",
  "COMPOUNDER_ACCUMULATION",
  "SECTOR_ROTATION",
] as const;
export type SetupId = (typeof SETUP_IDS)[number];

/**
 * What a review stores when it looked and no catalog setup fits the stock
 * (DAV-285). The reason is the review's own sentence on the Activity line.
 * Every reader treats it as "no setup": getSetup returns nothing for it.
 */
export const NO_SETUP_FITS = "NONE";

/** True when the row carries a catalog setup (not null, not "no setup fits"). */
export function isNamedSetup(id: string | null | undefined): id is SetupId {
  return !!id && (SETUP_IDS as readonly string[]).includes(id);
}

type BinaryRow = {
  setupId?: string | null;
  horizon?: string | null;
  catalystDate?: Date | string | null;
};

/**
 * A pre-catalyst play: the PRE_CATALYST setup, or a CATALYST-horizon row no
 * setup was named on (BMRN, CYTK). These live by the buying window — parked
 * until it opens, no buy armed inside the cutoff.
 */
export function isPreCatalystPlay(row: BinaryRow): boolean {
  return row.setupId === "PRE_CATALYST" || (!isNamedSetup(row.setupId) && row.horizon === "CATALYST");
}

/**
 * Is a buy on this stock, today, a bet into a dated binary event — half the
 * risk (playbook E4)? ONE answer for every path that sizes a buy: the entry
 * (place_trade) and the add (manage_position).
 *
 *   - A pre-catalyst play: always.
 *   - Any other CATALYST-horizon stock: until its event date is behind it.
 *     AIR, KMX and JBL are CATALYST rows wearing the PEAD setup. Bought the
 *     day before the print they are a bet on the print — half. Bought on
 *     days 1–3 after it they are the drift entry, which the setup sizes in
 *     full; the coin has landed.
 *   - Everything else: no. HPE and DOCU carry their next print in
 *     `catalystDate` too (64 and 66 days out) and are TARGET-horizon drift
 *     names — the date alone never halves a buy.
 *
 * "Behind" is the whole event day: a print is before the open or after the
 * close, and the row stores the day, not the hour.
 */
export function isBinaryBet(row: BinaryRow, asOf: Date = new Date()): boolean {
  if (isPreCatalystPlay(row)) return true;
  if (row.horizon !== "CATALYST") return false;
  if (!row.catalystDate) return true;
  const eventDayEnds = new Date(row.catalystDate).getTime() + 86_400_000;
  return asOf.getTime() < eventDayEnds;
}

/**
 * Where a pre-catalyst stock's event date sits against this setup's buying
 * window, in one plain line (DAV-338). The trigger run deciding a buy is
 * told it, and the proposal Dave approves carries it. It is information,
 * never a gate: a buy that fires outside the window still goes to the run,
 * which decides.
 *
 * The window is the setup's own two numbers, the ones the setup's
 * confirmation already uses: it opens CATALYST_WINDOW_DAYS[1] days
 * before the event, and a buy stops being one inside the last
 * PRE_CATALYST_ENTRY_CUTOFF_DAYS. CORT, 2026-09-29, the FDA date Dec 17:
 * "79 days to the event date (Dec 17), 9 days before this setup's window
 * opens (Oct 8)." Its trigger run was told nothing of the kind and proposed
 * a buy.
 *
 * Null for a stock that doesn't live by the window, or has no date.
 */
export function preCatalystWindowLine(row: BinaryRow, asOf: Date = new Date()): string | null {
  if (!isPreCatalystPlay(row) || !row.catalystDate) return null;
  const DAY = 86_400_000;
  const event = new Date(row.catalystDate);
  // Both are 00:00 UTC of a calendar date (the ET trading day for today).
  const daysOut = Math.round((event.getTime() - etTradingDayDate(asOf).getTime()) / DAY);
  const opens = CATALYST_WINDOW_DAYS[1];
  const closes = PRE_CATALYST_ENTRY_CUTOFF_DAYS;
  const on = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const before = (n: number) => new Date(event.getTime() - n * DAY);
  const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
  const rule = `A run-up into the event buys ${opens} to ${closes} days before it.`;
  const where =
    daysOut < 0
      ? `the event date on file (${on(event)}) has passed`
      : daysOut > opens
        ? `${days(daysOut)} to the event date (${on(event)}), so the buying window opens in ${days(daysOut - opens)} (${on(before(opens))})`
        : daysOut <= closes
          ? `${days(daysOut)} to the event date (${on(event)}), past the buying window, which closed ${on(before(closes))}`
          : `${days(daysOut)} to the event date (${on(event)}), inside the buying window`;
  return `${where.charAt(0).toUpperCase()}${where.slice(1)}. ${rule}`;
}

/**
 * The days to a pre-catalyst stock's event, as a fact and nothing else: the
 * line a trigger run's buy fire carries (unit 5.4, Dec 2). The window is the
 * playbook's rule, and the run is sent its playbook in full, so the message
 * says only where the date is. The proposal keeps `preCatalystWindowLine`.
 * Null for the same stocks that line is null for.
 */
export function eventDateLine(row: BinaryRow, asOf: Date = new Date()): string | null {
  if (!isPreCatalystPlay(row) || !row.catalystDate) return null;
  const event = new Date(row.catalystDate);
  const daysOut = Math.round((event.getTime() - etTradingDayDate(asOf).getTime()) / 86_400_000);
  const on = event.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  if (daysOut < 0) return `The event date on file (${on}) has passed.`;
  return `${daysOut} day${daysOut === 1 ? "" : "s"} to the event date (${on}).`;
}

const trendTemplate =
  "Trend Template passes (price above a rising 150- and 200-day, the 50-day above both, within 25% of the 52-week high, 30%+ off the low, beating SPY)";

const CATALOG: Omit<Setup, "triggers">[] = [
  {
    id: "BASE_BREAKOUT",
    code: "D1",
    name: "Base breakout",
    role: "ENTRY",
    horizons: ["TRADE", "TARGET"],
    preconditions: [
      trendTemplate,
      "A base on the chart's Base line: 20+ sessions inside a 15% range, its last 10 sessions tighter than the base",
      "The next report at least 10 trading days away",
      "A risk-on market: breakouts fail most in a cautious one",
    ],
    entry: {
      confirmation: ["Above the pivot and holding, not a poke that slips back"],
      // The buy trigger says it ({pivotChase}): the volume and the 5% are not said twice.
      chaseLimitPct: null,
    },
    sale: { maxPct: TRADE_STOP_MAX_PCT, minAtr: MIN_STOP_ATR, floor: { key: "{baseLow}", orHigher: { pctUnder: TRADE_STOP_MAX_PCT } } },
    // Its trim: a third at 20% above the pivot, in about 8 weeks (O'Neil).
    expectation: { to: "{pivotExpected}", by: { tradingDays: 40 } },
    riskMultiplier: 1,
    sizing: "Sized by risk.",
    failureSigns: ["Closes back under the pivot", "Breakout-day volume below average"],
    line: `A trade of weeks to months: buy the breakout from a tight base on heavy volume, sell on a close back under the pivot or at the floor (at most 8% below the buy), and trim a third at ${BREAKOUT_EXPECTED_PCT}% above the pivot.`,
    summary:
      `A Stage 2 stock that has moved sideways for 4+ weeks in a tightening range under a clear ceiling, bought the day it breaks out on heavy volume. A trade of weeks to months: it expects ${BREAKOUT_EXPECTED_PCT}% above the pivot in about 8 weeks, and a close back under the pivot is a failed breakout.`,
  },
  {
    id: "MOMENTUM_FLAG",
    code: "D2",
    name: "Momentum-leader flag",
    role: "ENTRY",
    horizons: ["TRADE"],
    preconditions: [
      "Already moved 30–100%+ in 1–3 months (top 1–2% by 1/3/6-month return)",
      "An average daily range of 3–5% or more",
      "Orderly pullback: higher lows, tightening range, riding the rising 10/20-day",
      "Dollar volume enough to fill the seat's size",
    ],
    entry: {
      confirmation: ["Range expands upward out of the flag", `Volume ≥ ${BREAKOUT_VOLUME_RATIO}× the 20-day average volume on the day it clears`, "Price above the 10- and 20-day"],
      chaseLimitPct: CHASE_LIMIT_PCT,
    },
    sale: { maxPct: TRADE_STOP_MAX_PCT, minAtr: MIN_STOP_ATR },
    riskMultiplier: 1,
    sizing: "Sized by risk; 0.25–1% of account at risk.",
    failureSigns: ["No follow-through in 3–5 days", "Closes back inside the flag"],
    line: "Buy a leader breaking out of a tight flag on volume, with the floor under the buy day's low.",
    summary:
      "A leader that already ran pulls back in an orderly way and surfs its rising short averages; the next leg starts when the range expands upward.",
  },
  {
    id: "EPISODIC_PIVOT",
    code: "D3",
    name: "Episodic pivot / earnings gap",
    role: "ENTRY",
    horizons: ["TRADE", "TARGET"],
    preconditions: [
      "Not up 30% or more in the 3 months before the news",
      `Gap ≥ ${EP_GAP_MIN_PCT}% at the open on at least ${EP_GAP_MIN_VOLUME_RATIO}× normal volume`,
      "News that changes next year's numbers: a report with sales up 15% or more from a year earlier and guidance raised, an approval, or a contract large against sales; never an offer to buy the company",
    ],
    entry: {
      confirmation: ["It trades above the gap day's high within 10 trading days, without a close under the gap day's low"],
      chaseLimitPct: CHASE_LIMIT_PCT,
    },
    sale: { maxPct: null, minAtr: MIN_STOP_ATR, floor: { key: "{gapDayLow}" } },
    expectation: { to: { pct: 25 }, by: { tradingDays: 30 } },
    // The owner's call (expert review 1.7-10): half, until 20 of our own gap buys show they beat the market.
    riskMultiplier: 0.5,
    riskWhy: "for a gap buy, until 20 of our own beat the market",
    sizing: "Sized by risk, at half the usual risk until 20 of our own gap buys beat the market; a wide gap-day low means fewer shares.",
    failureSigns: ["The gap fills", "A close under the gap day's middle", "Not above the buy 5 trading days after it"],
    line: "A trade of weeks after a big surprise: buy above the gap day's high, sell under its low, and take a third off after a week.",
    summary:
      "A neglected stock reprices on unexpected news with volume many times average; institutions need weeks to build positions, so real gaps start multi-month moves. Breakaway earnings gaps fill within a month under 30% of the time.",
  },
  {
    id: "PEAD",
    code: "D4",
    name: "Post-earnings drift",
    role: "ENTRY",
    horizons: ["TARGET", "TRADE"],
    preconditions: [
      `Reported in the last ${PEAD_ENTRY_WINDOW[0]}–${PEAD_ENTRY_WINDOW[1]} sessions`,
      `EPS surprise ≥ ${PEAD_MIN_SURPRISE_PCT}% and a revenue beat; guidance raised`,
      `The report day (the first session that traded the news) closed above the close before the report, beat the S&P that day, and traded at least ${PEAD_REACTION_VOLUME_RATIO}× the 20-day average volume. Judged once that day has closed: a pick made before it trades has nothing to judge yet`,
      `Not already ${PEAD_MAX_RUN_PAST_GAP_PCT}%+ past the report day's middle`,
      "Never a beat the market sold: a beat that gaps down is a fade signal, not a buy",
    ],
    entry: {
      confirmation: ["The report day closed up, beat the S&P and traded at least 2× its volume", "Surprise and guidance confirmed from the release or transcript"],
      chaseLimitPct: PEAD_MAX_RUN_PAST_GAP_PCT,
      windowDays: PEAD_ENTRY_WINDOW,
    },
    sale: { maxPct: TRADE_STOP_MAX_PCT, minAtr: MIN_STOP_ATR, floor: { key: "{reportDayLow}", orHigher: { pctUnder: 8 } } },
    // Expert review 1.6: the drift scales with the report day's move, and so does the floor's distance, so twice the risk is reached about as often (35–40%) whatever the size.
    expectation: { to: "{twiceRisk}", by: { tradingDays: 60 } },
    riskMultiplier: 1,
    sizing: "Sized by risk.",
    failureSigns: [
      "The report day's low breaks",
      "A beat with flat or vague guidance",
      "Revisions don't follow in the 1–10 days after the print",
    ],
    line: "A trade of weeks after a strong report: buy while the stock holds above the report day's middle, sell under that day's low or 8% below the buy, and hold to the next report, through it only with a cushion.",
    summary:
      "A report the market took hard and higher, on heavy volume, keeps drifting for weeks; the bigger that day's move, the stronger the drift, so a 20% day is the best of the setup, not too late. The drift runs to the next report, about 60 trading days, with no trim on the way. When the next report is near, a holding up at least its risk may be held through it; one that isn't is sold before it.",
  },
  {
    id: "MA_PULLBACK",
    code: "D5",
    name: "Pullback to a rising moving average",
    role: "ENTRY",
    horizons: ["TRADE", "TARGET"],
    preconditions: [
      trendTemplate,
      "Never a stock under a falling 200-day average: that is a downtrend, and its pullbacks are rallies to sell",
      "The first or second pullback to the average since the stock broke out",
      "The pullback comes on below-average volume (healthy), not above (distribution)",
    ],
    entry: {
      confirmation: ["The 50-day still rising", "The pullback came on below-average volume"],
      chaseLimitPct: CHASE_LIMIT_PCT,
    },
    sale: { maxPct: TRADE_STOP_MAX_PCT, minAtr: MIN_STOP_ATR, floor: { atrUnderBuyAverage: true, maxPct: TRADE_STOP_MAX_PCT } },
    // Its trim and its 10-session review: back to the prior high the pullback came from.
    expectation: { to: "{priorHigh}", by: { tradingDays: 10 } },
    riskMultiplier: 1,
    sizing: "Sized by risk.",
    failureSigns: ["Closes below the 50-day on heavy volume", "The pullback comes on rising volume"],
    line: "A trade of weeks to months: buy the day the stock turns up off a rising average, sell 1 ATR under that average or on a heavy close below the 50-day, and trim half at the prior high.",
    summary:
      "A leader in a confirmed uptrend, bought on the day it turns up off the rising average its pullbacks have held, with the floor just under that average. A trade of weeks to a few months: half comes off at the prior high, and a close under the 50-day on heavy volume ends it.",
  },
  {
    id: "RSI2_BOUNCE",
    code: "D6",
    name: "Mean-reversion bounce in an uptrend (RSI-2)",
    role: "ENTRY",
    horizons: ["TRADE"],
    preconditions: ["Price above the 200-day", "A sharp 2–5 day flush"],
    entry: {
      confirmation: ["Buy the close"],
      chaseLimitPct: null,
    },
    sale: { maxPct: null, minAtr: MIN_STOP_ATR },
    riskMultiplier: 1,
    sizing: "Sized by risk. Best used as a scale-in rule on a held compounder.",
    failureSigns: ["Closes below the 200-day"],
    line: "A trade of days: buy a sharp drop in a stock above its 200-day, and sell when the bounce is done or it falls below the 200-day.",
    summary:
      "A stock above its 200-day that flushes hard for a few days tends to snap back within a week. Not a primary seat — a scale-in rule for a held compounder.",
  },
  {
    id: "RS_52W_HIGH",
    code: "D7",
    name: "52-week-high / relative-strength momentum",
    role: "SCREEN",
    horizons: ["TRADE", "TARGET", "COMPOUNDER"],
    preconditions: [
      "Within 5% of the 52-week high",
      "Beating SPY over 3–12 months; momentum is negative under 1 month — the window matters",
    ],
    entry: {
      entryVia: ["BASE_BREAKOUT", "MOMENTUM_FLAG", "MA_PULLBACK"],
      confirmation: [],
      chaseLimitPct: null,
    },
    sale: { maxPct: null, minAtr: MIN_STOP_ATR },
    riskMultiplier: 1,
    sizing: "From the entry setup used.",
    failureSigns: ["Relative strength rolls over"],
    line: "A screen for leaders near their highs. A breakout or pullback playbook does the buying.",
    summary:
      "Stocks near their 52-week high and ahead of the market keep outperforming for up to 12 months (George & Hwang). A ranking, not a trigger.",
  },
  {
    id: "PRE_CATALYST",
    code: "D8",
    name: "Pre-catalyst run-up (PDUFA and dated binaries)",
    role: "ENTRY",
    horizons: ["CATALYST"],
    preconditions: [
      // Expert review 1.8: a run-up exists because a binary lands on a known day.
      "A yes-or-no decision on a date a regulator or the company has set: an FDA decision, an advisory committee vote, a dated trial readout. A guided window (\"first half of 2027\"), an earnings report, a merger closing or an index change is not one",
      "A positive advisory-committee vote if one happened",
      "Cash runway past the decision",
      "Sub-$1B single-asset names: supplemental approvals and label expansions only",
    ],
    entry: {
      // What the buy line can't see; the window, the new high and the price above today's are the line itself.
      confirmation: ["Nothing in the stock's own news since the watch was written that changes the odds of a yes", "No peer's decision on the same kind of drug went against it"],
      chaseLimitPct: CHASE_LIMIT_PCT,
    },
    sale: { maxPct: null, minAtr: MIN_STOP_ATR, floor: { key: "{swingLow}" } },
    expectation: { to: { pct: PRE_CATALYST_EXPECTED_PCT }, by: { daysBeforeEvent: PRE_CATALYST_SELL_DAYS } },
    riskMultiplier: BINARY_RISK_MULTIPLIER,
    sizing: `Half the normal risk for the run-up. Held through the decision, a ${HOLD_THROUGH_GAP_PCT}% fall may cost at most ${BINARY_MAX_GAP_LOSS_PCT}% of the account: about a quarter of a run-up position.`,
    failureSigns: ["Run-up stalls inside the window", "Negative read-across from a peer's decision"],
    line: `A trade into a dated decision: buy a new 20-day high ${CATALYST_WINDOW_DAYS[1]} to ${CATALYST_WINDOW_DAYS[0]} days before it at half the normal risk, and sell ${PRE_CATALYST_SELL_DAYS} days before it unless we choose to hold through.`,
    summary: `A dated yes-or-no decision. Trade the run-up (buy ${CATALYST_WINDOW_DAYS[1]} to ${CATALYST_WINDOW_DAYS[0]} days before, sell ${PRE_CATALYST_SELL_DAYS} before, never holding the coin flip by accident) or hold through at a size that survives a ${HOLD_THROUGH_GAP_PCT}% fall.`,
  },
  {
    id: "INSIDER_CLUSTER",
    code: "D9",
    name: "Insider cluster buying",
    role: "SCREEN",
    horizons: ["TARGET", "COMPOUNDER"],
    preconditions: [
      `${INSIDER_MIN_BUYERS}+ insiders buying on the open market within ${INSIDER_WINDOW_DAYS} days, ideally including independent directors`,
      "Stronger in small and mid caps",
    ],
    entry: {
      entryVia: ["BASE_BREAKOUT", "MA_PULLBACK"],
      confirmation: [],
      chaseLimitPct: null,
    },
    sale: { maxPct: INSIDER_STOP_MAX_PCT, minAtr: MIN_STOP_ATR },
    riskMultiplier: 1,
    sizing: "Sized by risk.",
    failureSigns: ["Insiders sell into the rally"],
    line: "A screen for stocks where three or more insiders bought in a month. A breakout or pullback does the buying, and it sells under the insiders' lowest price or 12% below the buy.",
    summary:
      "Three or more insiders buying within a month predicts positive returns over 6–12 months — roughly double a single buy.",
  },
  {
    id: "ESTIMATE_REVISION",
    code: "D10",
    name: "Estimate-revision momentum",
    role: "SCREEN",
    horizons: ["TARGET"],
    preconditions: [
      "Consensus EPS estimates rose in the last 30 days, especially right after a print",
      // Finnhub /stock/eps-estimate refuses (probed 2026-09-11): no plan we hold serves estimate history.
      "Cite a revision only from a source you actually read: no data we hold has the revision number",
    ],
    entry: {
      entryVia: ["PEAD", "MA_PULLBACK"],
      confirmation: [],
      chaseLimitPct: null,
    },
    sale: { maxPct: null, minAtr: MIN_STOP_ATR },
    riskMultiplier: 1,
    sizing: "From the entry setup used.",
    failureSigns: ["Revisions turn down"],
    line: "A screen for stocks whose earnings estimates are going up. Another playbook does the buying.",
    summary: "Rising estimates extend post-earnings drift; the Zacks Rank in one line.",
  },
  {
    id: "COMPOUNDER_ACCUMULATION",
    code: "D11",
    name: "Compounder accumulation",
    role: "ENTRY",
    horizons: ["COMPOUNDER"],
    preconditions: [
      "Return on capital (operating income ÷ (total assets − current liabilities)) averaged at least 20% over the last five fiscal years, with no year under 15%",
      "Free cash flow at least 80% of net income over those five years",
      "The latest gross margin within 5 points of its five-year high, where the company reports one",
      "A business that will be structurally more valuable in 3–5 years",
    ],
    entry: {
      entryVia: ["BASE_BREAKOUT", "MA_PULLBACK"],
      confirmation: ["The thesis intact", "The 50-day average rising", "A stock at new highs on a working thesis is working, not extended"],
      chaseLimitPct: null,
    },
    sale: { maxPct: COMPOUNDER_STOP_MAX_PCT, minAtr: MIN_STOP_ATR, floor: { key: "{swingLow}", maxPct: COMPOUNDER_STOP_MAX_PCT } },
    addSize: "SAME_AS_FIRST",
    riskMultiplier: 1,
    sizing: "Two equal halves: the first sized so a sale at the floor costs the risk per trade, the second the same dollars once the stock is up 7% from the buy.",
    failureSigns: ["The named invalidation happens", "Guidance cut", "Margin break"],
    summary:
      "A great business held for years, bought in two equal halves while it is in a long uptrend, sold at the floor under its last low, or on a 15% give-back from its high while still up on the buy.",
  },
  {
    id: "SECTOR_ROTATION",
    code: "D12",
    name: "Sector and theme rotation",
    role: "SCREEN",
    horizons: ["TARGET", "TRADE"],
    preconditions: [
      "The stock's group is Leading or Improving by relative strength vs SPY and its slope",
      "Buy the leader in a leading group; skip the best chart in a lagging group",
    ],
    entry: {
      entryVia: ["BASE_BREAKOUT", "MA_PULLBACK"],
      confirmation: [],
      chaseLimitPct: null,
    },
    sale: { maxPct: null, minAtr: MIN_STOP_ATR },
    riskMultiplier: 1,
    sizing: `From the entry setup used; at most ${MAX_NAMES_PER_INDUSTRY} names per industry group.`,
    failureSigns: ["The group turns Lagging — a review for every name in it"],
    line: "A screen for the strongest industry groups. Another playbook does the buying.",
    summary: "Stocks move in groups and leadership rotates; three longs in one group are one bet.",
  },
];

export const SETUPS: Setup[] = CATALOG.map((s) => ({ ...s, triggers: PLAYBOOK_TEMPLATES[s.id] }));

// ── The analyst's setups (DAV-280) ────────────────────────────────────────

/**
 * The setups an analyst may write on: `AgentConfig.setupIds`, a setting on
 * the analyst (the builder proposes it, the analyst page edits it). An
 * analyst with none chosen gets the whole catalog rather than nothing — a
 * blank setting must never silently empty the writer's choices. Unknown ids
 * (a setup since removed) are ignored.
 */
export function setupsForAnalyst(setupIds: readonly string[] | null | undefined, overrides?: SetupOverrides): Setup[] {
  const chosen = (setupIds ?? []).filter(isNamedSetup);
  const list = chosen.length ? chosen.map((id) => SETUPS.find((s) => s.id === id)!) : SETUPS;
  return overrides ? list.map((s) => applySetupOverride(s, overrides[s.id])) : list;
}

// ── Lookups ───────────────────────────────────────────────────────────────

/** The catalog entry, with an account's playbook numbers laid over it when given (DAV-273). */
export function getSetup(id: string, overrides?: SetupOverrides): Setup | undefined {
  const s = SETUPS.find((x) => x.id === id.toUpperCase());
  return s && overrides ? applySetupOverride(s, overrides[s.id]) : s;
}

/**
 * A playbook's floor width, % under the buy (`sale.maxPct`, with the account's
 * numbers laid over it). Null for a stock with no playbook or one whose floor
 * has no width of its own: the reader falls back to a trade's 8%.
 */
export function floorWidthPct(setupId: string | null | undefined, overrides?: SetupOverrides): number | null {
  if (!setupId) return null;
  return getSetup(setupId, overrides)?.sale.maxPct ?? null;
}

export function setupIndex(): { id: SetupId; code: string; name: string; role: Setup["role"]; horizons: Horizon[] }[] {
  return SETUPS.map(({ id, code, name, role, horizons }) => ({ id, code, name, role, horizons }));
}

const conditionsOfTemplate = (p: TemplatePredicate): TemplateCondition[] => ("match" in p ? p.conditions : [p]);

/** The `{placeholders}` a template uses. */
export function templatePlaceholders(p: TemplatePredicate | null): string[] {
  return p ? conditionsOfTemplate(p).flatMap((c) => (typeof c.value === "string" ? [c.value] : [])) : [];
}

/** The template with each `{placeholder}` replaced by `fill(name)`. */
export function fillTemplate(p: TemplatePredicate, fill: (name: Placeholder) => number): When {
  const filled = (c: TemplateCondition) => ({ ...c, value: typeof c.value === "string" ? fill(c.value) : c.value }) as Condition;
  return "match" in p ? { match: "all", conditions: p.conditions.map(filled) } : filled(p);
}
