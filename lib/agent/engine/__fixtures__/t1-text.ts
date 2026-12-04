/**
 * T1 of the trigger plan (2026-11-19): every text an agent is sent that
 * changed, as it read before and as it reads now. The Writer's save carries no
 * trigger (writer.md, holding-refresh.md, research-rules.md), the account's
 * report rule is said as it is, the screen's review adds a playbook's triggers
 * by reference, the playbooks read in plain words, and each playbook trigger
 * is one line with its reference and no JSON. The engine tests apply these to
 * the goldens as a documented change, as they apply the tool renames.
 */
import { sentenceOf } from "@/lib/agent/triggers/condition";
import { fireModeLabel } from "@/lib/agent/triggers/fire-mode";
import type { Trigger } from "@/lib/agent/triggers/types";
import { SETUPS, templatePlaceholders, type Placeholder } from "@/lib/agent/knowledge/setups";
import { TRIGGER_LIST_NAME, WRITTEN_ON, type WrittenOn, type Template } from "@/lib/agent/knowledge/playbook-templates";
import { asWritten, playbookTriggerText } from "@/lib/agent/knowledge/playbooks";

/** The sentences of the Writer's and the Holding refresh's instructions, and the situation that adds a playbook's triggers. */
const SENTENCES: Array<[string, string]> = [
  ["One research note, then one submit_thesis call.\n", "One research note, then one submit_thesis call; after the save, edit_triggers.\n"],
  [
    `- THE PLAYBOOK WRITES THE TRIGGERS. Once the research gives you a view, name the playbook that fits (setup_id) and write every one of its watch triggers (YOUR PLAYBOOKS), each with "playbook": "WATCH", exactly as listed: the trigger it shows, its action, condition and fireMode as they are ("within 2% of the 50-day average" stays that, never a price; no fireMode where it shows none), and every {chart number} replaced by its price from this stock's chart today (the Price structure block, chart.), never a round number, never a feel. A trigger whose price the chart doesn't have yet (an episodic pivot's buy before its gap) is left out, and the playbook's review that wakes a run is written instead. Each gets its reason, with the price in it. A stock has triggers and nothing else:
  - a "Stop watching if below" trigger's reason opens with what a close below it would say about core_belief, in one plain sentence, then the chart, with the price. It never sells: the holding's sell price comes with the buy;
  - a trigger of your own (an earnings review, a price you'd look again at) goes next to them, without "playbook";
  If no playbook fits, name none: the view stays with no buy (NO PRICE WORTH WAITING FOR YET, below) — not a PASS, and not a buy at an invented price.`,
    `- THE PLAYBOOK WRITES THE TRIGGERS. Once the research gives you a view, name the playbook that fits (setup_id): the save writes every one of its watch triggers (YOUR PLAYBOOKS), each priced from this stock's chart today. A trigger whose price the chart doesn't have yet (an episodic pivot's buy before its gap) is not written; the playbook's review that wakes a run is. A stock has triggers and nothing else. If no playbook fits, name none: the view stays with no buy (NO PRICE WORTH WAITING FOR YET, below) — not a PASS, and not a buy at an invented price.
- AFTER THE SAVE, TAILOR THEM with edit_triggers, with your reason for every change: change or remove one that doesn't fit this stock, by its id; add one of your own (an earnings review, a price you'd look again at). A price is a chart key ({swingLow}) whose number code writes, or a line (the 50-day average), never a typed number. If they fit, say so in one line.
  - a "Stop watching if below" trigger you write or change: its reason opens with what a close below it would say about core_belief, in one plain sentence, then the chart, with the price. It never sells: the holding's sell price comes with the buy.`,
  ],
  [
    `- NO PRICE WORTH WAITING FOR YET (the buying window opens later, the chart hasn't formed, you want to price it after the report) → write no buy and no "Stop watching if below". The thesis stays LONG/SHORT and WATCHING and gets its buy when the time comes. It MUST carry the review that brings it back, in \`triggers\`: a review at the price you'd look again, or a short day-count review. A watch has no review clock unless you give it one, so a view saved with no buy, no trigger and no review can never come back. "I want to buy the pullback rather than buy here" IS a playbook: write it on MA_PULLBACK.`,
    `- NO PRICE WORTH WAITING FOR YET (the buying window opens later, the chart hasn't formed, you want to price it after the report) → no buy and no "Stop watching if below": name no playbook, or remove them after the save. The thesis stays LONG/SHORT and WATCHING and gets its buy when the time comes. It MUST carry the review that brings it back: look_again on the save (the day after the next report, or a day), or a review at the price you'd look again, added with edit_triggers. A watch has no review clock unless its playbook or you give it one, so a view saved with no buy, no trigger and no review can never come back. "I want to buy the pullback rather than buy here" IS a playbook: name MA_PULLBACK.`,
  ],
  ["- Nothing is added for you: a watch carries the triggers you write and no others, no review clock included.", "- A watch carries its playbook's watch triggers and the ones you add, and no others, no review clock included."],
  [
    "- Taking the buy off on a refresh (no price worth holding): send remove_trigger_ids naming the buy and Stop watching ids from the stock's row, keeping ≥1 REVIEW wake.",
    "- Taking the buy off on a refresh (no price worth holding): remove the buy and the Stop watching trigger with edit_triggers, by their ids on the stock's row, keeping ≥1 REVIEW wake.",
  ],
  ["one deep-research note on the stock the first message names, then one submit_thesis call.", "one deep-research note on the stock the first message names, then one submit_thesis call; after the save, edit_triggers."],
  [
    "The holding's triggers came with the buy and at the fill; edit them by id only where the research changed one.",
    "The holding's triggers came with the buy and at the fill; after the save, change one with edit_triggers, by its id and with your reason, only where the research changed it.",
  ],
  ['- It carries its "Sell if below" trigger already. Most refreshes need no trigger ops at all.', '- It carries its "Sell if below" trigger already. Most refreshes change no trigger.'],
  [
    'Move the "Sell if below" trigger (edit_triggers, by its id on the stock\'s row) up, never down.',
    'Move the "Sell if below" trigger up, never down: edit_triggers, by its id on the stock\'s row, to a chart key ({swingLow}).',
  ],
  [
    "The account rules already give EVERY name a heads-up and a review on any beat or miss, so most theses need none of these.",
    "The account rules already give EVERY name a heads-up 3 days before each report and one review within 1 day after it, so most theses need none of these.",
  ],
  [
    "When it returns accepted, STOP. Do not write anything after acceptance.",
    "When it returns accepted, STOP: the stock's triggers as saved come to you next, for edit_triggers.",
  ],
  [
    `write that playbook's watch triggers with edit_triggers' add and name it (setup_id), each with "playbook": "WATCH", exactly as listed, every {chart number} replaced by its price from this stock's chart today; one whose price the chart doesn't have yet is left out.`,
    "add that playbook's watch triggers with edit_triggers' add, each by its reference (W1, W2…), and name it (setup_id); code prices each from this stock's chart today, and one whose price the chart doesn't have yet comes back not written.",
  ],
];

