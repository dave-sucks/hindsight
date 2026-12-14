# One list per read: the plan

Plan, Dec 13, 2026. Every price and move in it is made up.

**This is the build plan from here.** Where it differs from an older document, this one is right.

- It finishes ER-150's map, "One shape for each thing" (https://claude.ai/artifact/WNS9tRmQKnQ3nBJCvPbMM9).
  - The map's steps 1 to 5 and 7 are merged: #1466, #1469, #1471, #1472, #1473, #1474, plus #1477.
  - This plan replaces the map where they differ (§12).
  - It carries the map's open step 6 (the analyst, the playbook and the market) as PR 6.
- It replaces two parts of `docs/plans/TOOLS.md`: the depth rule in §2 ("`row` is sent only by the work list's loader") and what §4 says comes up front.

## 0. What this fixes

A get_theses read today sends the same stocks up to four times:
- `stocks`: the table;
- `theses`: full rows;
- `quiet_theses`: short rows;
- `cards`: the old chat carousel.

A stock sold in the last two weeks comes a fifth way, `sold_to_review`. Until Dec 11, a passed or retired stock came back as a separate `passed` list with other fields.

The tool also decides which stocks get detail. Ask for a list at row depth, and only the stocks in a situation come back as rows; every other stock is cut to a line (`work()`, `get-theses.ts`).

Each rebuild added the right shape beside the old ones and kept the split. This plan deletes them, and a test stops them coming back.

## 1. The rules

1. **There are four records:** a stock (with our thesis on it, if we have one), a trade, a position and a write-up. Each has one row type and one writer.
2. **A read returns one list of rows of one type,** inside one envelope (counts, what was left out, warnings, notes). Each column holds one fact, and what a column means is said once, above the rows. No sentence stands in for a field.
3. **Filters pick which rows. A filter left out filters nothing,** with two named defaults:
   - `analyst` left out is the run's own analyst; a run that belongs to no one analyst (the chat, the Portfolio Manager, the Market Reviewer, the digest, the look-back) reads every analyst's;
   - get_trades' `stage` left out is the trades waiting for the owner now.
4. **Detail picks how much: `line`, `row` or `full`.** It applies to every row in the reply, and it defaults to `line` everywhere. The code never decides that one stock gets more than another.
5. **A stock comes once in a read.** Every read, at every depth, is one table: the column names once, then one row per stock, with every line column. At `row` and `full` the same table gains columns for the short facts, and each stock's paragraphs (opinion, bull and bear case, Activity) come in one labelled block under the table. Nothing in the row is sent again. A stock that came up front comes back from a tool only deeper.
6. **What the rows share comes once:** the notes, and at `row` and `full` the rules every stock inherits.
7. **The columns are fixed for each tool and depth.** `line` reliably returns the line columns and `row` the row columns, whatever the stocks: an empty cell is a dash, never a missing column. The page may hide a column that's empty on every row, to save width; the agent's columns never change.
8. **A reply carries data, never instructions.** What to do about a situation is training: it lives in the situation's skill file and comes in through the instructions of the agents whose job it is. The tool provides information; the agent decides what work to do with it.
9. **A tool that acts answers with what happened, then the trade's line if it made one, then the stock's line after the change.** Never the full row.
10. **The screen draws the rows.** No tool sends a second copy for the screen.
11. **Everything up front is a call of these same tools,** printed as the tool gives it.
12. **Old runs keep their records.** One function converts an old shape into rows when an old run is shown.
13. **Nothing new is stored.** Every field below exists today.
14. **A test fails when a read's reply carries a second list of its record,** or when code writes a record another way.

## 2. The tools and their shapes

### 2.1 get_theses: our stocks, at any status

**What it answers:** which stocks we have a thesis on, and what we think and have done about each.

**Inputs:**

| Input | Values | Left out |
|---|---|---|
| `tickers` / `ids` | Stocks by name or thesis id, at any status | Not filtered |
| `status` | Any of `HOLDING`, `PROMOTED`, `WATCHING`, `PASSED`, `SOLD`, `DROPPED`, `REPLACED`. The last three are a retired stock, by its stored `retiredReason`. `RETIRED` means all three. | Every status |
| `situation` | `any`; `none`; or one situation by name ("possible sell", "report coming", "just sold"…) | Not filtered |
| `analyst` | One analyst by name | The run's own analyst. A run that belongs to no one analyst (the chat, the Portfolio Manager, the Market Reviewer, the digest, the look-back) reads every analyst's. |
| `playbook` | One playbook by name, or `none` | Not filtered |
| `since` | YYYY-MM-DD: stocks whose current status began on or after it (the date in their Since cell) | Not filtered |
| `sort_by`, `sort` | `day` or `since`; `desc` or `asc` | Held first, then promoted, watching, and the ended ones newest first |
| `detail` | `line`, `row` or `full`, for every stock in the reply | `line` |
| `limit` | How many rows | 50 at `line` and `row`. At `full`, a size budget in characters, set by measuring real books (on Dec 10, six stocks at full came to 190k characters, mostly 5–11k of Activity each). |

