# The look back

**The desk's weekly review.** Each Friday after the close it reads what the desk did and what happened after, and tells you what to change. It looks at the watched stocks that ran with no buy, every trade proposed and how you answered it, the stocks passed on or dropped, each analyst's and each playbook's record, and the industries that led where nothing of ours is. It never trades and changes no trigger: what it finds goes in its write-up, in a note on a stock, in a stock sent to research, or in a suggested chat, a message you can send the chat with one click.

```facts
Model: gpt-5.4
Starts: Fri · 5:00 PM ET
Steps: up to 40
Tools: the proposals and their answers, the closed trades, theses by ticker, stock data, each analyst's settings, the analysts, the playbooks, web search, a research request, a note, a suggested chat
Saves: a write-up, notes on stocks, research requests, suggested chats
```

## When it runs

Fridays at 5:00 PM ET, one run per traded book, not on a market holiday. The schedule writes it no message: the date line is its start. Friday after the close is when the week is whole and the next one hasn't started. The Portfolio Manager runs Thursday; its write-up is the last thing the look back reads in its first message.

## What it's given

<!-- asset: context look_back -->

- **Its instructions:** one document, `look-back.md`: its job, then the rules it imports (the house rules and how it writes).
- **Its context**, in its first message after the date line: the market numbers and the [portfolio snapshot](portfolio-digest.md#the-portfolio-snapshot); each analyst's room (the lines the Portfolio Manager gets); the stock table, every stock you hold and watch with its analyst, playbook, price, its moves against the S&P, a watch's buy line and the move since the watch began; the sectors and industries against the S&P, with the stocks we hold or watch in each (`industries`); and the Portfolio Manager's last write-up. Nothing new was built for it: each is a read another agent already gets.

## What it reads for itself

- The trades proposed and how each was answered (`list_proposals`, by status, side, stock and dates: `since`, `until`), one line each: the stock, the side and shares, the analyst, the date and price proposed (on one proposed before Nov 14, the last close before it, said so), your answer and when, a fill's price, the price now, the move since (from the fill once filled) and the S&P over the same days, what your answer made or lost in dollars on its shares, and its id; a move to another analyst has no price, so its line has none. 50 lines a read, with how many more and how to narrow; `detail: full` adds each one's reason and how it ended. Its instructions have it read from the first day of the week it reviews (`since`). The dates read when it was proposed; a cancel order is no proposal and isn't listed.
- The closed trades (`read_trade_results`): how many won, the gain in multiples of the risk, days held, how much each gave back from its high, overall, by playbook and by analyst, over any number of days; each trade with the S&P over the same days.
- A stock's thesis and its Activity, by ticker (`get_theses`), in full as every agent reads a stock by name: what each look said, the triggers, the position, any proposal waiting. Any stock we own, and 8 watched stocks a run, the Portfolio Manager's budget. The stocks passed on or dropped (`status`, `since`), a line each: the day and why, that day's close, and the move since against the S&P.
- Stocks' data, up to ten a call (`get_stock_data`), each analyst's settings (`read_analyst_config`, `list_analysts`), a playbook in full (`read_knowledge_library`) and the web (`web_search`).

## How it judges

- **A decision is graded on what was known that day,** not on how it turned out: a sound buy can lose and a careless one can win.
- **What we didn't do counts as much as what we did.** Most lost return is in sales left too late and buys never made, and neither is a closed trade.
- **Every move is measured against the S&P over the same days.**
- **One week is never the reason for a change.** A change needs a pattern across many weeks, or across the whole market; it says for each finding whether it is a pattern yet.

## What it may do

- **A note on a stock**, where what it found should change what its analyst does next. Its analyst and the Portfolio Manager read a stock's notes. Its note is not the analyst's review: the stock's review clock keeps counting.
- **Send a stock to research**, to refresh a case that looks out of date or to start a watch on a leader nothing of ours covers, for the analyst whose seat fits it. Three new stocks a run.
- **A suggested chat** (`suggest_chat`), for a change to how the desk works: an analyst's universe, its strategy, its sizing, or the playbooks it trades. It writes the message you would send the chat, naming the analyst and the change, and one sentence of why with the evidence. On the run page it is a row with an **Open in chat** button: the chat opens with the message in its box, not sent. You send it, edit it, or leave it. Two a week at most.

A change the chat can't make (a playbook's own rules, an agent's instructions) is a line in its write-up for the people who build the desk.

## Its write-up

Its last reply, kept in the run's thread, under four headings: what we did, what it made or cost (against the S&P, in dollars and percent), what we missed, and what to change (each suggested chat, each change for the builders, and whether each is a pattern yet). Every finding carries its numbers.

## Why

The desk proposes, you answer, and until now nothing looked back at both. Most of what a desk loses is invisible in its closed trades: the buy that was never made because the stock ran away from its line, the sale left a week too late, the card that expired while the stock did what the analyst said it would. A weekly review is where a real desk finds those, and it is the head of the desk's job, not an analyst's: it reads across every analyst and every playbook. It suggests and never acts on the desk's settings, because one week is noise and the change is yours. It is built only from pieces that exist (its reads are other agents' reads, its tools other agents' tools) and one new tool, `suggest_chat`, so the change it suggests lands in the chat you already use to change an analyst.

<details>
<summary>Technical details</summary>

#### Runs as
Its line in the schedule (`SCHEDULE`, `lib/agent/engine/schedule.ts`): `0 17 * * 5`, one run per traded book, market days only. The one scheduler (`agent-scheduler`, `lib/inngest/functions/agent-scheduler.ts`) runs it through the runner (`runAgentAsRun`, `lib/agent/engine/run.ts`) as `LOOK_BACK_RUN` (`lib/agent/look-back/run.ts`), mode `LOOK_BACK`. The run takes no messages afterwards (`READ_ONLY_RUN_MODES`, `lib/runs/modes.ts`).

#### Its record
`LOOK_BACK` (`lib/agent/engine/agents/look-back.ts`): the Portfolio Manager's model, 40 steps, 770 seconds; subject the account; instructions `look-back.md`; context `market_numbers`, `portfolio`, `the_analyst`, `the_book`, `industries`, `manager_writeup`, `message`; tools `list_proposals`, `read_trade_results`, `get_theses`, `get_stock_data`, `read_analyst_config`, `list_analysts`, `read_knowledge_library`, `web_search`, `dispatch_thesis_research`, `write_note`, `suggest_chat`. No trade tool, no `withdraw_trade`, no `propose_move`, no `edit_triggers`.

#### Its tools are made as the Portfolio Manager's
It has no analyst of its own, so its tools are made the way the Portfolio Manager's are (`managerArgs`, `lib/agent/portfolio-manager/run.ts`): `write_note` takes the stock by ticker and names the analyst when two have it, and leaves the review clock; `dispatch_thesis_research` sends a stock to its own analyst, or a new one to the analyst it names, three new stocks a run (`lib/agent/portfolio-manager/limits.ts`); `get_theses`, any holding and 8 watches a run in full. Its tools run in its own mode, `LOOK_BACK` (`managerArgs`' `mode`), with the account as their subject. Its Activity lines read "the look back" (`lib/thesis/writers.ts`).

#### suggest_chat
`lib/agent/tools/suggest-chat.ts`: `message` and `why`. It saves nothing of its own; the call is kept with the run's messages. It returns one `generic` row whose `link` (`lib/agent/tool-result.ts`) the generic renderer (`ToolUIRenderer`) draws as a button: `/chat?message=…`, which the chat page puts in the composer of a fresh chat, unsent (`useComposerDraft`, `hooks/useAutoSend.ts`).

#### Its write-up
Its last reply, in the run's thread. No later run reads it yet: the Portfolio Manager reads its own write-up, not this one.

</details>