/** The playbooks' words before the plain-words pass (setups.ts). */
const PLAIN_WORDS: Array<[string, string]> = [
  ["Trend Template passes (chart.trendTemplate — price above a rising 150/200-day, 50-day above both, within 25% of the 52-week high, 30%+ off the low, beating SPY)", "Trend Template passes (price above a rising 150- and 200-day, the 50-day above both, within 25% of the 52-week high, 30%+ off the low, beating SPY)"],
  ["A base of 20+ sessions (chart.base), 15–25% deep at most", "A base of 20+ sessions, 15–25% deep at most"],
  ["breakouts fail most in a cautious one (playbook Part C)", "breakouts fail most in a cautious one"],
  ["Risk-based (Part E4)", "Sized by risk"],
  ["Average daily range (chart.adr20Pct) ≥ 3–5%", "An average daily range of 3–5% or more"],
  ["No seat runs this today (DAV-245 ruling 3).", "No analyst runs this today."],
  ["Relative strength vs SPY positive over 3 months (chart.relativeStrength.vsSpy.m3 > 0)", "Beating SPY over the last 3 months"],
  ["Within 5% of the 52-week high (chart.range.pctBelow52wHigh ≤ 5)", "Within 5% of the 52-week high"],
  ["days out (Thesis.catalystDate)", "days out (the stock's event date)"],
  ["Half the normal risk (DAV-245 ruling 2).", "Half the normal risk."],
];

