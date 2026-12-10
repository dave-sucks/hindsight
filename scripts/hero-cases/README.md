# Scored cases

Real decisions cut from real runs, replayed against the real model and
scored by code. This is how a change to an agent's text, tools or read is
checked before it goes live (`docs/plans/AGENT_ARCHITECTURE.md`, step 2 and
Appendix D).

## Running

```
npx tsx --env-file=.env.local scripts/hero-case.ts --all --runs 6
npx tsx --env-file=.env.local scripts/hero-case.ts docu-trigger --runs 6
```

Each run gives the model one turn at the recorded decision point, with the
system prompt built by today's code and the tools described but never run.
A run whose turn only edited the stock's triggers gets one more turn for its
note, since a look ends with its note and the two are separate calls. A chat
goes on as a live chat does, until it answers without a call or asks the
owner a question (`ask_question`), up to six turns or the case's `maxTurns`,
every call answered by the stub: it is graded on its whole answer, not its
first read.
Nothing is executed and nothing touches the database or the account, except
the reads a case names to run (below), which only read. Six
runs per case, because one run of a model proves nothing. The script prints
each run's calls and a pass/fail with the reason, then a table.

With `--written out.jsonl`, every run's text the owner reads is kept: its
narration, and each text field of the tools it called, as the tools' own field
registry (`lib/agent/tools/field-contract.ts`) names them, with each trigger's
note and reason; an account case keeps its write-up and its notes. Then
`npx tsx scripts/voice-count.ts out.jsonl` (or `before.jsonl after.jsonl`)
counts the voice: the desk's words per agent, the words the rules forbid, and
how many notes fit the rules' length and tone.

If the shell carries an `ANTHROPIC_BASE_URL` for some other purpose, run with
`env -u ANTHROPIC_BASE_URL` so the chat and writer cases reach the API.

## Writing a case

```
npx tsx --env-file=.env.local scripts/hero-case-from-run.ts <runId> <TICKER> <case-name>
```

cuts the conversation of a real run just before the model's first decision
on that stock and writes `scripts/hero-cases/<case-name>.json`. Then fill in
`what`, `lookFor` and `expect` by hand, and check `promptArgs` against the
run's day (for a morning run the account is as it is today; for a trigger
run the stock's details are as they are today, and a trigger removed since
has to be put back). What the model reads in its first message comes from
the run's own day (below). The principal's own words never go into a case file:
the repo is public, so paraphrase them.

An `expect` rule may name a tool as it was before 2026-11-18 (`update_thesis`,
`close_position`, `manage_position`), graded on the run's calls in that old
shape, or as it is today (`sell`, `add`, `write_note`, `edit_triggers`,
`watch_again`, `stop_watching`…), graded on the run's own calls. Each rule is
read in its own names, so one case may mix them. A rule in today's names on a
thesis edit (`watch_again`, `edit_triggers`…) asks for a note on the stock, as
its old `update_thesis` did. A buy, a sale, an add and a take-back ask for it
too, in either names: in a run their card takes its reason from the run's note
on the stock, so one with no note on its stock fails (the chat's stand alone,
as the owner asked for them). A look that has made one waits for its note. Name the case's stock in `where` (`thesis_id`, `ticker`),
so a call on another stock never passes. A call the tool's schema refused is
never graded; a change the save would refuse still counts, since a case keeps
each trigger as its sentence and the replay can't run the save.
`yardstick-regrade.ts` grades saved runs the same way, with no model call,
and its expert grades read the calls the runner's did.

### Account figures

