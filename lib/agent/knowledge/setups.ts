/**
 * setups.ts — the playbooks: the buy patterns an analyst trades.
 *
 * docs/plans/TRADING_PLAYBOOK.md Part D (D1–D12) as data. Each entry says
 * what the pattern is, how old its research may get, what must be true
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
import { PLAYBOOK_TEMPLATES, SELLOFF_LOOK_SESSIONS, type Template } from "./playbook-templates";

// ── The numbers (DAV-245 ruling 1: playbook defaults accepted) ───────────

/** A stop closer than this many ATR(14) to entry is inside the noise. */
export const MIN_STOP_ATR = 1;
/** Breakout-day volume vs the average that makes a breakout real. */
export const BREAKOUT_VOLUME_RATIO = 1.5;
/** Do not buy more than this far past the pivot / entry condition. */
export const CHASE_LIMIT_PCT = 5;
/** A breakout buy expects the stock this far above its pivot (O'Neil's 20–25%), its trim's price (expert review 1.3). */
export const BREAKOUT_EXPECTED_PCT = 20;
/** A flag buy expects the stock this far above the buy within 30 trading days (expert review 1.9a). */
export const FLAG_EXPECTED_PCT = 20;
/** A compounder that is still up on the buy and gives back this much from its high is a sale (the Secular Compounder's rule). */
export const COMPOUNDER_GIVEBACK_PCT = 15;

/** The leader after a sector sell-off (expert review 1.15): up this % or more in the year to its high… */
export const SELLOFF_LEADER_GAIN_PCT = 50;
/** …a high set within this many months… */
export const SELLOFF_HIGH_WITHIN_MONTHS = 6;
/** …and this % or more under that high since. */
export const SELLOFF_UNDER_HIGH_PCT = 20;
/** Its group's fund fell this % or more from its own high over the same weeks… */
export const SELLOFF_GROUP_FALL_PCT = 10;
/** …and the stock fell no more than this many times as much: it fell with its group, not alone. */
export const SELLOFF_MAX_TIMES_GROUP = 2.5;
/** What a buy expects: this % above the buy… */
export const SELLOFF_EXPECTED_PCT = 20;
/** …within this many trading days. */
export const SELLOFF_EXPECTED_SESSIONS = 40;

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
/**
 * How old a stock's research may get before a fresh look, in days, for a stock
 * on no playbook (each playbook has its own, `researchAgeDays`). The horizon
 * label that set it is retired (g-horizons, Dec 4, 2026).
 */
export const NO_PLAYBOOK_RESEARCH_AGE_DAYS = 30;

// ── Types ─────────────────────────────────────────────────────────────────

/**
 * A `{name}` the writer fills from the chart or the calendar at write time.
 * Every name used in a template is defined in PLACEHOLDERS.
 */
export type Placeholder = `{${string}}`;

/**
 * Where a playbook's stop goes on the chart (playbookFloor): the key it names, or, with no key, one ATR
 * under the average the playbook's own buy trigger names. How wide it may be is the analyst's widest
 * stop, one number in the owner's settings (expert review 1.12-6), never the playbook's.
 */
