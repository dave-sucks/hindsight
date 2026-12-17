# Morning runs

**Your analysts, at 10 AM.** Every run day, each analyst reads its whole book and answers the stocks that need it.

It acts on what changed and leaves the quiet stocks alone. Every trade it wants goes through your approval gate.

```facts
Model: gpt-5.4
Starts: Run days · 10:00 AM ET
Steps: Up to 65
Tools: 16
Saves: a note on each stock, trigger edits, conviction, catalyst date, watch status, proposals
```

```chat
caption: A morning run for the PEAD Specialist.
tools: Reading your book
- 11 stocks · 4 need an answer · 7 are quiet
- SPY above its 50-day · the market is risk-on
text: $SHOP (−3.4%) closed through its $96 floor on no company news. The drift has failed, so I'm proposing the sale.
tools: Closing $SHOP position
- SHOP [sell] {Proposal}: Sell 120 shares at about $95.12
- AVGO: Earnings review · held, floor raised to $1,610 to keep most of the gain
- ADBE: Review due · buy moved to $402, under the 20-day
text: I proposed selling SHOP, which waits for you, raised AVGO's floor to keep most of the gain, and moved ADBE's buy under the 20-day. The other seven had nothing new.
```

## What it does

The morning run keeps an analyst's book honest. Once a day it reads every stock the analyst holds or watches, takes one action on each stock that's in a [situation](../concepts/situations.md), and leaves the rest alone.

[Triggers](../concepts/triggers.md) watch prices all day, but a price can't tell you that a review came due, a gain has no floor under it, or you left a note nobody answered. The morning run catches all of that, once a day, across the whole book.

Its buys, sales, adds and trims are [proposals](../concepts/approvals.md). On the live account each one waits in your queue for a yes; on paper, approval is off by default and they go straight to the broker. Every change to a [thesis](../concepts/theses.md) lands in Activity the moment it's made.

## When it runs

At 10 AM Eastern on the analyst's run days, Monday to Friday by default: half an hour after the open, so a run reads live prices and the market's first reaction to the morning's news. Market holidays are skipped. The Run button on an analyst's page starts one on any day, and you can watch it stream in.

## What it reads

<!-- asset: context morning_run -->