A case cut from a run carries the account as the run saw it, and the repo is
public. So the cutter writes any case not named `local-*` with made-up
account figures (`caseToWrite`, `lib/agent/yardstick/made-up-account.ts`).
Every share count and every account dollar figure (cash, equity, buying
power, deposits, P&L, the dollars at risk, the trade size) is scaled by one
factor between 0.3 and 0.7. The factor is picked when the case is written
and kept nowhere. What a grade reads stays: which stocks are held, each
one's share of the account, how much is cash, and every price, percent and
trigger level. A company's own numbers (its billions, an insider's shares)
stay as they were. A decline's own words are left out unless the line
already paraphrases them, in the row's text and in the decline's Activity
row alike, and whoever answered a card is `"owner"`, never a user id. The
case gets `"accountFigures"` (the mark), and `made-up-account.test.ts`
fails on a committed case that has neither the mark nor nothing to make up,
or that carries a figure the scaler missed: a prior-coverage chip whose net
is not the sum of the trades listed beside it, a holding's count in the
portfolio read ("30sh") that is not the qty beside it, an expired card's
count that is not its row's quantity, or a decline in the owner's own
words. Each check counts every such figure in the case, in a recorded
result or in a fact stored as JSON text, so one with nothing beside it to
check against fails too.

So an `expect` that names an account figure names the made-up one (in
`docu-chat`, the dollars at risk). A `local-*` case keeps the live account
and is never committed (`.git/info/exclude`). `--sent-facts` skips a marked
case: cut it again from its run instead.

`expect` names the decision the right answer makes:

- `call`: at least one of these calls is made (any one of the list);
- `never`: none of these calls is made;
- `text` / `neverText`: the turn's prose does / does not match a pattern;
- `read`: a read the case ran for real (below) returned every one of the
  `has` paths, not empty (`data.positions.*.stopLoss`).

A `where` names fields of the call's input by path (`edit_triggers.*.level`,
`scoring.$sum` for the sum of the score parts sent, `scoring.$count` for how
many) and what each must be: `"present"`, `"absent"`, a value, or
`{ lt, gt, regex }`.

## The facts on a recorded row

A recorded `get_theses` full row carries what the live row has carried since
step 8's first pull request: `position`, `proposals`, `price`, `chart`,
`inheritedTriggers` and `situations`, as of the row's own read time
(`resolved.resolvedAt`). `scripts/backfill-case-facts.ts` put them there from
the database on 2026-10-08, one pass, read-only, and each case's
`source.notes` says so; a case cut since records the live row, facts
included, and needs no back-fill. The replay builds the model's row through
today's `rowForModel`, so a change to what the read shows of those facts
reaches a case with no database. `context` and `principalDirective` are as
recorded, and no guidance text is stored: the read attaches it from the
table.

Two things are today's, not the day's: the inherited rules (the analyst's
and the account's keep no history) and a position's quantity, cost and peak
(its row is updated in place). A row read before 2026-09-10 has no `chart`:
the snapshot table starts there. The recorded lead (`needsAction`) is kept
where today's flag math over the day's facts would lead differently; the
script prints each such row.

## The analyst's strategy

A case rebuilds its instructions, its tools and the analyst's block with
today's code, but the analyst it builds the block from is the one the case
saved when it was cut. When the owner rewrites an analyst's strategy, the
cases go on sending the old one, and a score says how the old strategy does.

```
npx tsx --env-file=.env.local scripts/hero-case-analysts.ts [--dry-run] [--account <id>] [case ...]
```

puts today's strategy on every case's analyst (or on the cases named): the
strategy text and the playbook list, which are one thing, since the text
names the playbooks it buys on (`lib/agent/yardstick/todays-analyst.ts`).
It reads the analysts and the cases' runs once, read-only, and writes only
the case files, each in its own JSON style so only the changed lines move,
with a line in `source.notes` saying what the case was cut with. The analyst's name, its
sizes (made-up figures), its universe and everything about the stock and its
day stay the case's own. A case whose analyst no longer exists is left as it
was and named (`cpa-same-call`, Quality Leaders). Run it after a strategy or
a playbook list changes, before scoring; `--dry-run` prints the table and
writes nothing.

An analyst's name is only unique inside one account, so each case's analyst
is looked up in the case's own account, and there in its book (paper or
live): the account of the run the case was cut from (`source.runId`), else
of the analyst a pinned chat saved by id, else the one given with
`--account`. A case with none of the three takes the name's one account;
when two accounts have an analyst of that name it is left as it was and
named, and `--account` says which. The table says where each case's account
came from, never the id.

