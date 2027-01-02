# The look back

**The desk's weekly review of what it has.** Each Friday after the close it goes over each stock you hold, watch, passed on or dropped, and each trade proposed and how you answered it. It starts with what to act on now: the holdings past their floor with no sale waiting, the watched stocks that ran with no buy, and the proposals that run out by the next close. Then it grades the decisions made four weeks earlier, now that they have had time to play out: whose call it was, what it made or cost, and why it came out as it did. Last, it writes the week by analyst and by playbook. It never trades, changes no trigger and suggests no change to an analyst, a playbook or how the money is split: what it finds goes in a note on a stock and in its write-up.

```facts
Model: gpt-5.4
Starts: Fri · 5:00 PM ET
Steps: up to 40
Tools: the trades (proposed and answered, a line each or the totals), the account and the positions sold, any stock, the write-ups, each analyst's settings, the playbooks, a note
Saves: a write-up, notes on stocks
```

## When it runs

Fridays at 5:00 PM ET, one run per traded book, not on a market holiday. The schedule writes it no message: the date line is its start. Friday after the close is when the week is whole and the next one hasn't started. The Portfolio Manager runs Thursday; the look back reads its own last write-up before it starts, and the Portfolio Manager's with `get_writeups` when it wants it.

## What it's given

<!-- asset: context look_back -->

