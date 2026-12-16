# What an agent is given up front is a tool call: one tool for each job, one code for each fact

Expert Review ER-189, Dec 16, 2026, with the owner's decisions of the same day. Nothing is built. Each PR in §7 needs the owner's click.

**Today:** agents start with 25 hand-made context blocks. Each has its own name and loader, and most are slices of a tool the agent also holds:
- "The stock" is `get_theses` printed under another heading.
- "The market numbers" are `get_market_context`'s text word for word.
- "The stock's data" is a third writer, with more sections than `get_stocks`.

The agent isn't told it already holds a tool's reply, so it calls the tool again. The trigger run read its own stock again in full in 22 of 42 runs from Dec 10 to Dec 16, and in 7 of 14 on Dec 16.

**After:** each agent's record lists tool calls. The engine makes them before the model starts and puts them in as real earlier calls with their replies. Each fact has one tool and one writer. Three things are not calls: the agent's instructions file, the analyst's own brief in it, and the message that starts the run.

## 1. The standard every tool is held to

From Anthropic's "Writing tools for agents" and "Effective context engineering", and OpenAI's function-calling guide:
- **A tool matches a job the agent does, not a data source.** Calls that always happen together become one call. OpenAI's guide says to combine functions that are always called in sequence.
- **No two tools return the same fact.** When they overlap, agents call both.
- **One `detail` argument sets how much comes back.** Never a second tool for more.
- **Up front is only what the agent needs at step one of every run**, like Claude Code's CLAUDE.md. Everything else is fetched when needed.
- **What goes up front is that tool's real reply, shown as the call that made it.**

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
  - the report list inside the stock's data.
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
- **One tool.** It replaces the two playbook blocks and `read_knowledge_library`'s playbook topic. Its reply is each playbook's words and triggers, with our record on it.
- **The order:** given a stock, the analyst's playbooks come first and the stock's own after them, marked on the stock. That keeps the shared part cached between runs.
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
- **`get_trades(waiting)`:** replaces `waiting_trades`, with the 50 cap lifted.
- **`get_portfolio`:** defined again with the snapshot's writer.
- **`get_positions` at full:** replaces `the_trade` once full carries the buy's reason, the adds, the moves and the playbook at the buy. Checked in its PR.
- **`get_picks`:** for the look back.
- **`portfolio_digest`:** deleted.

## 3. Every context block