/** Where each key came from, as the playbook text said before T1. */
const OLD_PLACEHOLDERS: Record<string, string> = {
  "{pivot}": "chart.base.pivot — the base's high; add 0.1–0.3% buffer",
  "{pivotChase}": "chart.base.pivot × 1.05 — the chase ceiling",
  "{flagHigh}": "chart.range.high20 — the flag's high (or the last swing high inside the flag)",
  "{gapDayHigh}": "chart.gaps[0].high — day-1 high of the gap",
  "{gapDayMid}": "chart.gaps[0].mid — the gap-day midpoint (a hold above it on day 2 is the entry)",
  "{gapDayLow}": "chart.gaps[0].low — the gap-day low, the market's own line",
  "{swingLow}": "chart.swings.lastLow.price",
  "{high20}": "chart.range.high20 — the 20-day high",
  "{baseLow}": "chart.base.low — the base's low",
  "{priorHigh}": "chart.swings.lastHigh.price — the prior high above the buy",
  "{priorHighOrTwiceRisk}": "chart.swings.lastHigh.price when it is above the buy, else the buy price + 2 × (the buy price − the sell price)",
  "{low52}": "chart.range.low52w — the 52-week low",
  "{flagLow}": "chart.range.low20 — the flag's low",
  "{price}": "chart.price — today's price",
  "{sellPrice}": "the sell price the run names with the buy (place_trade's sell_if_below), by its trigger's own reason",
  "{riskPct}": "(the buy price − the sell price) ÷ the buy price, as a % — one risk",
};

/** Volume, strength and a gap said "at least" in a sentence until 2026-11-20; they say "above" now, as the form does. */
const saidAtLeast = (s: string) => s.replace(/above (?=[-\d.]+(?:× normal volume|% gap up| points ahead))/g, "at least ");

/** The confirm lines and reasons as they read until 2026-11-23, when a playbook's buys waited for the close. */
const INTRADAY_BUYS: ReadonlyArray<readonly [string, string]> = [
  ["A close above the pivot, not an intraday poke (intraday crosses fail about half the time)", "Above the pivot and holding, not a poke that slips back"],
  ["The gap holds (day 2 closes above the gap-day midpoint)", "The gap holds (on day 2, above the gap-day midpoint)"],
  ["The reversal: a close above the prior day's high after touching the average", "The reversal: back above the prior day's high after touching the average"],
];
const OLD_REASONS: Readonly<Record<string, string>> = {
  "The gap held: above the gap day's middle.": "The gap held: a close above the gap day's middle.",
  "A close below the 50-day on volume ends the pullback.": "A close below the 50-day on volume ends the pullback. It reads during the day.",
  "A close below the 50-day on volume: the pullback is over.": "The pullback is over.",
};

/** The pullback's words before its review (unit 1.4, 2026-12-02): who belongs, what confirms a buy, and the summary. */
export const PULLBACK_REVIEW: ReadonlyArray<readonly [string, string]> = [
  [
    "Beating SPY over the last 3 months; The pullback comes on below-average volume (healthy), not above (distribution)",
    "The first or second pullback to the average since the stock broke out; The pullback comes on below-average volume (healthy), not above (distribution)",
  ],
  [
    "The reversal: back above the prior day's high after touching the average — the tactical run checks this on the fire; The pullback came on below-average volume",
    "The 50-day still rising; The pullback came on below-average volume",
  ],
  [
    "Buying a confirmed uptrend at a discount with a natural stop — the moving average is where institutions re-buy. MSFT touched its 50-day repeatedly on the way from $418 to $497.",
    "A leader in a confirmed uptrend, bought on the day it turns up off the rising average its pullbacks have held, with the floor just under that average. A trade of weeks to a few months: half comes off at the prior high, and a close under the 50-day on heavy volume ends it.",
  ],
];
/** The buy side's words before review 0.3 (2026-12-02): who belongs on the earnings drift, the pullback and before an event, and what confirms a buy. */
export const BUY_SIDE_REVIEW: ReadonlyArray<readonly [string, string]> = [
  [
    "Reaction-day volume ≥ 2× the 20-day average; The gap held — closed in the upper half of the day's range",
    "The report day (the first session that traded the news) closed above the close before the report, beat the S&P that day, and traded at least 2× the 20-day average volume. Judged once that day has closed: a pick made before it trades has nothing to judge yet",
  ],
  ["Gap held; Surprise and guidance confirmed", "The report day closed up, beat the S&P and traded at least 2× its volume; Surprise and guidance confirmed"],
  [
    "beating SPY); The first or second pullback",
    "beating SPY); Never a stock under a falling 200-day average: that is a downtrend, and its pullbacks are rallies to sell; The first or second pullback",
  ],
  [
    "A dated event 21–70 days out (the stock's event date);",
    "A dated event 21–70 days out (the stock's event date). Not for an event under 21 days away: by then the run-up happened or it didn't;",
  ],
  [
    "Confirm a buy by: Never the day before the event",
    "Confirm a buy by: Bought only at a new high: out of its base, or over the 20-day high. Never near the 50-day: a stock sitting on its average weeks before a yes-or-no event is often the market pricing the event down; Never the day before the event",
  ],
];

