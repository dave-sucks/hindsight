# How an agent is built

**Five parts, and nothing hidden.** Every agent here, from the Writer to the Portfolio Manager, is its instructions, its context, its tools, its message and the moment it runs. Each part lives in one place, so you can open an agent and read all of it.

The Agents page (`/agents`, its Agents tab) shows each agent's parts and its runs. This page says what each one is, how to change it, and how a change is checked before it ships.

## The five parts

| Part | What it is | Where it lives |
|---|---|---|
| **Instructions** | One markdown file per agent, the same on every run. Shared text comes in by import, as it does in CLAUDE.md: `@rules.md` (the house rules, how a note is written and Reading a stock) in most, and `@research-rules.md` too in the Writer and the Holding refresh. Each shared rule has one file, imported where it applies: what holds on every trade, how a buy's stop is weighed and how a review ends (the morning run's and the trigger run's; chat also imports what holds on every trade), how the company line and the opinion are written (`@opinion-rules.md`, the research rules' and chat's), what conviction is (`@conviction.md`), and how a note is written (`@how-you-write.md`, which the Market Reviewer and the discovery agents read by themselves). | `lib/agent/engine/agents/<agent>.md` |
| **Context** | Reads made before the model starts, as tool calls the record lists, with what the run is about (a stock, an analyst, the account). The engine runs each through the tool's own code and sends it as an earlier call and its reply, so the agent sees the call that made it and the run page draws it as a tool row. Anything bulky or only sometimes needed is a tool the agent calls itself. The old facts, one loader each, stay until each moves over to a call. | `calls` on the record; `lib/agent/context/` for the old facts |
| **Tools** | One job each, with fields only for what the action needs. Code fills what it already knows: the stock on a one-stock run, the live price, the size of a buy, the floor's default. A tool answers the model in text, never its raw data: a tool that acts answers with the trade's line (the one `get_trades` gives) and the stock's line (its row in the stock table); any other, with the page's rows in their words. | `lib/agent/tools/` |
| **The message** | The task, written by whoever starts the run: you, another agent's brief, a trigger fire, a fill, the schedule. Every first message also opens with one line the engine writes, the date and the account. | the sender |
| **When it runs** | A line in the schedule, or an event: a trigger fires, a buy fills, a stock is sent to the Writer, you type. | `lib/agent/engine/schedule.ts` |

An agent's **record** (`lib/agent/engine/agents/<agent>.ts`) ties them together: its model and steps, what its run is about, the context it reads, the tools it may call. The run's subject decides which facts exist for it, and a record may read none outside them.

## How to change an agent

- **What it is told:** edit its `.md`. Shared text (`rules.md`) changes every agent that imports it. A rule that applies when a stock is in a [situation](situations.md) goes in that situation's skill file, never in an instruction file.
- **What it is given:** add or remove a tool call in its record's `calls`. Until a fact moves over to a call, add or remove it in its record's context list. A new fact is a loader in `lib/agent/context/`, one per subject that has it, listed in the context index and in that subject's bundle, and named in `lib/agent/engine/parts.ts`, which is what the run's Context panel shows.
- **What it can do:** add or remove a tool in its record's tool list. The morning run, the trigger run and the chat take theirs from `lib/agent/modes.ts`. A new tool is a `defineTool` in `lib/agent/tools/`, registered in `lib/agent/tools/index.ts`. Give it one job, let code fill the fields it knows (`fromRun`), and hide a field a caller may not set (`schemaFor`). A tool refuses only what is impossible or what an owner's setting forbids, and its refusal says what to do instead; on a judgment call it states the consequence and the agent decides.
- **When it runs:** a line in `SCHEDULE`, or the event that starts it.

## How a run ends

Every run ends one of two ways: complete, or failed with a reason and one line saying what happened. The reason is one of five: it ended without its output, it hit its step limit, it was stopped for sending the same refused call three times, it timed out, or it hit an error. The run page shows a failed run's reason and line above its thread, and the Runs list shows them when you hover the red dot.

Each kind of run owes one thing. A run that left it completed, even if something broke after; one that stops without it failed, and the reason says what stopped it:

| Run | What it owes |
|---|---|
| [A morning run](../agents/morning-runs.md) | A note or a trade on every stock its work list named, which its runner checks when it stops |
| [A trigger run](../agents/trigger-runs.md) | Its note on the stock (an Auto trade that was sent owes its order) |
| [The Writer](../agents/writer.md) | A saved thesis |
| The Market Reviewer, the Portfolio Manager, After the buy, the Portfolio Digest | Its reply, and its own save when it has one |

The status says only how the run ended, never whether its work was good. That is judged by the yardstick below and the run reviews.

