# Morning runs

**Your analysts, at 10 AM.** Every run day, each analyst reads its whole book and answers the stocks that need it.

It acts on what changed, then reads down the rest of its watches and says what it did with each. Every trade it wants goes through your approval gate.

```facts
Model: gpt-5.4
Starts: Run days · 10:00 AM ET
Steps: Up to 65
Tools: 17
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
text: I proposed selling SHOP, which waits for you, raised AVGO's floor to keep most of the gain, and moved ADBE's buy under the 20-day. I left the other five watches: none has set up yet.
```

## What it does

The morning run keeps an analyst's book honest. Once a day it reads every stock the analyst holds or watches, takes one action on each stock that's in a [situation](../concepts/situations.md), then goes down the other stocks it watches and answers each one: moved to another playbook, bought, let go, or left where it is and why.

[Triggers](../concepts/triggers.md) watch prices all day, but a price can't tell you that a review came due, a gain has no floor under it, or you left a note nobody answered. The morning run catches all of that, once a day, across the whole book.

Its buys, sales, adds and trims are [proposals](../concepts/approvals.md). On the live account each one waits in your queue for a yes; on paper, approval is off by default and they go straight to the broker. Every change to a [thesis](../concepts/theses.md) lands in Activity the moment it's made.

## When it runs

At 10 AM Eastern on the analyst's run days, Monday to Friday by default: half an hour after the open, so a run reads live prices and the market's first reaction to the morning's news. Market holidays are skipped. The Run button on an analyst's page starts one on any day, and you can watch it stream in.

## What it reads

<!-- asset: context morning_run -->

