# One list per read: the plan

Plan, Dec 13, 2026. It replaces two parts of `docs/plans/TOOLS.md`: the depth rule in §2 ("`row` is sent only by the work list's loader") and what §4 says comes up front. Everything else in TOOLS.md stands.

Every price and move in this doc is made up.

## 0. What this fixes

A get_theses read today sends the same stocks up to four times:
- `stocks`: the table;
- `theses`: full rows;
- `quiet_theses`: short rows;
- `cards`: the old chat carousel.

A stock sold in the last two weeks comes a fifth way, `sold_to_review`. Until Dec 11, a passed or retired stock came back as a separate `passed` list with other fields.

On top of that, the tool itself decides which stocks get detail. Ask for a list at row depth and only the stocks in a situation come back as rows; every other stock is cut to a line.

Each rebuild added the right shape beside the old ones and kept the split. This plan deletes them.

## 1. The rules

1. **There are four records:** a stock (with our thesis on it, if we have one), a trade, a position and a write-up. Each has one row type and one writer.
2. **A read returns one list of rows of one type,** inside one envelope (counts, what was left out, warnings, notes).
3. **Filters pick which rows. A filter left out filters nothing.**
4. **Detail picks how much: `line`, `row` or `full`.** It applies to every row in the reply, and it defaults to `line` everywhere. The code never decides that one stock gets more than another.
5. **The agent reads one block per row.** At `line` a block is one line. At `row` and `full`, the block's first line is that same line, and the rest of the row follows under it.
6. **What the rows share comes once, at the top:** the notes, the rules every stock inherits, and what each situation asks.
7. **The screen draws the rows.** No tool sends a second copy for the screen.
8. **Everything up front is a call of these same tools,** printed as the tool gives it. No loader writes a row of its own.
9. **Old runs keep their records.** One function converts an old shape into rows when an old run is shown.
10. **Nothing new is stored.** Every field below exists today.

## 2. The tools and their shapes

### 2.1 get_theses: our stocks, at any status

**What it answers:** which stocks we have a thesis on, and what we think and have done about each.

**Inputs:**

| Input | Values | Left out |
|---|---|---|
| `tickers` / `ids` | Stocks by name or thesis id, at any status | Not filtered |
| `status` | Any of `HOLDING`, `PROMOTED`, `WATCHING`, `PASSED`, `SOLD`, `DROPPED`, `REPLACED`. The last three are a retired stock, by its stored `retiredReason`. `RETIRED` means all three. | Every status |
| `situation` | `any`, or one situation by name ("possible sell", "report coming", "just sold"…) | Not filtered |
| `analyst` | One analyst by name | The run's own analyst. The chat reads every analyst's. |
| `playbook` | One playbook by name, or `none` | Not filtered |
| `since` | YYYY-MM-DD: stocks whose current status began on or after it (the date in their Since cell) | Not filtered |
| `sort_by`, `sort` | `day` or `since`; `desc` or `asc` | Held first, then promoted, watching, and the ended ones newest first |
| `detail` | `line`, `row` or `full`, for every stock in the reply | `line` |
| `limit` | How many rows | 50 at `line` and `row`, 10 at `full`. These caps are hard limits on size; the numbers are to be measured. |

**The reply:**

```ts
{
  asOf: string | null,        // when the newest price printed
  count: number,              // rows sent
  left_out?: string,          // "6 more stocks match this read: ask for them by ticker or status."
  priceWarnings?: string[],
  notes?: string[],           // the account's and the analyst's notes, while they last
  stocks: StockRow[]          // the only list
}
```

**The row, `StockRow`.** One type. A field that doesn't apply to a stock is `null`.