/** The before-an-event playbook's words before its review (1.8, 2026-12-03): the summary, who belongs and what confirms a buy. */
export const BEFORE_EVENT_REVIEW: ReadonlyArray<readonly [string, string]> = [
  [
    "A dated decision. Trade the run-up (buy 6–8 weeks before, sell 1–2 before, never holding the coin flip) or hold through at a size that survives a −60% gap.",
    "A dated yes-or-no decision. Trade the run-up (buy 70 to 21 days before, sell 7 before, never holding the coin flip by accident) or hold through at a size that survives a 60% fall.",
  ],
  [
    "A dated event 21–70 days out (the stock's event date). Not for an event under 21 days away: by then the run-up happened or it didn't;",
    'A yes-or-no decision on a date a regulator or the company has set: an FDA decision, an advisory committee vote, a dated trial readout. A guided window ("first half of 2027"), an earnings report, a merger closing or an index change is not one;',
  ],
  [
    "Confirm a buy by: Bought only at a new high: out of its base, or over the 20-day high. Never near the 50-day: a stock sitting on its average weeks before a yes-or-no event is often the market pricing the event down; Never the day before the event; Never inside the last 21 days before the date — by then the run-up either happened or did not; A falling chart is never bought at the market: the level sits ABOVE the current price and the run-up has to start before we are in it; No Trend Template: a stock drifting into its decision will not pass one",
    "Confirm a buy by: Nothing in the stock's own news since the watch was written that changes the odds of a yes; No peer's decision on the same kind of drug went against it",
  ],
];

/** The before-an-event playbook's templates before review 1.8 (the near-50 buy is review 0.3's, added after). */
const PRE_EVENT_BEFORE_18: Template[] = (() => {
  const window = { watch: "from_date", is: "before", value: 70, variable: "event" };
  const t = (x: Record<string, unknown>) => x as unknown as Template;
  return [
    t({ action: "ENTER", predicate: { match: "all", conditions: [{ watch: "price", is: "above", value: "{pivot}" }, { watch: "volume", value: 1.5 }, { watch: "price", is: "below", value: "{pivotChase}" }, window] }, rationale: "The base's pivot plus 0.1–0.3%, and at most 5% past it. Only when the stock passes the breakout's checks.", writtenOn: "WATCH" }),
    t({ action: "ENTER", predicate: { match: "all", conditions: [{ watch: "price", is: "above", value: "{high20}" }, window] }, rationale: "The 20-day high, above today's price (the reclaim).", writtenOn: "WATCH" }),
    t({ action: "REVIEW", predicate: { watch: "repeat", value: 7 }, rationale: "Moves the reclaim to the latest 20-day high.", writtenOn: "WATCH" }),
    t({ action: "REVIEW", predicate: { watch: "repeat", value: 7 }, rationale: "The watch's clock, kept on the holding.", writtenOn: "FILL" }),
    t({ action: "STOP_WATCHING", predicate: { watch: "price", is: "below", value: "{swingLow}", settings: { close: true } }, rationale: "The last swing low.", writtenOn: "WATCH" }),
    t({ action: "STOP_WATCHING", predicate: { watch: "from_date", is: "before", value: 21, variable: "event" }, rationale: "The window closed with no buy.", writtenOn: "WATCH" }),
    t({ action: "EXIT", predicate: { watch: "price", is: "below", value: "{sellPrice}" }, rationale: "The last swing low that day, at least 1 ATR under the buy.", writtenOn: "PROPOSAL" }),
    t({ action: "EXIT", predicate: { watch: "from_date", is: "before", value: 7, variable: "event" }, rationale: "The run-up sells before the decision. To hold through the event, the run answering the 10-day review removes this line and says why.", writtenOn: "FILL" }),
    t({ action: "TRIM", trimPct: 50, predicate: { watch: "price", is: "above", value: "{priorHigh}" }, rationale: "The prior high. Only if the analyst believes it.", writtenOn: "PROPOSAL" }),
  ];
})();
const beforeEventReview = (id: string, templates: Template[]): Template[] => (id === "PRE_CATALYST" ? PRE_EVENT_BEFORE_18 : templates);

