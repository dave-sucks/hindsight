# The tools plan (F5)

> Written 2026-12-09 by the tool review's lead, from six reports: what each
> agent's job needs, how agent frameworks build tools, every tool today, what
> 152 real runs (Dec 1–9) were sent and used, and what the look back and
> discovery need. A fresh session then reviewed it adversarially; §12 lists
> what that changed. The token numbers are computed by a free script on the
> stored runs (§7), not guessed. Nothing here is built until the owner says
> yes; his questions are on the Expert Review tracker, one each (§9).

---

## 0. The page to read

**Where the tokens go.** On tonight's code the live app sends about 2.2M
input tokens a trading day: about $2.57 a day with output, leaving out paper
runs and Writer runs sent by hand from review sessions. A morning run
averages 280k input over 3–13 steps. Its first request is 17–30k tokens
(17–49k over Dec 1–9), not the 53–57k ER-109 says. Three things fill it:
- the book sent at full depth: 29% of its input;
- the tools block: 21%;
- tool replies sent again on every later step: 26%.

Every step re-sends everything before it, so the number of steps
multiplies everything else.

**What changes**, each as today → after → why:

1. **The stock is read at three depths.**
   - Today a stock in front of a run comes as its whole row: every Activity
     line of 45 days, the whole opinion and belief, the reason on every
     trigger, its waiting trade's reason and its playbook checks.
   - After, one row comes at three depths, `line`, `card` and `full`: the
     stocks a run is about as cards, every other stock as a line, and `full`
     on request.
   - Why: the runs used the situation, the floor, the trigger that fired,
     the waiting trade, the event date, the KPIs, the conviction line, the
     last review and the owner's words. They barely used the rest: the
     Street line in 3 of 22 notes, the playbook checks in none, 10 of MU's
     11 trigger reasons never.
2. **Activity at card depth is "since the last look".**
   - Today `said` is about a quarter of a row and repeats the agent's own
     reviews.
   - After: the newest review by its analyst, everything newer than it, and
     the owner's own words, whole. `full` keeps the 45 days.
   - Why: that is what a trader reads before looking again, and it tells the
     agent it already answered (ER-102: 13 of 21 runs restated a waiting
     sale).
3. **`get_theses` takes `detail: line | card | full`, the same for every
   agent.**
   - Today it has two booleans, a `detail` of `actionable | book`, a
     different schema for the Portfolio Manager and the look back, and an
     8-watch budget.
   - After: one schema for everyone, with the model's own statuses, so the
     manager and the look back can read passed and sold stocks (T-31).
   - Why: one read for one record. The budget is the owner's call (§9).
4. **The look-back reads (T-30, first).**
   - Today `list_proposals` sent the first look back (Dec 9) about 64k
     tokens, 68% of its run: each proposal's full reason, its stock's
     triggers and opinion, and the same items twice. With no S&P, the look
     back guessed "roughly flat". With no price at proposal, it read NVDA's
     sale against what we paid for it.
   - After: one line per proposal, with:
     - the price then (`Order.proposedPrice` is stored; `list_proposals`
       doesn't read it);
     - the owner's answer;
     - the price now, the move since and the S&P since.

     It also gets `since` and `until` dates, a withdrawn status, and 50
     lines with an "N more" line. `read_trade_results` adds the S&P over
     each trade.
   - Why: the look back's job is "what did we miss and why", and every
     agent that lists proposals gets lighter.
5. **`get_stock_data` reads several stocks a call, in one writer's words,
   and takes in `get_earnings_data`.**
   - Today: one stock a call, in JSON whose chart can disagree with the
     stock's data sent up front (AVGO's 50-day, 77 cents apart), and a
     second tool for the report.
   - After: tickers in one call, the reply from the same writer as the
     up-front `stock_data` part, and a `since` date for the move against
     the S&P.
   - Why: morning runs read stock by stock, one step each, and one writer
     means one number.
6. **`web_search` replies in text.**
   - Today each result carries themes, urgency and four full URLs: about
     1.2k tokens a call, over 208 calls.
   - After: headline, sentiment, summary and source names. The links stay on
     the run page.
   - Why: no agent reads a URL, and every later step re-sends them.
7. **Each agent's tool list.**
   - Today the tools block is 7–12k tokens, and a third of it is
     `edit_triggers` (2.6k).
   - After:
     - `edit_triggers` under 4k characters;
     - `get_earnings_data` deleted;
     - `wait_for_thesis_refresh` only where a person waits;
     - the catalyst calendar off the trigger run and After the buy;
     - chat's list is the owner's (§9).
   - Why: a tool on a list is paid for on every step of every run.
8. **One write path per record.**
   - Today triggers have about ten write paths: `applyTriggerOps` is pure,
     and seven callers save it their own way. A waiting card ends in ten
     places, and twelve Activity writes skip `writeThesisUpdate`.
   - After: one write per record.
   - Why: "one place for each thing", and every second path is where a bug
     hides.
