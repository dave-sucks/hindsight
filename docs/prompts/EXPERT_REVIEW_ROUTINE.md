# The Expert Review routine

The expert review never ends. Every trading day one session checks the whole day. Each weekday a deep review takes one area: it reads a week of real runs, as an expert trader and an agent architect would. Each review also checks whether last week's fixes in its area did what they promised.

Start a review with `/review <area>`. The areas are below. The schedule runs them on its own.

## The rules, for every review

- **Read-only.** SELECT only, on the production database (Supabase project `zomxxtqiszpkqrjrqqat`, through the Supabase MCP). Write nothing in the repo. No paid model runs. No local jest or tsc: this is a 16 GB Mac.
- **You never build.** You find, rank and write things down. A build session fixes what is approved.
- **Runs first, code second.** Start from what the agent was really sent and what it really did. Open the code only to explain what a run shows.
- **The standard first.** Before judging a part, say what an expert trader in that style would do, and how a well-built agent would do it (Claude Code is the model: one loop, a few clear tools, instructions that teach). Then compare. `docs/PRINCIPLES.md` is the standard; read §1, §3, §6 and §8 before your first review.
- **Every fix names its layer:** training, context, a tool, or an owner's setting (CLAUDE.md, "How every decision is made"). Never a code rule that overrules an agent, never an "only when", never a new field or concept without a from-scratch case for it.
- **Numbers, not adjectives.** Calls a run, tokens a run, the share cached, dollars where the provider's price is known, the count of runs behind each claim.
- **Plain English.** Short sentences. Today / Should be / Why. Name agents by what they do, never by a code name.
- **The repo is public.** No account balances or the owner's own words in anything committed.

## Reading what happened

Times are stored in UTC without a zone. Format them in SQL: `to_char(("startedAt" at time zone 'UTC') at time zone 'America/New_York', 'Mon DD HH24:MI')`.

- **A run:** `ResearchRun`: its `mode`, `status`, `endReason`, `endNote`, and its `agentConfigId` (the analyst).
  - Modes: `INTRADAY_TACTICAL` (trigger runs), `MORNING_PLAN`, `THESIS_WRITER` (the Writer and the holding refresh), `MARKET_REVIEWER`, `PORTFOLIO_MANAGER`, `PORTFOLIO_DIGEST`, `LOOK_BACK`, `DISCOVERY`, `PRINCIPAL_CHAT`.
  - Child runs hang off `parentRunId`.
- **What it cost:** `parameters->'tokenUsage'` holds `input`, `cachedInput`, `output` and `requests`, plus `steps`, one entry for each request to the model, in order. These have been saved for every agent since Dec 10.
- **What it was sent:** `RunMessage` with role `request` is exactly what the model got. Role `thread` holds its tool calls as parsed; a connected app's day (`app-…`) has a `thread-added` row for each call instead. Read the call, not the audit lines.
- **What it said along the way:** `RunEvent`.
- **What it traded:** `Order`.
  - `status`: AWAITING_APPROVAL, FILLED, EXPIRED, CANCELLED…
  - `intent`: OPEN, ADD, PARTIAL_CLOSE, CLOSE.
  - `rationale`, `triggerIds`, `firedLine`, `proposedPrice`, `floor`, `expectation`.
  - `Position` is the holding. `Thesis` is the stock's case, with its status and triggers.
- **A stock's history:** its Activity is one list (`lib/thesis/activity-feed.ts`). Read it the way the agents do.
- **The live price** at any point is in `DailyPrice` for closes. Don't trust a price you remember.
- **The agent itself:** its record and its `.md` in `lib/agent/engine/agents/`; its model, steps and tools in `lib/agent/modes.ts`; its guide page in `docs/guide/agents/`.

Cost per agent for a period (copy it and change the dates):

```sql
select mode,
  count(*) runs,
  round(avg((parameters->'tokenUsage'->>'requests')::numeric),1) requests_a_run,
  round(avg((parameters->'tokenUsage'->>'input')::numeric)) input_a_run,
  round(100*sum((parameters->'tokenUsage'->>'cachedInput')::numeric)/nullif(sum((parameters->'tokenUsage'->>'input')::numeric),0)) pct_cached,
  round(avg((parameters->'tokenUsage'->>'output')::numeric)) output_a_run
from "ResearchRun"
where "startedAt" >= '2026-12-07' and "startedAt" < '2026-12-12'
group by mode order by runs desc;
```

## Where it goes

Everything goes on the Expert Review tracker: https://claude.ai/artifact/DCARFDptxkCwyBhwDLhNbm. The db slug is `62bca642-6ffe-4114-8ae9-1476aff7dd44`, the collection is `issues`, and ids are `ER-n`. Write with `db_write`; an update needs `ifVersion` from your read.

- **The report:** one issue in project `p-reviews`. Title: "<Area> review, <date>". Status `done`. Its body has:
  - what you read: runs, dates, counts;
  - what's good, in one line each;
  - the findings, ranked;
  - what last week's fixes did;
  - the cost table.
