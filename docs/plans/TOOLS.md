# The tools plan (F5)

> **Replaced, Dec 11, 2026.** The map of one shape each (a thesis, a stock, a trade, read through `get_theses`,
> `get_stocks` and `get_trades`, and drawn the same up front, in tool replies and on the run page) replaces this plan:
> https://claude.ai/artifact/WNS9tRmQKnQ3nBJCvPbMM9 (ER-150). How a review reads a shape is `docs/PRINCIPLES.md` §8.
> Kept as the record of how the tools got here; don't build from it.

> Written 2026-12-09 by the tool review's lead, from six reports: what each
> agent's job needs, how agent frameworks build tools, every tool today, what
> 152 real runs (Dec 1–9) were sent and used, and what the look back and
> discovery need. A fresh session reviewed the first draft (§12), then eight
> reviewers reviewed this one (§13). The token numbers come from a free script
> on the stored runs (§7), not guesses. Nothing here is built until the owner
> says yes; his questions are on the Expert Review tracker, one each (§9).

---

## 0. The page to read

**Where the tokens go.** On tonight's code the live app sends about 2.2M
input tokens a trading day: about $2.57 a day with output, leaving out paper
runs and Writer runs sent by hand from review sessions. Where the dollars sit:
- **the first step of every run, never cached: 29% of spend.** The cache key
  is the run's id, so no two runs share a cached prefix;
- **re-sent steps:** a morning run averages 280k input over 3–13 steps, and
  every step re-sends everything before it;
- **output:** about a fifth.

A morning run's first request is 17–30k tokens (17–49k over Dec 1–9), not
the 53–57k ER-109 says. It is filled by the book at full depth (29%), the
tools block (21%), and tool replies re-sent on every later step (26%).

**How the industry builds tools, and our choice:**

| What the field does | Source | Our choice |
|---|---|---|
| Load fewer tools, none overlapping; GitHub cut 101 tools / 64.6k tokens to 52 / 30.3k, then merged 6 pull-request reads into one with a `method` enum | GitHub MCP, Oct 2025 | Each agent's list by its real calls (§3); `get_earnings_data` merges into `get_stock_data` |
| A concise reply by default, a closed enum for more; 72 against 206 tokens | Anthropic, "Writing tools for agents" | `get_theses`' `detail: line \| row \| full` |
| A limit with "N more", paging | Claude Code (25k a reply), Linear (50 by default) | `list_proposals` 50 lines; `get_stock_data` 10 tickers |
| Tables or text over JSON for lists; a Markdown table 25k against JSON 66k at the same accuracy | ImprovingAgents | Replies to the model in text; the screen keeps its items |
| Tool search only above about 10k tokens of definitions | Anthropic tool search, Nov 2025 | No tool search: trading runs are at 5–8k |
| Keep the prefix byte-stable so it caches | OpenAI pricing; Anthropic prompt caching | PR 0 tests a cache key per agent and analyst, kept 24 hours |

**What changes**, each as today → after → why:

1. **The stock is read at three depths: `line`, `row` and `full`.**
   - Today every stock a morning run is about comes as its whole row: every
     Activity line of 45 days, the whole opinion, every trigger's reason,
     the playbook checks.
   - After: in the morning run's book, the stocks it is about come as a
     `row` and every other stock as a `line`. A stock read by name comes
     `full`, as #1190 decided, so the trigger run, the Writer, the refresh
     and After the buy get their stock as today.
   - Why: the runs used the situation, the floor, the triggers, the waiting
     trade, the event date, the KPIs, the conviction line, the last review
     and the owner's words. They barely used the rest: the Street line in 3
     of 22 notes, the playbook checks in none, 10 of MU's 11 trigger
     reasons never.
2. **Activity at `row` depth is "since the last look".**
   - Today `said` is about a quarter of a row and repeats the agent's own
     reviews.
   - After: the newest review by its analyst, everything newer, the owner's
     own words, and his last answer on a trade in this stock, whatever its
     date. `full` keeps the 45 days.
   - Why: that is what a trader reads before looking again (ER-102: 13 of 21
     runs restated a waiting sale).
3. **`get_theses` has one schema for every agent.**
   - Today: two booleans, a `detail` of `actionable | book`, a second schema
     for the Portfolio Manager and the look back, and a cap of 8 watched
     stocks a read.
   - After: `detail: line | row | full` and any status, for every agent. The
     manager and the look back read passed and sold stocks (T-31). A passed
     or dropped stock's line says when, why, the price then, and the move
     since against the S&P.
   - Why: one read for one record. The two caps are the owner's (§9).
4. **The look-back reads (T-30, first).**
   - Today `list_proposals` sent the first look back about 64k tokens, 68% of
     its run. With no S&P, it guessed "roughly flat". With no price at
     proposal, it read NVDA's sale against what we paid.
   - After: one line per proposal: the price then (`Order.proposedPrice`),
     the owner's answer, the price now, the move since and the S&P since;
     `since`/`until`; 50 lines with "N more". `read_trade_results` adds the
     S&P over each trade.
   - Why: the look back's job is "what did we miss and why".
5. **`get_stock_data` reads several stocks a call, in one writer's words,
   and takes in `get_earnings_data`.**
   - Today: one stock a call, in JSON whose 50-day can disagree with the
     stock's data up front (AVGO, 77 cents apart), and a second tool for the
     reports.
   - After: up to 10 tickers a call, the same content as today for each, in
     the up-front writer's text; every chart level from `TickerIndicators`
     (what the triggers read), the price from `live-quote.ts`.
   - Why: morning runs read stock by stock, a step each; one source means
     one number.
6. **`web_search` replies in text.** Today each result carries themes,
   urgency and four URLs, about 1.2k tokens a call over 208 calls. After:
   headline, sentiment, summary, source names; the links stay on the page.
7. **Each agent's tool list, by its real calls** (the whole table is §3).
   Deleted: `get_earnings_data` (merged), `get_portfolio_context` (the
   portfolio is up front). `read_knowledge_library` leaves the trading runs
   (2 calls in 30 days; 2.6k tokens a morning run). The post-trade write-up
   and After the buy lose the tools they never called. `edit_triggers`
   gets a smaller schema, checked on every trigger-writing case.
8. **One write path per record** (PR 6, on its own). Today triggers have
   about ten write paths and a waiting card ends in ten places. After: one
   each, proven byte for byte on production rows before it ships.
9. **Measure first** (PR 0). Today per-step usage isn't saved, and the
   replay answers a read the old run never made with "not recorded", so a
   case where the agent must ask for more can't pass. After: per-step usage
   is saved, the replay answers every new read from the case's own frozen
   state, and the cases this plan needs are cut from real runs.

**Not changing: the playbooks.** Every run that may file a stock or move it
onto a playbook keeps all its analyst's playbooks in full (PRINCIPLES §4; the
owner's Dec 9 call).

**The numbers** (§7, on the stored live runs, tonight's code as the
baseline):