Its first message opens with the date line, then how many slots are free, then its context. The Market and portfolio reads come first: the [market numbers](market-reviewer.md#the-market-numbers), written by code when the request is built (the S&P 500 and Nasdaq 100, the regime, the S&P since its low, the 11 sectors and how many are over their 50-day average, VIXY), the latest 9:00 [market digest](market-reviewer.md), without its links, your portfolio snapshot, written by code when the request is built (the value and cash, the day, the past week, month and year and since the start, how hard the account swings with the market, its sectors and industries with their stocks, the day's buys and sells). It names no holding's line and no waiting trade: each is said once a run, a holding and a trade waiting on it in its own book's rows (ER-150). Not the 8 PM [portfolio digest](portfolio-digest.md): the snapshot is the account as of the request, and the digest a day-old view of it. Where the snapshot and a stock's own row differ, the row is right. Then its book, two of the analyst's `get_theses` reads printed as the tool gives them, under "Your book, as of" the time they were read: every stock a line of the stock table, then, under "Your stocks in a situation", those stocks at a row's depth (what each situation asks once, then a block a stock with every field). It is already in the first message so the run sees across its stocks from the start and never re-reads it. The run page draws the first read at the top of the run, the table of its stocks (held, watching, in a situation), which the model never reads; it is not a tool call. Then its stocks this week: the ones that reported in the last 5 days with their numbers, and the serious and material filings on them in the last 7 days, what came out and nothing on what to do about it (a coming report is on the stock's line in the book, its Next report). Then its playbooks in full, as the trigger run gets them, each in the same text a run on a stock reads (what it is, what qualifies, how to read it, its rules and its lines): the run reads each watch as it trades today and picks the playbook that fits it. The analyst block already names them, so there is no index. Each stock's own playbook is named on its row. Last, the other analysts in the book that are on, each with what it owns in its own words and each playbook it trades that this analyst doesn't, in a line, a paused one named: where a watch belongs when another analyst's playbook fits it and none of this analyst's does (expert review 1.16-8).

Its instructions say the first message already carries the book, the account and the market, so its first move is its work list, not a read of what it was given (expert review 5.3-7). The book gives each stock at the size today needs:

- **Every stock** is one line of the stock table, one row per thesis with the same columns whatever its status, the stocks we hold first, one fact a column in a set order: its status, the price and the day's move; Since (the day we first bought it or the watch began), the move since and the S&P over the same days; a holding's shares and its gain; its triggers, each with its id, its situation and any trade waiting for you, as `get_trades` says it (its dollars, its share of the account, until when it waits); a stock passed on or retired, the first sentence of why it ended; then the volume, the price against its 20-day average (a leader that runs shows on it long before the 50-day) and the rest, and the rest of the position in its writer's words (`lib/agent/position-line.ts`: its value, its gain and its move on the day in dollars, its share of the account's value, the high since); and Triggers, each of the stock's own triggers with where its line is and how far the price is from it (the buy and the floor among them).
- **A stock in a situation** is also a row, the same row whatever the situation, with that situation's instructions, once: first the stock as `get_stocks` gives it to decide (its line, its chart line, its chart's levels, its last report and the next, Wall Street with its month's change, the valuation), then our thesis on it: its situations by name, its Activity since its analyst's last review (that review and every line since, however many of a kind), your notes from the last 45 days, and your last answer on a trade, an approval or a decline with or without words, whatever its date, the position and any proposal waiting as `get_trades` says it with its reason, the floor, every trigger as its sentence with its id and its reason and, for a price line, its dollars today and how far the price is from it, and the belief, the opinion, the KPIs and the reason for its conviction, whole. An inherited rule that hasn't fired on a stock is said once above the rows. The fields are listed in the [Situations library](../reference/situations-library.md).
- **A stock in full** comes when a run asks for it (`get_theses(tickers: [...], detail: "full")`): the stock as `get_stocks` gives it in full (its last eight reports, five years of financials, insider trades), the company, the bull and bear cases and the 45 days of Activity, said once (ER-150: the raw log is no second read of it). A stock named that we have no thesis on comes as `get_stocks` gives it, and the reply says so.

<!-- asset: read-demo -->

The sizes are the point. The whole book at full size is tens of thousands of tokens, re-sent on every step. Sized this way, the run's attention goes to the stocks that need it.

It also reads the analyst's brief: your strategy, word for word, and its rules on direction and size. How many slots are free opens its first message (it changes between runs; the brief stays the same, so it caches).

## What it decides

