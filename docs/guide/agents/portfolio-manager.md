# Portfolio Manager

**The one agent that reviews at the whole account at once.** Each stock has its own analyst, who decides whether it is worth owning. The Portfolio Manager decides whether it is the best use of the account's money. Once a week, on Thursday, and when the S&P moves 2% in a day or turns up after a fall, it reads the table of every stock you hold and watch: the stocks acting best first (near their 52-week high, ahead of the S&P over the month), and for each one we only watch, why we don't own it; then the holdings acting worst; then the industries the account is missing; then the trades waiting for you, which it ranks. It gets the thesis on the few it is weighing a trade on and leaves a write-up, notes on the stocks where its view should change what you or the analyst does next, and any proposals for you.

It also runs, on any day, when one of the account's market triggers fires: "Run the Portfolio Manager if the S&P is down 2% on the day", the same for up 2%, and on the S&P's turn up after a fall of 8% or more (Settings → Triggers).

Every trade it makes goes through your approval switch, like any run's: with it on, it waits for you. It never rewrites a stock's case or its conviction, and it names no dollars: a buy is its analyst's trade size, full or half as it picks, and code computes the amount.

```facts
Model: gpt-5.4
Starts: Thu · 10:30 AM ET
Steps: up to 40
Tools: theses by ticker, any stock, web search, filings, a note, the trades, a withdrawal, a move, a research request
Saves: a write-up, notes on stocks, proposals (trades and moves), research requests
```

## When the market starts it

The account has three triggers of its own, on the market, set in Settings → Triggers: each one's percent, and a switch that turns it off (removed) or back on (as it started). Two are on the day's move: "Run the Portfolio Manager if the S&P is down 2% on the day" and "Run the Portfolio Manager if the S&P is up 2% on the day". A broad fall moves every holding at once; a broad rise sets off buys on several stocks at once. Either way the whole account gets a review the same day. The S&P is read by SPY against yesterday's close, on the same 5-minute check as every trigger, and never on a quote older than 15 minutes. When one fires, the Portfolio Manager runs once for the account, the same run as a scheduled one, with one more line in its first message: the S&P's move today and the trigger that fired.

The third is the turn: "Run the Portfolio Manager if the S&P closes back over its 20-day average for the first time after closing 8% or more under its high" (expert review 1.10-5, Dec 4). Traders buy the turn, not the fall. On ten years of SPY it came 11 times from 2017, the latest Dec 1 2026; 60 days later the S&P was higher 7 of 10 times, by 6.6% on average. It is read only on the 4:20 PM close, comes once per fall (a fall ends when the S&P closes back within 2% of its high), and its run is where the account decides how much to put back to work. The turn is true on that one close: if the close check doesn't run that day, or can't read two years of the S&P's closes, that fall's turn is lost and nothing wakes it later.

- **Two triggers, not one "either way".** Like every trigger, each fires when it becomes true, and not again until a 4:20 PM close finds it false. Kept apart, a sharp rise the day after a fall that closed down 2% still fires. After a day that closes down 2% or more, the fall stays quiet until a day closes better than that; the rise works the same way.
- **Up to two runs a day.** The fall and the rise can't both fire on one day (that takes the S&P 2% down and 2% up against the same prior close), but a day up 2% that is also the turn runs it twice: the rise during the day, the turn at the close.
- **On a Thursday** they fire all the same. After 10:30 the move is news since the morning's run. Before 10:30 both runs happen, one after the other, and the second reads the first's write-up.
- **No stock inherits them.** They are the account's, not rules for every stock: a move in the market starts one run, not one per stock.

## What it's given

<!-- asset: context portfolio_manager -->