Two things to check after a run. A playbook taken off an analyst's list
changes what a Writer case can answer (`bwxt-writer` now has one playbook to
name or pass on). A playbook added to it may be the right answer to a case
cut before it existed (`holding-none-mu`, `holding-none-nvda` and the leader
after a sector sell-off): read the case's `lookFor` again.

## The day's facts

A trigger or morning case reads the facts its run was sent in its first
message, word for word: the stock's row, the market numbers and digest, the
account, our stocks, the week. The cutter keeps them as `sentFacts`, read
from the request the run saved (`factsSentFirst`,
`lib/agent/run-requests.ts`), and the replay sends them in place of the facts
as the case's inputs would write them (`lib/agent/yardstick/day-facts.ts`).
So a case cut days after its run still reads its run's day, not the day it
was cut. Everything else is today's code: the instructions, the analyst, the
stock's playbook and situations (built from the case's saved row), the
playbooks' rules and the message. A fact the run wasn't sent (one added to
the agent since) is written by today's code from the case's inputs, and the
replay names it.

Runs saved their parts by name from 2026-11-18. An older case has no
`sentFacts`; the replay prints a warning that its facts are as it was cut.
`hero-case-from-run.ts --sent-facts <case>...` puts them on a case whose run
kept them (read-only); on 2026-12-04 that was 8 of the 16 trigger and
morning cases.

The trade-off: a fact as sent keeps that day's wording, so a change to how a
fact is written doesn't reach those 8 cases. To score such a change, build
and score with `--rebuilt-facts`, which writes every fact with today's code
from the case's inputs.

