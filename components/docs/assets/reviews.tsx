"use client";

import { Badge } from "@/components/ui/badge";
import { Eyebrow } from "../primitives";

interface Row {
  /** The thing, as the stock's page names it. */
  name: string;
  /** What it is, in a line. */
  is: string;
  /** What a review does with it: the verb, then how. */
  verb: string;
  does: string;
  /** Who checks it, if anyone. */
  checks: string;
}

/** One row per thing a review reads or writes, grouped by what the review does with it. */
const GROUPS: readonly { title: string; rows: readonly Row[] }[] = [
  {
    title: "It reads · the stock's row, built by code",
    rows: [
      { name: "Activity", is: "The last 3 reviews, the newest news notes and your notes, from the last 45 days, and your last answer on a trade.", verb: "reads", does: "What the last reviews found and what you said.", checks: "Code builds it. A review only adds to it." },
      { name: "KPIs", is: "What proves the belief right or wrong.", verb: "reads", does: "The verdict starts here. After a report, the note gives each one's new reading.", checks: "The Writer's. A review sends the stock back to it." },
      { name: "Belief", is: "Why the business is worth owning.", verb: "reads", does: "The case the verdict is about.", checks: "The Writer's. A review sends the stock back to it." },
      { name: "Today's news", is: "Fetched now: one web search before any note.", verb: "reads", does: "Why the stock moved, for the note.", checks: "Nobody. The note says where it came from." },
      { name: "Price, chart and the Street", is: "Today's numbers on the row.", verb: "reads", does: "What the stock is worth at this price.", checks: "Code." },
      { name: "The opinion as written", is: "Dated, with the price then.", verb: "reads", does: "Where this review starts.", checks: "The Writer's, or the last review that changed the call." },
      { name: "Why it's here", is: "The trigger that fired, or the situation.", verb: "reads", does: "On a fire, the trigger's action is where the analyst starts. Doing otherwise, the note says why.", checks: "Code: the fire, or the situation from the stock's facts." },
      { name: "The position", is: "Shares, cost and any proposal waiting for you.", verb: "reads", does: "What a trade would change.", checks: "Code." },
    ],
  },
  {
    title: "It writes · one note",
    rows: [
      { name: "Note and verdict", is: "What happened, why, and what the analyst did. It ends with its verdict: Stronger, Unchanged, Weaker or Broken.", verb: "every review", does: "A new Activity item, never edited. A price move alone is Unchanged.", checks: "The save: no verdict sends it back." },
      { name: "Conviction", is: "Low, Medium or High: how sure the analyst is of the belief.", verb: "only when it moved", does: "Overwritten, with its reason in a sentence.", checks: "The save: never against the verdict, and never without a reason." },
      { name: "Outlook", is: "Very bullish, Bullish, Neutral, Bearish or Very bearish: what we expect of the stock from today's price, against the market.", verb: "only when it moved", does: "Overwritten, with a new opinion.", checks: "The save: a new outlook brings a new opinion, and a stock with none yet gets one." },
      { name: "Opinion", is: "The full view at today's price.", verb: "when the call changed", does: "Rewritten when the outlook moved, the case broke, the news or the price changed what we'd do, or a trade the old one doesn't support is proposed.", checks: "The save: Broken brings a new one. Whether the call changed is the analyst's." },
    ],
  },
  {
    title: "It acts · separate calls",
    rows: [
      { name: "Triggers", is: "A condition and an action: the buy, the floor, the sale, a review.", verb: "one at a time", does: "Changed with edit_triggers, each with its reason. A pass on a fired buy, for a reason that will still hold when it fires next, changes that line in the same run.", checks: "Code: a fired trigger fires again only after a 16:20 close finds it false. On a holding, a floor only goes up while Agents can only tighten a stop is on." },
      { name: "Trade", is: "A sale, trim, add or buy, or none.", verb: "a separate call", does: "Its reason is the note.", checks: "Code sizes it, prices the floor, and lets one trade per stock wait for you. Your approval switch." },
    ],
  },
];

/** A review as rows: what it reads, what it writes, what it acts on, and who checks each. */
export function ReviewRows() {
  return (
    <div className="flex flex-col gap-6">
      <div className="hidden gap-4 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Eyebrow>What it is</Eyebrow>
        <Eyebrow>What the review does</Eyebrow>
        <Eyebrow>Who checks it</Eyebrow>
      </div>
      {GROUPS.map((g) => (
        <div key={g.title} className="flex flex-col gap-1">
          <Eyebrow>{g.title}</Eyebrow>
          <ul className="flex flex-col divide-y border-y">
            {g.rows.map((r) => (
              <li key={r.name} className="grid grid-cols-1 gap-1.5 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] sm:gap-4">
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{r.name}</span>
                  <span className="text-sm text-muted-foreground">{r.is}</span>
                </span>
                <span className="flex flex-col items-start gap-1">
                  <Badge variant="secondary">{r.verb}</Badge>
                  <span className="text-sm text-muted-foreground">{r.does}</span>
                </span>
                <span className="text-sm text-muted-foreground">{r.checks}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