- **Its instructions:** one document, `look-back.md`: its job, then the rules it imports (the house rules and how it writes).
- **What it reads before it starts** (its record's up-front calls, in this order):
  1. **The analysts** (`get_analysts`): every analyst in the book, a line each with the stocks it may cover, its room, sizes and playbooks (the lines the Portfolio Manager gets).
  2. **The market's numbers** (`get_market_context`): the S&P 500 and the Nasdaq 100, the market's reading and the sector funds. Not the industries against the S&P: what the market rewards that we don't cover isn't its part of the review.
  3. **Its own last write-up** (`get_writeups` for the look back), with the day it was written. The Portfolio Manager's, and older ones of any agent's, are `get_writeups`' to read when it wants them.
  4. **The desk review's last write-up** (`get_writeups` for the desk review): the month's look at how the desk is set up and the changes it suggested. A change you made is named on the line for its analyst or playbook, with what the decisions since it have done, so the [desk review](desk-review.md) can follow it up on the look back's weeks.
  5. **The stock table** (`get_stocks`, a line each): every stock you hold and watch with its analyst, playbook, price, its moves against the S&P, a watch's buy line and the move since the watch began.
- **Its first message:** the date line. The schedule writes it no message. The account is `get_positions`' to read when it needs it.

## What it reads for itself

- The trades proposed and how each was answered (`get_trades`, by stage, side, stock, analyst, playbook and dates: `since`, `until`), one line each: the stock, the side and shares, the analyst, the date and price proposed (on one proposed before Nov 14, the last close before it, said so), your answer and when (while it waits, the close it waits until), a fill's price, the price now, the move since (from the fill once filled) and the S&P over the same days, what your answer made or lost in dollars on its shares, and its id; a move to another analyst has no price, so its line has none. 50 lines a read, with how many more and how to narrow; `detail: full` adds each one's reason and how it ended. Or the totals by analyst, by playbook or by your answer (`group`), up to 500 trades a read: how many trades, how many at each answer, and what the answers made and lost at the price now. Its instructions have it read the week four weeks back, every stage (`stage` all, `since` and `until` that week's Monday and Friday), then the same read's totals by analyst and by playbook. The dates read when it was proposed; a cancel order is no proposal and isn't listed.
- The account and our record (`get_positions`): the portfolio snapshot, then each position we sold: its result, the gain in multiples of the risk and how much it gave back from its high, with the S&P over the same days; one row each or the totals by analyst or by playbook (how many won, made or lost), between any two dates.
- A stock's thesis and its Activity, by ticker (`get_stocks`), a row each as every agent reads a stock by name, in full when it asks: what each look said, the triggers, the position, any proposal waiting. Any stock we own or watch. The theses passed on or retired (`status`, `since`), newest ended first, a line each of the same stock table: its Status says how it ended and why, its Since the move since that day's close against the S&P, and a sold one's Position what the sale made.
- Any stock (`get_stocks`), by name or by its numbers, a row each in the same columns as our stocks' rows, with our status on each.
- An analyst in full, with its strategy, settings and Triggers-tab rules (`get_analysts`, detail full; the analysts, a line each, are read before it starts), a playbook in full (`get_playbooks`), and the Portfolio Manager's write-ups and its own older ones (`get_writeups`).

## How it judges

- **A decision is graded on what was known that day,** not on how it turned out: a sound buy can lose and a careless one can win. It reads the reason given that day: a proposal's own, and for a stock dropped or passed on, the stock's notes, since its line in the table doesn't say why. A stock dropped because it was being bought is not a miss because it rose.
- **It says whose call it was.** The analyst proposed it, or a sell line set earlier fired and the analyst wrote what it thought of it. When the analyst wrote that the reason to own the stock still held, what is judged is where the line sat, not the analyst. Your answer, a decline or none at all included, is your choice: it says what it made or cost, never as a fault of the desk's.
- **It says why it came out as it did.** Part of trading (a sound buy, sold where the buy said it was wrong), or preventable, and then what the desk lacked: a fact, or a way of thinking about the facts it had. A gain gets the same question: one that came from the reason given is worth repeating, one that came from luck is not.
- **What we didn't do counts as much as what we did:** a declined sale that kept falling, a buy left to run out that ran, a sale that came too late, a buy never made. None of them shows among the positions sold.
- **Every move is measured against the S&P over the same days,** from the same minute: a trade that filled at 3:31 PM is set against the S&P from 3:31 PM, not from the close before.
- **A decision is graded about four weeks on,** about 20 trading days, once it has had time to play out. This week's trades and passes are named, not graded.
- **One week is mostly noise.** For each finding it says whether it repeats, naming the weeks it showed in and counting the cases against; its own older write-ups are those weeks. One stock that ran is never a pattern; another agent calling something a pattern does not make it one.

## What it may do

- **A note on a stock**, where what it found should change what its analyst does next: a holding past its floor, a watch the price ran away from, a holding whose case it doubts, a watch to drop. Its analyst and the Portfolio Manager read a stock's notes. Its note is not the analyst's review: the stock's review clock keeps counting.

It doesn't send stocks to research, search the web, or suggest a change to an analyst, a playbook, a setting or how the money is split. Those change on months of evidence, not a week's; what it gives them is the record, each week, by analyst and by playbook, which the [desk review](desk-review.md) reads on the 1st of each month to suggest them. What your answers made or cost goes in its write-up with its numbers; it never asks you to answer differently or faster.

## Its write-up

Its last reply, kept on the run: you read it on the home page, and the Portfolio Manager's Thursday run and the next Friday's look back read it. About 2,000 characters, under three headings: act on now (each stock to act on now, with what its note says, for the Portfolio Manager's Thursday run), what came due (the few decisions from four weeks back that teach the most, good and bad, each with whose call it was, your answer, what it made or cost against the S&P, and why in a clause: part of trading, what was missing, or what to keep doing; then that week's totals), and by analyst and playbook (a line each: the decisions that came due, made and lost, the cause behind most of it, and whether that repeats). Not every trade: the run's page and `get_trades` keep them. Every finding carries its numbers. (Dec 17, 2026: before, it led with what to change, as suggested chats, and graded the week just ended.)

## Why

The desk proposes, you answer, and until now nothing looked back at both. Most of what a desk loses is invisible in its sold positions: the buy that was never made because the stock ran away from its line, the sale left a week too late, the proposal that expired while the stock did what the analyst said it would. A weekly review is where a real desk finds those. It grades decisions about four weeks on, because a week after a trade mostly shows noise. It changes nothing about the setup because a change to an analyst, a playbook or how the money is split moves more money and needs more weeks of evidence than a note on a stock; its write-ups are that evidence, week by week. They carry causes as well as dollars because a number alone doesn't say what to change, or what to keep doing.

<details>
<summary>Technical details</summary>

#### Runs as
Its line in the schedule (`SCHEDULE`, `lib/agent/engine/schedule.ts`): `0 17 * * 5`, one run per traded book, market days only. The one scheduler (`agent-scheduler`, `lib/inngest/functions/agent-scheduler.ts`) runs it through the runner (`runAgentAsRun`, `lib/agent/engine/run.ts`) as `accountAgentRun(LOOK_BACK)` (`lib/agent/portfolio-manager/run.ts`), mode `LOOK_BACK`. The run takes no messages afterwards (`READ_ONLY_RUN_MODES`, `lib/runs/modes.ts`).

#### Its record
`LOOK_BACK` (`lib/agent/engine/agents/look-back.ts`): the Portfolio Manager's model, 40 steps, 770 seconds; subject the account; instructions `look-back.md`; up-front calls `get_analysts` (every analyst, a line each), `get_market_context` (the market's numbers), `get_writeups` for its own last one and for the desk review's, and `get_stocks` at a line's depth (the book: every stock we hold and watch, a line each); tools `get_trades`, `get_positions`, `get_stocks`, `get_writeups`, `get_analysts`, `get_playbooks`, `write_note`. No trade tool, no `withdraw_trade`, no `propose_move`, no `edit_triggers`, no `dispatch_thesis_research`, no web search.

#### Its tools are made as the Portfolio Manager's
It has no analyst of its own, so its tools are made the way the Portfolio Manager's are (`managerArgs`, `lib/agent/portfolio-manager/run.ts`): `write_note` takes the stock by ticker and names the analyst when two have it, and leaves the review clock; `get_stocks` reads any stock, held or watched, as every agent does. Its tools run in its own mode, `LOOK_BACK` (`managerArgs`' `mode`), with the account as their subject. Its Activity lines read "the look back" (`lib/thesis/writers.ts`).

#### Its write-up
Its last reply, in the run's thread, and kept by the agent runner as its write-up (its record's `writeup`; `saveWriteup`, `lib/agent/writeups.ts`), a `RunEvent` of type `writeup` on the run, as every agent's write-up is. Its own next Friday's run reads the newest before it starts (`get_writeups` for the look back, over `newestWriteups`); the Portfolio Manager's Thursday run reads it with `get_writeups`, as its instructions ask. `get_writeups` reads older ones. Until Dec 10, 2026 it was kept only in the thread, so the first one read is the first written after.

</details>
