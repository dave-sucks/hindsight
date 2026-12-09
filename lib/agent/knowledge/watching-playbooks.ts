/**
 * The watching playbooks (expert review 1.16, piece 4): one per analyst, the playbook a watched stock waits on. It is
 * a playbook like the trade playbooks, its words and its triggers, and every trigger on it asks for a look: none buys,
 * sells or ends a watch. Its words add the ways in, each naming the trade playbook a look moves the stock onto when
 * that way starts (the move, piece 5). The design: the "Watching and trade playbooks" page, section 2.
 *
 * A measure each trigger needs is one the trigger tool already has (gap g-1.16-3, checked Dec 9). Two of the page's
 * looks need the report day's own high and low read live, which no measure reads yet: "trades above the report day's
 * high within 5 trading days" is said with the 20-day high (a strong report day sets one), and "closes under the
 * report day's low" waits for that measure, built with the trading changes (piece 2). The event watch's "or a new
 * filing" waits too: a template's value is a number or a chart key, and the filing measure takes words. The compounder
 * watch's market-wide fall has no look of its own: the S&P's turn is an account trigger (it runs the Portfolio
 * Manager, lib/agent/triggers/market.ts), which no stock carries.
 */
import type { Template } from "./playbook-templates";
import type { PlaybookWords, TemplateCondition, TemplatePredicate } from "./setups";

/** The watching playbooks' ids, each stored on a watch's Thesis.setupId as a trade playbook's is. */
export const WATCHING_IDS = ["LEADER_WATCH", "REPORT_WATCH", "COMPOUNDER_WATCH", "EVENT_WATCH"] as const;
export type WatchingId = (typeof WATCHING_IDS)[number];

/** A way in: its name, the trade playbook the stock moves onto when it starts, and what starts it. */
export interface WayIn {
  name: string;
  /** A trade playbook's id (SETUP_IDS); checked in ./setups.test.ts. */
  playbook: string;
  starts: string;
}

// The looks, each built from the measures the trade playbooks' buys already use (./playbook-templates).
const newHighOnVolume: TemplateCondition[] = [{ watch: "price", is: "above", variable: "high20" }, { watch: "volume", value: 1.5 }];
const gapOnVolume: TemplateCondition[] = [{ watch: "gap", value: 8 }, { watch: "volume", value: 3 }];
const near50: TemplateCondition = { watch: "move", is: "near", value: 2, variable: "sma50" };
const rising50: TemplateCondition = { watch: "trend", is: "above", variable: "sma50" };
const aboveThe200: TemplateCondition = { watch: "price", is: "above", variable: "sma200" };
const reportDay: TemplatePredicate = { watch: "report", is: "after", value: 0 };
const inTheRunUp: TemplateCondition = { watch: "from_date", is: "before", value: 70, variable: "event", settings: { until: 21 } };
const all = (conditions: TemplateCondition[]): TemplatePredicate => (conditions.length === 1 ? conditions[0] : { match: "all", conditions });
/** "Look now": a trigger run now. */
const lookNow = (predicate: TemplatePredicate, rationale: string): Template => ({ action: "REVIEW", fireMode: "ASK_NOW", predicate, rationale, writtenOn: "WATCH" });
/** "Next morning": Flag for Review. */
const nextMorning = (predicate: TemplatePredicate, rationale: string): Template => ({ action: "REVIEW", fireMode: "NEXT_MORNING", predicate, rationale, writtenOn: "WATCH" });

