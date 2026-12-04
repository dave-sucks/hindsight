# The Performance page, rebuilt from its metrics

Status: the owner said yes on 2026-12-04. Built in the four PRs at the end; this file is deleted with the last one.

## Why

`/performance` grew one table at a time: Agent work alone has about 15 sections (By action, By fire mode, By measure, By level, By situation, What each fire led to, The worst re-firers, Per stock…). Each answers one narrow question in its own format, so nothing can be compared and the page can't be scanned.

## The standard this follows

- **Agent monitoring** (LangSmith's dashboards, Langfuse's custom dashboards): a small set of fixed measures (run count, error rate, latency, tokens and cost) and one chart you re-slice with a *group by* and filters, in place of a chart per question. Runs are judged mechanically (finished or failed, with a reason); a failed run links to its trace.
- **Trading journals** (TradeZella's reports by tag or strategy, Tradervue): net P&L, win rate, average win and loss, profit factor, expectancy, R, hold time, all shown for the whole book and then re-grouped by setup.

So: three questions, a few measures each, one group-by per view.

## The three tabs, and the measures behind each

Shared across tabs: the analyst filter. Each tab keeps its own date range.

### 1. Trading: is the trading making money, and where does it come from?

| Question | Measure | Where it comes from |
|---|---|---|
| Is the account up? | Account value less the money put in | The portfolio snapshot (`lib/portfolio/load-snapshot.ts`), the same number as the Dashboard |
| Did closed trades make money? | Realized P&L, and its running total by close date | `Position` (closed), `realizedPnl` |
| How often are we right? | Win rate | `Position` cost and close price |
| Are wins bigger than losses? | Average win, average loss | same |
| What is one trade worth? | Expectancy: average dollars per closed trade, and average R | `realizedPnl`; R needs the floor the buy opened with (`Position.initialStop`) |
| Dollars won per dollar lost | Profit factor | same |
| How long is money tied up? | Days held | `openedAt`, `closedAt` |
| Do we give gains back? | Best gain while held, less the result | `Position.peakPrice` |

Views:
1. Six figures across the top.
2. **Realized P&L over time** (one chart).
3. **Each trade's result** (one chart: how many trades closed in each band).
4. **Results by…** one table with a group-by: Analyst, Playbook, How it ended, Month. Columns: trades, win rate, average win, average loss, expectancy, R, realized, days held, gave back. Replaces By analyst, By setup and How trades ended.
5. **Closed trades**: the list, sliced All / Won / Lost.

Dropped: the "Best gain vs where it closed" chart (its numbers are columns in the list and in Results by).

### 2. Agent work: what did the agents look at, and what came of it?

Three things are counted, each one row of data:
- a **trigger fire** (a trigger became true on a stock);
- a **look** (an agent run considered a stock: a stock on a morning run's list, or a trigger run);
- a **proposal** (a trade put in front of the owner).

| Question | Measure | Where it comes from |
|---|---|---|
| How much was considered, today and over the range? | Looks, fires, proposals: per day or week | `ResearchRun`, `ThesisUpdate` (TRIGGER_FIRED), `Order` |
| Of what kind? | The same counts split by a group you pick | a fire's action, On fire, what it measures, its level; a look's situation |
| What does a fire lead to? | Fires → an agent looked → proposal → approved → filled; and expired, declined, withdrawn, waiting | the fire's run, the `Order` it made and how that ended |
| Which triggers and stocks are busiest? | Fires, days fired, looks, proposals, expired: per trigger and per stock | same |

Views:
1. Five figures across the top, each with today's count under it.
2. **Activity over time**: one stacked chart. Count: Trigger fires / Stocks looked at / Proposals. Group by: Action (Review, Sell, Trim, Buy, Add), On fire (Auto, Send to Agent, Flag for Review), What it measures, Level (stock, analyst, account), Situation, Analyst. By day or by week. Under it, the same groups as a table with what each led to. Replaces Fires per day, By action, By fire mode, By measure, By level, By category, By situation and What each fire led to.
3. **From fire to fill**: one funnel for the filters in force.
4. **Most active**: one table, sliced Stocks / Triggers. Replaces Per stock, Proposals by stock and the list part of The worst re-firers.

Filters: analyst, stock, date range (7, 30, 90 days).

### 3. Health: is the machinery working?

| Question | Measure | Where it comes from |
|---|---|---|
| Do runs finish? | Share of runs completed; failed runs by reason | `ResearchRun.status`, `endReason`, `endNote` |
| Are runs near their limits? | Run time (typical and slowest), steps against the step limit | `startedAt`, `completedAt`; `parameters.tokenUsage.requests`; `MODES` |
| What do runs use? | Tokens per run | `parameters.tokenUsage` |
| Are tools refusing or breaking? | Refusals and tool errors, by tool and reason; answered later or still open | `GateRejection` |
| Was listed work answered? | Stocks a morning run listed and wrote nothing on, by how the run ended | the run's saved first read, `ThesisUpdate`, the run's ending |
| Are triggers noisy? | Triggers that fired again on another day; two rules firing on one stock the same day | fires |
| Does the book match the broker? | The Alpaca check | the existing check, unchanged |

Views:
1. Six figures across the top.
2. **Runs**: one chart per day. Show: Runs / Run time / Steps / Tokens. Group by: How it ended, Run type, Analyst. Under it, one row per run type. Replaces Runs by type, Stocks touched per run, Agent Tool Usage and Recent runs.
3. **Failed runs**: the list, each with its reason, its one line, and a link to the run.
4. **Refusals and tool errors**: one table, grouped by Tool, Reason or Run type.
5. **Work that wasn't handled**: one table, sliced Listed and not answered / Triggers firing again / Two rules, same day. Replaces Listed, nothing written; The worst re-firers; Same-day duplicate fires.
6. The Alpaca check, as it is.

Not in this build: dollars per run (needs a price list per model, kept somewhere it stays true); calls per tool for every run type (only morning runs save them today).

## The data

Today each tab has its own endpoint and refetches everything on every filter click: eight queries for Agent work, one of which reopens every morning run's whole saved conversation (11 MB for 30 days; 0.3 s for 30 days, 1.7 s for 90, in the database alone). Every section then has its own hand-written counting code.

New: one loader (`lib/performance/facts.ts`) returns plain rows, once per date range: one row per run, fire, look, proposal, refusal and closed trade, each carrying everything it can be grouped by. One small pure module (`lib/performance/slice.ts`) filters, groups and buckets them in the browser, so a filter or group-by click fetches nothing. The outcome rules (what a run did with a stock) and the trade arithmetic stay where they are, with their tests.

The saved-conversation read stays for now, run once per range. A follow-up can save each morning list as its own short row when the run reads it.

Measured on the owner's book (2026-12-04, from a laptop, the queries one after another): 7 days 0.7 s and 93 KB; 30 days 1.1 s and 430 KB; 90 days 1.7 s and 1.1 MB, before compression. One load serves both the Agent work and the Health tab.

## The PRs

1. **Data:** the facts loader, the slicer and their tests. No screen changes.
2. **The screen:** the page's frame and the Agent work tab on it; the old Agent work sections and their loader deleted.
3. **The screen:** the Health tab; the old System section, its panel and endpoint deleted.
4. **The screen:** the Trading tab; the old Trading tab and its loader deleted. The guide's two lines that point at "Agent work" updated in the PR that moves what they point to.
