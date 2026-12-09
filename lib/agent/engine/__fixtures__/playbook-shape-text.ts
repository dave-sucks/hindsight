/**
 * The playbook shape (expert review 1.16, piece 1): a playbook is its words and its triggers. Before it, each
 * playbook also had a summary, a list of needs, a confirmation and a chase limit, failure signs, a sizing
 * sentence and a research age, each a field beside the triggers. Here are those words as the agents read them
 * the day before (the catalog on main at 7aea4a525), and the one transform that turns a text that quotes them
 * into the text as it reads now: what it is, what qualifies, its rules (its size first), how to read it.
 */
import { expectsWords, getSetup, playbookTitle, type SetupId } from "@/lib/agent/knowledge/setups";

interface OldWords {
  id: SetupId;
  name: string;
  summary: string;
  needs: string[];
  rules: string[];
  /** "Confirm a buy by:" as it read, its chase limit after it. */
  confirm: string;
  failure: string[];
  researchAgeDays: number;
}

export const OLD_PLAYBOOK_WORDS: readonly OldWords[] = [
  {
    "id": "BASE_BREAKOUT",
    "name": "Base breakout",
    "summary": "A stock in a long uptrend that has moved sideways for 4+ weeks in a tightening range under a clear ceiling, bought the day it breaks out on heavy volume. A trade of weeks to months: it expects 20% above the pivot in about 8 weeks, and a close back under the pivot is a failed breakout.",
    "needs": [
      "A long uptrend: the price above its 50-day average, the 50-day above the 150-day, the 150-day above the 200-day and the 200-day higher than 20 sessions ago, within 25% of the 52-week high, 30% or more off the 52-week low, and ahead of the S&P over both 3 and 6 months",
      "A base on the chart's Base line: 20+ sessions inside a 15% range, its last 10 sessions tighter than the base",
      "The next report at least 10 trading days away",
      "The market in an uptrend: the S&P over its 50-day, or turned up (its first close back over its 20-day since its low); breakouts fail most in a falling market"
    ],
    "rules": [
      "Adds on strength only: a second buy on a new base above the first, never below what we paid",
      "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it",
      "As it works, the floor moves up under each new tight stretch, keeping part of the gain",
      "A broken floor sells at the floor, a market flush included",
      "After a sale, it is watched again for a new base and its pivot"
    ],
    "confirm": "Above the pivot and holding, not a poke that slips back",
    "failure": [
      "Closes back under the pivot",
      "Breakout-day volume below average"
    ],
    "researchAgeDays": 30
  },
  {
    "id": "MOMENTUM_FLAG",
    "name": "Momentum-leader flag",
    "summary": "A leader whose last leg ran 30% or more pauses in a short, shallow flag above its rising averages, and is bought the day it clears the flag's high on heavy volume. A buy expects 20% within about 6 weeks. Most flags fail small and a few run for months, so it takes no trim and is held for the run. When a report is near, a holding up at least its risk may be held through it; one that isn't is sold before it.",
    "needs": [
      "Its last leg rose 30% or more in about 3 months",
      "Above its 50- and 200-day averages",
      "Paused at least 3 sessions off its 20-day high, and no more than 25% under it",
      "An average daily range of 3% or more",
      "The next report at least 10 trading days away"
    ],
    "rules": [
      "Adds on strength only: half again on its next new high, never below what we paid",
      "In a cautious market, a leader still near its 52-week high and ahead of the S&P over the month is bought on the market's turn up (its first close back over its 20-day since its low) at half, without waiting for risk-on",
      "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it",
      "As it works, the floor moves up under each new flag's low, keeping part of the gain",
      "A broken floor sells at the floor, a market flush included",
      "After a sale, it is watched again for a new flag's high"
    ],
    "confirm": "Clears the flag's high on a day the range widens upward, and holds",
    "failure": [
      "Closes back inside the flag",
      "Gone nowhere a month after the buy"
    ],
    "researchAgeDays": 14
  },
  {
    "id": "EPISODIC_PIVOT",
    "name": "Episodic pivot / earnings gap",
    "summary": "A neglected stock reprices on unexpected news with volume many times average; institutions need weeks to build positions, so real gaps start multi-month moves. Breakaway earnings gaps fill within a month under 30% of the time.",
    "needs": [
      "Not up 30% or more in the 3 months before the news",
      "Gap ≥ 8% at the open on at least 3× normal volume",
      "News that changes next year's numbers: a report with sales up 15% or more from a year earlier and guidance raised, an approval, or a contract large against sales; never an offer to buy the company"
    ],
    "rules": [
      "Buys half until 20 of our own gap buys beat the market: the playbook is still proving itself here",
      "The buy sits on the gap day's high, a line the report day drew, and stays there while the stock shows whether the news holds; a % move from yesterday's close is a new price after every close, so as a buy it waits for one day's move, not for the news to hold",
      "Adds nothing: the gap is bought once, and a third comes off once it works",
      "Bought after its news; its next report is a new event, gone through only when up at least its risk",
      "Once the third comes off, the floor moves up to the buy",
      "A broken floor sells at the floor, a market flush included",
      "After a sale, it is watched again only on a new gap of its own"
    ],
    "confirm": "It trades above the gap day's high within 10 trading days, without a close under the gap day's low; not more than 5% past the buy trigger's price",
    "failure": [
      "The gap fills",
      "A close under the gap day's middle",
      "Not above the buy 5 trading days after it"
    ],
    "researchAgeDays": 14
  },
  {
    "id": "PEAD",
    "name": "Post-earnings drift",
    "summary": "A report the market took hard and higher, on heavy volume, keeps drifting for weeks; the bigger that day's move, the stronger the drift, so a 20% day is the best of the setup, not too late. The drift runs to the next report, about 60 trading days, with no trim on the way. When the next report is near, a holding up at least its risk may be held through it; one that isn't is sold before it.",
    "needs": [
      "Reported in the last 1–3 sessions",
      "EPS surprise ≥ 5% and a revenue beat; guidance raised",
      "The report day (the first session that traded the news) closed above the close before the report, beat the S&P that day, and traded at least 2× the 20-day average volume. Judged once that day has closed: a pick made before it trades has nothing to judge yet",
      "Not already 10%+ past the report day's middle",
      "Never a beat the market sold: a beat that gaps down is a fade signal, not a buy"
    ],
    "rules": [
      "The buy sits on the report day's middle, a line the report day drew, and stays there while the stock shows whether the report holds; a % move from yesterday's close is a new price after every close, so as a buy it waits for one day's move, not for the report to hold",
      "Adds nothing: the drift is bought once and held to the next report",
      "Estimates revised up in the last four weeks, with Wall Street's average target well above the price, back a bullish outlook",
      "Goes through the next report only when up at least its risk, else it is sold before it",
      "After a report, a gap down on heavy volume that closes near the day's low is a sale, beat or miss: a drift reverses that way",
      "The floor stays at the report day's low until new structure forms above it",
      "A broken floor sells at the floor, a market flush included",
      "After a sale, it is let go until its next report"
    ],
    "confirm": "The report day closed up, beat the S&P and traded at least 2× its volume; Surprise and guidance confirmed from the release or transcript; not more than 10% past the buy trigger's price",
    "failure": [
      "The report day's low breaks",
      "A beat with flat or vague guidance",
      "Revisions don't follow in the 1–10 days after the report"
    ],
    "researchAgeDays": 30
  },
  {
    "id": "MA_PULLBACK",
    "name": "Pullback to a rising moving average",
    "summary": "A leader in a confirmed uptrend, bought on the day it turns up off the rising average its pullbacks have held, with the floor just under that average. A trade of weeks to a few months: half comes off at the prior high, and a close under the 50-day on heavy volume ends it.",
    "needs": [
      "A long uptrend: the price above its 50-day average, the 50-day above the 150-day, the 150-day above the 200-day and the 200-day higher than 20 sessions ago, within 25% of the 52-week high, 30% or more off the 52-week low, and ahead of the S&P over both 3 and 6 months",
      "Never a stock under a falling 200-day average: that is a downtrend, and its pullbacks are rallies to sell",
      "The first or second pullback to the average since the stock broke out",
      "The pullback comes on below-average volume, not above: heavy volume on the way down is big holders selling"
    ],
    "rules": [
      "Bought at the turn up off the average, never on the falling day; under a falling 200-day it is left alone",
      "Adds on strength only: the next pullback to the rising average that holds, once the buy is up, never below what we paid",
      "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it",
      "As it works, the floor moves up under each higher low on the average, keeping part of the gain",
      "A broken floor, or a close below the 50-day on heavy volume on a down day, sells, a market flush included",
      "After a sale, it is watched again at its next pullback to a rising average"
    ],
    "confirm": "The 50-day still rising; The pullback came on below-average volume; not more than 5% past the buy trigger's price",
    "failure": [
      "Closes below the 50-day on heavy volume",
      "The pullback comes on rising volume"
    ],
    "researchAgeDays": 14
  },
  {
    "id": "PRE_CATALYST",
    "name": "Pre-catalyst run-up (PDUFA and dated binaries)",
    "summary": "A dated yes-or-no decision. Trade the run-up (buy 70 to 21 days before, sell 7 before, never holding the coin flip by accident) or hold through at a size that survives a 60% fall.",
    "needs": [
      "A yes-or-no decision on a date a regulator or the company has set: an FDA decision, an advisory committee vote, a dated trial readout. A guided window (\"first half of 2027\"), an earnings report, a merger closing or an index change is not one",
      "A positive advisory-committee vote if one happened",
      "Cash runway past the decision",
      "Sub-$1B single-asset names: supplemental approvals and label expansions only"
    ],
    "rules": [
      "Buys half: the run-up is a bet into a yes-or-no decision",
      "Adds nothing: the run-up is sized once",
      "An earnings report inside the window is not the decision: the decision date rules the trade",
      "A broken floor sells at the floor, a market flush included",
      "After the decision, an approval can start a new trade on another playbook"
    ],
    "confirm": "Nothing in the stock's own news since the watch was written that changes the odds of a yes; No peer's decision on the same kind of drug went against it; not more than 5% past the buy trigger's price",
    "failure": [
      "Run-up stalls inside the window",
      "Negative read-across from a peer's decision"
    ],
    "researchAgeDays": 7
  },
  {
    "id": "COMPOUNDER_ACCUMULATION",
    "name": "Compounder accumulation",
    "summary": "A great business held for years, bought in two equal halves while it is in a long uptrend, sold at the floor under its last low, or on a 15% give-back from its high while still up on the buy.",
    "needs": [
      "Return on capital (operating income ÷ (total assets − current liabilities)) averaged at least 20% over the last five fiscal years, with no year under 15%",
      "Free cash flow at least 80% of net income over those five years",
      "The latest gross margin within 5 points of its five-year high, where the company reports one",
      "A business that will be structurally more valuable in 3–5 years"
    ],
    "rules": [
      "Buys in two halves: the first buy is half, and its add on strength is the second half, where its add trigger says",
      "Adds on weakness too, lowering the average, when the fall is the market's or its group's and not the company's, every line of the case and its KPIs hold, and the stock is still above its rising 200-day average; never while it trades under its floor",
      "Holds through a report, with a heads-up 7 days before it, and may buy before one; after a gap down on heavy volume that closes near the day's low it stays only if every line of the case cleared, floored under that day's low",
      "Keeps its playbook's floor: it never raises the floor to lock in a gain, and sells on the 15% give-back while up",
      "In a market flush that breaks the floor, it sells the first bounce, not the low: a Sell if above at the broken floor or the 20-day average, whichever is nearer, put on the stock at the look that finds it far under its floor",
      "After a sale, when the case survived, it is watched again on its pullback to a rising 50-day average"
    ],
    "confirm": "The thesis intact; A stock at new highs on a working thesis is working, not extended",
    "failure": [
      "The named invalidation happens",
      "Guidance cut",
      "Margin break",
      "Failure is the business, never the price: a watch ends at a look at the business, because the buys already wait for the stock to be above its 200-day average"
    ],
    "researchAgeDays": 90
  },
  {
    "id": "SECTOR_SELLOFF_LEADER",
    "name": "Leader after a sector sell-off",
    "summary": "A leader knocked down with its whole group, on no news of its own, bought back as the selling ends: its first close over the 20-day once it holds a higher low and its group's fund has turned up too. The floor goes under the higher low; it expects +20% in about 40 trading days, and a few runs pay for many small losses.",
    "needs": [
      "Up 50% or more in the year to its 52-week high, set in the last 6 months: a leader before the fall",
      "20% or more under that high since",
      "Its group's fund (its GICS industry's, else its sector's) fell 10% or more from its own high over the same weeks, and the stock fell no more than 2.5 times as much: it fell with its group, not alone",
      "Its 200-day average not falling: under a falling 200-day it is a downtrend, not a sell-off",
      "No bad news of its own: a guidance cut, a lost customer, an accounting question or a probe makes the fall the company's, and this playbook doesn't buy it"
    ],
    "rules": [
      "Buys half until 20 of our own buys on it beat the market: the playbook is still proving itself here",
      "Bought on the close back over the 20-day, only once the stock has made a higher low since its low and its group's fund has closed back over its own 20-day; never on the way down",
      "Adds once, half the trade size, on its first close back over the 50-day on heavy volume, 5 or more trading days after the buy and above it; the floor stays where the buy put it",
      "A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it",
      "Back over its 50-day, the analyst's own sale rules for a leader take over; not back over it 30 trading days after the buy, it gets a look",
      "A broken floor sells at the floor, a market flush included",
      "After a sale, it is watched again only after a new fall with its group"
    ],
    "confirm": "Nothing in the stock's own news since the watch was written that makes the fall the company's; The group's fund turning with it, not the stock alone; not more than 5% past the buy trigger's price",
    "failure": [
      "It trades under the higher low",
      "Not back over its 50-day 30 trading days after the buy",
      "News of its own turns the group's fall into the company's"
    ],
    "researchAgeDays": 14
  }
];

