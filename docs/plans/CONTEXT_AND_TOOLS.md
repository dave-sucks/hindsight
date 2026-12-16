# What an agent is given up front is a tool call: one tool for each job, one code for each fact

Expert Review ER-189, Dec 16, 2026, with the owner's decisions of the same day and the nine changes of the review of this plan (https://claude.ai/artifact/JE5MRAmLCrunoQ3v4ZX9Zk). Nothing is built. Each PR in §7 needs the owner's click.

**Today:** agents start with 25 hand-made context blocks. Each has its own name and loader, and most are slices of a tool the agent also holds:
- "The stock" is `get_theses` printed under another heading.
- "The market numbers" are `get_market_context`'s text word for word.
- "The stock's data" is a third writer, with more sections than `get_stocks`.

The agent isn't told it already holds a tool's reply, and two reads of one fact can disagree: the stock table's "Waiting for you" cell and `get_trades` apply different rules, and on Dec 16 the chat answered from the cell without calling the tool. (The trigger run's 22 of 42 reads of its own stock are a deeper read, not a repeat: only 1 was the same call. See 2.10.)

**After:** each agent's record lists tool calls. The engine makes them before the model starts and puts them in as real earlier calls with their replies. Each fact has one tool and one writer. Three things are not calls: the agent's instructions file, the analyst's own brief in it, and the message that starts the run.

## 1. The standard every tool is held to

From Anthropic's "Writing tools for agents" and "Effective context engineering", and OpenAI's function-calling guide:
- **A tool matches a job the agent does, not a data source.** Calls that always happen together become one call. OpenAI's guide says to combine functions that are always called in sequence.
- **No two tools return the same fact.** When they overlap, agents call both.
- **One `detail` argument sets how much comes back.** Never a second tool for more.
- **Up front is only what the agent needs at step one of every run**, like Claude Code's CLAUDE.md. Everything else is fetched when needed.
- **What goes up front is that tool's real reply, shown as the call that made it.**

### Who owns each fact (one writer; it shows inside the read it always goes with)

| Fact | Owning tool | Shown inside |
|---|---|---|
| Price, moves, chart levels, the company, Wall Street, financials, peers, earnings history | `get_stocks` | `get_theses(stock_data: line \| full)` |
| A holding's shares, cost, value, gain, share of the account | `get_positions` | `get_theses`' held line and row |
| What waits for the owner (one query, one rule: it ends at its close) | `get_trades` | `get_theses`' "Waiting for you" cell |
| Our record on a stock: status, triggers, opinion, the case, Activity, situations | `get_theses` | — |
| Reports, filings, FDA decisions, news (the list) | `get_events` | — |
| A filing's text | `get_sec_filings` | — |
| A playbook's words and triggers | `get_playbooks` | — |
| How each playbook's trades did | `get_positions(group: playbook)` | — |
| The analysts, their room, their brief | `get_analysts` | — |
| The market and the industries | `get_market_context` | — |
| The account's money and sectors | `get_portfolio` | — |
| Write-ups | `get_writeups` | — |
| Discovery's picks | `get_picks` | — |

Never a second writer, and never a fact missing from a read it always goes with, forcing a second call.

### Every new argument and tool, checked against the owner's rule

No new stored field, no new kind, no new concept. Each new thing reads what is already stored.
- **`get_theses(stock_data: line | full)`:** how much of `get_stocks`' existing reply shows inside the read. A depth, like `detail`.
- **`get_events(types, when, stocks, detail)`:** a read of reports, filings, FDA dates and news that the app already stores and lists in four places today. Its types are those four, not new categories.
- **`get_playbooks(analyst, stock?)`:** reads a playbook as Settings > Playbook shows it: its words and its triggers. No record, no marks, no kind.
- **`get_analysts(detail)`:** reads the analysts as `list_analysts` and `read_analyst_config` do today; the room is a count of existing theses against an existing setting.
- **`get_picks()`:** reads the discovery picks the look back already gets as a block.
- **`get_portfolio()`:** the tool deleted Dec 10, with the snapshot's existing writer.
- **`get_market_context(detail: full)`:** adds the industries board the app already computes.

## 2. The decisions

