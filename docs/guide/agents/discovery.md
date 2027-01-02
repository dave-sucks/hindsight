# Discovery

**Find it before it's obvious.** Discovery looks for stocks an analyst doesn't cover yet, and sends the best to the Writer. Six [discovery agents](#discovery-agents) run on a clock from 6:30 PM, each for the analysts you have it feed, and [chat](chat.md) does the same job when you ask.

It's where a stock's life starts. It screens wide, scores fast and hands off. It never writes a stock's triggers and never buys.

```facts
Starts: 6:30 PM on its days · or in chat when you ask
Saves: A pass or a watch
```

```chat
caption: Discovery for the PEAD Specialist, asked in chat.
user: Find drift names off this week's reports.
tools: Pulling reported earnings outside your coverage
- 41 companies reported in the last 3 days · 9 beat by 5% or more
- Screening for Post-earnings drift: 6 held their gap, 3 fit the analyst's universe
text: Three clear the rules. $CRWD (+6.8%) and $ADBE (+4.1%) beat, raised the year and held the gap on heavy volume. $NKE (−2.2%) beat but guided down, which is no drift. Sending the two to the Writer.
tools: Sending $CRWD to the Writer
- CRWD [watch]: With the Writer · its playbook's watch triggers come back with the thesis
- ADBE [watch]: With the Writer · its playbook's watch triggers come back with the thesis
- NKE: Passed: guidance went down. Recorded, so it isn't pitched again.
```

## What it does

Discovery fills an [analyst](../concepts/analysts.md)'s watchlist. It looks where new names show up (this week's earnings, the last session's movers, a screen of every stock by its numbers, dated catalysts), checks each one against the analyst's rules, and sends the few worth researching to [the Writer](writer.md).

Finding a stock and making the case for it are separate jobs. Discovery is wide and quick; the Writer is narrow and deep. Keeping them apart means every [thesis](../concepts/theses.md) on the book was researched the same way, whoever found the stock.

## When it runs

When you ask in [chat](chat.md). "Find drift names off this week's reports" is a discovery pass, best with an analyst selected so the search stays inside its universe.

There are also discovery agents that run on their own, on a schedule, for the analysts you have each one feed. Each has your switch in its sheet on the [Agents page](/agents?tab=agents): **Off** (the default), **Trial** or **On**. See [Discovery agents](#discovery-agents).

> Find drift names off this week's reports.
>
> Screen for stocks near their high on rising averages and research what's left.
>
> Any FDA decisions in the next 60 days that fit?

## What it reads

<!-- asset: context chat -->

First, the analyst's brief: its strategy, universe, rules and record by playbook. A stock the analyst used to own, with a fresh catalyst, counts as a lead.

Then the places new names show up:

- **Every stock:** `get_stocks` reads every US stock as of the last close, a row each in the same columns as our stocks' rows, with our status on each, and on a screen how long since its high and how long and deep its base is: the screen by its numbers (volume, strength, the averages, the high, the last report and the market's reaction to it, and the company's revenue and EPS growth, margins and return on equity from its SEC filings), who just reported or reports in the next days, and the biggest movers of the last session (sorted on the day's move). It says how many matched, in which close's table.
- **Catalysts and the web:** `get_stocks` with `events_within_days` for dated FDA decisions; `web_search` to check a story.

The calendars and the movers, asked for stocks outside our coverage, leave out every stock we already watch or hold. The screen, asked for the analyst's universe, keeps them in, so a pass checks what it covers with `get_stocks`.

## What it decides

It works in two passes. The first reads the whole pool and drops what plainly doesn't fit. The second checks the rest: `get_stocks` confirms no other analyst already covers the stock, `get_stocks` in full gives the price, the chart and the reports, and the web search the news.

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

The same job, written down as agents of its own: each one's job text, what it starts with, its tools and when it runs. They are one kind of agent: every discovery agent runs the same way, and a new one is only its record, its job text and its line in the schedule.

Each one runs once for each analyst you have it feed, on its schedule, with that analyst's playbooks, universe and book. Your three settings for each, in its sheet on the Agents page (under When it runs), read the same way for every discovery agent:

- **Its switch.** **Off**: it doesn't run. **Trial**: it runs and saves each stock it would have sent as a pick, and sends nothing to research, so it costs one short run and no Writer's research; you see what it picks before you let it send. **On**: it sends its picks to the Writer. Every agent starts Off. A change takes effect from its next run.
- **The most stocks a run** (3 unless you change it, up to 10): the send tool refuses the next, and says how many it has sent.
- **The analysts it feeds:** one run for each that isn't paused. With none picked it doesn't run.

Every pick is saved, on Trial and On alike (the agent, the analyst, the stock, its brief, the switch it was picked under), and graded against the S&P, the way you decide whether an agent on Trial has earned On. Its sheet lists its picks under **Its picks**: the day, the stock (hover it for its brief), the analyst, Trial or On, and how it did held 5, 20 and 60 trading days: bought at the first open after the pick (a 9:00 AM pick buys that morning's open) and sold at the close of the last day held, minus the S&P (SPY) over the same days. A day that hasn't come says when it's due. A line over them all says, for each, how many of the picks graded so far beat the S&P and by how much on average. Only the picks are graded there.

When a run ends, the stocks it looked at and didn't send are saved too, each with what the write-up said about it, whether it used the ticker or the company's name, so an agent's picks can be compared with what it passed over. Looked at means it asked for the stock by name, or its write-up marks one from its screen. A stock you already hold or watch isn't kept this way, nor anything from a run that was cut short. Each screen a run makes also keeps its whole list on the run: every stock that matched, in its rank, up to 500, with the filters, the sort and the close it was read from, so two agents' lists for the same evening can be compared after the screen table is rewritten. A send that was refused (past your limit, outside the analyst's universe, a Writer already on the stock) is saved as turned down with the refusal's words, however the run ended. No screen shows any of these yet.

### Earnings winners

Each trading evening it works the day's reports the way an earnings trader does after the close. Made for the PEAD Specialist and Tech Leaders.

- **Starts with** (read before it starts): the analyst (`get_analysts`: its strategy, rules and free slots), then the playbook its instructions are written for, Post-earnings drift (`get_playbooks` by name), in its one text: the test it screens with.
- **Its message:** the schedule's kickoff, "Work today's earnings reports for this analyst.", after the date line every run opens with.
- **How it works:** it finds the analyst's playbook that buys a report, then screens the stocks whose report was traded that day, inside the analyst's universe and not already covered, with that playbook's test: the report day closed up, beat the S&P, on the volume it asks, after the beat it asks. It ranks them by the market's reaction (the move against the S&P times the volume), reads the top of the list (the company's own release, the chart around the report day), and sends the best, inside the playbook's buying window, each with a short brief. The rank is where it starts: a smaller reaction to raised guidance can beat a bigger one to a one-off gain.
- **Tools:** `get_stocks`, `get_sec_filings` (it reads the company's release, the 8-K's press-release exhibit), `get_stocks` (why we passed on a stock or stopped watching it, if we did, whichever analyst it was), `web_search`, and `dispatch_thesis_research`, which sends a stock to the Writer with its brief: the playbook, the report day in a line, what the release said, and how much of the buying window is left. It never buys.
- **At most your limit a run** goes to the Writer (or is saved as a Trial pick). Sending none is a normal evening.
- **It ends with a write-up:** how many of the day's reports passed the screen, each stock it sent and why, and a line on why it passed the rest near the top.
- **When:** weekdays at 6:30 PM ET on market days, an hour after the 5:30 PM job builds the screen table, once for each analyst it feeds, while it is on Trial or On.

<!-- asset: context discovery_earnings_winners -->

### Second review

Each Monday after the close it looks back at the reports of the last few weeks for the drift's second entry: a stock the market took hard and higher on a real beat, that ran, and has now rested back to a rising average on light volume. Made for the PEAD Specialist, which has both playbooks it needs.

- **Starts with** (read before it starts): the analyst (`get_analysts`), then the playbooks its instructions are written for, Post-earnings drift and Pullback to a rising moving average (`get_playbooks` by name), each in its one text. It screens with both: the report's test from the playbook that buys a report (the surprise, the report day's move, its beat of the S&P and its volume, but not its days to buy, which have passed), and the trend and pullback from the playbook that buys a pullback to a rising average. If the analyst has no playbook of either kind, it says so and stops.
- **Its message:** the schedule's kickoff, "Take a second look at this analyst's recent earnings reports.", after the date line.
- **How it works:** it screens the analyst's universe, leaving out what it covers, for stocks whose report traded after the report playbook's buying days ended and no further back than about halfway to the next report, that passed the report's test and pass the trend test, and that sit within a normal day's move of a rising average. It ranks them by the report day's reaction and reads the top: the chart since the report (still above the report day's low, the first or second pullback, lighter volume on the way down, the average still rising), the company's release, and the web for what Wall Street changed and what brought the stock down. A pullback on news is a pass.
- **Tools:** `get_stocks`, `get_sec_filings`, `web_search` and `dispatch_thesis_research`, whose brief names the pullback playbook, the report in a line, where the stock sits now, and what the release said. It never buys.
- **At most your limit a run.** Sending none is a normal week.
- **It ends with a write-up:** how many recent reports passed both tests and sat on their average, each stock it sent and why, and a line on the rest near the top.
- **When:** Mondays at 6:30 PM ET on market days, once for each analyst it feeds, while it is on Trial or On. A Monday the market is closed, it skips the week; run by hand on a closed day, it reads the last trading day's close.

