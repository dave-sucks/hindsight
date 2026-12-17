# The look back

**The desk's weekly review.** Each Friday after the close it reads what the desk did and what happened after, and tells you what to change. It starts with the watched stocks that ran with no buy, the holdings past their floor with no sale waiting, and the proposals that run out by the next close; then every trade proposed and how you answered it, the stocks passed on or dropped, each analyst's and each playbook's record, and the industries that led where nothing of ours is. It never trades and changes no trigger: what it finds goes in its write-up, in a note on a stock, in a stock sent to research, or in a suggested chat, a message you can send the chat with one click.

```facts
Model: gpt-5.4
Starts: Fri · 5:00 PM ET
Steps: up to 40
Tools: the trades (proposed and answered), the positions (open and sold), theses by ticker, any stock, each analyst's settings, the analysts, the playbooks, web search, a research request, a note, a suggested chat
Saves: a write-up, notes on stocks, research requests, suggested chats
```

## When it runs

Fridays at 5:00 PM ET, one run per traded book, not on a market holiday. The schedule writes it no message: the date line is its start. Friday after the close is when the week is whole and the next one hasn't started. The Portfolio Manager runs Thursday; its write-up and the look back's own last one come near the end of the look back's first message, before the hunters' picks.

## What it's given

<!-- asset: context look_back -->

- **Its instructions:** one document, `look-back.md`: its job, then the rules it imports (the house rules and how it writes).
- **Its context**, in its first message after the date line: the market numbers, the industries against the S&P right after them (`industries`, the industry funds alone, the board the Portfolio Manager gets); the account is `get_positions`' to read when it needs it; the analysts, a line each with its room (the lines the Portfolio Manager gets); the stock table, every stock you hold and watch with its analyst, playbook, price, its moves against the S&P, a watch's buy line and the move since the watch began; the Portfolio Manager's last write-up and its own last Friday's, each with the day it was written (`manager_writeup`, `look_back_writeup`, the same reads the Portfolio Manager gets; older ones, any agent's, are `get_writeups`'); and the hunters' picks (`discovery_picks`): each discovery agent's line over all its picks against the S&P (how many beat it at 5, 20 and 60 trading days, and by how much on average, the line its sheet on the Agents page shows), then each pick it made in the last 7 days and each whose grade came due in them, a line each: the stock, the analyst it was for, the day, whether it went to research or was a Trial pick, and each horizon's result against the S&P or its due day.

## What it reads for itself

- The trades proposed and how each was answered (`get_trades`, by stage, side, stock, analyst, playbook and dates: `since`, `until`), one line each: the stock, the side and shares, the analyst, the date and price proposed (on one proposed before Nov 14, the last close before it, said so), your answer and when (while it waits, the close it waits until), a fill's price, the price now, the move since (from the fill once filled) and the S&P over the same days, what your answer made or lost in dollars on its shares, and its id; a move to another analyst has no price, so its line has none. 50 lines a read, with how many more and how to narrow; `detail: full` adds each one's reason and how it ended. Its instructions have it read every stage from the first day of the week it reviews (`stage` all, `since`). The dates read when it was proposed; a cancel order is no proposal and isn't listed.
- The account and our record (`get_positions`): the portfolio snapshot, then each position we sold: its result, the gain in multiples of the risk and how much it gave back from its high, with the S&P over the same days; one row each or the totals by analyst or by playbook (how many won, made or lost), between any two dates.
- A stock's thesis and its Activity, by ticker (`get_stocks`), a row each as every agent reads a stock by name, in full when it asks: what each look said, the triggers, the position, any proposal waiting. Any stock we own or watch. The theses passed on or retired (`status`, `since`), newest ended first, a line each of the same stock table: its Status says how it ended and why, its Since the move since that day's close against the S&P, and a sold one's Position what the sale made.
- Every US stock (`get_stocks`), a row each in the same columns as our stocks' rows, with our status on each: by its numbers and by GICS sector, industry group or industry (the stock's saved place), for the leaders nothing of ours covers, or up to ten by name in full. The reply says how many matched, how many matched every other filter but have no industry yet, and what it left out (a match on its exclude list, by name).
- An analyst in full, with its strategy, settings and Triggers-tab rules (`get_analysts`, detail full; the analysts, a line each, are in its first message), a playbook in full (`read_knowledge_library`) and the web (`web_search`).

## How it judges

- **A decision is graded on what was known that day,** not on how it turned out: a sound buy can lose and a careless one can win.
- **What we didn't do counts as much as what we did.** Most lost return is in sales left too late and buys never made, and neither is a sold position.
- **Every move is measured against the S&P over the same days.**
- **One week is never the reason for a change.** A change needs a pattern across many weeks, or across the whole market; it says for each finding whether it is a pattern yet. Its own last write-up is last week's findings: a miss it named then that shows again is on its way to a pattern. A pattern names the weeks it showed in; another agent calling something a pattern does not make it one.
- **What ran that nothing of ours covers** it finds with `get_stocks`, filtered by industry, in the groups leading the market, and in the hunters' picks: what discovery found and how each did against the S&P since, the ones never sent to research included (the tools plan, PR 7).

## What it may do