/** Each old research age, by playbook. */

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One text, every old playbook quote in it as it reads now. */
function shapeText(text: string): string {
  let t = text;
  for (const o of OLD_PLAYBOOK_WORDS) {
    const s = getSetup(o.id)!;
    const w = s.words;
    const read = `How to read it: ${w.howToRead.join("; ")}`;
    const fail = o.failure.join("; ");
    // A row with no checks to list: its name, its failure signs gone.
    t = t.split(`${o.name}. Failure looks like: ${fail}.`).join(`${w.name}.`);
    // The two lines a fire checked (what confirms, what failure looks like) are one now: how to read it.
    t = t.replace(new RegExp(`Confirm a buy(?: or an add)? by: ${esc(o.confirm)}([\\s\\S]{0,40}?)Failure looks like: ${esc(fail)}`, "g"), read);
    t = t.split(`Confirm a buy by: ${o.confirm}`).join(read);
    // A holding's block read its failure signs alone: how to read it now.
    t = t.split(`Failure looks like: ${fail}`).join(read);
    // What it is, and since the Screen PR (review 1.16) what a buy expects as its own line under it, at the next line's indent.
    const expects = expectsWords(w.expects);
    t = t.replace(
      new RegExp(`^([^\\S\\n]*)${esc(`${playbookTitle({ id: o.id, words: { ...w, name: o.name } })}: ${o.summary}`)}$(\\n[^\\S\\n]*)?`, "gm"),
      (_m, lead: string, next: string | undefined) =>
        `${lead}${playbookTitle(s)}: ${w.about}${expects ? `${next ?? `\n${lead}`}What it expects: a buy expects ${expects}` : ""}${next ?? ""}`,
    );
    t = t.split(`${playbookTitle({ id: o.id, words: { ...w, name: o.name } })}: ${o.summary}`).join(`${playbookTitle(s)}: ${w.about}`);
    t = t.split(`Needs: ${o.needs.join("; ")}`).join(`What qualifies: ${w.qualifies.join("; ")}`);
    if (o.rules.length) t = t.split(`Its rules: ${o.rules.join("; ")}`).join(`Its rules: ${w.rules.join("; ")}`);
  }
  return t;
}

/** A text (or a value holding texts) that quotes a playbook, as it reads since the playbook shape. */
export function withPlaybookShape<T>(value: T): T {
  if (typeof value === "string") return shapeText(value) as T;
  if (Array.isArray(value)) return value.map((v) => withPlaybookShape(v)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withPlaybookShape(v)])) as T;
  return value;
}