| | Tonight | After | Cut |
|---|---|---|---|
| Morning run, input per run | 280k | 226k | 19% (about 25% on 10 AM books, §7) |
| Trigger run, input per run | 103k | 91k | 12% |
| Look back, input per run | 94k | 35k | 62% |
| **A trading day, the tool changes** | **2.22M, $2.57** | **1.97M, $2.43** | **11% of tokens, 5% of $** |
| + the first-step cache, if PR 0's test holds | | about $0.30 a day less | about 12% of $ |
| + the trigger run stops re-reading its own stock's data (training, PR 7) | | 1.90M | 14% of tokens |
| + morning runs read in one batch (training, PR 7), a ceiling | 280k a run | about 110k | 61% of morning input |

What the table says plainly:
- **The tool shapes cut about a tenth of the tokens.** Most re-sent tokens
  are already cached at a tenth of the price, so dollars move less.
- **The money is in the cache and in steps.** The cache is a setting and an
  order change (PR 0, then scored). Fewer steps is training (PR 7), and the
  61% is a ceiling the scored round measures, not a forecast.
- **The Writer and the holding refresh** are a third of spend. Their
  largest input shares are the stock and its data (19%), their own thesis
  re-sent (17%), the second "tailor triggers" call (12%) and filings (8%);
  output is a third of their dollars. Those are the Writer's own review's
  levers (§11).

**What it does not do:** no new agent; no tool search, free field lists,
query or SQL tool; no "skip the run when a card waits"; no rule in code about
what an agent may read or decide. The book table on the run page stays
(`book_shown`).

**The build** (§6):

| # | First line | Goes to main |
|---|---|---|
| 0 | Tool: measure first: per-step usage, the replay's new reads, the cases, the cache key | alone; changes nothing an agent is sent |
| 1 | Tool: proposals and trades as lines (T-30) | alone, scored on its own cases |
| 2 | Tool + context: the stock at three depths, one `get_theses` (T-31, T-33) | in the set |
| 3 | Tool: the research reads | in the set |
| 4 | Tool + context: the screen and the account agents' context | in the set |
| 5 | Tool: each agent's tool list and edit_triggers' schema | in the set |
| 6 | Tool: one write path per record | alone, after the set, after the close |
| 7 | Training: the agents' words for the new reads, then the scored round | in the set |

---

## 1. What each agent needs

The full table is in `agent-jobs.md`, in the review folder.

| Agent | Its job | Up front | On request |
|---|---|---|---|
| Morning run | Look at each stock in a situation; act or say why not | The market, the portfolio, its work list as rows, every other stock as a line, its playbooks in full | A stock in full; data on several stocks; the web; filings |
| Trigger run | Answer one fire on one stock | The market numbers, that stock in full, its data, its playbook and the analyst's others in full, the other analysts, the fired trigger | The web; filings |
| Portfolio Manager | Weigh the book as a whole | The stock table, the market, the portfolio with each waiting trade's reason, the industries, the analysts' room, the account agents' last write-ups | Any stock at any status; data; the screen |
| Look back | What we got right and missed, and why | The week's book, industries, the account agents' last write-ups, the hunters' picks | Proposals and trades by date with the S&P; any stock; the screen |
| Discovery | Find stocks worth a watch | Its playbooks, the book as lines | Screen, calendars, data, filings, past theses |
| Writer, refresh, After the buy | Write or rewrite one thesis or its triggers | The stock in full, its data, the playbooks in full | Filings, the web |
| Market Reviewer | Read the market; note what touches our cases | The cases, the headlines | Its model's own search |
| Chat | The owner's questions | The market, the portfolio, the book as lines, a pinned stock in full | Most reads, the trade tools |

---

## 2. The records, one shape each, at depths

### The stock (a thesis row)

One row, one writer: `ROW_FIELDS` in `lib/agent/row-for-model.ts`. Each
field line gets the depth at which it first appears. No new field: `row` is
a cut of today's lines. (`row`, not "card": a card is a waiting trade.)

| Field | line | row | full |
|---|---|---|---|
| stock, id, situations, price | yes | yes | yes |
| watched, position, floor, floor_risk | the stock table's columns, as today | yes | yes |
| triggers | nearest buy and floor | own triggers as sentences, no reasons; inherited rules once per read | each with its reason |
| proposal_waiting | "waits" | yes, with its reason's first sentence | with its reason |
| waiting_elsewhere, buyBlockedByFull, heldThroughFloor, repeat, expectation | | yes | yes |
| catalyst, last_report, chart, kpis | | yes | yes |
| research, street | | their one line | yes |
| conviction_rationale, belief | | the first sentence | whole |
| opinion | | its first paragraph | whole |
| said (Activity) | | since the last look | the 45 days |
| playbook_checks, company, supersededBy, bull_case, bear_case, history, paper_record | | | yes |

`RowAsk { research, history, list }` becomes `RowAsk { depth }`.

