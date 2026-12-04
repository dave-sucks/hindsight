# The Writer

**Deep research on one stock, in about three minutes.** The Writer researches one stock for one analyst and writes its thesis: the case, the belief and the stock's first triggers.

Every thesis on the book is written here, whoever found the stock. It never trades and never sizes. A stock we already own is refreshed by its own agent, the Holding refresh: the same research and the same shared rules, but it keeps the holding's sale, trim and add triggers current and writes none of a watch's.

```facts
Model: claude-sonnet-4-6
Starts: When asked
Steps: Up to 8
Tools: 4
Saves: the whole thesis, and its playbook's watch triggers
```

```chat
caption: The Writer researching CRWD for the PEAD Specialist.
tools: Pulling $CRWD's 5-year financials (+6 more)
- Financial statements, earnings track record, insider activity
- Peers, analyst coverage, recent filings, the live price
tools: Searching the web for "CrowdStrike Q2 call guidance" (+3 more)
- The call, the guide raise, estimate revisions since the print
tools: Writing the thesis on $CRWD
- CRWD [watch]: Post-earnings drift · Buy if above $401 · Stop watching if below $384
- The Street's average target is 2.4 times the risk away
```

## What it does

The Writer is the only agent that writes a whole [thesis](../concepts/theses.md). It researches one stock in depth, in one [analyst](../concepts/analysts.md)'s strategy, and saves one of three things: a new thesis on the watchlist, a pass, or a rewrite of a thesis that already exists.

One writer means one standard. Every thesis on the book was built from the same data, the same sections and the same checks, so the agents that act on its triggers can trust their numbers.

It runs on Claude Sonnet with Claude's web search. In a side-by-side test it wrote the most grounded notes, and got fiscal years right where other models quoted a year-old quarter as current.

## When it runs