<!-- asset: context discovery_second_look -->

### Leaders

Each Friday after the close it builds the week's list of leaders the way a growth trader does: the stocks in a long uptrend, near their highs, strongest against the S&P, in the groups the analyst hunts. Made for Tech Leaders.

- **Starts with** (read before it starts): the analyst (`get_analysts`), then the playbooks its instructions are written for, Base breakout, Momentum-leader flag and Pullback to a rising moving average (`get_playbooks` by name), each in its one text. It screens with the uptrend test of the playbooks that buy a leader near its highs (the base breakout, the flag, the pullback to a rising average): where the price sits against its averages, how near its high, how much stronger than the S&P. If the analyst has none of them, it says so and stops.
- **Its message:** the schedule's kickoff, "Find this analyst's leaders this week.", after the date line.
- **How it works:** it screens the analyst's universe, in the sectors its strategy hunts and leaving out what it covers, with that test, and ranks what passes by strength against the S&P. It looks down the whole list first and starts with the strongest of the ones near a buy: in a base, paused since the high, or back near an average. For each it reads whether the business is one the strategy hunts and the leader of its group, not a laggard of a hot one; whether its sales growth is speeding up, from its filings and release; which playbook it is nearest to on the chart and how far from that playbook's buy; and the web for what carried it and whether its group leads too. A run on a takeover offer or a one-off gain is a pass.
- **Tools:** `get_stocks`, `get_sec_filings`, `web_search` and `dispatch_thesis_research`, whose brief names the playbook it is nearest to and what its buy waits for, its leadership in a line, what is speeding up its sales, and when it next reports. It never buys.
- **At most your limit a run.** Sending none is a normal week.
- **It ends with a write-up:** how many stocks in the analyst's sectors passed the uptrend test and how many the screen left out for having no sector yet, each leader it sent and why, and a line on the rest near the top.
- **When:** Fridays at 6:30 PM ET on market days, once for each analyst it feeds, while it is on Trial or On. A Friday the market is closed, it skips the week; run by hand on a closed day, it reads the last trading day's close.

