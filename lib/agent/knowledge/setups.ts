/**
 * setups.ts — the playbooks: the buy patterns an analyst trades.
 *
 * A playbook is two parts and nothing else: its words (its name, what it is,
 * what qualifies, how to read it, its rules, and what a buy expects) and its
 * triggers (./playbook-templates, the seed of Settings → Playbook), each with
 * its condition, its numbers in it, its reason and its On fire. Every rule a
 * trigger carries lives there, never in the words; the floor's chart line and
 * its closest distance ride on the floor trigger (`Template.floor`). The guard
 * in ./setups.test.ts fails on a third part, or on a field one playbook alone
 * uses.
 *
 * Read through read_knowledge_library (topic "setup"). A thesis records the
 * pattern it was written on in `Thesis.setupId`. Nothing here refuses
 * anything.
 */

import { etTradingDayDate } from "@/lib/market-hours";
import { applySetupOverride, type SetupOverrides } from "./setup-overrides";
import type { Condition, When } from "@/lib/agent/triggers/condition";
import { PLAYBOOK_TEMPLATES, type Template } from "./playbook-templates";

// ── The numbers code prices ───────────────────────────────────────────────
// A playbook's numbers live where they act: in a trigger's condition, or in its words. These two are the only ones
// here, because a chart key carries them (the {names} table below, code's way to price a line), and each trigger
// sentence that names the key says the number.

/** Do not buy more than this far past the base's or the flag's high: priced into {pivotChase} and {flagHighChase}. */
export const CHASE_LIMIT_PCT = 5;
/** A breakout buy expects the stock this far above its pivot (O'Neil's 20–25%): priced into {pivotExpected}, the trim's line. */
export const BREAKOUT_EXPECTED_PCT = 20;
/** The closest a floor sits under the buy when no playbook's floor trigger says otherwise, in normal days' moves (ATR). */
export const DEFAULT_CLOSEST_ATR = 1;

// ── Types ─────────────────────────────────────────────────────────────────

/**
 * A `{name}` the writer fills from the chart or the calendar at write time.
 * Every name used in a template is defined in PLACEHOLDERS.
 */
export type Placeholder = `{${string}}`;

/**
 * Where a buy's floor goes on the chart when the buy names none (playbookFloor): the key it names, or, with no key, one
 * ATR under the average the playbook's own buy trigger names. It rides on the playbook's floor trigger ("Sell if below
 * the sell price", `Template.floor`). How wide it may be is the analyst's widest stop, one number in the owner's
 * settings (expert review 1.12-6), never the playbook's.
 */
export type SaleFloor =
  | { key: Placeholder }
  /** One ATR under the average the playbook's buy trigger names, or under the buy when that is lower. */
  | { atrUnderBuyAverage: true };

/** The floor trigger's line and its closest distance under the buy, in normal days' moves (ATR): the owner's setting. */
export interface FloorLine {
  line: SaleFloor;
  closestAtr: number;
}

/** Where the floor goes when a buy names none, in words: "the higher low", "a normal day's move (1 ATR) under the average its buy names". */
export function floorLineWords(line: SaleFloor): string {
  return "key" in line ? (PLACEHOLDER_NAMES[line.key] ?? line.key) : "a normal day's move (1 ATR) under the average its buy names, or under the buy if that is lower";
}

/** Where a buy should get to: a chart key priced at the buy, or a % above the buy. */
export type ExpectedTo = Placeholder | { pct: number };
/** By when: about N trading days from the buy, or N days before the stock's event date. */
export type ExpectedBy = { tradingDays: number } | { daysBeforeEvent: number };

/** An expectation's target in words: "the prior high", "+20% from the buy". */
export function expectedToWords(to: ExpectedTo): string {
  return typeof to === "string" ? (PLACEHOLDER_NAMES[to as keyof typeof PLACEHOLDER_NAMES] ?? "a move") : `+${to.pct}% from the buy`;
}

/** What a buy on a playbook expects, in words: "20% above the base's high in about 40 trading days". Null when it names none. */
export function expectsWords(e: PlaybookWords["expects"]): string | null {
  return e ? `${expectedToWords(e.to)} ${expectedByWords(e.by)}` : null;
}