/** The before-an-event playbook's buy near the 50-day, dropped in review 0.3. */
const NEAR_50_BEFORE_THE_EVENT: Template = {
  action: "ENTER",
  predicate: { match: "all", conditions: [{ watch: "move", is: "near", value: 2, variable: "sma50" }, { watch: "from_date", is: "before", value: 70, variable: "event" }] } as unknown as Template["predicate"],
  rationale: "Only while the 50-day is rising and the stock's pullbacks held it.",
  writtenOn: "WATCH",
};
/** A playbook's templates before review 0.3: before an event bought near the 50-day as well, second in its list. */
const beforeBuySideReview = (id: string, templates: Template[]): Template[] => (id === "PRE_CATALYST" ? [templates[0], NEAR_50_BEFORE_THE_EVENT, ...templates.slice(1)] : templates);

/** The breakout's words before its review (unit 1.3, 2026-12-03): its name, who belongs, what confirms a buy, what failure looks like, and the summary. */
export const BREAKOUT_REVIEW: ReadonlyArray<readonly [string, string]> = [
  [
    "Base breakout (VCP / cup-with-handle / flat base): A Stage 2 stock consolidates for 4–8+ weeks in a tightening range under a clear ceiling, then breaks out on heavy volume — sellers are exhausted and institutions are buying with size.",
    "Base breakout: A Stage 2 stock that has moved sideways for 4+ weeks in a tightening range under a clear ceiling, bought the day it breaks out on heavy volume. A trade of weeks to months: it expects 20% above the pivot in about 8 weeks, and a close back under the pivot is a failed breakout.",
  ],
  [
    "A base of 20+ sessions, 15–25% deep at most, the last contraction tighter than the base (≤ 5–8%); Volume drying up into the pivot; Earnings at least 10 days away",
    "A base on the chart's Base line: 20+ sessions inside a 15% range, its last 10 sessions tighter than the base; The next report at least 10 trading days away",
  ],
  [
    "Above the pivot and holding, not a poke that slips back; Volume ≥ 1.5× average on the breakout day; No more than 5% past the pivot; not more than 5% past the buy trigger's price",
    "Above the pivot and holding, not a poke that slips back",
  ],
  ["Closes back below the pivot within days, on volume; Breakout-day volume below average; A breakout into earnings week", "Closes back under the pivot; Breakout-day volume below average"],
];