**A passed or dropped stock's line** (PASSED, RETIRED): the date it was
passed or dropped and why (`closedAt`/`closeReason`, `retiredReason`, or the
pass's Activity line: first sentence), that day's close (`DailyPrice`), and
the move since against the S&P (PR 1's helper). `since` filters by that
date. `get_stock_data`'s "Our history with $X" opener says the same fact: it
points at this line instead.

**The one rule for depth**, the same in every run:
- A list defaults to `line`; a stock read by name, by a tool or a loader,
  comes `full`.
- `row` is sent only by the work list's loader (`the-book.ts`): the stocks a
  morning run is about. No loader branches on which agent runs.
- Any agent with `get_theses` asks for `full` when the decision rests on
  what a row leaves out.

### A proposal (an `Order`)

`list_proposals` at `line`, one line each: ticker, side, shares, analyst;
the date and price proposed (`Order.proposedPrice`; before Nov 14 that day's
close, said in words: "$212.40, that day's close; the proposal price wasn't
saved"); the owner's answer and when (the time its Activity line carries,
`answeredAt`, lib/thesis/activity-feed.ts), and a fill's price; the price
now, the move since (from the fill once filled) and the S&P over the same
days; what the answer made or lost on its own shares, worked out when read;
its id. `full` adds its reason and how it ended. Status and intent take the
`Order` model's own values; a move has no price, so its line has none. The
dates read `proposedAt`, else `createdAt`; a cancel order is not listed
(PR 1b).

### A stock's data

`get_stock_data` has one shape: today's content, in the up-front writer's
text (`lib/agent/thesis-research/format-data-block.ts`), plus its reports' figures
from `get_earnings_data`'s current source. Every chart level comes from
`TickerIndicators`, the live price from `live-quote.ts`. Annual statements
stay off the tool until ER-91 picks one source.

### The playbook

Unchanged: one text (`playbookText`), the same in every run.

---

## 3. The tool set: every tool, and what happens to it

Calls are the last 30 days, every agent. "Keep" with few calls says why.

**Reads**

| Tool | Calls | Fate | What changes, or why it stays |
|---|---|---|---|
| `get_theses` | 157 | Edit | One schema (§2): `tickers`, `ids`, `status` (any), `analyst`, `since`, `detail`, `note_ids`, `limit`; the manager's schema and cap go. Its description says the stock table is already up front for any agent whose record ticks `the_book` (the PM re-read it first in 8 of 8 runs) |
| `get_stock_data` | 453 | Edit | `tickers: string[]` (up to 10, "N more"); one shape (§2); `since` for the move against the S&P |
| `get_earnings_data` | 147 | **Merge** into `get_stock_data` | One read per stock |
| `get_sec_filings` | 346 | Edit | `symbols: string[]` only (no string-or-array union, #771); `find` takes symbols, a form and a term and reads each stock's newest filing of that form, with no URL (FDA dates made 10 calls for five cash figures) |
| `web_search` | 431 | Edit | Text reply: headline, sentiment, summary, source names |
| The model's own search (Writer, refresh, Market Reviewer) | 192 | Keep | Runs inside the model call; nothing to cut |
| `list_proposals` | 1 | Edit | T-30 (§2); the look back's main read |
| `read_trade_results` | 1 | Edit | The S&P over each trade; its pointer fixed. The look back's other read |
| `screen_stocks` | 2 | Edit | Industry and industry-group filter and column; says how many matched but have no industry yet, and what it hid; added to the PM and the look back |
| `get_earnings_calendar` | 3 | Keep | The earnings hunter's and chat's calendar; nothing else gives future dates for the whole market |
| `get_catalyst_calendar` | 4 | Edit | Off the trigger run, After the buy and the post-trade write-up (0 calls there); stays for FDA dates and chat |
| `get_market_movers` | 4 | Keep | Discovery's and chat's; small, and no other read gives it |
| `get_market_context` | 2 | Keep | Only on the analyst set-up chats, which run a few times a year; on no trading run |
| `get_portfolio_context` | 0 on chat | **Delete** | Chat is its only list, and the portfolio is up front in chat |
| `read_knowledge_library` | 2 | Edit | Off every trading run (playbooks are up front in full, situations attached): 250 tokens a request, 2.6k a morning run, 1.2k a trigger run. Stays on chat, the set-up chats and podcasts |
| `list_analysts` | 11 | Keep | Chat, the look back |
| `read_analyst_config` | 3 | Keep | Chat, the look back; the only read of an analyst's settings |
| `wait_for_thesis_refresh` | 12 | Keep | The morning run waited on a Writer 10 times in 30 days; taking it away changes what the run can do |

**Writes**

| Tool | Calls | Fate | What changes, or why it stays |
|---|---|---|---|
| `edit_triggers` | 139 | Edit | A smaller schema (PR 5), checked on every trigger-writing case and 20 production calls; off the post-trade write-up (0 calls in 18 runs) |
| `write_note` | 261 | Keep | Its four shapes are code filling what it knows; account runs keyed on the record's account subject (T-33) |
| `place_trade` | 34 | Keep | The refusal the draft changed was removed on Dec 3 (#1197); the owner's widest-stop refusal already names the price |
| `sell` | 15 | Keep | |
| `add` | 0 | Keep | The book held its buys this month; an add is the strategies' own action, and the tool is small (about 60 tokens) |
| `withdraw_trade` | 2 | Keep | The only way an analyst takes back its own card |
| `propose_move` | 1 | Keep | Rare by nature; the only way to move a stock between analysts |
| `stop_watching` | 10 | Keep | Its write goes through `endWatch` (PR 6, ER-92); off the post-trade write-up |
| `watch_again` | 3 | Keep | |
| `set_catalyst_date` | 2 | Keep | The only way to set an event date outside the Writer |
| `set_conviction` | 0 | Keep | Chat only: a chat note is the owner's words, not a verdict (§9 Q1) |
| `pass_on_stock`, `watch_stock` | 9, 1 | Keep | Chat's own doors |
| `dispatch_thesis_research` | 35 | Keep | Account runs keyed on the account subject, not the PM's mode (T-33) |
| `submit_thesis` | 162 | Keep | The Writer's hand-in |
| `record_thesis`, `update_thesis` | 39, 183 | Keep | On no list: code runs them as the Writer's save |
| `ask_question` | 7 | Keep | Chat and the set-up chats |
| `suggest_chat` | 0 (new Dec 9) | Deleted Dec 17 | The look back suggests no changes now; the monthly desk review's suggestion replaces it (ER-214) |
| `suggest_config` | 0 on chat | Edit | Off chat if the owner agrees (§9 Q1); the set-up chats keep it. 3.3k characters on every chat step |
| `suggest_podcast_config`, `write_segment_transcript`, `read_past_transcripts` | 0 | Keep | The podcast feature's own; on no trading run |

**New tools: none.** New context parts: two (§4). Deleted loaders:
`playbook_index` and `earnings_calendar` (ticked by no agent), with their
bundle entries and `docs/plans/AGENT_ENGINE.md`'s text.

**Each agent's list after:**

| Agent | Its list after | Tools block |
|---|---|---|
| Morning run | Minus `get_earnings_data`, `read_knowledge_library` | 7.6k → 5.7k |
| Trigger run | Minus `get_earnings_data`, `read_knowledge_library`, the catalyst calendar | 7.3k → 5.1k |
| After the buy | `get_stock_data`, `web_search`, `edit_triggers`, `write_note` | 5.4k → about 2k |
| Post-trade write-up | Minus `edit_triggers`, `get_sec_filings`, `get_theses`, `stop_watching`, the catalyst calendar, `get_earnings_data`, `read_knowledge_library` (0 calls in 18 runs) | most of it: `edit_triggers` alone is 43% |
| Portfolio Manager, look back | Plus `screen_stocks`; the one `get_theses` schema | +1.2k |
| Chat | Minus `get_earnings_data`, `get_portfolio_context`; the rest is §9 Q1 | 13–14k |
| Writer, refresh, discovery, reviewer, digest | Unchanged, but `read_knowledge_library` leaves the refresh | |

Renaming `get_theses` was weighed and dropped: 210 files and every recorded
reply for one word.

**Tools that behave differently by run** (T-33, Q10). The test: code filling
what it knows stays; a different behaviour goes.

| Branch | Where | Fate |
|---|---|---|
| A trigger run's tools drop `ticker` or `thesis_id` | `add`, `sell`, `place_trade`, `write_note`, `dispatch_thesis_research`, `edit_triggers` | Keep: code knows the stock |
| Chat names dollars and types prices; a chat note is the owner's | `place_trade`, `sell`, `edit_triggers`, `write_note`, `update_thesis` | Keep: the owner's hand, not an agent's |
| The manager's `get_theses` schema and its 8-watch cap | `get-theses.ts`, `limits.ts` | Goes; the cap is §9 Q2a |
| The morning run's book-up-front branch | `get-theses.ts:171` | Goes: the depth rule replaces it |
| An account run must name the analyst; one new stock a run | `dispatch-thesis-research.ts` | Naming stays (an account run has no analyst to fill); the cap is §9 Q2b |
| An account run's note isn't the analyst's review (no `lastReviewedAt`) | `write-note.ts`, `update-thesis.ts` | Keep, keyed on the record's `subject: "account"`, not the PM's mode |
| The Writer's stock-data history skips the lookup | `get-stock-data.ts:124` | Goes with the "Our history" opener (§2) |
| The look back runs with the PM's mode | `look-back/run.ts` (`managerArgs`) | Goes: its tools get its own mode (T-33) |

---

## 4. Up front or on request

Changes are in bold.

| Agent | Up front | On request |
|---|---|---|
| Morning run | The analyst, its instructions, the market numbers and digest, the portfolio **(each waiting trade's reason as its first sentence)**, **the work list as rows, every other stock as a line, the inherited rules once**, this week, its playbooks in full, the other analysts | `get_theses` at any depth; data on **several stocks a call** |
| Trigger run | The analyst, its instructions, the market numbers, the stock in full, its data **(saying it is live as of its time)**, its playbook and the others in full, the situations, the other analysts | `get_theses`; filings; the web |
| Portfolio Manager | The stock table, the market, the portfolio, the analysts' room, the industries, **the account agents' last write-ups** | **Any stock at any depth and status; the screen** |
| Look back | The book, industries, **the account agents' last write-ups, the hunters' picks** | **Proposals and trades by date with the S&P; any stock; the screen** |
| Writer, refresh, After the buy | Unchanged | Filings **with `find`**; the web |
| Others | Unchanged | |

Two context parts are new or changed, each for a fact no agent reaches today:
- **`discovery_picks`**, ticked by the look back: this week's picks, and
  every pick whose 5-, 20- or 60-day grade came due this week, a line each,
  with each hunter's summary line (`pick-grades.ts`'s `summarize`).
- **The account agents' last write-ups** replace `manager_writeup`: the
  newest `RunEvent` write-up of each account agent (the PM, the look back),
  one each. One fact, ticked by both, so the PM reads the look back's (T-20)
  and the look back reads its own and the PM's. No branch on the agent.

---

## 5. One write path per record

| Record | Today | After |
|---|---|---|
| A stock's triggers | `applyTriggerOps` computes; 7 callers save its result; seeds and `record_thesis`'s create skip it | `saveTriggers(thesisId, ops)`: `applyTriggerOps` plus persist; every op write goes through it. Fire-state stamping (`stampLastFiredAt`, `stampFalseAtClose`) is state, not an op, and stays where it is |
| The analyst's and account's rules | `level-triggers.ts` edits the arrays itself; a raw SQL update has no account scope | Their own function, sharing only the op type; the SQL scoped to the account |
| A waiting card's end | 10 places | One writer beside its callers in `lib/proposals/`; `card-life.ts` stays pure |
| An Activity line | 8 direct creates (3 inside transactions) and 4 relinks | The creates through `writeThesisUpdate`, which gains a transaction form and stops swallowing errors inside one; the relinks stay |
| A watch's end by `stop_watching` | Its own write (ER-92) | `endWatch` |

Left as they are (§11): `StreetConsensus`'s fill-on-read, `write_note`'s
stores, status changes through `saveThesis`, and three paths the inventory
found: the analyst hard delete, the Trade button approving its own card, a
move rewriting `researchRunId`.

---

## 6. The PRs

**How they ship:**
- **PR 0 first and alone.** It changes nothing an agent is sent.
- **PR 1 alone,** scored on the cases that list proposals (about 4 cases,
  2 runs each), with the owner's yes. It merges first: the look back runs
  every Friday. T-39 rides in the same round.
- **PRs 2, 3, 4, 5 and 7 are one set** on `tools-f5`, each PR against it,
  merged into it by the lead after its free checks. The set reaches main
  only after the scored round and the owner's click.
  - **The branch:** rebased on main every morning before work. While it is
    open, a PR on main that touches the set's files (named in each brief)
    tells the lead, who rebases the set the same day.
  - **If the round fails partway:** rescore the dropping cases with PR 2's
    row cut backed out first (the largest change), then PR 3's. The PRs
    whose cases hold go to main; the others are fixed and rescored. PR 4
    (the screen, the picks, the write-ups) reaches only the account agents,
    so it can go alone on its own small round (the PM and look-back cases).
  - **Rollback:** the set merges as one commit with no migration, so
    reverting that commit is the rollback.
- **PR 6 ships alone, after the set,** as a refactor that writes the same
  rows byte for byte. It is not in the scored round, which replays decisions
  and exercises none of its paths.

| # | Depends on | Can run beside |
|---|---|---|
| 0 | — | — |
| 1 | 0 | 2 |
| 2 | 0 | 1 |
| 3 | 1 (the S&P helper), 2 | 4 |
| 4 | 1, 2 | 3 |
| 5 | 3, 4, §9 Q1 | — |
| 7 | 5 | — |
| 6 | the set merged | — |

**What every PR does:**
- **Its first line names its layer.**
- **It deletes what it replaces**, in the same PR: the old field, param,
  tool and helper, their tests, and every pointer to them. A grep for each
  old name is part of done.
- **It keeps the guide true:** `docs/guide/agents/` and
  `docs/guide/concepts/theses.md`; `npx jest lib/docs` green;
  `UPDATE_GUIDE=1 npx jest lib/docs/guide` when a reference changes.
- **It reports sizes, and behaviour is the bar.** It runs the free check
  (§7) and pastes the table; no size is a target.
- **It states its vendor calls per run** for any new live read (the trigger
  check has first claim on quotes, `quote-budget.ts`).
- **It runs only the tests of the files it touches,** never the full suite,
  never jest and tsc together (16 GB machine).
- **It takes line numbers from `origin/main`,** not from the review sheets.
- **The tests it will hit:**

| Test | What to do |
|---|---|
| `lib/agent/prompt-size.test.ts`, `lib/agent/engine/__fixtures__/` | Pins and golden files: update them |
| `lib/agent/yardstick/todays-words.ts` (`ARG_RENAMED`) | Map every deleted tool and renamed arg, so recorded cases replay (6 cases call `get_earnings_data`) |
| `lib/agent/tools/field-contract.test.ts` | Each new param gets its row (a closed list or an identity): the intended path, not a widening |
| `lib/agent/voice.test.ts`, `made-up-account.test.ts`, any other guard | **Stop and report.** Never widen a guard |

- **The session's limits hold:** one heavy job at a time; no paid run without
  the owner's yes; the repo is public, so no account figures in a PR;
  `gh auth switch --user dave-sucks` before pushing.

### PR 0. Tool: measure first

**Brief.** You are building PR 0 of `docs/plans/TOOLS.md`. Read CLAUDE.md,
`docs/PRINCIPLES.md` §7, `scripts/hero-case.ts` and
`scripts/hero-cases/README.md` first. The harness already runs named reads
live (`execute`), goes on for several turns (`scoreOn`), and rebuilds
recorded `get_theses` rows through `rowForModel`. Extend that; build no new
mode.

Build:
- **Per-step usage.** `runAgent` (`lib/agent/engine/run.ts`) keeps
  `requests[]` in memory: store it with the run's usage.
- **The replay's new reads.** Each read the plan changes is answered from
  the case's frozen state:
  - **a cut** (the reply loses parts) is re-cut from the recording:
    `get_theses` at any depth from the recorded full rows through
    `rowForModel` (a `full` read after a `row` gets the recorded row);
    `get_stock_data` for several tickers from the recorded per-stock replies,
    joined; `web_search` as text;
  - **a gain** (the reply gains facts) is re-run against the database as of
    the case's date: `list_proposals` (filtered from the recorded
    `status: all` reply, plus `Order.proposedPrice` and dated `DailyPrice`
    for the price then and the S&P since), `read_trade_results`' S&P, the
    passed-stock line.
  Writes are never run.
- **`scripts/request-tokens.ts`:** each part of each case's `--inputs-only`
  request, counted with o200k, beside the saved baseline.
- **The cases**, cut with `scripts/hero-case-from-run.ts`, each from a real
  run whose answer rests on what the plan cuts or adds:
  - Tech Leaders, Dec 9 (MU: the owner's Dec 4 decline decides);
  - NVDA's declined sale (#758);
  - the #765 research case, if it is still in `scripts/hero-cases/`;
  - a trigger run where the bear case or a dormant trigger's reason decides;
  - a waiting trade whose placing note is older than its newest review;
  - two trigger-writing cases (DOCU, CSCO's floor);
  - the Dec 9 look back (`cmxgzzpdy0000k8y703slkylk`).
  Account cases stay local.
- **The cache key.** Set `promptCacheKey` (today the run id,
  `lib/agent/engine/run.ts:131`) to the agent and analyst, and
  `promptCacheRetention` to `"24h"`. This changes no text sent. The order
  changes that make the prefix stable (the room line out of the
  instructions, per-stock parts last) change what the agent is sent, so they
  go in the set (PR 2) and are scored.

**Done when:**
- a finished run shows each step's usage;
- the MU case, shown MU as a row, can call `get_theses` full and get the
  recorded row;
- the look-back case runs `list_proposals` from the database as of Dec 9 and
  then writes;
- `request-tokens.ts` prints a table;
- after a week, the saved usage shows the cached first-step tokens before and
  after the key.

### PR 1. Tool: proposals and trades as lines (T-30)

**Brief.** You are building PR 1 of `docs/plans/TOOLS.md`, Hindsight Issues
T-30. Read CLAUDE.md, PRINCIPLES, §2 ("A proposal") and
`docs/guide/agents/look-back.md` first. The first look back (Dec 9) spent
68% of its input on one `list_proposals` reply, guessed the S&P, and read a
sale against its cost basis.

Build:
- **`list_proposals`** (`lib/agent/tools/list-proposals.ts`): `forModel` is
  one text line per proposal (§2), nothing sent twice. Params: `since`,
  `until`, `status` and `intent` from the `Order` model's own values,
  `ticker` (it exists), `detail: line | full`, `limit` (50, with "N more:
  narrow with since, until or ticker"). The screen keeps its items.
- **`read_trade_results`:** the S&P over each trade beside its result; fix
  its pointer to a tool it doesn't have.
- **The S&P since a date, one helper,** built from
  `lib/discovery/pick-grades.ts` and `pick-grades-load.ts`, which already
  grade picks against SPY from `DailyPrice`.
- **The price now:** one batched `getLiveQuotes` call per reply in market
  hours, the last close after the bell (the look back runs Friday evening).
  State the calls per run in the PR.
- **Field-contract rows** for each new param.
- **Scoring:** the cases that call `list_proposals`, 2 runs each, after the
  owner's yes on the count and cost.

**Done when:**
- every line has the price then, said in words when filled from a close,
  and the S&P since;
- NVDA's sale reads against its proposal price;
- the look-back case's reply size is reported;
- the scored cases hold (PRINCIPLES §7: a drop gets 4 runs).

### PR 2. Tool + context: the stock at three depths, one get_theses

**Brief.** You are building PR 2 of `docs/plans/TOOLS.md`. Read CLAUDE.md,
PRINCIPLES and §2–§4 first. Files: `lib/agent/row-for-model.ts`,
`lib/agent/stock-context.ts`, `lib/agent/tools/get-theses.ts`,
`lib/agent/portfolio-manager/limits.ts`, `lib/agent/context/the-book.ts`,
`lib/agent/look-back/run.ts`, `lib/agent/analyst-brief.ts`.

Build:
- **The row:** each `ROW_FIELDS` line gets its depth (§2); `RowAsk` takes
  `depth`. "Since the last look" is a filter in `activityRead`, not a second
  reader; change its pointer lines to the new params.
- **`get_theses`:** the one schema (§3); a named read defaults to `full`, a
  list to `line`. Delete `include_research`, `include_history`,
  `history_limit`, `actionable | book`, the morning-run branch, and
  `managerReadSchema` and `managerPick` (used only by `get-theses.ts`) with
  every pointer (including `context-bundle.ts:389`). `isManagerRun` and
  `newStockRefusal` stay for `dispatch_thesis_research` and `write_note`,
  keyed on the record's account subject. The 8-watch cap is the owner's
  (§9 Q2a): keep it as a setting he can change, or delete it, on his answer.
  The status filter (T-31) ships either way.
- **The passed-stock line** (§2), and the "Our history with $X" opener
  pointing at it.
- **The look back's own run mode** in its tools (T-33).
- **The loaders:** `the-book.ts` sends the work list as rows, every other
  stock as a line, the inherited rules once. `the-stock.ts` is unchanged
  (a named read: `full`). The portfolio keeps each waiting trade's reason as
  its first sentence.
- **The stable prefix** (PR 0's cache): the analyst's room line
  (`capacityLine`, `analyst-brief.ts:132`) moves out of the instructions
  into the first message, and per-stock parts go after the shared ones.
- **The book table** on the run page (`book_shown`) and the trigger run's
  stock must look the same: screenshots of a live and a finished morning run
  and trigger run in the PR.

**Done when:**
- no `include_research` or `managerReadSchema` is left;
- the manager and the look back read a passed stock;
- the touched tests and `npx jest lib/docs` are green;
- the free check's table is in the PR.

### PR 3. Tool: the research reads

**Brief.** You are building PR 3 of `docs/plans/TOOLS.md`. Read CLAUDE.md,
PRINCIPLES and §2–§3 first. Files: `lib/agent/tools/get-stock-data.ts`,
`lib/agent/thesis-research/format-data-block.ts`, `lib/agent/thesis-research/pull-data.ts`
(the pull the block needs), `lib/agent/tools/get-earnings-data.ts`,
`lib/agent/tools/web-search.ts`, `lib/agent/tools/get-sec-filings.ts`.

Build:
- **`get_stock_data`:** `tickers: string[]`, up to 10 with "N more"; `since`
  (PR 1's helper). Its reply is `format-data-block.ts`'s text for each
  ticker, with the reports' figures from `get_earnings_data`'s current source
  as they are. Every chart level reads `TickerIndicators`, the price
  `live-quote.ts` (quotes in one batched call). No annual statements until
  ER-91. The Company line in GICS words only. The JSON stays for the screen.
  The stock-data part says it is live as of its time. State the vendor calls
  per ticker.
- **Delete `get_earnings_data`** and its tests; take it off every record and
  allowlist; map it in `todays-words.ts`.
- **`web_search`:** text `forModel`; the screen and `sources` keep the URLs.
- **`get_sec_filings`:** `symbols: string[]`; `find` (§3). Check the rendered
  schema: arrays, no union.

**Done when:**
- no `get_earnings_data` is left;
- AVGO's 50-day agrees between its data and its row;
- the FDA dates case gets its five cash lines in one `find` call, its size
  reported;
- a one-stock and a ten-stock reply's sizes are reported (if ten is too large
  for a step, lower the cap; never add a depth).

### PR 4. Tool + context: the screen and the account agents' context

**Brief.** You are building PR 4 of `docs/plans/TOOLS.md`. Read §3–§4 and
`docs/guide/agents/look-back.md` first.

Build:
- **`screen_stocks`:** a GICS industry and industry-group filter and column
  (`lib/universe/gics.ts`); the reply says how many stocks matched every other
  filter but have no industry yet, and what it hid. On the PM's and the look
  back's lists.
- **`discovery_picks`** (§4), ticked by the look back.
- **The account agents' last write-ups** (§4), replacing `manager_writeup`
  (`lib/agent/context/manager-writeup.ts`, `lastWriteup` in
  `portfolio-manager/run.ts`), ticked by the PM and the look back.
  `manager_writeup_today` (the evening digest's) is untouched.

**Done when:** the look-back case shows the picks and both write-ups; the
screen filters by industry and says what it hid and what has no industry.

### PR 5. Tool: each agent's tool list and edit_triggers' schema

**Brief.** You are building PR 5 of `docs/plans/TOOLS.md`. Read §3 and the
owner's answer to §9 Q1 first.

Build:
- **The lists in §3**, in the agents' records and `lib/agent/modes.ts`;
  delete `get_portfolio_context`, the two dead loaders and their doc text.
- **`edit_triggers`:** a smaller schema. The condition shape once; each
  measure by its key and the catalog's one line; examples on an invented
  company (examples become templates).

**Done when:**
- the rendered JSON schema uses `anyOf` only, checked on OpenAI's strict
  mode;
- 20 production `edit_triggers` calls from Dec 1–9 parse under the new schema
  to the same ops;
- every trigger-writing case is in the round, and refused or redone
  `edit_triggers` calls per run are no higher than before;
- each tools block's size is reported; `npx jest lib/docs` is green.

### PR 7. Training: the agents' words for the new reads; the scored round

**Brief.** You are building PR 7 of `docs/plans/TOOLS.md`. Read PRINCIPLES
§5 and §7 first.

Build:
- **The reads, in a trader's words,** in `rules.md` and each agent's `.md`:
  your stocks come as rows; ask for `full` when the decision rests on what a
  row leaves out; read the stocks you need in one call, then write. This
  replaces #1263's "reads down its watches" on purpose; the round compares.
- **The trigger run:** its stock's data is up front and live; a second read
  of it is for a later time only.
- **ER-90:** one line where one line is asked (`how-you-write.md`).
- **ER-102's sentence** goes in `sale-fired.md` (and `review.md` if review
  fires are in the count) only with the owner's yes (§9 Q4); the "since the
  last look" fact it needs is PR 2's.
- **Then the scored round (§8).**

**Done when:**
- the cases hold, per PRINCIPLES §7 (2 runs; a drop gets 4);
- every work-list stock in the morning cases is answered;
- the morning cases' steps fall, and their `get_theses` full re-reads are
  counted (about 15 full rows a run cancel the book's saving);
- the owner has read the result.

### PR 6. Tool: one write path per record

**Brief.** You are building PR 6 of `docs/plans/TOOLS.md`, after the set has
merged. Read §5 first, and take every line number from `origin/main`.

Build:
- **`saveTriggers(thesisId, ops)`:** `applyTriggerOps` plus persist; every op
  write goes through it. Fire-state stamping stays out.
- **The analyst's and account's rules:** their own function, sharing the op
  type; scope the raw SQL in `lib/actions/level-triggers.ts` to the account.
- **One card-ending writer** beside its callers in `lib/proposals/`;
  `card-life.ts` stays pure.
- **`writeThesisUpdate`** gains a transaction form; the 8 direct creates go
  through it, the 4 relinks stay.
- **`stop_watching`** through `endWatch` (ER-92).

**Proof, before merge:** for each entry point (a fill, the order reconcile,
an expiry, the close pass, approve and reject, a Settings edit), a test built
from real production rows (`lib/replay`) that shows the same rows written
before and after. For every live thesis, the triggers and card states written
through the new path equal today's.

**Ships:** alone, after the 16:20 ET close pass. Rollback: revert the one
commit (no migration).

**Done when:** the proofs pass; a grep finds no `thesis.update` of
`triggers` outside `saveTriggers` (fire-state stamping excepted) and no
`thesisUpdate.create` outside `writeThesisUpdate`.

---

## 7. How the numbers were computed, and the free check

**The script** is `scripts/lead/targets.mjs`, in the tool review's folder
(not in the repo). It reads the stored live runs of Dec 1–9 and tonight's
morning request per analyst, applies the new shapes to the real text, counts
with o200k, re-sends each step (the first request plus every earlier step),
and scales each run to its stored total.

**The baseline is tonight's code:** a morning run gets tonight's first
request with its own Dec 7–9 steps; a trigger run gets its stock's data and
its analyst's playbooks up front (#1393). Tonight's books are the after-close
books; the 10 AM books were bigger, so the morning cut is about 25% at 10 AM
(run forensics), and 19% is the low side.

**How it counts:** named `get_theses` reads stay `full`; the trigger run's
stock stays `full`; dollars include output (gpt-5.4 $2.50 in, $0.25 cached,
$15 out per million; Sonnet 4.6 $3, $0.30, $15); a first-request cut comes
off uncached tokens, every other cut off cached ones.

**What it applies:** the row cut and "since the last look"; the waiting
trades' reasons as a first sentence; §3's tool lists, with `edit_triggers`
at about 4k characters (an estimate: PR 5 reports the real size);
`web_search` as text; `list_proposals` as lines. With training: the trigger
run's own `get_stock_data` call removed.

**What it doesn't count:** `get_stock_data`'s reply size (PR 3 reports it);
`find`; the PM's first re-read of its table; the cache (below); fewer steps
(below).

| Agent (live) | Runs | First request | → | Input per run | → | Cut | $/day | → |
|---|---|---|---|---|---|---|---|---|
| Trigger run | 72 | 18,990 | 17,024 | 103,302 | 90,972 | 12% | 0.85 | 0.77 |
| Holding refresh | 11 | 16,086 | 16,062 | 165,901 | 165,734 | 0% | 0.55 | 0.55 |
| Morning run (Dec 7–9) | 13 | 22,974 | 19,460 | 279,513 | 225,968 | 19% | 0.39 | 0.35 |
| Writer | 5 | 13,225 | 13,225 | 179,483 | 179,483 | 0% | 0.27 | 0.27 |
| Chat | 4 | 27,996 | 26,482 | 193,889 | 185,467 | 4% | 0.22 | 0.22 |
| Market Reviewer | 7 | 18,607 | 18,558 | 38,690 | 38,585 | 0% | 0.12 | 0.12 |
| Discovery | 2 | 10,606 | 9,937 | 212,800 | 192,477 | 10% | 0.06 | 0.06 |
| Portfolio Manager | 2 | 14,300 | 15,318 | 57,768 | 57,847 | 0% | 0.04 | 0.04 |
| Look back | 1 | 12,753 | 13,760 | 94,074 | 35,341 | 62% | 0.04 | 0.02 |
| Portfolio digest | 7 | 2,500 | 2,446 | 6,474 | 4,329 | 33% | 0.02 | 0.02 |
| After the buy | 1 | 12,995 | 9,134 | 42,225 | 28,672 | 32% | 0.01 | 0.01 |
| **A trading day** | | | | **2.22M** | **1.97M** | **11%** | **2.57** | **2.43** |
| With the trigger run's training line | | | | | **1.90M** | **14%** | | **2.41** |
| Writer, sent by hand (not in the day) | 12 | 19,539 | 19,539 | 151,538 | 151,538 | 0% | 0.61 | 0.61 |

**The cache, if PR 0's test holds** (`scripts/lead/cache-estimate.mjs`): the
stable prefix is the tools and instructions (about 12.5k tokens of a trigger
run's 16.6k), plus the playbooks once per-stock parts go last. Of 72 trigger
runs, 26 had a run of the same analyst within 5 minutes and 60 within 24
hours. With the key and 24-hour retention, those 60 pay a tenth for the
prefix: about **$0.30 a day, 12% of spend**, nearly all trigger runs. Morning
runs, one an analyst a day, gain nothing.

**Fewer steps, computed on the same calls and replies:** each Dec 7–9
morning run re-sent as if it read its stocks in two steps, wrote in one and
closed in one:

| Run | Tonight's code | After the tools | Batched, 4 steps |
|---|---|---|---|
| Tech Leaders, Dec 9 (13 steps) | 589k | 451k | 137k |
| Secular Compounder, Dec 9 (11) | 361k | 309k | 117k |
| Catalyst Event PM, Dec 9 (7) | 208k | 171k | 111k |
| PEAD Specialist, Dec 9 (7) | 204k | 160k | 93k |
| Tech Leaders, Dec 7 (8) | 342k | 268k | 136k |
| **All seven** | | **−19%** | **−61%** |

The ceiling for PR 7; one long reply is read unevenly, so PR 7's done list
checks every stock was answered.

**The free check, after every PR:** `npx tsx scripts/hero-case.ts
--inputs-only --rebuilt-facts` on every case, then `scripts/request-tokens.ts`
for each part against the saved baseline. No model is called.

---

## 8. The scored round

**When:** once, after PR 7, on `tools-f5` (PRINCIPLES §7), through PR 0's
replay.

**How:** every case's request is built with `--inputs-only
--rebuilt-facts`; only the cases whose request changed are scored, 2 runs
each, against the baseline's saved results; a drop gets 4.

**Which:** the PR 0 cases where the cut or added part decides (MU, NVDA's
declined sale, #765's research, a bear case or dormant reason, an old placing
note, the trigger-writing cases, the look back), and every changed case.
**Discovery cases are not in the paid round:** they get
`scripts/discovery-past-evening.ts --plan` and the free sizes (the owner's
Dec 8 rule).

**The rule before the round:** a part whose case drops goes back on the
row, as #777 did.

**The cost:** about 30 cases, 2 runs each: about 60 GPT runs, roughly
$12–18. More than 40 runs needs the owner's OK (§9 Q3).

---

## 9. The owner's questions

Each is one issue assigned to the owner on the Expert Review tracker; the
steps they touch wait for his answer.

1. **Chat's tools** (ER-126). In 17 chats over 30 days, chat never called
   `list_proposals`, `read_trade_results`, `screen_stocks`, `set_conviction`,
   `set_catalyst_date`, `stop_watching`, `watch_again`, `sell`, `add`,
   `write_note`, `wait_for_thesis_refresh` or `suggest_config`; it called
   the catalyst calendar 3 times. Chat's tools block is 13–14k tokens. The
   lead's advice: take `suggest_config` off (3.3k characters; the set-up
   chats have it) and keep the rest, which are your hands and your reads
   when you need them.
2. **The two caps on account runs** (`limits.ts`), one issue each:
   a. `WATCHES_A_RUN` (ER-127): the PM and the look back read at most 8 watched stocks
      a read. Keep, change or delete? Deleted, Dec 10.
   b. `NEW_STOCKS_A_RUN` (ER-129): the PM sends at most 1 new stock to a Writer a run.
      Keep, change or delete?
3. **The scored round at the end** (ER-128): about 60 runs, roughly $12–18.
4. **ER-102's line in the situation skill** (ER-130). When a sale fires on a stock
   whose sale already waits and nothing is new since the last look, the
   review says so in one line. It goes in `sale-fired.md`, a skill file,
   which needs your yes. ER-102's cost half (21 runs, about 1.8M tokens)
   stays open.
5. **Classify the rest of the screen** (ER-131). About 3,900 of 5,635 stocks have no
   GICS industry, so a group screen misses them. Classifying them costs
   about $24–35 once, then a few new listings a week.
6. **The live search budget** (ER-132; `LIVE_SEARCH_BUDGET`, `web-search.ts`): five
   `web_search` calls a run, every run (a first search on a stock doesn't
   count). Keep, change or delete?

PR 1's own round (about 8 runs, under a dollar) is asked when it is ready.

---

## 10. Checked against the rules

| Rule | How the plan meets it |
|---|---|
| No "only when" | One depth rule for every run: a list is lines, a named read is full, the work list is rows. Rows carry no trigger reasons for any stock, so no text is picked by a stock's state. ER-102 is context and a skill line for the owner, never a skip. The caps go to the owner. |
| No agent-specific plumbing | No loader branches on the agent: `the-stock.ts` is unchanged; `row` comes only from the work list's loader. The account write-ups are one fact. Run-mode branches are tabled (§3). |
| A tool refuses only the impossible or an owner's setting | No new refusal. |
| One home for each thing | One row writer, at depths. One stock-data writer and one chart source. One S&P helper. One write per record (§5). |
| No new concept, field or type without a job | No new field on a record: the depths replace two booleans and an enum, and `row` is the word the standard already uses. New params get their field-contract rows. Two context parts, each for a fact no agent reaches. No new tool. |
| A playbook is its words and its triggers | Untouched, sent in full wherever it is sent today. |
| What an agent is sent is scored before it merges | PR 1 on its own cases; the set once (§8). PR 0 and PR 6 change nothing an agent is sent. |
| Tools return items; no new renderer | Model replies change through `forModel`; the screen's items stay. |
| Never widen a guard | A failing guard means stop and report (§6). |
| Keep the guide true | Each PR updates its pages and runs `npx jest lib/docs`. |

---

## 11. Carried in, left out, and follow-ups

**Carried in:**
- T-30 → PR 1. T-39 → PR 1's round.
- T-31 → PR 2, whatever Q2's answer.
- T-33 → PR 2 (the look back's own mode; account behaviour keyed on the
  account subject).
- T-20 → PR 4 (the PM reads the look back's write-up).
- T-21 → partly, PR 4: one home for the account agents' write-ups. The
  market digest and the evening summary keep their own tables: they are
  different facts with their own readers.
- ER-117 → PRs 1, 2, 4. ER-109's token half → the set. ER-102's words → Q4.
  ER-90 → PR 7. ER-92 → PR 6.

**Kept apart, each with its number and owner:**
- **ER-109's run bug** (Secular Compounder's Dec 9 run marked COMPLETE with
  AAPL, MA, NDAQ and TRV unanswered): ER-133.
- **ER-89** (the stock against its group on the day): a trigger measure,
  then the row's price line shows it.
- **ER-91** (one source for statements) comes before reported figures as a
  series on `get_stock_data`, and before reports read from `ReportResult`
  instead of the vendor.
- **Headlines on the trading runs:** `web_search` is 11% of a morning run's
  input; whether headlines up front would replace it is ER-135,
  after the round.
- **A holding's progress against its expectation:** ER-136.
- **The Writer's levers:** the re-sent thesis (17%) and the second "tailor
  triggers" call (12%): the Writer's own review, ER-137.
- **The Market Reviewer's cases** (49.7k characters): ER-138; ER-108
  was an attention miss, so a shorter list may help it.
- **The trigger run's stock at `row` depth** (about a fifth more of its
  input): built Dec 10 as ER-139, with no new field: the trigger run ticks
  `the_stock_row`, the same get_theses read at a row's depth
  (`lib/agent/context/the-stock.ts`).
- **Co-movement between holdings, and risk to reward for the PM:** judgment
  from the stock table and the industries; no new figure.
- **The chart numbers computed twice** (`TickerIndicators` at 6:30 and
  `ScreenRow` in the evening): PR 3 reads `TickerIndicators` everywhere an
  agent sees a level; merging the two jobs is the Signals lane's.
- **Duplicates PR 3 doesn't touch:** the next report's date in four
  formats; the position on the portfolio line and the row (the account's
  view and the stock's, each one loader's fact).
- **Three write paths** (§5): the analyst hard delete erases a stock's
  history, so it is the owner's (ER-134); the Trade button
  approving its own card and a move's `researchRunId` rewrite are notes for
  the approvals and moves reviews.
- **`StreetConsensus`'s fill-on-read, `write_note`'s three stores, status
  changes through `saveThesis`:** as in the first draft (§12).
- **T-32** (the look back carries its open questions): its own training.
  **T-36** (the market replay as a read) and **T-37** (discovery v2, a
  return-on-capital column) wait on ER-91 and the weekly pick reviews.

**Follow-ups:** the analyst builder's instructions live in TypeScript in
`modes.ts` with "MUST" (they belong in an `.md`); a trigger run's message
says "which the owner wrote" for an inherited rule; the conviction note goes
stale after a review that changes the verdict.

---

## 12. What the adversarial review changed (the first draft)

- The playbook cards are out (PRINCIPLES §4, the owner's Dec 9 call).
- PR 0 is new: a case must be able to read and then decide.
- `get_theses` stays on the trigger run.
- The numbers were re-based on tonight's code: live runs only, named reads
  at full, output in the dollars. The draft's 25% and 37% became 19%.
- The owner's questions gate their steps; `set_conviction` is kept.
- The write-path PR leaves `StreetConsensus`, `write_note` and `saveThesis`
  alone.
- The conviction note's first sentence stays on the row.
- The briefs were corrected (`forModel`, the pointers, the statuses, the S&P
  helper). The Market Reviewer's cut was dropped.

---

## 13. Review round (Dec 10)

Eight reviews: the six research sessions, a final independent reviewer and
the lead. Every finding below was taken unless it says "not taken".

**Changed:**
- **Every tool has a fate** (§3), with its 30-day calls; "keep" says why.
- **A named read is `full`** (#1190). The trigger run's stock is `full` as
  today; `row` comes only from the work list's loader. This removes the loader
  branch by agent, and the trigger run's cut falls from 27% to 12%.
- **`card` is now `row`:** a card is a waiting trade.
- **Rows carry no trigger reasons** for any stock (the lead's call: no text
  chosen by a stock's state).
- **A waiting trade's reason** stays as its first sentence on the portfolio
  and the row, so the digest and the PM still report and rank it.
- **"Since the last look" keeps the owner's last answer,** whatever its date
  (MU's Dec 4 decline).
- **A passed or dropped stock's line** is defined (§2).
- **`get_stock_data`** has one shape (no `line`, no count-based default), its
  writer named, its chart source chosen, statements off until ER-91, a
  10-ticker limit, vendor calls stated.
- **PR 0** extends the harness's `execute` and `scoreOn`; cut reads re-cut,
  gained reads re-run against the database as of the case; the cases are
  named, each where the cut part decides; the cache key gets 24-hour
  retention, and the order changes are scored in PR 2.
- **PR 6** is out of the set: a byte-equal refactor with production-replay
  proofs, after the close, revertable; fire-state stamping and the level
  rules stay out of `saveTriggers`; `card-life.ts` stays pure; the
  `thesisUpdate` count is 8 creates and 4 relinks, with a transaction form.
- **`edit_triggers`:** `anyOf` only, 20 production calls replayed, the
  trigger-writing cases, refusals counted; sizes reported, not targeted.
- **The `place_trade` row is dropped** (#1197 removed that refusal).
- **Arrays, not unions,** for `symbols` and `tickers`.
- **T-31 is unconditional; `managerReadSchema` goes; Q2 is the two caps,
  one issue each; T-33 has a branch table** (§3).
- **The account agents' write-ups** are one fact (T-20, T-21).
- **`discovery_picks`** includes the picks graded this week.
- **The screen** says what has no industry; classifying it is Q5.
- **`find`** works by symbol and form, with no URL.
- **The numbers:** the cache is its own line; the trigger run's re-read is a
  training saving; the morning cut's 25% at 10 AM is noted; the Writer's
  levers come from the forensics.
- **ER-102's line** goes in `sale-fired.md`, with the owner's yes (Q4).
- **Q1** is rebuilt from chat's real list and 17 chats over 30 days.
- **The branch, the test files, the rollback, the done bars** (§6).
- **The grounding table** is on the page (§0).
- **Missing facts** each have a number and an owner (§11).
- **Small facts:** 210 files, not 146; `list_proposals` already has
  `ticker`; `sold_to_review` is a section, not a param; chat's block is
  13–14k; the managerPick reference; line numbers from `origin/main`.
- **Dead loaders** `playbook_index` and `earnings_calendar` are deleted.
- **`read_knowledge_library`** leaves the trading runs (250 tokens a request,
  not a run).

**Not taken, and why:**
- **Keep the room line where it is and test the cache only with the key**
  (one reading of the forensics): without the move, the instructions change
  between one analyst's runs and the prefix never matches. The move is a
  change to what is sent, so it is scored in PR 2.
- **Report figures from `ReportResult` now** (the inventory): the standard's
  review asked the opposite, to move `get_earnings_data`'s source as it is.
  One source per figure is ER-91's; doing it there changes it once.
- **Drop `wait_for_thesis_refresh` from the morning run** (the draft's own
  call): it was called 10 times in 30 days; the saving is small and the
  behaviour change isn't.
- **One position line** (the inventory): the portfolio's holding line is the
  account's view, the row's the stock's; each is one loader's fact, and the
  PM needs both.
- **The next report's date in one format:** real, but it spans four loaders;
  a follow-up, not this set.
