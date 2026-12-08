# Discovery

**Find it before it's obvious.** Discovery looks for stocks an analyst doesn't cover yet, and sends the best to the Writer. It's a job [chat](chat.md) does when you ask; there is no separate Discovery run.

It's where a stock's life starts. It screens wide, scores fast and hands off. It never writes a stock's triggers and never buys.

```facts
Starts: In chat · when you ask
Saves: A pass or a watch
```

```chat
caption: Discovery for the PEAD Specialist, asked in chat.
user: Find drift names off this week's reports.
tools: Pulling reported earnings outside your coverage (+1 more)
- 41 companies reported in the last 3 days · 9 beat by 5% or more
- Screening for Post-earnings drift: 6 held their gap, 3 fit the analyst's universe
text: Three clear the rules. $CRWD (+6.8%) and $ADBE (+4.1%) beat, raised the year and held the gap on heavy volume. $NKE (−2.2%) beat but guided down, which is no drift. Sending the two to the Writer.
tools: Sending $CRWD to the Writer (+1 more)
- CRWD [watch]: With the Writer · its playbook's watch triggers come back with the thesis
- ADBE [watch]: With the Writer · its playbook's watch triggers come back with the thesis
- NKE: Passed: guidance went down. Recorded, so it isn't pitched again.
```

## What it does

Discovery fills an [analyst](../concepts/analysts.md)'s watchlist. It looks where new names show up (this week's earnings, today's movers, the analyst's playbook screens, dated catalysts), checks each one against the analyst's rules, and sends the few worth researching to [the Writer](writer.md).

Finding a stock and making the case for it are separate jobs. Discovery is wide and quick; the Writer is narrow and deep. Keeping them apart means every [thesis](../concepts/theses.md) on the book was researched the same way, whoever found the stock.

## When it runs

When you ask in [chat](chat.md). "Find drift names off this week's reports" is a discovery pass, best with an analyst selected so the search stays inside its universe.