| Context block today | Decision | Becomes | Change to the tool |
|---|---|---|---|
| `the_stock_row` | Merge | `get_theses(stock, row, stock_data: full)` | `get_theses` gains `stock_data` (2.1) |
| `the_stock` | Merge | `get_theses(stock, full, stock_data: full)`; a stock with no thesis: `get_stocks(stock, full)` | Same |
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
| `waiting_trades` | Merge | `get_trades(waiting)` | The 50 cap lifted |
| `portfolio` | Merge | `get_portfolio()` | Defined again (deleted Dec 10) |
| `playbooks`, `the_playbook` | Merge, 2 into 1 | `get_playbooks(analyst, stock?)` | New tool (2.5) |
| `analyst_room`, `other_analysts`, `the_analyst` (account) | Merge, 3 into 1 | `get_analysts(line)` | New tool (2.6) |
| `the_analyst` (an analyst's own run) | Keep | the brief, in the instructions | Not a call |
| `the_trade` | Merge | `get_positions(stock, full)` | Full gains the buy's reason, adds, moves and the playbook at the buy |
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
| `get_theses` | No market fields of its own. `stock_data: line \| full` brings in `get_stocks`' reply. Situations on every stock at row and full. |
| `get_events` | New: reports, filings, FDA decisions and news, past or coming, for tickers, one analyst's stocks or all of ours. |
| `get_catalyst_calendar` | Deleted; FDA decisions are `get_events`. |
| `get_sec_filings` | Reads one filing; listing is `get_events`. |
| `get_playbooks` | New; replaces two blocks and the library's playbook topic. |
| `read_knowledge_library` | Keeps only the builders' catalogs. |
| `get_analysts` | New; replaces `list_analysts` and `read_analyst_config`. |
| `get_market_context` | `detail: full` adds the industries. |
| `get_writeups` | Replaces the digests and the write-up blocks. |
| `get_trades` | The 50 cap is lifted for the waiting trades. |
| `get_portfolio` | Defined again with the snapshot's writer. |
| `get_positions` | Full gains the buy's reason, the adds, the moves and the playbook at the buy. |
| `get_picks` | New, for the look back. |

## 5. Every agent

| Agent | Context blocks today | Calls up front after | Change to its tool list | Gone for this agent |
|---|---|---|---|---|
| Morning run | analyst_room, market_numbers, market_digest, portfolio, the_book, this_week, playbooks, other_analysts | `get_playbooks(analyst)`, `get_analysts(own, line)`, `get_market_context`, `get_writeups(Market Reviewer)`, `get_portfolio`, `get_theses(analyst, line)`, `get_theses(analyst, the situations, row)`, `get_events(analyst's stocks, past 7 days)` | — | the other analysts |
| Trigger run | instructions: playbooks, the_playbook, situations; analyst_room, market_numbers, portfolio, the_stock_row, stock_data, other_analysts | `get_playbooks(analyst, stock)`, `get_analysts(own, line)`, `get_market_context`, `get_portfolio`, `get_theses(stock, row, stock_data: full)` | `get_events` in place of `get_catalyst_calendar` | situations as instructions (they come with the read); the other analysts |
| Writer | instructions: playbooks, the_playbook, situations; market_numbers, the_stock, stock_data | `get_playbooks(analyst, stock)`, `get_theses(stock, full, stock_data: full)`; a new stock: `get_stocks(stock, full)` | — | situations as instructions; the market numbers (no decision uses them) |
| Holding refresh | instructions: playbooks, the_playbook; market_numbers, the_stock, stock_data, the_trade, other_analysts | the Writer's, plus `get_positions(stock, full)`, `get_analysts(line)` | — | the market numbers |
| After the buy | the_stock, stock_data, the_playbook, playbooks | `get_playbooks(analyst, stock)`, `get_theses(stock, full, stock_data: full)` | loses `get_stocks` | — |
| Post-trade write-up | market_numbers, the_stock, the_playbook | `get_playbooks(stock)`, `get_market_context`, `get_theses(stock, full)` (its price comes with it) | gains `get_events`, `get_sec_filings` | — |
| Portfolio Manager | market_numbers, industries, market_digest, portfolio, the_analyst, the_book, waiting_trades, manager_writeup, look_back_writeup | `get_market_context(full)`, `get_writeups(Market Reviewer)`, `get_portfolio`, `get_analysts(line)`, `get_theses(all, line)`, `get_trades(waiting)`, `get_writeups(itself)`, `get_writeups(look back)` | gains `get_playbooks`, `get_analysts` | — |
| Market Reviewer | market_numbers, industries, portfolio, the_book, this_week, headlines, reviewer_notes, reviewer_writeup | `get_market_context(full)`, `get_theses(all, line)`, `get_events(ours; news since the last close; reports and filings, 7 days)`, `get_writeups(itself)` | — | the portfolio (each holding's share is on its line); its notes as a list (2.7) |
| Portfolio digest | portfolio, the_book, waiting_trades | `get_portfolio`, `get_theses(held, line)`, `get_trades(waiting, line)` | — | the watches' lines; the waiting trades' reasons |
| Look back | market_numbers, industries, portfolio, the_analyst, the_book, manager_writeup, look_back_writeup, discovery_picks | `get_trades(this week)`, `get_market_context(full)`, `get_analysts(line)`, `get_theses(all, line)`, `get_writeups(Portfolio Manager)`, `get_writeups(itself)`, `get_picks` | `get_playbooks`, `get_analysts` replace `read_knowledge_library`, `read_analyst_config` | the portfolio (no step reads it) |
| Chat | instructions: the_analyst; on every message: market_numbers, market_digest, portfolio, the_book | stable only (ER-200): pinned, the analyst's brief; at the portfolio level, `get_analysts(line)`; and `get_writeups(Market Reviewer)` | gains `get_market_context`, `get_portfolio`, `get_events` | the book, the portfolio and the market numbers on every message: they change while you talk (about 15k characters a message) |
| Discovery (5) | analyst_room, the_book_lines, playbooks | `get_playbooks(analyst)`, `get_analysts(own, line)`; the send limit in the message | `get_events` in place of `get_catalyst_calendar` | the book's lines, for 4 of 5 |

On discovery: four of the five screen with `ours: leave_out`, and each result says our status. Note that `get_stocks` keeps our stocks by default; it doesn't leave them out. Quality bench keeps `get_theses(analyst, line)`.

## 6. The evidence

Four studies on Dec 16. All read only; nothing was run or scored. The files are in the Expert Review sessions' shared notes folder (`side-session-notes/local_669a7f91…/`):
- `ER-189-inventory.md`: every agent record, the 25 context ids with their loader and writer, and the 32 tools, with file:line.
- `ER-189-usage.md`: every tool call in the 88 production runs from Dec 10, 16:30 UTC to Dec 16.
- `ER-189-needs-trading.md` and `ER-189-needs-account.md`: for each agent, which decision uses each block and tool, quoting the sentence in its instructions.

What the runs show:
- **The trigger run** read its own stock again in full in 22 of 42 runs, 7 of 14 on Dec 16, after #1546.
- **The morning run** read stocks in full in 8 of 12 runs. That is the tool used as meant, not a re-read.
- **Never called:** `read_analyst_config`, `get_market_context`, `get_writeups`.
- **Average input tokens a run:** morning 265k, Writer 219k, chat 199k, look back 189k, Portfolio Manager 168k, discovery 116k, trigger 115k, After the buy 81k, Market Reviewer 74k, digest 18k.
- **Small samples:** Portfolio Manager 1 run, look back 2, After the buy 2, Holding refresh 0.

## 7. The PR order

One read or one tool per PR, 11 in all. Each PR's first line names its layer, it updates its guide pages, and it needs the owner's click.
0. **Engine:** a record lists calls. The engine runs them from the registry and puts them in as real earlier calls, or as the exact call in text where the API refuses one. It keeps the cache order of 2.4. Docs: CLAUDE.md ("Agents: how they're built", Context), PRINCIPLES §3, §4 and "Never", the guide. No request changes.
1. **Tool:** `get_stocks` at full takes the one writer. Measure vendor calls and seconds.
2. **Tool:** `get_theses` has no market fields of its own, and `stock_data` brings in `get_stocks`' reply.
3. **Context:** the stock and the book as calls.
4. **Tool:** `get_events`. `this_week`, `headlines` and `get_catalyst_calendar` go, and `get_sec_filings` becomes the reader.
5. **Context:** the market, the write-ups, the waiting trades and `get_portfolio`.
6. **Tool:** `get_analysts`, with the send limit in the discovery message.
7. **Tool:** `get_playbooks`, in the order of 2.5.
8. **Context:** the situations instruction part and the run-type filter deleted.
9. **The rest:** `get_positions` at full and `get_picks`; `reviewer_notes` and `portfolio_digest` deleted.
10. **Training:** each agent's file names its calls. `reading-stocks.md` says once that a call up front is already read. The sentences from #1537 and #1546 come out.

## 8. Checks

- **Before each merge:** the free `--inputs-only` build, before and after, read agent by agent. No paid scoring.
- **On live runs:**
  - re-reads of a stock already given (22 of 42 today);
  - input tokens and steps per run, against Dec 16 (§6);
  - vendor calls and seconds for full reads;
  - whether the Market Reviewer repeats a note;
  - whether every morning-run situation is answered.
- **The trigger run:** if it still reads its stock in full in about half its runs, give it `detail: full` up front.

## 9. What it reverses

- The situations' scored placement (Nov 18) and the Writer's scored playbooks placement. The live check decides both.
- PRINCIPLES "Never"'s one exception (code choosing instruction text by a stock's state), and CLAUDE.md's situations bullet.
- PRINCIPLES §4's order: strategy, job, playbooks.
- The room split out for a stable prefix (Dec 10, #1448), and the room hidden on a held stock. The cache order of 2.4 keeps the prefix.
- Expert review 5.3-7, which took tool names out of headings. The agent now sees the real call.
- ONE_SHAPE.md §13's hold on the stock's data.
- The sentences #1537 and #1546 put in the morning and trigger runs' files.

## 10. Not settled, checked in its PR

- **PR 0:** whether the model API accepts a call the model didn't make, including one for a tool not on the agent's list.
- **PR 1:** whether `get_stocks` at full is fast enough for 10 stocks.
- **PR 9:** whether `get_positions` at full carries all that `the_trade` does.
- **After PR 9, live:** whether the Market Reviewer repeats a note.

## 11. Out of this plan (each its own tracker issue)

- **Tool-list changes this plan doesn't cause:**
  - the trigger run gaining `set_catalyst_date` and losing `wait_for_thesis_refresh`;
  - the Portfolio Manager losing `get_writeups`.
- **Found in passing:**
  - the chat lacks `withdraw_trade` and `propose_move`, which its instructions offer;
  - second look may lack the report day's low past 10 sessions;
  - `parts.ts` says the stock's data has headlines, and it has none.