| Field | `line` | `row` | `full` |
|---|---|---|---|
| `id`, `ticker`, `status` (with how it ended and why, for an ended stock), `analyst`, `situations`, `playbook`, `industry` | yes | yes | yes |
| `price`, `dayPct`, `sinceClosePct` (while the market is shut), `volume`, `move5dPct`, `vsSpy1M`, `vsSpy3M`, `vs21dPct`, `vs50dPct`, `offHighPct`, `marketCap` | yes | yes | yes |
| `nextReport`, `reportDays` | yes | yes | yes |
| `position` (a holding's: shares, cost, value, gain, share of the account, when bought, high since) | yes | yes | yes |
| `since` (from, on, price, pct, days, spPct: the move since the status began, against the S&P over the same days) | yes | yes | yes |
| `triggers`: `{ id, says }` each, with how far the price is from its line | yes | yes | each with its reason |
| `outlook`, `conviction` | yes | yes | yes |
| `coreBelief` | first sentence | first sentence | whole |
| `waiting` (a trade waiting for the owner) | "Sell 300 sh" | its full line, with its reason's first sentence | with its reason |
| `floor`, `floor_risk`, `expectation`, `catalyst`, `last_report`, `chart` | | yes | yes |
| `opinion` | | first paragraph | whole |
| `conviction_rationale` | | first sentence | whole |
| `research`, `kpis`, `street` | | yes | yes |
| `said` (its Activity) | | since the last look | the 45 days |
| `waiting_elsewhere`, `buyBlockedByFull`, `heldThroughFloor`, `repeat` | | when true | when true |
| `company`, `bull_case`, `bear_case`, `paper_record` (promoted), `supersededBy` | | | yes |

Where each field comes from:
- The `line` fields are today's stock table row (`StockTableRow`, `lib/agent/stock-table.ts`) plus `coreBelief`.
- The `row` and `full` fields are today's row catalog (`ROW_FIELDS`, `lib/agent/row-for-model.ts`).
- Two fields change shape:
  - `triggers` carries its ids at every depth;
  - `waiting` and `proposal_waiting` become one field.

**What the agent reads** (`lib/agent/theses-text.ts`):

```
6 stocks: 1 held, 1 promoted, 1 watching, 1 passed, 2 retired.     ← the summary
Notes to the account: …                                            ← once, if any
Rules every stock inherits: …                                      ← once, at row and full
What each situation asks:                                          ← once, at row and full, for the situations present
  just sold: …
CRWD · held · Leader pullback · $412.00 +2.1% · … · Since +9.0% since first bought Oct 20 at $378.00, 54d (S&P +2.4%) · …
ZS · passed · "Too rich for the growth." · $230.00 −0.8% · … · Since +8.3% since passed Nov 12 at $212.40, 31d (S&P +1.2%)
…                                                                  ← one line per stock at line
```

At `row` or `full`, each stock is one block:

```
### CRWD · held · Leader pullback
CRWD · held · … (its line)
Chart: CRWD $412.00 · 21d $398.10 · 50d $371.40 · swing low $389.00 · ATR $11.20
Floor: $372.00, set by the analyst, 9.7% below; …
Belief: Endpoint consolidation keeps it the share taker.
Triggers: Sell if below $372.00 (id tr_9) · 9.7% away
Said since the last look: …
```

Each stock appears once in the agent's text: as a line, or as a block that opens with its line.

**A line read with every status in it:**

| Stock | Status | Price | Day | Position | Since | Triggers | Core belief | Situation |
|---|---|---|---|---|---|---|---|---|
| CRWD | held | $412.00 | +2.1% | 40 sh at $378.00 → +9.0% | +9.0% since first bought Oct 20, 54d (S&P +2.4%) | Sell if below $372.00 · 9.7% away | Endpoint consolidation keeps it the share taker. | none |
| ANET | promoted | $98.40 | +0.6% | 60 sh at $92.10 → +6.8% | +6.8% since first bought Dec 1, 12d (S&P +0.9%) | Sell if below $86.00 · 12.6% away | AI networking spend outgrows servers. | promoted to live |
| CELH | watch | $48.20 | +3.4% | null | +11.0% since the watch began Dec 2, 11d (S&P +0.9%) | Buy if it closes above $49.00 · 1.7% away | Distribution reset is done. | possible buy |
| ZS | passed · "Too rich for the growth." | $230.00 | −0.8% | null | +8.3% since passed Nov 12, 31d (S&P +1.2%) | none | Security spend shifts to its platform. | none |
| PANW | retired (sold) · "Broke its floor." | $181.40 | +1.9% | null | +3.1% since sold Dec 9, 4d (S&P +0.4%) | none | Platform deals keep growing. | just sold |
| VRTX | retired (dropped) · "Readout risk too high for the size." | $455.00 | +1.1% | null | +4.6% since dropped Dec 11, 2d (S&P +0.3%) | none | Its pain drug takes the market. | none |

### 2.2 get_stocks: any stock, ours or not

**What it answers:** what the market and the company say about a stock, whether or not we have a thesis on it.

- **Inputs (unchanged):** `tickers`, the screen filters (`filters` on columns, `trends`, `sectors`, `industry_groups`, `industries`, `reports_within_days`, `analyst_universe`, `exclude`), `ours` (keep or leave out the stocks we hold and watch), `sort_by`, `sort`, `limit`, `depth` (`line` or `full`), `since`.
- **The reply:** `{ asOf, closeOf, count, left_out?, notes?, stocks: StockRow[] }`. These are the same row type as get_theses:
  - `status` is our status on the stock, or blank when we have none;
  - the thesis fields are `null`;
  - the filter's own numbers ride in `extra`.
- **At `full`:** each named row gets the stock's data (the chart's levels, swings, base and gaps; the company; its last eight reports), up to 10 stocks.
- **Same type, two tools:** get_stocks fills the market and company fields; get_theses fills what we believe and have done. Merging the two tools is a separate decision (§9).

