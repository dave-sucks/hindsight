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
 * Read through get_playbooks. A thesis records the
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

/** Do not buy more than this far past the base's, the flag's or the gap day's high: priced into {pivotChase}, {flagHighChase} and {gapDayHighChase}. */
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
 * settings, never the playbook's.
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
  /** How to read it: what confirms a buy, what working and failing look like, beyond what its triggers say. */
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

// ── The keys code prices ──────────────────────────────────────────────────

/** Where each key comes from, in the words of the stock's chart block: code writes its number (fillValue in ./playbooks). */
export const PLACEHOLDERS: Record<Placeholder, string> = {
  "{pivot}": "the pivot on the chart's Base line",
  "{pivotChase}": `the pivot × ${1 + CHASE_LIMIT_PCT / 100}, the most a buy chases`,
  "{pivotExpected}": `the pivot × ${1 + BREAKOUT_EXPECTED_PCT / 100}, what a breakout buy expects`,
  "{flagHigh}": "the 20-day high on the chart's Range line (on a holding bought out of a flag, that flag's high)",
  "{flagHighChase}": `the flag's high × ${1 + CHASE_LIMIT_PCT / 100}, the most a buy chases`,
  "{gapDayHigh}": "the high of the gap up the stock's own lines were priced from, else the newest gap up on the chart's Gaps line",
  "{gapDayHighChase}": `that gap day's high × ${1 + CHASE_LIMIT_PCT / 100}, the most a buy chases`,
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
  "{gapDayHighChase}": `the chase limit (${CHASE_LIMIT_PCT}% above the gap day's high)`,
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
] as const;
export type SetupId = (typeof SETUP_IDS)[number];

