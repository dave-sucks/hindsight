# The desk review

**The fund manager's monthly look at how the desk is set up.** On the 1st of each month it reads the market, how the money is split, each analyst and each playbook, the discovery agents that feed them, and what we lack. Then it suggests one or two changes to you: an analyst's universe, strategy or sizes, a playbook's words or triggers, a discovery agent, or one of your settings. Each suggestion comes with a button to where you make the change. It never trades and changes nothing itself.

```facts
Model: gpt-5.4
Starts: The 1st · 6:00 PM ET
Steps: up to 40
Tools: any stock, the trades, the account and the positions sold (a row each or the totals), each analyst's settings, the playbooks, the discovery agents and their picks, the account's settings, the write-ups, the web, a suggested change
Saves: a write-up, suggested changes
```

## When it runs

The 1st of each month at 6:00 PM ET, one run per traded book, any day of the week. The schedule writes it no message: the date line is its start. A month is its unit because a change to the setup should rest on a month of the look back's weeks, never on one; real desks review how the money is split monthly and their strategies quarterly.

## What it's given

<!-- asset: context desk_review -->

- **Its instructions:** one document, `desk-review.md`: its job, then the rules it imports (the house rules and how it writes).
- **What it reads before it starts** (its record's up-front calls, in this order):
  1. **The analysts** (`get_analysts`): every analyst in the book, a line each with the stocks it may cover (its sectors, market-cap band and exclusions), its room, sizes and playbooks.
  2. **The market** (`get_market_context`, in full): the S&P 500 and the Nasdaq 100, the market's reading, the sector funds and the industry funds against the S&P.
  3. **The account and our record by analyst** (`get_positions` with `group` analyst): the portfolio snapshot (value, cash, sectors), then the positions sold, in totals for each analyst: made and lost, win rate, average gain in multiples of the risk, given back from the high, the S&P over the same days.
  4. **The same, by playbook** (`get_positions` with `group` playbook).
  5. **The month's look backs** (`get_writeups` for the look back, the newest five).
  6. **Its own last write-up** (`get_writeups` for the desk review), with last month's suggestions to follow up.
- **Its first message:** the date line. The schedule writes it no message.

## What it reads for itself

- Any stock, by name or by its numbers (`get_stocks`): the leaders in an industry nobody covers, what an analyst's universe keeps out.
- The trades proposed and how each was answered (`get_trades`), a row each or their totals by analyst or playbook.
- The positions sold, a row each, over any stretch (`get_positions`).
- An analyst in full, with its strategy and settings (`get_analysts`, detail full), and a playbook in full, with its triggers (`get_playbooks`).
- The discovery agents (`get_discovery`): each one's mode, the analysts it feeds and how many a run sends, and its picks graded against the S&P at 5, 20 and 60 trading days.
- The account's settings (`get_settings`): the approval switches, how long a proposal waits, the rules every buy follows, how stops may move, and the account's sell rules and market triggers.
- Older write-ups of any agent (`get_writeups`), and the web (`web_search`).

## What it reviews

In this order:
1. **The market:** what it pays for now, by sector and industry against the S&P; how much of the account belongs in stocks; which of our styles fit it.
2. **The book:** the split by industry, analyst and playbook, the cash, how much rides on one bet (stocks in different industries that rise and fall together count as one), where analysts overlap, and the leading sectors and industries where we own and watch nothing, each with the stock it would start it with; a leader we already watch counts first. This was the Portfolio Manager's part until Dec 2026: one agent screens the market for gaps, once a month.
3. **Each analyst:** whether it hunts where its style works now; whether its universe keeps out the stocks its style would win on; which discovery agents feed it and how their picks did; its record.
4. **Each playbook:** whether its buys work, and whether its triggers sit in the right places (a floor that sells near the low before the stock comes back, a holding that gives back most of its gain before any sale, a buy line stocks run away from).
5. **What we lack:** a style the market pays for that no analyst trades, a kind of stock no discovery agent looks for, a fact no tool reads.

A finding counts its cases: how many decisions, over how many weeks, made and lost against the S&P, and the cases against it. Three stocks are a story; a month of look backs, or one analyst's or playbook's decisions over months, can be a pattern. It counts the causes the look backs give as well as the results: losses with different causes are not one pattern, and the cause says what to change.

## What it may do

- **Suggest a change** (`suggest_change`), one or two a month, the ones the record supports best; none when nothing does. Each is one change to one thing: an analyst, a playbook, a discovery agent or one of your settings. It says what that is set to now, what to set it to, and why, in dollars, with the weeks and the cases against. It reads what is set first and never suggests what already is. You see each under its write-up on the home page with a button: an analyst's asks its editor for the change, which shows it for you to apply; a playbook's opens it on Settings → Playbook; a discovery agent's opens the Agents page; a setting's opens its settings page. The suggestion changes nothing: you make it or you don't.
- **Follow up last month's suggestions:** it compares what is set now with each one's old and new value. One you made: what it has done since. One you didn't: it comes back only on new evidence, saying what is new.

It never suggests Stop when buying past 10% under the buy: a style that needs more room takes a smaller size. A new analyst or a new discovery agent is not a suggestion: it names it under What we lack, with the record that calls for it, and you decide whether to build it. It never trades, sends a stock to research, writes a note on a stock or changes a trigger or a setting.

## Its write-up

Its last reply, kept on the run: you read it on the home page with its suggestions under it, and the look back and its next run read it. About 3,000 characters, under six headings: the market, the book, each analyst, each playbook, what we lack, and suggestions (last month's followed up, then this month's). Every finding carries its numbers.

## Why

The look back grades the desk's decisions each week, stock by stock. Most of what decides a year's return sits above those decisions: how the money is split, which stocks each analyst may see, where each playbook buys and sells, and what nobody looks for. Those change rarely, and a change on one bad week does more harm than none, so they get their own review, monthly, on the month's look backs. The suggestions are few and specific, and each one is a button away from being made, so you can decide each in a minute.

<details>
<summary>Technical details</summary>

#### Runs as
Its line in the schedule (`SCHEDULE`, `lib/agent/engine/schedule.ts`): `0 18 1 * *`, one run per traded book, any day. The one scheduler (`agent-scheduler`, `lib/inngest/functions/agent-scheduler.ts`) runs it through the runner (`runAgentAsRun`, `lib/agent/engine/run.ts`) as `accountAgentRun(DESK_REVIEW)` (`lib/agent/portfolio-manager/run.ts`), mode `DESK_REVIEW`. The run takes no messages afterwards (`READ_ONLY_RUN_MODES`, `lib/runs/modes.ts`).

#### Its record
`DESK_REVIEW` (`lib/agent/engine/agents/desk-review.ts`): the Portfolio Manager's model, 40 steps, 770 seconds; subject the account; instructions `desk-review.md`; up-front calls `get_analysts`, `get_market_context` in full, `get_positions` grouped by analyst and by playbook, `get_writeups` for the look back (five) and for itself; tools `get_stocks`, `get_trades`, `get_positions`, `get_analysts`, `get_playbooks`, `get_discovery`, `get_settings`, `get_writeups`, `web_search` and `suggest_change`.

#### Its suggestions
`suggest_change` (`lib/agent/tools/suggest-change.ts`) keeps each as a `RunEvent` of type `suggestion` on the run: what, now, to, why and its button's link (`Suggestion`, `lib/agent/writeups.ts`). The home page reads them with the write-ups (`getLatestWriteups`, `lib/actions/digest.actions.ts`) and draws them under the write-up in its dialog.

#### Its write-up
Its last reply, kept by the agent runner as its write-up (its record's `writeup`; `saveWriteup`, `lib/agent/writeups.ts`), as every agent's is. Its next run reads the newest before it starts (`get_writeups` for the desk review).

</details>
