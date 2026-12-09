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
import type { VariableId } from "@/lib/agent/triggers/condition";
import type { FloorLine, SetupId, TemplateCondition, TemplatePredicate } from "./setups";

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
  /**
   * On the floor trigger alone ("Sell if below the sell price"): the chart line a buy's floor goes on when the buy
   * names none, and how close to the buy it may sit, in normal days' moves (ATR; the owner's setting lays over it).
   * Code prices the line at the buy (playbookFloor); the trigger's reason says it in words.
   */
  floor?: FloorLine;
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

/** The leader after a sector sell-off: the higher low its buy waits for is a swing low since the 60-day low at least this % above it (expert review 1.15). */
export const SELLOFF_HIGHER_LOW_PCT = 3;
/** A holding on it not back over its 50-day this many trading days after the buy gets a Review. */
export const SELLOFF_REVIEW_SESSIONS = 30;
const onCloseOver = (variable: VariableId): TemplateCondition => ({ watch: "price", is: "above", variable, settings: { close: true } });

// The Review triggers a stock waits on before a buy, each built from the measures the buys use. Two the design names need
// the report day's own high and low read live, which no measure reads yet: "trades above the report day's high within 5
// trading days" is said with the 20-day high (a strong report day sets one), and "closes under the report day's low"
// waits for that measure. The event watch's "or a new filing" waits too: a template's value is a number or a chart key,
// and the filing measure takes words. The S&P's turn after a fall is an account trigger (it runs the Portfolio Manager,
// lib/agent/triggers/market.ts), which no stock carries.
const newHighOnVolume: TemplateCondition[] = [{ watch: "price", is: "above", variable: "high20" }, { watch: "volume", value: 1.5 }];
const gapOnVolume: TemplateCondition[] = [{ watch: "gap", value: 8 }, { watch: "volume", value: 3 }];
const reportDay: TemplatePredicate = { watch: "report", is: "after", value: 0 };
const all = (conditions: TemplateCondition[]): TemplatePredicate => (conditions.length === 1 ? conditions[0] : { match: "all", conditions });
/** Review now (Send to Agent): a trigger run now. */
const reviewNow = (predicate: TemplatePredicate, rationale: string): Template => ({ action: "REVIEW", fireMode: "ASK_NOW", predicate, rationale, writtenOn: "WATCH" });
/** Review the next morning (Flag for Review). */
const reviewNextMorning = (predicate: TemplatePredicate, rationale: string): Template => ({ action: "REVIEW", fireMode: "NEXT_MORNING", predicate, rationale, writtenOn: "WATCH" });