/** The breakout's holding triggers before its review: the floor's old words, half at the prior high or twice the risk, and the one-risk review. */
const BREAKOUT_BEFORE: Template[] = [
  { action: "EXIT", predicate: { watch: "price", is: "below", value: "{sellPrice}" }, rationale: "Under the last contraction's low, or the base's low if within 8% of the buy. At least 1 ATR under the buy, never more than 8%.", writtenOn: "PROPOSAL" },
  { action: "TRIM", trimPct: 50, predicate: { watch: "price", is: "above", value: "{priorHighOrTwiceRisk}" }, rationale: "The prior high above the buy, else twice the risk above the buy.", writtenOn: "PROPOSAL" },
  { action: "REVIEW", predicate: { watch: "from_date", is: "after", value: 28, variable: "buy" }, rationale: "20 sessions. No progress in 10–20 sessions is a failed breakout.", writtenOn: "FILL" },
  { action: "REVIEW", predicate: { watch: "move", is: "above", value: "{riskPct}", variable: "entry" }, rationale: "One risk: (the buy price − the sell price) ÷ the buy price. Once it is up one risk, the run raises the sell price to the buy price.", writtenOn: "PROPOSAL" },
];
/** A playbook's templates before review 1.3: the breakout's watch triggers and clock as they are, then its old holding triggers. */
const beforeBreakoutReview = (id: string, templates: Template[]): Template[] =>
  id === "BASE_BREAKOUT" ? [...templates.filter((t) => t.writtenOn === "WATCH" || (t.writtenOn === "FILL" && t.predicate && (t.predicate as { watch?: string }).watch === "repeat")), ...BREAKOUT_BEFORE] : templates;

/** The analyst's text with the pullback's and the breakout's summaries as they read since their reviews: the analyst's playbook line prints them. */
export const withPullbackReview = (text: string) => [...PULLBACK_REVIEW, ...BREAKOUT_REVIEW].reduce((t, [was, is]) => t.split(was).join(is), text);
const PULLBACK_BUY_BEFORE ="The average the stock's pullbacks held (or the 20-day), only while it is rising.";
const PULLBACK_FLOOR_BEFORE = "The pullback's swing low, or 1 ATR under the average bought if that is higher; at least 1 ATR under the buy.";

/** The pullback's buy and floor before its review: the buy was the touch alone, and the floor took the swing low when higher. */
function beforePullbackReview(t: Template): Template {
  if (t.rationale.startsWith("The day the stock turns up off the average its pullbacks held")) {
    return { ...t, predicate: { watch: "move", is: "near", value: 2, variable: "sma50" }, rationale: PULLBACK_BUY_BEFORE };
  }
  if (t.rationale === "1 ATR under the average bought, or under the buy if that is lower; at most 8% under the buy.") return { ...t, rationale: PULLBACK_FLOOR_BEFORE };
  return t;
}

/** A template as it stood until 2026-11-23: a buy above a chart key waited for the close, and the pullback's volume rule read during the day. */
function beforeIntradayBuys(t: Template): Template {
  type C = { watch: string; is?: string; value?: unknown; variable?: string; settings?: Record<string, unknown> };
  const one = (c: C): C => {
    if (t.action === "ENTER" && c.watch === "price" && c.is === "above" && typeof c.value === "string") return { ...c, settings: { close: true } };
    if (t.action !== "ENTER" && c.variable === "sma50" && c.settings?.close === true) {
      const { settings: _s, ...plain } = c;
      void _s;
      return plain;
    }
    return c;
  };
  const p = t.predicate as unknown as C & { match?: string; conditions?: C[] };
  const predicate = p.conditions ? { ...p, conditions: p.conditions.map(one) } : one(p);
  return { ...t, predicate: predicate as unknown as Template["predicate"], rationale: OLD_REASONS[t.rationale] ?? t.rationale };
}

/** The pullback's heavy close under the 50-day before gap g-heavy-close-up-day (Dec 3, 2026): no "down 1% on the day". */
function beforeHeavyCloseDownDay(t: Template): Template {
  const p = t.predicate as unknown as { conditions?: Array<{ watch: string; variable?: string; is?: string }> };
  if (t.action === "ENTER" || !p.conditions?.some((c) => c.variable === "sma50")) return t;
  const conditions = p.conditions.filter((c) => !(c.watch === "move" && c.variable === "prev_close" && c.is === "below"));
  return conditions.length === p.conditions.length ? t : { ...t, predicate: { ...p, conditions } as unknown as Template["predicate"] };
}

/** A sentence in the words a trigger read in before expert review 1.2-3 (Dec 4, 2026). */
const inOldWords = (s: string) =>
  s
    .replace(/\bon ([-\d.]+)× normal volume or more\b/g, "above $1× normal volume")
    .replace(/\bgapped up ([-\d.]+)% or more\b/g, "above $1% gap up")
    .replace(/\bup ([-\d.]+)% from\b/g, "above $1% from")
    .replace(/\bdown ([-\d.]+)% from\b/g, "below $1% from")
    .replace(/\bwhat we paid\b/g, "our entry")
    .replace(/\b(\d+) trading days after the buy\b/g, "$1 days after the buy");