export type SaleFloor =
  | { key: Placeholder }
  /** One ATR under the average the playbook's buy trigger names, or under the buy when that is lower. */
  | { atrUnderBuyAverage: true };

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
   * How old the stock's research may get before a fresh look, in days. The
   * stock's row says it beside the research's age ("20 days ago (its playbook
   * looks again after 14)", lib/agent/row-for-model.ts), get_theses marks the
   * research stale past it (classifyResearchAge, thesis-research/staleness.ts),
   * and the agent decides whether to send it to the Writer. A stock we don't
   * own is capped at WATCHLIST_STALE_DAYS_CAP (35). Set by how fast the
   * playbook's trade plays out (g-horizons, which retired the horizon label).
   */
  researchAgeDays: number;
  /** What must be true before the pattern applies (trend, regime, fundamentals). */
  preconditions: string[];
  entry: {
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
   * The stop's place: the closest it should sit under the buy, in ATR(14), said in numbers when a buy's stop is closer (normalDayLine,
   * a fact, never a refusal), and
   * `floor`, the chart line the stop goes on when a buy names none (playbookFloor); none when the playbook names no line. The widest is
   * the analyst's (its stop-when-buying %), never the playbook's.
   */
  sale: { minAtr: number; floor?: SaleFloor };
  /**
   * What a buy on the playbook expects: the price it should reach, either a
   * chart key code prices at the buy (../knowledge/playbooks.ts fillValue) or a
   * % above the buy, and by when (ExpectedTo, ExpectedBy). The buy's floor is
   * where it is wrong. Unset until the playbook's review writes it; a
   * stock on a playbook with none says nothing about it (lib/agent/expectation.ts).
   */
  expectation?: { to: ExpectedTo; by: ExpectedBy };
  /**
   * How a buy on it is sized, in words: the analyst's trade size, full or half
   * (lib/agent/position-sizing.ts). A playbook that buys half says so in its
   * rules too, which every run that trades it reads.
   */
  sizing: string;
  failureSigns: string[];
  /**
   * The playbook's own rules on a watch and a holding, in its words: how it adds (on strength, on weakness, or not at all), a
   * report, the floor as the stock works, a market flush, and after a sale. Shared instructions say "what the stock's playbook
   * says" and never carry one style's rule (gap g-style-rules-shared). Every agent that reads the playbook reads these.
   */
  rules?: string[];
  /** The playbook's paragraph, condensed. */
  summary: string;
  /**
   * One sentence for the owner: how long we hold, how we buy and how we sell, from what the
   * playbook's triggers do, with how long it is held (the compounder has no deadline). Shown on
   * the Thesis tab under the playbook's name; no agent reads it.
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
  "{flagHighChase}": `the flag's high × ${1 + CHASE_LIMIT_PCT / 100}, the most a buy chases`,
  "{gapDayHigh}": "the high of the newest gap up on the chart's Gaps line",
  "{gapDayMid}": "the middle of that gap day",
  "{gapDayLow}": "the low of that gap day, the market's own line",
  "{reportDayMid}": "the middle of the report day (the first session that traded the last report) on the chart's Report day line",
  "{reportDayLow}": "the low of the report day, the market's own line on the report",
  "{swingLow}": "the last swing low on the chart's Swings line",
  "{flushLow}": "the 60-day low on the chart's Swings line, the low of the flush",
  "{higherLow}": "the higher low on the chart's Swings line: the newest swing low since the 60-day low, still unbroken",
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
  "{flagHighChase}": `the chase limit (${CHASE_LIMIT_PCT}% above the flag's high)`,
  "{gapDayHigh}": "the gap day's high",
  "{gapDayMid}": "the gap day's middle",
  "{gapDayLow}": "the gap day's low",
  "{reportDayMid}": "the report day's middle",
  "{reportDayLow}": "the report day's low",
  "{swingLow}": "the last swing low",
  "{flushLow}": "the 60-day low",
  "{higherLow}": "the higher low",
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
  "PRE_CATALYST",
  "COMPOUNDER_ACCUMULATION",
  "SECTOR_SELLOFF_LEADER",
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
  catalystDate?: Date | string | null;
};

/**
 * A pre-catalyst play: a stock on the before-an-event playbook. These live by
 * the buying window — parked until it opens, no buy armed inside the cutoff.
 */
export function isPreCatalystPlay(row: BinaryRow): boolean {
  return row.setupId === "PRE_CATALYST";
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

// Plain words, not the book's name for it ("Trend Template", Minervini): a playbook's text is what an agent writes
// its notes from, and the owner reads those (expert review F1-23).
// The eight checks of chart.trendTemplate (lib/market-data/price-structure.ts), each said: price over the 50-day over the
// 150-day over the 200-day is four of them (the price above the 150- and 200-day, the 150-day above the 200-day, the
// 50-day above both, the price above the 50-day); then the 200-day's rise, the two 52-week checks and the S&P.
const trendTemplate =
  "A long uptrend: the price above its 50-day average, the 50-day above the 150-day, the 150-day above the 200-day and the 200-day higher than 20 sessions ago, within 25% of the 52-week high, 30% or more off the 52-week low, and ahead of the S&P over both 3 and 6 months";

const CATALOG: Omit<Setup, "triggers">[] = [
  {
    id: "BASE_BREAKOUT",
    code: "D1",
    name: "Base breakout",
    // a trend that runs weeks to months: a monthly look.
    researchAgeDays: 30,
    preconditions: [
      trendTemplate,
      "A base on the chart's Base line: 20+ sessions inside a 15% range, its last 10 sessions tighter than the base",
      "The next report at least 10 trading days away",
      "The market in an uptrend: the S&P over its 50-day, or turned up (its first close back over its 20-day since its low); breakouts fail most in a falling market",
    ],
    entry: {
      confirmation: ["Above the pivot and holding, not a poke that slips back"],
      // The buy trigger says it ({pivotChase}): the volume and the 5% are not said twice.
      chaseLimitPct: null,
    },
    sale: { minAtr: MIN_STOP_ATR, floor: { key: "{baseLow}" } },
    // Its trim: a third at 20% above the pivot, in about 8 weeks (O'Neil).
    expectation: { to: "{pivotExpected}", by: { tradingDays: 40 } },
    sizing: "The analyst's trade size, full or half, the analyst's call on each buy; an add is half.",
    failureSigns: ["Closes back under the pivot", "Breakout-day volume below average"],
    line: `A trade of weeks to months: buy the breakout from a tight base on heavy volume, sell on a close back under the pivot or at the floor (the base's low), and trim a third at ${BREAKOUT_EXPECTED_PCT}% above the pivot.`,
    rules: [
      "Adds on strength only: a second buy on a new base above the first, never below what we paid",
      "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it",
      "As it works, the floor moves up under each new tight stretch, keeping part of the gain",
      "A broken floor sells at the floor, a market flush included",
      "After a sale, it is watched again for a new base and its pivot",
    ],
    summary:
      `A stock in a long uptrend that has moved sideways for 4+ weeks in a tightening range under a clear ceiling, bought the day it breaks out on heavy volume. A trade of weeks to months: it expects ${BREAKOUT_EXPECTED_PCT}% above the pivot in about 8 weeks, and a close back under the pivot is a failed breakout.`,
  },
  {
    id: "MOMENTUM_FLAG",
    code: "D2",
    name: "Momentum-leader flag",
    // a flag works in a few weeks or not at all.
    researchAgeDays: 14,
    // Expert review 1.9a: five facts the chart can check (Kullamägi's flag, Minervini's leader).
    preconditions: [
      "Its last leg rose 30% or more in about 3 months",
      "Above its 50- and 200-day averages",
      "Paused at least 3 sessions off its 20-day high, and no more than 25% under it",
      "An average daily range of 3% or more",
      "The next report at least 10 trading days away",
    ],
    entry: {
      confirmation: ["Clears the flag's high on a day the range widens upward, and holds"],
      // The buy trigger says it ({flagHighChase}): the volume and the 5% are not said twice.
      chaseLimitPct: null,
    },
    sale: { minAtr: MIN_STOP_ATR, floor: { key: "{flagLow}" } },
    // Expert review 1.9a: 27% of 1,077 flag buys (2023–2026) reached +20% before the floor within 30 sessions, a median 13 sessions in.
    expectation: { to: { pct: FLAG_EXPECTED_PCT }, by: { tradingDays: 30 } },
    sizing: "The analyst's trade size, full or half, the analyst's call on each buy; an add is half.",
    failureSigns: ["Closes back inside the flag", "Gone nowhere a month after the buy"],
    line: "A trade of weeks to months: buy a leader clearing its flag's high on heavy volume, at most 5% past it; sell on a close back inside the flag or at the floor (the flag's low); no trim, and an add of half on its next new high.",
    rules: [
      "Adds on strength only: half again on its next new high, never below what we paid",
      "In a cautious market, a leader still near its 52-week high and ahead of the S&P over the month is bought on the market's turn up (its first close back over its 20-day since its low) at half, without waiting for risk-on",
      "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it",
      "As it works, the floor moves up under each new flag's low, keeping part of the gain",
      "A broken floor sells at the floor, a market flush included",
      "After a sale, it is watched again for a new flag's high",
    ],
    summary:
      `A leader whose last leg ran 30% or more pauses in a short, shallow flag above its rising averages, and is bought the day it clears the flag's high on heavy volume. A buy expects ${FLAG_EXPECTED_PCT}% within about 6 weeks. Most flags fail small and a few run for months, so it takes no trim and is held for the run. When a report is near, a holding up at least its risk may be held through it; one that isn't is sold before it.`,
  },
  {
    id: "EPISODIC_PIVOT",
    code: "D3",
    name: "Episodic pivot / earnings gap",
    // the gap's news is the case, and the next two weeks show whether it follows through.
    researchAgeDays: 14,
    preconditions: [
      "Not up 30% or more in the 3 months before the news",
      `Gap ≥ ${EP_GAP_MIN_PCT}% at the open on at least ${EP_GAP_MIN_VOLUME_RATIO}× normal volume`,
      "News that changes next year's numbers: a report with sales up 15% or more from a year earlier and guidance raised, an approval, or a contract large against sales; never an offer to buy the company",
    ],
    entry: {
      confirmation: ["It trades above the gap day's high within 10 trading days, without a close under the gap day's low"],
      chaseLimitPct: CHASE_LIMIT_PCT,
    },
    sale: { minAtr: MIN_STOP_ATR, floor: { key: "{gapDayLow}" } },
    expectation: { to: { pct: 25 }, by: { tradingDays: 30 } },
    // The owner's call (expert review 1.7-10): half, until 20 of our own gap buys show they beat the market. A rule, no longer a code multiplier (g-sizing-ways).
    sizing: "Half the analyst's trade size until 20 of our own gap buys beat the market.",
    failureSigns: ["The gap fills", "A close under the gap day's middle", "Not above the buy 5 trading days after it"],
    line: "A trade of weeks after a big surprise: buy above the gap day's high, sell under its low, and take a third off after a week.",
    rules: [
      "Buys half until 20 of our own gap buys beat the market: the playbook is still proving itself here",
      "The buy sits on the gap day's high, a line the report day drew, and stays there while the stock shows whether the news holds; a % move from yesterday's close is a new price after every close, so as a buy it waits for one day's move, not for the news to hold",
      "Adds nothing: the gap is bought once, and a third comes off once it works",
      "Bought after its news; its next report is a new event, gone through only when up at least its risk",
      "Once the third comes off, the floor moves up to the buy",
      "A broken floor sells at the floor, a market flush included",
      "After a sale, it is watched again only on a new gap of its own",
    ],
    summary:
      "A neglected stock reprices on unexpected news with volume many times average; institutions need weeks to build positions, so real gaps start multi-month moves. Breakaway earnings gaps fill within a month under 30% of the time.",
  },
  {
    id: "PEAD",
    code: "D4",
    name: "Post-earnings drift",
    // the drift runs to the next report: a monthly look, the report's own look between.
    researchAgeDays: 30,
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
    sale: { minAtr: MIN_STOP_ATR, floor: { key: "{reportDayLow}" } },
    // Expert review 1.6: the drift scales with the report day's move, and so does the floor's distance, so twice the risk is reached about as often (35–40%) whatever the size.
    expectation: { to: "{twiceRisk}", by: { tradingDays: 60 } },
    sizing: "The analyst's trade size, full or half, the analyst's call on each buy; an add is half.",
    failureSigns: [
      "The report day's low breaks",
      "A beat with flat or vague guidance",
      "Revisions don't follow in the 1–10 days after the report",
    ],
    line: "A trade of weeks after a strong report: buy while the stock holds above the report day's middle, sell under that day's low, and hold to the next report, through it only with a cushion.",
    rules: [
      "The buy sits on the report day's middle, a line the report day drew, and stays there while the stock shows whether the report holds; a % move from yesterday's close is a new price after every close, so as a buy it waits for one day's move, not for the report to hold",
      "Adds nothing: the drift is bought once and held to the next report",
      "Estimates revised up in the last four weeks, with Wall Street's average target well above the price, back a bullish outlook",
      "Goes through the next report only when up at least its risk, else it is sold before it",
      "After a report, a gap down on heavy volume that closes near the day's low is a sale, beat or miss: a drift reverses that way",
      "The floor stays at the report day's low until new structure forms above it",
      "A broken floor sells at the floor, a market flush included",
      "After a sale, it is let go until its next report",
    ],
    summary:
      "A report the market took hard and higher, on heavy volume, keeps drifting for weeks; the bigger that day's move, the stronger the drift, so a 20% day is the best of the setup, not too late. The drift runs to the next report, about 60 trading days, with no trim on the way. When the next report is near, a holding up at least its risk may be held through it; one that isn't is sold before it.",
  },
  {
    id: "MA_PULLBACK",
    code: "D5",
    name: "Pullback to a rising moving average",
    // a two-week trade back to the prior high.
    researchAgeDays: 14,
    preconditions: [
      trendTemplate,
      "Never a stock under a falling 200-day average: that is a downtrend, and its pullbacks are rallies to sell",
      "The first or second pullback to the average since the stock broke out",
      "The pullback comes on below-average volume, not above: heavy volume on the way down is big holders selling",
    ],
    entry: {
      confirmation: ["The 50-day still rising", "The pullback came on below-average volume"],
      chaseLimitPct: CHASE_LIMIT_PCT,
    },
    sale: { minAtr: MIN_STOP_ATR, floor: { atrUnderBuyAverage: true } },
    // Its trim and its 10-session review: back to the prior high the pullback came from.
    expectation: { to: "{priorHigh}", by: { tradingDays: 10 } },
    sizing: "The analyst's trade size, full or half, the analyst's call on each buy; an add is half.",
    failureSigns: ["Closes below the 50-day on heavy volume", "The pullback comes on rising volume"],
    line: "A trade of weeks to months: buy the day the stock turns up off a rising average, sell a normal day's move (1 ATR) under that average or on a heavy close below the 50-day, and trim half at the prior high.",
    rules: [
      "Bought at the turn up off the average, never on the falling day; under a falling 200-day it is left alone",
      "Adds on strength only: the next pullback to the rising average that holds, once the buy is up, never below what we paid",
      "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it",
      "As it works, the floor moves up under each higher low on the average, keeping part of the gain",
      "A broken floor, or a close below the 50-day on heavy volume on a down day, sells, a market flush included",
      "After a sale, it is watched again at its next pullback to a rising average",
    ],
    summary:
      "A leader in a confirmed uptrend, bought on the day it turns up off the rising average its pullbacks have held, with the floor just under that average. A trade of weeks to a few months: half comes off at the prior high, and a close under the 50-day on heavy volume ends it.",
  },
  {
    id: "PRE_CATALYST",
    code: "D8",
    name: "Pre-catalyst run-up (PDUFA and dated binaries)",
    // an event's odds move week to week.
    researchAgeDays: 7,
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
    sale: { minAtr: MIN_STOP_ATR, floor: { key: "{swingLow}" } },
    expectation: { to: { pct: PRE_CATALYST_EXPECTED_PCT }, by: { daysBeforeEvent: PRE_CATALYST_SELL_DAYS } },
    sizing: `Half the analyst's trade size for the run-up. Held through the decision, a ${HOLD_THROUGH_GAP_PCT}% fall may cost at most ${BINARY_MAX_GAP_LOSS_PCT}% of the account: about a quarter of a run-up position.`,
    failureSigns: ["Run-up stalls inside the window", "Negative read-across from a peer's decision"],
    line: `A trade into a dated decision: buy a new 20-day high ${CATALYST_WINDOW_DAYS[1]} to ${CATALYST_WINDOW_DAYS[0]} days before it at half size, and sell ${PRE_CATALYST_SELL_DAYS} days before it unless we choose to hold through.`,
    rules: [
      "Buys half: the run-up is a bet into a yes-or-no decision",
      "Adds nothing: the run-up is sized once",
      "An earnings report inside the window is not the decision: the decision date rules the trade",
      "A broken floor sells at the floor, a market flush included",
      "After the decision, an approval can start a new trade on another playbook",
    ],
    summary: `A dated yes-or-no decision. Trade the run-up (buy ${CATALYST_WINDOW_DAYS[1]} to ${CATALYST_WINDOW_DAYS[0]} days before, sell ${PRE_CATALYST_SELL_DAYS} before, never holding the coin flip by accident) or hold through at a size that survives a ${HOLD_THROUGH_GAP_PCT}% fall.`,
  },
  {
    id: "COMPOUNDER_ACCUMULATION",
    code: "D11",
    name: "Compounder accumulation",
    // a business held for years: quarterly, with each report.
    researchAgeDays: 90,
    preconditions: [
      "Return on capital (operating income ÷ (total assets − current liabilities)) averaged at least 20% over the last five fiscal years, with no year under 15%",
      "Free cash flow at least 80% of net income over those five years",
      "The latest gross margin within 5 points of its five-year high, where the company reports one",
      "A business that will be structurally more valuable in 3–5 years",
    ],
    entry: {
      confirmation: ["The thesis intact", "A stock at new highs on a working thesis is working, not extended"],
      chaseLimitPct: null,
    },
    sale: { minAtr: MIN_STOP_ATR, floor: { key: "{swingLow}" } },
    sizing: "Two equal halves: the first buy is half the analyst's trade size, the add the other half, once the stock is up 7% from the buy and within 10% of its 52-week high.",
    failureSigns: [
      "The named invalidation happens",
      "Guidance cut",
      "Margin break",
      "Failure is the business, never the price: a watch ends at a look at the business, because the buys already wait for the stock to be above its 200-day average",
    ],
    rules: [
      "Buys in two halves: the first buy is half, and its add on strength is the second half, where its add trigger says",
      "Adds on weakness too, lowering the average, when the fall is the market's or its group's and not the company's, every line of the case and its KPIs hold, and the stock is still above its rising 200-day average; never while it trades under its floor",
      "Holds through a report, with a heads-up 7 days before it, and may buy before one; after a gap down on heavy volume that closes near the day's low it stays only if every line of the case cleared, floored under that day's low",
      "Keeps its playbook's floor: it never raises the floor to lock in a gain, and sells on the 15% give-back while up",
      "In a market flush that breaks the floor, it sells the first bounce, not the low: a Sell if above at the broken floor or the 20-day average, whichever is nearer, put on the stock at the look that finds it far under its floor",
      "After a sale, when the case survived, it is watched again on its pullback to a rising 50-day average",
    ],
    summary:
      "A great business held for years, bought in two equal halves while it is in a long uptrend, sold at the floor under its last low, or on a 15% give-back from its high while still up on the buy.",
    line: "A business held for years: buy in two halves while it is in a long uptrend, sell at the floor under its last low or on a 15% give-back from its high while still up on the buy; no deadline.",
  },
  {
    // Expert review 1.15: O'Neil and IBD buy the leaders that hold up best as their group turns, Minervini waits for a
    // higher low, Weinstein never buys under a falling 30-week line; a fall with no news of its own comes back (Chan, 2003).
    id: "SECTOR_SELLOFF_LEADER",
    code: "D14",
    name: "Leader after a sector sell-off",
    // a trade of weeks: the group's turn and the stock's own news move it week to week.
    researchAgeDays: 14,
    preconditions: [
      `Up ${SELLOFF_LEADER_GAIN_PCT}% or more in the year to its 52-week high, set in the last ${SELLOFF_HIGH_WITHIN_MONTHS} months: a leader before the fall`,
      `${SELLOFF_UNDER_HIGH_PCT}% or more under that high since`,
      `Its group's fund (its GICS industry's, else its sector's) fell ${SELLOFF_GROUP_FALL_PCT}% or more from its own high over the same weeks, and the stock fell no more than ${SELLOFF_MAX_TIMES_GROUP} times as much: it fell with its group, not alone`,
      "Its 200-day average not falling: under a falling 200-day it is a downtrend, not a sell-off",
      "No bad news of its own: a guidance cut, a lost customer, an accounting question or a probe makes the fall the company's, and this playbook doesn't buy it",
    ],
    entry: {
      confirmation: ["Nothing in the stock's own news since the watch was written that makes the fall the company's", "The group's fund turning with it, not the stock alone"],
      chaseLimitPct: CHASE_LIMIT_PCT,
    },
    sale: { minAtr: MIN_STOP_ATR, floor: { key: "{higherLow}" } },
    expectation: { to: { pct: SELLOFF_EXPECTED_PCT }, by: { tradingDays: SELLOFF_EXPECTED_SESSIONS } },
    // The owner's call (expert review 1.15-3): half, until 20 of our own buys on it beat the market. A rule, as the gap playbook's is.
    sizing: "Half the analyst's trade size until 20 of our own buys on it beat the market; its one add is half.",
    failureSigns: ["It trades under the higher low", `Not back over its 50-day ${SELLOFF_LOOK_SESSIONS} trading days after the buy`, "News of its own turns the group's fall into the company's"],
    line: "A trade of weeks to months: buy a leader that fell with its whole group back over its 20-day once it holds a higher low and its group's fund turns up, at half size; sell under the higher low, and add half on its close back over the 50-day.",
    rules: [
      "Buys half until 20 of our own buys on it beat the market: the playbook is still proving itself here",
      "Bought on the close back over the 20-day, only once the stock has made a higher low since its low and its group's fund has closed back over its own 20-day; never on the way down",
      "Adds once, half the trade size, on its first close back over the 50-day on heavy volume, 5 or more trading days after the buy and above it; the floor stays where the buy put it",
      "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it",
      `Back over its 50-day, the analyst's own sale rules for a leader take over; not back over it ${SELLOFF_LOOK_SESSIONS} trading days after the buy, it gets a look`,
      "A broken floor sells at the floor, a market flush included",
      "After a sale, it is watched again only after a new fall with its group",
    ],
    summary:
      "A leader knocked down with its whole group, on no news of its own, bought back as the selling ends: its first close over the 20-day once it holds a higher low and its group's fund has turned up too. The floor goes under the higher low; it expects +20% in about 40 trading days, and a few runs pay for many small losses.",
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

/**
 * A playbook as an agent reads it named: its name, then its id, the word a tool's setup_id takes
 * ("Base breakout (BASE_BREAKOUT)"). Name first: led by the id, agents wrote the id into the notes the
 * owner reads ("BASE_BREAKOUT manages the trade", expert review F1-22).
 */
export const playbookTitle = (s: Pick<Setup, "id" | "name">): string => `${s.name} (${s.id})`;

/** The catalog entry, with an account's playbook numbers laid over it when given (DAV-273). */
export function getSetup(id: string, overrides?: SetupOverrides): Setup | undefined {
  const s = SETUPS.find((x) => x.id === id.toUpperCase());
  return s && overrides ? applySetupOverride(s, overrides[s.id]) : s;
}

export function setupIndex(): { id: SetupId; code: string; name: string; researchAgeDays: number }[] {
  return SETUPS.map(({ id, code, name, researchAgeDays }) => ({ id, code, name, researchAgeDays }));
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