### 2.3 get_trades: the trades

**What it answers:** every buy, add, trim and sale proposed, and the owner's answer.

- **Inputs (unchanged):**
  - `stage`: left out, the trades waiting for the owner; otherwise `FILLED`, `REJECTED`, `EXPIRED`, `WITHDRAWN` or `all`;
  - `intent`, `since`, `until`, `ticker`, `position`, `analyst`, `playbook`, `detail` (`line` or `full`), `limit`.
- **The reply:** `{ count, left_out?, trades: TradeRow[] }`.
- **The row** (written by `proposalLine`, `lib/agent/proposal-line.ts`): ticker, side and shares, analyst, the date and price proposed, the stage and when it was answered, the fill's price, when it expires, the price now, the move since and the S&P over the same days, what the answer made or lost, and its id. `full` adds the reason and how it ended.
- **What changes:** the tool stops sending `items` (its screen table). The screen draws the trades from `trades`.

### 2.4 get_positions: the positions

**What it answers:** what we hold and what we sold, and how each did.

- **Inputs (unchanged):** `status` (open, sold or both), `ticker`, `analyst`, `playbook`, `since`, `until`, `detail`, `group`, `limit`.
- **The reply:** `{ asOf, count, left_out?, positions: PositionRow[] }`. With `group`, it sends `groups` (each analyst's or playbook's totals) instead of rows. A total is its own record, not a copy of the rows.
- **What changes:** the tool stops sending `items`.

### 2.5 get_writeups: the write-ups

**What it answers:** what the Market Reviewer, the Portfolio digest, the Portfolio Manager and the look-back last wrote.

- **Inputs (unchanged):** whose, `since`, `limit`.
- **The reply:** `{ count, writeups: [{ writer, writtenAt, text }] }`.

### 2.6 The other tools

- **Research reads that return text:** `web_search`, `get_sec_filings`, `get_catalyst_calendar`, `read_knowledge_library`, `read_analyst_config`, `list_analysts`. They're unchanged.
- **Action tools:** `place_trade`, `sell`, `add`, `withdraw_trade`, `propose_move`, `edit_triggers`, `write_note`, `stop_watching`, `watch_again`, `pass_on_stock`, `watch_stock`, `set_catalyst_date`, `set_conviction`, `dispatch_thesis_research`, `wait_for_thesis_refresh`, `submit_thesis`, `suggest_chat`, `ask_question`. They're unchanged: each replies with what happened and its consequence, in numbers.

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
| just sold | It was sold in the last two weeks, and no run has reviewed it yet |

