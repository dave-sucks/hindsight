# What each agent needs to see, and the tools that give it exactly that

Expert Review ER-189, Dec 16, 2026. This replaces the plan of the same name on PR 1547. That plan got the mechanism right: what an agent is given up front is a real tool call. It moved today's reads into calls without asking which of them any decision uses. This one starts from the decisions.

Nothing is built. Each PR in §8 needs the owner's click.

**How it was made.**
1. Every agent's decisions, from its action tools and its instructions file.
2. For each decision: what an expert trader in that seat looks at, and what would distract him.
3. The evidence: every run since Dec 10, read field by field. Each figure, date or claim a run wrote or acted on was traced back to the one field that supplied it. The method is the trigger study's. The reports are in the Expert Review sessions' shared notes (`side-session-notes/local_669a7f91…/`):
   - `ER-189-trigger-reread.md` and `ER-189-fields-trigger.md`: the trigger run, 42 runs.
   - `ER-189-fields-morning.md`: the morning run, 12 runs.
   - `ER-189-fields-one-stock.md`: the Writer 9, After the buy 2 (plus 4 older), the post-trade write-up 3 (November), the Holding refresh 21 (Nov 25 to Dec 10).
   - `ER-189-fields-account.md`: the Portfolio Manager 4, the Market Reviewer 4, the 8 PM digest 4, the look back 3.
   - `ER-189-fields-chat-discovery.md`: the chat (31 of the owner's messages in 10 sessions), discovery 9 runs.
4. The table (§2): every field of every read, against every agent.
5. The tools (§3 to §6), cut only from the table.

"Used" means a run's output carries something only that field holds, or an action plainly turned on it. It is a proxy: it shows where the specifics came from, not that the decision turned on them. Several samples are small, and three agents have no run since Dec 10 (the Holding refresh, the post-trade write-up, and After the buy has 2). Where that matters it is said.

---

## 1. The answer in short

**What the agents needed, and didn't get in one read.**
- **To decide on one stock** (a fire, a morning situation, the owner asking about it), every agent used the same fields:
  - the opinion, whole;
  - the KPIs;
  - the triggers, with their ids and reasons;
  - what happened since the last look, and the owner's notes and last answer;
  - the trade waiting;
  - the chart's levels, Wall Street and the last report.

  So, of the stock, a decision needs the chart's levels (swings, gaps, report-day levels, the pivot), Wall Street's change over the last month, the valuation and the last report. That is what the thesis read lacked, and why runs still called `get_stocks`. Of `full`, it needs only the opinion's later paragraphs and the triggers' reasons.

  Today no depth gives exactly that. The middle depth (`row`) cuts the opinion to its first paragraph and the triggers to no reasons, and has no chart levels. The deep one (`full`) adds the bull and bear cases, the company and 45 days of Activity, which runs almost never used. So runs read `full` (the trigger run 18 of 33, the morning run 13 times), or called `get_stocks` full for the chart (the morning run 4 of 4 on Dec 16).
- **To scan a book,** runs used about 15 of the stock table's 29 columns. The Triggers column has no ids, which forced deep reads only to edit a watch. The "Waiting for you" cell has no dollars, and the chat invented "$10,000".
- **To research a stock** (the Writer, the Holding refresh), runs used the 5-year financials, insider trades, returns on capital, valuation and Wall Street. They never used the peer table (0 of 72 runs, and wrong-industry in 3 of 9). They never used the company paragraph either.

**What the evidence says goes.**
- The portfolio snapshot for the trigger run (0 of 28), the morning run (0 of 12), the Market Reviewer (0 of 4) and the look back (0 of 2).
- The analyst's other playbooks for the trigger run (0 of 36), After the buy (0 of 2) and discovery (9 of 9 unread). Each playbook's "Our record" (0 everywhere).
- The other analysts (1 of 42 trigger runs, 0 of 12 morning runs) and the room line (0 of 29 trigger runs).
- The market numbers for the Writer. 4 of 9 wrote a buy size into the thesis from them, which is not the Writer's call.
- The watch stocks and the trades' reasons for the 8 PM digest. It is told not to repeat the reasons and did in 2 of 4.
- The book's lines for discovery (0 of 6, and they invited 2 duplicate reads).
- The stock table, the market and the digest on every chat message (about 40k characters a message), and the situation stocks pinned to it. On Dec 12 a situation stock led the chat to sell GEV, a stock the owner never named.

**The design, in five moves.**
1. **One meaning for depth, in every read tool: `line` to scan, `row` to decide, `full` to research.** `get_theses` at each depth carries the stock as `get_stocks` gives it at the same depth, by `get_stocks`' own code, then our record at that depth. No `stock_data` argument, no second call on one's own stock.
2. **The decision read (`row`) is recut to what deciding used:** the whole opinion, every trigger with its id and reason, the chart's levels, Wall Street with its last month's change, the valuation, and the last and next report. The research (bull, bear, company, 45 days) stays at `full`.
3. **`write_note` edits the opinion the way Claude Code's Edit edits a file:** the text it changes, not the whole. Today it replaces the opinion whole, and runs that saw one paragraph wrote one back. CSCO, MU and NVDA lost 55 to 65% of theirs on Dec 16.
4. **Up front is only what step one of every run used.** Everything else is a call the agent makes when it needs it.
5. **The tool set is 13 reads, each one job** (11 today: 4 new, 2 deleted). 25 context blocks and the Writer's own data pull are deleted, so every fact an agent reads has one tool and one writer. About 2,350 lines net go.

---

## 2. The table: every field, every agent

How to read a cell:
- **U n**: used in n runs (or answers, for the chat);
- **0**: given and never used;
- **H n**: harmful in n runs (a stale or second copy it answered from, two copies that disagree, a field that invited a needless call, or text telling it to do what it can't);
- **–**: not given.

Counts are out of the runs that had the field.

Agents: **Mo** morning run (12) · **Tr** trigger run (42) · **Wr** Writer (9) · **HR** Holding refresh (21, older) · **AB** After the buy (2) · **PT** post-trade write-up (3, November) · **PM** Portfolio Manager (4) · **MR** Market Reviewer (4) · **Dg** 8 PM digest (4) · **LB** look back (3) · **Ch** chat (21 answers since Dec 10) · **Di** discovery (9).

### 2.1 Our stocks, scanned: `get_theses` at `line` (the stock table)

| Field (column) | Mo | Ch | PM | MR | Dg | LB | Di | After |
|---|---|---|---|---|---|---|---|---|
| Stock, Status | U 12 | U | U | U | U | U | 0 | keep |
| Price, Day | U 12 | U most | U | U | U | U | 0 | keep |
| Since close (before the open) | – | 0 | 0 | U 4 | 0 | 0 | – | keep |
| Since, Move since, S&P same days | U 1 | 0 | 0 | 0 | 0 | U 2 (what we missed) | 0 | keep: the look back's whole "missed" section |
| Shares | 0 | U | U | 0 | via Position | U | 0 | one cell with Position |
| Cost (`cost`) | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **goes**: in `get_positions` |
| Gain | U 2 | U | U | 0 | U 4 | U | 0 | keep |
| Position (value, share of the account) | U 2 | U | U | 0 | U 4 | U | 0 | keep |
| Triggers | U 12, **H 2** (no ids: full reads to edit a watch) | U, **H 2** sessions (15–44k reads for an id; 1 mix-up between two stocks) | U | U | 0 | U | 0 | keep, **with each trigger's id** |
| Situation | U 8, H 1 (GEV labelled below $730 at $748) | U, **H 1** (sold GEV unasked) | U | 0 | 0 | 0 | 0 | keep (the GEV label is a separate fix, §10) |
| Waiting for you | U 11 (it set the work list) | U, **H 1** (no dollars: "$10,000" invented) | U | 0 | 0 | 0 | 0 | keep, **as `get_trades`' line** (dollars, share of the account, when it ends) |
| Next report | U 10 | U | U | U | 0 | 0 | 0 | keep |
| Volume | U 6 | 0 | 0 | 0 | 0 | 0 | 0 | keep |
| 5-day | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **goes** |
| vs S&P 1-month | U 3 | 0 | 0 | 0 | 0 | 0 | 0 | keep |
| vs S&P 3-month | 0 | 0 | U 1 (older shape) | 0 | 0 | 0 | 0 | **goes** (the market read has the groups' 3 months) |
| vs 21-day, vs 50-day | U 10 | U 2 | 0 | 0 | 0 | 0 | 0 | keep |
| Off 52w high | U 4 | U 2 | U | 0 | 0 | 0 | 0 | keep |
| Mkt cap | 0 | U 1 | 0 | 0 | 0 | 0 | 0 | **goes** (in `get_stocks`) |
| Industry | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **goes** (in `get_stocks`, and in the account's industries in `get_portfolio`) |
| Playbook | U 12 | 0 | U | U | 0 | 0 | 0 | keep |
| Outlook, Conviction | U 12 | U | U | 0 | 0 | 0 | 0 | keep |
| Analyst (reads across analysts) | – | U | U | 0 | 0 | U | – | keep |
| The columns' note above the table (1.4k) | 0 | 0 | 0 | 0 | 0 | 0 | 0 | keep, once per read, shorter |
| A passed or dropped stock's reason | – | – | – | – | – | U (through 7–12k reads) | U 4 of 8 (through 4–79k reads) | **new in the line**: its closing note's first sentence, already stored |

`get_stocks`' line has the same market columns. Its 5-day, vs S&P 3-month, Mkt cap and Industry go from its base columns too. Any column a screen filters or sorts on is added back, as today.

### 2.2 One stock, to decide or to research: `get_theses` at `row` and `full`

Today's depth for each field is in brackets.

| Field | Tr | Mo | Ch | AB | PT | HR | PM, LB | After |
|---|---|---|---|---|---|---|---|---|
| Situations, with what each asks [row] | U; **H 19** (sent twice: here and in the instructions) | U | H 1 (GEV) | 0 | 0 | 0 | – | `row`; the instructions' copy goes |
| Floor, and what it risks [row] | U (with triggers) | U | U | U | U | U | – | `row` |
| What the buy expected (`expectation`) [row] | 0 of 12 quoted | 0 | 0 | 0 | – | – | – | `row`, kept: a fact the owner set up, small; watched |
| Every trigger with id and distance [row] | U 16 | U | U (ids for edits) | U 2 | U 3 | U | – | `row` |
| Each trigger's reason [full] | U 1 (GD) | U (via full) | U 3 | U 2 (a watch clock removed for its reason) | U | – | – | **moves to `row`** |
| Inherited rules [all at full; fired only at row] | 0 | 0 | 0 of 7 (3.2k each) | U 1 (refused edit) | – | – | – | fired only, at every depth; the rest once per read |
| The trade waiting, with its reason [row; reason's first sentence] | U 15 | U | U 3 | – | U | – | U (PM ranks on reasons) | `row`, as `get_trades`' full line |
| Belief [first sentence at row] | 0 | 0 | U 3 | 0 | 0 | U | – | **whole at `row`** (short) |
| Opinion, first paragraph [row] | U all | U all | U 3 | U 1 | U | U 6 | – | `row` |
| Opinion, later paragraphs [full] | U 5 of 12 sampled | U 4 notes | U | – | – | U | U (the reasons) | **moves to `row`** |
| — and `write_note` replacing it whole | **H 13 of 15** (no full read: one paragraph back) | **H 3 of 3** (CSCO, MU, NVDA shrank 55–65%) | – | – | – | – | – | `write_note` edits instead (§5) |
| KPIs [row] | U 22 | U | U 4 | U 1 | U 3 | U 4 | – | `row` |
| Conviction and its reason [first sentence at row] | U 1 | 0 (rewritten) | U | 0 | U | – | – | whole at `row` (one or two sentences) |
| Activity since the last look, the owner's 3 newest notes, his last answer [row] | U 28 | U | U 4 (the strongest field) | **H 2** (the trade's note a second and third time) | U 1 | U 2 | U | `row` |
| Activity, the whole 45 days [full] | U 3 of 12 | U 4 | rare | 0 | 0 | – | U (reasons) | `full` |
| Bull case, bear case [full] | U 4 of 12, 1 only there (ANGX) | 0 only there | U 2 of 7 | 0 of 2 | 0 of 3 | U | 0 figures | `full` |
| Company [full] | U 2 words | U 4 | U 1 of 7 | 0 | 0 | U 4 | 0 | `full` |
| When and at what price the research was written [row] | 0 | 0 | 0 | 0 | 0 | 0 | – | `row`, one line beside the opinion |
| Paper record, the thesis that replaced it [full] | 0 | 0 | 0 | 0 | 0 | 0 | 0 | `full` |
| Wall Street (`street`) [row] | U 5, dup of Analyst Coverage in 33 of 33 | U | U 2 | 0 | 0 | U 6 | – | **the stock's**, said by `get_stocks` at `row` |
| Last report (`last_report`) [row, within 10 days] | 0 of 3 | U | – | 0 | – | – | – | **the stock's**, `get_stocks` at `row`, always |
| Chart line [row] | U 31 | U | U 3 | 0 | U | U 2 | – | **the stock's**, `get_stocks` at `row`, with the levels |
| The price inside the thesis (`price`, the live price kept with the situations) | H (a second copy) | **H 1** (three prices for one stock at the same minute; the note quoted the deep read's) | H (a copy of the table's) | – | – | – | – | **goes**: the price is the stock's, said once |

### 2.3 The stock's market facts: `get_stocks` at `full`, and the Writer's own pull (`stock_data`)

| Section | Tr | Wr | HR | AB | Mo (`get_stocks` full) | PT | Di | After |
|---|---|---|---|---|---|---|---|---|
| Today | 0 | 0 | – | 0 | U (a fresh price) | U | 0 | the price, day and volume of the stock's line |
| Price structure: swings, gaps, base, report-day levels, pivot | U 11 (always also elsewhere) | U 6 | U 9 | 0 (code prices the triggers) | **U 4 of 4**: why the Dec 16 runs called it | – | U (pivot) | **`row`** |
| Wall Street: ratings, targets, EPS consensus and its change | U 6 (dup) | U 7 | U 4 | 0 | **U** (the consensus a week ago) | 0 | – | **`row`**, with the change over the last month |
| Valuation | U 6 (LLY 38x, MA 33x, V 28x, GD 21x) | U light | **U 11** | 0 | U | – | – | **`row`** |
| Earnings: the last report and the next | U | U | U | 0 | U | – | U | **`row`** |
| Earnings: the 8 reports before, and how each day traded | U 4 | U 5 | U 4 | 0 | U (KEYS −7.1%) | – | – | `full` |
| Financials, 5 years and the estimates | U 3 (dup with the opinion) | U 5 | U 6 | 0 | 0 | – | – | `full` (from the Writer's pull) |
| Returns on capital, from the filed annual statements | 0 | U 3 (ELF's compounder miss) | U 2 of 13 | 0 | – | – | – | `full` (from the Writer's pull) |
| Insider buying and selling | 0 | U 4 | U 5 | 0 | – | – | – | `full` (from the Writer's pull) |
| Event date on file | U 2 of 4 (dup with the thesis's date) | U 2 of 2 | 0 | 0 | – | – | – | `full` |
| Company paragraph | 0 | 0 (its industry copied, 9 of 9) | 0 | 0 | 0 | – | – | **goes**; the industry stays in the line |
| Peer comparison | 0 | **0, wrong in 3 of 9** (BOX given bitcoin miners) | 0 of 21 | 0 | – | – | – | **goes** |
| Recent SEC filings (a list) | **H 24** ("not pulled", then 23 calls); 5 of 14 later calls repeated it | U 8 (the way to the release) | 0 (no links; 20 of 21 searched anyway) | 0 | – | – | – | **goes**: listing filings is `get_sec_filings`' job |
| "Our history with" the stock | 0, dup of Activity | – | – | – | – | – | – | goes (already gone) |

### 2.4 The account and the market

| Field | Mo | Tr | Wr | HR | PT | PM | MR | Dg | LB | Ch | After |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **Snapshot** (`get_portfolio`): value, cash | 0 | 0 of 28 | – | – | – | U 2 | 0 | U 4 | 0 | U | keep |
| — today, since the start on what was put in | 0 | 0 | – | – | – | 0 | 0 | U 4, U 2 | 0 | 0 | keep |
| — the past week, month, year | 0 | 0 | – | – | – | 0 | 0 | 0 | 0 | 0 | **question for the owner** (§9) |
| — beta against the S&P | 0 | 0 | – | – | – | 0 | 0 | 0 | 0 | 0 | **question for the owner** (§9) |
| — the account by sector and industry | 0 | 0 | – | – | – | U 2 | 0 | U 1 | 0 | U 4 (what a trade does to the book) | keep |
| — bought or sold today | 0 | 0 | – | – | – | 0 | 0 | U 4 | 0 | 0 | keep |
| — (older shape) holdings and waiting trades inside it | – | – | – | – | – | **H** (two copies of MU's floor that disagreed) | 0 | – | 0 | **H 1** (answered from a Friday copy) | gone already; stays gone |
| **Market** (`get_market_context`): the regime word | U 7 | U 13 (8 of 9 buys: half size) | **H 4** (a buy size and a conviction cut written into the thesis) | U 3 | U 1 | U 2 | U 2 | – | 0 | U | keep |
| — S&P against its averages, its low, its high | U 1 | 0 | – | – | – | U 4 | U 4 | – | 0 | U | keep |
| — the S&P and Nasdaq on the day | 0 | U 1 | – | – | – | 0 | U 1 | – | 0 | – | keep |
| — sectors on the day | 0 | U 1 (ANGX) | – | U 3 (CSCO) | – | 0 | U 2 | – | 0 | – | keep |
| — sector funds above their 50-day | 0 | 0 | – | – | – | U 1 | U 4 | – | 0 | – | keep |
| — sectors over 3 months | U 1 | 0 | – | – | – | 0 | U 4 | – | U 2 | U | keep |
| — VIXY | 0 | 0 | – | – | – | U 1 | U 1 | – | 0 | – | keep |
| — industries against the S&P (`industries`) | – | – | – | – | – | U | U 4 | – | U | – | `detail: full` |
| **Write-ups** (`get_writeups`): the Market Reviewer's 9:00 | U 6 (per-stock news, the group's move) | – | – | – | – | U light | U 4 (its own last) | – | – | U 3 | keep |
| — the Portfolio Manager's last | – | – | – | – | – | U, **H** (copied 75 minutes later nearly whole) | – | H 1 (an agent echo, Dec 11) | 0 | – | keep (PM's own) |
| — the look back's last | – | – | – | – | – | 0 of 4 | – | – | U (its own) | – | keep (LB's own) |
| **Trades** (`get_trades`) waiting, the line | – | – | – | – | – | U | – | U 4 | U (first call, every run) | U 2 of 2 asks | keep, one rule (§4) |
| — the reason | – | – | – | – | – | U (ranks on it) | – | **H 2 of 4** (told not to repeat it) | U | U | `full` |
| **Positions** (`get_positions`) | – | – | – | – | – | – | – | (holdings via the table) | U (by analyst and playbook) | – | keep |

### 2.5 Playbooks, analysts, events and news

| Field | Mo | Tr | Wr | HR | AB | Di | PM, LB, Ch | After |
|---|---|---|---|---|---|---|---|---|
| The stock's own playbook: who belongs, the buy, the floor, its rules | U 9 | **U every buy** | U (the fit; ELF) | U (to say none fits) | U 2 (its holding triggers are the edit) | U 9 (its test) | Ch U 1 (through the library) | keep |
| The analyst's other playbooks | 0 (none on a stock) | **0 of 36** (avg 5.8k) | 0 (the pick needs 2–3k of 12.8k) | U (none fits) | 0 of 2 | 0 of 9 (10–13k unread) | – | on call, except where filing is the run's job |
| "Our record" on each playbook | 0 | 0 | 0 | 0 | 0 | 0 | – | **goes**; the record is `get_positions(group: playbook)`, used by the look back |
| Each trigger marked on the stock or not | – | 0 (used only through the same price) | – | – | 0 | – | – | **goes** |
| Trigger labels (W1, H1) | **H 1** (taken for a trigger id, ORCL) | – | – | – | – | – | – | stay as the playbook's names for them; `edit_triggers` refuses a label given as an id and names the stock's trigger (§5) |
| **Analysts**: the room line | U 1 | 0 of 29 | – | – | – | U 2 of 9 (sends never reached it) | 0 | on call; the buy tools refuse when full and say so |
| — the other analysts and their playbooks | 0 of 12 | U 1 of 42 (AGIO) | – | U 1 of 21 (`propose_move`) | – | – | PM U light, Ch 0 of 7 | on call (`get_analysts`) |
| **Events**: this week's reports and filings on the book (`this_week`) | U 3 of 12; **H** (NVDA's 8-K listed 3 days, read on the third) | – | – | – | – | – | MR U 3 | the reports are the "report out" situation; filings through `get_sec_filings` |
| — headlines since the close (`headlines`) | – | – | – | – | – | – | MR U ~4 of 22 stocks | a tool, `get_news` |
| — the Market Reviewer's notes of 5 days | – | – | – | – | – | – | MR U (no repeat; 2 thin notes Dec 16) | goes: each is in its stock's Activity at `row`, which the reviewer reads before judging a stock |
| — the hunters' picks (`discovery_picks`) | – | – | – | – | – | – | LB 0 (none graded) | goes (§9) |
| `web_search` | U 7 | U 18 (the only news source) | U 9 | U | – | U 8 | U | keep |
| `get_sec_filings` | U 8 | U 37 (30 of 52 calls were searches; 12 came back empty) | U 8 | U 20 | – | U 6 | U | keep |

---

## 3. What each agent needs

One paragraph each: what it decides, what an expert in its seat looks at, what the evidence adds, and what it gets after. "Up front" is the calls the engine makes before the model starts (§7).

**Morning run.** It walks one analyst's book at 10:00: every stock in a situation (trade or not, full or half, the floor, hold or withdraw a waiting sale), then every watch (file it, buy it, leave it), then its closing lines. A trader starts with his book on one screen, today's work flagged, his setups, the tape and the morning note. Runs used the table's work columns (Price, Triggers, Waiting for you, Situation, Next report, the averages), the situation stocks' decision fields, the regime word, the digest's per-stock news and the playbooks of the stocks in the book. They never used the snapshot, the other analysts, or the SPY, sector and VIXY lines. On Dec 16 every run called `get_stocks` full first, for the chart's levels and Wall Street's change.
- **Up front:** `get_playbooks(analyst)`, `get_market_context()`, `get_writeups(Market Reviewer)`, `get_portfolio()`, `get_theses(analyst, line)`, `get_theses(analyst, situation: any, row)`.
- **Gone:** the other analysts, the room, this week's events.
- `get_portfolio` stays although no run quoted it: its instructions ask every run to act on idle cash. If two weeks of runs still never use it, that sentence or that read goes (§10).

**Trigger run.** A trigger on one stock fired: carry out the plan or not (one trade at most, full or half, the floor), hold or withdraw a waiting trade, leave the triggers saying what it now waits for, write the note. A trader on a fire looks at the stock today against his plan: why he set this line, what his view is, what changed since he last looked, the chart, the tape for a buy. Runs used the row's triggers, KPIs and Activity, the stock's levels and valuation, the stock's own playbook and the regime word. 18 of 33 read deeper to get the whole opinion (`write_note` replaces it whole) and the trigger reasons. They never used the snapshot, the other playbooks, the other analysts, the room, the peers, insiders, company or returns.
- **Up front:** `get_playbooks(stock)`, `get_market_context()`, `get_theses(stock, row)`. The new `row` carries the whole opinion, the trigger reasons and the stock's levels, which is what the deeper reads were for.
- This answers the first plan's question 2.10 (`row` or `full`) from the evidence: neither as it stands; the recut `row`. ER-139 closes on it.

**Writer.** It researches a new or watched stock: direction, the playbook it files under, the opinion, KPIs, bull and bear, the watch triggers. An analyst writing a first report reads the company's numbers, its filings, the Street and the chart, and holds his setups in mind. Runs cited Wall Street (7), financials (5), insiders (4), the chart (6), the last report (5) and returns (3, which decided ELF's playbook). They used the playbooks' "what qualifies a buy". They never used the peers, the company paragraph, valuation as a cite, or any playbook's record. The market numbers hurt: 4 of 9 wrote a buy size, and WOR cut its conviction for one day's tape.
- **Up front:** `get_playbooks(analyst)` (filing is every run's job) and `get_theses(stock, full)`. For a stock with no thesis that is the stock at `full` and "no thesis yet".
- **Gone:** the market, the separate data pull, the situations part of its instructions.

**Holding refresh.** No run since Dec 10. Of the 21 before: would we buy it again at today's price, which playbook manages it now, is it still this analyst's, which triggers changed. Runs used the opinion, valuation (11), the chart (9), financials, insiders, Wall Street and the trade we're in (the only place that said which playbook CSCO was bought on). The other analysts were used once in 21 (one `propose_move`), the market 3 times.
- **Up front:** `get_playbooks(analyst)`, `get_theses(stock, full)`, `get_positions(stock, full)`, `get_trades(position, stage: all)`. That last read is today's "trade we're in", with each fill's reason and playbook.
- **On call:** `get_analysts`, `get_market_context`.

**After the buy.** A buy or an add filled: put on the holding's triggers, fit them, fix the floor only for what the buy didn't know, write the trade's note if missing. Both runs edited from the fill's message, the playbook's holding triggers and the stock's own triggers with their reasons. Neither used the chart, the report date, bull, bear, the 45 days or the other playbooks; code prices the triggers from the chart. The trade's note reached it three times (the message, Activity, the opinion).
- **Up front:** `get_playbooks(stock)`, `get_theses(stock, row)`.
- The fill's message stops repeating the note, which is in Activity.
- It loses `get_stocks` (never called) and the `stock_data` pull.

**Post-trade write-up.** No run since Nov 30. An Auto trigger traded: back it or not, and write the owner's note. The 3 runs used the message, the triggers and KPIs, and the web search. Each called for the stock's data first; that gave one fact in 3 runs.
- **Up front:** `get_theses(stock, row)`, which now carries the stock's price and levels.
- **On call:** `get_market_context`, and `get_sec_filings`, which its instructions ask for on a filing fire and its list lacks.

**Portfolio Manager.** Is each stock the best use of the money: buy a leading watch, sell or trim a laggard, rank the waiting trades, how much to own, what the account is missing. A PM starts from the whole book on one screen, the tape and the groups, the money by sector, and the queue with its reasons. Runs used the regime and averages, the industries, cash and sector shares, the waiting trades with reasons, its own last write-up and the table's work columns. They never used the look back's write-up. Their full reads of 8 to 14 stocks (up to 445k characters) gave reasons in words, never a figure; on Dec 10 the run copied a write-up it had made 75 minutes earlier.
- **Up front:** `get_market_context(full)`, `get_writeups(Market Reviewer)`, `get_writeups(Portfolio Manager)`, `get_portfolio()`, `get_theses(all, line)`, `get_trades(waiting, full)`.
- It reads the stocks it weighs at `row`, which now holds the reasons.
- **On call:** `get_analysts`, `get_playbooks`.

**Market Reviewer.** The desk's 9:00 read: what moved the market, what changed since yesterday, which of our stocks had news and whether it bears on the case, what dates are coming. Runs used the market lines and industries every day, its last digest, the headlines (about 4 of 22 stocks a day), this week's filings and a few table columns. They never used the snapshot.
- **Up front:** `get_market_context(full)`, `get_writeups(Market Reviewer)`, `get_theses(all, line)`, `get_news(ours, since: the last close)`, `get_sec_filings(scope: coverage, tier: material, days: 7)`.
- Its own notes are read on each stock it opens at `row` (§2.5).

**8 PM digest.** The owner's end of day: the day, the fills, each waiting proposal in a sentence, the cash. It decides nothing. Runs used value, day, cash, fills and since-start, and the holdings' value and gain. They never used the ~30 watches (26k characters). They repeated the reasons they are told not to repeat in 2 of 4 runs.
- **Up front:** `get_portfolio()`, `get_positions(open)`, `get_trades(waiting, line)`.

**Look back.** Friday's review: watches that ran without us, holdings past their floor, the week's trades and answers, each analyst's and playbook's record, what ran that we don't cover, and whether a miss is a pattern. Every run called `get_trades` for the week first, a read missing from its first message. Runs used the table's since-the-watch cells, the records by analyst and playbook, the sectors' 3 months, the industries and its own last write-up. They never used the snapshot, the PM's write-up or the hunters' picks. Their full reads gave reasons only.
- **Up front:** `get_trades(stage: all, since: Monday)`, `get_market_context(full)`, `get_theses(all, line)`, `get_writeups(look back)`.

**Chat about one stock, or the whole account.** It answers, advises with what a trade does to the whole book, and acts on the owner's word. A good advisor on one stock looks at the view, the KPIs, what happened lately and the owner's own notes, the trade waiting, the triggers, the Street, the price and a few chart numbers. That is what the chat used. It used bull, bear, company or older Activity in 2 of 7 reads, and needed only trigger ids in the two edit sessions. It never called `get_stocks` once the table had the price. It answered from stale or second copies three times. On Dec 12 the pinned situation stocks led it to sell GEV.
- **Up front, on every message, as calls with their time** (the owner's settled call): `get_portfolio()` and `get_positions(open)`. The pinned analyst's brief stays in its instructions.
- **On call:** `get_theses` (one stock at `row` is exactly the list above), `get_trades`, `get_market_context`, `get_writeups`, `get_news`, `get_playbooks`, `get_analysts`.

**Discovery (5).** Screen the analyst's universe with one playbook's test, read the top, send the best few. Each run used its own test playbook only, and the screen. It never used the book's lines (`ours: leave_out` does it), the other playbooks or any record. It read passed and dropped stocks at 4 to 79k characters for one sentence of why.
- **Up front:** `get_playbooks(<its playbook>)`, named on its record. The send limit goes in the schedule's message.
- The reason a stock was passed on or dropped is now in its line (§2.1).

---

## 4. The tools after

Thirteen reads. Each has one job, takes a depth where it has one (the same three words everywhere), and is the one writer of its facts. A fact shown inside another read is that tool's text, by its code.

| Tool | Its job | Arguments | Depths, and who reads each |
|---|---|---|---|
| `get_portfolio` | The account's money | none | One read: value and cash; the day and since the start; the account by sector and industry with its stocks; today's fills. For the chat, the PM, the digest and the morning run. Defined again (deleted Dec 10) with the snapshot's writer |
| `get_positions` | Our holdings and sales, in money | as today | No change. `line` a holding each; `full` adds the first buy and floor; `group` gives the record by analyst or playbook |
| `get_trades` | Trades: waiting, or the owner's answers | as today | `line`: the stock, side, shares and dollars, share of the account, analyst, when and at what price proposed, when it ends, the price now and the move since, how often proposed. `full` adds the reason. **One rule for what waits: a trade ends at its close.** The 50 cap goes. `get_theses`' "Waiting for you" is this line |
| `get_stocks` | Any stock's market facts, ours or not | as today, `detail: line \| row \| full` (renamed from `depth`, PR 1) | `line`: the screen's columns. **`row`, new**: the line, the chart's levels (averages, swings, gaps, base, report-day levels, pivot), Wall Street with its last month's change, the valuation, the last report and the next. `full`: the row, the 8 reports before and how each day traded, financials with the estimates, returns on capital, insider trades, an event date on file. One writer, which takes over the Writer's pull |
| `get_theses` | Our record on our stocks | as today | Each depth carries the stock as `get_stocks` gives it at the same depth, then: `line`, the table (§2.1); **`row`, the decision read** (§2.2): situations, floor, expectation, every trigger with id, distance and reason, the trade waiting, belief, the whole opinion, KPIs, conviction and its reason, Activity since the last look with the owner's notes and last answer; `full`, add bull, bear, company, the 45 days, paper record. A stock with no thesis returns the stock and says so |
| `get_market_context` | The market | `detail: line \| full` | `line`: today's lines. `full` adds the industries against the S&P |
| `get_writeups` | What an account agent last wrote | as today | Replaces the four write-up blocks and the digest piece. Links and headings kept, one writer |
| `get_sec_filings` | Find and read filings | as today | No change |
| `get_news` | Headlines on stocks since a time | `tickers` or `ours`, `since` | **New, from the `headlines` block's loader.** The only news read besides the web search, which every agent noted it lacked |
| `get_playbooks` | A playbook's words and triggers, as Settings > Playbook shows them | `names`, `analyst` or `stock` | **New.** Replaces the two playbook blocks and the library's playbook topic. No record, no marks, no kinds |
| `get_analysts` | The analysts | `detail: line \| full`, `analyst?` | **New.** Replaces `list_analysts`, `read_analyst_config` and three blocks. `line`: name, on or paused, what it is for in a sentence, its playbooks by name, room, trade size. `full` adds its strategy, settings and Triggers-tab rules |
| `get_catalyst_calendar` | FDA decisions across the market | as today | Kept for the FDA dates hunt and the chat; taken off the trigger run (1 call in 42; the stock's own date is in its read) |
| `read_knowledge_library` | The builders' catalogs | as today, less the playbook topic | Builders and editors only; off the chat and the look back |

**Every field that goes, and why** (from §2):
- **The thesis table:** Cost, 5-day, vs S&P 3-month, Mkt cap, Industry. Never quoted; each is one call away in `get_stocks` or `get_positions`.
- **The thesis record:** its own copy of the price, the chart line, Wall Street and the last report. They are the stock's, said once by `get_stocks`; the three prices for one stock came from these copies. The inherited rules at `full` are said once per read.
- **The stock's facts:**
  - the company paragraph (never used; the industry stays);
  - the peer table (0 of 72 runs, wrong in 3 of 9);
  - the filings list (listing is `get_sec_filings`' job, and its "not pulled" line drove 23 calls);
  - the "Today" heading (the line's cells say it).
- **The playbooks:** each one's record, and the marks of its triggers on the stock.
- **The waiting trade:** the cell's own rule for when a trade ends, and the 50 cap.

---

## 5. The write tools

**`write_note`: edit the opinion, don't replace it.**
- **Today:** `opinion` "replaces the stored opinion whole". A run that saw one paragraph writes one back. 13 of 15 trigger runs without the deep read wrote a one-paragraph opinion. On Dec 16 the morning run cut CSCO's, MU's and NVDA's by 55 to 65%, and CSCO lost its report figures. Four runs avoided it by not writing an opinion at all.
- **After:** `opinion` is a list of edits, as Claude Code's Edit works: `{ old_text, new_text }`, each `old_text` quoted exactly from the stored opinion and found once. Usually it is the summary paragraph, rewritten with the verdict. The reasoning with its numbers stays unless the run changes it.
  - The reply returns the opinion as saved.
  - A quote that isn't found once is refused (it is impossible), with the stored opinion's paragraphs so the run can quote again.
  - The decision read now carries the whole opinion, so the run has seen what it edits, as Edit requires a Read first.
- No new stored field: the opinion is the same text. The field contract changes from free text to an edit.

**`edit_triggers`.** It already changes one trigger by id. What forced reads was finding the id. The line now carries it. One fix to its reply: a playbook's label (W1, H2) given where an id goes is refused with the id of the stock's trigger that came from that label (the ORCL run needed three calls).

**`submit_thesis` (the Writer's save) is unchanged.** A refresh rewrites bull, bear and the opinion, and the Writer reads `full` up front, so it has what it replaces.

**After the buy's message** stops repeating the trade's note, which is in Activity.

---

## 6. Every new argument and tool, checked against the owner's rule

No new stored field, no kind, no "only when". Each reads what is stored today.
- **One argument for depth, `detail`, in every read tool** (`get_stocks`, `get_theses`, `get_positions`, `get_trades`, `get_market_context`, `get_analysts`), with the same words for the same job: `line` to scan, `row` to decide, `full` to research. `get_stocks` takes `depth` today; PR 1 renames it.
- **`get_stocks(detail: row)`.** A depth over data `get_stocks` and the Writer's pull already load.
- **`get_theses` carrying the stock at the same depth.** It shows `get_stocks`' text, by its code. It replaces the first plan's `stock_data` argument: no argument at all.
- **The id in the Triggers column, and the reason in a passed or dropped stock's line.** Both are stored: the trigger's id, and the closing note written when it was passed on or dropped.
- **`write_note`'s opinion as edits.** The same stored text. The one refusal is the impossible case.
- **`get_news`.** The `headlines` loader as a tool: Finnhub's company news, which the app already fetches.
- **`get_playbooks`.** Reads a playbook as Settings > Playbook shows it: its words and its triggers. Nothing decides which playbook a stock may use.
- **`get_analysts`.** Reads `AgentConfig` as the two tools it replaces do. The room is a count of theses against an existing setting.
- **`get_portfolio`.** The snapshot's existing writer.

No record lists a call by the stock's state. `get_theses(analyst, situation: any, row)` is a filter on stored facts, the same for every run.

---

## 7. The mechanism (PR 0, being built)

- **The engine makes each call up front itself, before the model starts.** It runs the tool from the full registry with the run's context, whether or not the tool is on the agent's list. The list only decides what the agent may call later.
- **Each call goes in as a real earlier tool call with its result:** the exact call with its real arguments, and the time of the read inside its reply (`asOf`). The run page draws it with the tool rows it already has. Where the model API refuses a call the model didn't make, the reply goes in as text under the exact call.
- **Cache order:**
  1. the instructions;
  2. the calls that are the same on every run (the analyst's playbooks);
  3. the date and the calls that change;
  4. the message.
- **No condition on the stock's state picks a call.** A record lists the same calls for every run of that agent.
- **Three things are not calls:** the agent's instructions file, the analyst's own brief in it, and the message that starts the run.

| Agent | Up front after | Deleted from its first message |
|---|---|---|
| Morning run | `get_playbooks(analyst)`, `get_market_context()`, `get_writeups(Market Reviewer)`, `get_portfolio()`, `get_theses(analyst, line)`, `get_theses(analyst, situation: any, row)` | the room, the other analysts, this week |
| Trigger run | `get_playbooks(stock)`, `get_market_context()`, `get_theses(stock, row)` | the snapshot, the stock's data, the other playbooks, the situations part, the other analysts, the room |
| Writer | `get_playbooks(analyst)`, `get_theses(stock, full)` | the market, the stock's data pull, the situations part |
| Holding refresh | `get_playbooks(analyst)`, `get_theses(stock, full)`, `get_positions(stock, full)`, `get_trades(position, stage: all)` | the market, the stock's data pull, the trade we're in, the other analysts |
| After the buy | `get_playbooks(stock)`, `get_theses(stock, row)` | the stock's data, the other playbooks, the deep record |
| Post-trade write-up | `get_theses(stock, row)` | the market |
| Portfolio Manager | `get_market_context(full)`, `get_writeups(Market Reviewer)`, `get_writeups(Portfolio Manager)`, `get_portfolio()`, `get_theses(all, line)`, `get_trades(waiting, full)` | the look back's write-up, the analysts |
| Market Reviewer | `get_market_context(full)`, `get_writeups(Market Reviewer)`, `get_theses(all, line)`, `get_news(ours, since the last close)`, `get_sec_filings(coverage, material, 7 days)` | the snapshot, this week's reports, its notes as a list |
| 8 PM digest | `get_portfolio()`, `get_positions(open)`, `get_trades(waiting, line)` | the stock table, the trades' reasons |
| Look back | `get_trades(stage: all, since: Monday)`, `get_market_context(full)`, `get_theses(all, line)`, `get_writeups(look back)` | the snapshot, the PM's write-up, the analysts, the hunters' picks |
| Chat | every message: `get_portfolio()`, `get_positions(open)` | every message's stock table, market, digest and situation stocks (about 40k characters a message) |
| Discovery (5) | `get_playbooks(<its playbook>)` | the book's lines, the other playbooks, the room |

**Tool lists.**
- The trigger run loses `get_catalyst_calendar`.
- After the buy loses `get_stocks`.
- The post-trade write-up gains `get_sec_filings`.
- The Holding refresh gains `get_analysts` and `get_market_context`.
- The PM gains `get_playbooks` and `get_analysts`.
- The look back and the chat swap `read_knowledge_library`, `list_analysts` and `read_analyst_config` for `get_playbooks` and `get_analysts`.
- The chat gains `get_portfolio`, `get_market_context` and `get_news`.
- `get_news` goes on the trigger run, the morning run and the chat, besides the Market Reviewer.

**What is deleted.** Rough line counts, from today's files:

| Goes | About |
|---|---|
| 19 context loaders and their catalog: `the-stock.ts`, `stock-data.ts`, `the-book.ts`, `rows.ts`, `situations.ts`, `this-week.ts`, `market-and-portfolio.ts`, `industries.ts`, `writeups.ts`, `waiting-trades.ts` (+ test), `playbooks.ts`, `other-analysts.ts`, `the-trade.ts`, `discovery-picks.ts`, `reviewer-notes.ts`, `bundles.ts`, the bulk of `context.test.ts`; `headlines.ts` moves into `get_news` | 1,700 |
| The Writer's own pull: `thesis-research/pull-data.ts`, the data-block writer's own sections in `format-data-block.ts` (peers, filings list, history), `stock-part.ts`, the peers loader | 650 |
| `list_analysts`, `read_analyst_config` (`get_analysts` takes their place), the library's playbook topic | 250 |
| The account table's own query (`stock-table-load.ts`), the waiting cell's own rule (`work-inputs.ts`), the snapshot pieces (`portfolio-block.ts`, into `get_portfolio`), the trigger-run filter in `situations.ts` (`NOT_FOR_THE_TRIGGER_RUN`) | 300 |
| About 30 sentences in the agents' files that name a block by where it sits | — |
| **Added back:** `get_stocks`' row, `get_playbooks`, `get_analysts`, `get_portfolio`, `get_news` (net of the move), `write_note`'s edits | +550 |
| **Net** | **about −2,350** |

---

## 8. The build, in rounds

PR 0 (the engine: calls up front as real tool calls) is being built in another session and is treated as done.

Every PR:
- its layer on its first line;
- one job;
- its own changes to the agents' instruction words;
- its guide pages;
- the free `--inputs-only` build before and after, read agent by agent;
- no paid scoring and no local jest or tsc: CI judges;
- the owner's click.

**Shared files** for every record PR (R): the agents' records and files in `lib/agent/engine/agents/`, `lib/agent/modes.ts`, `lib/agent/prompt-size.test.ts`, the wire goldens in `lib/agent/__fixtures__`, the engine fixtures, `docs/guide/agents/`.

| Round | PR | Layer | What | Needs | Files | Closes |
|---|---|---|---|---|---|---|
| 1 | 1 | Tool | `get_stocks`: its `depth` argument renamed `detail`; `row` new; `full` takes the Writer's pull's sections (financials, returns, insiders, event date); the company paragraph, peers and filings list go. Measure vendor calls and seconds for `row` on 5 stocks and `full` on 1 | — | `lib/agent/tools/get-stocks.ts` and test, `lib/agent/tools/get-stock-data.ts`, `lib/agent/thesis-research/format-data-block.ts`, `lib/market-data/price-structure.ts` | — |
| 1 | 2 | Tool | `get_trades`: one rule for what waits (it ends at its close), dollars and share of the account in the line, the cap lifted | — | `lib/agent/tools/get-trades.ts` and test, `lib/agent/proposal-line.ts` | — |
| 1 | 3 | Tool | `write_note`: the opinion as edits | — | `lib/agent/tools/write-note.ts`, `thesis-fields.ts`, `field-contract.ts`, `lib/agent/engine/agents/how-a-review-ends.md` | — |
| 2 | 4 | Tool | `get_theses`: each depth carries the stock at the same depth; `row` recut (§2.2); the line's columns cut, trigger ids in, the waiting cell as `get_trades`' line, a passed stock's reason; its own price, chart, street and last report go | 1, 2 | `lib/agent/tools/get-theses.ts` and tests, `lib/agent/row-for-model.ts`, `lib/agent/stock-table.ts`, `stock-table-load.ts`, `work-inputs.ts`, `theses-text.ts`, `lib/agent/shapes.guard.test.ts`, `lib/agent/engine/agents/reading-stocks.md` | — |
| 2 | 5 | Tool | `get_playbooks`, new; the library's playbook topic goes; `edit_triggers` refuses a label given as an id with the right id | — | new `lib/agent/tools/get-playbooks.ts` and test, `lib/agent/tools/index.ts`, `read-knowledge-library.ts`, `edit-triggers.ts`, `lib/agent/knowledge/playbooks.ts` | — |
| 2 | 6 | Tool | `get_analysts`, new; `list_analysts` and `read_analyst_config` deleted from the registry | — | new `lib/agent/tools/get-analysts.ts` and test, `lib/agent/tools/index.ts`, `list-analysts.ts`, `read-analyst-config.ts` | — |
| 3 | 7 | Tool | `get_portfolio`, defined again with the snapshot's writer | — | new `lib/agent/tools/get-portfolio.ts`, `lib/agent/tools/index.ts`, `lib/agent/portfolio-block.ts` | — |
| 3 | 8 | Tool | `get_news`, new, from the headlines loader | — | new `lib/agent/tools/get-news.ts`, `lib/agent/tools/index.ts`, `lib/agent/context/headlines.ts` | — |
| then | 9 | Context (R) | The trigger run, After the buy and the post-trade write-up as calls (§7); the trigger run's situations part goes; the fill's message stops repeating the note; their tool lists | 0, 4, 5 | `lib/agent/context/the-stock.ts`, `stock-data.ts`, `situations.ts`, `lib/inngest/functions/tactical-run.ts`, `after-buy-run.ts`, `trigger-run.md`, `after-buy.md`, `post-trade-writeup.md` | ER-139 |
| then | 10 | Context (R) | The Writer and the Holding refresh as calls; the Writer's pull deleted; the Writer's situations part and the trigger-run filter go | 9 | `lib/agent/run-thesis-writer.ts`, `lib/agent/thesis-research/pull-data.ts`, `lib/agent/context/the-trade.ts`, `lib/agent/situations.ts`, `writer.md`, `holding-refresh.md`, `research-rules.md` | ER-179 |
| then | 11 | Context (R) | The book agents as calls: morning run, PM, Market Reviewer, digest, look back; `the_book`, `this_week`, `headlines`, `reviewer_notes`, `waiting_trades`, the write-up blocks, `industries`, the market and snapshot pieces, `discovery_picks`, `other_analysts`, `analyst_room` go | 10, 6, 7, 8 | `lib/agent/context/` (those loaders), `morning-run.md`, `portfolio-manager.md`, `market-reviewer.md`, `portfolio-digest.md`, `look-back.md` | — |
| then | 12 | Context (R) | The chat: the two calls on every message; nothing else rides on a message | 11 | `lib/agent/engine/agents/chat.ts`, `chat.md`, `app/api/agent/[mode]/route.ts` | ER-200 |
| then | 13 | Context (R) | Discovery: its playbook as a call, the send limit in the message, the book's lines go | 12 | the five `discovery-*.ts` and `.md`, `lib/agent/engine/schedule.ts` | — |
| then | 14 | Docs + cleanup | The context catalog and bundles deleted; PRINCIPLES (§3, §4's order, "Never"'s situations line, §8's shapes), CLAUDE.md, the guide | 13 | `lib/agent/context/index.ts`, `bundles.ts`, `fact.ts`, `docs/PRINCIPLES.md`, `CLAUDE.md`, `docs/guide/` | ER-189 |

**What PR 4's cut columns change.** Cost, 5-day, vs S&P 3-month, Mkt cap and Industry are cut from what agents read only. The owner's pages and their tables don't change, unless a page draws from the same code; then PR 4 names that page and keeps its columns.

**PR 3 and the owner's open PR 1557 (ER-130)** both write `how-a-review-ends.md`. PR 3 rebases on 1557 once that merges.

No two PRs in a round write the same file, except `lib/agent/tools/index.ts`: a new tool adds two lines there, and the second PR to merge rebases them. PRs 9 to 14 each change records and the shared files, so they go one at a time.

---

## 9. Questions that are the owner's

1. **The account's week, month and year, and its beta, in `get_portfolio`.** No agent used either in any run read (about 60 runs across 8 agents). You asked for the beta on Dec 4. Recommendation: keep both on the page, and leave them out of what agents read.
2. **The look back stops grading the hunters' picks.** The block was never used (none graded yet), and discovery is reviewed in its own track with you. Recommendation: the section leaves the look back, and discovery's own review grades its picks. Without that, it needs a picks read of its own.

The first plan's question (the trigger run's stock at `row` or `full`) is answered by the evidence: the recut `row` (§3, trigger run).

---

## 10. Checks, and what was found in passing

**Live checks after the merges** (no paid scoring):
- exact repeats of a call made up front;
- input tokens and steps per run against Dec 16;
- vendor calls and seconds for `get_stocks` at `row` and `full`;
- opinions kept whole across a look (paragraph counts before and after);
- whether the morning run ever uses `get_portfolio` for idle cash;
- whether the Market Reviewer writes a repeat note;
- whether the chat calls `get_trades` when asked what waits.

**Found in passing** (each its own tracker issue, not built here):
- The "Market risk-off" word lags by its own text. On Dec 16 three trigger runs said "still risk-off" with the S&P up, and 8 of 9 buys took half size on it. This is for the market read's review.
- GEV's situation stayed "below $730" with the price at $748, and two morning notes repeated it.
- `edit_triggers` takes `rationale` where the runs wrote `reason`, and the Writer's save needs `review_why`: four wasted steps.
- After the buy's first call names the stock's own playbook again, a no-op in 2 of 2 runs.
- The PM's Dec 10 trigger run copied its own write-up from 75 minutes earlier.
- The chat lacks `withdraw_trade` and `propose_move`, which its instructions offer.
- The 8 PM digest cites web pages for figures that came from the account.
- The Holding refresh has not run since Dec 10.