- **A note on a stock**, where what it found should change what its analyst does next. Its analyst and the Portfolio Manager read a stock's notes. Its note is not the analyst's review: the stock's review clock keeps counting.
- **Send a stock to research**, to refresh a case that looks out of date or to start a watch on a leader nothing of ours covers, for the analyst whose seat fits it. Three new stocks a run.
- **A suggested chat** (`suggest_chat`), for a change to how the desk works: an analyst's universe, its strategy, its sizing, or the playbooks it trades. It writes the message you would send the chat, naming the analyst and the change, and one sentence of why with the evidence. On the run page it is a row with an **Open in chat** button, open from the start like every row you act on: the chat opens with the message in its box, not sent. You send it, edit it, or leave it. Two a week at most. A chat changes an analyst or a playbook, never your answers: what it makes of those goes in its write-up.

A change the chat can't make (a playbook's own rules, an agent's instructions) is a line in its write-up for the people who build the desk, saying what the agent was missing, never a rule in code that decides for it.

## Its write-up

Its last reply, kept on the run: you read it on the home page, and the Portfolio Manager's Thursday run and the next Friday's look back read it. About 2,000 characters, under three headings: what to change (each suggested chat, each change for the builders, and whether each is a pattern yet), what the week showed (the findings that matter most, a line each: what the trades and your answers made or cost against the S&P, and what we missed), and act on now (each stock to act on now, for the Portfolio Manager's Thursday run). Not every trade: the run's page and `get_trades` keep them. Every finding carries its numbers. (Hindsight Issues T-80, Dec 2026: before, four headings led by what we did, and about 9,500 characters.)

## Why

The desk proposes, you answer, and until now nothing looked back at both. Most of what a desk loses is invisible in its sold positions: the buy that was never made because the stock ran away from its line, the sale left a week too late, the proposal that expired while the stock did what the analyst said it would. A weekly review is where a real desk finds those, and it is the head of the desk's job, not an analyst's: it reads across every analyst and every playbook. It suggests and never acts on the desk's settings, because one week is noise and the change is yours. It is built only from pieces that exist (its reads are other agents' reads, its tools other agents' tools) and one new tool, `suggest_chat`, so the change it suggests lands in the chat you already use to change an analyst.

<details>
<summary>Technical details</summary>

#### Runs as
Its line in the schedule (`SCHEDULE`, `lib/agent/engine/schedule.ts`): `0 17 * * 5`, one run per traded book, market days only. The one scheduler (`agent-scheduler`, `lib/inngest/functions/agent-scheduler.ts`) runs it through the runner (`runAgentAsRun`, `lib/agent/engine/run.ts`) as `LOOK_BACK_RUN` (`lib/agent/look-back/run.ts`), mode `LOOK_BACK`. The run takes no messages afterwards (`READ_ONLY_RUN_MODES`, `lib/runs/modes.ts`).

#### Its record
`LOOK_BACK` (`lib/agent/engine/agents/look-back.ts`): the Portfolio Manager's model, 40 steps, 770 seconds; subject the account; instructions `look-back.md`; reads `get_analysts` (every analyst, a line each) before the model starts; context `market_numbers`, `industries`, `manager_writeup`, `look_back_writeup`, `discovery_picks`, `message`; up-front call `get_stocks` at a line's depth (the book: every stock we hold and watch, a line each); tools `get_trades`, `get_positions`, `get_stocks`, `get_writeups`, `read_knowledge_library`, `web_search`, `dispatch_thesis_research`, `write_note`, `suggest_chat`. No trade tool, no `withdraw_trade`, no `propose_move`, no `edit_triggers`.

#### Its tools are made as the Portfolio Manager's
It has no analyst of its own, so its tools are made the way the Portfolio Manager's are (`managerArgs`, `lib/agent/portfolio-manager/run.ts`): `write_note` takes the stock by ticker and names the analyst when two have it, and leaves the review clock; `dispatch_thesis_research` sends a stock to its own analyst, or a new one to the analyst it names, three new stocks a run (`lib/agent/portfolio-manager/limits.ts`); `get_stocks` reads any stock, held or watched, as every agent does. Its tools run in its own mode, `LOOK_BACK` (`managerArgs`' `mode`), with the account as their subject. Its Activity lines read "the look back" (`lib/thesis/writers.ts`).

#### suggest_chat
`lib/agent/tools/suggest-chat.ts`: `message` and `why`. It saves nothing of its own; the call is kept with the run's messages. It returns one `generic` row whose `link` (`lib/agent/tool-result.ts`) the generic renderer (`ToolUIRenderer`) draws as a button: `/chat?message=…`, which the chat page puts in the composer of a fresh chat, unsent (`useComposerDraft`, `hooks/useAutoSend.ts`).

#### Its write-up
Its last reply, in the run's thread, and kept by the agent runner as its write-up (its record's `writeup`; `saveWriteup`, `lib/agent/writeups.ts`), a `RunEvent` of type `writeup` on the run, as every agent's write-up is. The account agents' next runs read the newest (`look_back_writeup`, `lib/agent/context/writeups.ts`, over `newestWriteup`): the Portfolio Manager's Thursday run reads this one, and its own next Friday's reads it beside the Portfolio Manager's. `get_writeups` reads older ones. Until Dec 10, 2026 it was kept only in the thread, so the first one read is the first written after.

#### The hunters' picks
`discovery_picks` (`lib/agent/context/discovery-picks.ts`) reads each discovery agent's picks with their grades as of the run's moment (`loadPickGrades`, `lib/discovery/pick-grades-load.ts`: the picks made by then, graded on the sessions closed by then, from `DiscoveryPick` and the stored daily prices; no vendor call), the line over each agent's picks from `summaryLine` (`lib/discovery/pick-grades.ts`), the same line its sheet shows.

</details>