How the agent sees them:
- Every row carries its situations as tags, so the table's Situation column shows them on any read.
- `situation: any` returns every stock in one, at any status. That includes a just-sold stock, which is retired.
- At `row` and `full`, what each situation asks (its skill file, `lib/agent/engine/skills/`) comes once at the top, for the situations present in the read. That's the one place an agent reads it. Today the trigger run gets it in its instructions instead; that moves to its read (§9).

## 4. Up front: each context fact is a call

| Fact | The call | Who gets it |
|---|---|---|
| `the_book` (an analyst) | Two reads: `get_theses(analyst, status: [HOLDING, PROMOTED, WATCHING], detail: line)`, the table; then `get_theses(analyst, situation: any, detail: row)`, the stocks to work today | Morning run; the chat pinned to an analyst |
| `the_book` (the account) | `get_theses(status: [HOLDING, PROMOTED, WATCHING], detail: line)`, across analysts | Portfolio Manager, Market Reviewer, Portfolio digest, look-back, the chat |
| `the_book_lines` | `get_theses(analyst, status: [HOLDING, PROMOTED, WATCHING], detail: line)` | The five discovery agents |
| `the_stock` | `get_theses(ids: [id], detail: full)`. A stock with no thesis yet gets its `get_stocks` row. | Writer, holding refresh, After the buy, post-trade write-up |
| `the_stock_row` | `get_theses(ids: [id], detail: row)` | Trigger run |
| `stock_data` | `get_stocks(tickers: [ticker], depth: full)`. Today it's its own loader: the writer get_stocks uses at full (`formatStockData`, through `readStockData`), plus the business's returns over five filed years (`qualityText`). Those returns move into get_stocks at full (PR 3), so the fact becomes that call. | Trigger run, Writer, holding refresh, After the buy |
| `waiting_trades` | `get_trades(detail: full)`: the ones waiting for the owner | Portfolio Manager, Portfolio digest |