It works the list one stock at a time and gives each one [review](../concepts/reviews.md), with exactly one action. One `write_note` answers all of a stock's situations at once. Before any trade it reads the stock in full (`get_stocks`) for a fresh quote, and before any note on a stock it searches the web once for that stock's latest news. The note leads with what happened to the stock and why, then what it means for your position ([what you read](../concepts/theses.md#what-you-read)).

- **Sell or trim:** `sell`, all or part of the holding, as a proposal; the run's note on the stock is its reason. A sale you declined or let lapse, with the price still past the line, is proposed again with today's reasons, or the note says why the analyst holds.
- **Buy or add:** `place_trade` or `add`. A buy is the analyst's trade size, full or half as the run picks (its note says why when it is half), never over the most in one stock; an add is half the trade size. The run names no dollars, and long or short comes from the stock's research. The reply starts with the position (shares, dollars, its share of the account, the floor and who set it) and, for an add, what the whole holding becomes. With your Buys need a playbook switch on, a buy on a stock with no playbook is refused until the Writer picks one. When the reply says the chart's line is deeper than the widest stop, or that a normal day can reach the stop, the run decides again, from its instructions (`buying.md`): wait for a closer price or a calmer range, pass, buy half, or keep the buy and say why. A buy waiting for approval is withdrawn first (`withdraw_trade`), then proposed again at half; one already sent, because buys need no approval, is trimmed to half with `sell` or kept with its reason.
- **Take back a buy or pass on one, and change its trigger:** when the run withdraws a waiting buy, or passes on one that fired, for a reason that will still hold when it fires next, it changes that trigger in the same run (`edit_triggers`, from `buying.md`): the sign it waits for goes in (the close, the volume, the report behind it), or the buy comes off and a review brings it back. A buy whose words mean a close says "only on the close". Left as it was, the same buy fired again within the hour (AAON, Dec 11). A buy the owner declined comes back when something new makes it worth another look, its note opening with what changed since his no; a buy is never called bought before it fills (runs wrote "Bought" for buys still waiting, Dec 10).
- **Redraw the triggers:** `edit_triggers`, one trigger at a time, by id, and the playbook they come from, each price a chart key or a line; the reply shows each of the stock's triggers against the price. It can raise a floor; whether it can lower one is your "Agents can only tighten a stop or a Stop watching line" setting (Settings → Triggers, on by default), and the reply says when it refused.
- **End its review with a verdict:** every `write_note` carries one (stronger, unchanged, weaker or broken), and a change to conviction, outlook or the opinion rides in that same note; see [How a review works](../concepts/reviews.md).
- **Move a stock onto another playbook:** a stock that has become a different trade moves onto the playbook from the analyst's list that fits it now: `edit_triggers` names it, and its lines go on, priced from the chart (one the chart can't price today is left off, and the reply says so). The note says why. A playbook changes when the stock has become another kind of stock, not when it is having a bad month; the same trade with two ways in carries a second buy from another playbook beside the first; waiting to see something is a Review; facts that changed with levels that didn't are a thesis update. The Writer is for a case that needs rewriting (`what-holds.md`, imported by both trading runs). On a watch whose Review fired, the Review skill says it: when the reason names a playbook and the chart shows that setup starting, the stock moves onto it, and its buy goes on.
- **Change the catalyst date:** `set_catalyst_date`.
- **Stop watching, or watch again:** `stop_watching` drops a watched stock; `watch_again` puts a sold one back on watch.
- **Get fresh research:** `dispatch_thesis_research` sends the stock to [the Writer](writer.md), for this analyst, or for another named by its name.
- **Hand a watch to the analyst whose trade it is:** a watch whose setup is a trade on a playbook another analyst runs, and none of its own analyst's, belongs with that analyst, and so does one that isn't its own analyst's strategy but is another's, even on a playbook both trade (`what-holds.md`; PANW's Dec 3 gap was a Tech Leaders trade on a PEAD Specialist watch; on Dec 14 Tech Leaders dropped CPA, an airline, as "not this strategy's trade" without handing it over). The run sends it to that analyst's Writer by its name (`dispatch_thesis_research` with `analyst_id`), then stops its own watch (`stop_watching`), saying whose trade it is. No proposal: a watch holds no money, and every buy on it still goes through your approval switch, at the new analyst's sizing. The new analyst's own settings are the hard stops on a stock an agent sends it new: it must be on, and the stock must be in its universe; either refusal says what to do instead. A holding still moves only with your approval (`propose_move`).
- **Answer you:** your notes come first, quoted, with what it decided on each.
- **Answer a trade that waits for you:** a stock has at most one trade waiting for your approval. Its row says what it is, when and at what price it was proposed, the move since, the trigger that made it (or when it expires) and its reason. The run leaves it, withdraws it with `withdraw_trade` when it no longer wants it, or proposes the trade it wants now, which replaces it; the one that comes down says what replaced it. The same kind of trade again (a sale while a sale waits) leaves the waiting one as it is.
- **Look back once:** a stock sold in the last two weeks is either watched again with a re-entry level or let go.
- **Change nothing:** one sentence on what it checked and what would change its mind.

A stock whose Activity shows a review from this morning (a trigger run's, say) with nothing new since, no line crossed, no news, no filing, gets one line saying the run stands by that review; it isn't researched twice (expert review 5.3-3).

Each stock's row in the first message is its read: its chart, its last report, Wall Street, its thesis, its triggers and what happened since the last look. It reads a stock's company figures in full (`get_stocks`, up to ten a call) only when the decision rests on them, those stocks together before its first decision, then finishes each stock, its decision and its note, before the next. After the work list, with every stock it started finished, it scans its watches on the stock table, a line each, as each trades today and not through the playbook it was filed under. A watch leading the S&P whose buy the price has left far behind is usually forming another setup (a base, a flag, a gap that held): the table's line is its read of each, one's row pulled only to act on it, and each is moved onto the analyst's playbook that fits what it is doing now, bought now on it, or left where it is with the reason; a watch with no playbook yet that carries a Review to bring it back is waiting, not today's work, and a watch is let go only when nothing would ever make one of the analyst's playbooks fit it, as the Writer leaves one (expert review 5.3-1; Dec 9: of 20 watches that waited while their stock rose 15% or more, another playbook on the same analyst's list would have bought 4 that their own never did, `docs/plans/MISSING_PLAYBOOKS_2026-12-09.md`).

The market's one-word reading decides no buy on its own: whether the market has turned and how broad it is are in the market numbers, and each playbook's market line says what it needs (expert review 5.3-2). The market sizes nothing in code: whether a weak market makes a buy half is the run's call, from its strategy's way of sizing and the playbook (g-sizing-ways, Dec 4). Which buys a market allows is each playbook's to say, in its Needs and its rules, which the run reads once for its analyst's playbooks (the momentum flag, for one, buys a leader on the market's turn up). And idle cash with a watched stock at its buy is a decision: the run acts or says why not (gap g-style-rules-shared, Dec 3: these rules moved from the run's text to the playbooks).

## What happens next

When the model stops, its runner checks the work list: every stock the read listed as work needs an answer from this run: a note on it, a note-only review included, or a trade this run made on it. A trigger edit or other change saved with no note answers nothing (a trade it found already waiting is another run's, and answers nothing). The list is the read's own, worked out the same way from the same facts, so every stock on it is owed and nothing else is. A book longer than the read's limit never cuts the list: the limit trims only the quiet stocks, one line each. If one has no answer, the runner sends the run one message naming it with its situations, once, and the run goes back to it. The run ends with a few plain lines on what it did, which the run page shows as its last message. There is no finish tool to call (expert review 5.3-5, Dec 4: the agent ends by stopping, and the harness checks what it owes, the way the Claude Agent SDK's Stop hook does), and no summary form: the run's record is its notes, trades and trigger changes (expert review 4.5-5).

A run that ends with a stock still owed failed, and the run page names the stocks (or says it hit its step limit, when that is where it stopped). See [how a run ends](../concepts/agents.md#how-a-run-ends).

On the live account, its proposals wait in your queue. Its new levels are triggers, and from here [trigger runs](trigger-runs.md) act on them through the day.

## Tools

Everything the morning run can call, read from `lib/agent/modes.ts`.

<!-- asset: tools morning -->

<details>
<summary>Technical details</summary>

#### Schedule
`lib/inngest/functions/morning-research.ts`, cron `0 10 * * 1-5` Eastern, then each analyst's `runDaysOfWeek` (default Monday to Friday); skipped when `isTradingDay()` is false. A manual run skips both.

#### Mode
`research-run` in `lib/agent/modes.ts`: `gpt-5.4`, up to 65 steps, an 800-second limit.

#### Prompt
Its record, `MORNING_RUN` (`lib/agent/engine/agents/morning-run.ts`), whose run is about an analyst. Its instructions: one document, `morning-run.md` (its work list, its watches, its closing lines, and the market and its cash), the same on every run, which imports what holds on every trade (`@what-holds.md`), how a buy's stop is weighed (`@buying.md`), how a review ends (`@how-a-review-ends.md`) the rules (`@rules.md`: the house rules, how it writes and Reading a stock) and how a stock comes to it, as a line, a row or in full, and when to read several in one call (`@reading-stocks.md`, which the trigger run, the Portfolio Manager, the look back and chat import too). It lists no tools: each tool says what it does. The analyst it works for (its brief, and whether it may lower a floor, from your setting) opens its instructions; its room opens its first message. Its context, read for the analyst by one loader per fact (`lib/agent/context/`), in its first message after the date line: the Market and portfolio reads, its book (the `get_theses` read through the run's own tool, `context/the-book.ts`), its stocks this week (`this_week`, `context/this-week.ts`: the reports of the last 5 days from the earnings calendar and the filings of the last 7 from EDGAR), and its playbooks in full (`playbooks`, `analystPlaybooksText`), each in its one text, the same in every run (expert review 1.16-6): what it is and what a buy expects, what qualifies, how to read it, its rules, and its lines for a stock we watch and for a stock we hold, with its record on each. Its message is the schedule's kickoff, the start of the day, with the watched stocks at their buy price this morning (`morningKickoff`). The cron and the Run button send the same first message (`morningRunRequest`, `lib/agent/system-prompt.ts`); the agent engine (`buildAgentRequest`, `lib/agent/engine/build.ts`) reads the facts and builds the request, naming each part for the run's Context panel. Situation texts come from `SITUATIONS` in `lib/agent/situations.ts`, never the prompt.

#### The read
`get_theses` builds each row with `lib/agent/row-for-model.ts` at one of three sizes. A trigger's note is on the row only when someone wrote it (`writtenNote`, `lib/agent/triggers/note.ts`).

#### Close-out
The stocks a run owes are `owedStocks` (`lib/agent/work-list-check.ts`): `listsTheStock` (`lib/agent/situations.ts`) over `loadStockFacts` (`lib/agent/stock-facts.ts`), what `get_theses` lists (on the default read its `limit` applies to the quiet stocks only, so a stock in work is never cut); any `ThesisUpdate` this run answers one, except a trigger fire or a change saved with no note (`isNotelessEdit`, `lib/agent/no-note.ts`), and so does an order this run made since it started (`ordersOfRun`, `lib/proposals/run-orders.ts`: its TradeDecision rows and the run events that name an order, less the ones a trade tool marked `kept` when it found the same trade already waiting).
When the model stops on its own (not at its step limit or by the repeat guard), the runner (`morning-research.ts`, or the Run button's route) runs `checkWorkList`; with stocks owed it sends `workListMessage` as a user message and gives the loop the steps it has left (the cron's second `generateText`, call "Work list"; on the Run button a second `streamText` merged into the same reply). Then it ends the run with `endRun` (`lib/agent/run-end.ts`): complete when nothing is owed, else failed with `workListMissing`'s line naming the stocks, `step_limit` when the loop ran its last step, and `repeat_refusal` when the same call was refused three times. A check that can't run (the activity read failed) fails the run and writes `work_list_check_failed` in its log.

#### What was sent
The run page's Context shows the request the run's newest model call started with (its own, or a follow-up after it), exactly as it was sent, kept by `modelFor` (`lib/agent/model.ts`). Above the conversation the page draws the book: the one read, as the screen gets it, saved on the run as one event (`book_shown`) when the run starts, by the cron and the Run button, and sent first on a live run's stream as a data part (`saveShown`, `withShownFirst` in `lib/agent/book-card.ts`; `bookOnScreen` in `context/the-book.ts`). `AgentChat` draws it with `ThesisCardRenderer`, live and on replay; nothing about it is in the thread, so the model never sees it twice and the thread shows no call the run didn't make. The conversation then opens with its message (`openingOf`, `lib/agent/engine/engine.ts`). Runs saved before Dec 5 drew the book as a `get_theses` card inside the thread; a follow-up on one leaves that card out of what the model is sent (`historyForModel`, `lib/agent/prompt-cache.ts`). The instructions and the reads are in Context.
</details>