There are also discovery agents that run on their own, on a schedule, for the analysts you have each one feed. Each has your switch in its sheet on the [Agents page](/how-it-works/agents): **Off** (the default), **Trial** or **On**. See [Discovery agents](#discovery-agents).

> Find drift names off this week's reports.
>
> Run the pullback screen and research what's left.
>
> Any FDA decisions in the next 60 days that fit?

## What it reads

<!-- asset: context chat -->

First, the analyst's brief: its strategy, universe, rules and record by playbook. A stock the analyst used to own, with a fresh catalyst, counts as a lead.

Then the places new names show up:

- **Playbook screens:** `run_screen` returns candidates for one playbook, with every reject and its reason.
- **Earnings:** `get_earnings_calendar`, who just reported (biggest beats first) or who reports soon.
- **Movers:** `get_market_movers`, today's gainers, losers and most active.
- **Catalysts and the web:** `get_catalyst_calendar` for dated FDA decisions; `web_search` to check a story.

Asked for the analyst's universe, these tools hide every stock it already watches or holds, so a pass never brings back names it covers.

## What it decides

It works in two passes. The first reads the whole pool and drops what plainly doesn't fit. The second checks the rest: `get_theses` confirms no other analyst already covers the stock, `get_stock_data` gives the price and the chart, and the web search the news.

For each stock that survives, the chat says in a sentence or two what is changing in the business and whether the chart gives a place to buy it. There is no score; the sentence is the judgment. Every stock ends one of four ways:

- **Research:** `dispatch_thesis_research` sends it to the Writer. Five per conversation at most, the clearest business reasons first.
- **Watch:** strong but not ready to price, or past the five. Saved with `watch_stock` as a watch with no view yet and its look-again, a price, the next report or an event's date, so "no room this week" never means "never." A watch with no wake-up at all is just a name on the list, waiting for you.
- **Pass:** researched and declined. Saved as Passed with what would change the verdict, so it isn't pitched again without a reason.
- **Skip:** dropped in the first pass. One line in the summary; nothing is saved.

## What happens next

The Writer researches each stock it was sent and puts it on the watchlist with its playbook's watch triggers: a buy and the line that ends the watch. From there the [trigger](../concepts/triggers.md) check watches the buy all day, [morning runs](morning-runs.md) review it, and a buy happens only when the trigger fires and a [trigger run](trigger-runs.md) agrees, with your [approval](../concepts/approvals.md) on the live account.

A watch sleeps until its wake-up comes true. It has no view yet, so it is in no [situation](../concepts/situations.md): code sends it to [the Writer](writer.md), which researches it and commits a view or passes.

The Writer runs it started land on their own; `wait_for_thesis_refresh` brings them back into the conversation.

## Discovery agents

The same job, written down as agents of its own: each one's job text, what it starts with, its tools and when it runs. They are one kind of agent: every discovery agent runs the same way, and a new one is only its record, its job text and its line in the schedule. Today there is one, Discovery, whose job text is a draft for you to rewrite.

Each one runs once for each analyst you have it feed, on its schedule, with that analyst's playbooks, universe and book. Your three settings for each, in its sheet on the Agents page (under When it runs), read the same way for every discovery agent:

- **Its switch.** **Off**: it doesn't run. **Trial**: it runs and saves each stock it would have sent as a pick, and sends nothing to research, so it costs one short run and no Writer's research; you see what it picks before you let it send. **On**: it sends its picks to the Writer. Every agent starts Off. A change takes effect from its next run.
- **The most stocks a run** (3 unless you change it, up to 10): the send tool refuses the next, and says how many it has sent.
- **The analysts it feeds:** one run for each that isn't paused. With none picked it doesn't run.

Every pick is saved, on Trial and On alike (the agent, the analyst, the stock, its brief, the switch it was picked under), and graded against the S&P, the way you decide whether an agent on Trial has earned On. Its sheet lists its picks under **Its picks**: the day, the stock (hover it for its brief), the analyst, Trial or On, and how it did held 5, 20 and 60 trading days: bought at the first open after the pick (a 9:00 AM pick buys that morning's open) and sold at the close of the last day held, minus the S&P (SPY) over the same days. A day that hasn't come says when it's due. A line over them all says, for each, how many of the picks graded so far beat the S&P and by how much on average. Only the picks are graded: the list each agent chose from isn't kept.

Discovery, the one there is today:

- **Starts with:** the analyst (its strategy, rules, free slots and playbooks), its book (its `get_theses` read: every stock it holds and watches, a stock in a situation in full), and the earnings calendar outside its book (who reported in the last 7 days and who reports in the next 14).
- **Its message:** the schedule's kickoff, "Find this analyst's next stocks.", after the date line every run opens with.
- **Tools:** `get_earnings_calendar`, `run_screen`, `get_market_movers`, `get_stock_data`, `web_search`, and `dispatch_thesis_research`, which sends a stock to the Writer with its brief: the playbook, the numbers, what it found and where the stock came from.
- **At most your limit a run** goes to the Writer (or is saved as a Trial pick); the tool refuses the next. Sending none is a normal result.
- **It ends with a write-up:** each stock it sent and why, the best it passed on and why, and what its lists lacked.
- **When:** Tue and Thu at 9:00 AM ET on market days, once for each analyst it feeds, while it is on Trial or On.

<!-- asset: context discovery -->

## Tools

Discovery uses these of chat's tools. [Chat](chat.md) lists all of them.

- **Find candidates:** `run_screen`, `get_earnings_calendar`, `get_market_movers`, `get_catalyst_calendar`, `get_sec_filings`.
- **Check them:** `get_theses`, `get_stock_data`, `web_search`.
- **Hand off or record:** `dispatch_thesis_research` sends a stock to the Writer; `pass_on_stock` saves a pass and `watch_stock` a watch; `wait_for_thesis_refresh` brings the Writer's results back into the conversation.

<details>
<summary>Technical details</summary>

#### Prompt
The Batched discovery part of the chat's record, `CHAT` in `lib/agent/engine/agents/chat.ts`.

#### Mode
`principal` in `lib/agent/modes.ts`. The standalone `discovery` mode, its prompt and its run (`lib/inngest/functions/discovery-run.ts`) were deleted; old DISCOVERY runs still open on the runs page.

#### The cap
The cap of five dispatches a conversation is a rule in the chat prompt.

#### Outcomes
`pass_on_stock` is a pass, saved as Passed; `watch_stock` is a watch with no view and no buy, stamped as your add (`mintWatch` in `lib/thesis/mint-watch.ts`, the watchlist's own path), with its one look-again review written by code as the agent's, so `edit_triggers` can move it later. A new stock's first triggers are always the Writer's.

#### Discovery agents
A discovery agent is a record whose line in the schedule (`SCHEDULE`, `lib/agent/engine/schedule.ts`) runs per `"feeds"`; `DISCOVERY_AGENTS` (`lib/agent/discovery/agents.ts`) is that list, and its id starts with `discovery` (`DiscoveryAgentId`, `lib/agent/engine/types.ts`). The one run, `discoveryRun(record)` (`lib/agent/discovery/run.ts`), runs any of them; the scheduler registers one for each (`DISCOVERY_RUNS` in `SCHEDULED_RUNS`, `lib/inngest/functions/agent-scheduler.ts`) and, per `"feeds"`, runs it for each enabled analyst in `DiscoveryAgentSetting.analystIds` of each account where its `mode` is `TRIAL` or `ON` (`targetsFor`). The owner's settings are `DiscoveryAgentSetting` (one row per account and agent; no row reads as Off, 3, none), read by `lib/agent/discovery/settings.ts` and written by `setDiscoverySetting` (`lib/actions/discovery-settings.actions.ts`, owner only) from the agent's sheet on the Agents page (`DiscoveryControls`, `components/docs/agents/discovery-controls.tsx`, loaded by `app/(root)/how-it-works/agents/page.tsx`). The send is `withDiscoverySends`: on Trial it saves the pick and sends nothing, On it calls `dispatch_thesis_research` and saves the pick once the Writer's run is open; both stop at `sendsPerRun`. Every pick is a `DiscoveryPick` row (account, run, agent, analyst, ticker, mode, brief, the Writer's run when sent). Its grade is pure math, `gradePick` and `summarize` in `lib/discovery/pick-grades.ts`, read only from the stored daily prices (`DailyPrice`, SPY's dates the market's calendar) by `loadPickGrades` (`lib/discovery/pick-grades-load.ts`, an account's last 1,000 picks) and drawn in the sheet by `DiscoveryPicks` (`components/docs/agents/discovery-picks.tsx`). Nothing an agent is sent reads it.

The Discovery record is `DISCOVERY` (`lib/agent/engine/agents/discovery.ts`), whose run is about an analyst: its instructions (its own file, with the analyst, `the_analyst`, sent before it), its context (`the_book`, the analyst's `get_theses` read, and `earnings_calendar`, a read of `get_earnings_calendar` outside the book, each read for the analyst by its loader in `lib/agent/context/`) and its tools. Its run names the analyst and makes its tools for it in the run's book, with mode `DISCOVERY`. The runner (`runAgentAsRun`, `lib/agent/engine/run.ts`) opens the run and keeps its books; its page draws the book at the top, the same read its first message carries, saved on the run when it starts (`lib/agent/book-card.ts`). Its line in the schedule is per `"feeds"`, `0 9 * * 2,4`, and writes its kickoff, its message. A DISCOVERY run takes no messages (`READ_ONLY_RUN_MODES`, `lib/runs/modes.ts`). Try it on Trial, whatever its setting, with nothing sent to the Writer and its picks saved as Trial picks: `npx tsx --env-file=.env.local scripts/discovery-dry-run.ts "PEAD Specialist" PAPER`.

#### Screens
`lib/discovery/screens.ts`; playbooks in `lib/agent/knowledge/setups.ts`. Playbook: `docs/DISCOVERY_PLAYBOOK.md`.
</details>
