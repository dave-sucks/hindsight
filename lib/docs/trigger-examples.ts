/**
 * The examples on the Triggers page, one tab per trigger type (the same five
 * types as the Add trigger menu, TRIGGER_TYPES in
 * lib/agent/triggers/condition/catalog.ts). Each example is a real condition:
 * the page draws it with the app's own pill and sentence (describe.ts), so the
 * words can't drift from the product. trigger-examples.test.ts holds every
 * measure in the catalog to at least one example, and every example to the
 * trigger schema the save path uses.
 *
 * Client-safe.
 */

import type { TriggerType, When } from "@/lib/agent/triggers/condition";
import type { TriggerAction } from "@/lib/agent/triggers/types";

export interface TriggerExample {
  action: TriggerAction;
  when: When;
  /** Why someone sets it, in a sentence. Shown under the pill and in its popover. */
  why: string;
}

export interface TriggerTypeDoc {
  type: TriggerType;
  /** The tab's subtitle. */
  blurb: string;
  /** How the check reads this type. */
  checked: string;
  examples: readonly TriggerExample[];
}

export const TRIGGER_TYPE_DOCS: readonly TriggerTypeDoc[] = [
  {
    type: "price",
    blurb: "A level, a line on the chart, or a move from somewhere that matters.",
    checked:
      "Read against the live price every five minutes while the market is open. A level marked only on the close waits for the 4:20 PM pass and the day's closing price, and a floor on a stock you only watch always does. The move from what we paid and the give-back from the high read the position itself: its average cost and the highest price since the buy.",
    examples: [
      { action: "EXIT", when: { watch: "price", is: "below", value: 40.8 }, why: "The floor. Under the breakout shelf, and above the rising 20-day." },
      { action: "ENTER", when: { watch: "move", is: "near", value: 2, variable: "sma20" }, why: "Buy the pullback, not the spike: the setup is true near a rising average." },
      { action: "REVIEW", when: { watch: "price", is: "above", variable: "street_avg" }, why: "Past the Street's average target the easy part is done: look again, and let the analyst say whether to press or take it. The Street moves, and so does this line." },
      { action: "EXIT", when: { watch: "move", is: "below", value: 12, variable: "peak" }, why: "A trail. Its line follows the highest price since the buy and never comes down." },
      { action: "TRIM", when: { watch: "move", is: "above", value: 15.6, variable: "entry" }, why: "Take a partial at twice the risk." },
      { action: "ADD", when: { watch: "move", is: "above", value: 7, variable: "prev_close" }, why: "A big up day on a holding asks whether to press it." },
      { action: "REVIEW", when: { watch: "price", is: "below", variable: "sma200" }, why: "A long-term holding losing its 200-day is worth a Review. A state, so it asks at most weekly." },
      {
        action: "ENTER",
        when: { match: "all", conditions: [{ watch: "price", is: "above", variable: "high20" }, { watch: "from_date", is: "before", value: 70, variable: "event", settings: { until: 21 } }] },
        why: "The run-up into an FDA decision: a buy from 70 days out that stops 21 days before it, when there's no run left to pay for the risk.",
      },
    ],
  },
  {
    type: "indicator",
    blurb: "The chart's own numbers: volume, strength against the S&P, gaps, which way an average is heading, a higher low, the group's fund, the day's move against the group.",
    checked:
      "Read from the chart numbers computed at 6:30 AM each trading day: moving averages, highs and lows, strength against the S&P, recent gaps, the 60-day low and the higher low after it (the newest swing low since, 5 sessions each side, that no low has gone under; a price under it takes it away), and the stock's group fund (its GICS industry's, else its sector's) against the fund's own 20-, 50- or 200-day average, the fund's own numbers from the same morning; the day's move against the group is the stock's % on the day less that fund's, from the live price of each. They sit next to the live price on every pass. Volume and gaps also read today's volume so far. During the session a volume trigger compares it with the normal volume by that time of day; after the close, the whole day's with the 20-day average.",
    examples: [
      { action: "REVIEW", when: { watch: "volume", value: 2 }, why: "Twice the normal volume means someone knows something. Look before it moves." },
      { action: "REVIEW", when: { watch: "strength", value: 5, settings: { window: "3M" } }, why: "Leading the market by 5 points over three months: a leader worth a closer look." },
      { action: "ENTER", when: { watch: "gap", value: 8 }, why: "An 8% gap up at the open: an episodic pivot." },
      { action: "REVIEW", when: { watch: "trend", is: "below", variable: "sma200" }, why: "The 200-day average has turned down: the long uptrend a pullback buy needs is gone." },
      { action: "REVIEW", when: { watch: "higher_low", value: 3 }, why: "A leader knocked down with its group has dipped again and held above the low: the selling may be done, so look at it again." },
      { action: "REVIEW", when: { watch: "fund", is: "above", variable: "sma20", settings: { close: true } }, why: "The whole group sold off; its fund closing back over its 20-day says the money is coming back to the group, so look at the leader again." },
      { action: "REVIEW", when: { watch: "group_move", is: "below", value: 4 }, why: "Down 4 points more than its group on the day: something happened to the company, not to its industry. A stock that falls with its whole group has had the group's day." },
    ],
  },
  {
    type: "earnings",
    blurb: "Before a report, and in the days after the first session that traded it.",
    checked:
      "Read from the earnings calendar on every pass, one call for the whole book. A heads-up fires before the report date, once per report. After a report counts trading days from the first session that traded it: the report day for one before the open, the next session for one after the close. Its fire carries the figures in its Activity line.",
    examples: [
      { action: "REVIEW", when: { watch: "report", is: "before", value: 3 }, why: "Three days out: decide whether to hold through the print." },
      { action: "REVIEW", when: { watch: "report", is: "after", value: 0 }, why: "The day the market trades the print: how the stock takes it is the verdict." },
    ],
  },
  {
    type: "filing",
    blurb: "What the company tells the SEC, and what its insiders buy.",
    checked:
      "Read live from SEC EDGAR, once per pass for every stock with a filing trigger, looking back four days. Each filing fires once; filings cluster, so there's no rest period. Insider buying counts the buyers of open-market purchases from Form 4s, refreshed every morning: each person or fund once, however many filings it makes (a fund filing as three entities, or two owners reporting one joint purchase, is one buyer).",
    examples: [
      { action: "REVIEW", when: { watch: "filing", variable: "tier:MATERIAL" }, why: "Anything material: a deal, a departure, a guidance change." },
      { action: "REVIEW", when: { watch: "filing", variable: "tier:RED" }, why: "A red flag: a restatement, an auditor change, a going-concern note." },
      { action: "REVIEW", when: { watch: "filing", variable: "item:8.01" }, why: "Other events, where companies announce FDA dates and trial results." },
      { action: "REVIEW", when: { watch: "insiders", value: 3, settings: { days: 90 } }, why: "Three insiders buying with their own money is a signal worth reading." },
    ],
  },
  {
    type: "news",
    blurb: "A high note from the Market Reviewer on the stock.",
    checked:
      "Read right after the Market Reviewer saves its 9:00 AM notes, and on every pass in market hours. Only a note it marked high counts; a medium or low note starts nothing. One fire per stock per note: a note holds only if it was written after the trigger last fired, and within the last day.",
    examples: [
      { action: "REVIEW", when: { watch: "note" }, why: "Something happened to the company that could change what we do today." },
    ],
  },
  {
    type: "schedule",
    blurb: "Clocks, not conditions: look again, or leave on time.",
    checked:
      "Every N days counts calendar days from the last real review, so a stock someone just looked at waits its full interval. After the buy counts trading days from the fill, the day of the buy being 0, and can shut after a far end (the first 3 trading days after the buy) so it joins a condition. Around the event date counts calendar days from the date on the thesis. On a named day is true from that day on in New York, so it fires once.",
    examples: [
      { action: "REVIEW", when: { watch: "repeat", value: 30 }, why: "The review clock: re-underwrite a quiet holding once a month." },
      { action: "EXIT", when: { watch: "from_date", is: "after", value: 42, variable: "buy" }, why: "The setup's time limit, in trading days: out before the next report if it hasn't worked." },
      { action: "REVIEW", when: { watch: "from_date", is: "before", value: 10, variable: "event" }, why: "Ten days before the FDA decision: size up, hold, or step aside." },
      { action: "REVIEW", when: { watch: "from_date", is: "on", settings: { date: "2026-12-07" } }, why: "The R&D day: one look at what it showed, then nothing more (g-look-on-a-day)." },
    ],
  },
];