/** Days after the buy as the calendar days the playbooks stored before g-session-counts (Dec 4, 2026), with the reasons that named the sessions. */
const CALENDAR_DAYS: Readonly<Record<number, number>> = { 20: 28, 10: 14, 5: 7, 42: 60 };
const SESSION_REASONS: ReadonlyArray<readonly [string, string]> = [
  ["No progress in 10–20 sessions is a failed breakout.", "20 sessions. "],
  ["A gap buy not above the buy by now", "5 trading days. "],
  ["A flag that has gone nowhere in a month", "20 sessions. "],
];
function beforeSessionCounts(t: Template): Template {
  type C = { watch: string; is?: string; value?: unknown; variable?: string };
  const one = (c: C): C => (c.watch === "from_date" && c.variable === "buy" && typeof c.value === "number" && CALENDAR_DAYS[c.value] ? { ...c, value: CALENDAR_DAYS[c.value] } : c);
  const p = t.predicate as unknown as C & { conditions?: C[] };
  const predicate = p.conditions ? { ...p, conditions: p.conditions.map(one) } : one(p);
  const prefix = SESSION_REASONS.find(([starts]) => t.rationale.startsWith(starts))?.[1];
  return { ...t, predicate: predicate as unknown as Template["predicate"], rationale: prefix ? prefix + t.rationale : t.rationale };
}

/** A playbook's list as playbookTriggerText printed it before T1: each trigger's sentence, its JSON as written, its reason. */
function oldPlaybookTriggerText(templates: Template[], on: WrittenOn): string[] {
  const mine = templates.filter((t) => t.writtenOn === on);
  if (!mine.length) return [`${TRIGGER_LIST_NAME[on]}: none.`];
  const marks = [...new Set(mine.flatMap((t) => templatePlaceholders(t.predicate)))] as Placeholder[];
  return [
    `${TRIGGER_LIST_NAME[on]}:`,
    ...mine.map((t) => {
      const sized = on === "PROPOSAL" && t.trimPct != null ? { trimPct: t.trimPct } : {};
      const written = { action: t.action, predicate: asWritten(t.predicate), ...(t.fireMode ? { fireMode: t.fireMode } : {}), ...sized };
      return `- ${saidAtLeast(inOldWords(sentenceOf(t as unknown as Trigger)))}${t.fireMode ? ` (${fireModeLabel(t.fireMode, t.action)})` : ""}: ${JSON.stringify(written)} — ${t.rationale}`;
    }),
    ...(marks.length ? [`Where each chart number comes from: ${marks.map((m) => `${m} ${OLD_PLACEHOLDERS[m]}`).join("; ")}.`] : []),
  ];
}

/** Each catalog playbook's trigger lists, old to new, whole: joined as the playbooks block joins them ("\n  ") and as read_knowledge_library does ("\n"). */
function playbookLists(): Array<[string, string]> {
  const pairs = new Map<string, string>();
  for (const s of SETUPS) {
    for (const on of WRITTEN_ON) {
      for (const sep of ["\n  ", "\n"]) {
        const was = oldPlaybookTriggerText(beforeBuySideReview(s.id, beforeEventReview(s.id, beforeBreakoutReview(s.id, s.triggers.map(beforeSessionCounts)))).map(beforeHeavyCloseDownDay).map(beforePullbackReview).map(beforeIntradayBuys), on).join(sep);
        const is = playbookTriggerText(s.triggers, on).join(sep);
        if (was === is) continue;
        if (pairs.has(was) && pairs.get(was) !== is) throw new Error(`t1-text: one old list reads two ways now: ${was.slice(0, 120)}`);
        pairs.set(was, is);
      }
    }
  }
  return [...pairs];
}

export const T1_TEXT: ReadonlyArray<readonly [string, string]> = [...SENTENCES, ...PLAIN_WORDS, ...INTRADAY_BUYS, ...PULLBACK_REVIEW, ...BUY_SIDE_REVIEW, ...BEFORE_EVENT_REVIEW, ...BREAKOUT_REVIEW, ...playbookLists()];
