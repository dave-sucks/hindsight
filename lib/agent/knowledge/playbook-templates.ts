/**
 * playbook-templates.ts — the triggers each playbook starts with, from the
 * tables in docs/plans/PLAYBOOK_TRIGGERS.md. This is the seed: an account's
 * Settings → Playbook list starts as this and is the account's once saved
 * (`Account.playbooks`, ./playbooks).
 *
 * A template is a stored trigger plus when it is written: on a watch (the
 * Writer), with the buy (the run names the "Sell if below"; the run after the
 * fill puts on the rest), or at the fill. A
 * `{placeholder}` is a chart level filled when the line is written
 * (PLACEHOLDERS in ./setups). A fill template is written as listed, so it has
 * none. Session counts are stored as calendar days (5 sessions = 7 days).
 */

import type { FireMode } from "@/lib/agent/triggers/fire-mode";
import type { TriggerAction } from "@/lib/agent/triggers/types";
import type { SetupId, TemplateCondition, TemplatePredicate } from "./setups";

export const WRITTEN_ON = ["WATCH", "PROPOSAL", "FILL"] as const;
export type WrittenOn = (typeof WRITTEN_ON)[number];
/** Each list's name, in the words the agents and the docs read. */
export const TRIGGER_LIST_NAME: Record<WrittenOn, string> = { WATCH: "The playbook's watch triggers", PROPOSAL: "The triggers that come with the buy", FILL: "The triggers written at the fill" };

export interface Template {
  action: TriggerAction;
  predicate: TemplatePredicate;
  rationale: string;
  writtenOn: WrittenOn;
  fireMode?: FireMode;
  trimPct?: number;
}

// A buy reads during the day: only a Stop watching or a review waits for the close.
const breakout: { match: "all"; conditions: TemplateCondition[] } = { match: "all", conditions: [{ watch: "price", is: "above", value: "{pivot}" }, { watch: "volume", value: 1.5 }, { watch: "price", is: "below", value: "{pivotChase}" }] };
const near50: TemplateCondition = { watch: "move", is: "near", value: 2, variable: "sma50" };
const aboveThe200: TemplateCondition = { watch: "price", is: "above", variable: "sma200" };
const rising50: TemplateCondition = { watch: "trend", is: "above", variable: "sma50" };
// The turn: up 1% on the day, so a buy waits for the day the stock comes back up, not a falling one.
const upOnTheDay: TemplateCondition = { watch: "move", is: "above", value: 1, variable: "prev_close" };
// Volume so far is paced during the day, so a sale or a Stop watching that reads it waits for the close.
// Down 1% or more on the day too: heavy volume on an up day that closes under the 50-day is buying, not distribution (gap g-heavy-close-up-day).
const under50OnVolume: TemplatePredicate = { match: "all", conditions: [{ watch: "price", is: "below", variable: "sma50", settings: { close: true } }, { watch: "volume", value: 1.5 }, { watch: "move", is: "below", value: 1, variable: "prev_close" }] };
const above = (value: `{${string}}`): TemplatePredicate => ({ watch: "price", is: "above", value });
const onClose = (is: "above" | "below", value: `{${string}}`): TemplatePredicate => ({ watch: "price", is, value, settings: { close: true } });
const every = (days: number): TemplatePredicate => ({ watch: "repeat", value: days });
// Trading days after the buy, the unit the playbooks think in (gap g-session-counts).
const afterBuy = (days: number): TemplateCondition => ({ watch: "from_date", is: "after", value: days, variable: "buy" });
const sell: TemplatePredicate = { watch: "price", is: "below", value: "{sellPrice}" };
// A pre-catalyst buy fires only in the run-up: 70 to 21 days before the event (expert review 1.8).
const inTheRunUp: TemplateCondition = { watch: "from_date", is: "before", value: 70, variable: "event", settings: { until: 21 } };
const trimAtHigh = (why: string, high: "{priorHigh}" | "{priorHighOrTwiceRisk}" = "{priorHigh}"): Template => ({ action: "TRIM", trimPct: 50, predicate: { watch: "price", is: "above", value: high }, rationale: why, writtenOn: "PROPOSAL" });
const clock = (days: number, why: string): Template[] => [
  { action: "REVIEW", predicate: every(days), rationale: why, writtenOn: "WATCH" },
  { action: "REVIEW", predicate: every(days), rationale: "The watch's clock, kept on the holding.", writtenOn: "FILL" },
];

// A leader's add (expert review 1.9a; g-leader-add for the gap): half again when a holding clears its next high on volume,
// 10+ sessions in and above the buy. On the liquid market 2023–26 it paid on the flag (326 adds, +4.9%) and the gap
// (130 adds, +5.9%; the book's return per dollar risked +0.067 → +0.110) and lost on the base breakout (436 adds, −0.2%), which has none.
const addOnTheNextHigh: Template = {
  action: "ADD",
  predicate: { match: "all", conditions: [{ watch: "price", is: "above", variable: "high20" }, { watch: "volume", value: 1.5 }, afterBuy(10), { watch: "move", is: "above", value: 1, variable: "entry" }] },
  rationale: "Half again on the holding's next new high, 10 or more sessions after the buy and above it. The floor stays where the buy put it.",
  writtenOn: "FILL",
};