### 2.1 `get_stocks` and `get_theses`: separate jobs, no shared facts
- **Today:** both return a stock's price and chart levels, and the Writer has a third writer for the stock's data. Four agents get both reads on their own stock.
- **`get_stocks`** covers the market and the company, for any stock, whether or not we hold or watch it: price, moves, chart levels, the company, Wall Street's view, financials and peers.
- **`get_theses`** is our record:
  - status, analyst and playbook;
  - triggers, and how far each is from its line;
  - opinion, conviction, KPIs, the belief, bull and bear;
  - Activity;
  - the position and the trade waiting;
  - the situations, with what each asks.

  It has no market fields of its own.
- **`get_theses` takes `stock_data: line | full`** (default `line`). Each stock's block then includes `get_stocks`' reply for that stock at that depth, written by `get_stocks`' own code. The list of our stocks still scans: its price columns are `get_stocks`' line columns, from the same code.
- **The result:** nothing reads both tools for its own stock, there is one copy of the price and the chart, and every stock read is one call.
- **A stock with no thesis yet:** `get_theses` returns `get_stocks`' reply for it and says there is no thesis yet. So a record never picks its call by the stock's state: the Writer has one call for a new stock and a covered one.
- **One holdings read:** `get_theses`' held line and `get_positions`' open line both print shares, value, gain and share of the account. The holding's money is `get_positions`' line, written once: `get_theses` prints a held stock's position as `get_positions`' own line, by its code, as it prints `get_stocks`' reply. The chat, which needs only the money, calls `get_positions(open)`. No two writers of the same fact (§1).
- **`get_stocks` at full** takes the Writer's sections: financials, Wall Street coverage, insider buying, peers and the returns. The Writer's save checks read that call's data.
- **Measure before merging:** vendor calls and seconds for a 10-stock full read. Today the Writer's pull makes about 8 vendor calls a stock. If that's too slow, cut how many stocks one full read takes. Never add a second writer.

### 2.2 `get_events`: one read for what happened or is coming on a stock
- **Today there are five versions:**
  - the `this_week` block;
  - `get_catalyst_calendar` (FDA dates only);
  - `get_sec_filings`' list;
  - the reports inside the stock's data;
  - the `headlines` block.
- **`get_events`, a new tool.** Its arguments:
  - `types`: report, filing, FDA decision, news;
  - when: past or coming, with a number of days;
  - which stocks: tickers, one analyst's, or all of ours;
  - `detail`: line or full.
- **It replaces:**
  - `this_week`;
  - `headlines` (type news);
  - `get_catalyst_calendar`, deleted (type FDA decision);
  - the report list inside the stock's data: the coming report dates only. The Earnings History section (each report, its beat, how the stock traded it) stays in `get_stocks` full, which the trigger run, the Writer and After the buy read up front: a fire near a report is judged on how the stock traded its last ones. PR 2 names exactly which part moves; if Earnings History ever leaves `get_stocks`, those three get `get_events(stock)` up front.
- **`get_sec_filings` keeps one job: reading a filing** (its text, or `find` a sentence in it). Listing filings is `get_events(types: [filing])`.
- **The trigger run** keeps its calendar read, now as `get_events`. The Oct 5 NVDA replay condition still applies to removing it.

