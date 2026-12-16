# One code path for a fact: what an agent is given up front is a tool call

Review, Dec 15, 2026 (redone the same night on the owner's brief). Nothing here is built. Tracker issue: ER-189.

The owner's question, in his words: "why I have 1 set of code with a unique shape for playbooks and a separate tool for playbooks. Why is there not 1 get playbooks tool or get playbook by stock / thesis tool and sometimes we inject the call up front using the same code?" He named every pair: the stock, the stock's data, the market numbers, the book, the analyst's room, the two playbook injections, and situations sent to the Writer.

**The answer.** He is right. Today an agent's first message is built from a catalog of 26 named facts (`lib/agent/context/`). Each was named for what it holds ("the_book", "stock_data", "the_analyst", "analyst_room"), not for the read it is. Some call a tool's own code under another name. Some call a second fetcher that writes the same text another way. Two have no tool at all. Of the thirteen parts reviewed here, none passes the one-code-path test (one loader, one writer, one name); four come close.

**The design this review is held to.** There is no catalog of facts. A part of an agent's context is a tool call made before the run:
- it uses the tool's own code, the tool's own reply writer and the tool's own name;
- it shows in the first message and on the run page as that call, with its arguments and the time it was read (for example "get_theses(ids: [LLY], detail: row), read 9:30 AM ET").

The agent's record lists those calls, not facts. Only three things are not tool calls: the instructions file, the analyst's brief inside it, and the run's message. A tool that is only ever called up front is still a tool, defined once. An agent that must not call it during its run doesn't get it in its tool list.

## 0. The decision, in two tables

The shareable version, with the PR order and the tool list changes: https://claude.ai/artifact/RHwh7iwJEkHbphaynpLubb (where the two differ, it is the newer).

From four studies on Dec 16: every record, loader and tool in the code; every tool call in the 88 runs since Dec 10, 16:30 UTC; and, for each agent, which of its decisions uses each part (notes in the shared folder, `ER-189-inventory.md`, `ER-189-usage.md`, `ER-189-needs-trading.md`, `ER-189-needs-account.md`).

The rule behind both tables: a context block exists only as a tool called before the run, shown as that call. It goes up front when the agent needs it on every run at step one. Otherwise it stays a tool the agent calls. Only the instructions file, the analyst's brief and the message are not calls.

### Table 1: every context block today

| Context block today | Decision | Becomes | Tool change |
|---|---|---|---|
| `the_stock_row` | Merge | `get_theses(stock, detail: row)` | 1:1, already its code |
| `the_stock` | Merge | `get_theses(stock, detail: full)` | Small edit: a stock with no thesis yet reads through the tool too (today a second path, `stock-part.ts`) |
| `the_book` (one analyst) | Merge | `get_theses(analyst, line)` + `get_theses(analyst, in a situation, row)` | 1:1, already its code |
| `the_book_lines` | Merge | `get_theses(analyst, line)` | 1:1 |
| `the_book` (account) | Merge | `get_theses(all, line)` | Small edit: today its own query to the stock table, the same writer |
| `situations` | Delete | nothing: `get_theses` at row and full already prints what each situation asks | none. Undoes the Nov 18 placement at the end of the instructions |
| `this_week` | Delete for the morning run; Merge for the Market Reviewer | `get_sec_filings(our stocks, material, 7 days)` + `get_catalyst_calendar(our stocks)` | Small edit: the calendar takes "our stocks, this week" if it doesn't already |
| `market_numbers` | Merge | `get_market_context()` | 1:1, the same loader and writer word for word |
| `industries` | Merge into the one above | `get_market_context()` | Edit: the tool adds the industries |
| `market_digest` | Merge | `get_writeups(Market Reviewer, latest)` | 1:1 once the digest form's stripped links and headings go |
| `manager_writeup`, `look_back_writeup`, `reviewer_writeup` | Merge | `get_writeups(who, latest)` | 1:1 today |
| `portfolio_digest` | Delete | — | No agent ticks it |
| `waiting_trades` | Merge | `get_trades(waiting)` | 1:1 once the tool's 50 cap is lifted for this |
| `portfolio` | Keep as a tool | `get_portfolio()` | New, again: the tool deleted Dec 10, with today's writer |
| `stock_data` | Merge | `get_stocks(stock, full)` | Edit: one writer. `get_stocks` full takes today's six extra sections (financials, insiders, peers, filings, the event, returns) |
| `playbooks` + `the_playbook` | Merge, 2 into 1 | `get_playbooks(analyst, stock?)`: the stock's own first, marked | New tool: replaces the setup topic of `read_knowledge_library` and both blocks, one writer |
| `analyst_room` + `other_analysts` + `the_analyst` (account form) | Merge, 3 into 1 | `get_analysts(line)`: each analyst's line carries its room | New tool: merges `list_analysts` and `read_analyst_config` |
| `the_analyst` (an analyst's own run) | Keep, not a call | the analyst's brief in the instructions | none |
| `the_trade` | Merge | `get_positions(stock, full)` | Edit: full gains the buy's reason, the adds, the moves and the playbook at the buy |
| `headlines` | Keep as a tool | `get_headlines()` | New tool, today's loader |
| `discovery_picks` | Keep as a tool | `get_picks()` | New tool, today's loader |
| `reviewer_notes` | Keep as a tool | `get_notes(by: Market Reviewer, since)` | New tool: reads what `write_note` writes |
| message | Keep, not a call | the fire, the brief, the schedule | none |

25 blocks become 11 tools: 6 exist (`get_theses`, `get_stocks`, `get_market_context`, `get_writeups`, `get_trades`, `get_positions`) and 5 are new (`get_playbooks`, `get_analysts`, `get_portfolio`, `get_headlines`, `get_picks`), plus `get_notes`. `get_sec_filings` and `get_catalyst_calendar` serve one agent's `this_week`. 3 blocks are deleted.

### Table 2: each agent

Columns: what it has today; what it is given up front after; what it can call but isn't given; what it loses.

| Agent | Context blocks today | Up front after (calls) | Tool only after (not given) | Gone for this agent |
|---|---|---|---|---|
| Morning run | analyst_room, market_numbers, market_digest, portfolio, the_book, this_week, playbooks, other_analysts | get_analysts(own), get_market_context, get_writeups(Market Reviewer), get_portfolio, get_theses(book, line + situations at row), get_playbooks(analyst) | get_analysts(all): the other analysts | this_week: the rows already carry report and filing situations |
| Trigger run | instr: playbooks, the_playbook, situations; analyst_room, market_numbers, portfolio, the_stock_row, stock_data, other_analysts | get_analysts(own), get_market_context, get_portfolio, get_theses(stock, row), get_stocks(stock, full), get_playbooks(analyst, stock) | get_analysts(all) | situations (twice today) |
| Writer | instr: playbooks, the_playbook, situations; market_numbers, the_stock, stock_data | get_theses(stock, full), get_stocks(stock, full), get_playbooks(analyst, stock) | — | situations (a new watch has none; a rewrite gets them in its read), market_numbers (no decision uses them) |
| Holding refresh | instr: playbooks, the_playbook; market_numbers, the_stock, stock_data, the_trade, other_analysts | get_theses(stock, full), get_stocks(stock, full), get_positions(stock, full), get_analysts(all), get_playbooks(analyst, stock) | — | market_numbers |
| After the buy | the_stock, stock_data, the_playbook, playbooks | get_theses(stock, full), get_stocks(stock, full), get_playbooks(analyst, stock) | — | its get_stocks tool (repeats the data pulled minutes earlier) |
| Post-trade write-up | market_numbers, the_stock, the_playbook | get_market_context, get_theses(stock, full), get_playbooks(analyst, stock), get_stocks(stock, line) (its step 1 on every run: the live price) | get_sec_filings (new to it: its .md reads the report or filing first) | — |
| Portfolio Manager | market_numbers, industries, market_digest, portfolio, the_analyst, the_book, waiting_trades, manager_writeup, look_back_writeup | get_market_context, get_writeups(Market Reviewer), get_portfolio, get_analysts(all), get_theses(all, line), get_trades(waiting), get_writeups(itself), get_writeups(look back) | get_playbooks, get_analysts(one, full) (new to it: it names a playbook and moves a stock by strategy) | its get_writeups tool (no step reads an older one) |
| Market Reviewer | market_numbers, industries, portfolio, the_book, this_week, headlines, reviewer_notes, reviewer_writeup | get_market_context, get_theses(all, line), get_sec_filings + get_catalyst_calendar (this week), get_headlines, get_notes(its own), get_writeups(itself) | — | portfolio (each holding's share is on its line) |
| Portfolio digest | portfolio, the_book, waiting_trades | get_portfolio, get_theses(held, line), get_trades(waiting, line) | — | the watches' lines, the waiting trades' reasons |
| Look back | market_numbers, industries, portfolio, the_analyst, the_book, manager_writeup, look_back_writeup, discovery_picks | get_trades(all, this week) (new up front: its first read on every run), get_market_context, get_analysts(all), get_theses(all, line), get_writeups(PM), get_writeups(itself), get_picks | get_playbooks, get_analysts(one, full) in place of read_knowledge_library and read_analyst_config | portfolio (no step reads it) |
| Chat | instr: the_analyst; on every message: market_numbers, market_digest, portfolio, the_book | only stable context (owner, Dec 16, ER-200): the pinned analyst's brief, or get_analysts(line) at the portfolio level; get_writeups(Market Reviewer) for the 9:00 digest | get_theses, get_trades, get_positions, get_portfolio, get_market_context, get_analysts, get_playbooks | the book, the portfolio and the market numbers on every message (they change while you talk). Built on ER-200 |
| Discovery (5) | analyst_room, the_book_lines, playbooks | get_analysts(own, with its send limit), get_playbooks(analyst) | — | the_book_lines for 4 of 5 (`get_stocks` already leaves out our stocks); Quality bench keeps get_theses(analyst, line) |

Tool lists change only where a row says so, plus the merges in Table 1 (`list_analysts` and `read_analyst_config` become `get_analysts`; `read_knowledge_library`'s setup topic becomes `get_playbooks`). The trigger run also loses `wait_for_thesis_refresh` and gains `set_catalyst_date`. Its `get_catalyst_calendar` stays until one replay shows it isn't needed: its code comment says removing read tools once made runs re-propose a declined sale.

What the counts say about re-reads:
- The trigger run read its own stock again in full in 22 of 42 runs (7 of 14 on Dec 16, after #1546). That is the row given as text, not as the call.
- The morning run read stocks in full in 8 of 12 runs. That is correct use of a tool, not a re-read.
- `read_analyst_config`, `get_market_context` and `get_writeups` were never called.

Found in passing, each its own issue:
- Chat lacks `withdraw_trade` and `propose_move`, which its instructions offer.
- The discovery agents don't know their send limit until their first send.
- Second look may lack the report day's low past 10 sessions.
- `parts.ts` says `stock_data` has headlines, and it has none.

## 1. The standard: one form, one name

Checked Dec 15: Claude Code's docs and the Agent SDK's docs; Anthropic's posts on context engineering, writing tools and Agent Skills; and what this review's own Claude Code session was sent.

- **A file given up front arrives in the Read tool's form.** When the user names a file, Claude Code puts its content in the conversation "when it fits the Read tool's token limit, 25,000 tokens by default" (code.claude.com/docs/en/common-workflows). There is one form for the file, whether attached or read.
- **It is named by what the Read tool takes: its path.** CLAUDE.md arrives as "Contents of /…/CLAUDE.md". That is the same path the Read tool opens, so the model knows the file it holds is the file a Read would bring. The git status arrives as "a snapshot in time" that "will not update during the conversation" (this session's first message).
- **What is always needed comes up front; the rest by tool.** "CLAUDE.md files are naively dropped into context up front, while primitives like glob and grep allow it to navigate its environment and retrieve files just-in-time" (Anthropic, *Effective context engineering*).
- **A library is a name and a line up front, the whole by tool.** Skills: "the agent pre-loads the name and description of every installed skill", and reads the whole SKILL.md with a tool when it is used (Anthropic, *Agent Skills*).
- **One tool per job, no overlap.** "When tools overlap in function or have a vague purpose, agents can get confused." A read takes a concise-or-detailed argument rather than splitting into two tools (Anthropic, *Writing tools for agents*).

What it means here. A fact an agent holds from the start is the reply of the tool that reads it: written by that tool's writer and named by that tool and its arguments. Claude Code attaches a file without calling Read (its hooks don't fire), but in Read's form under Read's name. Hindsight can go one step further and call the tool itself, which is already how the stock and an analyst's book are read today.

## 2. Each part

For each part: (1) its loader and writer today, the tool's, one path or two, and whether the names match; (2) how it came to exist; (3) the call it becomes; (4) what is lost, and the test or decision that put it where it is.

### The analyst (`the_analyst`)
1. **Today.** The loader is `lib/agent/context/the-analyst.ts`, written by `analystBrief` (`lib/agent/analyst-brief.ts`). The tool is `read_analyst_config` (`lib/agent/tools/read-analyst-config.ts`): the same `analystBrief`, plus the analyst's room. One writer, two loads (`analystOf` against the tool's own query). The names don't match. On an account run and the chat at the portfolio level, the same part is a different thing: every analyst's line (`analystsText` → `analystsTable`). That is `list_analysts`' writer, under the name of one analyst's brief.
2. **History.** Nov 18 (26610b03b), the engine's first catalog.
3. **After.** On a run for one analyst, the brief stays in the instructions: not a tool call. On the account and the chat it becomes `get_analysts(detail: line)`.
4. **Lost.** Nothing.

### The analyst's room (`analyst_room`)
1. **Today.** `the-analyst.ts`, written by `capacityLine(roomOf(a))`. `read_analyst_config` writes the same room inside the brief, from its own count (`analystSlots`). Two loads; the names don't match.
2. **History.** Dec 10 (#1448). It was cut out of the brief so the brief stays the same from run to run and caches (TOOLS.md, "the stable prefix").
3. **After.** It folds into the analyst's read: `get_analysts(detail: line)`. The room is a column of the analyst's line (its positions against its limit), and that call is in the first message. The brief stays in the instructions, so the cache split is kept.
4. **Lost.** Nothing. The stable prefix holds, because the room still rides in the first message.

### The other analysts (`other_analysts`)
1. **Today.** `lib/agent/context/other-analysts.ts`, written by `analystsTable`, the same writer as `list_analysts`. On top of that it adds which analyst already holds the run's stock, and the line of each playbook the others trade that the run's analyst doesn't. Two loads, extra lines, a different name.
2. **History.** Dec 4 (#1251, g-writer-move): so the Holding refresh can say whose stock it is.
3. **After.** The same `get_analysts(detail: line)` call: every analyst in the book, the run's own among them. Who holds the stock is in the stock's read: `get_theses` on the stock across analysts. Another analyst's playbook is `get_playbooks(ids: […], detail: line)`, read when a move is in question.
4. **Lost.** Today the line of each playbook only the others trade comes up front. After, it is one call away. Decision: #1251. No scored test.

### The analyst's playbooks (`playbooks`) and the stock's playbook (`the_playbook`)
1. **Today.**
   - `playbooks` is `lib/agent/context/playbooks.ts`, written by `playbooksBlock`: each playbook as `playbookText`, plus our record on it.
   - `the_playbook` is the same file, written by `stockPlaybookText`: `playbookText` with each line marked on the stock or not.
   - The tool is `read_knowledge_library` (topic `setup`): `playbookText` by id, `playbookLine` for the list, with no record and no marks.
   - One core writer, three wrappers. The tool's name is a library's, not the playbooks'. Two injections against a topic of a general tool. That is the owner's question exactly.
2. **History.** Nov 18 (26610b03b); folded from five facts into these two by expert review 1.16-6. The library tool dates from Apr 15 (#150), for the analyst builder.
3. **After.** One tool: `get_playbooks`.
   - What it takes: an analyst, ids, a stock, and a detail of `line` or `full`.
   - What it writes: each playbook in its one text, with our record on it. Given a stock, that stock's own playbook comes first, with its lines marked on the stock.
   - Up front: `get_playbooks(analyst: A, stock: LLY, detail: full)` for the runs that may file a stock or move it (§4 below). For a run that only acts on its stock's own playbook, `get_playbooks(stock: LLY, detail: full)`.
   - The chat and the look back call it during the run, as they call the library today.
   - `read_knowledge_library` keeps the builders' catalogs: trading styles and research sources.
4. **Lost.**
   - The playbooks move from the end of the instructions into the first message. The instructions are cached the same for every run of an agent, so a few thousand characters lose that discount, unless the playbooks call comes first in the first message.
   - The Writer's playbooks were placed after its instructions by a scored round (AGENT_ENGINE.md: "moved there when the rules became its import; scored").

### The stock's situations (`situations`)
1. **Today.** `lib/agent/context/situations.ts`, written by `situationsText` from the stock's `get_theses` read. `get_theses` at row and full already carries the same skill text ("what each situation asks", `get-theses.ts`). One source, two writers. It is an instruction part, so code picks instruction text by the stock's state.
2. **History.**
   - Nov 18 (26610b03b), on the trigger run.
   - Dec 3 (#1201, g-promotion-skill) ticked it on the Writer too, so a stock promoted to live brings its promotion text.
3. **After.** No part. The text comes with the stock's `get_theses` read, as it already does. It is never an instruction part.
4. **Lost.**
   - The placement. A scored test of Nov 18 put it at the end of the trigger run's instructions: the NVDA case went 6 of 6 there and 3 of 6 in the message (AGENT_ENGINE.md, "two measured placements stay").
   - That test was on older prompts (before the row, before one-list reads).
   - Today the text is sent twice: once there, once in the read (ER-179).

### The market numbers (`market_numbers`)
1. **Today.** Two wrappers around one loader and one writer. The context side is `lib/agent/portfolio-block.ts` (`readPieces` → `loadMarketNumbers` → `marketNumbersPiece`). The tool is `get_market_context` (`lib/agent/tools/get-market-context.ts`): the same `loadMarketNumbers` and `marketNumbersPiece`. One code path; the names don't match.
2. **History.**
   - The tool dates from Apr 9 (#140).
   - The piece was made the tool's text on Dec 11 (ER-150).
   - Nov 18 (49476df15) named it a fact.
   - The tool came off the trading runs Dec 10 (#1448) because the part carries it.
3. **After.** `get_market_context()`, called up front by every agent that gets the market today, and by name.
4. **Lost.**
   - The 5-second wait the chat gives the block becomes the tool's own time limit.
   - The industries board (`industries`) is a separate part for the account agents. It folds into this read as the industries part of the market: one read of the market.

### The portfolio (`portfolio`) and the two digests (`market_digest`, `portfolio_digest`)
1. **Today.**
   - `portfolio` is `portfolio-block.ts` → `portfolioPieceText(snapshot)` (`lib/portfolio/snapshot.ts`). There is no tool: `get_portfolio_context` was deleted Dec 10 (#1448) because the part carried it.
   - The digests are the Market Reviewer's and the evening digest's newest write-ups, through the same block. The tool for them is `get_writeups`, which reads them the same way (`lib/agent/writeups.ts`, one reader). One reader under two names.
2. **History.** Nov 18 (26610b03b), one "Market and portfolio" block of four pieces.
3. **After.**
   - `get_portfolio()`: the snapshot's writer, as a tool defined once, given to an agent as an up-front call.
   - `get_writeups(whose: "Market Reviewer")` and `get_writeups(whose: "Portfolio digest")`.
   - The account agents' own write-ups (`manager_writeup`, `look_back_writeup`, `reviewer_writeup`) are `get_writeups` calls too.
4. **Lost.** The one heading "Market and portfolio" over the four pieces. Nothing a decision used.

### The stock as its row (`the_stock_row`) and in full (`the_stock`)
1. **Today.**
   - `lib/agent/context/the-stock.ts` runs `get_theses`' own `execute` and `toModelOutput` (ids, every status, detail `row` or `full`). One code path.
   - But it is named "the stock" and printed under "## $LLY, the stock and its thesis", which is not the call.
   - For a stock with no thesis yet (the Writer's first look) it is a second path. `lib/agent/stock-part.ts` writes `get_stocks`' row and chart from its own load (`loadMarketFacts`, `oursOn`), not the call.
2. **History.**
   - Nov 18 (26610b03b).
   - The row depth was added Dec 10 (#1454, ER-139). The owner asked why a trigger run needs the whole bull and bear case every time.
3. **After.**
   - `get_theses(ids: [id], detail: row)` on the trigger run.
   - `get_theses(ids: [id], detail: full)` on the Writer for a stock we cover, the Holding refresh, After the buy and the trade write-up.
   - A stock we don't cover gets no `get_theses` call. It gets `get_stocks` (below).
4. **Lost.** Nothing. This is the part closest to the design. Only its name and its heading change.

### The stock's data (`stock_data`)
1. **Today.**
   - Two code paths. `lib/agent/context/stock-data.ts` prints what the runner pulled: `pullThesisData` → `formatDataBlock` (`lib/agent/thesis-research/format-data-block.ts`), plus the business's returns (`qualityText`).
   - `get_stocks` at full reads through `readStockData` (`lib/agent/tools/get-stock-data.ts`) → `formatStockData`, a shorter writer in the same file.
   - The pull has sections the tool doesn't: financials, recent SEC filings, insider buying, peers, the event on file, the returns.
   - The names don't match ("stock_data" against `get_stocks`).
2. **History.** Nov 18 (26610b03b), the Writer's data pull. On the trigger run since Dec 10. Making it the `get_stocks` call was held on Dec 13 (ONE_SHAPE.md §13).
3. **After.**
   - `get_stocks(tickers: [LLY], depth: full)`.
   - `get_stocks` at full takes the one writer, `formatDataBlock` with the returns. Every full read of a stock is the read the Writer gets.
   - The Writer's save checks read that call's data.
4. **Lost.**
   - A full read gets longer for every caller. Morning runs that read many stocks in full pay more: ER-185 counted 42 full reads in 8 runs, mostly ones the decision didn't use.
   - The Writer's save checks its numbers against its pull (`run-thesis-writer.ts`). It has to keep the call's data, not a second pull.

### The book (`the_book`) and its lines (`the_book_lines`)
1. **Today.**
   - **An analyst's book:** `lib/agent/context/the-book.ts` runs `get_theses`' own code twice: the analyst at line, then its stocks in a situation at row. One path, printed under "## Your book" and "## Your stocks in a situation", not the calls.
   - **The account's book:** `loadStockTable` directly (`lib/agent/stock-table-load.ts`) under "## The stock table": a second path to the same table.
   - **`the_book_lines`:** the first of the two analyst reads, under its own name.
   - The owner's question, "what is the book when it's really just get_thesis filtered to an analyst": it is exactly that.
2. **History.**
   - Nov 18 (26610b03b).
   - The account's table on Dec 11 (ER-150).
   - `the_book_lines` on Dec 11 (#1485), for the discovery agents.
   - The tool's name came out of the heading in expert review 5.3-7: "Your book (get_theses)" read as an order to call it.
3. **After.**
   - `get_theses(analyst: A, detail: line)`, then `get_theses(analyst: A, situation: [every situation], detail: row)`.
   - On the account: `get_theses(detail: line)` across analysts.
   - The discovery agents: the first call only.
4. **Lost.** The 5.3-7 finding was a tool name in a heading with no arguments or time. Shown as a call made ("read 9:58 AM ET"), it says the read is done. Whether runs still call it again is the live check (§5).

### The Writer's context (`WRITER_CONTEXT`: the message, the market numbers, the stock, its data)
The message stays the message. The rest is `get_market_context()`, `get_theses(ids: [id], detail: full)` when we cover the stock, and `get_stocks(tickers: [X], depth: full)`. The Holding refresh adds `get_analysts(detail: line)`, and the trade it holds (`the_trade`, below).

### The rest of the catalog, for each record's list
Each fails the same test, and each is named here so the records in §3 are complete:

| Part | Today | After |
|---|---|---|
| `waiting_trades` | Its own query, written by `proposalsText`, `get_trades`' writer | `get_trades(detail: full)`: the waiting trades are its default |
| `the_trade` (Holding refresh) | Its own reader of the buy, the adds and the moves | `get_positions(ticker: X, status: open, detail: full)`, once full carries the buy's reason and the moves. Not checked whether it does today |
| `this_week` | Its own reader: the reports of 5 days and the filings of 7 | The book's situation read: `report out` and `SEC filing` are situations. The windows may differ: check in its PR |
| `headlines` | Finnhub's news, filed under our stocks | A read tool defined once (`get_headlines`), called up front by the Market Reviewer |
| `reviewer_notes` | The Market Reviewer's notes of 5 days | The notes are Activity lines on each stock: `get_theses` with the stocks it wrote on, or `get_writeups` if they move there. Decided in its PR |
| `discovery_picks` | The hunters' picks and grades | A read tool defined once (`get_picks`), called up front by the look back |

## 3. After: the tools and each agent's calls

**The read tools** (each is one loader, one writer and one name, used up front and during a run alike):

| Tool | What it reads | Replaces |
|---|---|---|
| `get_theses` | Our stocks, line, row or full | `the_stock`, `the_stock_row`, `the_book`, `the_book_lines`, `situations`, `this_week` |
| `get_stocks` | Any stock, line or full (full is the one data writer) | `stock_data`, the Writer's first-look stock part |
| `get_playbooks` | Playbooks, line or full, a stock's own marked | `playbooks`, `the_playbook`, `read_knowledge_library`'s playbooks |
| `get_analysts` | Analysts, line (with the room) or full | `list_analysts`, `read_analyst_config`, `analyst_room`, `other_analysts`, the account's `the_analyst` |
| `get_market_context` | The market: indexes, sectors, industries | `market_numbers`, `industries` |
| `get_portfolio` | The account's snapshot | `portfolio` |
| `get_writeups` | Any account agent's write-ups | `market_digest`, `portfolio_digest`, the three write-up parts |
| `get_trades` | Trades, proposed and answered | `waiting_trades` |
| `get_positions` | Positions, open and sold | `the_trade` |
| `get_headlines`, `get_picks` | The overnight headlines on our stocks; the hunters' picks | `headlines`, `discovery_picks` |
| `get_sec_filings`, `get_catalyst_calendar`, `web_search` | Unchanged | |

Not tool calls: each agent's instructions file, the analyst's brief in it, and the message.

**Each agent's record, as its up-front calls** (A is the run's analyst, X its stock):

| Agent | Up-front calls |
|---|---|
| Morning run | `get_analysts(detail: line)`; `get_market_context()`; `get_writeups(whose: Market Reviewer)`; `get_portfolio()`; `get_theses(analyst: A, detail: line)`; `get_theses(analyst: A, situation: all, detail: row)`; `get_playbooks(analyst: A, detail: full)` |
| Trigger run | `get_analysts(detail: line)`; `get_market_context()`; `get_portfolio()`; `get_theses(ids: [X], detail: row)`; `get_stocks(tickers: [X], depth: full)`; `get_playbooks(analyst: A, stock: X, detail: full)` |
| Writer | `get_market_context()`; `get_theses(ids: [X], detail: full)` when we cover X; `get_stocks(tickers: [X], depth: full)`; `get_playbooks(analyst: A, stock: X, detail: full)` |
| Holding refresh | The Writer's, plus `get_analysts(detail: line)` and `get_positions(ticker: X, status: open, detail: full)` |
| After the buy | `get_theses(ids: [X], detail: full)`; `get_stocks(tickers: [X], depth: full)`; `get_playbooks(analyst: A, stock: X, detail: full)` |
| Trade write-up | `get_market_context()`; `get_theses(ids: [X], detail: full)`; `get_playbooks(stock: X, detail: full)` |
| Portfolio Manager | `get_market_context()`; `get_writeups(whose: Market Reviewer)`; `get_portfolio()`; `get_analysts(detail: line)`; `get_theses(detail: line)`; `get_trades(detail: full)`; `get_writeups(whose: Portfolio Manager)`; `get_writeups(whose: look back)` |
| Market Reviewer | `get_market_context()`; `get_portfolio()`; `get_theses(detail: line)`; `get_headlines()`; `get_writeups(whose: Market Reviewer)` |
| Portfolio digest | `get_portfolio()`; `get_theses(detail: line)`; `get_trades(detail: full)` |
| Look back | `get_market_context()`; `get_portfolio()`; `get_analysts(detail: line)`; `get_theses(detail: line)`; `get_writeups(whose: Portfolio Manager)`; `get_writeups(whose: look back)`; `get_picks()` |
| Discovery (five) | `get_analysts(detail: line)`; `get_theses(analyst: A, detail: line)`; `get_playbooks(analyst: A, detail: full)` |
| Chat | `get_market_context()`; `get_writeups(whose: Market Reviewer)`; `get_portfolio()`; `get_writeups(whose: Portfolio digest)`; pinned, the morning run's two book calls; at the portfolio level, `get_analysts(detail: line)` and `get_theses(detail: line)` |

Today's other-analysts part goes to only the morning run, the trigger run and the Holding refresh. After, `get_analysts(detail: line)` gives those runs every analyst's line, their own among them, and that line carries their room.

**What a call looks like** in the first message and at the top of the run page:

```
get_theses(ids: [LLY], detail: row), read 9:30 AM ET
<the tool's reply, as the tool writes it>
```

**What decides whether a run also gets the tool during the run.** Only its job: the trigger run keeps `get_theses` to read another stock or a deeper one. The tool's description says once that a call already in the first message brings the same text again, except for prices.

## 4. The Writer and situations

The Writer writes a stock's case. It writes a new stock sent to it: from discovery, the chat, a run's hand-over or the Portfolio Manager. It also writes a fresh case for a stock we already cover: a refresh, or a paper stock promoted to live.

A situation is why a stock is in front of the analyst who decides on it now. It is worked out each time from the stock's own facts: a trigger true, a report out, a filing, a floor to fix, a promotion. Its skill file tells the run that decides (trade or not) what to find out. A new stock has no thesis, so it has no situations, and the part loads nothing for it. The part reaches the Writer only on a stock we already cover. It was ticked on Dec 3 (#1201) so that a promoted stock brings its promotion text.

Under the design it is wrong twice:
- it is code choosing instruction text by a stock's state;
- the same words already come with the stock's read: `get_theses` at full carries what each of its situations asks.

So the Writer gets `get_theses(ids: [X], detail: full)` up front on a stock we cover, and with it whatever its situations ask. The sender's brief says why it was sent. A new stock gets `get_stocks` and no situations at all.

## 5. The plan

Each PR is one tool or one read, its layer first, in this order. Nothing is scored for money (the owner's rule since Dec 10).
- **Before each PR merges:** the free check builds every case's first request (`--inputs-only`) before and after. The diff is read agent by agent: a moved read must show the tool's text unchanged, under its call.
- **After it ships, the check on live runs.** Against:
  - trigger runs that read their own stock again: 15 of 28 since Dec 10, 5 of 5 on Dec 15, each in its first step;
  - morning full reads: 42 in 8 runs, 31 of them quiet watches;
  - input a run: trigger 107k on Dec 15 against 57k on Dec 8; morning 215k on Dec 11, 347k on Dec 14.

**All of it needs the owner's yes:** it changes what every agent is sent and how an agent is built, and PR 0 rewrites a rule in CLAUDE.md.

0. **Engine: a record lists calls.** The record's context list becomes up-front calls: tool and arguments. The engine runs each call through the tool's own code (the path `the-stock.ts` and `the-book.ts` already use) and prints it as the call, with its time. The run page draws it as the call. CLAUDE.md ("Agents: how they're built", Context), PRINCIPLES §3 and the guide's "How an agent is built" say so. No part moves yet. Check: no request changes.
1. **Context: the stock.** `the_stock` and `the_stock_row` become `get_theses` calls. Check: the bodies are unchanged; the heading is the call. Live: the trigger run's re-reads.
2. **Context: the book.** `the_book` and `the_book_lines` become `get_theses` calls. The account's book moves from `loadStockTable` to `get_theses(detail: line)`. Check: the analyst's bodies are unchanged; the account's table matches. Live: morning full reads; the Portfolio Manager's first call.
3. **Context: the market.** `market_numbers` becomes `get_market_context()`, with the industries board folded into it. Check: the text is unchanged, and the industries are added where `industries` wasn't ticked (size named).
4. **Tool + context: the portfolio and the write-ups.** `get_portfolio` is defined once with the snapshot's writer. The two digests and three write-up parts become `get_writeups` calls.
5. **Context: the waiting trades.** `get_trades(detail: full)`.
6. **Tool + context: the stock's data.** `get_stocks` at full takes `formatDataBlock` with the returns. `stock_data` and the Writer's first-look stock part become `get_stocks(tickers: [X], depth: full)`. The Writer's save checks read the call's data. Check: the sizes of every full read before and after.
7. **Tool + context: the analysts.** `get_analysts(detail: line | full)` replaces `list_analysts` and `read_analyst_config`. The room is its line's column. `analyst_room`, `other_analysts` and the account's `the_analyst` become one call. The brief stays in the instructions.
8. **Tool + context: the playbooks.** `get_playbooks` replaces both injections and the library's playbook topic, the stock's own marked. Check: each playbook's text is unchanged. The placement moves from the instructions to the first message (§2: the cache, and the Writer's scored placement).
9. **Context: situations.** The instruction part is deleted from the trigger run and the Writer; the read carries it. Lost: the Nov 18 placement (NVDA 6 of 6 against 3 of 6). The owner decides between the live check (the next sale fires) and one small scored re-run of that case. Closes ER-179.
10. **Tool + context: the rest.** `get_headlines`, `get_picks`, `this_week` into the situation read, `the_trade` into `get_positions`: one PR each, each checked against its part.
11. **Training: the words.** Each agent's file, where it names a part ("your book", "the stock as a row"), names the read instead. `reading-stocks.md` says once that a call in the first message is already read. The copies put in `morning-run.md` (#1537) and `trigger-run.md` (#1546) come out. A shared rule copied into one agent is a Never (PRINCIPLES §3).

The catalog (`lib/agent/context/`) ends empty but for the engine's call runner, and its guide pages go.

## 6. What this changes, and what isn't settled

- **The earlier version of this review** (descriptions and headings, most parts kept) answered the wrong question. It took the catalog as given, and the owner's question was the catalog itself. It is replaced.
- **Decisions this plan reverses, each named in §2:**
  - the situations' scored placement (Nov 18);
  - the Writer's scored playbooks placement;
  - the stable prefix split of the room (kept another way);
  - expert review 5.3-7 (a tool's name in a heading, now with its arguments and time);
  - ONE_SHAPE.md §13's hold on the stock's data.
- **Not settled:**
  - Whether `get_positions` at full carries what `the_trade` holds.
  - Whether the situation read covers `this_week`'s windows.
  - Where the Market Reviewer's notes live.
  - Each is checked in its own PR before it moves.
- **The cost of the fold:**
  - Calls up front add no model requests: the engine runs them before the model starts.
  - The playbooks and the industries move into the first message: a few thousand characters lose the instructions' cache unless they come first there.
  - Full stock reads get longer (PR 6).