export const WATCHING_TEMPLATES: Record<WatchingId, Template[]> = {
  LEADER_WATCH: [
    lookNow(all(newHighOnVolume), "A base or a flag may be breaking out: check the base, the volume, and how far past the high it is."),
    lookNow(all(gapOnVolume), "News is repricing it: read the news; the first 30 minutes' high is the line."),
    nextMorning(all([near50, rising50]), "The first pullback: buy the turn up, not the falling day."),
    nextMorning(all([{ watch: "higher_low", value: 3 }, { watch: "fund", is: "above", variable: "sma20", settings: { close: true } }]), "The group's selling may be over: is this the sell-off leader's way in?"),
    nextMorning(reportDay, "A report can start a gap, break a base, or end the case."),
    nextMorning({ watch: "repeat", value: 14 }, "Is it still a leader, and which way is it forming?"),
  ],
  REPORT_WATCH: [
    lookNow(all([{ watch: "report", is: "after", value: 5 }, ...newHighOnVolume]), "The report may be holding: check it trades above the report day's high, the drift's start."),
    lookNow(all([{ watch: "report", is: "after", value: 0 }, ...gapOnVolume]), "A gap that big may be a pivot, not only a drift."),
    nextMorning(all([near50, rising50]), "The second look, if the report day was 1 to 6 weeks ago."),
    nextMorning({ watch: "report", is: "before", value: 14 }, "Keep it through the report, or let it go."),
    nextMorning(reportDay, "A new report can start a new drift."),
  ],
  COMPOUNDER_WATCH: [
    nextMorning(all([near50, rising50, aboveThe200]), "The quiet pullback may be here: buy the turn up."),
    lookNow(all([...newHighOnVolume, aboveThe200]), "The clean breakout, if it is above its base's high and at most 5% past it."),
    nextMorning(reportDay, "The business checkpoint."),
    nextMorning({ watch: "repeat", value: 90 }, "Is the business still one we want to own?"),
  ],
  EVENT_WATCH: [
    nextMorning({ watch: "from_date", is: "before", value: 70, variable: "event", settings: { until: 66 } }, "The window opens."),
    lookNow(all([{ watch: "price", is: "above", variable: "high20" }, inTheRunUp]), "The run-up."),
    lookNow(all([{ watch: "move", is: "below", value: 10, variable: "high20" }, { watch: "move", is: "above", value: 1, variable: "prev_close" }, inTheRunUp]), "The dip."),
    lookNow({ watch: "note" }, "FDA letters and trial results show up first in the news."),
    nextMorning({ watch: "from_date", is: "after", value: 1, variable: "event" }, "The answer is out: end the watch, or set the next date."),
  ],
};