### 2.3 Situations come with the stock's read, for every agent
- **Delete the situations instruction part** from the trigger run and the Writer. `get_theses` at row and full carries what each situation asks, for every stock, with no exception.
- **Delete `NOT_FOR_THE_TRIGGER_RUN` and the run-type filter in `guidanceCodes`.** They are dead code: trigger runs fire only on held or watched stocks (`trigger-evaluator.ts:382`), so a trigger run never reads a sold one.
- **This retires the one exception in PRINCIPLES "Never"** (code choosing instruction text by a stock's state). That line and CLAUDE.md's situations bullet are updated.
- **The Nov 18 scored placement** (NVDA 6 of 6 at the end of the instructions, against 3 of 6): the live check decides, not a paid re-run.

### 2.4 How a call up front reaches the agent
- **The engine makes each call itself, before the model starts.** It runs the tool from the full registry with the run's context, whether or not the tool is on the agent's list. The list only decides what the agent may call later.
- **Each call goes in as a real earlier tool call and its result.** The agent sees its own call, and the run page draws it with the tool rows it already has; there is no new UI. First check that the model API accepts a call the model didn't make, including one for a tool not on the agent's list. Where it doesn't, fall back to the reply as text under the exact call.
- **The exact call:** the real call with its real arguments (the thesis id, every status), never a simplified label.
- **Cache order:**
  1. the instructions;
  2. the calls that are the same on every run (the analyst's playbooks);
  3. the date, and the calls that change;
  4. the message.

  The time of a read goes inside its reply (`asOf`), not in a heading ahead of the stable part.

### 2.5 `get_playbooks`
- **One tool.** It replaces the two playbook blocks and `read_knowledge_library`'s playbook topic. Its reply is each playbook's words and triggers: the fields Settings > Playbook shows, nothing else.
- **No record in it.** Today the block adds its own summary of how each playbook's trades did (`recordByPlaybook`), and `get_positions` grouped by playbook sums the same closed trades another way. One summary: `get_positions(group: playbook)`, up front where picking a playbook is the decision (the morning run, the Writer). Which triggers a stock has is the stock's own read, not a mark in this one.
- **The order:** given a stock, the analyst's playbooks come first and the stock's own after them. That keeps the shared part cached between runs.
- **`read_knowledge_library`** keeps only the builders' catalogs.
- **PRINCIPLES §4** ("every run opens with its strategy, then the job, then the playbooks") is updated to the new order in the same PR.
- **The Writer's scored placement:** the live check decides, as in 2.3.

### 2.6 `get_analysts`
- **One tool.** It replaces `list_analysts` and `read_analyst_config`, and the blocks `analyst_room`, `other_analysts` and the account's `the_analyst`.
- **`line`** gives each analyst's room. **`full`** gives the brief.
- **The analyst's own brief** stays in its instructions, not as a call.
- **The room shows on every stock, held ones included.** Today it is hidden on a held stock (`the-analyst.ts:25`). This is a stated behaviour change.

### 2.7 No `get_notes`
- **Why not:** the Market Reviewer's notes are saved in each stock's Activity, which `get_theses` returns. A notes tool would be a second way to read the same thing.
- **Delete the `reviewer_notes` block.** The Market Reviewer's own last write-up (`get_writeups`) says what it covered, and its note on a stock is in that stock's read.
- **Live check:** does it repeat a note it wrote in the last 5 days? If it does, the fix is a filter on `get_theses`, not a new tool.

### 2.8 The discovery send limit is in the run's message
`sendsPerRun` is a setting of each discovery agent per account, not of the analyst. The schedule's kickoff message says it ("send up to 3 tonight"). Nothing goes on the analyst. The analyst's free slots still come from `get_analysts`.

### 2.9 The rest
- **`get_market_context`:** one read of the market. `detail: full` adds the industries, and the account agents read full.
- **`get_writeups`:** replaces the digests and the three write-up blocks.
- **What waits: one query, one rule.** Today the stock table's "Waiting for you" cell drops a trade at its close (`notExpired`, `work-inputs.ts:315`), and `get_trades` has no time check and lists it until the sweep, up to 30 minutes later (`get-trades.ts:106`). One query with one rule (a trade ends at its close), written once, by `get_trades`' code: `get_theses`' line shows the "Waiting for you" cell as `get_trades`' line for that stock, inside the read it always goes with, as it shows `get_stocks`' reply (2.1). An agent that gets the book's lines up front does not also get `get_trades(waiting, line)`; the Portfolio Manager gets `get_trades(waiting)` at full for the reasons, a deeper read of the same query. `get_trades(waiting)` replaces `waiting_trades`, with the 50 cap lifted.
- **`get_portfolio`:** defined again with the snapshot's writer.
- **The trade we're in:** `the_trade` becomes `get_positions(stock, full)` plus `get_trades` by the position's id (the buy, the adds and the trims, each with its reason). The moves are the stock's Activity. No edit to `get_positions`: full carries none of these today (`position-line.ts:251`), and adding them would be a second reader of the same orders.
- **`get_picks`:** for the look back.
- **`portfolio_digest`:** deleted.

### 2.10 The trigger run's stock up front: row or full (the one question for the owner)
**Question: does the trigger run get its own stock up front at row (as today, your call of Dec 10) or at full?** Recommendation: full. PR 6 builds what you pick, and ER-139 closes on PR 6 and its live check.

What the 42 trigger runs from Dec 10 to Dec 16 did (`ER-189-trigger-reread.md` in the shared notes):
- **They weren't re-reading what they had.** 33 were given the row. 18 of them read their stock again, and 17 of those 18 asked for full. Only 1 of all 22 re-reads was an exact repeat (ABBV, Dec 11, at row). The row itself points to full: its Activity ends with the `get_theses(…, detail: "full")` call, and a cut opinion ends with "…".
- **They read deeper after reading a filing.** 14 of the 18 had just called `get_sec_filings`, and every review fire that re-read had read a filing first.
- **What they used from full.** In a sample of 12 runs (Dec 15 and 16), 6 reused figures found only in full (MA's $16.52 and $8.76, V's $12.1 and $13.27). In 5 of the 6 the figures came from the opinion's later paragraphs. Some also used the bull and bear cases (5), older Activity (3), the company (2) and a trigger's reason (1). The other 6 showed nothing only full gives. This is matched words, not proof the decision turned on them.
- **The opinion is rewritten whole.** `write_note` replaces the stored opinion, which averages 3.5 paragraphs (2,164 characters). Runs that didn't read full wrote 1.0 paragraph on average (705 characters, 13 runs); runs that did wrote 2.4 (1,134 characters, 15 runs). A run that hasn't read the whole opinion shortens it.
- **Fire types:** the runs that didn't re-read split the same way as those that did (buy 7 against 8, review 8 against 9). No fire type needed less.
- **Cost:** the row averages 8.6k characters; full is about 9k more as the model reads it, about 2.3k tokens a step. That adds about 8.5k tokens across the 15 runs that never read it. It saves a round trip and a second copy of the row on the 18 that did. Net tokens are about even.

No middle depth: the deciding section is the whole opinion, which full already holds. A new depth isn't needed when the existing one costs about the same. If you pick full, PR 6 also changes `trigger-run.md`'s "read it again only for a later price".

### 2.11 The chat (ER-200)
- **The owner's call, Dec 16:** core portfolio context (his money, his holdings), and nothing the agents change under him while he talks.
- **A correction to the Dec 16 reasoning.** The chat already rebuilds its context on every message (`buildConversation`, `app/api/agent/[mode]/route.ts:744`): only the newest message carries it (`withNewestParts`), and tool results older than 15 minutes are blanked (`hideOldLookups`). What it held on Dec 16 was current. What went wrong: the owner couldn't see the read or its time, and the chat held the waiting trades under another name than `get_trades`, so it answered without calling the tool.
- **Up front on every message, shown as calls with their time:** `get_portfolio()` (the money, the sectors and industries) and `get_positions(status: open)` (each holding's shares, cost, price now, gain, share of the account, analyst and playbook). The same two pinned or not: what a trade does to the whole book is the account's.
- **Up front as today:** pinned, the analyst's brief in the instructions; at the portfolio level, `get_analysts(line)`.
- **Read when needed:** `get_theses` (stocks, watches, situations), `get_trades` (what waits), `get_market_context` (new to it), `get_writeups` (the 9:00 digest), `get_events`, `get_playbooks`.
- **Gone from every message:** the stock table with its waiting cell, the market numbers and the digest: about 15k characters a message.
- **Why `get_positions` and not `get_theses(held, line)`:** the chat needs the money in each holding, not each thesis, and held lines leave out the waiting buys, which sit on watches. What waits it reads fresh with `get_trades`. The digest takes the same shape.

## 3. Every context block

| Context block today | Decision | Becomes | Change to the tool |
|---|---|---|---|
| `the_stock_row` | Merge | `get_theses(stock, full or row, stock_data: full)`, the owner's pick (2.10) | `get_theses` gains `stock_data` (2.1) |
| `the_stock` | Merge | `get_theses(stock, full, stock_data: full)`, for a new stock too | Same; with no thesis it returns `get_stocks`' reply (2.1) |
| `stock_data` | Merge | inside the read above, as `get_stocks`' reply | `get_stocks` at full takes the one writer (2.1) |
| `the_book` (one analyst) | Merge | `get_theses(analyst, line)` + `get_theses(analyst, the situations, row)` | None |
| `the_book_lines` | Merge | `get_theses(analyst, line)` | None |
| `the_book` (account) | Merge | `get_theses(all, line)` | Reads through the tool (today its own query to the stock table, same writer) |
| `situations` | Delete | carried by `get_theses` at row and full | Run-type filter deleted (2.3) |
| `this_week` | Merge | `get_events(stocks, past 7 days)` | New tool (2.2) |
| `headlines` | Merge | `get_events(types: [news])` | Same |
| `market_numbers` | Merge | `get_market_context()` | None: the same loader and writer |
| `industries` | Merge | `get_market_context(detail: full)` | Full adds the industries |
| `market_digest`, `manager_writeup`, `look_back_writeup`, `reviewer_writeup` | Merge | `get_writeups(who, latest)` | The digest's stripped links and headings go |
| `portfolio_digest` | Delete | — | No agent uses it |
| `waiting_trades` | Merge | `get_trades(waiting)` | One query and one rule for what waits; the 50 cap lifted (2.9) |
| `portfolio` | Merge | `get_portfolio()` | Defined again (deleted Dec 10) |
| `playbooks`, `the_playbook` | Merge, 2 into 1 | `get_playbooks(analyst, stock?)`; how each did is `get_positions(group: playbook)` | New tool, words and triggers only (2.5) |
| `analyst_room`, `other_analysts`, `the_analyst` (account) | Merge, 3 into 1 | `get_analysts(line)` | New tool (2.6) |
| `the_analyst` (an analyst's own run) | Keep | the brief, in the instructions | Not a call |
| `the_trade` | Merge | `get_positions(stock, full)` + `get_trades(position)`; the moves are in the stock's Activity | None (2.9) |
| `discovery_picks` | Merge | `get_picks()` | New tool, today's loader |
| `reviewer_notes` | Delete | each stock's Activity, in `get_theses` | None (2.7) |
| message | Keep | the fire, the brief, the schedule; discovery's says its send limit | Not a call (2.8) |

25 blocks, 3 deleted. The rest become calls of 11 tools:
- 7 exist: `get_stocks`, `get_theses`, `get_market_context`, `get_writeups`, `get_trades`, `get_positions`, and `get_portfolio`, defined again.
- 4 are new: `get_events`, `get_playbooks`, `get_analysts`, `get_picks`.

## 4. Tool changes

| Tool | Change |
|---|---|
| `get_stocks` | Full takes the one writer, with the Writer's sections. |
| `get_theses` | No market fields, position figures or waiting cell of its own: each is the owning tool's line, by its code, inside this read (§1, who owns each fact). `stock_data: line \| full` brings in `get_stocks`' reply. A stock with no thesis returns `get_stocks`' reply. Situations on every stock at row and full. |
| `get_events` | New: reports, filings, FDA decisions and news, past or coming, for tickers, one analyst's stocks or all of ours. |
| `get_catalyst_calendar` | Deleted; FDA decisions are `get_events`. |
| `get_sec_filings` | Reads one filing; listing is `get_events`. |
| `get_playbooks` | New; replaces two blocks and the library's playbook topic. Words and triggers only. |
| `read_knowledge_library` | Keeps only the builders' catalogs. |
| `get_analysts` | New; replaces `list_analysts` and `read_analyst_config`. |
| `get_market_context` | `detail: full` adds the industries. |
| `get_writeups` | Replaces the digests and the write-up blocks. |
| `get_trades` | What waits is one query with one rule (it ends at its close); the 50 cap is lifted. |
| `get_portfolio` | Defined again with the snapshot's writer. |
| `get_positions` | No change. It is the one holdings read, and `group: playbook` is the one record of how each playbook's trades did. |
| `get_picks` | New, for the look back. |

## 5. Every agent

| Agent | Context blocks today | Calls up front after | Change to its tool list | Gone for this agent |
|---|---|---|---|---|
| Morning run | analyst_room, market_numbers, market_digest, portfolio, the_book, this_week, playbooks, other_analysts | `get_playbooks(analyst)`, `get_positions(group: playbook)`, `get_analysts(own, line)`, `get_market_context`, `get_writeups(Market Reviewer)`, `get_portfolio`, `get_theses(analyst, line)`, `get_theses(analyst, the situations, row)`, `get_events(analyst's stocks, past 7 days)` | — | the other analysts |
| Trigger run | instructions: playbooks, the_playbook, situations; analyst_room, market_numbers, portfolio, the_stock_row, stock_data, other_analysts | `get_playbooks(analyst, stock)`, `get_analysts(own, line)`, `get_market_context`, `get_portfolio`, `get_theses(stock, full, stock_data: full)` (recommended; row today, the owner's pick, 2.10) | `get_events` in place of `get_catalyst_calendar` | situations as instructions (they come with the read); the other analysts |
| Writer | instructions: playbooks, the_playbook, situations; market_numbers, the_stock, stock_data | `get_playbooks(analyst, stock)`, `get_positions(group: playbook)`, `get_theses(stock, full, stock_data: full)` (a new stock too) | — | situations as instructions; the market numbers (no decision uses them) |
| Holding refresh | instructions: playbooks, the_playbook; market_numbers, the_stock, stock_data, the_trade, other_analysts | the Writer's, plus `get_positions(stock, full)`, `get_trades(position)`, `get_analysts(line)` | — | the market numbers |
| After the buy | the_stock, stock_data, the_playbook, playbooks | `get_playbooks(analyst, stock)`, `get_theses(stock, full, stock_data: full)` | loses `get_stocks` | — |
| Post-trade write-up | market_numbers, the_stock, the_playbook | `get_playbooks(stock)`, `get_market_context`, `get_theses(stock, full)` (its price comes with it) | gains `get_events`, `get_sec_filings` | — |
| Portfolio Manager | market_numbers, industries, market_digest, portfolio, the_analyst, the_book, waiting_trades, manager_writeup, look_back_writeup | `get_market_context(full)`, `get_writeups(Market Reviewer)`, `get_portfolio`, `get_analysts(line)`, `get_theses(all, line)`, `get_trades(waiting)`, `get_writeups(itself)`, `get_writeups(look back)` | gains `get_playbooks`, `get_analysts` | — |
| Market Reviewer | market_numbers, industries, portfolio, the_book, this_week, headlines, reviewer_notes, reviewer_writeup | `get_market_context(full)`, `get_theses(all, line)`, `get_events(ours; news since the last close; reports and filings, 7 days)`, `get_writeups(itself)` | — | the portfolio (each holding's share is on its line); its notes as a list (2.7) |
| Portfolio digest | portfolio, the_book, waiting_trades | `get_portfolio()`, `get_positions(open)`, `get_trades(waiting, line)`: the owner's money and what waits, the chat's shape; it needs no thesis | — | the book's lines (a waiting buy sits on a watch, which held lines leave out); the waiting trades' reasons |
| Look back | market_numbers, industries, portfolio, the_analyst, the_book, manager_writeup, look_back_writeup, discovery_picks | `get_trades(this week)`, `get_market_context(full)`, `get_analysts(line)`, `get_theses(all, line)`, `get_writeups(Portfolio Manager)`, `get_writeups(itself)`, `get_picks` | `get_playbooks`, `get_analysts` replace `read_knowledge_library`, `read_analyst_config` | the portfolio (no step reads it) |
| Chat | instructions: the_analyst; on every message: market_numbers, market_digest, portfolio, the_book | on every message, as calls with their time: `get_portfolio()`, `get_positions(open)`; as today: pinned, the analyst's brief; at the portfolio level, `get_analysts(line)` (2.11) | gains `get_market_context`, `get_portfolio`, `get_events` | the stock table with its waiting cell, the market numbers and the digest on every message (about 15k characters a message) |
| Discovery (5) | analyst_room, the_book_lines, playbooks | `get_playbooks(analyst)`, `get_analysts(own, line)`; the send limit in the message | `get_events` in place of `get_catalyst_calendar` | the book's lines, for 4 of 5 |

On discovery: four of the five screen with `ours: leave_out`, and each result says our status. Note that `get_stocks` keeps our stocks by default; it doesn't leave them out. Quality bench keeps `get_theses(analyst, line)`.

## 6. The evidence

Four studies on Dec 16. All read only; nothing was run or scored. The files are in the Expert Review sessions' shared notes folder (`side-session-notes/local_669a7f91…/`):
- `ER-189-inventory.md`: every agent record, the 25 context ids with their loader and writer, and the 32 tools, with file:line.
- `ER-189-usage.md`: every tool call in the 88 production runs from Dec 10, 16:30 UTC to Dec 16.
- `ER-189-needs-trading.md` and `ER-189-needs-account.md`: for each agent, which decision uses each block and tool, quoting the sentence in its instructions.

What the runs show:
- **The trigger run** read its own stock again in 22 of 42 runs, 7 of 14 on Dec 16, after #1546. 21 of the 22 asked for full after being given the row: a deeper read, not a repeat (2.10).
- **The morning run** read stocks in full in 8 of 12 runs. That is the tool used as meant, not a re-read.
- **Never called:** `read_analyst_config`, `get_market_context`, `get_writeups`.
- **Average input tokens a run:** morning 265k, Writer 219k, chat 199k, look back 189k, Portfolio Manager 168k, discovery 116k, trigger 115k, After the buy 81k, Market Reviewer 74k, digest 18k.
- **Small samples:** Portfolio Manager 1 run, look back 2, After the buy 2, Holding refresh 0.

## 7. The PR order, in rounds

17 PRs, built by parallel sessions in rounds of at most 3:
- **Round 1:** PR 0 (engine), PR 1 (`get_stocks` full), PR 2 (`get_events`).
- **Round 2:** PR 3 (`get_theses`, after 1), PR 4 (`get_analysts`), PR 5 (`get_playbooks`).
- **Round 3:** PR 6 (the stock and the book, after 0 and 3), PR 7 (`get_portfolio`), PR 9 (`get_picks`).
- **Then one at a time:** 8, 10, 11 (the chat), 12, 13, 14, 15, 16. Each changes agents' records or words, and they all write the same shared files.

No two PRs in a round write the same file, except `lib/agent/tools/index.ts`: a new tool adds two lines there, and the second PR to merge rebases them.

Every PR: its layer on its first line; the sentences in the agents' files that name what it moves (about 30 in all name a part by where it sits); its guide pages; the free `--inputs-only` build before and after, read agent by agent; no paid scoring; CI judges (no local jest or tsc); the owner's click.

**Shared files.** Every record PR (R) writes: the agents' records and files in `lib/agent/engine/agents/`, `lib/agent/context/index.ts` and `bundles.ts`, `lib/agent/modes.ts`, `lib/agent/prompt-size.test.ts`, the wire goldens in `lib/agent/__fixtures__`, the three-parts fixtures in `lib/agent/engine/__fixtures__`, and `docs/guide/agents/`.

| Round | PR | Layer | What | Needs | Files (beyond the shared ones for R) | Closes |
|---|---|---|---|---|---|---|
| 1 | 0 | Context (engine) | A record lists calls; the engine runs them from the registry and puts them in as real earlier calls (or the exact call as text where the API refuses), in the cache order of 2.4, with no condition on the stock's state. No request changes. | — | `lib/agent/engine/` (build, engine, run, types, parts, instructions), `lib/agent/context/fact.ts`, the three-parts fixtures, CLAUDE.md, `docs/PRINCIPLES.md` (§3, §4, "Never"), `docs/guide/concepts/agents.md` | — |
| 1 | 1 | Tool | `get_stocks` at full takes the one writer (the Writer's sections). Measure vendor calls and seconds for 10 stocks. | — | `lib/agent/tools/get-stocks.ts` and its test, `lib/agent/thesis-research/format-data-block.ts`, `pull-data.ts`, `lib/agent/run-thesis-writer.ts` | — |
| 1 | 2 | Tool | `get_events`, new; `get_sec_filings` keeps reading. | — | new `lib/agent/tools/get-events.ts` and test, `lib/agent/tools/index.ts`, `get-sec-filings.ts` | — |
| 2 | 3 | Tool | `get_theses`: no market fields, position figures or waiting cell of its own; `stock_data`; each owned fact by its owner's code (§1); a stock with no thesis returns `get_stocks`' reply. What waits is one query with one rule. | 1 | `lib/agent/tools/get-theses.ts` and its tests, `get-trades.ts`, `get-positions.ts`, `position-line.ts`, `lib/agent/work-inputs.ts`, `lib/agent/stock-part.ts` | — |
| 2 | 4 | Tool | `get_analysts`, new (`line` with the room, `full` with the brief). | — | new `lib/agent/tools/get-analysts.ts` and test, `lib/agent/tools/index.ts` | — |
| 2 | 5 | Tool | `get_playbooks`, new: words and triggers only, the analyst's first, then the stock's own; the library keeps the builders' catalogs. | — | new `lib/agent/tools/get-playbooks.ts` and test, `lib/agent/tools/index.ts`, `read-knowledge-library.ts` | — |
| 3 | 6 | R | The stock and the book as calls, the trigger run's at the depth the owner picks (2.10); `stock_data` and the account book's own query go. | 0, 3 | `lib/agent/context/the-stock.ts`, `the-book.ts`, `stock-data.ts`, `rows.ts`, `lib/inngest/functions/tactical-run.ts`, `after-buy-run.ts` | ER-139 (with its live check) |
| 3 | 7 | Tool | `get_portfolio`, defined again with the snapshot's writer. | — | new `lib/agent/tools/get-portfolio.ts`, `lib/agent/tools/index.ts`, `lib/agent/portfolio-block.ts` | — |
| 3 | 9 | Tool | `get_picks`, new. | — | new `lib/agent/tools/get-picks.ts`, `lib/agent/tools/index.ts` | — |
| then | 8 | R | Events as calls: `this_week` and `headlines` go; `get_catalyst_calendar` deleted from every list. | 2, 6 | `lib/agent/context/this-week.ts`, `headlines.ts`, `lib/agent/tools/get-catalyst-calendar.ts` | — |
| then | 10 | R | The market, the write-ups, `get_portfolio` and what waits as calls; `industries` into `get_market_context(full)`. | 7, 8 | `lib/agent/context/market-and-portfolio.ts`, `industries.ts`, `writeups.ts`, `waiting-trades.ts`, `lib/agent/tools/get-market-context.ts`, `get-writeups.ts` | — |
| then | 11 | R | The chat (2.11): its record, its tool list, the four sentences in `chat.md` (lines 5, 7, 13, 35). | 10 | `lib/agent/engine/agents/chat.ts`, `chat.md`, `app/api/agent/[mode]/route.ts` | ER-200 |
| then | 12 | R | The analysts as calls; the send limit in the discovery kickoff. | 4, 11 | `lib/agent/context/the-analyst.ts`, `other-analysts.ts`, `lib/agent/engine/schedule.ts`, `list-analysts.ts` and `read-analyst-config.ts` deleted | — |
| then | 13 | R | The playbooks as calls; `get_positions(group: playbook)` up front for the morning run and the Writer. | 5, 12 | `lib/agent/context/playbooks.ts`, `lib/performance/setup-scorecard.ts` | — |
| then | 14 | R | Situations: the instruction part and the run-type filter deleted. | 13 | `lib/agent/context/situations.ts`, `lib/agent/situations.ts`, `docs/guide/concepts/situations.md`, CLAUDE.md's situations bullet | ER-179 |
| then | 15 | R | The rest: `the_trade` as `get_positions(stock, full)` plus `get_trades(position)`; `get_picks` up front for the look back; `reviewer_notes` and `portfolio_digest` deleted. | 9, 14 | `lib/agent/context/the-trade.ts`, `discovery-picks.ts`, `reviewer-notes.ts` | — |
| then | 16 | Training | The #1537 and #1546 sentences come out; `reading-stocks.md` says once that a call up front is already read. | 15 | `lib/agent/engine/agents/morning-run.md`, `trigger-run.md`, `reading-stocks.md` | ER-189 |

## 8. Checks

- **Before each merge:** the free `--inputs-only` build, before and after, read agent by agent. No paid scoring.
- **On live runs:**
  - exact repeats: the same tool, arguments and depth as a call made up front;
  - input tokens and steps per run, against Dec 16 (§6);
  - vendor calls and seconds for full reads;
  - whether the Market Reviewer repeats a note;
  - whether every morning-run situation is answered;
  - whether the chat calls `get_trades` when asked what waits.

## 9. What it reverses

- The situations' scored placement (Nov 18) and the Writer's scored playbooks placement. The live check decides both.
- PRINCIPLES "Never"'s one exception (code choosing instruction text by a stock's state), and CLAUDE.md's situations bullet.
- PRINCIPLES §4's order: strategy, job, playbooks.
- The room split out for a stable prefix (Dec 10, #1448), and the room hidden on a held stock. The cache order of 2.4 keeps the prefix.
- Expert review 5.3-7, which took tool names out of headings. The agent now sees the real call.
- ONE_SHAPE.md §13's hold on the stock's data.
- The sentences #1537 and #1546 put in the morning and trigger runs' files.
- The playbook block's own record of how each did (`recordByPlaybook`), and the marks of the stock's lines on its playbook.
- The stock table's "Waiting for you" cell, and its own rule for when a trade ends.

## 10. Not settled, checked in its PR

- **PR 0:** whether the model API accepts a call the model didn't make, including one for a tool not on the agent's list.
- **PR 1:** whether `get_stocks` at full is fast enough for 10 stocks.
- **PR 2:** which part of the reports leaves `get_stocks` (2.2).
- **After PR 15, live:** whether the Market Reviewer repeats a note.

## 11. Out of this plan (each its own tracker issue)

- **Tool-list changes this plan doesn't cause:**
  - the trigger run gaining `set_catalyst_date` and losing `wait_for_thesis_refresh`;
  - the Portfolio Manager losing `get_writeups`.
- **Found in passing:**
  - the chat lacks `withdraw_trade` and `propose_move`, which its instructions offer;
  - second look may lack the report day's low past 10 sessions;
  - `parts.ts` says the stock's data has headlines, and it has none.