/**
 * What a review stores when it looked and no catalog setup fits the stock. The reason is the review's own sentence on
 * the Activity line. Every reader treats it as "no setup": getSetup returns nothing for it.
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
 * otherwise: no code branches on one playbook by its id.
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
 * Where a stock's event date sits against its own playbook's buying window, in one plain line. The trigger run deciding
 * a buy is told it, and the proposal carries it. It is information, never a gate: a buy that fires outside the window
 * still goes to the run, which decides.
 *
 * The window is the stock's playbook's buy trigger's own two numbers (eventWindowOf), the account's triggers where the
 * caller passes them, the catalog's otherwise. Example: "79 days to the event date (Dec 17), 9 days before this
 * setup's window opens (Oct 8)."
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
  const rule = `This playbook's buy reads ${opens} to ${closes} days before the event.`;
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
 * The days to a stock's event, on a playbook whose triggers read the date, as a fact and nothing else: the line a
 * trigger run's buy fire carries. The window is the playbook's rule, and the run is sent its playbook in full, so the
 * message says only where the date is. The proposal keeps `eventWindowLine`.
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
// its notes from, and the owner reads those.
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
        "Buy the day a stock in a long uptrend clears the high of a tight base of 4 or more weeks on heavy volume, at most 5% past it. Sell on a close back under the base's high, or the moment it trades under the base's low, and trim a third on the way up; held for weeks to months. A base that tightens under a clear ceiling means the sellers are used up, and a breakout on heavy volume is the big funds buying what is left.",
      qualifies: [
        trendTemplate,
        "A base on the chart's Base line: 20+ sessions inside a 15% range, its last 10 sessions tighter than the base",
        "The next report at least 10 trading days away",
        "The market in an uptrend: the S&P over its 50-day, or turned up (its first close back over its 20-day since its low); breakouts fail most in a falling market",
      ],
      howToRead: ["A real breakout holds above the base's high; a poke that slips back is not one", "Breakout-day volume below average is a breakout that may not hold"],
      rules: [
        "Sized at the analyst's trade size, full or half, the analyst's call on each buy; an add is half",
        "Adds on strength only: a second buy on a new base above the first, never below what we paid",
        "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, otherwise it is sold before it",
        "As it works, the floor moves up under each new tight stretch, keeping part of the gain",
        "A stock up 20% within 3 weeks of the buy is a leader: it is held 8 weeks, untrimmed, and its floor moves only under a new tight stretch",
        "A broken floor sells at the floor, a market flush included",
        "After a sale, it is watched again for a new base",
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
        "Buy the day a leader that just ran 30% or more clears the high of a short, shallow flag on heavy volume, at most 5% past it. Sell on a close back inside the flag, or the moment it trades under the flag's low; no trim, held for the whole run, weeks to months. Most flags fail small and a few run for months, so the ones that work are held untrimmed to pay for the rest.",
      // Five facts the chart can check (Kullamägi's flag, Minervini's leader).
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
        "In a cautious market, a leader still near its 52-week high and ahead of the S&P over the month is bought at half on the market's turn up (the S&P's first close back over its 20-day since its low)",
        "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, otherwise it is sold before it",
        "As it works, the floor moves up under each new flag's low, keeping part of the gain",
        "A broken floor sells at the floor, a market flush included",
        "After a sale, it is watched again for a new flag",
      ],
      // 27% of 1,077 flag buys (2023–2026) reached +20% before the floor within 30 sessions, a median 13 sessions in.
      expects: { to: { pct: 20 }, by: { tradingDays: 30 } },
    },
  },
  {
    id: "EPISODIC_PIVOT",
    words: {
      name: "Episodic pivot / earnings gap",
      about:
        "Buy above the gap day's high, at most 5% past it, sell under its low, take a third off after a week; held for weeks. A real news gap on heavy volume starts a move of months, because big funds need weeks to buy in.",
      qualifies: [
        "Not up 30% or more in the 3 months before the news",
        "A gap of 8% or more at the open, on at least 3× normal volume",
        "News that changes next year's numbers: a report with sales up 15% or more from a year earlier and guidance raised, an approval, or a contract large against sales; never an offer to buy the company",
      ],
      howToRead: [
        "It trades above the gap day's high within 10 trading days, without a close under the gap day's low",
        "A breakaway earnings gap fills within a month less than 30% of the time: the gap filling is the gap failing",
      ],
      rules: [
        "Buys half the analyst's trade size: the playbook is still proving itself here",
        "Adds nothing: the gap is bought once",
        "Its next report is a new event: it goes through only when up at least its risk; otherwise it is sold before it",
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
        "Buy while the stock holds above the middle of a strong report day, sell under that day's low, and hold to the next report with no trim; held for weeks. The market takes weeks to price a big surprise, so a report it bought hard on heavy volume keeps drifting, and the bigger that day's move, the further it drifts.",
      qualifies: [
        "Reported 1 to 3 trading days ago: the buy is made in those days, and past them the playbook no longer applies",
        "An EPS surprise of 5% or more and a revenue beat; guidance raised",
        "The report day (the first session that traded the news) closed above the close before the report, beat the S&P that day, and traded at least 2× the 20-day average volume. Judge it only once that day has closed",
        "Not already 10% or more past the report day's middle",
        "Never a beat the market sold: a beat that gaps down is a fade signal, not a buy",
      ],
      howToRead: [
        "The surprise and the guidance confirmed from the release or the transcript",
        "A 20% report day is the best of it, not too late",
        "A buy more than 10% past the report day's middle is a chase",
        "A beat with flat or vague guidance is a weak drift",
        "Estimates revised up in the last four weeks, with Wall Street's average target well above the price, back a bullish outlook",
        "Estimates not revised up in the 1–10 days after the report is a drift that isn't coming",
      ],
      rules: [
        "Sized at the analyst's trade size, full or half, the analyst's call on each buy",
        "Adds nothing: the drift is bought once and held to the next report",
        "Goes through the next report only when up at least its risk; otherwise it is sold before it",
        "After a report, a gap down on heavy volume that closes near the day's low sells, beat or miss: that is how a drift reverses",
        "The floor stays at the report day's low until new structure forms above it",
        "A broken floor sells at the floor, a market flush included",
        "After a sale, it is let go until its next report",
      ],
      // The drift scales with the report day's move, and so does the floor's distance, so twice the risk is reached about as often (35–40%) whatever the size.
      expects: { to: "{twiceRisk}", by: { tradingDays: 60 } },
    },
  },
  {
    id: "MA_PULLBACK",
    words: {
      name: "Pullback to a rising moving average",
      about:
        "Buy the day a leader in a long uptrend, above its 200-day average, turns up within 2% of its rising 50-day average, the average its pullbacks have held. Sell a normal day's move under the 50-day, or on a heavy-volume down day that closes under it; back at the prior high, it is a breakout point, and the agent decides whether to hold, add or move it to Base breakout. Held for weeks to a few months: most buys that fail do it in the first two weeks, and the few that work run for two or three months, so those are held. Big holders buy more on quiet dips in a stock they want, so the 50-day its pullbacks have held is where they step in again.",
      qualifies: [
        trendTemplate,
        "Never a stock under a falling 200-day average: that is a downtrend, and its pullbacks are rallies to sell",
        "The first or second pullback to the 50-day since the stock broke out: touches with no new high between them are one pullback, and a third is late",
        "The pullback comes on below-average volume, not above: heavy volume on the way down is big holders selling",
      ],
      howToRead: [
        "The best are the market's strongest stocks: of two pullbacks, the stronger stock is the one to buy",
        "A light-volume dip a little under the 50-day that comes back over it is a normal test, not a break",
        "A leader far above its 50-day is not this trade: say which other buy it is near, a base or a flag, rather than only waiting for the 50-day",
        "A buy more than 5% above the price its buy line fired at is a chase",
        "A pullback on rising volume is the pullback failing",
      ],
      rules: [
        "Sized at the analyst's trade size, full or half, the analyst's call on each buy; an add is half",
        "Adds on strength only: the next pullback to the rising 50-day that holds, once the buy is up, never below what we paid",
        "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, otherwise it is sold before it",
        "As it works, the floor moves up under each higher low on the 50-day, keeping part of the gain",
        "A broken floor sells at the floor, a market flush included",
        "After a sale, it is watched again at its next pullback to a rising 50-day",
      ],
      // Its Review at the prior high and its 20-session Review: back to the prior high the pullback came from.
      expects: { to: "{priorHigh}", by: { tradingDays: 20 } },
    },
  },
  {
    id: "PRE_CATALYST",
    words: {
      name: "Pre-catalyst run-up (PDUFA and dated binaries)",
      about:
        "Buy at half size 70 to 21 calendar days before the date of a yes-or-no decision, on a new 20-day high, and sell 7 days before the date, or under the last swing low; held for weeks. Holding through the answer is a choice made on purpose, at a size that survives a 60% fall. Investors bid a stock up into a known date, so the run-up pays without betting on the answer. A stock falling into its date is often the market pricing a no.",
      qualifies: [
        // A run-up exists because a binary lands on a known day.
        "A yes-or-no decision on a date a regulator or the company has set: an FDA decision, an advisory committee vote, a dated trial readout. A guided window (\"first half of 2027\"), an earnings report, a merger closing or an index change is not one",
        "A positive advisory-committee vote if one happened",
        "Cash runway past the decision, and no stock sale waiting: a company that has run into its date often sells stock before the answer",
        "A company worth under $1B with a single drug qualifies only when the decision is a supplemental approval or a label expansion, never its first approval",
        "A decision big enough to move the stock: one that is a small part of a large company's business brings no run-up",
      ],
      // What the buy line can't see; the window, the new high and the price above today's are the line itself.
      howToRead: [
        "Nothing in the stock's own news since the watch was written that changes the odds of a yes",
        "No peer's decision on the same kind of drug went against it: a read-across from a peer's no is the run-up failing",
        "A new 20-day high inside the window is the run-up starting, and the buy: being near its 52-week high or well over its 20-day average doesn't make it late. A buy more than 5% past that new high is a chase",
        "A stock falling inside the window is left alone, however good the data: a bounce isn't the run-up. It is a buy when it makes a new 20-day high",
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
        "Buy a great business at a fair price, in two equal halves, while it is in a long uptrend: on a quiet pullback to its rising 50-day, a deeper one to its rising 200-day, or a clean breakout. Sell under its last swing low; held for years. A business that earns high returns on its capital keeps adding to what the stock is worth, so time in it is the edge.",
      qualifies: [
        "Return on capital (operating income ÷ (total assets − current liabilities)) averaged at least 20% over the last five fiscal years, with no year under 15%. Where most of that capital is goodwill and intangibles, what it paid for the companies it bought, the bar is read on tangible capital (the same without them): what the business itself earns. The return with them is what its purchases earn, and the case says whether they are earning their price",
        "Free cash flow at least 80% of net income over those five years",
        "The latest gross margin within 5 points of its five-year high, where the company reports one",
        "Earnings per share that can grow about 10% a year or more for the next five years, from sources the case names: prices, volumes, new products, room to reinvest, fewer shares",
      ],
      howToRead: [
        "The price, as what it pays a year from here: the growth in earnings per share the case can name, plus the dividend yield. Count no rise in its P/E, and take off for a fall where the P/E is well above where the stock has usually traded. About 10% a year or more is a fair price; under that it waits, and the note names the price that would pay it. A P/E on its own, or a strong few months, doesn't say a price is too high",
        "When a buy fires and the case hasn't changed, the pullback it waited for is the reason to buy: it needs no fresh news, and a percent or two either way is nothing on a holding of years",
        "The case intact: a stock at new highs on a working case is working, not extended",
        "A bad quarter or a marked-down stock is a question: has the business broken, or only its price? A business that still clears every line at a lower price is a better buy, once the stock is back above its rising 200-day",
        "Failure is the business, never the price: the named invalidation, a guidance cut, a margin break. A watch ends at a Review of the business",
      ],
      rules: [
        "Buys in two equal halves: the first buy is half the analyst's trade size, and its add on strength is the second half, once the stock is up 7% from the buy and within 10% of its 52-week high",
        "Adds on weakness too, lowering the average: when the fall is the market's or its group's and not the company's, every line of the case and its KPIs hold, and the stock is still above its rising 200-day average. Never while it trades under its floor",
        "Holds through a report, and buys before one: the half first buy is its answer to a quarter nobody can call, so a report ahead is no reason to wait. After a report, a gap down on heavy volume that closes near the day's low keeps it only if every line of the case cleared, with the floor under that day's low",
        "Never trims or sells because the price has gone up, and keeps its playbook's floor: it never raises the floor to lock in a gain. A give-back from the high is sold by its analyst's sale rules, not by this playbook",
        "In a market flush that leaves it far under its floor, it sells the first bounce, not the low: the Review that finds it there puts the sale on at once, at the broken floor or the 20-day average, whichever is nearer",
        "After a sale, when the case survived, it is watched again on its pullback to a rising 50-day or 200-day average",
      ],
    },
  },
  {
    // O'Neil and IBD buy the leaders that hold up best as their group turns, Minervini waits for a higher low,
    // Weinstein never buys under a falling 30-week line; a fall with no news of its own comes back (Chan, 2003).
    id: "SECTOR_SELLOFF_LEADER",
    words: {
      name: "Leader after a sector sell-off",
      about:
        "Buy at half size, on the close, the day a leader knocked down with its whole group, on no news of its own, closes back over its 20-day after a higher low, once its group's fund has closed back over its own 20-day too. Sell under that higher low; add half on its close back over the 50-day; held for weeks to months. A fall that is the group's and not the company's tends to come back, and the few big runs pay for many small losses.",
      qualifies: [
        "Up 50% or more in the year to its 52-week high, set in the last 6 months: a leader before the fall",
        "20% or more under that high since",
        "Its group's fund (its GICS industry's, else its sector's) fell 10% or more from its own high over the same weeks, and the stock fell no more than 2.5 times as much: it fell with its group, not alone",
        "Its 200-day average not falling: under a falling 200-day it is a downtrend, not a sell-off",
        "No bad news of its own: a guidance cut, a lost customer, an accounting question or a probe makes the fall the company's, and the stock no longer qualifies",
      ],
      howToRead: [
        "Nothing in the stock's own news since the watch was written that makes the fall the company's",
        "The group's fund turning with it, not the stock alone",
        "A buy more than 5% past the close back over the 20-day is a chase",
      ],
      rules: [
        // The owner's call: half.
        "Buys half the analyst's trade size: the playbook is still proving itself here",
        "Adds once, half the trade size, on its first close back over the 50-day on heavy volume, on a day it rises, above the buy; the floor stays where the buy put it",
        "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, otherwise it is sold before it",
        "Back over its 50-day, the analyst's own sale rules for a leader take over",
        "A broken floor sells at the floor, a market flush included",
        "After a sale, it is watched again only after a new fall with its group",
      ],
      expects: { to: { pct: 20 }, by: { tradingDays: 40 } },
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

// ── The analyst's setups ──

/** The playbooks of an analyst with none chosen: the owner's default, a list like any analyst's. */
export const NONE_CHOSEN: readonly SetupId[] = ["BASE_BREAKOUT", "MOMENTUM_FLAG", "EPISODIC_PIVOT", "PEAD", "MA_PULLBACK", "PRE_CATALYST", "COMPOUNDER_ACCUMULATION", "SECTOR_SELLOFF_LEADER"];