When asked: by another agent with `dispatch_thesis_research`, by you with Send to Agent on a stock, or when an analyst is promoted to live money. Each request is its own run, five at a time; one sent while five run waits its turn, and its time limit starts when it starts ([how a run ends](../concepts/agents.md#how-a-run-ends)). A stock is never written twice at once: a send is refused while a Writer runs or waits on it in the account, and for half an hour after this analyst's Writer finished it, pointing at what that one wrote (`findInFlightWriter`, `lib/agent/thesis-writer-dispatch.ts`).

- **[Discovery](discovery.md)** sends every new stock it wants watched.
- **[Chat](chat.md)** sends one when you ask for research, or type `/research`.
- **[A morning run](morning-runs.md)** sends one when the stock's [situation](../concepts/situations.md) calls for it: a stock you added that's due its first research, research older than its horizon allows, or a watch whose wake-up fired.
- **[A trigger run](trigger-runs.md)** sends one when the research is too old to act on.

A rewrite asked for on a passed or retired thesis can't save, so the request decides for itself: the analyst's live thesis on the stock is rewritten instead, or, with none, it is new research linked to the old one, which stays as it was.

## What it reads

<!-- asset: context writer -->

Its first message opens with the date line and the sender's brief (below), then its context: the [market numbers](market-reviewer.md#the-market-numbers), written by code when the request is built (the S&P 500 and Nasdaq 100, the regime, the 11 sectors, VIXY, our stocks reporting in the next 14 days); on a refresh, the stock's row, the same one `get_theses` gives every agent (the company, the belief, the opinion, the KPIs, every trigger with its id, a promoted stock's paper record); the account's bets, each with the stocks held and watched in it, which it names the stock's bet from (expert review 1.10-2); and the stock's data, its business's returns from the filed annual statements a section of it. Our record on each playbook ends that playbook in the list the Writer picks from. Its instructions end with the stock's [situations](../concepts/situations.md), as a trigger run's do: a promoted stock's text comes from its skill. It gets no portfolio snapshot and no digest: it researches one stock, and the account is the [Portfolio Manager](portfolio-manager.md)'s. With the thesis it names the one bet the stock rides ("AI data-center spending"), word for word from the account's bets when one fits; the portfolio snapshot adds up each bet's share of the account, and a buy's reply says it (see [Sizing and limits](../deep-dives/sizing-and-limits.md)).

Before the model starts, code pulls seven data sets at once: five years of statements, the earnings record, insider trades, peers, analyst coverage, recent filings, and the price and chart. Five of them are the Writer's own loaders (`lib/agent/thesis-research/data/`), tools no agent is given (expert review 4.4-1); the filings and the price and chart are the tools every agent has. A source that fails is named as missing, never guessed. That data is the ground truth for every number in the note; it opens with a plain heading and the time it was pulled ("The stock's data, pulled Dec 3 at 9:31 AM ET"). Each fact in it has one number (expert review 2.4): the market cap is shares outstanding times the live price, the P/E is the live price over the last four quarters' EPS, RSI reads the closes with the live price as today's (as every stock's row does), and the stock's own line in the peer table reads the first two. The peer table gives each rival's size, P/E, revenue growth and return this year, with no score and no RSI: who leads is the Writer's call (expert review 4.4-10). The chart has no Fibonacci levels or 10- and 21-day EMAs, and the pull has no headlines: the news is the web searches' (4.4-4). The chart gives its numbers and trend checks without a one-word verdict. Each earnings quarter is named by the month it ended, the newest by its report date, and the last four are counted plainly ("2 beats, 2 in line, 0 misses"). Empty rows, a peer table of the stock alone and a second copy of Wall Street's targets are left out. Code also works out the stock's valuation at today's price from those numbers, each multiple with what it divides by: the price over the last four quarters' EPS, this fiscal year's EPS consensus and next quarter's consensus times four, the market cap over last year's sales, and last year's free cash flow as a yield (`thesis-research/valuation.ts`). The reported quarters and the next report's estimate are Finnhub's, and the consensus is Nasdaq's; the two can be on different bases (GAAP and adjusted). When Nasdaq's next quarter is more than 1.5× off Finnhub's estimate for the same quarter (or, with no such estimate, more than 3× off the last reported quarter), the section puts no multiple on the consensus and says why. A company that reports in another currency (ASML in euros) gets no multiple on its reported figures, only on the Street's dollar consensus, and the section says so. The opinion takes its multiples from there rather than working them out.

The same pull reads our own history with the stock, and the data block opens with it: what we hold, each trade we closed on it and how it ended, the last thesis (its status, conviction and when it was researched), and other analysts' coverage and trades on it. It is the record only: the belief is on the stock's row, and the house rules already ask every note to say what changed since the last one. A stock we have never touched gets no such section.

Then up to four web searches fill in what data can't: the call, the guidance, what changed this week. Every paragraph names its source, and a catalyst dated after today is written as expected, never as reported.

Its message, right after the date line and before the data, is the brief the agent that sent the stock wrote: why this stock, what it found (the numbers, the links), whose idea it is and its own view, and the link to the post or article when the idea came from one. It tests the idea's claims against the data and says which held. The thesis keeps the link as where it came from, shown on its first Activity line. The sender names only the stock: code finds its thesis (the analyst's live one is refreshed; with none, it is new research, linked to a passed or retired one), and the Writer picks the playbook.

When a chat sends the stock, code also hands over what the Writer can't pull itself: the chat's web searches on the stock, with their links. The model doesn't retype them; they arrive under "What the chat already found" in the Writer's first message (newest first, about 12,000 characters at most), and the Writer searches only for what they leave open. Everything its own pull fetches (the news, filings, the calendars, prices, the Street, our trades on the stock) comes fresh from that pull, never as a second copy. The run page's Context shows the section as sent.

A stock we own goes to the Holding refresh instead, with the same pull and the same shared rules, and two more facts: its analyst's playbooks in full, the Writer's own list, and the stock's playbook (what it is and what it needs, then its holding lines by reference, each marked on the stock or not; what failure looks like is on the stock's row, its one home in a one-stock run). The business's returns are part of the stock's data, for the Writer and the refresh alike. With them its opinion answers a second question beside "would you buy it again at today's price?": is it still the stock its playbook is for? If it now behaves as another kind of stock, it says so and which playbook it fits; you decide a move, and its triggers stay until then. It is sent this:

<!-- asset: context holding_refresh -->

## What it decides

It reads first: the company's latest earnings release and its 10-Q or 10-K (`get_sec_filings` reads a filing's text), then up to 4 web searches for the call, Wall Street's changes since the report, the closest rivals and this week's news. Then one save, `submit_thesis`, with every field; a field it leaves out is refused by name, so no stock ends up with an empty section. On a new stock the Writer's own note is the first line you read.