Before it starts, it reads (its record's up-front calls, in this order, each through the tool's own code):
1. **Its analyst** (`get_analysts`): the analyst's brief, your strategy word for word and its rules on direction and size, with its room, how many slots are free.
2. **Its playbooks** (`get_playbooks` for the analyst), in full, as the trigger run gets them, each in the same text a run on a stock reads (what it is, what qualifies, how to read it, its rules and its lines): the run reads each watch as it trades today and picks the playbook that fits it. Each stock's own playbook is named on its row.
3. **The market** (`get_market_context`): the [market numbers](market-reviewer.md#the-market-numbers), written by code when the call is made (the S&P 500 and Nasdaq 100, the regime, the S&P since its low, the 11 sectors and how many are over their 50-day average, VIXY).
4. **The market digest** (`get_writeups` for the Market Reviewer): the latest 9:00 [digest](market-reviewer.md). Not the 8 PM [portfolio digest](portfolio-digest.md).
5. **Its book, every stock a line** (`get_stocks` for the analyst, `detail: line`): the stock table.
6. **Its stocks in a situation** (`get_stocks` for the analyst, those in a situation, at a row's depth): each with its situations and what each asks, then every field.
7. **Its trades waiting for you** (`get_trades` for the analyst, `detail: full`), each with its reason.
8. **The week's headlines on its stocks in a situation** (`get_news` for those situations, `since: 7d`, `limit: 5`): the newest five on each from the last 7 days, each with its outlet and time. Titles only: the run searches the web for a story it needs in full, and reads any other stock's news itself.
9. **The week's filings on our stocks** (`get_sec_filings`, material, the last 7 days).
10. **The week's reports on its stocks** (`get_stocks` for the analyst, those that reported in the last 5 sessions, sorted by the surprise against the estimates): what came out and nothing on what to do about it (a coming report is on the stock's line in the book, its Next report).

Then its first message: the date line, then the schedule's kickoff: the start of the day, its work list (every stock in a situation, each with why, from its own read above), the watched stocks at their buy price this morning, and every other stock it watches, by name (since Dec 31: with only the work list named, 1 of 79 other watches got an answer in nine runs). A stock can be on the second line alone: the work list reads prices, not the chart, so a buy at a moving average that an earlier look already answered isn't on it, and neither is one waiting on an event date. Not the account: the rest of the account is the [Portfolio Manager](portfolio-manager.md)'s (ER-189). Another analyst's playbooks it reads itself (`get_analysts`, `get_playbooks`), where a watch belongs when another analyst's playbook fits it and none of this analyst's does (expert review 1.16-8). The book is read before it starts so the run sees across its stocks from the start and never re-reads it. On a run started from the Run button, the page draws the book at the top of the run, the table of its stocks (held, watching, in a situation); a run started by the 10 AM cron draws its up-front calls as tool rows.

Its instructions say the book, its trades and the market are already read for it, so its first move is its work list, not a read of what it was given (expert review 5.3-7). The book gives each stock at the size today needs:

- **Every stock** is one line of the stock table, one row per thesis with the same columns whatever its status, the stocks we hold first, one fact a column in a set order: its status, the price and the day's move; Since (the day we first bought it or the watch began), the move since and the S&P over the same days; a holding's shares, what we paid a share and its gain; its triggers, its situation and any trade waiting for you; then the volume, the price against its 21-day average (a leader that runs shows on it long before the 50-day), its 50-day and its 200-day, what a flag and a base are judged on (the last leg over 3 months, how far and how many sessions it is off its 20-day high, its usual daily range, and its base or none) and the rest, and the rest of the position in its writer's words (`lib/agent/position-line.ts`: its value, its gain and its move on the day in dollars, its share of the account's value, the high since); and Triggers, each of the stock's own triggers with where its line is and how far the price is from it (the buy and the floor among them).
- **A stock in a situation** is also a row, the same row whatever the situation (its situations by name, its Activity since its analyst's last review (that review and every line since, however many of a kind), your notes from the last 45 days, and your last answer on a trade, an approval or a decline with or without words, whatever its date, the position and any proposal waiting with its reason's first sentence, the price, every trigger once, as its sentence with its id and, for a price line, its dollars today and how far the price is from it, the reason it was written on the one that put the stock here (it fired, it is true now, or its Review came due), the floor marked on its own line with what the position loses or keeps at it, the belief and the reason for its conviction by their first sentence, the whole opinion, the KPIs, the chart numbers and Wall Street's view), with that situation's instructions, once. An inherited rule that hasn't fired on a stock is said once above the rows. The fields are listed in the [Situations library](../reference/situations-library.md).
- **A stock in full** comes when a run reads it by its ticker (`get_stocks(tickers: [...])`): every trigger's reason, the whole texts, the company, the bear case and the 45 days of Activity, said once (ER-150: the raw log is no second read of it).

<!-- asset: read-demo -->

The sizes are the point. The whole book at full size is tens of thousands of tokens, re-sent on every step. Sized this way, the run's attention goes to the stocks that need it.

The analyst's brief, read first, is your strategy, word for word, and its rules on direction and size, with how many slots are free.

## What it decides

It works the list one stock at a time and gives each one [review](../concepts/reviews.md), with exactly one action. One `write_note` answers all of a stock's situations at once. It decides from what it starts with, the stock's row and its headlines, and reads the row again only for a later price; the trade tools read the live price themselves. A stock off its work list, or one whose headlines couldn't be read, has its news read before its note, and the web has a story it needs. The note leads with what happened to the stock and why, then what it means for your position ([what you read](../concepts/theses.md#what-you-read)).

- **Sell or trim:** `sell`, all or part of the holding, as a proposal; the run's note on the stock is its reason. A sale you declined or let lapse, with the price still past the line, is proposed again with today's reasons, or the note says why the analyst holds.
- **Buy or add:** `place_trade` or `add`. A buy is the analyst's trade size, full or half as the run picks (its note says why when it is half), never over the most in one stock; an add is half the trade size. The run names no dollars, and long or short comes from the stock's research. The reply starts with the position (shares, dollars, its share of the account, the floor and who set it) and, for an add, what the whole holding becomes. With your Buys need a playbook switch on, a buy on a stock with no playbook is refused until the Writer picks one. When the reply says the chart's line is deeper than the widest stop, or that a normal day can reach the stop, the run decides again, from its instructions (`buying.md`): wait for a closer price or a calmer range, pass, buy half, or keep the buy and say why. A buy waiting for approval is withdrawn first (`withdraw_trade`), then proposed again at half; one already sent, because buys need no approval, is trimmed to half with `sell` or kept with its reason.
- **Judge whether a buy is one:** a buy at its line, or one already waiting for you, is read against each line of what qualifies a buy on its playbook, then the price, then the order, in the trigger run's words (`is-it-a-buy.md`, through `buying.md`).
- **Take back a buy or pass on one, and change its trigger:** when the run withdraws a waiting buy, or passes on one that fired, for a reason that will still hold when it fires next, it changes that trigger in the same run (`edit_triggers`, from `buying.md`): the sign it waits for goes in (the close, the volume, the report behind it), or the buy comes off and a review brings it back. A buy whose words mean a close says "only on the close". Left as it was, the same buy fired again within the hour (AAON, Dec 11). A buy the owner declined comes back when something new makes it worth another look, its note opening with what changed since his no; a buy is never called bought before it fills (runs wrote "Bought" for buys still waiting, Dec 10).
- **Redraw the triggers:** `edit_triggers`, one trigger at a time, by id, and the playbook they come from, each price a chart key or a line; the reply shows each of the stock's triggers against the price. It can raise a floor; whether it can lower one is your "Agents can only tighten a stop or a Stop watching line" setting (Settings → Triggers, on by default), and the reply says when it refused.
- **End its review with a verdict:** every `write_note` carries one (stronger, unchanged, weaker or broken), and a change to conviction, outlook or the opinion rides in that same note; see [How a review works](../concepts/reviews.md).
- **Move a stock onto another playbook:** a stock that has become a different trade moves onto the playbook from the analyst's list that fits it now: `edit_triggers` names it, and its lines go on, priced from the chart (one the chart can't price today is left off, and the reply says so). The note says why. A playbook changes when the stock has become another kind of stock, not when it is having a bad month; the same trade with two ways in carries a second buy from another playbook beside the first; waiting to see something is a Review; facts that changed with levels that didn't are a thesis update. The Writer is for a case that needs rewriting (`what-holds.md`, imported by both trading runs). On a watch whose Review fired, the Review skill says it: when the reason names a playbook and the chart shows that setup starting, the stock moves onto it, and its buy goes on.
- **Change the catalyst date:** `set_catalyst_date`.
- **Stop watching, or watch again:** `stop_watching` drops a watched stock; `watch_again` puts a sold one back on watch.
- **Get fresh research:** `dispatch_thesis_research` sends the stock to [the Writer](writer.md), for this analyst, or for another named by its name.
- **Hand a watch to the analyst whose trade it is:** a watch whose setup is a trade on a playbook another analyst runs, and none of its own analyst's, belongs with that analyst, and so does one that isn't its own analyst's strategy but is another's, even on a playbook both trade (`what-holds.md`; PANW's Dec 3 gap was a Tech Leaders trade on a PEAD Specialist watch; on Dec 14 Tech Leaders dropped CPA, an airline, as "not this strategy's trade" without handing it over). The run sends it to that analyst's Writer by its name (`dispatch_thesis_research` with `analyst_id`), then stops its own watch (`stop_watching`), saying whose trade it is. No proposal: a watch holds no money, and every buy on it still goes through your approval switch, at the new analyst's sizing. The new analyst's own settings are the hard stops on a stock an agent sends it new: it must be on, and the stock must be in its universe; either refusal says what to do instead. A holding still moves only with your approval (`propose_move`).
- **Answer you:** your notes come first, quoted, with what it decided on each.
- **Answer a trade that waits for you:** a stock has at most one trade waiting for your approval. Its line in the run's trades (`get_trades`, read before the first message) says what it is, when and at what price it was proposed, until when it waits, the move since and its reason. It is the analyst's call already made, like a trigger: the run leaves it unless something its reason didn't weigh came since it was proposed, or it breaks the analyst's strategy or its playbook. Then it withdraws it with `withdraw_trade`, or proposes the trade it wants now, which replaces it; the one that comes down says what replaced it. On the same facts the call stands: on Dec 16 PEAD's morning run took back an ORCL buy proposed 30 minutes earlier, at the same price, for two reasons the buy's own reason had weighed, when all it had seen of the buy was its share count. A waiting buy is the order its trigger already placed: the price is past that trigger's line because it fired there, so the run judges the buy from the price it was proposed at and what came since, never from how far the price is over the line (`buying.md`). On Dec 18 PEAD took back WOR and ORCL, each proposed the day before and within 1% of that price, saying the news "adds nothing that changes those calls", to clear "the same standing order" off lines the price was 5% and 8% over. The same kind of trade again (a sale while a sale waits) leaves the waiting one as it is.
- **Look back once:** a stock sold in the last two weeks is either watched again with a re-entry level or let go.
- **Change nothing:** one sentence on what it checked and what would change its mind.

A stock an analyst already reviewed today (a trigger run's 10:00 review, say) isn't on its list unless something happened since: a trigger fired, or you declined a sale. It isn't reviewed twice, and what still holds is back the next morning ([situations](../concepts/situations.md)).

Each stock's row in its up-front read is its read: its thesis, its triggers and what happened since the last look. It reads a stock's company figures in full (`get_stocks`, up to ten a call) only when the decision rests on them, those stocks together before its first decision, then finishes each stock, its decision and its note, before the next. After the work list, with every stock it started finished, it scans its watches on the stock table, a line each, as each trades today and not through the playbook it was filed under. A watch leading the S&P whose buy the price has left far behind is usually forming another setup (a base, a flag, a gap that held): the table's line is its read of each, one pulled in full only to act on it, and each is moved onto the analyst's playbook that fits what it is doing now, bought now on it, or left where it is. Every watch is answered: one it changes gets a note, one it leaves gets its reason in the closing lines, so a stock's Activity isn't filled with "nothing new". A watch is let go only when nothing would ever make one of the analyst's playbooks fit it, as the Writer leaves one (expert review 5.3-1; Dec 9: of 20 watches that waited while their stock rose 15% or more, another playbook on the same analyst's list would have bought 4 that their own never did, `docs/plans/MISSING_PLAYBOOKS_2026-12-09.md`).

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
Its record, `MORNING_RUN` (`lib/agent/engine/agents/morning-run.ts`), whose run is about an analyst. Its instructions: one document, `morning-run.md` (its work list, its watches, its closing lines, and the market), the same on every run, which imports what holds on every trade (`@what-holds.md`), how a buy's stop is weighed (`@buying.md`), how a review ends (`@how-a-review-ends.md`) the rules (`@rules.md`: the house rules, how it writes and Reading a stock) and how a stock comes to it, as a line, a row or in full, and when to read several in one call (`@reading-stocks.md`, which the trigger run, the Portfolio Manager, the look back and chat import too). It lists no tools: each tool says what it does. Nothing is added to its instructions. Its up-front calls (its record's `calls`, made for the analyst through the run's own tools by `makeCalls`, `lib/agent/engine/calls.ts`): `get_analysts`, `get_playbooks`, `get_market_context`, `get_writeups`, two `get_stocks` reads of its book (every stock a line, then its stocks in a situation at a row's depth, `BOOK_READ`), `get_trades`, `get_news` on the stocks in a situation (the same situations as `BOOK_READ`, found by `get_stocks`' own read), `get_sec_filings`, and a `get_stocks` read of the week's reports. Its message is the schedule's kickoff, the start of the day, with its work list, read from its own `BOOK_READ` reply (`workListOf`, `lib/agent/system-prompt.ts`), and the watched stocks at their buy price this morning (`morningKickoff`). The cron and the Run button send the same request (`morningRunRequest`, `lib/agent/system-prompt.ts`); the agent engine (`buildAgentRequest`, `lib/agent/engine/build.ts`) makes the calls and builds the request. Situation texts come from `SITUATIONS` in `lib/agent/situations.ts`, never the prompt.

#### The read
`get_stocks` builds each row with `lib/agent/row-for-model.ts` at one of three sizes. A trigger's note is on the row only when someone wrote it (`writtenNote`, `lib/agent/triggers/note.ts`).

#### Close-out
The stocks a run owes are `owedStocks` (`lib/agent/work-list-check.ts`): `listsTheStock` (`lib/agent/situations.ts`) over `loadStockFacts` (`lib/agent/stock-facts.ts`), what `get_stocks` lists (on the default read its `limit` applies to the quiet stocks only, so a stock in work is never cut); any `ThesisUpdate` this run answers one, except a trigger fire or a change saved with no note (`isNotelessEdit`, `lib/agent/no-note.ts`), and so does an order this run made since it started (`ordersOfRun`, `lib/proposals/run-orders.ts`: the orders whose `runId` is this run's; a trade tool that found the same trade already waiting made none).
When the model stops on its own (not at its step limit or by the repeat guard), the runner (`morning-research.ts`, or the Run button's route) runs `checkWorkList`; with stocks owed it sends `workListMessage` as a user message and gives the loop the steps it has left (the cron's second `generateText`, call "Work list"; on the Run button a second `streamText` merged into the same reply). Then it ends the run with `endRun` (`lib/agent/run-end.ts`): complete when nothing is owed, else failed with `workListMissing`'s line naming the stocks, `step_limit` when the loop ran its last step, and `repeat_refusal` when the same call was refused three times. A check that can't run (the activity read failed) fails the run and writes `work_list_check_failed` in its log.

#### What was sent
The run page's Context shows the request the run's newest model call started with (its own, or a follow-up after it), exactly as it was sent, kept by `modelFor` (`lib/agent/model.ts`). A run from the 10 AM cron opens its thread with its up-front calls as tool rows (`callsThread`, `lib/agent/engine/calls.ts`). A live run from the Run button has no up-front calls in its live thread, so the page draws the book above the conversation from its two `get_stocks` reads, saved on the run as one event when the run starts and sent first on the stream as a data part (`shownBook`, `saveShown`, `withShownFirst` in `lib/agent/book-card.ts`, from `app/api/agent/[mode]/route.ts`). `AgentChat` draws it with `ThesisCardRenderer`, live and on replay; it is display only, the model reads the same reads as its up-front calls. The conversation then opens with its message (`openingOf`, `lib/agent/engine/engine.ts`). Runs saved before Dec 5 drew the book as a `get_stocks` card inside the thread; a follow-up on one leaves that card out of what the model is sent (`historyForModel`, `lib/agent/prompt-cache.ts`). The instructions and the reads are in Context.
</details>