export const PLAYBOOK_TEMPLATES: Record<SetupId, Template[]> = {
  LEADER_WATCH: [
    reviewNow(all(newHighOnVolume), "A breakout from a base, or from a flag after a run, may be starting: if it's real, move it onto Base breakout or Momentum-leader flag, whichever it is."),
    reviewNow(all(gapOnVolume), "A gap on news may be starting: if it's real, move it onto Episodic pivot / earnings gap."),
    reviewNextMorning(all([near50, rising50]), "The first pullback to a rising 50-day may be here: if it turns up, move it onto Pullback to a rising moving average."),
    reviewNextMorning(all([{ watch: "higher_low", value: 3 }, { watch: "fund", is: "above", variable: "sma20", settings: { close: true } }]), "Its group's selling may be over: if it's real, move it onto Leader after a sector sell-off."),
    reviewNextMorning(reportDay, "A report can start a gap, break a base, or end the case."),
    reviewNextMorning({ watch: "repeat", value: 14 }, "Is it still a leader, and which setup is it forming?"),
  ],
  REPORT_WATCH: [
    reviewNow(all([{ watch: "report", is: "after", value: 5 }, ...newHighOnVolume]), "The drift may be starting above the report day's high: if it's real, move it onto Post-earnings drift."),
    reviewNow(all([{ watch: "report", is: "after", value: 0 }, ...gapOnVolume]), "A report-day gap this big may be a pivot: if it's real, move it onto Episodic pivot / earnings gap, not the drift."),
    reviewNextMorning(all([near50, rising50]), "A second buy may be here, back at a rising 50-day: if the report day was 1 to 6 weeks ago and it turns up, move it onto Pullback to a rising moving average."),
    reviewNextMorning({ watch: "report", is: "before", value: 14 }, "Keep it through the report, or let it go."),
    reviewNextMorning(reportDay, "A new report can start a new drift."),
  ],
  COMPOUNDER_WATCH: [
    reviewNextMorning(all([near50, rising50, aboveThe200]), "A quiet pullback may be here: if it turns up, move it onto Compounder accumulation."),
    reviewNow(all([...newHighOnVolume, aboveThe200]), "A clean breakout may be starting: if it's above its base's high and at most 5% past it, move it onto Compounder accumulation."),
    reviewNextMorning(reportDay, "The business checkpoint."),
    reviewNextMorning({ watch: "repeat", value: 90 }, "Is the business still one we want to own?"),
  ],
  EVENT_WATCH: [
    reviewNextMorning({ watch: "from_date", is: "before", value: 70, variable: "event", settings: { until: 66 } }, "The window opens."),
    reviewNow(all([{ watch: "price", is: "above", variable: "high20" }, inTheRunUp]), "The run-up may be starting: if it's real, move it onto Pre-catalyst run-up (PDUFA and dated binaries)."),
    reviewNow(all([{ watch: "move", is: "below", value: 10, variable: "high20" }, { watch: "move", is: "above", value: 1, variable: "prev_close" }, inTheRunUp]), "The dip may be a buy: if its own news hasn't changed the odds, move it onto Pre-catalyst run-up (PDUFA and dated binaries)."),
    reviewNow({ watch: "note" }, "FDA letters and trial results show up first in the news."),
    reviewNextMorning({ watch: "from_date", is: "after", value: 1, variable: "event" }, "The answer is out: end the watch, or set the next date."),
  ],
  PRE_CATALYST: [
    { action: "ENTER", predicate: { match: "all", conditions: [{ watch: "price", is: "above", variable: "high20" }, inTheRunUp] }, rationale: "A new 20-day high, read live: the market has started pricing the event up.", writtenOn: "WATCH" },
    // Four days, so a window that opens on a weekend or a holiday still gets its session; a watch filed inside the window was just researched and gets none.
    { action: "REVIEW", predicate: { watch: "from_date", is: "before", value: 70, variable: "event", settings: { until: 66 } }, rationale: "The buying window opens.", writtenOn: "WATCH" },
    { action: "STOP_WATCHING", predicate: onClose("below", "{swingLow}"), rationale: "The last swing low.", writtenOn: "WATCH" },
    { action: "REVIEW", predicate: { watch: "from_date", is: "after", value: 1, variable: "event" }, rationale: "The decision is out: an approval often starts the next trade.", writtenOn: "WATCH" },
    { action: "EXIT", predicate: sell, rationale: "The last swing low that day, at least a normal day's move (1 ATR) under the buy.", writtenOn: "PROPOSAL", floor: { line: { key: "{swingLow}" }, closestAtr: 1 } },
    { action: "EXIT", predicate: { watch: "from_date", is: "before", value: 7, variable: "event" }, rationale: "Out before a no can halve the stock overnight. Holding through is the agent's call when it fires.", writtenOn: "FILL" },
  ],
  BASE_BREAKOUT: [
    { action: "ENTER", predicate: breakout, rationale: "The base's pivot plus 0.1–0.3%, and at most 5% past it.", writtenOn: "WATCH" },
    ...clock(7, "The base can extend and its pivot move."),
    { action: "STOP_WATCHING", predicate: onClose("below", "{baseLow}"), rationale: "The base's low.", writtenOn: "WATCH" },
    { action: "EXIT", predicate: sell, rationale: "The base's low, at least a normal day's move (1 ATR) under the buy. A tighter floor under the base's last tight stretch is the run's to name.", writtenOn: "PROPOSAL", floor: { line: { key: "{baseLow}" }, closestAtr: 1 } },
    // Expert review F2-6: a close back under the pivot is a failed breakout, a sale sent to the agent; it sits beside the floor (the sale on the close, price-levels.ts).
    { action: "EXIT", fireMode: "ASK_NOW", predicate: onClose("below", "{pivot}"), rationale: "A close back under the pivot is a failed breakout: sell it before the floor.", writtenOn: "PROPOSAL" },
    { action: "TRIM", trimPct: 33, predicate: above("{pivotExpected}"), rationale: "A third at what the buy expects. A stock that gets here within 3 weeks of the buy is a leader: hold it 8 weeks and leave this trim.", writtenOn: "PROPOSAL" },
    { action: "REVIEW", predicate: afterBuy(20), rationale: "No progress in 10–20 sessions is a failed breakout.", writtenOn: "FILL" },
  ],
  MA_PULLBACK: [
    { action: "ENTER", predicate: { match: "all", conditions: [near50, aboveThe200, upOnTheDay] }, rationale: "The day the stock turns up off the average its pullbacks held, in a long uptrend; the 20-day for a leader that never comes back to its 50-day.", writtenOn: "WATCH" },
    ...clock(7, "Re-checks that the average is still rising."),
    { action: "STOP_WATCHING", predicate: under50OnVolume, rationale: "A close below the 50-day on volume ends the pullback.", writtenOn: "WATCH" },
    { action: "EXIT", predicate: sell, rationale: "A normal day's move (1 ATR) under the average bought, or under the buy if that is lower.", writtenOn: "PROPOSAL", floor: { line: { atrUnderBuyAverage: true }, closestAtr: 1 } },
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
    { action: "EXIT", predicate: sell, rationale: "The report day's low, at least a normal day's move (1 ATR) under the buy.", writtenOn: "PROPOSAL", floor: { line: { key: "{reportDayLow}" }, closestAtr: 1 } },
  ],
  EPISODIC_PIVOT: [
    { action: "REVIEW", fireMode: "ASK_NOW", predicate: { match: "all", conditions: [{ watch: "gap", value: 8 }, { watch: "volume", value: 3 }] }, rationale: "The run reads the news and writes the triggers below.", writtenOn: "WATCH" },
    { action: "ENTER", predicate: above("{gapDayHigh}"), rationale: "The gap day's high.", writtenOn: "WATCH" },
    {
      action: "REVIEW",
      predicate: every(7),
      rationale: "The first Review moves the levels to the finished gap day. Two weeks with no buy and the gap has become a base: the run writes the stock on another of the analyst's playbooks that fits, or lets it go.",
      writtenOn: "WATCH",
    },
    { action: "STOP_WATCHING", predicate: onClose("below", "{gapDayLow}"), rationale: "The gap day's low.", writtenOn: "WATCH" },
    { action: "EXIT", predicate: sell, rationale: "The gap day's low, at least a normal day's move (1 ATR) under the buy.", writtenOn: "PROPOSAL", floor: { line: { key: "{gapDayLow}" }, closestAtr: 1 } },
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
  ],
  // The watch has no price end: a business leaves the list when it breaks, at a Review. Every buy waits for the long uptrend.
  COMPOUNDER_ACCUMULATION: [
    // Expert review 1.0a-5: a quiet pullback or a clean breakout, never a gap.
    { action: "ENTER", predicate: { match: "all", conditions: [...breakout.conditions, aboveThe200] }, rationale: "Above the base's high on heavy volume, at most 5% past it, in a long uptrend.", writtenOn: "WATCH" },
    { action: "ENTER", predicate: { match: "all", conditions: [near50, rising50, aboveThe200] }, rationale: "A pullback to a rising 50-day average, in a long uptrend.", writtenOn: "WATCH" },
    ...clock(30, "A monthly Review of the business between reports."),
    { action: "EXIT", predicate: sell, rationale: "Under the last swing low, the last low the stock held, at least the playbook's ATR distance under the buy.", writtenOn: "PROPOSAL", floor: { line: { key: "{swingLow}" }, closestAtr: 1 } },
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
    { action: "EXIT", predicate: sell, rationale: "The flag's low, at least a normal day's move (1 ATR) under the buy. A tighter floor under the flag's last tight days is the run's to name.", writtenOn: "PROPOSAL", floor: { line: { key: "{flagLow}" }, closestAtr: 1 } },
    // Expert review F2-6: a close back inside the flag is a failed flag, a sale sent to the agent beside the floor, as the breakout's pivot is.
    { action: "EXIT", fireMode: "ASK_NOW", predicate: onClose("below", "{flagHigh}"), rationale: "A close back inside the flag is a failed flag: sell it before the floor.", writtenOn: "PROPOSAL" },
    { action: "REVIEW", predicate: afterBuy(20), rationale: "A flag that has gone nowhere in a month has failed; one that is working is held for the run.", writtenOn: "FILL" },
    {
      action: "ADD",
      predicate: { match: "all", conditions: [{ watch: "price", is: "above", variable: "high20" }, { watch: "volume", value: 1.5 }, afterBuy(10), { watch: "move", is: "above", value: 1, variable: "entry" }] },
      rationale: "Half again on the holding's next new high, 10 or more sessions after the buy and above it. The floor stays where the buy put it.",
      writtenOn: "FILL",
    },
  ],
  // Expert review 1.15: a leader that fell with its whole group, bought as the selling ends; once back over its 50-day, the analyst's leader sale rules take over.
  SECTOR_SELLOFF_LEADER: [
    {
      action: "ENTER",
      predicate: {
        match: "all",
        conditions: [onCloseOver("sma20"), { watch: "higher_low", value: SELLOFF_HIGHER_LOW_PCT }, { watch: "fund", is: "above", variable: "sma20", settings: { close: true } }],
      },
      rationale: "The first close back over the 20-day, once the stock holds a higher low since its low and its group's fund has closed back over its own 20-day: the selling is done in the stock and in its group.",
      writtenOn: "WATCH",
    },
    ...clock(7, "Re-checks that the fall is still the group's and not the company's."),
    { action: "STOP_WATCHING", predicate: { watch: "trend", is: "below", variable: "sma200" }, rationale: "A falling 200-day: the sell-off has become a downtrend.", writtenOn: "WATCH" },
    { action: "EXIT", predicate: sell, rationale: "Under the higher low, the low the stock held as the selling ended, at least a normal day's move (1 ATR) under the buy and never wider than the analyst's stop.", writtenOn: "PROPOSAL", floor: { line: { key: "{higherLow}" }, closestAtr: 1 } },
    {
      action: "ADD",
      predicate: { match: "all", conditions: [onCloseOver("sma50"), { watch: "volume", value: 1.5 }, afterBuy(5), { watch: "move", is: "above", value: 1, variable: "entry" }] },
      rationale: "Half again on the first close back over the 50-day on heavy volume, 5 or more trading days after the buy and above it: the big buyers are back. The floor stays where the buy put it.",
      writtenOn: "FILL",
    },
    {
      action: "REVIEW",
      predicate: { match: "all", conditions: [afterBuy(SELLOFF_REVIEW_SESSIONS), { watch: "price", is: "below", variable: "sma50", settings: { close: true } }] },
      rationale: "Not back over its 50-day 30 trading days after the buy: the turn is taking too long.",
      writtenOn: "FILL",
    },
  ],
};