- **Its instructions:** one document, `portfolio-manager.md`: its job, then what it imports (how a buy's stop is weighed when it doesn't fit, the house rules and how it writes).
- **What it reads before it starts** (its record's up-front calls, `lib/agent/engine/calls.ts`, in this order):
  1. **The analysts** (`get_analysts`), a line each: its name and id, on or paused and its book, what it is for, the stocks it may cover, its positions against its limit, trade size, most in one stock, its playbooks by name; every analyst of this book, paper or live, that is on, and a paused one that still has stocks in it. The same lines the chat across the whole account gets.
  2. **The market** (`get_market_context`, in full): the market numbers, then the industries against the S&P, the funds board (from `lib/market-data/funds-board.ts`, expert review 1.14-10), under the same heading: each industry fund in the [GICS table](../architecture.md), ranked by its 3-month return minus the S&P's from the 6:30 chart snapshot, each named by its GICS industry. The sector funds' 3-month numbers are the market numbers' line and a stock's industry is on its line in the stock table, so the board repeats neither (Hindsight Issues ER-150: a fact is sent once a run). Review 1.9d measured group strength: the strongest fifth beat the average stock over 1 to 3 months, and reversed at sharp turns. About 1,000 characters on Dec 10, 2026 (1,850 with the sector funds and our stocks under each).
  3. **The 9:00 market digest** (`get_writeups` for the Market Reviewer); not the 8 PM portfolio digest, so its view of the proposals waiting for you is its own.
  4. **Its own last write-up** (`get_writeups` for the Portfolio Manager), with the day it was written, so it remembers what it was weighing. The look back's, which says what Friday's review found, it reads with `get_writeups` as its instructions ask.
  5. **The account** (`get_positions()`), which opens with the [portfolio snapshot](portfolio-digest.md#the-portfolio-snapshot) (the holdings by GICS sector and industry, each with its stocks and its share of the account) and then our record of sold stocks.
  6. **The stock table** (`get_stocks`, a line each): every stock you hold and watch, one row per thesis with the same columns whatever its status, the held ones first: its status, analyst, situation, playbook, price, the day's move and volume, the 5-day move, where it sits against the S&P and its 50-day average, how far it is off its 52-week high, outlook, conviction and the next report ("not available" when the stock's calendar couldn't be read, which is not the same as nothing scheduled; g-pm-report-dates-flicker); a holding's position in the words its row says it (the shares, what we paid, the price and the move, what it is worth, the gain and the day's move in dollars, its share of the account, when it was bought and the high since); Since, the move since we first bought it or since the watch began, against the S&P; and Triggers, each of the stock's own triggers, the floor and the buy among them, with how far the price is from it.
  7. **The trades waiting for you** (`get_trades(detail: full)`), each with its reason. A waiting trade reads the same everywhere, as its `get_trades` line (`proposalLine`): when and at what price it was proposed, until when it waits, and when it was proposed before, how many times since the first, that one's price and the move since (a sale counts the sales proposed since the holding's last buy; a buy, its analyst's buys since the stock's last fill).
- **Its first message:** the date line. The schedule writes it no message; a market trigger writes it one line.

It is given nothing in a format of its own. The stock table is the one an analyst's morning run gets for its own stocks, here for the whole account, and the run page shows the same rows.

## What it asks for

It asks `get_stocks` for the stocks it weighs by ticker, together in one call, the tool every agent uses, with the same schema, and gets each as a row, as every agent does, the same for a holding and a watch: its situations by name, its Activity since the last look, the position and any proposal waiting, the price, every trigger with its id, the belief, the opinion and the conviction's reason by their first sentence, the KPIs, the chart numbers and Wall Street's view. In full (`detail: "full"`) it adds the company, the bull and bear cases, every trigger's reason and the 45 days of Activity. It can read the theses passed on or retired too (`status`), a line each of the same stock table: its Status says how it ended and why, its Since the move since that day's close against the S&P, and a sold one's Position what the sale made. The fields are listed in the [Situations library](../reference/situations-library.md).

It can read any US stock (`get_stocks`, the read the discovery agents use), a row each in the same columns as our stocks' rows with our status on each: the screen by its numbers, and by GICS sector, industry group or industry, each the stock's saved place, or up to ten by name in full. The reply says how many stocks matched, how many matched every other filter but have no industry yet, and what it left out: a match on its exclude list, by name.

It may read any stock you own or watch in full. Its filings search covers every stock the account holds and watches (expert review 5.7-8: it has no analyst, and the search was looking for one analyst's stocks). The Market Reviewer reads the news each morning, and its notes are in the digest and on each stock. On a stock it is weighing a trade on, or one whose news the digest doesn't cover, it checks the news and the filings itself, with the model's own web search. A thesis that reviews out of date goes to research.

## The order it reads in

1. **The stocks acting best**: near their 52-week high and ahead of the S&P over the month. For each one we only watch, it says why we don't own it: a buy now on its playbook, a buy line its analyst should re-aim because the stock ran away from it (a note on the stock naming the playbook that fits what it is doing now, for the analyst's run that next sees it), or a pass with the reason. Then the holdings acting worst: would we buy each one today, and if not, what holds it? A weak price alone is never a sale. Strong investors own the leaders, and at a turn they buy the stocks that held up through the fall (expert review 5.7-1).
2. **The market**: how much to own, from the market lines (how far the S&P has come off its low and on what volume, whether it has closed back over its 20-day, how many sector funds are over their 50-day). The market line itself says its one word turns weeks after the market does (5.7-3).
3. **What the account is missing**: from the sectors and industry funds against the S&P in its market read, the leading ones where we hold and watch nothing, and the stock in each it would start with; a leader we already watch counts first (5.7-4). `get_stocks`, filtered by industry, finds the strongest stocks in a group we don't cover, and the look back's last write-up names what the desk missed the week before and the stocks to act on now (the tools plan, PR 7).
4. **The queue**: every trade waiting for you, ranked against all of the above. Two buys of one stock are one buy, whichever analysts asked; a waiting sale its own analyst no longer backs is one to decline (5.7-2). It approves and declines none of them: you do. A waiting trade it would not make today it may take back itself (`withdraw_trade`, the tool the morning and trigger runs have), with its note on the stock saying why; when two analysts' trades wait on one stock it names whose (5.7-7). You see the withdrawal and its note in the stock's Activity, "the Portfolio Manager withdrew it". On every trade still waiting it writes a note on that stock: approve or decline, and why, against the rest of the queue. That note is its review in the stock's Activity, titled "Reviewed by the Portfolio Manager", where you read it and the stock's analyst reads it on its next review ("Review by the Portfolio Manager"); its write-up keeps the ranking (gap g-pm-on-the-card, your call on Dec 5: its view of a stock is stored on the stock, not only in its run).

## The question it asks

For each stock it weighs: would we buy it today, at today's price, knowing what we know now? What we paid is not part of the answer. A stock's outlook and conviction are its analyst's rating; only a holding's outlook comes with its reason in its up-front reads, and the rest come with the thesis.

## What it may propose

It acts on the money: a buy, a sale, a trim or an add on any stock in the book, as many as the account needs (each analyst's trade size, its most in one stock, its stocks held at once, the cash and your approval are its limits, as for every agent). The case, the buy line and the triggers are the analyst's: it changes them only by sending the stock to research. Each trade needs one of four reasons, and its note names which:

1. **Too big for how sure we are:** one stock, or several that rise and fall together. A trim.
2. **We wouldn't buy it today**, and it can say what changed in the business or the case. A sale. A lower price alone is never the reason.
3. **Something else is a better use of the money.** A buy, or a sale and a buy.
4. **News or a move today changes the case.**

Its note on the stock, written before or after the trade call, is the reason you read on the proposal (expert review 4.5-3).

When a buy's stop doesn't fit (the chart's line deeper than the analyst's widest stop, or a normal day bigger than the stop's room), it weighs it as the morning and trigger runs do, in their own words (`stop-doesnt-fit.md`, ER-208): wait for a closer price, pass, buy half, or buy anyway with its reason. The rest of their buying text is not its: what to do with a buy already proposed or sent, and a buy taken back changing its trigger (it changes no trigger).

## Its rules

- Selling one stock to buy another is two proposals. You may approve one and not the other.
- A trade you declined, or let lapse, is not proposed again until something new has happened.
- Where you have written that you are holding a stock, it ranks the stock honestly and proposes no sale.
- A case that reviews wrong goes to research (the [Writer](writer.md)); it does not rewrite the case. The research is for the analyst whose thesis it is; on a stock two analysts hold or watch, the request names which one, or is refused with both listed.
- A holding on a playbook it no longer fits gets a note on the stock naming the playbook it would put it on and why; the analyst's run that next sees the stock decides. A holding that belongs with another analyst is a move: `propose_move`, a proposal you answer like a trade ([Approvals](../concepts/approvals.md)).
- It writes a note on every stock with a trade waiting (above), and on any other stock when its view should change what you or the analyst does next: a watch that ran without us, a buy line to re-aim. Everything else stays in its write-up (5.7-6).
- It may start a watch on a stock no analyst holds or watches: the leader of a missing industry, or a really good opportunity in its judgment. It looks the stock up, then sends it to research for the analyst whose seat fits it and who has room, named in the request. The Writer researches it and may pass, as on any stock sent to it. The new stock's first Activity line is the Portfolio Manager's brief: that it sent it, and why.
- Its note on a stock is not the analyst's review: the stock's review clock keeps counting.
- **On a day the whole market flushes, it doesn't push to clear the book.** The low is the worst price to sell at: its write-up names what it would sell on the first bounce and what it would buy on the turn. A holding whose own floor fired is still its analyst's sale. Every style agrees: O'Neil is out before the flush, Weinstein sells the rally back, an owner holds (expert review 0.4).
- Doing nothing is a normal result.

## What its tools hold it to

One budget, and nothing on what it decides (expert review 5.7-9: no number in code above your settings; the cap of 8 watched stocks a run was deleted on your call, ER-127):

- **Three new stocks a run** sent to research. A fourth is refused, and goes in its write-up under what the account needs.

And:

- **It changes no trigger.** A stock's triggers are its analyst's; its save is a note, with no status or conviction.

The rest of its rules above are instructions in its job text.

## Its write-up

Its last reply, kept on the run: you read it on the home page, and its next run and the Friday look back read it. About 3,000 characters, a line per item; the full argument for a trade is its note on the stock (Hindsight Issues T-80, Dec 2026: before, its write-ups ran about 5,300 characters, up to 8,000). Under these headings: the queue (every trade waiting for you, in the order it would approve them, a line each: approve or not, with a clause of why), where the money is (the sectors and industries the money is in and their shares, from the snapshot; which stocks in different sectors it thinks will move together, and why, in its own words; how much of the account it would have in stocks, and the most it would keep in one sector: expert review 1.14-6, in the facts' words since F1-12), the ranking (what it would most want to own today down to what it would least, holdings and the best watches together, a clause of why each; a leader we only watch says why we don't own it, and a holding acting worst what holds it: the stocks acting best had a heading of their own until T-80), what it did (a line each), open questions for its next run, and what the account needs (the sectors and industries leading where we have nobody, the stock it would start each with, and what there is too much of).

<details>
<summary>Technical details</summary>

#### Runs as
Its line in the schedule (`SCHEDULE`, `lib/agent/engine/schedule.ts`): 10:30 AM ET, Thursday, one run per traded book (Tuesday and Thursday until Dec 4, 2026: the owner's call, 5.7-11, since its job is a look back over the last week or two, not a daily read), not on a market holiday. The one scheduler (`agent-scheduler`, `lib/inngest/functions/agent-scheduler.ts`) runs it through the runner, mode `PORTFOLIO_MANAGER`.

#### The market triggers
Stored on `Account.marketTriggers`, in the trigger shape, each with its fire state on it; a stock's triggers are read from `Account.triggers` only. Its measure is `market` (`lib/agent/triggers/condition/measures/market.ts`) and its action `RUN_PORTFOLIO_MANAGER`; no Add trigger menu and no agent's tool offers either, and a save of either on a stock is refused (`actionProblem`, `addProblem`). The trigger check reads it after the stocks on each pass (`checkMarketTriggers`, `lib/agent/triggers/market.ts`, with `shouldFire`), and a fire sends `app/market.trigger.fired`. The scheduler takes that event and runs the Portfolio Manager for each traded book of the account, with the fire's line as its message; the scheduler runs one function at a time, so this run and a scheduled one never overlap. Settings → Triggers writes them through the account rules' write path, at their own level (`MARKET` in `lib/actions/level-triggers.ts`, `/api/levels/market/:accountId/triggers`; `components/settings/MarketTriggersSetting.tsx`): a new percent keeps the trigger and clears its fire state, so it fires when it is next true; off removes it; on puts it back from `MARKET_TRIGGER_DEFAULTS` (`lib/agent/triggers/market-defaults.ts`, the column's default); a trigger that doesn't read the S&P and run the Portfolio Manager is refused (`marketTriggerProblem`). The migration that added the column wrote the two rules on every account; the turn (`market_turn`, `lib/agent/triggers/market-turn.ts`) was added to every account by its own migration (`20261205000000_market_turn_trigger`), and the close pass fires it from two years of SPY's daily closes (`getDailyBars`). The run takes no messages afterwards (`READ_ONLY_RUN_MODES`, `lib/runs/modes.ts`).

#### The run
`runPortfolioManager` (`lib/agent/portfolio-manager/run.ts`) runs its record, `PORTFOLIO_MANAGER` (`lib/agent/engine/agents/portfolio-manager.ts`), through the agent runner (`runAgent`, `lib/agent/engine/run.ts`, `docs/plans/AGENT_ENGINE.md`), which builds its request with the agent engine (`buildAgentRequest`, `lib/agent/engine/build.ts`) and makes the call with the record's model, step limit (40) and time limit (770 seconds). The record holds its job text (with how a buy's stop is weighed, `stop-doesnt-fit.md`, the house rules and how you write), its up-front calls (`get_analysts`, a line each; `get_market_context` in full; `get_writeups` for the market digest and for its own last write-up; `get_positions`; `get_stocks` at a line's depth; `get_trades` in full; no portfolio digest), and its tools: `get_stocks`, `get_writeups`, `web_search`, `get_sec_filings`, `write_note`, `place_trade`, `add`, `sell`, `withdraw_trade`, `dispatch_thesis_research`, `propose_move`. Its run keeps the request as it was sent, which the run page's Context panel shows. Its job runs it as a saved run (`runAgentAsRun`, the same file): the runner opens the run, runs it, and saves its thread (it has no message, so the run page opens with its up-front calls as tool rows, the last write-up among them, then its reply), its token use, its notes on its proposals, its write-up (its reply: its record names its `writeup`, `lib/agent/writeups.ts`) and its status, COMPLETE or FAILED only while the run is still RUNNING. The Agents page (`/agents`, its Agents tab) shows the record.

#### Its theses, its limits and its save
`get_stocks` on its run is the one tool every agent has, one schema; each row is the one row every agent gets (`ROW_FIELDS`, `lib/agent/row-for-model.ts`). The limits are `lib/agent/portfolio-manager/limits.ts`, on a run whose record's subject is the account (`isAccountRun`): it reads any stock, held or watched, as every agent does (the 8-watch cap, `WATCHES_A_RUN`, deleted Dec 10, 2026, ER-127). Nothing wraps its trade or note tools: no proposal count, and a note may go on any stock. `get_sec_filings` on its run is given the whole book as its coverage (`accountCoverage`, `lib/agent/portfolio-manager/run.ts`), from the one read of the account's stocks every whole-book read uses (`accountStocks`, `lib/agent/account-stocks.ts`). `NEW_STOCKS_A_RUN` is the three new stocks a run (ER-129): `dispatch_thesis_research` on its run takes the analyst by name for a stock no analyst holds or watches (an analyst of this book that is on), asks `newStockRefusal` first, and sends the brief with the request (`sentBrief`); the Writer's save writes it as the new thesis's first Activity line, under the Portfolio Manager's run. The analyst must be on and the stock inside its universe (`newStockStop`), or the send is refused naming the setting. Its trades pass the same approval check as every run's, the account's switches (`approvalRequired`, `lib/proposals/maybe-await-approval.ts`; until Dec 4, 2026 a flag made them wait whatever the switches said, removed on the owner's call, 5.7-10). `write_note` on its run takes the stock's ticker and the note, and the analyst's name when two analysts have the stock, on any stock. `withdraw_trade` on its run takes any analyst's waiting trade, since it has no analyst: with trades of more than one analyst waiting on the stock it takes the analyst's name or is refused with each listed, and its reply names that trade's thesis so the note goes on it (`lib/agent/tools/withdraw-trade.ts`; the order's `withdrawnReason` is `WITHDRAWN_BY_MANAGER`, `lib/proposals/one-card.ts`). It has no `edit_triggers`: it changes no trigger.

#### Acting for the stock's analyst
It has no analyst of its own. Each write acts for the stock's own analyst, under that analyst's sizes and limits, the way the unpinned chat does (`accountWide`, `lib/agent/analyst-scope.ts`). Unlike the chat it has none of the owner's powers: no size field, no reason field, no lowering a floor.

#### The write-up
Its reply, kept by the agent runner as a `RunEvent` of type `writeup` on the run (`saveWriteup`, `lib/agent/writeups.ts`), as every agent's write-up is (the look back's, the market digest, the 8 PM digest). Its own next run reads the newest before it starts (`get_writeups` for the Portfolio Manager, over `newestWriteups`); the look back and the chat read it, or older ones, with `get_writeups`. You read it on the home page, in the digest card's dialog.

#### Trying it with nothing saved
`npx tsx --env-file=.env.local scripts/portfolio-manager-dry-run.ts LIVE` reads the real book, searches the web and reads filings for real, and prints every write instead of making it, with the size of each request. `--inputs-only` prints its instructions, its first message and its tools, and calls no model.

</details>
