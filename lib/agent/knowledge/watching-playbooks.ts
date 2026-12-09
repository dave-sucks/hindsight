/**
 * The watching playbooks (expert review 1.16, piece 4): one per analyst, the playbook a watched stock waits on. It is
 * a playbook like the trade playbooks, its words and its triggers, and every trigger on it asks for a look: none buys,
 * sells or ends a watch. A way in is a trigger (Dave, Dec 9): the look's reason says what may be starting and the
 * playbook the stock moves onto if it's real (the move, piece 5). Its words say only how to tell the ways apart. A way
 * with no trigger today has no line anywhere. The design: the "Watching and trade playbooks" page, section 2.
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

/** Each is stored on a watch's Thesis.setupId as any playbook's id is; the catalog lists them (./setups.ts, SETUP_IDS). */
type WatchingId = "LEADER_WATCH" | "REPORT_WATCH" | "COMPOUNDER_WATCH" | "EVENT_WATCH";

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
    lookNow(all(newHighOnVolume), "A breakout from a base, or from a flag after a run, may be starting: if it's real, move it onto Base breakout or Momentum-leader flag, whichever it is."),
    lookNow(all(gapOnVolume), "A gap on news may be starting: if it's real, move it onto Episodic pivot / earnings gap."),
    nextMorning(all([near50, rising50]), "The first pullback to a rising 50-day may be here: if it turns up, move it onto Pullback to a rising moving average."),
    nextMorning(all([{ watch: "higher_low", value: 3 }, { watch: "fund", is: "above", variable: "sma20", settings: { close: true } }]), "Its group's selling may be over: if it's real, move it onto Leader after a sector sell-off."),
    nextMorning(reportDay, "A report can start a gap, break a base, or end the case."),
    nextMorning({ watch: "repeat", value: 14 }, "Is it still a leader, and which way is it forming?"),
  ],
  REPORT_WATCH: [
    lookNow(all([{ watch: "report", is: "after", value: 5 }, ...newHighOnVolume]), "The drift may be starting above the report day's high: if it's real, move it onto Post-earnings drift."),
    lookNow(all([{ watch: "report", is: "after", value: 0 }, ...gapOnVolume]), "A report-day gap this big may be a pivot: if it's real, move it onto Episodic pivot / earnings gap, not the drift."),
    nextMorning(all([near50, rising50]), "The second look may be here, back at a rising 50-day: if the report day was 1 to 6 weeks ago and it turns up, move it onto Pullback to a rising moving average."),
    nextMorning({ watch: "report", is: "before", value: 14 }, "Keep it through the report, or let it go."),
    nextMorning(reportDay, "A new report can start a new drift."),
  ],
  COMPOUNDER_WATCH: [
    nextMorning(all([near50, rising50, aboveThe200]), "A quiet pullback may be here: if it turns up, move it onto Compounder accumulation."),
    lookNow(all([...newHighOnVolume, aboveThe200]), "A clean breakout may be starting: if it's above its base's high and at most 5% past it, move it onto Compounder accumulation."),
    nextMorning(reportDay, "The business checkpoint."),
    nextMorning({ watch: "repeat", value: 90 }, "Is the business still one we want to own?"),
  ],
  EVENT_WATCH: [
    nextMorning({ watch: "from_date", is: "before", value: 70, variable: "event", settings: { until: 66 } }, "The window opens."),
    lookNow(all([{ watch: "price", is: "above", variable: "high20" }, inTheRunUp]), "The run-up may be starting: if it's real, move it onto Pre-catalyst run-up (PDUFA and dated binaries)."),
    lookNow(all([{ watch: "move", is: "below", value: 10, variable: "high20" }, { watch: "move", is: "above", value: 1, variable: "prev_close" }, inTheRunUp]), "The dip may be a way in: if its own news hasn't changed the odds, move it onto Pre-catalyst run-up (PDUFA and dated binaries)."),
    lookNow({ watch: "note" }, "FDA letters and trial results show up first in the news."),
    nextMorning({ watch: "from_date", is: "after", value: 1, variable: "event" }, "The answer is out: end the watch, or set the next date."),
  ],
};

/** What each watching playbook says: what it is, what qualifies, how to tell its ways in apart (each way is a look, its trigger), and when it's done (its rules). */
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
    howToRead: [
      "The size of the report day is the edge: a day under 5% is the weakest drift, worth half size or a pass",
      "A close under the report day's middle says the report isn't holding yet",
    ],
    rules: [
      "Ten trading days before the next report, decide: keep it through the report (a new report day can start a new drift) or let it go",
      "Done when the case breaks, any day",
    ],
  },
  COMPOUNDER_WATCH: {
    name: "Compounder watch",
    about: "Businesses that compound for years. We wait for a way in and buy in two halves. The price picks the day; the business decides whether we keep watching.",
    qualifies: [
      "Return on capital averaged 20% or more over five years, with no year under 15%",
      "Free cash flow at least 80% of net income over those years",
      "Gross margin within 5 points of its five-year high",
      "A business that will be worth more in 3 to 5 years, said in the thesis",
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