A run still open 15 minutes after it started was stopped before it could end itself, since nothing runs longer than 800 seconds. A job every five minutes marks it timed out, and until then the screens already show it that way; opening a page never changes a run. If the run does report later, its own ending replaces that.

A Writer can wait in line before it starts: its job runs five at a time. Until then it is waiting (the Runs list shows it as running, "Waiting to start" on hover), and its 15 minutes start when it starts, not when it was sent. One still waiting an hour after it was sent was never picked up: the same job marks it timed out, and it doesn't start late. Send the stock again.

A chat has no status: it is a conversation, and each answer stands on its own. An answer that breaks shows its error in the chat, and the chat goes on.

## What the run page shows

Each tool call is one row under its label. A row you act on starts open: a trade card, with its approve and decline buttons, and a suggested chat, with its Open in chat button. Every other row is a read: it starts folded, with how many stocks or trades it lists in its label ("Screening the market · 25"), and a click opens it. Calls of one kind in a row (several stocks' data read one after another) share one label and fold the same way, open only when one of them holds something you act on.

## How a change is checked

A change to an agent is scored before it merges. The yardstick replays real decisions: each case is a recorded run up to one decision (`scripts/hero-cases/`, cut from real runs). Today's code builds the request, the real model answers, and the tools are described but never run: a read is answered from the run's recorded replies and the database as of the run's moment, and a write is never run. A run passes when its calls and words match what the right answer does (`scripts/hero-case.ts`). The pass rate before and after goes in the PR.

Scoring costs money, so: build every case's request free with `--inputs-only`, on both sides of the change; score only the cases whose request changed; reuse the baseline's saved results; run each case 4 times, 8 only for one on a knife edge. A case has to be faithful to its moment: nothing dated after the run goes into it.

## How triggers get set across a stock's life

| When | Who | What gets set |
|---|---|---|
| New stock | [The Writer](../agents/writer.md) | Names the playbook. Code writes all of that playbook's watch triggers, each priced from the chart. The Writer then tailors them with `edit_triggers`, a reason each; a price is a chart key or a line, never a typed number. |
| Watching | The morning run, trigger runs, chat | Edit them as the chart and the news change, with `edit_triggers`: a playbook's trigger by reference, or their own with a reason. |
| The buy | A run that proposes it, or an Auto trigger | One number comes with the buy: the floor. It is the playbook's floor, priced by code, or the run's own with a reason, checked against the playbook's sale rules. The buy is the analyst's trade size, full or half; the floor sizes nothing. |
| Just bought | The fill, then [After the buy](../agents/after-the-buy.md) | At the fill, code takes the watch triggers off and puts only the floor on. After the buy then puts on the playbook's holding triggers, each fitted to the thesis with its reason. It can't touch the floor. |
| Holding | Every run that reviews at it | Raise the floor, trim, add, review. Only you lower a floor. |

The [triggers](triggers.md) page says what a trigger is; [Saving a thesis](../deep-dives/saving-a-thesis.md) says how an edit lands or is refused.

## Lists of stocks and trades on the run page

Every list of stocks or trades on a run page is one table: the stocks a run was given at the start (one row per thesis, the ones we hold first), any stocks it read (a screen, the day's movers, who reports soon, stocks by name), the proposals, the positions open and sold, and the record by playbook and by analyst. Each row starts with the stock's logo and ticker, the columns carry the names the agent reads, and the numbers come before the names (analyst, industry, situation, playbook), so they show without scrolling; a move is green or red by its sign. A list of one draws as one line instead: the logo, the ticker, then its first three numbers after their columns' names, and the rest of the row on hover. A trade waiting for you draws as the thesis sheet's proposal banner, the stock's logo, name and price ruled off above it, with its Reject and Accept. A row of the stocks given at the start opens the stock. The theses passed on or retired are lines of the same table, Status and Since saying how and when each ended, and why (a read recorded before Dec 12 still draws its old passed table). So are the trades `get_trades` reads: the trade, the day and price proposed, your answer (or, while it waits, the close it waits until), the price now, the move since, the S&P since, what your answer made or lost (a sale still waiting: what it would realize) and the analyst. So are the positions `get_positions` reads, in the position's words: its status, the position (shares, cost, worth and gain, or the buy, the sale and what it made), the trims banked, R, the S&P over the same days, what it gave back from its high, why it closed, the analyst and the playbook; its totals by analyst or playbook are one more. The stocks sent to the Writer are the same table: the stock, where its writing stands (Writing, Written, Failed), and the analyst it is for; a row opens the Writer's run, or the stock once its thesis is saved. A read of theses is that one table and nothing else (a read saved before Dec 12 also drew its rows again as a list under "in a situation", whatever their situation). Every one of these lists folds under one kind of label, what the call read or did and then its count after a dot ("Reading the theses · 21", "Held and watched · 21", "Writing theses · 3", "Wrote theses · 2"), as every tool row does ("Reading the positions · 12", "Reading the Compounder Accumulation playbook"), and the model's reasoning folds the same way, under "Reasoning". A table, a trade card or a stock's line is shown open; text folds, and a long paragraph shows four lines until clicked. A read of something with a page of its own (a playbook) is one line that opens that page, its first lines on hover. Every call draws one of three shapes: plain text; stocks (a table with no rules between its rows, or, for a call about one stock, one row: the logo, the ticker, what happened to it, at most one short detail, and a click to the stock); or a card for something you act on (a trade, a suggested chat, a question). Calls side by side that each did one thing to one stock (notes, a thesis sent to the Writer) are one step, a stock row each under one label ("Working on 3 stocks"); a read of theses by name is a stock row each, its status what happened. Only two lines carry an icon: the web on a search, and the scan on a read that is one line to its page. A run saved before a list changed keeps the look its stored rows had.

## Sources

The design follows two Anthropic articles: [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) (what goes in context, and what stays a tool) and [Writing effective tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents) (one job a tool, and results and refusals the model can act on).

<details>
<summary>Technical details</summary>

#### The record
`AgentRecord` (`lib/agent/engine/types.ts`); every agent's is in `AGENTS` (`lib/agent/engine/agents/index.ts`). A scheduled agent's "when it runs" is read from its line in `SCHEDULE` (`whenItRuns`), never kept a second time on its record.

#### The request
`buildAgentRequest` and `buildConversation` (`lib/agent/engine/build.ts`) put an agent's request together: its instruction file with its imports (`lib/agent/engine/instructions.ts`), the facts, the date line, then the message, and make the record's up-front calls (`makeCalls`, `lib/agent/engine/calls.ts`).

#### Up-front calls
A record's `calls` lists tool calls: a tool's name and its arguments, any of which may be a value from what the run is about (`{ fromRun: "ticker" }`, `thesisId`, `analystId`, `accountId`, `environment`). The engine makes each before the model starts, from the run's full registry, whether or not the tool is on the record's `tools` (that list is what the agent may call itself): the arguments through the tool's schema, its `execute`, and the AI SDK's own conversion of the result, so the model reads it exactly as it would a call it made itself. `firstTurn` sends them as one earlier turn, the calls and their replies, before the first message; a read says its own time inside its reply. `callsThread` keeps them in the run's thread as a tool call and its result, which the run page draws with its tool rows. A record with calls is never sent without them; a conversation's are not sent yet. The agent runner (`runAgentAsRun`, `lib/agent/engine/run.ts`) runs a record that names its time limit and keeps the run's books.

#### Context
`BUNDLES` (`lib/agent/context/bundles.ts`) lists the facts each subject has (a thesis, an analyst, the account, the chat); `FACTS` (`lib/agent/context/index.ts`) has one loader per fact for each subject; `ContextId` (`lib/agent/engine/types.ts`) names them. A record that reads a fact outside its subject's bundle fails its test.

#### Tools
`defineTool` (`lib/agent/define-tool.ts`) wraps every tool with timing, logging and one result shape. Which fields each caller is shown is pinned by `lib/agent/tools/field-contract.test.ts` and `thesis-doors.test.ts`. What the model reads of a reply is the tool's `forModel`. The tools that act (`place_trade`, `sell`, `add`, `withdraw_trade`, `propose_move`, `watch_stock`, and the saves: `write_note`, `edit_triggers`, `set_conviction`, `set_catalyst_date`, `stop_watching`, `watch_again`) are wrapped by `withReplyLines` (`lib/agent/reply-lines.ts`): after the tool runs, it reads the order the reply names (`tradeFactsFor`, `lib/agent/proposal-facts-load.ts`, the loader `get_trades` reads) and puts its line and the stock's row as one line (`stockLines`, `lib/agent/stock-table.ts`) on the reply. On the page the order is `get_trades`' row (`withTradeRows`): a card is that row with Approve and Decline, and a fill, an order at the broker, a withdrawal or a move takes the place of the tool's own row on the stock. `actingText` writes a trade tool's text from them (the trade's line in place of its own sentence when it made a card; a refusal keeps its sentence); the saves keep their reply's facts (the triggers against the price) with the stock's line beside them. The other tools write `itemsText`: the page's rows in their words, else the sentence and any note.

#### The run page
A tool's row starts open when its items hold something you act on (`actedOn`, `lib/agent/tool-result.ts`: a `proposal` item, or a `generic` item with a link), else folded with `itemCount` in its label (`components/agent/renderers/ToolUIRenderer.tsx`; a group of calls, `components/agent/ToolCallGroup.tsx`).

#### How a run ends
`endRun` (`lib/agent/run-end.ts`) is the one place a run's ending is written: `ResearchRun.status` (COMPLETE or FAILED), `endReason` (`missing_output`, `step_limit`, `repeat_refusal`, `timeout`, `error`) and `endNote`, and on a failure one `run_failed` line in the run's log. It ends only a run still RUNNING or PENDING. Each runner calls it once when its run stops, with `endingOf`, the same rule for every kind of run: a run whose owed output is there completed; else the reason is a timeout, then an error, then the repeat guard's stop (on the Run button as at 10 AM), then the step limit if the loop ran its last step, else the missing output itself. The runners are `morning-research.ts` and the Run button's route (`app/api/agent/[mode]/route.ts`), `tactical-run.ts`, `run-thesis-writer.ts`, `runAgentAsRun` (`lib/agent/engine/run.ts`) and `podcast-segment-run.ts`. No tool the model calls writes the status or finishes the run: a morning run's runner checks its work list when the model stops (`checkWorkList`, `lib/agent/work-list-check.ts`), sends one message naming any stock still owed, and ends the run on the second check. The screens read the reason through `failedEnding` (`lib/runs/ending.ts`). A Writer's run is made PENDING when it is sent (`startWriterRun`, `dispatch_thesis_research`, a promotion), and its job's first step, `startWaitingRun`, makes it RUNNING with `startedAt` set to now: the start-to-close clock of a queued job. A run left open is ended by one rule, `endStaleRuns`: RUNNING past `STALE_AFTER_MS` (15 minutes from its start) or PENDING past `WAIT_LIMIT_MS` (an hour from when it was sent), which the `end-stale-runs` job runs every 5 minutes around the clock; `endRun` lets a running run's own ending replace that guess, and only that one, and `startWaitingRun` won't start a run that timed out waiting. Pages only read: `leftOpen` (`lib/runs/ending.ts`) shows a run past the limit as timed out and keeps the run page from starting a second agent on it. The Run button's route ends only the run it is running (`runsTheRun`): a follow-up message on a run never ends it. A chat's row is written once with `CHAT_STATUS` and never ended. This is the shape agent frameworks share: the Claude Agent SDK's result subtypes, OpenAI's response status with its error or incomplete reason, LangGraph's run status.

#### The yardstick
`scripts/hero-case.ts` replays a case; `scripts/hero-case-from-run.ts` cuts one from a run; `scripts/yardstick-regrade.ts` regrades saved results; the graders are in `lib/agent/yardstick/`. The design is `docs/plans/AGENT_ENGINE.md`.

#### The run page's one table
`ToolProgressTable` (`components/ai-elements/tool-progress.tsx`) draws every `table` item (`lib/agent/tool-result.ts`), and one row as one line (`ToolProgressTickerItem`'s look). The stocks given at the start draw through it from `tableOf` (`lib/agent/stock-table.ts`, the same columns and words as the agent's rows; `components/domain/stock-table.tsx`); a `proposal` item is its line with `ProposalActions`. `proposalsTable` (`lib/agent/proposal-line.ts`) the trades' table from the facts and words of `proposalLine`. A tool that acts on one stock (a trade, a thesis edit, `watch_stock`, the Writer's wait) draws the stock as its row in the stock table, a table of one row from `tableOf`, after its own sentence (`withStockRow`, `lib/agent/reply-lines.ts`); the model reads that row as the stock's line. `get_stocks` draws its rows the same way, as `table` items from `tableOf`; a column it was screened on is named by `NumericField.label` (`lib/discovery/stock-screen.ts`) on the page, while the model reads the filter key it can screen on again. Each of these tools writes the model its own text (`stockTableLines`, `proposalsText`, `resultLines`), so the page's table changes no word an agent reads. What `get_stocks` can't see (`ABSENT`) is in its description, never on the page. A folded read's count is its rows with a ticker (`itemCount`, `lib/agent/tool-result.ts`): the record by playbook is sums, not stocks. The theses' lists draw in `ThesisCardRenderer`, each in a `ToolProgress` fold, flat inside a group of calls; the Writer's list is a `ToolProgressTable` (`components/domain/writing-theses-table.tsx`), each row's state polled from its run (`useRunStatuses`, `hooks/useRunStatus.ts`). A tool's `ui` picks its renderer (`components/agent/ToolCallRow.tsx`), never its name.
</details>