export const PLAYBOOK_TEMPLATES: Record<SetupId, Template[]> = {
  PRE_CATALYST: [
    { action: "ENTER", predicate: { match: "all", conditions: [{ watch: "price", is: "above", variable: "high20" }, inTheRunUp] }, rationale: "A new 20-day high, read live: the market has started pricing the event up.", writtenOn: "WATCH" },
    // Four days, so a window that opens on a weekend or a holiday still gets its session; a watch filed inside the window was just researched and gets none.
    { action: "REVIEW", predicate: { watch: "from_date", is: "before", value: 70, variable: "event", settings: { until: 66 } }, rationale: "The buying window opens.", writtenOn: "WATCH" },
    { action: "STOP_WATCHING", predicate: onClose("below", "{swingLow}"), rationale: "The last swing low.", writtenOn: "WATCH" },
    { action: "REVIEW", predicate: { watch: "from_date", is: "after", value: 1, variable: "event" }, rationale: "The decision is out: an approval often starts the next trade.", writtenOn: "WATCH" },
    { action: "EXIT", predicate: sell, rationale: "The last swing low that day, at least 1 ATR under the buy.", writtenOn: "PROPOSAL" },
    { action: "EXIT", predicate: { watch: "from_date", is: "before", value: 7, variable: "event" }, rationale: "Out before a no can halve the stock overnight. Holding through is the agent's call when it fires.", writtenOn: "FILL" },
  ],
  BASE_BREAKOUT: [
    { action: "ENTER", predicate: breakout, rationale: "The base's pivot plus 0.1–0.3%, and at most 5% past it.", writtenOn: "WATCH" },
    ...clock(7, "The base can extend and its pivot move."),
    { action: "STOP_WATCHING", predicate: onClose("below", "{baseLow}"), rationale: "The base's low.", writtenOn: "WATCH" },
    { action: "EXIT", predicate: sell, rationale: "The base's low, at least 1 ATR under the buy. A tighter floor under the base's last tight stretch is the run's to name.", writtenOn: "PROPOSAL" },
    // A stock holds one floor, so the pivot is a look sent to the agent at once, as the episodic pivot's gap middle is.
    { action: "REVIEW", fireMode: "ASK_NOW", predicate: onClose("below", "{pivot}"), rationale: "A close back under the pivot is a failed breakout: sell it before the floor.", writtenOn: "PROPOSAL" },
    { action: "TRIM", trimPct: 33, predicate: above("{pivotExpected}"), rationale: "A third at what the buy expects. A stock that gets here within 3 weeks of the buy is a leader: hold it 8 weeks and leave this trim.", writtenOn: "PROPOSAL" },
    { action: "REVIEW", predicate: afterBuy(20), rationale: "No progress in 10–20 sessions is a failed breakout.", writtenOn: "FILL" },
  ],
  MA_PULLBACK: [
    { action: "ENTER", predicate: { match: "all", conditions: [near50, aboveThe200, upOnTheDay] }, rationale: "The day the stock turns up off the average its pullbacks held, in a long uptrend; the 20-day for a leader that never comes back to its 50-day.", writtenOn: "WATCH" },
    ...clock(7, "Re-checks that the average is still rising."),
    { action: "STOP_WATCHING", predicate: under50OnVolume, rationale: "A close below the 50-day on volume ends the pullback.", writtenOn: "WATCH" },
    { action: "EXIT", predicate: sell, rationale: "1 ATR under the average bought, or under the buy if that is lower.", writtenOn: "PROPOSAL" },
    { action: "EXIT", predicate: under50OnVolume, rationale: "A close below the 50-day on volume: the pullback is over.", writtenOn: "FILL" },
    trimAtHigh("The prior high the pullback came from."),
    { action: "REVIEW", predicate: afterBuy(10), rationale: "10 sessions to reclaim the prior high.", writtenOn: "FILL" },
  ],
  PEAD: [
    // Expert review 1.6: priced from the report day (the first session that traded the report), gap or no gap. No trim and no
    // look of its own after the buy: the drift pays through its few big winners and runs to the next report, where the account's look comes.
    { action: "ENTER", predicate: above("{reportDayMid}"), rationale: "The report held: above the report day's middle.", writtenOn: "WATCH" },
    ...clock(7, "The first one after day 3 re-writes the stock on the pullback playbook or lets it go."),
    { action: "STOP_WATCHING", predicate: onClose("below", "{reportDayLow}"), rationale: "The report day's low.", writtenOn: "WATCH" },
    { action: "EXIT", predicate: sell, rationale: "The report day's low, at least 1 ATR under the buy.", writtenOn: "PROPOSAL" },
  ],
  EPISODIC_PIVOT: [
    { action: "REVIEW", fireMode: "ASK_NOW", predicate: { match: "all", conditions: [{ watch: "gap", value: 8 }, { watch: "volume", value: 3 }] }, rationale: "The run reads the news and writes the triggers below.", writtenOn: "WATCH" },
    { action: "ENTER", predicate: above("{gapDayHigh}"), rationale: "The gap day's high.", writtenOn: "WATCH" },
    {
      action: "REVIEW",
      predicate: every(7),
      rationale: "The first look moves the levels to the finished gap day. Two weeks with no buy and the gap has become a base: the run writes the stock on another of the analyst's playbooks that fits, or lets it go.",
      writtenOn: "WATCH",
    },
    { action: "STOP_WATCHING", predicate: onClose("below", "{gapDayLow}"), rationale: "The gap day's low.", writtenOn: "WATCH" },
    { action: "EXIT", predicate: sell, rationale: "The gap day's low, at least 1 ATR under the buy.", writtenOn: "PROPOSAL" },
    // The watch triggers come off at the fill, so the holding's own copy comes with the buy.
    { action: "REVIEW", fireMode: "ASK_NOW", predicate: onClose("below", "{gapDayMid}"), rationale: "The gap day's middle, on the holding.", writtenOn: "PROPOSAL" },
    { action: "REVIEW", predicate: afterBuy(5), rationale: "A gap buy not above the buy by now has failed more often than not: the run decides whether to sell before the floor.", writtenOn: "FILL" },
    {
      action: "TRIM",
      trimPct: 33,
      predicate: { match: "all", conditions: [afterBuy(5), { watch: "move", is: "above", value: 1, variable: "entry" }] },
      rationale: "A third off once the gap has worked for 5 trading days; then the floor moves up to the buy.",
      writtenOn: "FILL",
    },
    addOnTheNextHigh,
  ],
  // The watch has no price end: a business leaves the list when it breaks, at a look. Every buy waits for the long uptrend.
  COMPOUNDER_ACCUMULATION: [
    // Expert review 1.0a-5: a quiet pullback or a clean breakout, never a gap.
    { action: "ENTER", predicate: { match: "all", conditions: [...breakout.conditions, aboveThe200] }, rationale: "Above the base's high on heavy volume, at most 5% past it, in a long uptrend.", writtenOn: "WATCH" },
    { action: "ENTER", predicate: { match: "all", conditions: [near50, rising50, aboveThe200] }, rationale: "A pullback to a rising 50-day average, in a long uptrend.", writtenOn: "WATCH" },
    ...clock(30, "A monthly look at the business between reports."),
    { action: "EXIT", predicate: sell, rationale: "Under the last swing low, the last low the stock held, at least the playbook's ATR distance under the buy.", writtenOn: "PROPOSAL" },
    { action: "REVIEW", predicate: afterBuy(42), rationale: "The business checkpoint.", writtenOn: "FILL" },
    // Expert review 1.0a-4: near its high, so the add and the 15% give-back from the high are never true together.
    {
      action: "ADD",
      predicate: { match: "all", conditions: [{ watch: "move", is: "above", value: 7, variable: "entry" }, { watch: "move", is: "near", value: 10, variable: "high52" }] },
      rationale: "The second half, once the stock proves itself near its high, never on a bounce inside a fall.",
      writtenOn: "FILL",
    },
  ],
  // Expert review 1.9a: no trim (most flags fail small and a few run for months); the account's and the analyst's give-back sells the run.
  MOMENTUM_FLAG: [
    { action: "ENTER", predicate: { match: "all", conditions: [{ watch: "price", is: "above", value: "{flagHigh}" }, { watch: "volume", value: 1.5 }, { watch: "price", is: "below", value: "{flagHighChase}" }] }, rationale: "The flag's high, and at most 5% past it.", writtenOn: "WATCH" },
    ...clock(7, "Re-checks the flag."),
    { action: "STOP_WATCHING", predicate: onClose("below", "{flagLow}"), rationale: "The flag's low.", writtenOn: "WATCH" },
    { action: "EXIT", predicate: sell, rationale: "The flag's low, at least 1 ATR under the buy. A tighter floor under the flag's last tight days is the run's to name.", writtenOn: "PROPOSAL" },
    // A stock holds one floor, so the flag's high is a look sent to the agent at once, as the breakout's pivot is.
    { action: "REVIEW", fireMode: "ASK_NOW", predicate: onClose("below", "{flagHigh}"), rationale: "A close back inside the flag is a failed flag: sell it before the floor.", writtenOn: "PROPOSAL" },
    { action: "REVIEW", predicate: afterBuy(20), rationale: "A flag that has gone nowhere in a month has failed; one that is working is held for the run.", writtenOn: "FILL" },
    addOnTheNextHigh,
  ],
};