<!-- asset: context discovery_leaders -->

### FDA dates

Each Monday after the close it reads the FDA calendar the way a trader of dated decisions does: the decision dates companies have announced in their own 8-Ks, for the ones landing just past where the analyst's run-up playbook starts buying, so the watch is written before the run-up starts. Made for Catalyst Event PM.

- **Starts with** (read before it starts): the analyst (`get_analysts`), then the playbook its instructions are written for, Pre-catalyst run-up (`get_playbooks` by name), in its one text (what qualifies, its rules and its buy lines). The buying window is the run-up playbook's buy ("within 70 to 21 days before the event date", as you have it in Settings → Playbooks); what qualifies is its Needs (a set date, cash past it, an advisory vote if one happened, what a small one-drug company may trade). If the analyst has no playbook that buys a run-up into a dated decision, it says so and stops.
- **Its message:** the schedule's kickoff, "Find the FDA decisions coming up for this analyst.", after the date line.
- **How it works:** it asks the calendar for the decisions landing from where the window opens to a few weeks past it (about 70 to 100 days out today), leaving out what the analyst covers. A nearer one is inside the window, where the run-up has started; a further one comes onto the calendar in a later week. It reads each one: whether it is in the analyst's universe, the filing that set the date (the drug, what it treats, new drug or new use, a faster review), whether it qualifies under the playbook's Needs (the cash from the last quarterly filing), whether the decision matters to the stock (a small part of a large company's business brings no run-up), the chart (the run-up hasn't started), and the web (the FDA's record with this kind of drug, a peer's no, a date that may slip, the next report). A date given only as a month is not a set date.
- **Tools:** `get_stocks` (the FDA dates, `events_within_days`; its size, whether it is in the analyst's universe, its chart), `get_sec_filings`, `web_search` and `dispatch_thesis_research`, whose brief names the decision in a line, the dates the window opens and closes, what makes it qualify and the risks found, and when it next reports. No screen: the calendar is its list. It never buys.
- **At most your limit a run.** Sending none is a normal week.
- **It ends with a write-up:** how many dated decisions the calendar found in its stretch and how many are in the analyst's universe, each stock it sent and why, and a line on the rest.
- **When:** Mondays at 6:30 PM ET on market days, once for each analyst it feeds, while it is on Trial or On. A Monday the market is closed, it skips the week.

<!-- asset: context discovery_fda_dates -->

### Quality bench

On the 1st of each month after the close it refreshes the analyst's bench of quality businesses, the way a long-term investor keeps one: a short list of great businesses worth owning for years, found before their buy comes. Made for Secular Compounder.

- **Starts with** (read before it starts): the analyst (`get_analysts`), then the playbook its instructions are written for, Compounder accumulation (`get_playbooks` by name), in its one text (what qualifies, its rules and its buy lines). The test of the business is the compounder playbook's Needs (return on capital over five years, free cash flow against net income, the gross margin against its five-year high, a business worth more in 3 to 5 years); where the price must be is its buys' (above the 200-day average). If the analyst has no playbook that buys a business to hold for years, it says so and stops.
- **Its message:** the schedule's kickoff, "Refresh this analyst's bench of quality businesses.", after the date line.
- **How it works:** it screens the analyst's whole universe, leaving out what it covers, for the businesses above the long average the buys ask for, with growing sales, that pass each line of the test the screen has a column for. The screen has no five-year or return-on-capital column, so a line like that is screened on its nearest column (return on equity) with the playbook's number and left whole to the filed years; a business whose buybacks took its equity below zero has no return on equity, so it looks for those in a second screen. The strategy's themes are not sectors: it reads the theme from the business. It ranks by returns, not growth (the fastest growers in a screen like this are mostly a cycle at its peak), and reads the top: the business and its moat, and whether it rides one of the strategy's themes; its returns, cash and margins over the filed years; how management spends the cash; where it sits against its long average and how far from the buy; and when it next reports. A cyclical business near its peak, a return lifted by a one-off gain or a sliver of equity, or growth with no profit is a pass.
- **Tools:** `get_stocks`, `get_sec_filings`, `web_search` and `dispatch_thesis_research`, whose brief names the business, its moat and theme in a line, its returns, cash and margins and which of the playbook's lines are left for the Writer to check in the filed years, where it sits against its long average and what the buy waits for, and when it next reports. The Writer reads the five filed years of the test itself. It never buys.
- **At most your limit a run.** Sending none is a normal month.
- **It ends with a write-up:** how many stocks in the analyst's universe passed the test, each business it sent, its theme and why, and a line on the rest near the top.
- **When:** the 1st of each month at 6:30 PM ET, once for each analyst it feeds, while it is on Trial or On. It runs on a closed day too, on the last close: a 1st on a weekend or New Year's Day would otherwise skip the month, four or five months a year.

<!-- asset: context discovery_quality_bench -->

### Fundamental acceleration

Each trading evening it looks for the companies whose business is speeding up, the way a growth investor reads a quarter: an earnings beat, sales growing faster than the quarter before, and a wider operating margin than a year ago, whatever the price did. It is the list beside Earnings winners: that one finds a report by the market's reaction, this one finds the strong report the market met quietly. Made to run on Trial beside Earnings winners, for the same analysts, so the two lists can be compared.

- **Starts with** (read before it starts): the analyst (`get_analysts`: its strategy, rules and free slots), then its screen (`get_stocks`): the stocks in the analyst's universe, leaving out what it covers, worth $200M or more, whose latest report beat the EPS estimate (`eps_surprise` above zero; a stock with no estimate to compare is left out), whose revenue growth is above the quarter before's (`growth_change` above zero) and whose operating margin is above the same quarter's a year before (`operating_margin_change` above zero), the biggest rise in growth first. The latest report counts on any day until the next one arrives, so it can be about three months old. It asks nothing of the report day's move or volume. It reads no playbook up front: no playbook is written for a strong report with a quiet price (the report playbook buys only in the first sessions after a report), so its brief says where the price sits and the Writer picks the playbook.
- **Its message:** the schedule's kickoff, "Find the companies whose business is speeding up for this analyst.", after the date line.
- **How it works:** it starts from the screen and chooses which to read: the biggest rise in growth often comes from a tiny quarter a year ago or from a deal. A row whose Quarter says the new quarter is not filed yet is judged on the release itself, since the screen's figures are the quarter before. For each it reads the company's own release and asks whether the speed-up is the business: growth that came with an acquisition, a margin lifted by a one-time gain, a comparison with an unusually weak quarter, guidance that says it won't last, or a business outside the analyst's strategy is a pass. It reads the chart to say where the price sits, not to ask it for a move, and the web for what was said on the call and what Wall Street changed.
- **Tools:** `get_stocks`, `get_sec_filings` (the company's release, the 8-K's press-release exhibit), `web_search` and `dispatch_thesis_research`, whose brief says what sped up, in numbers with their quarter, why it is the business and not a one-off, how long ago it reported and where the price sits, and when it next reports. It never buys.
- **At most your limit a run** goes to the Writer (or is saved as a Trial pick). Sending none is a normal evening.
- **It ends with a write-up:** how many stocks its screen listed, each stock it sent and what sped up, and a line on why it passed the rest near the top.
- **When:** weekdays at 6:45 PM ET on market days, a quarter of an hour after Earnings winners, once for each analyst it feeds, while it is on Trial or On.

<!-- asset: context discovery_fundamental_acceleration -->

## Why

**How desks find these stocks.** Every style is a mechanical scan feeding a short hand-picked list: the scan finds the candidates, a trader cuts them to a few. Earnings traders run theirs after the close on the day's reporters and rank by the market's reaction (Kullamägi's after-hours scan; O'Neil and Minervini's "power earnings gap"; quant shops rank by the surprise and the three-day reaction). They read the release for guidance and one-time items. In season that is hundreds of reports, a few dozen pass the numbers, and one to three are traded a week. Dated catalysts are a calendar read weekly (the sponsors' own 8-Ks announcing FDA dates: 46 companies in 12 weeks to Nov 23, 2026); compounders are a bench refreshed monthly. So each discovery agent has one source and one cadence (review 5.9).

**The report day, not the report date.** The day that answers a report is the first session that traded it: the next day for a report after the close. KEYS, written for the drift analyst on Nov 19, 2026 at 9:17 PM ET, before any session had answered: on Nov 20 it opened +0.2% and closed −7.1% on 2.3× volume, a beat the market sold. A pick made before that session closes has nothing to judge. So Earnings winners runs after the close and screens the reports traded that day.

**The brief says where the stock is.** AAON, sent 8 days after its report: the Writer filed it as an earnings gap with a buy above $86 while the stock sat on its rising 50-day at $78, which is a pullback. A brief that names the playbook and where the stock is in its buying window keeps the Writer on the right trade.

**The list alone is no edge.** Replayed Sep 1 to Nov 25, 2026, the drift playbook's test passed a median of 2 stocks an evening (30 on Nov 6), 234 in all; the PEAD Specialist saw 11 of them. Buying the top 3 a night by reaction, with the playbook's own sales, averaged +1.8% (median −3.5%, 42% winners) in a falling market. NET (Nov 6, up 35% since) ranked 10th of 19 that evening. What the agent sends is worth what its reading of the release and the analyst's judgment add, so it is tested on past evenings before it sends anything (review 5.9-11).

**Insider buying and FDA dates.** Two sources measured for later agents. Insiders: a stock is worth a look when three or more officers or directors buy $1M or more together on the open market within 30 days, or its CEO or CFO buys $1M or more and adds at least 10% to the stake; 10% owners, planned trades and stocks under $5 don't count. That flagged 32 stocks in 90 days market-wide (MP, ACN, INTC). Finnhub and EDGAR carry it at no new cost. Members of Congress and famous fund managers file 30 to 45 days late and show no average edge after the delay; a private person files nothing. FDA dates come from the sponsors' 8-Ks; trackers and Perplexity's lists ran stale.

**The second entry.** A report's drift isn't bought only in its first days. Strong reports often run for a few weeks, then rest back to a rising 10- or 21-day average on light volume, and that first rest is where a trader who missed the report day buys (O'Neil and Minervini's first pullback after a power earnings gap). It is the pullback playbook's trade, made on a stock the report playbook's test already picked out, so Second review screens with both and adds no number of its own. It stops about halfway to the next report: past that the report is old news, and a buy has to clear the pullback playbook's wait before a report.

**The week's leaders.** Growth traders keep a list of the market's leaders and refresh it at the end of each week (O'Neil's and IBD's lists of the strongest stocks near new highs, Minervini's trend template run over the whole market): the leaders of a new cycle show themselves early, strongest against the market and making new highs, and are bought later, as each one sets up. Leaders builds that list from the analyst's own playbooks' uptrend test, adds no number of its own, and sends the few the Writer should research now; the buy waits for the playbook's setup.

**Before the run-up.** A stock with a yes-or-no decision on a set day tends to run up in the weeks before it as buyers position for the news; the run-up playbook buys that run-up inside a window before the date and sells before the coin flip. A trader keeps the calendar a few weeks ahead of the window, so each name is researched and its watch written before the window opens, and the buy waits for the market to start pricing it (a new 20-day high inside the window) or for a dip inside it that turns up. FDA dates reads the window off the playbook's own buy, so it moves when you change the playbook, and adds no number of its own.

**A bench, refreshed monthly.** A long-term investor keeps a short list of businesses they would own for years and buys each when the price lets him: the business is the test, and it changes slowly, so the list is refreshed monthly, not daily. Quality bench screens with the analyst's own compounder playbook (high return on capital, cash that matches the profits, margins that hold) and ranks by returns, because ranking the same list by growth tops it with a cycle: on Oct 1, 2026 the ten fastest growers that passed (MU, SNDK, ALAB, NVDA, TER, CLS…) did 28 points worse than the S&P to Dec 8, the ten highest returns 4 points better. Reading the business, its moat and its filed years is the part a screen can't do.

**The quiet report.** Earnings winners gives its places to the reports the market took hardest, so a company whose growth and margins are speeding up, with a quiet price, never gets one. Fundamental acceleration is a second list for that company, made to be run on Trial beside Earnings winners: its picks are saved and graded under the same limit on the same evenings, and nothing is sent to research. That such companies do better than the market is not shown; the Trial picks are how it gets tested. It was not scored or run before it merged.

**What it costs.** Measured Nov 2026: a discovery run $0.10 to $0.20, a Writer's research about $0.27, a buy's trigger run about $0.08. An evening that sends three is about $1; a peak earnings week $5 to $6, an off-season week $1 to $2.

## Tools

Discovery in chat uses these of chat's tools. [Chat](chat.md) lists all of them.

- **Find candidates:** `get_stocks` (`events_within_days` for the FDA dates), `get_sec_filings`.
- **Check them:** `get_stocks` (in full by name), `web_search`.
- **Hand off or record:** `dispatch_thesis_research` sends a stock to the Writer; `pass_on_stock` saves a pass and `watch_stock` a watch; `wait_for_thesis_refresh` brings the Writer's results back into the conversation.

<details>
<summary>Technical details</summary>

#### Prompt
The "A list of stocks" section of the chat's instructions, `chat.md` (its record is `CHAT` in `lib/agent/engine/agents/chat.ts`).

#### Mode
`principal` in `lib/agent/modes.ts`. The standalone `discovery` mode, its prompt and its run (`lib/inngest/functions/discovery-run.ts`) were deleted; old DISCOVERY runs still open on the runs page.

#### The cap
The cap of five dispatches a conversation is a rule in the chat prompt.

#### Outcomes
`pass_on_stock` is a pass, saved as Passed; `watch_stock` is a watch with no view and no buy, stamped as your add (`mintWatch` in `lib/thesis/mint-watch.ts`, the watchlist's own path), with its one look-again review written by code as the agent's, so `edit_triggers` can move it later. A new stock's first triggers are always the Writer's.

#### Discovery agents
A discovery agent is a record whose line in the schedule (`SCHEDULE`, `lib/agent/engine/schedule.ts`) runs per `"feeds"`; `DISCOVERY_AGENTS` (`lib/agent/discovery/agents.ts`) is that list, and its id starts with `discovery` (`DiscoveryAgentId`, `lib/agent/engine/types.ts`). The one run, `discoveryRun(record)` (`lib/agent/discovery/run.ts`), runs any of them; the scheduler registers one for each (`DISCOVERY_RUNS` in `SCHEDULED_RUNS`, `lib/inngest/functions/agent-scheduler.ts`) and, per `"feeds"`, runs it for each enabled analyst in `DiscoveryAgentSetting.analystIds` of each account where its `mode` is `TRIAL` or `ON` (`targetsFor`). The owner's settings are `DiscoveryAgentSetting` (one row per account and agent; no row reads as Off, 3, none), read by `lib/agent/discovery/settings.ts` and written by `setDiscoverySetting` (`lib/actions/discovery-settings.actions.ts`, owner only) from the agent's sheet on the Agents page (`DiscoveryControls`, `components/agents/discovery-controls.tsx`, loaded by `app/(root)/agents/page.tsx`). The send is `withDiscoverySends`: on Trial it saves the pick and sends nothing, On it calls `dispatch_thesis_research` and saves the pick once the Writer's run is open; both stop at `sendsPerRun`. Every pick is a `DiscoveryPick` row (account, run, agent, analyst, ticker, mode, brief, the Writer's run when sent). When the run ends with its write-up, `turnedDown` (`lib/agent/discovery/turned-down.ts`) reads the stocks it looked at and didn't send from its calls and its write-up, and they are saved as the same rows with `turnedDown` true and the write-up's words as `brief`, found by ticker, or in a paragraph that uses no ticker by the saved company name (`namesIt`, `lib/agent/tools/get-news.ts`; empty when it said nothing); the agent is asked nothing for it. A refused send is read from the run's own tool results (`refusedSends`, the same file) and saved the same way. A screen of the whole table in a DISCOVERY run writes one `RunEvent` of type `discovery_screen_list` (`keepScreenList`, `lib/agent/discovery/screen-list.ts`, called by `get_stocks`); no other run keeps one, no agent is sent it, and `compareLists` there sets two runs' lists and picks side by side. Its grade is pure math, `gradePick` and `summarize` in `lib/discovery/pick-grades.ts`, read only from the stored daily prices (`DailyPrice`, SPY's dates the market's calendar) by `loadPickGrades` (`lib/discovery/pick-grades-load.ts`, an account's last 1,000 picks) and drawn in the sheet by `DiscoveryPicks` (`components/agents/discovery-picks.tsx`). Nothing an agent is sent reads it.

Earnings winners is `EARNINGS_WINNERS` (`lib/agent/engine/agents/earnings-winners.ts`, id `discovery_earnings_winners`), whose run is about an analyst: its instructions (`discovery-earnings-winners.md`, with `how-you-write.md` imported), its up-front calls (its record's `calls`, made before the model starts: `get_analysts` with the analyst's id, then `get_playbooks` with the names of the playbooks its instructions are written for, each in its one text, the same in every run, expert review 1.16-6) and its tools. Its run names the analyst and makes its tools for it in the run's book, with mode `DISCOVERY`. The runner (`runAgentAsRun`, `lib/agent/engine/run.ts`) opens the run and keeps its books. Its line in the schedule is per `"feeds"`, `30 18 * * 1-5`, after the 5:30 PM `market-prices` job (`lib/inngest/functions/market-prices.ts`) writes the screen table, and writes its kickoff, its message. A DISCOVERY run takes no messages (`READ_ONLY_RUN_MODES`, `lib/runs/modes.ts`); every saved DISCOVERY run, the deleted draft Discovery agent's included, still opens on the runs page by its mode. Try it on Trial, whatever its setting, with nothing sent to the Writer and its picks saved as Trial picks: `npx tsx --env-file=.env.local scripts/discovery-dry-run.ts "PEAD Specialist" PAPER discovery_earnings_winners`.

Second review is `SECOND_LOOK` (`lib/agent/engine/agents/second-look.ts`, id `discovery_second_look`), built the same way: `discovery-second-look.md`; the analyst and its two playbooks by name up front; the same tools less the earnings calendar. Its line is per `"feeds"`, `30 18 * * 1`. It has no code of its own: both tests it screens with are the playbooks' words, read in its `get_playbooks` call.

Leaders is `LEADERS` (`lib/agent/engine/agents/leaders.ts`, id `discovery_leaders`), built the same way: `discovery-leaders.md`; the analyst and its three playbooks by name up front; the same tools as Second review. Its line is per `"feeds"`, `30 18 * * 5`. Its uptrend test is the playbooks' words, read in its `get_playbooks` call; the screen counts the long uptrend's checks (`trend_template`) and ranks by `strength_rank`.

FDA dates is `FDA_DATES` (`lib/agent/engine/agents/fda-dates.ts`, id `discovery_fda_dates`), built the same way: `discovery-fda-dates.md`; the analyst and the run-up playbook by name up front (`get_playbooks`, in its one text, `playbookText`: the run-up's buying window is the playbook's buy trigger, from the account's playbooks); its tools `get_stocks` with `events_within_days` (over `searchCatalystEvents`, `lib/market-data/catalyst-calendar.ts`), `get_sec_filings`, `web_search` and the dispatch. The calendar takes `days` (up to 365) or a `from`/`to` stretch of dates, so it can ask past the window's far edge with no change; its 120-day look back for the announcement gave the fullest list for a 70 to 100 day stretch (Dec 8, 2026: a longer look back reads fewer of the right filings, as EDGAR's search returns its pages by relevance). Its line is per `"feeds"`, `30 18 * * 1`.

Quality bench is `QUALITY_BENCH` (`lib/agent/engine/agents/quality-bench.ts`, id `discovery_quality_bench`), built the same way: `discovery-quality-bench.md`; the analyst and the compounder playbook by name up front (`get_playbooks`, in its one text, `playbookText`); the same tools as Leaders. Its line is per `"feeds"`, `30 18 1 * *` with `marketDaysOnly: false`. A schedule line sets a day of the month or a day of the week, never both: a cron with both runs on either one (`30 18 1-7 * 1` is every Monday and days 1 to 7), in Inngest as in standard cron, and the scheduler test checks every line. `cronInWords` reads a day of the month ("The 1st of each month at 6:30 PM ET").

Fundamental acceleration is `FUNDAMENTAL_ACCELERATION` (`lib/agent/engine/agents/fundamental-acceleration.ts`, id `discovery_fundamental_acceleration`), built the same way, with `discovery-fundamental-acceleration.md` and Earnings winners' tools. Its up-front calls are the analyst and its screen, a `get_stocks` call whose filters (`eps_surprise`, `growth_change` and `operating_margin_change` at 0.1 or more, since each column rounds to 0.1; `market_cap` at least $200M; the analyst's universe, our stocks left out; sorted on `growth_change`) are on its record and nowhere in its text; they are the owner's agreed requirements, held by a test (`lib/agent/discovery/discovery.test.ts`); it names no playbook. Its line is per `"feeds"`, `45 18 * * 1-5`. A new time on the schedule needs an Inngest sync after the deploy.

#### The screen
`get_stocks` (`lib/agent/tools/get-stocks.ts`, ER-150; it replaced `screen_stocks`, `get_market_movers`, `get_earnings_calendar` and `get_stock_data`) over `ScreenRow`, one row a stock computed each evening by `screenRow` (`lib/market-data/screen-row.ts`); the filters are `lib/discovery/stock-screen.ts`. The tool takes one list of filters, each `{column, min, max}` or `{column, is}` for a yes/no column, and its description names every column once, grouped, with its meaning in a few words, drawn from that catalog (`NUMERIC_FIELDS`, `BOOLEAN_FIELDS`); a column it doesn't have is answered with the fix. Beside the columns it takes GICS sectors (a closed list), industry groups and industries by name (`industry_groups`, `industries`, matched as `gicsNodeNamed` matches them in `lib/universe/gics.ts`; a name on neither list is answered with the list), each the stock's saved place (`getStockGics`), and answers with one stock table: each row's market columns (`MARKET_COLUMNS`, `lib/agent/stock-table.ts`) are written by the one writer our stocks' rows use (`marketCells`, `lib/agent/stock-table-load.ts`) from the same sources, read by `loadMarketFacts`: the live quote, the indicator snapshot the triggers read (computed from the stock's stored year by the same function when none is stored), the day's listing, the GICS place and the earnings calendar. Our status on each is in the words of our stocks' rows (`STATUS_WORD`), with its analyst. A stock named that we passed on or dropped says why under its row, whichever analyst wrote it: the newest look at it since, else the Activity line that ended it, else the reason it closed with (`whyEnded`, `lib/agent/stock-table-load.ts`). On a screen each row also carries how long since its high, and how long and deep its base is (`CHART_COLUMNS`), and any column it filtered or sorted on that a row lacks. Named stocks are read by name from the table, never all of it. Naming an analyst, status, playbook, situation or thesis id searches those stocks of ours alone, except with our stocks left out (`ours: leave_out`), which searches the rest of the market (`scopeToOurs`). At depth full they are their rows, then each in full by `readStockData` (`lib/agent/tools/get-stock-data.ts`, a plain reader), which leaves out the price and market cap the row already says. A stock not classified yet matches none of them, and the reply counts those that matched every other filter; it also says what it left out, a match on the exclude list by name and one outside the analyst's universe by count. A whole-market filter or sort reads the table of the last close, and the count names that close; named stocks are filtered on their own live move, the one their rows show. Today's movers across the whole market, in the session, are not read (Hindsight Issues T-58). The report's reaction is `reportDayVsSpPct` (the report day's move minus the S&P's) and `reportReaction` (that times the day's volume against normal). The growth and margin columns (`revenueGrowthQ`, `revenueGrowthTtm`, `epsGrowthQ`, `epsGrowthTtm`, `growthChange`, `grossMargin`, `operatingMargin`, `operatingMarginChange`, `returnOnEquity`, `fcfMargin`, and `lastQuarterEnd`, the quarter they are as of) are `figureColumns` (`lib/market-data/company-figures.ts`) over the stock's `CompanyPeriod` rows. Every quarter-based one rests on one latest quarter, the newest with any figure filed: a figure that quarter lacks is missing, never an older quarter's, and the 4-quarter columns end at it (free cash flow is the last fiscal year's). Two columns say whether the business is speeding up, in percentage points: `growthChange` is that quarter's revenue growth on the year minus the quarter before's, and `operatingMarginChange` is that quarter's own operating margin minus the same quarter's a year before; each is missing when either side is. An answer that shows one also shows its quarter, and the Quarter cell reads "2026-08-31 (new quarter not filed yet)" when the stock's last report is dated more than 95 days after that quarter's end, so is of a later quarter whose 10-Q the figures don't hold yet (`quarterCell`, `lib/discovery/stock-screen.ts`): the stock is still screened on its filed quarter, and the row says so. The old `run_screen` and its five code copies of the playbooks' tests (`lib/discovery/screens.ts`) were deleted with the draft Discovery agent (review 5.9-10). Playbooks are in `lib/agent/knowledge/setups.ts`.

#### The past-evening test
`scripts/discovery-past-evening.ts` runs a discovery agent on evenings already gone, as a dry run on Trial, with nothing saved or sent: the table rebuilt from the stored prices and reports as of that close (`screenRowsAsOf`, `lib/market-data/screen-table.ts`), and stand-ins for `get_stocks` (that table, no live price or movers, a stock in full as its row, its last 20 sessions and its reports), the web and the SEC's filings cut to that evening (`lib/agent/discovery/past-evening.ts`), one for each of these tools the agent has. Each stand-in is sent with its real tool's description and inputs and answers in the real envelope, so the agent tested is the one that runs; the web search reads back from that evening over its recency, a day by default, as the real one. The filings search is the real tool with its window ending that evening; a filing dated after it is left out and not read (`secFilingsAsOf`). `--plan` asks no model and prints each evening's reports ranked by reaction. Its picks go to a JSONL file, to be graded against the S&P.
</details>
