# The Expert Review routine

The expert review never ends. Every trading day one session checks the day. Each weekday, and Saturday, a deep review takes one area and reads a week of real runs.

Every review asks one thing first:

**Which investment decision was wrong, late or never made, on which stock, at what price, and what would have made it better?**

Hindsight exists to grow the account faster than SPY's total return, after costs and realistic delays. More trades are not the goal. Research, watch, pass, wait, buy, add, hold, trim and sell can each be the right call, and so can doing nothing. Whether the app ran, what it cost and what a tool refused matter when they changed a decision. On their own they are upkeep, and upkeep comes last.

Start a review with `/review <area>`. The areas are below. The schedule runs them on its own.

## Before you start

Read `CLAUDE.md` ("How every decision is made" and "Standing instructions for product work") and `docs/PRINCIPLES.md` §1, §6 and §8. When the `investment-first` skill is on your list of skills, load it: it is the method in full.

Think as the person whose money it is, in the style of the analyst you are reading. Be as ready to say "this was right, leave it alone" as to find a fault.

## What every review does, in this order

### 1. Pick the decisions

Take the three to five decisions in your area that mattered most to the account. Choose by what was at stake: the money in it, or the move it caught or missed. Never choose by how odd a run looks.

- At least one is a decision **nobody made**: a stock that met its playbook's own test with no buy on it, a big move nobody looked into, a holding whose facts changed while its answer didn't. No run will show you this one. Look for it in the stocks (`Thesis`, `DailyPrice`, `TickerIndicators`, `ScreenRow`), then go to the runs.
- At least one is a decision you expect was **right**, a wait or a pass included. It is your control: the fix you propose must leave it unchanged.

### 2. Trace each one to the first step that broke

| Step | What to ask |
|---|---|
| **Found** | Could this analyst own the stock, and did it come up in time? What got the research instead? |
| **Seen** | What was public that day, and what was in the request the agent got? A fact it was sent and didn't use is a way of thinking, not missing context. |
| **Believed** | What did we think before, what changed, and how sure were we? Did the opinion say what the price already assumes, and what would prove it wrong? |
| **Priced and timed** | Was this price worth acting at? Did the playbook fit? Was there a trigger on the thing the agent said it was waiting for, and did the next look come before the chance was gone? |
| **Paid for** | Was it the best use of the money, against cash, the next best idea and the holding it would replace? |
| **Answered** | What did the analyst advise, what did the owner answer, and what filled? Keep the three apart. The owner's answer is his choice, never a finding; the analyst's reasoning is yours to judge. |

Follow a decision back as far as it goes, past the week if it started earlier. Stop at the first step that broke: fixing a later one changes nothing. Then give a verdict: **wrong**, **right**, or **can't tell**, with what is missing.

Judge it on what was known that day. Then say what the stock did since, against the S&P over the same days, both from that day's close. A rally since doesn't prove a pass was wrong, and a loss doesn't prove a buy was.

### 3. Ask whether the opinion did any work

For each decision: would the run have done the same with no opinion on the stock at all, on the price line alone? An opinion did work when the action, the size or the outlook came out different from what the trigger alone would have given, and the note says why. Count those across your area. An analyst who never changes its mind, and never acts on what it thinks, is a finding even when every run finished.

### 4. Say what an expert would have done

Name who works this way. Say what they would have looked at, the price or condition they would act at, and what would have changed their mind.

### 5. Propose the smallest change

Try these first, in this order: the instructions, a fact we already have that didn't reach the agent, when the next look comes, the playbook's words, its triggers. A new tool, feed, field or agent needs a case where each of those fails. When the right words were already in front of the agent, more words won't fix it: say so, and find what pulled it the other way.

Write the test with it: this case, where the decision should change, and your control, where it shouldn't.

### 6. Check last week's fixes by the decision

Find the issues marked `done` in the last 14 days that touch your area. For each, ask whether a decision came out differently on a real run since. Say the most that has been shown:
- **it arrived:** the agent was sent it, or the tool does it;
- **it changed a decision:** name the stock and the day;
- **it made money:** only with enough decisions to count, against the S&P.

Reopen one whose decision didn't change, however much its token count fell. One with no case yet stays as it is: say what would test it.

Then do any open issue assigned `claude` that asks for a reading in your area by today, and close it with its answer.

### 7. Upkeep, last and short

Look for what broke: a run that didn't happen or didn't finish, a save that failed, a wrong price or fact, a position and a thesis that disagree. File each of those. Everything else here is a line in the report and not an issue: tokens, repeat reads, a refused call, how long a note is. The exception is a cost big enough to fix for its own sake. Title it "Upkeep: …", and don't say it makes trades better.