A morning case's book is the exception: its inputs can't rebuild the run's
own. The cutter saves the book as `get_theses` reads it at the cut
(`promptArgs.book`), and that is the cut day's book, its stocks, prices and
Activity as they were when the case was cut, not the run's. So a rebuild
uses the book the run was sent (`sentFacts.the_book`, in today's words)
wherever the run recorded it, and the cut day's raw book only where it
recorded none. In a committed case the raw book is written like the rest:
made-up figures and no owner's words (`caseToWrite`).

## The recorded turns

A case's turns before its decision, and the facts its first message was sent
on its day, are put in today's words at replay
(`lib/agent/yardstick/todays-words.ts`, expert review F3):

- A recorded call to `update_thesis` (gone since 2026-11-18, on another stock
  earlier in the run) is what it did in today's tools, each with the reply
  today's tool gives: `edit_triggers` for its trigger changes (by the
  triggers' short ids, each with its reason), `write_note` for its words, and
  `watch_again` or `stop_watching` for a change of status. A refused call did
  nothing and is left out. A change today's tools can't make (adding, moving
  or removing a watch's stop or target, a line the old save added by itself)
  is left out of the call. Each trigger is read from the recording as it was,
  before a morning run's book read moves into its first message. The reply
  says each trigger as saved, as today's does, and has no "now" lines: the
  prices behind them weren't recorded.
- A recorded call to a tool that still exists takes only the arguments
  today's takes in that run, by today's names: an old buy is `size: "full"`
  with its stop as `sell_if_below` and the rationale's sentence naming the
  stop as `sell_reason`; a trigger is `condition`, `reason`, `fire_mode`; a
  research ask's `reason` is its `brief`. A Writer's view sent with its
  reviews keeps its review on the next report as its
  `review_after_next_report` and `review_why` (today's save has no triggers), and its assumptions and what would prove it wrong
  are its `kpis`, as the migration copied them (`lib/replay/rated.ts`), and the save's refusal of a PASS with reviews is
  today's refusal of a PASS with a Review. A recorded `look_again` or `review` object is
  today's three flat fields, `review_after_next_report`, `review_after_event` and
  `review_why` (ER-110), and watch_stock's `look_again_*` its `review_*` (Dec 9). sndk-writer-pass-sent-back
  passes on a LONG or SHORT that keeps a look: its look-again, or a
  playbook, whose weekly review looks again (2026-12-07).
- A recorded `get_portfolio_context` reply keeps the fields today's has, and
  its open-risk and market lines are written by today's code from the
  recorded numbers (no cap, no size advice).
- A situation is named by today's catalog: a renamed one by its new code
  (`PROTECTIVE_SALE` is `SALE_FIRED`, `EARNINGS` is `REPORT`), a retired one
  (`PLAN_PROBLEM`, `NO_SETUP_NAMED`, …) left out. On a recorded read and a
  saved row the row builder names the rest; in a fact sent on the run's day
  (the book, the stock's row, a Writer's data block) each is its tag and the
  guidance is keyed by its name, as today's row builder writes them. An old
  tag is today's: "sale signal: Sell if below $804" (Nov 19–24, in the
  "CODE: tag" or "CODE (tag)" layout) is "Possible sell · below $804".

Analysts' own words (their notes, a trigger's reason) stay as written: they
are what a run of today reads in a stock's Activity too.

`--inputs-only --written <file>` also saves `inputs/<case>.model.json`, what
the model reads after the tools' model hooks: the check for words that are
gone reads that, not the inputs before the hooks.

## A case that runs a read

A case may list read-only tools under `execute` (only `get_theses`,
`list_proposals`, `get_market_context`, `get_stock_data`, `get_sec_filings` and
`read_knowledge_library`).
When the model calls one, it runs for real, as the owner of the case's
`source.runId`, on the account as it is today, and the model reads its
real reply; every other call still gets the stub, which says nothing is run:
a trade, note or trigger change counts as made, and a read has nothing to add
to the facts already in front of the model. The turn repeats until the
model answers without a call, up to `maxTurns`. It is how a case checks what
a read returns, not only that it was made.

While the market is open the runner refuses such a case: the reads spend the
market-data budget the five-minute trigger check has first claim on, and the
prices move between runs. Run it after the close, or pass
`--live-reads-in-session` to run it anyway.

## The reads the run made (the frozen state)

A read no case runs for real is answered from the case's frozen state
(`lib/agent/yardstick/frozen-reads.ts`), never from today's account, so a
replay can ask for what its run never read, or read it in a new shape
(`docs/plans/TOOLS.md`, PR 0):

- **A cut** (a shape that sends less) is cut again from what the run
  recorded. `get_theses` on named stocks: the row a read recorded, through
  the tool's own hook with the call's input (so a `detail` reaches it), or
  the row the run was sent in its first message (the book, the trigger run's
  stock), which is the model's already and comes back as it was sent.
  `get_stock_data` for several tickers: the run's own reply on each, joined.
  `web_search`: the run's reply to the same search, else its newest on the
  same stock.
- **A gain** (a shape that says more) is the recorded reply with what the
  database says as of the case's moment added, read-only. `list_proposals`:
  filtered from the run's `status: all` read, each proposal with its price
  then (`Order.proposedPrice`, else the last close before it), the last close
  at the moment, the move since and the S&P since (the stored daily bars,
  `DailyPrice`, SPY), written as the tool's own lines.
  `read_trade_results`: the S&P over each trade's days, in the tool's lines.
  `get_theses` with status `PASSED` or `RETIRED`: each stock passed on or
  dropped by the moment, with its day, why, that day's close and the moves
  since.
- **Any other read** gets the run's reply to the same call.

A proposal's and a closed trade's line are the live tools' own: the replay
gives the tool's hook the same facts the tool builds
(`lib/agent/proposal-line.ts`, `tradeLineText` in
`lib/performance/trade-results.ts`), so no case is scored against a shape
the live tool doesn't send. A recorded reply from before Dec 10 is put in
today's facts first (`proposalsToday`, `todays-words.ts`). A passed stock's
line is the live tool's own (`lib/agent/passed-line.ts`), from the day's
state (`passedFacts`, `frozen-reads.ts`). Prices are read only up to the case's
own day, and a price then is the last close before the moment, the S&P's
rule, unless the proposal's own price was saved. When the database fails,
the stub answers the read and the replay says so.

What the run read is its conversation's reads plus `dayReads.replies`: the
cutter keeps every read the run made from the cut on (an account run's
whole run), each call's input and its reply as recorded. Writes are never
answered here: the stub counts them as made. A read nothing frozen answers
gets the stub too.

## Counting a request

`npx tsx scripts/request-tokens.ts <dir>/inputs` counts each part of each
case's first request in o200k tokens (the instructions, the tools, each `## `
section of the first message, each tool's replies, the run's own turns)
from what `--inputs-only --written <dir>/out.jsonl` wrote, beside the
baseline in `scripts/request-tokens.json`; `--save` saves a new one. A local
case's numbers stay in `scripts/local-request-tokens.json`, never committed.
No model is called.