When a cap leaves stocks out, `left_out` names them and gives the exact call that gets them, for example `get_theses(tickers: [D, E, F, G], detail: full)`. A run never works 10 of 14 stocks without knowing it.

**The reply:**

```ts
{
  asOf: string | null,        // when the newest price printed
  count: number,              // rows sent
  left_out?: string,          // which stocks matched and weren't sent, and the call that gets them
  priceWarnings?: string[],
  notes?: string[],           // the account's and the analyst's notes, while they last
  stocks: StockRow[]          // the only list
}
```

**The row, `StockRow`.** One type, one fact per column. A field that doesn't apply to a stock is `null`.

| Field | `line` | `row` | `full` |
|---|---|---|---|
| `id`, `ticker`, `status` (the word only: held, promoted, watching, passed, sold, dropped, replaced), `analyst`, `situations`, `playbook` ("no playbook" when there is none, the one word everywhere), `industry` | yes | yes | yes |
| `price`, `dayPct`, `sinceClosePct` (while the market is shut), `volume`, `move5dPct`, `vsSpy1M`, `vsSpy3M`, `vs21dPct`, `vs50dPct`, `offHighPct`, `marketCap`, `nextReport` | yes | yes | yes |
| Since: `sinceOn` (the day the current status began: the first buy, the watch, the pass or the sale), `sinceMovePct` (from that day's close to now), `sinceSpPct` (the S&P over the same days) | yes | yes | yes |
| A holding's `shares`, `cost`, `gainPct`, from the position's one writer (`lib/agent/position-line.ts`, the same one get_positions uses) | yes | yes | yes |
| `triggers`: each trigger's sentence, its id, and how far the price is from its line | yes | yes | yes |
| `waiting`: the trade waiting for the owner, as the trade's line, with when it ends | yes | yes | yes |
| `outlook`, `conviction`, `coreBelief` | yes | yes | yes |
| `chart` (its levels), `floor`, `floor_risk`, `expectation`, `catalyst`, `last_report`, `kpis`, `street`, `research` | | column | column |
| `waiting_elsewhere`, `buyBlockedByFull`, `heldThroughFloor`, `repeat` | | column, when true | column, when true |
| `opinion`, `conviction_rationale` | | block: first paragraph | block: whole |
| `said` (its Activity) | | block: since the last look | block: the 45 days |
| `company`, each trigger's reason, the waiting trade's reason, `bull_case`, `bear_case`, `paper_record` (promoted), `supersededBy` | | | block |

Where each field comes from:
- The `line` fields are today's stock table row (`StockTableRow`, `lib/agent/stock-table.ts`) plus `coreBelief`, with two of its cells split into one fact each: Since (today one sentence with the date, price, days, move and S&P) and Position (today one sentence with shares, cost and gain).
- The `row` and `full` fields are today's row catalog (`ROW_FIELDS`, `lib/agent/row-for-model.ts`).
- `waiting` and `proposal_waiting` become one field, and say when the trade ends.
- Status is the status word and nothing else. Why a stock was passed on, sold or dropped is where every thesis's thinking is: its opinion, its core belief and its notes (Activity), read at `row` or `full` like any other stock's.

**What the agent reads** (`lib/agent/theses-text.ts`). A table, as today (`stockTableLines`, `lib/agent/stock-table.ts`): what the columns mean once, the column names once, then one row per stock, cells split by `|`.

```
6 stocks: 1 held, 1 promoted, 1 watching, 1 passed, 1 sold, 1 dropped.
Notes to the account: …                                                          ← once, if any
Prices as of the Dec 11 close. Since: the day the current status began. Move since and S&P same days: from that day's close to now. Gain: from the average cost. …   ← once
Theses (6)
Stock | Status | Price | Day | Since | Move since | S&P same days | Shares | Cost | Gain | Triggers | Situation | Waiting for you | Since close | Volume | 5-day | … | Core belief
CRWD | held | $412.00 | +2.1% | Oct 20 | +9.0% | +2.4% | 40 | $378.00 | +9.0% | Sell if below $372.00 · 9.7% away | — | — | … | Endpoint consolidation keeps it the share taker.
ZS | passed | $230.00 | −0.8% | Nov 12 | +8.3% | +1.2% | — | — | — | — | — | — | … | Security spend shifts to its platform.
```

At `row` and `full`, the same table carries more columns (Chart levels, Floor, Expectation, Last report, KPIs, Street…). Under it come the rules every stock inherits, once, then one block per stock for its paragraphs. No instruction text: what a situation asks is in the instructions of the agents whose job it is (§3).

```
### CRWD
Opinion: Consolidation is still running its way: net new ARR grew faster two quarters in a row.   ← first paragraph at row, whole at full
Said since the last look: Dec 11 note: platform deals cited at a peer conference.                  ← the 45 days at full
(full also: Company, each trigger's reason, Bull case, Bear case)
```

A read of one stock is the same table with one row. The one-stock format (each cell after its column's name, joined by dots, `stockLines`) is only what a tool that acts sends back about the stock it changed.

**A line read with every status in it:**

| Stock | Status | Price | Day | Since | Move since | S&P same days | Shares | Cost | Gain | Triggers | Situation | Core belief |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| CRWD | held | $412.00 | +2.1% | Oct 20 | +9.0% | +2.4% | 40 | $378.00 | +9.0% | Sell if below $372.00 · 9.7% away | | Endpoint consolidation keeps it the share taker. |
| ANET | promoted | $98.40 | +0.6% | Dec 1 | +6.8% | +0.9% | 60 | $92.10 | +6.8% | Sell if below $86.00 · 12.6% away | promoted to live | AI networking spend outgrows servers. |
| CELH | watching | $48.20 | +3.4% | Dec 2 | +11.0% | +0.9% | | | | Buy if it closes above $47.50 · crossed | possible buy | The distribution reset is done. |
| ZS | passed | $230.00 | −0.8% | Nov 12 | +8.3% | +1.2% | | | | | | Security spend shifts to its platform. |
| PANW | sold | $181.40 | +1.9% | Dec 9 | +3.1% | +0.4% | | | | | just sold | Platform deals keep growing. |
| VRTX | dropped | $455.00 | +1.1% | Dec 11 | +4.6% | +0.3% | | | | | | Its pain drug takes the market. |

### 2.2 get_stocks: any stock, ours or not

**What it answers:** what the market and the company say about a stock, whether or not we have a thesis on it.

- **Inputs (unchanged):** `tickers`, the screen filters (`filters` on columns, `trends`, `sectors`, `industry_groups`, `industries`, `reports_within_days`, `analyst_universe`, `exclude`), `ours` (keep or leave out the stocks we hold and watch), `sort_by`, `sort`, `limit`, `depth` (`line` or `full`), `since`.
- **The reply:** `{ asOf, closeOf, count, left_out?, notes?, stocks: StockRow[] }`. These are the same row type as get_theses:
  - `status` is our status on the stock, or blank when we have none;
  - the thesis fields are `null`;
  - the filter's own numbers ride in `extra`.
- **At `full`:** each named row gets the stock's data (the chart's levels, swings, base and gaps; the company; its last eight reports; the business's returns over five filed years), up to 10 stocks.
- **Same type, two tools:** get_stocks fills the market and company fields; get_theses fills what we believe and have done. Merging the two tools is a separate decision (§9).

### 2.3 get_trades: the trades

**What it answers:** every buy, add, trim and sale proposed, and the owner's answer.

- **Inputs (unchanged):**
  - `stage`: left out, the trades waiting for the owner now (a named default); otherwise `FILLED`, `REJECTED`, `EXPIRED`, `WITHDRAWN` or `all`;
  - `intent`, `since`, `until`, `ticker`, `position`, `analyst`, `playbook`, `detail` (`line` or `full`), `limit`.
- **The reply:** `{ count, left_out?, trades: TradeRow[] }`.
- **The row** (written by `proposalLine`, `lib/agent/proposal-line.ts`): ticker, side and shares, analyst, playbook, the stage, when a waiting trade ends ("ends today at the close"), the date and price proposed, the owner's answer and when, the fill's price, the price now, the move since and the S&P over the same days, what the answer made or lost, and its id. `full` adds the reason and how it ended.
- **What changes:** the tool stops sending `items` (its screen table). The screen draws the trades from `trades`.

### 2.4 get_positions: the positions

**What it answers:** what we hold and what we sold, and how each did.

- **Inputs (unchanged):** `status` (open, sold or both), `ticker`, `analyst`, `playbook`, `since`, `until`, `detail`, `group`, `limit`.
- **The reply:** `{ asOf, count, left_out?, positions: PositionRow[] }`. With `group`, it sends `groups` (each analyst's or playbook's totals) instead of rows. A total is its own record, not a copy of the rows.
- **The row** comes from the position's one writer, `lib/agent/position-line.ts`. That's the same writer as the stock row's `position`, so one position never reads two ways. Each row carries the S&P over the same days and what it gave back from its high. PR 5 checks the group totals carry both too.
- **What changes:** the tool stops sending `items`.

### 2.5 get_writeups: the write-ups

**What it answers:** what the Market Reviewer, the Portfolio digest, the Portfolio Manager and the look-back last wrote.

- **Inputs (unchanged):** whose, `since`, `limit`.
- **The reply:** `{ count, writeups: [{ writer, writtenAt, text }] }`.

### 2.6 The tools that act, and the rest

- **The tools that act:** `place_trade`, `sell`, `add`, `withdraw_trade`, `propose_move`, `edit_triggers`, `write_note`, `stop_watching`, `watch_again`, `pass_on_stock`, `watch_stock`, `set_catalyst_date`, `set_conviction`, `dispatch_thesis_research`, `submit_thesis`, `suggest_chat`.
  - Each answers with what happened and its consequence in numbers; a refusal says why and what to do instead.
  - Then the trade's line, if it made one, from the trade's writer.
  - Then the stock's line after the change, from the stock's writer.
  - Never the full row: an agent that needs more calls get_theses.
  - This is how #1472 built them (`lib/agent/reply-lines.ts`). PR 2 checks every tool that acts, `write_note` and `suggest_chat` included, and removes anything else they send.
- **Research reads that return text, unchanged:** `web_search`, `get_sec_filings`, `get_catalyst_calendar`, `read_knowledge_library`, `read_analyst_config`, `list_analysts`, `wait_for_thesis_refresh`, `ask_question`.

## 3. How an agent learns which stocks are in a situation

A situation is why a stock is in front of its analyst now. It's worked out each time a stock is read, from the stock's own facts, and never stored. The code path: `computeNeedsAction` (`lib/agent/needs-action.ts`) → `situationsFor` (`lib/agent/situations.ts`).

| Situation | When the stock is in it |
|---|---|
| possible sell / possible buy / possible add | One of its triggers is true now |
| report coming / report out | Its report is close, or just came out |
| SEC filing | It filed something new |
| news or big move | The Market Reviewer saved a high-impact note on it |
| floor to fix | A holding's floor sits too far below, or a gain has no floor protecting it |
| review | Its review clock (a trigger) is due |
| promoted to live | It just moved from paper to live |
| just sold | It was sold in the last 14 days, and no run has reviewed it yet |

How the agent sees them:
- Every row carries its situations as tags, so the table's Situation column shows them on any read.
- `situation: any` returns every stock in one, at any status. That includes a just-sold stock, which is retired. `situation: none` returns the rest.
- The row carries the facts that put the stock in the situation: the trigger that's true, the report date, the note, the floor's distance.
- What to do about a situation is training, not data. Its one home stays its skill file (`lib/agent/engine/skills/`, about 15,000 characters for all eleven). The agents that decide on stocks import all eleven into their instructions, the same on every run, like `@rules.md`: the morning run, the trigger run, the Portfolio Manager, the look-back and the chat. The Market Reviewer, the digest, discovery and the Writer don't.
- Each agent's own file says which situations are its job: the morning run works every situation in its book; the trigger run works the stock whose trigger fired; the Portfolio Manager weighs them across the account and leaves the work to the stock's analyst; the look-back grades whether each was handled. Each is told to read the stocks it's responsible for at `row` before deciding, and at `full` when the decision rests on what a row leaves out.
- get_theses never appends instruction text. Today it adds what each situation asks to `row` and `full` reads (`guidanceFor`, `lib/agent/situation-skills.ts`), and the trigger run's instructions get its stock's paragraph chosen by code. Both go, in the same PR that adds the imports (PR 4), so no run goes without them.
- This changes the one exception CLAUDE.md allows today ("situations are the one case: a short skill file attached from the stock's facts"): after it, no code picks instruction text by a stock's state. The owner's yes is needed (§9).

## 4. Up front: each context fact is a call

| Fact | The call | Who gets it |
|---|---|---|
| `the_book` (an analyst) | Two reads, each stock in one of them: `get_theses(analyst, status: [HOLDING, PROMOTED, WATCHING], situation: none, detail: line)`, the stocks with nothing today; then `get_theses(analyst, situation: any, detail: row)`, the stocks to work today | Morning run; the chat pinned to an analyst |
| `the_book` (the account) | `get_theses(status: [HOLDING, PROMOTED, WATCHING], detail: line)`, across analysts | Portfolio Manager, Market Reviewer, Portfolio digest, look-back, the chat |
| `the_book_lines` | `get_theses(analyst, status: [HOLDING, PROMOTED, WATCHING], detail: line)` | The five discovery agents |
| `the_stock` | `get_theses(ids: [id], detail: full)`. A stock with no thesis yet gets its `get_stocks` row. | Writer, holding refresh, After the buy, post-trade write-up |
| `the_stock_row` | `get_theses(ids: [id], detail: row)` | Trigger run |
| `stock_data` | `get_stocks(tickers: [ticker], depth: full)`. Today it's its own loader: the writer get_stocks uses at full (`formatStockData`, through `readStockData`), plus the business's returns over five filed years (`qualityText`). Those returns move into get_stocks at full (PR 5), so the fact becomes that call. | Trigger run, Writer, holding refresh, After the buy |
| `waiting_trades` | `get_trades(detail: full)`: the trades waiting for the owner, with when each ends | Portfolio Manager, Portfolio digest, look-back |

- Each is printed exactly as the tool gives it, and the run page draws it at its top as the same read.
- The look-back gains `waiting_trades`, for its third walk.
- The rest of the facts are not stock reads, and they're unchanged until PR 6: market numbers, the digest, the portfolio, industries, playbooks, the analyst's room, the other analysts, this week, headlines, write-ups, discovery picks.

## 5. Every agent

Each agent below: when it runs, what's up front, the calls it makes with their filters, what it gets back, and what it decides.

### Market Reviewer
- **Runs:** 9:00 AM ET on market days, one run per traded book.
- **Up front:** the account book as lines, the market numbers, industries, the portfolio, this week, headlines, its own notes and last write-up.
- **Calls:**
  - `web_search` for the market.
  - When a headline or move touches a stock we hold or watch: `get_theses(tickers: [X, Y], detail: row)`. It gets one block per stock, with the belief and the KPIs it judges the news against.
- **Writes:** the market digest, and a note on each stock the news touched.

### Morning run (each analyst)
- **Runs:** 10:00 AM ET on the analyst's run days, or when the owner presses Run.
- **Up front:**
  - the analyst's book as two reads: the stocks with nothing today as lines, and the stocks in a situation as blocks (a just-sold one among them);
  - the market numbers and digest, the portfolio, this week, the playbooks in full, the analyst's room and the other analysts.
- **Calls:**
  1. **The work list: the blocks.** When a decision rests on what a row leaves out (a trigger's reason, the bull and bear cases, the 45 days of Activity), it reads those stocks in full together: `get_theses(tickers: [CELH, PANW, ANET], detail: full)`. It gets three blocks, one per stock; if the budget cut any, `left_out` names them and the call. Their data comes in one call: `get_stocks(tickers: […], depth: full)`.
  2. **The watches: the lines,** by each one's move today and since the watch began. A watch it wants to look at: `get_theses(tickers: [X], detail: row)`.
  3. **Looking again.** A stock it passed on that may deserve another look: `get_theses(status: [PASSED, DROPPED], since: <date>, detail: line)`, then `row` on the ones that matter.
- **Decides and acts:** `place_trade`, `sell`, `add`, `withdraw_trade`, `edit_triggers`, `write_note`, `stop_watching`, `watch_again`, `set_catalyst_date`, `propose_move`, `dispatch_thesis_research`. The run's note on a stock becomes its proposal's reason.

### Trigger run
- **Runs:** when a trigger set to Send to Agent fires: every 5 minutes in market hours, and at the 4:20 PM close check.
- **Message:** the trigger that fired.
- **Up front:** the stock as one block at row depth (`get_theses(ids: [id], detail: row)`), its data (`get_stocks(tickers: [X], depth: full)`), the market numbers, the portfolio, the analyst's room and the other analysts.
- **Calls:** `get_theses(ids: [id], detail: full)` when the decision rests on the bull or bear case or a trigger's reason. `web_search`, `get_sec_filings` and `get_catalyst_calendar` for the news behind the move.
- **Decides and acts:** the trade the trigger asks for, or not:
  - `place_trade`, `sell` or `add` opens a proposal for the owner;
  - or `edit_triggers` / `write_note` to say why not.

### Writer and holding refresh
- **Runs:** when a stock is sent to it, from the chat, a run or the Portfolio Manager.
- **Up front:** the stock in full (`get_theses(ids: [id], detail: full)`; a new stock, its `get_stocks` row), its data, the market numbers. The refresh also gets the trade that sent it and the other analysts.
- **Calls:** `web_search`, `get_sec_filings`.
- **Acts:** `submit_thesis`, `edit_triggers`. The refresh also has `propose_move`.

### After the buy, and the post-trade write-up
- **Runs:**
  - After the buy: after every buy or add fills.
  - The post-trade write-up: after a trigger set to Auto makes or tries a trade.
- **Up front:** the stock in full, the playbook it was bought on. After the buy also gets the stock's data and every playbook.
- **Calls:** `get_stocks`, `web_search`.
- **Acts:**
  - After the buy: `edit_triggers` (the holding's playbook triggers) and `write_note`.
  - The post-trade write-up: `write_note` (why the trade).

### Portfolio Manager
- **Runs:** Thursdays 10:30 AM ET, one run per traded book, and when the account's market trigger fires.
- **Up front:** the account book as lines (every analyst), the trades waiting for the owner, the market numbers, industries, the digest, the portfolio, the analysts, its own and the look-back's last write-ups.
- **Calls:**
  - The stocks it's weighing, together: `get_theses(tickers: [ANET, CRWD, CELH], detail: full)`. A holding and a watch come back the same way.
  - What the account is missing: `get_stocks(industries: […], sort_by: …)`.
  - Earlier write-ups: `get_writeups`.
- **Decides and acts:** `place_trade`, `add`, `sell`, `withdraw_trade`, `propose_move`, `dispatch_thesis_research`, `write_note`; and its write-up.

### Portfolio digest
- **Runs:** 8:00 PM ET on market days, one run per traded book.
- **Up front:** the portfolio, the account book as lines, the trades waiting for the owner.
- **Calls:** `web_search`.
- **Writes:** the evening summary.

### Look-back
- **Runs:** Fridays 5:00 PM ET, one run per traded book.
- **Up front:** the account book as lines, the trades waiting for the owner, the market numbers, industries, the portfolio, the analysts, the Portfolio Manager's and its own last write-ups, the hunters' picks.
- **The three walks** (`look-back.md`) read what's up front, with no call:
  1. **The watches that ran with no buy:** the watch lines, by Since against the S&P, the largest first.
  2. **The holdings past their floor with no sale waiting:** the held lines, by how far the price is under the floor.
  3. **The proposals that run out by the next trading day's close:** the waiting trades, each with when it ends.
- **Then the rest of the week:**
  - **Every trade proposed and the owner's answer:** `get_trades(stage: all, since: <Monday>)`.
  - **What we passed on or dropped, and what it did since:** `get_theses(status: [PASSED, DROPPED, REPLACED], since: <a month back>, detail: line)`.
  - **Each analyst's and each playbook's record:** `get_positions(status: sold, group: analyst)` and `get_positions(status: sold, group: playbook)`; the open ones with `status: open`.
  - **The ones it grades:** `get_theses(tickers: […], detail: row)`, then `full` only where the row isn't enough.
  - **What ran that we don't cover:** `get_stocks(industries: […])`, one call.
- **Writes and acts:** its write-up, `write_note`, `suggest_chat`, `dispatch_thesis_research`.

### Discovery (earnings winners, second look, leaders, FDA dates, quality bench)
- **Runs:** after the close, 6:30 PM ET, one run per analyst it feeds:
  - earnings winners every weekday;
  - second look and FDA dates on Mondays;
  - leaders on Fridays;
  - quality bench on the 1st of the month.
- **Up front:** the analyst's room, its book as lines (held, promoted, watched), its playbooks.
- **Calls:**
  - The screen: `get_stocks(trends, sectors, filters, sort_by, …)`. Each row's `status` says whether we hold, watch, passed on or dropped it.
  - FDA dates also uses `get_catalyst_calendar`.
  - A candidate we passed on or dropped: `get_theses(tickers: [X], detail: row)`. That gives its opinion and notes from when we passed, and its move since against the S&P. The candidate is sent only if what happened since answers why we passed.
  - `get_sec_filings` for the numbers.
- **Acts:** `dispatch_thesis_research` (sends the stock to the Writer, with the brief).

### Chat
- **Runs:** when the owner writes, at the portfolio level or pinned to one analyst.
- **Up front:** the market numbers and digest, the portfolio and its digest, and the book: the account's as lines, or, pinned, the analyst's two reads.
- **Calls:** whatever the question needs, with the filters above. Two examples:
  - "Which stocks were we considering buying, and which did we just decide against?" → `get_theses(status: [WATCHING, PASSED, DROPPED], detail: line)`. One list, one table, with status as a column.
  - "Tell me everything about CELH" → `get_theses(tickers: [CELH], detail: full)`, and `get_stocks(tickers: [CELH], depth: full)`.
- **Acts:** the trade tools (a trade is a proposal until the owner approves it), the edit tools, `dispatch_thesis_research`.

## 6. The screen: one pattern

1. **One read draws as one fold.** Its label is what the call read, then its count after a dot: "Reading the theses · 6", "Stocks in a situation · 3".
2. **Many rows draw as the record's table, shown open.** Stock rows draw with `StockTable` (`components/domain/stock-table.tsx`), trade rows with the trades table, position rows with the positions table. The columns are the record's own, the same in every fold.
3. **One row draws as its line alone** (the owner's Dec 10 call): logo, ticker and the cells inline. It's the same component in single mode.
4. **A set column order,** so the numbers that matter show without scrolling (today the stock table shows 4 of its 21 columns before it scrolls). For a stock: Stock, Status, Price, Day, Since, Move since, S&P same days, Shares, Cost, Gain, Triggers, Situation, Waiting for you, then the rest. The page hides a column empty on every row, to save width; the agent's columns are fixed (rule 7).
5. **Detail doesn't change the table.** The table shows each row's line. Clicking a row opens the record:
   - a stock opens its sheet, which shows it in full;
   - a trade opens its stock's sheet, at the trade.
6. **What's up front draws the same way** at the top of the run page:
   - an analyst's book: "Held and watched · 18" and "In a situation · 3";
   - the account's: "Held and watched · 39";
   - the one stock: its line.
7. **Anything you act on starts open; a read folds** with its count in its label. A tool that acts draws what happened, then the trade's line and the stock's line in single mode ("$GEV · Note saved", then GEV's line). A proposal draws with Approve and Decline. A suggested chat draws with its button.
8. **Empty and error:** one line in the fold. "No stocks match: status passed, since Dec 1." "The read failed: …"
9. **Old runs:** the adapter (§8) turns an old record into rows before this one pattern draws it.

The stock sheet (`components/agent/sheets/ThesisSheet.tsx`) today loads its own dossier from `/api/theses/:id`. Making it draw the same row the agent read at `full` is the last PR (§10).

## 7. What is deleted

From get_theses:
- `theses`, `quiet_theses`, `cards`, `sold_to_review`, `active`, `watching`;
- the side query that added sold stocks to every list read;
- the work/quiet split (`work()` in `get-theses.ts`), and the rule that the limit cuts only stocks with no situation;
- the situation text appended at `row` and `full` (`guidance`), and the rule that a read by name carries none (in PR 4, with the imports);
- `proposal_waiting`, folded into `waiting`;
- the quoted words after an ended stock's status word, and "no reason kept" (`statusCell`, `lib/agent/stock-table-load.ts`). They were glued from three places: the old `closeReason` column, the note written when the status changed, and the old `invalidReason` column. Nothing reads the two columns after PR 2; dropping them is a schema change for the owner to approve;
- the Since and Position sentences, split into one fact per column.

From the rest:
- the card data, the card list and the "Read by name" label in `ThesisCardRenderer.tsx`;
- the read-by-name stock-row list built this week;
- `items` from get_trades, get_positions and get_stocks;
- "Unlabelled" and "No setup fits", replaced by "no playbook";
- the separate readers of `quiet_theses` and `sold_to_review` in `lib/agent/book-card.ts`, `lib/agent/yardstick/todays-words.ts` and `lib/performance/agent-work.ts`. They read `stocks`: id, ticker, status and situations are on every row.

## 8. Old runs

- **A saved run keeps its record as it was.** Replay and the yardstick need what the agent really saw, and that's the text it was sent.
- **One function converts an old shape into rows when an old run is shown:** `passed`, `theses`, `quiet_theses`, `cards`, `sold_to_review` and `items` become `StockRow`s or `TradeRow`s. A column it can't fill is left empty. The one renderer then draws them.

## 9. Decisions in this plan

1. **A filter left out filters nothing,** with two named defaults: the run's analyst, and get_trades' waiting trades. `get_theses()` with no filter returns every status: the live ones first, then the ended ones newest first, up to the cap.
2. **`detail` defaults to `line` everywhere,** for a read by name too. The agent asks for `row` or `full`; `reading-stocks.md` teaches when.
3. **`status` takes `SOLD`, `DROPPED` and `REPLACED`.** That's a filter on the stored `retiredReason`, the same words the Status column says.
4. **Situation skills move into instructions.** The agents that decide on stocks import all eleven skill files, the same every run (about 15,000 characters, cached with the rest of their instructions). Each agent's file says which situations are its job. get_theses sends no instruction text, and no code picks a stock's situation paragraph. This changes CLAUDE.md's "situations are the one case".
5. **The cap at `full` is a size budget in characters, set by measuring.** 50 rows at `line` and `row`. The reply names what it left out and the exact call.
6. **get_theses and get_stocks stay two tools sharing one row type.** Merging them changes every agent's tool list; that's a later decision.
7. **The screen draws trades and positions from their rows.** The generic renderer reads `trades` and `positions` with their column definitions, the way `ThesisCardRenderer` reads `stocks` today. CLAUDE.md's renderer section ("tools return `data.items`, the renderer iterates") is rewritten in the same PR, so no later session puts `items` back.
8. **An analyst's book is two reads, each stock in exactly one:** `situation: none` as lines, `situation: any` as blocks.
9. **A read at row depth draws as the table.** This replaces the map's Dec 10 line that row reads keep the "Reading theses" look. One row still draws as its line alone, per the Dec 10 call.
10. **One fact per column, and Status is the word only.** Since splits into the day the status began, the move since and the S&P over the same days; Position into shares, cost and gain. The quoted words after an ended stock's status go: why it ended is in its opinion, belief and notes.

## 10. The PRs

Each PR's first line names its layer, and each updates the guide docs its change touches (`docs/guide/`). CI judges. There's no paid scoring round. Before a PR that changes what an agent is sent merges, a free check builds every agent's first message (`--inputs-only`), and the before-and-after diff is read, agent by agent.

1. **Screen: one pattern.**
   - `ThesisCardRenderer` draws only `stocks`, with single mode for one row and the set column order.
   - The adapter for old shapes.
   - Actions start open.
   - This lands first: today's replies already carry `stocks`, so nothing waits on the tool.
2. **Tool + context: get_theses returns one list.**
   - The reply in §2.1, the filters, and one depth for every row.
   - One table at every depth with fixed columns; one block per stock for its paragraphs; the inherited rules once. The situation text stays as it is until PR 4.
   - The get_theses deletions in §7.
   - The three readers read `stocks`.
   - The context in §4 for `the_book`, `the_book_lines`, `the_stock` and `the_stock_row`.
   - The check of every tool that acts (§2.6).
   - The tool and the book land together because the analyst's book read changes with the tool. The `--inputs-only` diff of every agent's first message is the review that matters here.
3. **Test: one list per read.**
   - `lib/agent/shapes.guard.test.ts` gains: a read tool's reply carries one list of its record, and fails on any second list (`cards`, `theses`, `quiet_theses`, `passed`, `sold_to_review`, `items`, or a new one).
   - PRINCIPLES §8 says it in the same PR.
   - Never widened to let a change through.
4. **Training: the agents' words for the reads.**
   - `reading-stocks.md`: line, row, full and the filters.
   - Each agent's `.md` where it names a read: morning run, look-back, Market Reviewer, Portfolio Manager, chat, discovery.
   - The situation skills imported into the instructions of the morning run, the trigger run, the Portfolio Manager, the look-back and the chat; each agent's file says which situations are its job.
   - In the same PR: get_theses stops appending situation text, the trigger run stops attaching its stock's paragraph, and CLAUDE.md's situations paragraph and the guide's situations page say where the text lives now.
5. **Tool + context + screen: trades, positions and get_stocks send rows only.**
   - The screen draws them with their column definitions (§2.2–2.4, §6).
   - get_stocks at full gains the business's returns, and `stock_data` becomes that call.
   - The look-back gets `waiting_trades`.
   - The group totals carry the S&P over the same days and the give-back from the high.
   - CLAUDE.md's renderer section is rewritten (§9.7).
6. **Tool + context: the analyst, the playbook and the market, one writer each** (the map's step 6). Includes "no playbook" as the one word everywhere.
7. **Screen: the stock sheet draws the stock as the agent reads it at `full`.**

## 11. Checked against the rules

- **No new stored field, no new concept.**
  - The filters read stored columns (`status`, `retiredReason`, the status's start date).
  - Situations already exist; `none` is the rest of them.
  - `coreBelief` already exists; it's added to the line.
- **No "only when".** This plan deletes three: the work/quiet split, the read by name that carries no asks, and the sold stocks added to list reads. The two defaults in §9.1 are named in each tool's description, the same for every caller.
- **The agent decides** which stocks to read and how deep. The code applies one depth to the whole reply.
- **Hard stops only:** the caps are limits on size, and the reply says what was left out and how to get it.
- **One place for each thing:** one row writer per record, one renderer per record, and up front is the same call as on request. A test holds it.

## 12. What this changes from the map and TOOLS.md

| | The map (ER-150) or TOOLS.md said | This plan |
|---|---|---|
| Which stocks get `row` | Only the work list's loader sends `row` (TOOLS.md §2) | `detail` applies to every stock in the reply; the work list is `situation: any` |
| A thesis and a stock | Two shapes (the map) | One row type, shared by get_theses and get_stocks |
| A row read on the page | Keeps the "Reading theses" look (the map, Dec 10) | The table; one row as its line alone |
| The grouped record | On get_trades (the map) | On get_positions, where it was built |
| A just-sold stock | Its own list | A row with the "just sold" situation |
| The test | A second writer of a thesis, a stock or a trade fails (merged in #1474) | Also: a second list in a read's reply fails |
| The map's open steps | Step 6: analyst, playbook, market; step 8: write-ups (T-21) | Step 6 is PR 6. For step 8, get_writeups shipped in #1508; whatever is left of T-21 stays on Hindsight Issues. |