/** What each watching playbook says: what it is, what qualifies, its ways in, how to read it, and when it's done (its rules). */
export const WATCHING_WORDS: Record<WatchingId, PlaybookWords> = {
  LEADER_WATCH: {
    name: "Tech leader watch",
    about:
      "The leaders of a new technology cycle, and the companies that supply it, that we want to own. A stock sits here until it gives us one of five ways in, and the way it gives decides the trade, its floor and how we sell. Most weeks a stock here needs nothing; the triggers say when to look.",
    qualifies: [
      "Sales up 20% or more on a year ago, and growing faster than a year ago",
      "Above its 200-day average, with the 200-day rising",
      "Within 25% of its 52-week high",
      "Ahead of the S&P over 3 months",
      "For the sell-off way, the price facts are read as of before its group fell: a leader can drop 30–40% and under its 200-day in a group sell-off",
    ],
    ways: [
      { name: "Breakout from a base", playbook: "BASE_BREAKOUT", starts: "Four or more weeks sideways (a flat base within about 15%, a cup to a third deep), ending in a tight area on drying volume; it starts on a close above the base's high on heavy volume" },
      { name: "A flag after a run", playbook: "MOMENTUM_FLAG", starts: "Up 30% or more in about 3 months, then 3 to 15 quiet days within 10–15% of the high, on light volume; it starts when the stock clears the flag's high on heavy volume" },
      { name: "A gap on news", playbook: "EPISODIC_PIVOT", starts: "Opens 8% or more higher on news that changes next year's numbers, trading at 3× its normal pace; it starts above the high of its first 30 minutes, on the gap day or within 10 trading days" },
      { name: "The first pullback", playbook: "MA_PULLBACK", starts: "Back to a rising 50-day on light volume after a breakout; it starts the day the stock turns up 1% or more off the average" },
      { name: "Fell with its group", playbook: "SECTOR_SELLOFF_LEADER", starts: "20% or more under its high because its whole group fell, with no news of its own; it starts on its first close back over its 20-day, once it holds a higher low and its group's fund is back over its own 20-day" },
    ],
    howToRead: [
      "Read the chart line on its row (basing, running, pulled back, gapped) and the trigger that fired",
      "A stock already 5% past its buy point is not a way in: wait for its next one, a flag, a new base, a pullback",
      "When two ways are true at once, take the one whose floor is closer",
    ],
    rules: ["Done when the reason it led is gone: growth slows two quarters in a row, the product that carried it fades, or its group stops leading"],
  },
  REPORT_WATCH: {
    name: "Report watch",
    about:
      "Companies whose latest report the market bought on heavy volume. The drift after a strong report runs for weeks, and the bigger the report day, the further it runs. A watch lives from one report to the next: a report that doesn't give us a way in leaves the stock waiting for the next one.",
    qualifies: [
      "Beat earnings estimates by 5% or more, beat on sales, and raised guidance",
      "The report day closed up, beat the S&P that day, and traded at least 2× normal volume; a 15–20% day is the best of it, not too late",
      "Not already 5% past the report day's high at the first look",
    ],
    ways: [
      { name: "The drift", playbook: "PEAD", starts: "It starts when the stock trades above the report day's high within 5 trading days of it" },
      { name: "A report day that gaps 8% or more", playbook: "EPISODIC_PIVOT", starts: "When the news changes next year's numbers by a lot; it starts above the first 30 minutes' high, that day or within 10 trading days. The drift or this, not both" },
      { name: "The second look", playbook: "MA_PULLBACK", starts: "1 to 6 weeks after the report day, back to its rising 50-day on light volume, turning up, with the next report 10 or more trading days away" },
    ],
    howToRead: [
      "The size of the report day is the edge: a day under 5% is the weakest drift, worth half size or a pass",
      "A close under the report day's middle says the report isn't holding yet; a close under its low says the drift failed: no drift buy on this report",
    ],
    rules: [
      "Ten trading days before the next report, decide: keep it through the report (a new report day can start a new drift) or let it go",
      "Done when the case breaks, any day",
    ],
  },
  COMPOUNDER_WATCH: {
    name: "Compounder watch",
    about: "Businesses that compound for years. We wait for one of three ways in and buy in two halves. The price picks the day; the business decides whether we keep watching.",
    qualifies: [
      "Return on capital averaged 20% or more over five years, with no year under 15%",
      "Free cash flow at least 80% of net income over those years",
      "Gross margin within 5 points of its five-year high",
      "A business that will be worth more in 3 to 5 years, said in the thesis",
    ],
    ways: [
      { name: "A quiet pullback", playbook: "COMPOUNDER_ACCUMULATION", starts: "Within 2% of a rising 50-day, above the 200-day, turning up 1% or more on the day" },
      { name: "A clean breakout", playbook: "COMPOUNDER_ACCUMULATION", starts: "Above a base's high on heavy volume, at most 5% past it, above the 200-day" },
      { name: "A market-wide fall", playbook: "COMPOUNDER_ACCUMULATION", starts: "The S&P's first close back over its 20-day after a fall of 5% or more, with the stock above its 200-day and the case intact" },
    ],
    howToRead: ["A great business at new highs is working, not extended", "A stock under a falling 200-day is not a way in: wait"],
    rules: ["Done when the business breaks (the reason we named, a guidance cut, a margin break), never on a price"],
  },
  EVENT_WATCH: {
    name: "Event watch",
    about:
      "Small and mid-size drug and device companies with a yes-or-no decision on a date set in a filing. We buy the rise into the date at half size and sell before the answer. There are two ways in, both inside the run-up window. Days here are calendar days.",
    qualifies: [
      "An FDA decision date, an advisory vote or a dated readout in the company's own filings; never a guided window",
      "21 to 70 days away when we buy",
      "Cash to last past the decision",
      "A positive advisory vote, if there was one",
    ],
    ways: [
      { name: "The run-up", playbook: "PRE_CATALYST", starts: "A new 20-day high inside the window: the market has started pricing the date" },
      { name: "The dip", playbook: "PRE_CATALYST", starts: "10% or more under its 20-day high inside the window, turning up 1% or more on the day, with nothing in its own news that changes the odds" },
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
};