/**
 * The setups an analyst may write on: `AgentConfig.setupIds`, a setting on the analyst (the builder proposes it, the
 * analyst page edits it). An analyst with none chosen gets the eight in NONE_CHOSEN rather than nothing, since a blank
 * setting must never silently empty the writer's choices. Unknown ids (a setup since removed) are ignored.
 */
export function setupsForAnalyst(setupIds: readonly string[] | null | undefined, overrides?: SetupOverrides): Setup[] {
  const chosen = (setupIds ?? []).filter(isNamedSetup);
  const list = (chosen.length ? chosen : NONE_CHOSEN).map((id) => SETUPS.find((s) => s.id === id)!);
  return overrides ? list.map((s) => applySetupOverride(s, overrides[s.id])) : list;
}

// ── Lookups ───────────────────────────────────────────────────────────────

/**
 * A playbook as an agent reads it named: its name, then its id, the word a tool's setup_id takes
 * ("Base breakout (BASE_BREAKOUT)"). Name first: led by the id, agents wrote the id into the notes the owner reads
 * ("BASE_BREAKOUT manages the trade").
 */
export const playbookTitle = (s: Pick<Setup, "id" | "words">): string => `${s.words.name} (${s.id})`;

/** The one word for a stock, a trade or an analyst with no playbook, wherever a playbook is named. */
export const NO_PLAYBOOK = "none";

/**
 * A playbook by its name, or "none" (`NO_PLAYBOOK`): a stock never filed under one and one its run found none fits read
 * the same. The stock table, a trade's group and a sentence that names a stock's playbook all say it this way. An id
 * the catalog no longer has is said as stored.
 */
export function playbookName(setupId: string | null | undefined, overrides?: SetupOverrides): string {
  if (!setupId || setupId === NO_SETUP_FITS) return NO_PLAYBOOK;
  return getSetup(setupId, overrides)?.words.name ?? setupId;
}

/** The catalog entry, with an account's playbook numbers laid over it when given. */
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