Each is printed exactly as the tool gives it, and the run page draws it at its top as the same read. The rest of the facts (market numbers, the digest, the portfolio, industries, playbooks, the analyst's room, the other analysts, this week, headlines, write-ups, discovery picks) are not stock reads, and they're unchanged.

## 5. Every agent

Each agent below: when it runs, what's up front, the calls it makes with their filters, what it gets back, and what it decides.

### Market Reviewer
- **Runs:** 9:00 AM ET on market days, one run per traded book.
- **Up front:** the account book as lines, the market numbers, industries, the portfolio, this week, headlines, its own notes and last write-up.
- **Calls:**
  - `web_search` for the market.
  - When a headline or move touches a stock we hold or watch: `get_theses(tickers: [X, Y], detail: row)`. It gets one block per stock, with the belief and the KPIs it needs to judge the news.
- **Decides and writes:** the market digest, and a note on each stock the news touched.

### Morning run (each analyst)
- **Runs:** 10:00 AM ET on the analyst's run days, or when the owner presses Run.
- **Up front:**
  - the analyst's book as two reads: every held, promoted and watched stock as a line, then the stocks in a situation as rows;
  - the market numbers and digest, the portfolio, this week, the playbooks in full, the analyst's room and the other analysts.
- **Calls:**
  1. **The work list.** It works through each stock in the situation read. When a decision rests on what a row leaves out (a trigger's reason, the bull and bear cases, the 45 days of Activity), it reads those stocks in full together: `get_theses(tickers: [CELH, PANW, ANET], detail: full)`. It gets three blocks, one per stock. Their data comes in one call: `get_stocks(tickers: […], depth: full)`.
  2. **The watches.** From the table up front, by each one's move today and since the watch began. A watch it wants to look at: `get_theses(tickers: [X], detail: row)`.
  3. **Looking again.** A stock it passed on that may deserve another look: `get_theses(status: [PASSED, DROPPED], since: <date>, detail: line)`, then `row` on the ones that matter.
- **Decides and acts:** `place_trade`, `sell`, `add`, `withdraw_trade`, `edit_triggers`, `write_note`, `stop_watching`, `watch_again`, `set_catalyst_date`, `propose_move`, `dispatch_thesis_research`. The run's note on a stock becomes its proposal's reason.

### Trigger run
- **Runs:** when a trigger set to Send to Agent fires: every 5 minutes in market hours, and at the 4:20 PM close check.
- **Message:** the trigger that fired.
- **Up front:** the stock at row depth (`get_theses(ids: [id], detail: row)`: one block), its data (`get_stocks(tickers: [X], depth: full)`), the market numbers, the portfolio, the analyst's room and the other analysts.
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
- **Up front:** the account book as lines (every analyst), the trades waiting for the owner (`get_trades`, full), the market numbers, industries, the digest, the portfolio, the analysts, its own and the look-back's last write-ups.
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
- **Up front:** the account book as lines, the market numbers, industries, the portfolio, the analysts, the Portfolio Manager's and its own last write-ups, the hunters' picks.
- **Calls:**
  1. **Watches that ran with no buy:** `get_theses(status: [WATCHING], sort_by: since, detail: line)`, the largest move first.
  2. **What we passed on or dropped, and what it did since:** `get_theses(status: [PASSED, DROPPED, REPLACED], since: <a month back>, detail: line)`.
  3. **What we sold, and what it did since:** `get_theses(status: [SOLD], since: <a month back>, detail: line)`.
  4. **The ones it grades,** in full: `get_theses(tickers: […], detail: full)`.
  5. **The record:** `get_positions(status: sold, since, group: analyst | playbook)`, and `get_trades(stage: all, since)` for every proposal and the owner's answers.
  6. **What ran that we don't cover:** `get_stocks(industries: […])`.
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
  - A candidate we passed on or dropped: `get_theses(tickers: [X], detail: row)`. That gives why it ended, and its move since against the S&P. The candidate is sent only if what happened since answers that reason.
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

1. **One read draws as one fold.** Its label is what the call read, then its count after a dot: "Reading the theses · 6", "Reading CRWD · 1", "Stocks in a situation · 3".
2. **Inside the fold is the record's table, shown open.** Stock rows draw with `StockTable` (`components/domain/stock-table.tsx`), trade rows with the trades table, position rows with the positions table. The columns are the record's own, the same in every fold. A column empty on every row is hidden.
3. **One row is a one-row table.** The same component draws one thing or many.
4. **Detail doesn't change the table.** The table shows each row's line. Clicking a row opens the record:
   - a stock opens its sheet, which shows it in full;
   - a trade opens its stock's sheet, at the trade.
5. **What's up front draws the same way** at the top of the run page:
   - the book: "Held and watched · 21", and "In a situation · 3" for an analyst;
   - the one stock: "CRWD · 1".
6. **A proposal is an action, not a read.** `place_trade`, `sell` and `add` draw the proposal with Approve and Decline, built from the same trade row. Opening it shows the stock's sheet.
7. **Empty and error:** one line in the fold. "No stocks match: status passed, since Dec 1." "The read failed: …"
8. **Old runs:** the adapter (§8) turns an old record into rows before this one pattern draws it.

The stock sheet (`components/agent/sheets/ThesisSheet.tsx`) today loads its own dossier from `/api/theses/:id`. Making it draw the same row the agent read at `full` is the last PR (§10).

## 7. What is deleted

From get_theses:
- `theses`, `quiet_theses`, `cards`, `sold_to_review`, `active`, `watching`;
- the side query that added sold stocks to every list read;
- the work/quiet split (`work()` in `get-theses.ts`), and the rule that the limit cuts only stocks with no situation;
- the rule that a read by name carries no situation asks;
- `proposal_waiting`, folded into `waiting`.

From the rest:
- the card data and the "Read by name" label in `ThesisCardRenderer.tsx`;
- `items` from get_trades, get_positions and get_stocks;
- the separate readers of `quiet_theses` and `sold_to_review` in `lib/agent/book-card.ts`, `lib/agent/yardstick/todays-words.ts` and `lib/performance/agent-work.ts`. They read `stocks`: id, ticker, status and situations are on every row.

## 8. Old runs

- **A saved run keeps its record as it was.** Replay and the yardstick need what the agent really saw, and that's the text it was sent.
- **One function converts an old shape into rows when an old run is shown:** `passed`, `theses`, `quiet_theses`, `cards`, `sold_to_review` and `items` become `StockRow`s or `TradeRow`s. A column it can't fill is left empty. The one renderer then draws them.

## 9. Decisions in this plan

1. **A filter left out filters nothing.** `get_theses()` with no filter returns every status: the live ones first, then the ended ones newest first, up to the cap. The book reads name the statuses they want.
2. **`detail` defaults to `line` everywhere,** for a read by name too. The agent asks for `row` or `full`; `reading-stocks.md` teaches when.
3. **`status` takes `SOLD`, `DROPPED` and `REPLACED`.** That's a filter on the stored `retiredReason`, the same words the Status column says.
4. **What each situation asks has one home:** the read that brings the stock at `row` or `full`. The trigger run's instructions stop attaching it, because its stock comes up front as that read.
5. **Caps:** 50 rows at `line` and `row`, 10 at `full`, to be measured on real books. The reply says how many more matched, and how to ask for them.
6. **get_theses and get_stocks stay two tools sharing one row type.** Merging them changes every agent's tool list; that's a later decision.
7. **The screen draws trades and positions from their rows.** That means the generic renderer reads `trades` and `positions` with their column definitions, the way `ThesisCardRenderer` reads `stocks` today. It's no new renderer, but it changes how the tools send their table.

## 10. The PRs

Each PR's first line names its layer. Each updates the guide docs its change touches (`docs/guide/`). CI judges; there's no paid scoring round. Before merging, a free check builds what each agent is sent (`--inputs-only`) and the diff is read.

1. **Tool + context + screen: get_theses returns one list.**
   - The reply is §2.1: `stocks` only; `detail` for every row; the filters in §2.1; one block per stock in the text; the asks and inherited rules once.
   - The deletions in §7 for get_theses.
   - The three readers read `stocks`.
   - The adapter (§8).
   - `ThesisCardRenderer` draws only `StockTable`.
   - The context in §4 for `the_book`, `the_book_lines`, `the_stock` and `the_stock_row`. These land in the same PR, because the analyst's book read changes with the tool.
2. **Training: the agents' words for the reads.**
   - `reading-stocks.md`: line, row, full and the filters.
   - Each agent's `.md` where it names a read: morning run, look-back, Market Reviewer, Portfolio Manager, chat, discovery.
   - The trigger run's situation asks come from its read.
3. **Tool + context + screen: trades, positions and get_stocks send rows only.** The screen draws them with their column definitions (§2.2–2.4, §6). get_stocks at full gains the business's returns, and `stock_data` becomes that call (§4).
4. **Screen: the stock sheet draws the stock as the agent reads it at `full`.**

## 11. Checked against the rules

- **No new stored field, no new concept.**
  - The filters read stored columns (`status`, `retiredReason`, the status's start date).
  - Situations already exist.
  - `coreBelief` already exists; it's added to the line.
- **No "only when".** This plan deletes three: the work/quiet split, the read by name that carries no asks, and the sold stocks added to list reads.
- **The agent decides** which stocks to read and how deep. The code applies one depth to the whole reply.
- **Hard stops only:** the caps are limits on size, and the reply says what was left out and how to get it.
- **One place for each thing:** one row writer per record; one renderer per record; up front is the same call as on request.