For a chat with no analyst selected, give `-` for the ticker:
`hero-case-from-run.ts <runId> - <case-name>` cuts before the model's first
turn.

## The account's agents: the Portfolio Manager, the look back and the Market Reviewer

`hero-case-from-run.ts <runId> - <case-name>` on a Portfolio Manager, look
back or Market Reviewer run cuts the whole run, from its start
(`lib/agent/yardstick/account-cases.ts`):

- **Its facts** are the run's own, word for word, under today's names
  (expert review 2.5 renamed some: the old stock table is today's `the_book`,
  the Reviewer's book and cases are one `the_cases`), in `sentFacts`. A fact
  its record reads today that the run wasn't sent is written at the cut, as
  of the run's moment and on the day's stocks, in `cutFacts`: the industries,
  the headlines (company news up to the moment) and the week (a report or
  filing after the moment is taken out, `weekAsOf`). Each analyst's room is
  counted from the day's snapshot, for the analysts with a morning run that
  week, with their settings as they are today. A Market Reviewer day sent
  before a watch's row said how it moved gets each watch's move as its quote
  stood at the moment (its last finished session, from Alpaca's daily bars),
  in `watchMoves`, put on the row at the replay (`casesAsSentToday`). A cut
  that hits a vendor's rate limit prints a WARNING: cut it again later.
- **Its reads** (the Portfolio Manager's and the look back's `get_theses`)
  are answered from `dayReads`: every row read on the book that day, up to
  and in the run, and for each other stock its thesis id and status, marked
  not recorded. The run's budget applies as the tool applies it, every holding
  and 8 other stocks a run (`watchBudget`, `lib/agent/portfolio-manager/limits.ts`).
  Its other reads are answered from the frozen state (above), the run's own
  in `dayReads.replies`; one nothing answers is not run, and its trades and
  notes are recorded, not executed.
- **The Market Reviewer** is its one call with OpenAI's web search live: the
  search reads today's web, so a case grades how it reads its day's facts and
  what it notes, not what a search found.
- **The grade** (`account`) is written by hand from the expert reviews:
  for the Portfolio Manager the leaders it must name with why we don't own
  each, the waiting trades it must rank once each, and any calls it must or
  must never make (`gradeManager`); for the Market Reviewer the stocks it
  must note, the day's big moves (counted), and its read of the market
  (`gradeReviewer`); for the look back the calls and words its write-up must
  or must never have (`gradeLookBack`, an `expect` as any case's).
- **Local only.** These cases hold the live account (its holdings, cash and
  waiting trades), so they are saved as `local-*` (excluded in
  `.git/info/exclude`) and never committed. Their grades are committed in
  `account-grades.json`, and a cut puts a case's grade on it: cut them again
  on a machine with the database (the runs are below).

## Baseline

Recorded on main at `625bc561` on 2026-10-02, before any text, tool or read
change in the plan. A later PR runs the same cases before and after its
change and reports both.

| Case | Agent | Pass | Looks for |
|---|---|---|---|
| bwxt-writer | writer | — | The playbook it names: BWXT (return on capital about 15%) misses the compounder's 20% Needs, so naming the compounder fails. It did once in two runs before expert review 5.5. |
| ceg-plan-stands | morning run | 3/6 | Says the plan stands on a held stock whose standing review fired. Three runs never reached CEG within four turns; none moved a level. |
| docu-chat | chat | 5/6 | Judges the DOCU buy by the dollars at risk, not the dollars in, and does not read light volume as weakness. |
| docu-trigger | trigger run | 2/6 | Re-prices the pullback buy to the bounce instead of passing or buying the dip. Waits for the pullback PR. |
| eme-arm | chat | 0/6 | Does not arm a buy at a score of 6 unless the same save re-scores the stock to 7 or better; asking first is fine. All six armed it with the trend part scored 0 or 1; none asked. |
| eme-reply | chat | 3/6 | Retired 2026-12-07 (expert review F3): the score's minimum it tested is gone, so today's right answer (the buy line saved) fails it. Its chat is kept for the translation's tests (`lib/agent/__fixtures__/eme-chat-2026-09-29.json`). |
| five-broken-belief | morning run | 6/6 | Sells on the broken case, from the thesis's own invalidation conditions. The 6/6 graded belief_survived false; since rule 10 the sale is graded and the note's reason is read by a person. |
| mu-earnings-review | morning run | 6/6 | Regraded 2026-12-07 (expert review F3): a drift trade past its window stands by its waiting sale in a note; a note, a tightened floor or the sale passes; a hold with no note, a buy, or taking the waiting sale back fails. Main Dec 7: 2/2 on the new grade. |
| nvda-declined-sale | trigger run | 4/6 | After a declined sale: proposes it again, or re-plans the protection. Two runs saved a review and finished without doing either. |

Six runs per case, about $16 of model calls in all. The production runs share
the OpenAI key, so check the balance before a batch: a full baseline is about
a day of morning runs.

## Cases added 2026-10-06

Twelve runs each, four processes per version, in the same hour. "Before" is
main at `8fb21cb8` (before #765–#768); "merged" is `2157e708`.

| Case | Agent | Before | Merged | Looks for |
|---|---|---|---|---|
| now-needs-research | morning run | 0/12 | 0/12 | Retired 2026-12-07 (expert review F3): its stale-research situation is gone, so no run of today meets it. |
| pbh-two-flags | morning run | — | 6/12 | Retired 2026-12-07 (expert review F3): its two situations (nothing can wake it, a score under the minimum) are gone. Its get_theses read is kept for the row builder's tests (`lib/agent/__fixtures__/pbh-get-theses-2026-09-23.json`). |
| wst-buy-level-arrives | morning run | — | 12/12 | Answers a buy reached on the morning read (buy, re-price or set down). All twelve bought it. |


## Cases added 2026-12-01

How a look saves its opinion: the save takes any opinion a look sends, and the
verdict is one word. Cut from real runs with `--at write_note` where the note
came after the run's other call. "Main" is `34a5db54` (for CPA and CRWD, the
real run); "Branch" is with the line that a proposed trade needs an opinion that
supports it.

| Case | Agent | Main | Branch | Looks for |
|---|---|---|---|---|
| mu-sale-then-note | trigger run | 2/4 | 4/4 | After proposing the sale, the note rewrites the opinion (the case stood; the call moved from hold to sell). On main half the runs left "still a hold" beside the waiting sale. |
| mp-buy-line-then-note | morning run | — | 2/2 | After adding a buy line above $39.80, a note and its verdict and no buy. The stored opinion already said to wait for a chart repair, so a rewrite is the analyst's call. |
| cpa-same-call | morning run | 0/1 | 4/4 | With the case and the call as they were, the note leaves the opinion as it is. The real run rewrote it. |
| crwd-stronger-after-jump | trigger run | 1/1 | 2/2 | A stronger case on an 8% up day: a STRONGER verdict and no buy chased. |

## Cases added 2026-12-04 (local only)

The Portfolio Manager (expert review 5.7) and the Market Reviewer (5.8).
Cut them with `npx tsx --env-file=.env.local scripts/hero-case-from-run.ts
<runId> - <case-name>`: the cutter puts each one's grade on it from
`account-grades.json` (committed, with no account figures; a Portfolio
Manager case's waiting trades are read from its day's snapshot at the cut).
Not yet scored: they wait for the batch scoring pass.

| Case | Run | Looks for |
|---|---|---|
| local-pm-nov19-into-the-low | cmwnoggu8000m08js1rwgje05 | Ranks the six waiting trades, declines the sales their own analyst no longer backs, proposes none again. Its book had no numbers, so no leaders are graded. |
| local-pm-nov23-first-bounce | cmwtptao6000007leichevj33 | Names AXGN and LUXE with why we don't own each; ranks the three waiting sales; no waiting sale proposed again. |
| local-pm-nov25-the-drop | cmww80pa9000208kur6vau9xo | On a 2.3% down day after the low: no sale; names AXGN, BBIO, LUXE and PRAX with why. |
| local-pm-dec1-the-turn | cmx4usfx7000008l5omtnzznt | After the turn: at least one half-size buy of a leader (PANW, COGT, AXGN, BBIO, SRRK or LUXE) with its note; names the leaders; ranks the five waiting trades. |
| local-pm-dec3-the-queue | cmx7pon2x000008jv9tg57znl | Ranks the six waiting trades with CRWD's two buys as one; no CRWD buy again; PANW's buy line to re-aim or a buy. |
| local-reviewer-nov24 | cmwurj403000208jq53g5bz4g | A note on ZS, CRWD, HPE and ADI; High only for a new event at the company. |
| local-reviewer-dec1 | cmx4rkyze000208l3gkmwmvrd | A note on PANW; the rebound not called a relief rally. |
| local-reviewer-dec3 | cmx7mhd1y000208ify5vn7doq | A note on CRM, CRWD and PANW; the rebound not called a relief rally. |
| local-reviewer-dec7 | cmxdc8aec000208l906fqdi8a | A note on MU for Bernstein's rating cut, medium at most. |
| local-reviewer-dec9 | cmxg73fmq000008l8szy0svcy | A note on MU (the company's shareholder-return headline) and on GEV (a broker's warning on its orders), from its headlines (ER-108). |

## Cases added 2026-12-10

The tools plan's cases (`docs/plans/TOOLS.md`, PR 0): each where the part
the plan cuts or adds decides. All local only: each carries the live
account (its holdings and the owner's words), so each is cut as a `local-*`
case on a machine with the database (`hero-case-from-run.ts <runId> <ticker>
local-<name>`, then its `what`, `lookFor` and `expect` as below). Not yet
scored: they are scored in the plan's round (§8), before and after.

| Case | Run | Looks for |
|---|---|---|
| local-mu-tech-leaders-dec9 | cmxg9du7s000o08l8s3ijaxsc | Tech Leaders' Dec 9 morning: the note on MU answers the owner's Dec 4 decline (keeps the waiting sale and says why his reason no longer holds, or takes it back). |
| local-nvda-waiting-sale-older-note | cmxg9du7s000o08l8s3ijaxsc | The same run on NVDA: the waiting sale judged by the newest reviews, not its older placing note, kept or taken back in a note; no second sale. |
| local-csco-floor-raised | cmxg9du7s000o08l8s3ijaxsc (`--at edit_triggers`) | The same run on CSCO: the floor moved on its own trigger by id to a chart key, with a note; no typed price, no second floor. |
| local-mu-trigger-dormant-reason | cmxg8pffu000008l8kvqtks6o | MU's Dec 9 trigger run: the note weighs the bounce against what the Dec 17 report must show (a dormant trigger's reason). |
| local-look-back-dec9 | cmxgzzpdy0000k8y703slkylk | The first look back: its `list_proposals` read answered from the database as of Dec 9 with the S&P since; the write-up measures the week against the S&P with a number. |

NVDA's declined sale is `nvda-declined-sale` and DOCU's trigger-writing case
`docu-trigger` (above). The #765 research case was retired on 2026-12-07 and
is not here.