- **A direction:** long, short or pass, decided by the research, never by the chart. A pass is a real answer: a stock the research says not to own. A stock it would look at again is a watch, not a pass.
- **The company:** what it sells, to whom and how it makes money, in three or four sentences, with the revenue mix and the change that last reshaped it.
- **A belief:** why the business is worth owning and what has to stay true, in two or three plain sentences. Never a stock price, a price path or a target.
- **The opinion:** the full view of the stock at today's price, with the outlook. Two or three sentences that stand alone, then the reasoning: what the report showed, what the price assumes, where it differs from Wall Street, what would change its mind and what it would do. It is the most important thing it writes: every later look starts from it.
- **The KPIs:** two to four lines, each a number the company reports or a named event, with the reading that says on track, the reading that says wrong, and when it's read. Never a stock price, an average or a gap: the triggers hold the price. On a refresh it goes through the old KPIs one by one: it keeps each, strikes it with its reason, or adds a new one. A struck KPI and its reason are one line on the stock's Activity. The save compares the old list with the new one and names, once, any old KPI left out with no reason, so the Writer keeps or strikes it; the next save goes through whatever it sends, and a KPI still dropped with no reason is its own Activity line. It never blocks a save and never touches a trade.
- **The bull and bear cases:** three to five lines each, cited, with a bear case even on a buy, each risk with the sign that would show it.
- **A playbook, and its [triggers](../concepts/triggers.md) from it:** once there is a view, the Writer picks the playbook the way a trader files a stock under a setup: by what the stock is doing now and whether it meets the playbook's Needs today, read against its data and its returns. A playbook that waits for a window buys nothing until the window opens, so when the buy it wants is one the stock could give now, it names the playbook whose buy that is. When none fits, it names none and says in its opinion what kind of stock this is and what would make one fit. The save writes the triggers. The Writer's prompt shows each of its analyst's playbooks with its watch triggers, one line each: a reference, the sentence Settings → Playbook shows with each key and its name ("W1 · Buy if above {pivot} (the base's high) and on 1.5× normal volume or more and below {pivotChase} (…)"), and its reason; then where each key comes from. The save writes every one of them, each marked as the playbook's (`playbook: "WATCH"`), every key priced by code from the chart the Writer was shown. One whose key the chart doesn't have yet (an episodic pivot's buy before its gap) is not written, and the stock's Activity says which and why. A rewrite on the same playbook writes none; a rewrite that names another playbook takes the old playbook's watch triggers off and writes the new one's, and a trigger written by hand stays. On a stock we hold it writes none of them: the holding's floor came with the buy and its other triggers were put on by [After the buy](after-the-buy.md), and the Holding refresh's save has no playbook field (its playbook was set when it was bought). A playbook that can't be read is shown as that, and none of its triggers are written.
- **Its tailoring, after the save:** the Writer reads the stock's triggers as saved, each one with a date in it saying when it can first fire ("can first fire Apr 21, 2027", or "fires Jun 9, 2027" for a date alone), and on a watch refreshed on the same playbook, the playbook's watch triggers the stock doesn't carry, by reference. It changes, removes, puts back or adds one with `edit_triggers`, each change with its reason. Its triggers carry out its opinion: when the opinion says buy at today's price it keeps a buy that is true today, and the run that buy starts decides; when it says wait for a price or a pattern, the buy sits there. A trigger of its own (an earnings review, a price to look again at) goes next to the playbook's unmarked. A price is a key (`{swingLow}`) code writes today's number for, or a line (the 50-day average), never a typed number: its `edit_triggers` takes no other, and an edit moves a price to a key. A buy or add it writes that is already true at today's price is saved, and the reply warns that it fires at the next check (within 5 minutes in market hours, a close-only one at 4:20 PM) and proposes the trade, the same for every agent (expert review 4.2-9). If they fit, it says so in one line. There are no separate price fields: a stock has triggers and nothing else ([Price targets](../concepts/price-targets.md)). A watch has no sell price: its "Stop watching if below" ends the watch and never sells, and the holding's sell price comes with the buy. That trigger's note says first what a close below it would mean for the belief, then the chart, with the price. There is no minimum reward. When no playbook fits the chart yet, the view is saved with no buy and no "Stop watching if below", with the review that brings it back: its save's `look_again` (the day after the next report, or the day after the stock's event date given in `catalyst_date`, with why; code writes the one review, which fires once and never slides when a note is written) or, at a price, a review it adds with `edit_triggers`. A plain date with no event is a review clock it adds itself. An event date is only a day the company or a regulator set (an FDA decision date, a scheduled vote or readout); for a guided window ("the first half of 2027") the date stays empty and the opinion names the window. A LONG or SHORT decision that would leave the watch with nothing that can fire is refused at the save with what to do: on a new watch, name a playbook whose watch triggers the chart can price today, or give a look-again; on a refresh, which puts a playbook's triggers on only when the playbook changes, give a look-again, or keep the playbook whose triggers are on it. A new watch keeps one trigger of each kind: the review clock it was sent with first, then the playbook's, then the look-again; one left out is a Not applied line on the stock. Nothing else is added for it: a watch carries its playbook's watch triggers and the ones the Writer adds. A watch gets its playbook's watch triggers, its earnings review and the Writer's own looks, never a profit check, a partial sale or a sale-side review; a trigger on our position is refused on a watch at the save.

It never picks a size. The buy is sized later by the risk to the holding's sale, named with the buy, so an honest, tight sale is what earns size.

The decision goes through the same checks as every other save. A problem goes back to the Writer in the same run, twice at most. After that the thesis saves without the optional field the save still refuses, and the stock's Activity names each one as "Not applied". Only a decision the save refuses as a whole (the claim) goes unsaved, and the run says why. Its trigger edits after the save go through `edit_triggers`, as every agent's do: a refused one comes back with the reason and the rest land.

## What happens next

- **A new stock** lands as Watching, with its playbook's watch triggers and the Writer's own, and a review clock only if its playbook or the agent that asked set one. The trigger check starts watching the buy that day. A view with no playbook yet lands as Watching with only its review.
- **A pass** on a new stock is saved as Passed, with what would change the verdict, so it isn't pitched again without a reason.
- **No thesis** when the save refused the decision as a whole: the asking agent, and chat, get the Writer's reason. A chat waits up to five minutes; a Writer still going after that is named with the step it's on, and saves on its own.
- **A rewrite** replaces the research and the claim. It never changes a stock's direction or status: a different verdict is flagged for the agent that asked, which re-reads the stock and moves its triggers if the view changed. A rewrite you asked for in chat keeps the buy, floor and upside triggers you set: the playbook's are written only where none of yours stands, and there is no tailoring after it.

From there, [morning runs](morning-runs.md) review the stock and a [trigger run](trigger-runs.md) acts when its buy fires. The research stays the Writer's: other agents adjust the triggers around it, and the belief changes only with a new write-up or when you change it in chat.

## Why

**Filing a stock under a playbook.** A trader files a stock under the setup it is in now. A playbook says who belongs on it (its Needs), what confirms a buy and what failure looks like. SRRK on Nov 19, 2026: the Writer wanted a close above $52.25 now, kept the before-an-event playbook, and set the event date to Jun 30, 2027, the end of "the first half of 2027". Its buys could not fire before Apr 21, 2027, and nothing it read said so. So it chooses by what the stock is doing now, and after its save it sees when each dated trigger can first fire.

**The triggers carry out the opinion.** LLY on Dec 1: the opinion called for a full first position at $1,394, and the same run took off the only buy that was true that day. 11 of 45 Writer runs from Nov 19 took a buy off while tailoring. A buy that is true today is not a trade: the run it starts decides, and the approval switch stands behind that. So the Writer keeps one when its call is to buy now, and leaves its buy at a price when its call is to wait.

**Does the holding still fit?** MU's refresh on Nov 25 never saw the compounder's Needs, and its instructions told it to name no playbook. A holding whose business no longer fits its playbook keeps sale rules built for another kind of stock. The refresh now reads its playbook and the returns, and says so. Moving the holding is your call.

**A refresh sees what its playbook would put on.** BBIO's window buys came off rightly on Nov 19, inside 21 days of its event. On Nov 25 a look moved the event to Feb 4, and nothing put them back. A refresh on the same playbook writes no triggers, so the Writer now sees the playbook's watch triggers the stock lacks, and puts one back by its reference when the stock fits it.

**Plain words.** The instructions lost their capitals and the rules code already enforces: the actions a watch may carry, a trigger's shape, the fields the save refuses. Those are in the tools' replies, not the Writer's judgment.

## Decisions

- **Dec 2, 2026 (expert review 5.5).** You said yes to 15 of the review's 16 changes:
  - plain words, with the rules code enforces taken out;
  - choosing a playbook by what the stock is doing now, and saying what kind of stock it is when none fits;
  - triggers that carry out the opinion;
  - the recent-sale and promotion paragraphs in plain words, and the tailoring words said once;
  - the Holding refresh's second question (is it still the stock its playbook is for?), with its analyst's playbooks, its stock's playbook and its lines marked on the stock or not, and its floor rule in plain words;
  - the save's replies without capitals;
  - after the save, the day each dated trigger can first fire, and on a refresh the playbook's watch triggers the stock lacks;
  - the BWXT case grading the playbook it names.

  Scoring runs once for the review's batch.
- **Dec 3, 2026 (the review's leftovers).**
  - An event date is only a day the company or a regulator set; a guided window leaves it empty and goes in the opinion, so fewer stocks with only a window are set up for the before-an-event playbook (change 5.5-12).
  - A refresh goes through the old KPIs one by one: keep, strike with a reason, or add (gap g-kpi-dropped). It is the classic way a broken thesis hides: the report misses what the stock had to do, and the reasons are rewritten instead of the stock sold.
  - The Writer reads the stock's situations, and the promotion paragraph left its instructions for the promoted skill (gap g-promotion-skill).

## Open questions

- **A "buy now" call with no playbook buy true today** is carried by a buy of the Writer's own that is true at today's price: `edit_triggers` saves it and warns that it proposes the buy at the next check (expert review 4.2-9; refused from unit 4.2 until Dec 3, 2026).
- **The stock's playbook shows a holding the watch triggers too**, until unit 2.5 prints a holding's half of the playbook. The Holding refresh is told those are a watch's.
- **Who moves a holding to another playbook** when its refresh says it fits one: you, by hand, today.
- **The Writer's context is built in two places:** by the loaders on a live run and by `writerTexts` for a replay.

## Tools

The data tools run in code before it writes; web search and the save are its own, and `edit_triggers` after the save.

<!-- asset: tools writer -->

<details>
<summary>Technical details</summary>

#### Runs as
Its own run, started by `dispatch_thesis_research` through `app/thesis.write.requested` (`lib/inngest/functions/thesis-writer.ts`, concurrency 5). The run is made PENDING when sent; the job's first step, `startWaitingRun` (`lib/agent/run-end.ts`), makes it RUNNING and starts its clock.

#### Model
`claude-sonnet-4-6` with Anthropic's web search, up to 4 searches (`WEB_SEARCH_MAX_USES`) and 8 steps.

#### Pipeline
`lib/agent/run-thesis-writer.ts`, whose research call runs through the agent runner (`runAgent`, `lib/agent/engine/run.ts`; `writerRun` gives it its 330 seconds, and the record its Anthropic web search with its cap and `endsWith: "submit_thesis"`, so the research call ends once the save accepts, and `afterSave: ["edit_triggers"]`), which builds its request with the agent engine (`buildAgentRequest` in `lib/agent/engine/build.ts`; `writerRequest` builds the same for the replay) from one of two records, picked by the thesis's status (`writerRecordFor`): `WRITER` (`lib/agent/engine/agents/writer.ts`) for a new stock, a watch or a promoted stock, and `HOLDING_REFRESH` (`holding-refresh.ts`) for a stock we own, which also reads its analyst's playbooks and its stock's playbook after its instructions (`playbooks` and `the_playbook`, `lib/agent/context/playbooks.ts`). Each one's instructions are one document of its own, which imports the rules (`@rules.md`: the house rules and how it writes) and the research rules both share (`@research-rules.md`: date awareness, what to read first, what it saves and how each field is written, the Street, earnings triggers). Its run is about the thesis, and its context is read for it by one loader per fact (`lib/agent/context/`): the analyst it works for is sent before its instructions, and the Writer's analyst's playbooks, which it picks the stock's from, after them. Its first message, in the order its record lists it: the date line, its message, the sender's brief (`writerMessage`: the brief as "Why you were dispatched", with the red-flag filings line after it, the link an idea came from, what the chat found, and the ask), then its context: the market numbers, on a refresh the stock's row (read with `get_theses`), the account's bets (`the_bets`, `lib/agent/context/the-bets.ts`) and the stock's data with its returns (`stock_data`, `lib/agent/context/stock-data.ts`) (the pull the run made, which its save checks against). Each part is named for the run's Context panel; the seven pulls in `thesis-research/pull-data.ts` (our history with the stock is `get_stock_data`'s `priorCoverage`, printed first by `format-data-block.ts`); the decision's checks in `thesis-research/decision.ts`.

#### Saved through
`submit_thesis` (every thesis field: the company, the bet (`Thesis.bet`; a refresh that leaves it out keeps the stored one), the belief, the opinion, the KPIs, the bull and bear cases, `setup_id` and `look_again`, no trigger; `thesis-research/decision.ts` refuses a LONG or SHORT without any of them; the Holding refresh's has no `setup_id`, `heldDecisionSchema`), then code runs the save, `record_thesis` for a new thesis or `update_thesis` for a rewrite (neither is on any agent's list), with the same checks as every other save. The playbook's watch triggers are the save's: `writerPlaybookWrites` prices each template from the pull's chart (`ThesisPullResult.priceStructure`) through `playbookWatchTriggers` and `pricedTemplate` (`lib/agent/knowledge/playbooks.ts`), on a new watch and on a watch whose playbook changes; one with no number today goes on the stock as `fieldChanges.notApplied`. `scripts/rewrite-watches.ts` (roadmap 9.1, run by hand, one stock at a time) rewrites an old watch: it journals and takes off the triggers an agent or code wrote (the owner's, and any with no source, stay), puts the playbook's watch triggers on as a new watch's save does, names in its brief a line that holds today, sends the stock to the Writer as a refresh and waits for that run; a refused save or send puts the cleared triggers back and stops it, `--restore` undoes a stock from the journal, and `--dry-run` prints it. `submit_thesis` runs the save's check on every decision and says accepted only when it would save; past two hand-backs `saveWhatCan` leaves out an optional field the save refuses, written the same way. A refused real save goes without the same way; what still can't save ends the run failed. A refresh's KPIs are compared with the last thesis's in the save (`kpiChanges`, `thesis-research/kpi-changes.ts`, run by `update_thesis`): an old line in `kpis_struck` with its reason is written as `fieldChanges.kpisStruck`, one left out with no reason as `kpisDropped`, each a chip on the Activity row (`kpiLines`, `components/agent/sheets/thesis-timeline-utils.ts`); the check-only call's reply names the second kind (`kpis_note`), and `makeSubmitThesisTool` hands it back once before it saves. Then `writerTailorPhase` continues from the note with only `edit_triggers` (4 steps, 120 s): its first message is `tailorMessage` (the decision sent, the triggers as saved with their ids, each that holds at today's price marked "true today: fires at the next check" (`trueNowIds`, `lib/agent/triggers/true-now.ts`, which reads a trigger as the trigger check does and leaves out a clock), each with a date in its condition with the session it can first fire on (`firstFireDate`, `lib/agent/triggers/fire-date.ts`, counted from the event date or the buy as the trigger check counts), what wasn't written, and on a watch refreshed on the same playbook the playbook's watch triggers not on it, matched by slot (`missingPlaybookTriggers`)), and a directional watch left with nothing that can fire hears `nothingCanFire` once (a PASS on a stock with a view, which keeps its view; any other such save is refused before it, `nothingCanFireRefusal` in `checkDecisionAgainstSave`). A new watch's triggers are one of each kind (`oneOfEachKind`), and `lookAgainTrigger` (`thesis-research/decision.ts`) writes the look-again: `report` after 1 day, or `from_date` 1 day after the event date. A refresh the chat asked for has no tailoring. A rewrite on a passed or retired thesis becomes new research in `dispatch_thesis_research`.

#### What was sent
The run page's Context shows the request the run's newest model call started with (the research call, or the tailoring after the save), exactly as it was sent, kept by `modelFor` (`lib/agent/model.ts`). Code makes the save after the model's call, and the call that saved the thesis and what it returned go into the run's thread (`saveInThread`), so the page draws the thesis's card, which opens it; the tailoring's `edit_triggers` calls follow it.
</details>