- **Each finding:** its own issue, in the project it belongs to (`p-reviews` if none fits). It has a title that says the action, and Today / Should be / Why. It names its layer, the numbers it moves, and the runs that show it. Before adding one, search the open issues: if one already covers it, add your evidence to that one instead.
- **Who decides:**
  - The owner decides his settings, money, sizing and floors, anything he would notice in how the app trades or reads, and merges. Assign those `dave`.
  - Everything else, assign `claude`: the lead approves it.
- **When you're done:** message the lead session if one is running.

## Closing the loop

Every deep review starts here. Find the issues marked `done` in the last 14 days that touch your area: search titles and bodies for the agent, tool or fact. For each one:

1. **Did the runs since show the promised change?** Use the same numbers the fix gave (before → after).
2. **If not:** reopen it with the evidence. A fix that didn't work is the most important finding a review can make.

Then check for open issues assigned `claude` that are due today or earlier and ask for a reading of runs or cost in your area. Do them in this review, and close each one with its answer.

## The areas

### daily: the whole day (every trading day, after 5 PM ET)

A quick check, not a deep one. About 15 minutes.

1. **The invariants.** Work through `docs/prompts/RUN_REVIEW_INVARIANTS.md`:
   - every scheduled run happened, finished and wrote something;
   - no save failed;
   - what fired fired the right way;
   - orders and proposals agree with positions.
2. **Today's cost per agent** against the same weekday last week. Flag any agent up more than 25% in requests or input tokens a run.
3. **Every trade and every proposal today:** what it was, why it was proposed or approved, and whether an expert in that analyst's style would have done it.
4. **Anything a person would call odd:** a note that repeats itself, a run that ends with work left, a price that's wrong, an agent that says it can't see something it should.

Report only what's wrong or changed. A quiet day is a three-line report.

### trigger-runs: Monday, the last week of trigger runs

The agent that wakes when a stock's trigger fires.
- **Every fire:** did it wake for a real reason, and was the decision what an expert would have made with those facts?
- **What it was sent:** the stock's row, the fire, the book. Was anything missing that the decision needed? Was anything sent it never used?
- **Calls and tokens a run:** why did any run take more than three requests?
- **Repeat wakes** on the same stock, and whether each one added anything.

### morning: Tuesday, the analysts' morning runs and discovery

The 10:00 runs and Sunday's discovery.
- **Each analyst's run against its own strategy:** did it look at what it should, in the order an expert would? Did every stock in a situation get an answer?
- **New ideas:** would a trader in that style buy them, and what did they do after?
- **Passes and stops:** what happened to each stock since.
- **Discovery:** what it found, what it missed on the whole market (`ScreenRow`), and what reached the analysts.
- `docs/prompts/REVIEW_ANALYSTS.md` and `docs/prompts/REVIEW_DISCOVERY_RUN.md` hold the older checklists; use what still fits.

### writer: Wednesday, the Writer and the holding refresh

The agent that writes and rewrites a stock's case and its triggers.
- **Requests a thesis, and why each extra one happened:** a hand-back, a second submit, the separate trigger call.
- **What was re-sent** that the model already had.
- **Thesis quality, as an analyst would judge it:** is the belief one clear claim? Are the KPIs things the company reports, with a reading for right and wrong? Is the catalyst dated? Do the triggers match the playbook and the levels on the chart?
- **What the saved case did next:** what the trigger runs and the owner did with it.

### managers: Thursday, the Portfolio Manager, the Market Reviewer and the look back

The agents that look across the whole book.
- **Market Reviewer:** did its morning digest catch what moved our stocks? Did it open the stocks a headline touched? Were its notes new, or repeats?
- **Portfolio Manager:** were its calls on concentration, cash and which stock to send where what a PM would make? Did it read every holding and watch?
- **Look back:** did its lessons match what really happened to the trades it graded? Did its suggested chats reach the owner as buttons?

### trades: Friday, every trade and pass, and what happened since

The outcome review: did the system trade well?
- **Every buy, add, trim and sale in the last two weeks,** and every card that expired unanswered: price then, price now, the S&P over the same days, and the floor.
- **For each, would an expert in that style have done it?** If not, what was the agent missing: facts (context) or a way of thinking (training)?
- **Passes and stops from the last month:** what the stock did since.
- **The book as a whole:** concentration, cash, how much of it rests on one bet.

### shape-cost: Saturday, what every agent is sent, the tools, the playbooks, and the week's cost

The architecture review.
- **For each agent, its first request:** each fact, its size in tokens, and whether the agent used it. Is any fact said twice, or a stock written in more than one shape? (Every stock should come from `lib/agent/row-for-model.ts`.)
- **For each tool:** how often it was called, how often it failed or refused, how big its reply was, and whether its reply repeats what the agent already had.
- **Playbooks:** which stocks each one holds, whether its triggers fired and what came of it, and any playbook nothing used.
- **The week's cost per agent** against the week before (the query above), with the cause of every large change.