9. **Measure first.**
   - Today per-step usage isn't saved. The scoring harness gives the model
     one turn and never runs tools, so a "read, then decide" case ends at
     the read. That is how #765 and #1384 passed and then failed live.
   - After: per-step usage is saved; a replay answers reads from the case's
     recording, so a case can read and then decide; and the cases this plan
     needs are cut from real runs.
   - Why: a cut is only proven where the cut part decides the answer.

**Not changing: the playbooks.** Every run that may file a stock or move it
onto a playbook keeps all its analyst's playbooks in full. That is
PRINCIPLES §4 and the owner's Dec 9 call: runs differ in which playbooks
they get, never how one reads.

**The numbers** (§7: computed on the stored live runs, with tonight's code
as the baseline):

| | Tonight, per run | After the tools | Cut |
|---|---|---|---|
| Morning run, input | 280k | 226k | 19% |
| Morning run, first request | 23.0k | 19.5k | 15% |
| Morning run, if it batches its reads (PR 7's training) | 280k | about 110k | 61% |
| Trigger run, input | 103k | 75k | 27% |
| Look back, input | 94k | 36k | 62% |
| Portfolio digest, input | 6.5k | 4.1k | 36% |
| Writer and holding refresh | 152–180k | 141–180k | 0–7% |
| **A trading day, live** | **2.22M tokens, $2.57** | **1.80M, $2.33** | **19% of tokens, 9% of $** |

What the table says plainly:
- **The tool shapes alone cut a fifth of the tokens and a tenth of the
  dollars.** Most re-sent tokens are already cached at a tenth of the
  price, so dollars move less than tokens.
- **The large cut is fewer steps.** A morning run that reads its stocks in
  two steps, writes in one and closes in one sends 61% less on the same
  calls (computed, not guessed). That is training, scored in PR 7.
- **The rest of the dollars sit elsewhere:**
  - the first step of every run is never cached (29% of spend); PR 0 tests
    a cache key per agent;
  - output is about a fifth of spend;
  - the Writer and the holding refresh are a third, mostly their own
    filings research, where `get_sec_filings`' `find` is the lever.

**What it does not do:**
- no new agent;
- no tool search, free field lists, query or SQL tool;
- no "skip the run when a card waits";
- no rule in code about what an agent may read or decide.

The book table on the run page stays as it is (`book_shown`).

**The build** (§6):

| # | First line | Goes to main |
|---|---|---|
| 0 | Tool: measure first: per-step usage, a replay that runs reads, the cases | alone; changes nothing an agent is sent |
| 1 | Tool: proposals and trades as lines (T-30) | alone, scored on its cases |
| 2 | Tool + context: the stock at three depths (with T-31) | in the set |
| 3 | Tool: the research reads | in the set |
| 4 | Tool + context: the screen and the look back's context | in the set |
| 5 | Tool: each agent's tool list and edit_triggers' size | in the set |
| 6 | Tool: one write path per record | in the set |
| 7 | Training: the agents' words for the new reads, then the scored round | in the set |

The set is built on one branch, scored once, and merged to main by the owner.

---

## 1. What each agent needs

The full table is in `agent-jobs.md`, in the review folder.

| Agent | Its job | Up front | On request |
|---|---|---|---|
| Morning run | Look at each stock in a situation; act or say why not | The market, the portfolio, its work list as cards, every stock as a line, its playbooks in full | A stock in full; data on any stocks; the web; filings |
| Trigger run | Answer one fire on one stock | That stock's card, its data, its playbook and the analyst's others in full, the fired trigger | The stock in full; the web; filings |
| Portfolio Manager | Weigh the book as a whole | The stock table, the market, the industries, its last write-up | Any stock (held, watched, passed, sold); data; the screen |
| Look back | What we got right and missed, and why | The week's book, industries, its last write-up, the week's picks | Proposals and trades by date with the S&P; any stock; the screen |
| Discovery | Find stocks worth a watch | Its playbooks, the book as lines | Screen, calendars, data, filings, past theses |
| Writer, refresh | Write or rewrite one thesis | The stock in full, its data, the playbooks in full | Filings, the web |
| Market Reviewer | Read the market; note what touches our cases | The cases, the headlines | Its model's own search |
| Chat | The owner's questions | The market, the portfolio, the book as lines | Most reads, the trade tools |

---

## 2. The records, one shape each, at depths

### The stock (a thesis row)

One row, one writer: `ROW_FIELDS` in `lib/agent/row-for-model.ts`. Each
field line gets the depth at which it first appears. There is no new field:
`card` is a cut of today's lines.

| Field | line | card | full |
|---|---|---|---|
| stock, id, situations, price | yes | yes | yes |
| watched, position, floor, floor_risk, expectation | in the line's columns | yes | yes |
| triggers | nearest buy and floor | own triggers as sentences, with a reason only on one that fired or is true now; inherited rules once per read | each with its reason |
| proposal_waiting | "waits" | yes, without its reason (the reason is the stock's last review) | with its reason |
| waiting_elsewhere, buyBlockedByFull, heldThroughFloor, repeat | | yes | yes |
| catalyst, last_report, chart, kpis | | yes | yes |
| research, street | | their one line | yes |
| conviction_rationale | | its first sentence | whole |
| belief | | its first sentence | whole |
| opinion | | its first paragraph | whole |
| said (Activity) | | since the last look | the 45 days |
| playbook_checks, company, supersededBy, bull_case, bear_case, history, paper_record | | | yes |

`RowAsk { research, history, list }` becomes `RowAsk { depth }`. The line is
the stock table's row, which is already written once (`the_book`'s
`stocks`).

**The one rule for up front:**
- The stocks a run is about come as cards: a morning run's work list, a
  trigger run's stock.
- Every other stock comes as a line.
- A run that rewrites a stock (the Writer, the holding refresh) gets it in
  full, because rewriting it is the job.
- Any agent with `get_theses` asks for `full` when it needs to.

### A proposal (an `Order`)

`list_proposals` at `line` gives, for each proposal:
- ticker, side, shares and analyst;
- the date and price proposed (`Order.proposedPrice`; before Nov 14, when
  it wasn't saved, that day's close from `DailyPrice`);
- the owner's answer;
- the price now, the move since and the S&P since;
- its id.

`full` adds its reason and how it ended. The model gets text lines; the
screen keeps its items.

### A stock's data

- `get_stock_data` at `line`: the price, the day, the chart line the row
  uses, and the Street line.
- At `full`: the up-front `stock_data` text
  (`lib/agent/context/stock-data.ts`) plus the last report's figures.

The part and the tool use the one writer, so their numbers can't disagree.
The default is `full` for one stock and `line` for several.

### The playbook

Unchanged: one text (`playbookText`), the same in every run.

---

## 3. The tool set

| Tool | Today | After | Why |
|---|---|---|---|
| `get_theses` | 2 booleans; `actionable`/`book`; a manager schema; an 8-watch budget | One schema: tickers; ids; status, in the model's values (HOLDING, WATCHING, PASSED, RETIRED with its reason, PROMOTED); analyst; since; `detail: line\|card\|full`; note_ids; sold_to_review; limit | One read for one record, every agent the same |
| `get_stock_data` | One ticker; JSON | tickers; `detail: line\|full`; `since`; the reply from the `stock_data` writer | Batch the morning's reads; one writer |
| `get_earnings_data` | Its own tool, 54 calls | **Deleted**: its figures are in `get_stock_data` full | One read per record |
| `web_search` | JSON with themes, urgency, URLs | Text: headline, sentiment, summary, source names | No agent reads the URLs |
| `get_sec_filings` | `symbol` and `symbols` | One `symbol` field taking one or several; `find` reads the passages around a term | A 10-Q read is 3–5k tokens, and most runs want one passage |
| `list_proposals` | 64k tokens for 100; items twice; no price then; no S&P | A line each (§2); `since`; `until`; `WITHDRAWN`; `ticker`; `detail: line\|full`; limit 50 with "N more" | The look back's question (T-30) |
| `read_trade_results` | No market; points at a tool it lacks | The S&P over each trade's days; the pointer fixed | Judge a trade against the market |
| `screen_stocks` | Sector only; hides covered stocks silently | An industry and industry-group filter and column; says what it hid; given to the manager and the look back | 3,900 of 5,635 rows lack a sector, and "what did we miss" needs the screen |
| `edit_triggers` | 9–10.4k characters | Under 4k: the condition shape once, each measure by its key and one line, two examples | A third of every tools block |
| `wait_for_thesis_refresh` | On unattended runs | Only on chat | No one waits on a 10 AM run |
| `place_trade`, `sell` | A playbook refusal says the rule broke | It also names the price at which the trade would pass | 9 of 11 refusals were a playbook rule; CRWD walked its floor up 5 times |
| Everything else | | Unchanged (`set_conviction` and the library stay: §9, §11) | |

There is no new tool. Renaming `get_theses` was weighed and dropped: it
would change 146 files and every recorded reply for one word.

| Agent | Its list after | Tools block |
|---|---|---|
| Morning run | Today's, minus `get_earnings_data` and `wait_for_thesis_refresh` | 7.6k → 5.8k |
| Trigger run | Today's, minus `get_earnings_data`, `wait_for_thesis_refresh` and the catalyst calendar; `get_theses` stays, so it can read a stock in full | 7.3k → 5.2k |
| After the buy, post-trade write-up | Minus the catalyst calendar and `get_earnings_data` | 5.4k → 3.6k |
| Portfolio Manager, look back | Plus `screen_stocks`; the full `get_theses` schema | +1.2k |
| Chat | As the owner decides (§9) | 12k |
| Writer, refresh, discovery, reviewer, digest | Unchanged | |

---

## 4. Up front or on request

Changes are in bold.

| Agent | Up front | On request |
|---|---|---|
| Morning run | The analyst, its instructions, the market numbers and digest, the portfolio **(waiting trades without their reasons, which are on the stocks' cards)**, **the work list as cards, every stock as a line, the inherited rules once**, this week, its playbooks in full, the other analysts | `get_theses` at any depth; data on **several stocks a call** |
| Trigger run | The analyst, its instructions, **the stock as a card**, its data, its playbook and the others in full, the situations | `get_theses` full; **no `get_stock_data` for its own stock, which is up front (it called it in 171 of 176 runs before #1393)** |
| Portfolio Manager | The stock table (lines), the market, the industries, its last write-up | **Any stock at any depth and status (if §9 Q2 is yes); the screen** |
| Look back | The book, industries, **its own last write-up and the week's discovery picks** | **Proposals and trades by date with the S&P; any stock; the screen** |
| Writer, refresh | Unchanged | Filings **with `find`**; the web |
| Others | Unchanged | |

Two context parts are new, each for a fact no agent can reach today:
- `discovery_picks`: the week's `DiscoveryPick` rows, for the look back.
- The look back's own last write-up: a `RunEvent` write-up (the home every
  account agent's write-up uses), read by `manager_writeup`'s loader.

---

## 5. One write path per record

| Record | Today | After |
|---|---|---|
| A stock's triggers | `applyTriggerOps` computes; 7 callers save its result; about 10 writes skip it (`record_thesis`'s create, the watchlist and analyst seeds, the builder's seeds, fire-state stamping) | `applyTriggerOps` plus one `saveTriggers` that persists; every write goes through the pair |
| The analyst's and account's rules | `level-triggers.ts` edits the arrays itself; a raw SQL update has no account scope (`:221`) | The same op shape through one function; the SQL scoped to the account |
| A waiting card's end | 10 places | One function in `lib/proposals/card-life.ts` that every withdrawal, expiry, take-back and answer calls |
| An Activity line | 12 direct `thesisUpdate` writes | All through `writeThesisUpdate` |
| A watch's end by `stop_watching` | Its own write (ER-92) | `endWatch` |

Left as they are, with the reasons in §11: `StreetConsensus`'s fill-on-read,
`write_note`'s stores, and status changes through `saveThesis`.

---

## 6. The PRs

**How they ship:**
- **PR 0 goes first and alone.** It measures, changes nothing an agent is
  sent, and starts the per-step baseline on production.
- **PR 1 is T-30 and also stands alone.** It is scored on the cases that
  list proposals (look back, manager, chat: about 4 cases, 2 runs each),
  with the owner's yes on that small cost. It merges first, because the
  look back runs every Friday. T-39 (the look back's suggested chats) can
  ride in the same round.
- **PRs 2–7 are one set**, built in order on one branch, `tools-f5`, each PR
  against it. The lead merges each into `tools-f5` after its free checks.
  Nothing in the set reaches main until the scored round passes and the
  owner clicks merge.

| # | Depends on | Can run beside |
|---|---|---|
| 0 | — | — |
| 1 | 0 | 2, 6 |
| 2 | 0 | 1, 6 |
| 3 | 1 (the S&P helper), 2 | 4, 6 |
| 4 | 1, 2 | 3, 6 |
| 6 | 0 | 1–4 |
| 5 | 3, 4, §9 answers | — |
| 7 | 5, 6 | — |

**What every PR does:**
- **Its first line names its layer.**
- **It deletes what it replaces**, in the same PR: the old field, param,
  tool and helper, their tests, and every pointer to them (any reply that
  tells the agent to call an old param). A grep for each old name is part
  of done.
- **It keeps the guide true:**
  - `docs/guide/agents/` for any tool or context change;
  - `docs/guide/concepts/theses.md` for the row;
  - `npx jest lib/docs` green;
  - `UPDATE_GUIDE=1 npx jest lib/docs/guide` when a reference changes.
- **It runs the free check (§7)** and pastes its table in the PR.
- **It runs only the tests of the files it touches** (`npx jest <paths>`),
  never the full suite, and never jest and tsc together (16 GB machine).
- **It recuts recorded replies with the replay** (PR 0), never by hand.
- **The session's limits hold:**
  - one heavy job at a time;
  - no paid run without the owner's yes;
  - the repo is public, so no account figures in a PR;
  - `gh auth switch --user dave-sucks` before pushing.

### PR 0. Tool: measure first

**Brief.** You are building PR 0 of `docs/plans/TOOLS.md`. Read first:
- CLAUDE.md;
- `docs/PRINCIPLES.md` §7;
- `scripts/hero-case.ts` and `scripts/hero-cases/README.md`.

Build:
- **Per-step usage.** Save each step's usage on the run. `runAgent`
  (`lib/agent/engine/run.ts`) already keeps `requests[]` in memory: store it
  with the run's usage.
- **A replay that runs reads.** Add a mode to `hero-case.ts` in which a read
  tool's call is answered from the case's recording, re-cut through today's
  `forModel` (`lib/agent/define-tool.ts`), and the model gets its next turn.
  A case can then read and then decide. A read the recording doesn't hold is
  answered "not recorded", and the case says so. Writes are never run.
- **`scripts/request-tokens.ts`.** It counts each part of each case's
  `--inputs-only` request with o200k and prints it beside the saved
  baseline.
- **The cases this plan needs**, cut with `scripts/hero-case-from-run.ts`:
  - the Dec 9 morning runs (Tech Leaders: MU, where the owner's decline
    decides);
  - two Dec 9 trigger runs;
  - the Dec 9 look back (`cmxgzzpdy0000k8y703slkylk`);
  - a run where a stock's answer rests on an Activity line older than its
    last review.

  Account cases stay local, as §7 says.
- **The cache test.** Set `promptCacheKey` (today the run id,
  `lib/agent/engine/run.ts:131`) to the agent and analyst, so one analyst's
  runs share the cached prefix of tools and instructions. Keep it after a
  week only if the saved per-step usage shows more cached first-step
  tokens.

**Done when:**
- a finished run shows each step's usage;
- the look-back case runs `list_proposals` from its recording and then
  writes;
- `request-tokens.ts` prints a table.

### PR 1. Tool: proposals and trades as lines (T-30)

**Brief.** You are building PR 1 of `docs/plans/TOOLS.md`, which is
Hindsight Issues T-30. Read first:
- CLAUDE.md and PRINCIPLES;
- §2 ("A proposal");
- `docs/guide/agents/look-back.md`.

The problem: the first look back (Dec 9) spent 68% of its input on one
`list_proposals` reply, guessed the S&P, and read a sale against its cost
basis.

Build:
- **`list_proposals`** (`lib/agent/tools/list-proposals.ts`):
  - Its `forModel` is one text line per proposal, as in §2, with no `items`
    or `proposals` sent twice.
  - Params: `since`, `until`, `status` with `WITHDRAWN`, `ticker`,
    `detail: line | full`, and `limit` (default 50, with "N more: narrow
    with since, until or ticker").
  - The screen keeps its items.
- **`read_trade_results`:** the S&P over each trade's days beside its
  result. Fix its pointer to a tool it doesn't have.
- **The S&P since a date, as one helper.** Build it from
  `lib/discovery/pick-grades.ts` and `pick-grades-load.ts`, which already
  grade picks against SPY from `DailyPrice`; don't write a second one.
  PR 3's `since` calls it.
- **Scoring.** Recut the look-back case through the PR 0 replay. Score the
  cases that call `list_proposals`, 2 runs each, after the owner says yes to
  the run count and cost.

**Done when:**
- the look-back case's `list_proposals` reply is under 6k tokens;
- every line has the price then and the S&P since;
- NVDA's sale reads against its proposal price.

### PR 2. Tool + context: the stock at three depths

**Brief.** You are building PR 2 of `docs/plans/TOOLS.md`. Read CLAUDE.md,
PRINCIPLES and §2–§4 first.

Build:
- **The row** (`lib/agent/row-for-model.ts`):
  - Give each `ROW_FIELDS` line its depth (the table in §2), and replace
    `RowAsk`'s `research`, `history` and `list` with `depth`.
  - Card cuts: belief and the conviction note to their first sentence;
    opinion to its first paragraph; trigger reasons only on one that fired
    or is true now; `proposal_waiting` without its reason.
  - `said` at card depth is "since the last look", built as a filter in
    `activityRead` (`lib/agent/stock-context.ts`), not as a second reader.
    Change its pointer lines there (:244–245) to the new params.
- **`get_theses`** (`lib/agent/tools/get-theses.ts`): the one schema in §3.
  - Default to `card` for named stocks and `line` for a list.
  - Delete `include_research`, `include_history`, `history_limit` and
    `actionable | book`, with every pointer to them (including
    `context-bundle.ts:389`).
  - Keep `ids`, `note_ids`, `sold_to_review` and `thesis-card`.
  - The manager's schema and `managerPick` (`lib/agent/portfolio-manager/
    limits.ts`, also used by `account-cases.ts`) go only if the owner says
    yes to §9 Q2. Otherwise the manager keeps them, on the one schema.
- **The loaders:**
  - `the-book.ts` sends the work list as cards, every stock as a line, and
    the inherited rules once.
  - `the-stock.ts` sends a card in the trigger run and `full` in the Writer
    and the refresh.
  - The portfolio's waiting trades lose "Its reason"
    (`market-and-portfolio.ts`).
  - Check `priorCoverage` in the stock-data block against the card, so the
    same fact isn't sent twice.
- **The run page's book table** (`book_shown`) must look the same: put
  screenshots of a live run and a finished one in the PR.

**Done when:**
- the Dec 9 morning and trigger cases show §7's first-request cut, within
  10%;
- no `include_research` is left anywhere;
- the manager and the look back read a passed stock;
- the touched tests and `npx jest lib/docs` are green.

### PR 3. Tool: the research reads

**Brief.** You are building PR 3 of `docs/plans/TOOLS.md`. Read CLAUDE.md,
PRINCIPLES and §2–§3 first.

Build:
- **`get_stock_data`:**
  - `tickers` (one or several).
  - `detail: line | full`, defaulting to `full` for one stock and `line` for
    several.
  - `since` (a date), using PR 1's S&P helper.
  - Its `forModel` is the text of `lib/agent/context/stock-data.ts`; the
    JSON stays for the screen.
  - `full` adds the last report's figures, from `get_earnings_data`.
- **Delete `get_earnings_data`** and its tests, and take it off every agent
  record and allowlist (`lib/agent/modes.ts`).
- **`web_search`:** its `forModel` is text (headline, sentiment, summary,
  source names). The screen and `sources` keep the URLs.
- **`get_sec_filings`:** one `symbol` field, taking one or several; `find`
  returns the passages around a term.
- **Check AVGO's case:** the 50-day in the stock's data and in its row must
  agree.

**Done when:**
- no `get_earnings_data` is left;
- a three-stock `get_stock_data` call at `line` is smaller than one stock at
  `full`;
- the free check shows §7's `web_search` replies.

### PR 4. Tool + context: the screen and the look back's context

**Brief.** You are building PR 4 of `docs/plans/TOOLS.md`. Read §3–§4 and
`docs/guide/agents/look-back.md` first.

Build:
- **`screen_stocks`:**
  - An industry and industry-group filter and column (GICS,
    `lib/universe/gics.ts`).
  - The reply says how many covered stocks it hid.
  - Give it to the Portfolio Manager and the look back.
- **A `discovery_picks` loader** (`lib/agent/context/`), ticked on the look
  back: the week's `DiscoveryPick` rows, a line each, with their grades from
  `pick-grades.ts`.
- **One home for write-ups.** Every account agent writes its write-up as a
  `RunEvent` write-up. The look back reads its own last one through the
  manager's loader.

**Done when:**
- the look-back case shows the picks and its last write-up;
- the screen filters by industry and says what it hid.

### PR 5. Tool: each agent's tool list and edit_triggers' size

**Brief.** You are building PR 5 of `docs/plans/TOOLS.md`. Read §3 and the
owner's answers to §9 first.

Build:
- **The lists in §3**, in the agents' records and `lib/agent/modes.ts`.
  Chat's list is the owner's answer.
- **`edit_triggers`:** its description and schema under 4,000 characters.
  The condition shape appears once, each measure by its key and one line
  (the measure catalog's own words), with two examples.
- **`wait_for_thesis_refresh`:** only on chat.
- **`place_trade` and `sell`:** a refusal for a playbook rule names the
  price at which the trade would pass.

**Done when:**
- each agent's tools block matches §3's sizes within 10%;
- `npx jest lib/docs` is green.

### PR 6. Tool: one write path per record

**Brief.** You are building PR 6 of `docs/plans/TOOLS.md`. Read §5 and the
review folder's write-path table (`tool-inventory.md`, Sheet C4) first.

Build:
- **`saveTriggers(thesisId, ops)`:** `applyTriggerOps` plus persist. Every
  caller goes through it, and so does every write that skips it today.
- **The analyst's and account's rules** go through the same op shape. Scope
  the raw SQL in `lib/actions/level-triggers.ts:221` to the account.
- **One card-ending function** in `lib/proposals/card-life.ts`; all ten ends
  call it.
- **The twelve direct `thesisUpdate` writes** go through
  `writeThesisUpdate`.
- **`stop_watching`** goes through `endWatch` (ER-92).

This PR is in the scored set because Activity lines written through the
helper may read differently to an agent.

**Done when:** a grep finds no `thesis.update` of `triggers` outside
`saveTriggers`, and no `thesisUpdate.create` outside `writeThesisUpdate`.

### PR 7. Training: the agents' words for the new reads; the scored round

**Brief.** You are building PR 7 of `docs/plans/TOOLS.md`. Read PRINCIPLES
§5 and §7 first.

Build:
- **The reads, in a trader's words,** in `rules.md` and each agent's `.md`:
  - your stocks come as cards;
  - ask for `full` when the decision rests on what a card leaves out;
  - read all the stocks you need in one call, then write.
- **ER-102, by context, not code.** The card says what is new since your
  last look. When nothing is new and the stock's trade waits, the review
  says so in one line. Never a skip in code.
- **ER-90:** one line where one line is asked (`how-you-write.md`).
- **Then the scored round (§8).**

**Done when:**
- no case scores worse than its baseline;
- the morning cases' steps fall;
- the owner has read the result.

---

## 7. How the numbers were computed, and the free check

**The script** is `scripts/lead/targets.mjs`, in the tool review's folder
(not in the repo). It:
1. reads the stored live runs of Dec 1–9 (their request parts and every tool
   reply) and tonight's morning request per analyst;
2. applies the new shapes to the real text and counts with o200k;
3. re-sends each step, where a step's input is the first request plus every
   earlier step's text, call and reply;
4. scales each run to its stored total.

**The baseline is tonight's code:**
- a morning run gets tonight's first request with its own Dec 7–9 steps;
- a trigger run gets its stock's data and its analyst's playbooks up front,
  as main sends them since #1393.

**How it counts:**
- Named `get_theses` reads stay `full`.
- Dollars include output. Prices: gpt-5.4 at $2.50 per million tokens in,
  $0.25 cached and $15 out; Sonnet 4.6 at $3, $0.30 and $15.
- A cut in the first request comes off uncached tokens; every other cut
  comes off cached ones.

**What it applies:**
- the row cut and "since the last look" (§2);
- the portfolio without the waiting trades' reasons;
- §3's tools blocks, with `edit_triggers` at its 4k-character target;
- `get_theses` list reads at card;
- `web_search` as text;
- `list_proposals` as lines;
- the trigger run's own `get_stock_data` call removed.

**What it doesn't count:**
- `get_stock_data`'s reply size (its text is as large as its JSON);
- `find`;
- fewer steps (shown on their own below);
- the cache key.

| Agent (live) | Runs | First request | → | Input per run | → | Cut | $/day | → |
|---|---|---|---|---|---|---|---|---|
| Trigger run | 72 | 18,990 | 14,996 | 103,302 | 75,046 | 27% | 0.85 | 0.68 |
| Holding refresh | 11 | 16,086 | 14,861 | 165,901 | 156,768 | 6% | 0.55 | 0.54 |
| Morning run (Dec 7–9) | 13 | 22,974 | 19,470 | 279,513 | 226,138 | 19% | 0.39 | 0.35 |
| Writer | 5 | 13,225 | 13,225 | 179,483 | 179,483 | 0% | 0.27 | 0.27 |
| Chat | 4 | 27,996 | 26,482 | 193,889 | 185,396 | 4% | 0.22 | 0.22 |
| Market Reviewer | 7 | 18,607 | 18,450 | 38,690 | 38,371 | 1% | 0.12 | 0.12 |
| Discovery | 2 | 10,606 | 9,940 | 212,800 | 192,498 | 10% | 0.06 | 0.06 |
| Portfolio Manager | 2 | 14,300 | 15,141 | 57,768 | 57,427 | 1% | 0.04 | 0.04 |
| Look back | 1 | 12,753 | 13,886 | 94,074 | 35,589 | 62% | 0.04 | 0.02 |
| Portfolio digest | 7 | 2,500 | 2,330 | 6,474 | 4,137 | 36% | 0.02 | 0.02 |
| After the buy | 1 | 12,995 | 9,345 | 42,225 | 29,289 | 31% | 0.01 | 0.01 |
| **A trading day** | | | | **2.22M** | **1.80M** | **19%** | **2.57** | **2.33** |
| Writer, sent by hand from review sessions (not in the day) | 12 | 19,539 | 17,712 | 151,538 | 140,366 | 7% | 0.61 | 0.59 |

The Portfolio Manager's and the look back's first requests grow a little:
they get `screen_stocks` and the full `get_theses` schema.

**Fewer steps, computed on the same calls and replies.** Each Dec 7–9
morning run is re-sent as if it read its stocks in two steps, wrote in one
and closed in one:

| Run | Tonight's code | After the tools | Batched, 4 steps |
|---|---|---|---|
| Tech Leaders, Dec 9 (13 steps) | 589k | 456k | 137k |
| Secular Compounder, Dec 9 (11) | 361k | 311k | 117k |
| Catalyst Event PM, Dec 9 (7) | 208k | 173k | 111k |
| PEAD Specialist, Dec 9 (7) | 204k | 161k | 93k |
| Tech Leaders, Dec 7 (8) | 342k | 271k | 137k |
| **All seven** | | **−19%** | **−61%** |

That is the ceiling for PR 7's training; the scored round measures how much
of it the agents reach.

**The free check, after every PR:**
1. Run `npx tsx scripts/hero-case.ts --inputs-only --rebuilt-facts` on every
   case.
2. Run `scripts/request-tokens.ts` (from PR 0) for each part's tokens
   against the saved baseline.

No model is called. The PR pastes the table.

---

## 8. The scored round

**When:** once, after PR 7, on `tools-f5` (PRINCIPLES §7), using PR 0's
replay so a case can read and then decide.

**How:** every case's request is built with `--inputs-only
--rebuilt-facts`. Only the cases whose request changed are scored, 2 runs
each, against the baseline's saved results. A case that drops gets 4 runs.

**Why these cases:** a cut is only proven where the cut part decides the
answer. Moving data to on-request failed twice (#765 → #777, 0 of 12; the
playbook index #1384 → #1393, 0 of 247). So the round must include the PR 0
cases where:
- the owner's word or an older Activity line decides (MU, Dec 9);
- the agent must ask for `full` to answer;
- the look back must find what was missed.

**The cost:** about 24 changed cases plus 5 new ones, 2 runs each. That is
about 58 GPT runs, roughly $12–18. More than 40 runs needs the owner's OK
(§9).

---

## 9. The owner's questions

Each is one issue assigned to the owner on the Expert Review tracker. The
PR steps they touch wait for his answer.

1. **Chat's tools.** Should chat lose the tools it hasn't called in its last
   chats (`list_runs`, `read_run`, `read_accuracy_reports`,
   `get_portfolio_context`, `get_catalyst_calendar`)? `set_conviction` stays
   either way, because a chat note is his words, not a verdict.
2. **The read limit.** Should the Portfolio Manager and the look back read
   any stock, with no 8-watched-stock limit a run?
3. **The scored round at the end.** It is about 58 runs, roughly $12–18.

PR 1's own round (about 8 runs, under a dollar) is asked when it is ready.

---

## 10. Checked against the rules

| Rule | How the plan meets it |
|---|---|
| No "only when" | Every depth rule is general: the run's stocks as cards and every other stock as a line, in every run. ER-102 is handled by context and training, never a skip. The 8-watch limit is put to the owner, not deleted by the plan. |
| A tool refuses only the impossible or an owner's setting | No new refusal. `place_trade`'s playbook refusal is today's; it now names the passing price. |
| One home for each thing | One row writer, at depths. One stock-data writer for the part and the tool. One S&P-since helper, built from `pick-grades.ts`. One write per record (§5). |
| No new concept, field or type without a job | No new field: `line`, `card` and `full` are cuts of today's field lines, and they replace two booleans and an enum. Two context parts, each for a fact no agent can reach today. No new tool. |
| A playbook is its words and its triggers | Playbooks are untouched, and sent in full wherever they are sent today. |
| What an agent is sent is scored before it merges | PR 1 is scored on its own cases. PRs 2–7 are one set on `tools-f5`, scored once (§8) and merged by the owner. PR 0 changes nothing an agent is sent. |
| Tools return items; no new renderer | Model replies change through `forModel`; the screen's items stay. |
| Keep the guide true | Each PR updates its agent pages and runs `npx jest lib/docs`. |

---

## 11. Carried in, left out, and follow-ups

**Carried in:**
- T-30 → PR 1.
- T-31 → PR 2, if the owner says yes to Q2.
- ER-117 (the look back's reads) → PRs 1, 2 and 4.
- ER-109's token half → PRs 2–7. Its other half is a run bug, not a tool,
  and stays open as its own issue: Secular Compounder's Dec 9 run was marked
  COMPLETE with AAPL, MA, NDAQ and TRV unanswered.
- ER-102 → PR 7.
- ER-90 → PR 7.
- ER-92 → PR 6.

**Kept apart, and why:**
- **ER-89** (the stock against its industry on the day) is a trigger
  measure, built on its own. Once it exists, the row's price line can show
  the same number through the same catalog entry.
- **ER-91** (one source for statements) comes first:
  `get_stock_data`'s reported quarters, with cash, debt and shares, follow
  its answer.
- **Headlines on the trading runs:** the Market Reviewer's notes already
  reach each stock's Activity, and a second copy costs tokens on every run.
  Revisit after the scored round.
- **The Writer's second "tailor triggers" call** (about 20k re-sent) is a
  change to the Writer's flow, for the Writer's own review.
- **`StreetConsensus`'s fill-on-read** is a cache fill through its store's
  own function, and the daily job covers only the book, so a Writer on a
  new stock needs it.
- **`write_note`'s three stores:** whether a chat note is a review is a
  question for the chat's review.
- **Status changes through `saveThesis`:** `stop_watching`, `watch_again`
  and `update_thesis` rely on it. Only ER-92 moves.
- **`read_knowledge_library`** costs 250 tokens a run and is harmless.
- **The Market Reviewer's cases:** a cut saves 1% and risks ER-108's
  just-merged training.
- **`NEW_STOCKS_A_RUN`, the five-search budget and the other caps** in
  `portfolio-manager/limits.ts` are, like Q2, the owner's to keep or delete.
  They are listed on the tracker after Q2's answer.

**Follow-ups:**
- The analyst builder's instructions live in TypeScript in `modes.ts`, with
  "MUST". They belong in an `.md`.
- A trigger run's message says "which the owner wrote" for an inherited
  rule.
- The conviction note goes stale after a review that changes the verdict.

---

## 12. What the adversarial review changed

A fresh session reviewed the first draft against the reports and the code.
What changed:
- **The playbook cards are out.** They broke PRINCIPLES §4 and the owner's
  Dec 9 call.
- **PR 0 is new.** The harness gave one turn with tools never run, so it
  couldn't see a fetch-then-decide failure. The cases the plan named also
  didn't exist.
- **`get_theses` stays on the trigger run.**
- **The numbers are re-based on tonight's code.** Live runs only, with Writer
  runs sent by hand left out; named reads at full; output in the dollars;
  no cut counted for `get_stock_data` replies. The draft's 25% and 37%
  became 19%, and the batching ceiling was added.
- **The owner's questions gate their steps.** `set_conviction` is kept.
- **The write-path PR is narrower and scored:** no change to
  `StreetConsensus`, `write_note` or `saveThesis`.
- **The conviction note's first sentence stays on the card.**
- **The briefs are corrected:**
  - `forModel`, not `toModelOutput`;
  - the pointers that must change;
  - the model's statuses;
  - `get_stock_data`'s default depth;
  - the S&P helper built from `pick-grades.ts`.
- **The Market Reviewer's cut is dropped.**
- **The first-request range is 17–49k** over Dec 1–9.