/** An expectation's deadline in words: "in about 10 trading days", "by 7 days before the event". */
export function expectedByWords(by: ExpectedBy): string {
  return "tradingDays" in by ? `in about ${by.tradingDays} trading days` : `by ${by.daysBeforeEvent} days before the event`;
}

export type TemplateCondition = Omit<Condition, "value"> & { value?: number | Placeholder };
export type TemplatePredicate = TemplateCondition | { match: "all"; conditions: TemplateCondition[] };

/**
 * A playbook's words: what you and every agent read. Each sentence has one home here, and a rule a trigger already
 * carries is not said again.
 */
export interface PlaybookWords {
  name: string;
  /** What it is: one paragraph, read by you on the Thesis tab and Settings, and by every agent. */
  about: string;
  /** What qualifies: the facts a stock needs, each with its number written in. */
  qualifies: string[];
  /** How to read it: what confirms the way, what working and failing look like, beyond what its triggers say. */
  howToRead: string[];
  /** Its rules: how a buy is sized, adds, reports, how the floor moves, a market flush, and after a sale. */
  rules: string[];
  /**
   * What a buy expects, the last sentence of what it is in a form code prices: a chart key or a % above the buy, and by
   * when. Priced at the buy and kept on its Order (lib/agent/expectation.ts); nothing trades on it.
   */
  expects?: { to: ExpectedTo; by: ExpectedBy };
}

/**
 * A playbook is two parts, its words and its triggers, and nothing else (the guard in ./setups.test.ts). `id` is the
 * key a stock stores (Thesis.setupId), unseen.
 */
export interface Setup {
  /** Stable id stored on Thesis.setupId. */
  id: SetupId;
  words: PlaybookWords;
  /** The triggers the playbook writes on a stock, the seed of Settings → Playbook (./playbook-templates). */
  triggers: Template[];
}
/** The same thing by its plain name. */
export type Playbook = Setup;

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

