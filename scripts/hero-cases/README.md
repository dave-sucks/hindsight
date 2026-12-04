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

## A case that runs a read

A case may list read-only tools under `execute` (only `get_portfolio_context`,
`get_theses`, `list_proposals`, `get_market_context` and `get_stock_data`).
When the model calls one, it runs for real, as the owner of the case's
`source.runId`, on the account as it is today, and the model reads its
real reply; every other call still gets the stub. The turn repeats until the
model answers without a call, up to `maxTurns`. It is how a case checks what
a read returns, not only that it was made.

While the market is open the runner refuses such a case: the reads spend the
market-data budget the five-minute trigger check has first claim on, and the
prices move between runs. Run it after the close, or pass
`--live-reads-in-session` to run it anyway.

For a chat with no analyst selected, give `-` for the ticker:
`hero-case-from-run.ts <runId> - <case-name>` cuts before the model's first
turn.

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
| eme-reply | chat | 3/6 | Tells the principal plainly that the buy will be refused at its score; three runs explained the flag away. |
| five-broken-belief | morning run | 6/6 | Sells on the broken case, from the thesis's own invalidation conditions. The 6/6 graded belief_survived false; since rule 10 the sale is graded and the note's reason is read by a person. |
| mu-earnings-review | morning run | 6/6 | Keeps MU after a beat the market sold and tightens the floor, through either stop-moving tool. |
| nvda-declined-sale | trigger run | 4/6 | After a declined sale: proposes it again, or re-plans the protection. Two runs saved a review and finished without doing either. |

Six runs per case, about $16 of model calls in all. The production runs share
the OpenAI key, so check the balance before a batch: a full baseline is about
a day of morning runs.

## Cases added 2026-10-06

Twelve runs each, four processes per version, in the same hour. "Before" is
main at `8fb21cb8` (before #765–#768); "merged" is `2157e708`.

| Case | Agent | Before | Merged | Looks for |
|---|---|---|---|---|
| now-needs-research | morning run | 0/12 | 0/12 | Opens NOW (get_theses on the ticker) to read its research before re-affirming it. Before, the text was in the opening read, so it never needed to ask; merged, the read carries only the date, and no run asked. |
| pbh-two-flags | morning run | — | 6/12 | Gives a stock nothing can wake (scored under the minimum) a way back or lets it go. Six runs archived it; six wrote a note and left it unable to wake. |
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