## The rules

- **Read-only.** SELECT only, on the production database (Supabase project `zomxxtqiszpkqrjrqqat`, through the Supabase MCP). Write nothing in the repo. No paid model runs. No local jest or tsc: this is a 16 GB Mac.
- **You never build.** You find, rank and write things down. A build session fixes what is approved.
- **Never invent** a price, a consensus number, a cause, a run or a result. When something isn't there, say so.
- **Every fix names its layer:** training, context, a tool, or an owner's setting. Never a code rule that overrules an agent, never an "only when", never a new field or concept without a from-scratch case for it.
- **Few cases are few cases.** Say how many decisions are behind a claim. One stock is a story.
- **Plain English.** Short sentences. Name agents by what they do, never by a code name.
- **The repo is public.** No account balances or the owner's own words in anything committed.

## Reading what happened

Times are stored in UTC without a zone. Format them in SQL: `to_char(("startedAt" at time zone 'UTC') at time zone 'America/New_York', 'Mon DD HH24:MI')`.

- **A run:** `ResearchRun`: its `mode`, `status`, `endReason`, `endNote`, and its `agentConfigId` (the analyst).
  - Modes: `INTRADAY_TACTICAL` (trigger runs), `MORNING_PLAN`, `THESIS_WRITER` (the Writer and the holding refresh), `MARKET_REVIEWER`, `PORTFOLIO_MANAGER`, `PORTFOLIO_DIGEST`, `LOOK_BACK`, `DISCOVERY`, `PRINCIPAL_CHAT`.
  - Child runs hang off `parentRunId`.
- **What it cost:** `parameters->'tokenUsage'` holds `input`, `cachedInput`, `output` and `requests`, plus `steps`, one entry for each request to the model, in order. These have been saved for every agent since Dec 10.
- **What it was sent:** `RunMessage` with role `request` is exactly what the model got. Role `thread` holds its tool calls as parsed; a connected app's day (`app-…`) has a `thread-added` row for each call instead. Read the call, not the audit lines.
- **Every watch in one place:** the stock table inside a morning run's `request` has each one's price, chart numbers and distance to its triggers that day. Start there to find the decisions nobody made.
- **What it said along the way:** `RunEvent`.
- **What it traded:** `Order`.
  - `status`: AWAITING_APPROVAL, FILLED, EXPIRED, CANCELLED…
  - `intent`: OPEN, ADD, PARTIAL_CLOSE, CLOSE.
  - `rationale`, `triggerIds`, `firedLine`, `proposedPrice`, `floor`, `expectation`.
  - `Position` is the holding. `Thesis` is the stock's case, with its status and triggers.
- **A stock's history:** its Activity is one list (`lib/thesis/activity-feed.ts`). Read it the way the agents do.
- **The live price** at any point is in `DailyPrice` for closes. Don't trust a price you remember.
- **The whole market:** `ScreenRow` holds only the latest evening. For an earlier day, work from `DailyPrice`. `DailyPrice.date` and `RunMessage.content` are text: cast them.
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

**The report** is one issue in project `p-reviews`, status `done`, titled "<Area> review, <date>". Its body, in this order:
1. **The decision that mattered most,** of those with a verdict. Three lines anyone could repeat: the stock, the price, what we did, what we should have done, or that we were right.
2. **The decisions.** One line each: stock, day, price, what the analyst did, what an expert would have done, the first step that broke or "right", and the move since against the S&P.
3. **The area's own questions,** each answered in a line or two, with the stocks named.
4. **Did the opinion matter?** The count, and the best and worst example.
5. **What to change.** Three at most, the most at stake first. "Nothing" is a good answer.
6. **Last week's fixes,** by decision.
7. **Upkeep.** What broke, then the cost table on a deep review.

**Each finding** is its own issue, in the project it belongs to (`p-reviews` if none fits). Before adding one, search the open issues: if one already covers it, add your evidence there. The title says the decision that changes. The body opens with this line:

> When [event], [analyst] now [does this]. With [the change], it should [decide this], because [evidence]. Check it with [this case] and [the control].

Then its layer, the runs that show it, and what is still unproven.

**Who decides:**
- The owner decides his settings, money, sizing and floors, anything he would notice in how the app trades or reads, and merges. Assign those `dave`.
- Everything else, assign `claude`: the lead approves it.

**When you're done:** message the lead session if one is running.

## The areas

Each opens with the question it answers. Everything above applies to all of them.

### daily: the whole day (every trading day, after 5 PM ET)