/** Every playbook. */
export const SETUP_IDS = [
  "BASE_BREAKOUT",
  "MOMENTUM_FLAG",
  "EPISODIC_PIVOT",
  "PEAD",
  "MA_PULLBACK",
  "PRE_CATALYST",
  "COMPOUNDER_ACCUMULATION",
  "SECTOR_SELLOFF_LEADER",
  "LEADER_WATCH",
  "REPORT_WATCH",
  "COMPOUNDER_WATCH",
  "EVENT_WATCH",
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

const conditionsOf = (p: TemplatePredicate): TemplateCondition[] => ("match" in p ? p.conditions : [p]);

type BinaryRow = {
  setupId?: string | null;
  catalystDate?: Date | string | null;
};

/**
 * True when a playbook's triggers read the stock's event date (a condition on `variable: "event"`): they can't be
 * priced without it. Read off the playbook's own triggers, the account's where the caller has them, the catalog's
 * otherwise (Dave, Dec 9: no code branches on one playbook by its id).
 */
export function triggersReadEventDate(setupId: string | null | undefined, templates?: readonly Template[] | null): boolean {
  const triggers = templates ?? (isNamedSetup(setupId) ? PLAYBOOK_TEMPLATES[setupId] : []);
  return triggers.some((t) => conditionsOf(t.predicate).some((c) => c.variable === "event"));
}


/**
 * The buying window a playbook's buy trigger reads on the event date, in days before it, [closes, opens]: "from 70 days
 * before the event, until 21" is [21, 70]. Read off the triggers given (the account's, or the catalog's); null when no
 * buy reads a window on the date.
 */
export function eventWindowOf(templates: readonly Template[]): [number, number] | null {
  for (const t of templates.filter((x) => x.action === "ENTER")) {
    const c = conditionsOf(t.predicate).find((x) => x.watch === "from_date" && x.variable === "event" && x.is === "before");
    const until = (c?.settings as { until?: unknown } | undefined)?.until;
    if (typeof c?.value === "number" && typeof until === "number") return [until, c.value];
  }
  return null;
}

/**
 * Where a stock's event date sits against its own playbook's buying window, in one plain line (DAV-338). The trigger
 * run deciding a buy is told it, and the proposal Dave approves carries it. It is information, never a gate: a buy that
 * fires outside the window still goes to the run, which decides.
 *
 * The window is the stock's playbook's buy trigger's own two numbers (eventWindowOf), the account's triggers where the
 * caller passes them, the catalog's otherwise. CORT, 2026-09-29, the FDA date Dec 17: "79 days to the event date
 * (Dec 17), 9 days before this setup's window opens (Oct 8)." Its trigger run was told nothing of the kind and
 * proposed a buy.
 *
 * Null when its playbook's buy reads no window on the date, or the stock has no date.
 */
export function eventWindowLine(row: BinaryRow, asOf: Date = new Date(), templates?: readonly Template[] | null): string | null {
  const window = eventWindowOf(templates ?? (isNamedSetup(row.setupId) ? PLAYBOOK_TEMPLATES[row.setupId] : []));
  if (!window || !row.catalystDate) return null;
  const DAY = 86_400_000;
  const event = new Date(row.catalystDate);
  // Both are 00:00 UTC of a calendar date (the ET trading day for today).
  const daysOut = Math.round((event.getTime() - etTradingDayDate(asOf).getTime()) / DAY);
  const [closes, opens] = window;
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
 * The days to a stock's event, on a playbook whose triggers read the date, as a fact and nothing else: the
 * line a trigger run's buy fire carries (unit 5.4, Dec 2). The window is the
 * playbook's rule, and the run is sent its playbook in full, so the message
 * says only where the date is. The proposal keeps `eventWindowLine`.
 * Null when its playbook's triggers don't read the date, or the stock has no date.
 */
export function eventDateLine(row: BinaryRow, asOf: Date = new Date()): string | null {
  if (!triggersReadEventDate(row.setupId) || !row.catalystDate) return null;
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

const CATALOG: Array<{ id: SetupId; words: PlaybookWords }> = [
  {
    id: "BASE_BREAKOUT",
    words: {
      name: "Base breakout",
      about:
        "A stock in a long uptrend that has moved sideways for 4 or more weeks in a tightening range under a clear ceiling, bought the day it breaks out on heavy volume. A trade of weeks to months; a close back under the pivot is a failed breakout.",
      qualifies: [
        trendTemplate,
        "A base on the chart's Base line: 20+ sessions inside a 15% range, its last 10 sessions tighter than the base",
        "The next report at least 10 trading days away",
        "The market in an uptrend: the S&P over its 50-day, or turned up (its first close back over its 20-day since its low); breakouts fail most in a falling market",
      ],
      howToRead: ["A real breakout is above the pivot and holding, not a poke that slips back", "Breakout-day volume below average is a breakout that may not hold"],
      rules: [
        "Sized at the analyst's trade size, full or half, the analyst's call on each buy; an add is half",
        "Adds on strength only: a second buy on a new base above the first, never below what we paid",
        "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it",
        "As it works, the floor moves up under each new tight stretch, keeping part of the gain",
        "A broken floor sells at the floor, a market flush included",
        "After a sale, it is watched again for a new base and its pivot",
      ],
      // Its trim: a third at 20% above the pivot, in about 8 weeks (O'Neil).
      expects: { to: "{pivotExpected}", by: { tradingDays: 40 } },
    },
  },
  {
    id: "MOMENTUM_FLAG",
    words: {
      name: "Momentum-leader flag",
      about:
        "A leader whose last leg ran 30% or more pauses in a short, shallow flag above its rising averages, and is bought the day it clears the flag's high on heavy volume, at most 5% past it. Most flags fail small and a few run for months, so it takes no trim and is held for the run; a close back inside the flag or the flag's low sells it.",
      // Expert review 1.9a: five facts the chart can check (Kullamägi's flag, Minervini's leader).
      qualifies: [
        "Its last leg rose 30% or more in about 3 months",
        "Above its 50- and 200-day averages",
        "Paused at least 3 sessions off its 20-day high, and no more than 25% under it",
        "An average daily range of 3% or more",
        "The next report at least 10 trading days away",
      ],
      howToRead: ["It clears the flag's high on a day the range widens upward, and holds"],
      rules: [
        "Sized at the analyst's trade size, full or half, the analyst's call on each buy; an add is half",
        "Adds on strength only: half again on its next new high, never below what we paid",
        "In a cautious market, a leader still near its 52-week high and ahead of the S&P over the month is bought on the market's turn up (its first close back over its 20-day since its low) at half, without waiting for risk-on",
        "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it",
        "As it works, the floor moves up under each new flag's low, keeping part of the gain",
        "A broken floor sells at the floor, a market flush included",
        "After a sale, it is watched again for a new flag's high",
      ],
      // Expert review 1.9a: 27% of 1,077 flag buys (2023–2026) reached +20% before the floor within 30 sessions, a median 13 sessions in.
      expects: { to: { pct: 20 }, by: { tradingDays: 30 } },
    },
  },
  {
    id: "EPISODIC_PIVOT",
    words: {
      name: "Episodic pivot / earnings gap",
      about:
        "A neglected stock reprices on unexpected news with volume many times average; institutions need weeks to build positions, so real gaps start multi-month moves, and breakaway earnings gaps fill within a month under 30% of the time. A trade of weeks: bought above the gap day's high, sold under its low, a third off after a week.",
      qualifies: [
        "Not up 30% or more in the 3 months before the news",
        "A gap of 8% or more at the open, on at least 3× normal volume",
        "News that changes next year's numbers: a report with sales up 15% or more from a year earlier and guidance raised, an approval, or a contract large against sales; never an offer to buy the company",
      ],
      howToRead: [
        "It trades above the gap day's high within 10 trading days, without a close under the gap day's low",
        "A buy more than 5% past the gap day's high is a chase: wait for the next line",
        "The gap filling is the gap failing",
      ],
      rules: [
        "Buys half the analyst's trade size until 20 of our own gap buys beat the market: the playbook is still proving itself here",
        "The buy sits on the gap day's high, a line the report day drew, and stays there while the stock shows whether the news holds; a % move from yesterday's close is a new price after every close, so as a buy it waits for one day's move, not for the news to hold",
        "Adds nothing: the gap is bought once, and a third comes off once it works",
        "Bought after its news; its next report is a new event, gone through only when up at least its risk",
        "Once the third comes off, the floor moves up to the buy",
        "A broken floor sells at the floor, a market flush included",
        "After a sale, it is watched again only on a new gap of its own",
      ],
      expects: { to: { pct: 25 }, by: { tradingDays: 30 } },
    },
  },
  {
    id: "PEAD",
    words: {
      name: "Post-earnings drift",
      about:
        "A report the market took hard and higher, on heavy volume, keeps drifting for weeks; the bigger that day's move, the stronger the drift, so a 20% day is the best of the setup, not too late. Bought while the stock holds above the report day's middle, sold under that day's low, and held to the next report, with no trim on the way. When the next report is near, a holding up at least its risk may be held through it; one that isn't is sold before it.",
      qualifies: [
        "Reported 1 to 3 trading days ago: the drift's buy is made in those days, and past them the setup no longer applies",
        "An EPS surprise of 5% or more and a revenue beat; guidance raised",
        "The report day (the first session that traded the news) closed above the close before the report, beat the S&P that day, and traded at least 2× the 20-day average volume. Judged once that day has closed: a pick made before it trades has nothing to judge yet",
        "Not already 10% or more past the report day's middle",
        "Never a beat the market sold: a beat that gaps down is a fade signal, not a buy",
      ],
      howToRead: [
        "The surprise and the guidance confirmed from the release or the transcript",
        "A buy more than 10% past the report day's middle is a chase",
        "A beat with flat or vague guidance is a weak drift",
        "Estimates not revised up in the 1–10 days after the report is a drift that isn't coming",
      ],
      rules: [
        "Sized at the analyst's trade size, full or half, the analyst's call on each buy",
        "The buy sits on the report day's middle, a line the report day drew, and stays there while the stock shows whether the report holds; a % move from yesterday's close is a new price after every close, so as a buy it waits for one day's move, not for the report to hold",
        "Adds nothing: the drift is bought once and held to the next report",
        "Estimates revised up in the last four weeks, with Wall Street's average target well above the price, back a bullish outlook",
        "Goes through the next report only when up at least its risk, else it is sold before it",
        "After a report, a gap down on heavy volume that closes near the day's low is a sale, beat or miss: a drift reverses that way",
        "The floor stays at the report day's low until new structure forms above it",
        "A broken floor sells at the floor, a market flush included",
        "After a sale, it is let go until its next report",
      ],
      // Expert review 1.6: the drift scales with the report day's move, and so does the floor's distance, so twice the risk is reached about as often (35–40%) whatever the size.
      expects: { to: "{twiceRisk}", by: { tradingDays: 60 } },
    },
  },
  {
    id: "MA_PULLBACK",
    words: {
      name: "Pullback to a rising moving average",
      about:
        "A leader in a confirmed uptrend, bought on the day it turns up off the rising average its pullbacks have held, with the floor a normal day's move under that average. A trade of weeks to a few months; a close under the 50-day on heavy volume ends it.",
      qualifies: [
        trendTemplate,
        "Never a stock under a falling 200-day average: that is a downtrend, and its pullbacks are rallies to sell",
        "The first or second pullback to the average since the stock broke out",
        "The pullback comes on below-average volume, not above: heavy volume on the way down is big holders selling",
      ],
      howToRead: ["The 50-day still rising, and the pullback on below-average volume", "A buy more than 5% past the price its buy trigger fired at is a chase", "A pullback on rising volume is the pullback failing"],
      rules: [
        "Sized at the analyst's trade size, full or half, the analyst's call on each buy; an add is half",
        "Bought at the turn up off the average, never on the falling day; under a falling 200-day it is left alone",
        "Adds on strength only: the next pullback to the rising average that holds, once the buy is up, never below what we paid",
        "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it",
        "As it works, the floor moves up under each higher low on the average, keeping part of the gain",
        "A broken floor, or a close below the 50-day on heavy volume on a down day, sells, a market flush included",
        "After a sale, it is watched again at its next pullback to a rising average",
      ],
      // Its trim and its 10-session review: back to the prior high the pullback came from.
      expects: { to: "{priorHigh}", by: { tradingDays: 10 } },
    },
  },
  {
    id: "PRE_CATALYST",
    words: {
      name: "Pre-catalyst run-up (PDUFA and dated binaries)",
      about:
        "A dated yes-or-no decision. Trade the run-up: buy a new 20-day high 70 to 21 days before the date at half size, and sell 7 days before it, never holding the coin flip by accident; or hold through at a size that survives a 60% fall.",
      qualifies: [
        // Expert review 1.8: a run-up exists because a binary lands on a known day.
        "A yes-or-no decision on a date a regulator or the company has set: an FDA decision, an advisory committee vote, a dated trial readout. A guided window (\"first half of 2027\"), an earnings report, a merger closing or an index change is not one",
        "A positive advisory-committee vote if one happened",
        "Cash runway past the decision",
        "Sub-$1B single-asset names: supplemental approvals and label expansions only",
      ],
      // What the buy line can't see; the window, the new high and the price above today's are the line itself.
      howToRead: [
        "Nothing in the stock's own news since the watch was written that changes the odds of a yes",
        "No peer's decision on the same kind of drug went against it: a read-across from a peer's no is the run-up failing",
        "A buy more than 5% past the new 20-day high is a chase",
        "A run-up that stalls inside the window is one that isn't coming",
      ],
      rules: [
        "Buys half the analyst's trade size: the run-up is a bet into a yes-or-no decision. Held through the decision, a 60% fall may cost at most 0.5% of the account: about a quarter of a run-up position",
        "Adds nothing: the run-up is sized once",
        "An earnings report inside the window is not the decision: the decision date rules the trade",
        "A broken floor sells at the floor, a market flush included",
        "After the decision, an approval can start a new trade on another playbook",
      ],
      expects: { to: { pct: 20 }, by: { daysBeforeEvent: 7 } },
    },
  },
  {
    id: "COMPOUNDER_ACCUMULATION",
    words: {
      name: "Compounder accumulation",
      about:
        "A great business held for years, bought in two equal halves while it is in a long uptrend, sold at the floor under its last low, or on a 15% give-back from its high while still up on the buy.",
      qualifies: [
        "Return on capital (operating income ÷ (total assets − current liabilities)) averaged at least 20% over the last five fiscal years, with no year under 15%",
        "Free cash flow at least 80% of net income over those five years",
        "The latest gross margin within 5 points of its five-year high, where the company reports one",
        "A business that will be structurally more valuable in 3–5 years",
      ],
      howToRead: [
        "The case intact: a stock at new highs on a working case is working, not extended",
        "Failure is the business, never the price: the named invalidation, a guidance cut, a margin break. A watch ends at a look at the business, because the buys already wait for the stock to be above its 200-day average",
      ],
      rules: [
        "Buys in two equal halves: the first buy is half the analyst's trade size, and its add on strength is the second half, once the stock is up 7% from the buy and within 10% of its 52-week high",
        "Adds on weakness too, lowering the average, when the fall is the market's or its group's and not the company's, every line of the case and its KPIs hold, and the stock is still above its rising 200-day average; never while it trades under its floor",
        "Holds through a report, with a heads-up 7 days before it, and may buy before one; after a gap down on heavy volume that closes near the day's low it stays only if every line of the case cleared, floored under that day's low",
        "Keeps its playbook's floor: it never raises the floor to lock in a gain, and sells on the 15% give-back while up",
        "In a market flush that breaks the floor, it sells the first bounce, not the low: a Sell if above at the broken floor or the 20-day average, whichever is nearer, put on the stock at the look that finds it far under its floor",
        "After a sale, when the case survived, it is watched again on its pullback to a rising 50-day average",
      ],
    },
  },
  {
    // Expert review 1.15: O'Neil and IBD buy the leaders that hold up best as their group turns, Minervini waits for a
    // higher low, Weinstein never buys under a falling 30-week line; a fall with no news of its own comes back (Chan, 2003).
    id: "SECTOR_SELLOFF_LEADER",
    words: {
      name: "Leader after a sector sell-off",
      about:
        "A leader knocked down with its whole group, on no news of its own, bought back as the selling ends: its first close over the 20-day once it holds a higher low and its group's fund has turned up too, at half size. The floor goes under the higher low, and its one add is half on its close back over the 50-day. A few runs pay for many small losses.",
      qualifies: [
        "Up 50% or more in the year to its 52-week high, set in the last 6 months: a leader before the fall",
        "20% or more under that high since",
        "Its group's fund (its GICS industry's, else its sector's) fell 10% or more from its own high over the same weeks, and the stock fell no more than 2.5 times as much: it fell with its group, not alone",
        "Its 200-day average not falling: under a falling 200-day it is a downtrend, not a sell-off",
        "No bad news of its own: a guidance cut, a lost customer, an accounting question or a probe makes the fall the company's, and this playbook doesn't buy it",
      ],
      howToRead: [
        "Nothing in the stock's own news since the watch was written that makes the fall the company's: news of its own turns the group's fall into the company's",
        "The group's fund turning with it, not the stock alone",
        "A buy more than 5% past the close back over the 20-day is a chase",
      ],
      rules: [
        // The owner's call (expert review 1.15-3): half, until 20 of our own buys on it beat the market.
        "Buys half the analyst's trade size until 20 of our own buys on it beat the market: the playbook is still proving itself here",
        "Bought on the close back over the 20-day, only once the stock has made a higher low since its low and its group's fund has closed back over its own 20-day; never on the way down",
        "Adds once, half the trade size, on its first close back over the 50-day on heavy volume, 5 or more trading days after the buy and above it; the floor stays where the buy put it",
        "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it",
        "Back over its 50-day, the analyst's own sale rules for a leader take over; not back over it 30 trading days after the buy, it gets a look",
        "A broken floor sells at the floor, a market flush included",
        "After a sale, it is watched again only after a new fall with its group",
      ],
      expects: { to: { pct: 20 }, by: { tradingDays: 40 } },
    },
  },
  {
    id: "LEADER_WATCH",
    words: {
      name: "Tech leader watch",
      about:
        "The leaders of a new technology cycle, and the companies that supply it, that we want to own. A stock sits here until it gives us a buy: a breakout from a base, a flag after a run, a gap on news, a pullback to a rising average, or the end of its group's sell-off. Which one it gives decides the playbook it moves onto, its floor and how we sell. Most weeks a stock here needs nothing; its Review triggers say when to review it.",
      qualifies: [
        "Sales up 20% or more on a year ago, and growing faster than a year ago",
        "Above its 200-day average, with the 200-day rising",
        "Within 25% of its 52-week high",
        "Ahead of the S&P over 3 months",
        "For a buy after its group's sell-off, the price facts are read as of before its group fell: a leader can drop 30–40% and under its 200-day in a group sell-off",
      ],
      howToRead: [
        "Read the chart line on its row (basing, running, pulled back, gapped) and the trigger that fired",
        "A stock already 5% past its buy point is not a buy: wait for the next one, a flag, a new base, a pullback",
        "When two of these happen at once, take the one whose floor is closer",
      ],
      rules: ["Done when the reason it led is gone: growth slows two quarters in a row, the product that carried it fades, or its group stops leading"],
    },
  },
  {
    id: "REPORT_WATCH",
    words: {
      name: "Report watch",
      about:
        "Companies whose latest report the market bought on heavy volume. The drift after a strong report runs for weeks, and the bigger the report day, the further it runs. A watch lives from one report to the next: a report that gives us no buy leaves the stock waiting for the next one.",
      qualifies: [
        "Beat earnings estimates by 5% or more, beat on sales, and raised guidance",
        "The report day closed up, beat the S&P that day, and traded at least 2× normal volume; a 15–20% day is the best of it, not too late",
        "Not already 5% past the report day's high at the first Review",
      ],
      howToRead: [
        "The size of the report day is the edge: a day under 5% is the weakest drift, worth half size or a pass",
        "A close under the report day's middle says the report isn't holding yet",
      ],
      rules: [
        "Ten trading days before the next report, decide: keep it through the report (a new report day can start a new drift) or let it go",
        "Done when the case breaks, any day",
      ],
    },
  },
  {
    id: "COMPOUNDER_WATCH",
    words: {
      name: "Compounder watch",
      about: "Businesses that compound for years. We wait for the price to give us a buy, and buy in two halves. The price picks the day; the business decides whether we keep watching.",
      qualifies: [
        "Return on capital averaged 20% or more over five years, with no year under 15%",
        "Free cash flow at least 80% of net income over those years",
        "Gross margin within 5 points of its five-year high",
        "A business that will be worth more in 3 to 5 years, said in the thesis",
      ],
      howToRead: ["A great business at new highs is working, not extended", "A stock under a falling 200-day is not a buy: wait"],
      rules: ["Done when the business breaks (the reason we named, a guidance cut, a margin break), never on a price"],
    },
  },
  {
    id: "EVENT_WATCH",
    words: {
      name: "Event watch",
      about:
        "Small and mid-size drug and device companies with a yes-or-no decision on a date set in a filing. We buy the rise into the date at half size and sell before the answer. We buy the rise or a dip, both inside the run-up window. Days here are calendar days.",
      qualifies: [
        "An FDA decision date, an advisory vote or a dated readout in the company's own filings; never a guided window",
        "21 to 70 days away when we buy",
        "Cash to last past the decision",
        "A positive advisory vote, if there was one",
      ],
      howToRead: [
        "Read the stock's own news before buying a dip: a dip on a peer's bad decision on the same kind of drug is not a dip to buy",
        "More than 15% under its high, find out why first",
      ],
      rules: [
        "Done when the decision is out (unless another dated one follows), or the date slips out of the window",
        "Done earlier when the case breaks: the FDA asks for more, an advisory committee votes against it, a peer's drug of the same kind is turned down, or the company has to raise money before the decision",
      ],
    },
  },
];

export const SETUPS: Setup[] = CATALOG.map((s) => ({ ...s, triggers: PLAYBOOK_TEMPLATES[s.id] }));


// ── Read off the triggers ─────────────────────────────────────────────────


/** The playbook's floor trigger, "Sell if below the sell price", the sale the buy names. */
export const isFloorTemplate = (t: Template): boolean => t.action === "EXIT" && conditionsOf(t.predicate).some((c) => c.value === "{sellPrice}");

/** Where the playbook's floor goes when a buy names none, and how close to the buy it may sit: on its floor trigger. */
export function floorOf(s: Pick<Setup, "triggers">): FloorLine | null {
  return s.triggers.find((t) => isFloorTemplate(t) && t.floor)?.floor ?? null;
}

/** The closest a buy's floor sits under the buy on this playbook, in normal days' moves (ATR). */
export const closestAtrOf = (s: Pick<Setup, "triggers">): number => floorOf(s)?.closestAtr ?? DEFAULT_CLOSEST_ATR;


// ── The analyst's setups (DAV-280) ────────────────────────────────────────

/** The playbooks of an analyst with none chosen: the owner's default, a list like any analyst's (Dave, Dec 9). */
export const NONE_CHOSEN: readonly SetupId[] = ["BASE_BREAKOUT", "MOMENTUM_FLAG", "EPISODIC_PIVOT", "PEAD", "MA_PULLBACK", "PRE_CATALYST", "COMPOUNDER_ACCUMULATION", "SECTOR_SELLOFF_LEADER"];

/**
 * The setups an analyst may write on: `AgentConfig.setupIds`, a setting on
 * the analyst (the builder proposes it, the analyst page edits it). An
 * analyst with none chosen gets the whole catalog rather than nothing — a
 * blank setting must never silently empty the writer's choices. Unknown ids
 * (a setup since removed) are ignored.
 */
export function setupsForAnalyst(setupIds: readonly string[] | null | undefined, overrides?: SetupOverrides): Setup[] {
  const chosen = (setupIds ?? []).filter(isNamedSetup);
  const list = (chosen.length ? chosen : NONE_CHOSEN).map((id) => SETUPS.find((s) => s.id === id)!);
  return overrides ? list.map((s) => applySetupOverride(s, overrides[s.id])) : list;
}

// ── Lookups ───────────────────────────────────────────────────────────────

/**
 * A playbook as an agent reads it named: its name, then its id, the word a tool's setup_id takes
 * ("Base breakout (BASE_BREAKOUT)"). Name first: led by the id, agents wrote the id into the notes the
 * owner reads ("BASE_BREAKOUT manages the trade", expert review F1-22).
 */
export const playbookTitle = (s: Pick<Setup, "id" | "words">): string => `${s.words.name} (${s.id})`;

/** The catalog entry, with an account's playbook numbers laid over it when given (DAV-273). */
export function getSetup(id: string, overrides?: SetupOverrides): Setup | undefined {
  const s = SETUPS.find((x) => x.id === id.toUpperCase());
  return s && overrides ? applySetupOverride(s, overrides[s.id]) : s;
}

export function setupIndex(): { id: SetupId; name: string }[] {
  return SETUPS.map((s) => ({ id: s.id, name: s.words.name }));
}


/** The `{placeholders}` a template uses. */
export function templatePlaceholders(p: TemplatePredicate | null): string[] {
  return p ? conditionsOf(p).flatMap((c) => (typeof c.value === "string" ? [c.value] : [])) : [];
}

/** The template with each `{placeholder}` replaced by `fill(name)`. */
export function fillTemplate(p: TemplatePredicate, fill: (name: Placeholder) => number): When {
  const filled = (c: TemplateCondition) => ({ ...c, value: typeof c.value === "string" ? fill(c.value) : c.value }) as Condition;
  return "match" in p ? { match: "all", conditions: p.conditions.map(filled) } : filled(p);
}