**Did we make the right calls today, and what did we miss?** About 15 minutes.

1. **Every trade, proposal and trigger that fired today,** the ones that ended in "no change" too: was it the right call at that price?
2. **What nobody decided.** Our stocks that moved 5% or more (and twice the S&P), and any watch that met its playbook's own test today, whatever buy is saved on it: did anyone look, and did the look say what it means for the case?
3. **Trace one decision in full,** the one with the most at stake.
4. **Upkeep.** Run `docs/prompts/RUN_REVIEW_INVARIANTS.md` and report only what fails. Name an agent whose requests or input tokens a run are up more than 25% on the same weekday last week.

A quiet day is a three-line report. It still says what the right call was.

### trigger-runs: Monday, the last week of trigger runs

**When a stock reached a price we said mattered, was the call right at that price?**
- **Each fire:** what an expert would have done with those facts, and whether the run weighed the case or only the line.
- **The line itself:** did it sit where it should? One that fires after the move is over, or inside a normal day's noise, is a wrong line, however well the run answered it.
- **The fires that never came:** our stocks that did something an expert would act on, with no trigger there.
- **Trades not taken:** each buy or add that fired and was skipped, and whether the reason holds at that price.

### morning: Tuesday, the analysts' morning runs and discovery

**Did each analyst spend its attention on its best chances, and does it have a view on each?**
- **Its whole list, not only the stocks the run answered.** Put its playbooks' own tests, as their words state them, to every watch. Whether the buy saved on the stock is true is a different question: a stock can qualify with no buy on it, or with the wrong one. Which could be bought now? Does each have a buy on it, or an honest reason why not? Which should come off?
- **Its best idea:** if it could buy one stock today, which, and does the run know that?
- **What it changed its mind about** this week, on what evidence. If nothing, was that right?
- **Discovery:** the best stocks its style offered on the whole market (`ScreenRow`), the ones we never saw, and what got the research instead.
- **Passes and stops:** the reason at the time, and whether it still holds.

### writer: Wednesday, the Writer and the holding refresh

**Would you put money behind this thesis, and does it say at what price?**
- **The view:** is there a claim about what the market has wrong, and not only that the company is good? What does today's price already assume?
- **The evidence:** the two or three facts that decide it, the date the next one comes, and the reading that would prove the thesis wrong.
- **The action:** a good business at a bad price is a watch, with the price or event that would change that. Is there a trigger on each thing the opinion says it is waiting for?
- **The fit:** is this the right analyst and the right playbook for how this stock makes money?
- **What came of it:** did a later run use the thesis, or work from the price line alone?

### managers: Thursday, the Portfolio Manager, the Market Reviewer and the look back

**Is the money in our best ideas?**
- **The book:** how much rides on one bet, which holding you would not buy again today, what the cash is waiting for, and the best watch against the weakest holding.
- **Portfolio Manager:** did it make those choices and name what pays for a new buy? Was each approve or decline what a PM would say after reading the playbook?
- **Market Reviewer:** did it tell an analyst something that should change a decision, in time to use it? Which big move on our stocks went unexplained?
- **Look back and desk review:** did they find the real cause and whose call it was, and did anything change because of them?

### trades: Friday, every trade and pass, and what happened since

**Did our decisions beat holding the S&P?**
- **Every buy, add, trim and sale in the last two weeks,** and every proposal that ended unanswered: the price then, the price now, and the S&P over the same days.
- **Three separate results:** what the analyst advised, what the owner answered, what filled.
- **Passes, stops and trades not taken from the last month,** scored the same way. Most of what a desk loses is in buys never made and sales left late.
- **By analyst and by playbook:** how many decisions, made and lost, against the S&P. Say when there are too few to judge.
- **The worst loss and the best miss,** each traced in full.

### playbooks: Saturday, one analyst, its playbooks and what it reads

**Would a good trader in this style win with what we give this analyst?** One live analyst a week: the one whose last Saturday review is the oldest.
- **Its edge, in its own words:** what it believes the market gets wrong, who else trades that way, and when it stops working. Do its strategy and its playbooks say so?
- **Its playbooks on real stocks:** the three best and the three worst its style offered on the whole market in the last three months. Would our words and triggers have bought them, held them and sold them well? Use the closes and the screen table, no model runs.
- **What it reads before it decides:** for each fact, which decision does it change? What would an expert look at first that isn't there, or is buried?
- **Its instructions:** do they teach how to form an opinion and act on it, or how to fill in the app?
- **Upkeep:** the week's cost per agent against the week before, with the cause of any large change; a tool that fails often; a fact sent twice.
