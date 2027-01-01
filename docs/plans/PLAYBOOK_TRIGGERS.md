# Playbook triggers (roadmap 9.0)

**Status: Approved by the owner, 2026-11-16. Roadmap 9.5 builds it.**

**The rule.** Every trigger on a stock was written by the owner, by an agent, or by a playbook template listed in Settings → Playbook. What fires is exactly what is saved. Nothing changes a trigger's meaning or timing when it is checked. Where code does that today, this spec deletes it.

## How it works

1. **The levels don't change.** Account → Analyst → Stock: an analyst's trigger overrides the account's of the same kind, and a stock's overrides both. Same kind means the same measure, direction, variable and action, whatever the number.
2. **A playbook is chosen per thesis.** The Writer picks it from the analyst's list. It's saved on the thesis and shown there. A playbook is a stored list of trigger templates, which you edit in Settings → Playbook with the same trigger form the analyst's Triggers tab uses. Its templates write ordinary stock triggers, exactly as if you added them by hand. Changing a playbook later doesn't change stocks already written. The tables below are the templates each playbook starts with.
3. **On a watch there are three kinds of trigger:** Buy if, Review if, and Stop watching if. Stop watching is its own stored action: it ends the watch and never sells. When it mints the thesis, the Writer fills the watch templates' prices from the chart.
4. **The buy proposal.** The trigger run fills the holding's sell prices from the playbook's templates: "Sell if below $S", plus the take-profit if the playbook has one. Each price comes with its reason. `place_trade` takes them, and the size is the risk for the trade ÷ (buy − S). You see each as its trigger on the proposal and change the sell price in Edit & Approve; the others you edit on the stock after the fill (the owner, 2026-11-17). An agent's buy needs the stock's playbook; a stock with none is a pass, or gets a playbook first. Your own Trade ticket is unchanged.
5. **At the fill**, the playbook's watch triggers come off and its holding triggers go on: the buy triggers, the Stop watching triggers and every trigger the Writer wrote from the playbook's watch triggers (each is marked) come off; a trigger written by hand stays. The approved sell triggers go on, along with the playbook's holding templates exactly as Settings → Playbook lists them. If the stock already has a trigger of the same kind, the fill leaves it, and the Activity line names the template it didn't write. A template with a fixed number is written as listed at the fill. Any number that depends on the chart or the buy is filled by the run in the proposal.
6. **After a sale back to watch**, the Sell lines come off and the watch templates go on again.

**Writing the lines.**

- Every price is read from the chart (the `chart.` fields of `get_stock_data`), never a round number. The Street's average target can at most be a "Review if above".
- A line on something that moves uses its variable ("the 50-day average"), and dates count from the stock's event date.
- A template is the playbook's own rule; each playbook's review clock is its own, and on its stocks it replaces the account's 7-day one.
- Buys, adds, trims and sales are Send to Agent. Reviews are Flag for Review unless marked. Auto is never set.
- Session counts are saved as calendar days.

**What every stock already inherits** (live, 2026-11-16):

- **The account:** Review every 7 days (holdings) · Review within 5 days before earnings · Review if it files something material with the SEC · Add if up 7% from yesterday's close (holdings) · Sell if down 6% from the high since we bought (holdings).
- **Catalyst Event PM:** Review 10 days before the event date · Review 30 days after it · Review if it files an 8-K 8.01 or 7.01.
- **PEAD Specialist:** Review if up 10% from what we paid · Review if down 12% from it.
- **Secular Compounder:** Sell if down 15% from the high since we bought and up 1% from what we paid (Send to Agent; in the account trail's slot, so it replaces that trail on this analyst's stocks).

## The six playbooks the analysts use

In the holding tables, "Proposal" means the trigger run fills the price when it proposes the buy. "Template" means the fill writes the trigger as listed. "Kept" means the holding has the watch's trigger too: the fill takes every watch trigger off, so a kept clock is written again at the fill and any other kept trigger comes with the buy (its price named by the run).

### Pre-catalyst run-up (`PRE_CATALYST`): Catalyst Event PM

The stock needs a yes-or-no decision on a set date as its event date (an FDA decision, an advisory committee vote, a dated readout). It has two buys, both 70 to 21 calendar days before the event: a new 20-day high, read live, and a dip 10% or more under the 20-day high on a day it is up 1% (hub row 1.16-2, Dec 9). Never near the 50-day, where a stock sitting on its average weeks before a yes-or-no event is often the market pricing the event down. Expert review 1.8 (2026-12-03) set the run-up this way; the guide's page (`docs/guide/playbooks/before-an-event.md`) has why and the dip's replay.

| On a watch | How the level is picked |
|---|---|
| Buy if above the 20-day high and within 70 to 21 days before the event date | The 20-day high, read live |
| Buy if down 10% from the 20-day high and up 1% from yesterday's close and within 70 to 21 days before the event date | The 20-day high, read live; the turn up on the day |
| Review 70 to 66 days before the event date | The buying window opens (four days, so a window opening on a weekend still gets a session) |
| Stop watching if below $L on the close | L: the last swing low |
| Review 1 day after the event date | The decision is out: an approval often starts the next trade |

| On a holding | How the level is picked | From |
|---|---|---|
| Sell if below $S | S: the last swing low that day, at least 1 ATR under the buy | Proposal |
| Sell 7 days before the event date | Out before a no can halve the stock overnight; holding through is the agent's call when it fires (decided 2) | Template |

The buy is half the normal risk. Held through the decision, a 60% fall may cost at most 0.5% of the account. A buy expects +20% from the buy by 7 days before the event, wrong under its floor.

*Can't be written:* "the run-up stalls" and "a peer's decision reads across", which the agent judges when the sale fires.

### Base breakout (`BASE_BREAKOUT`): Tech Leaders, Secular Compounder

| On a watch | How the level is picked |
|---|---|
| Buy if above $P, on 1.5× normal volume or more, and below $C | P: the base's pivot plus 0.1–0.3%; C: 5% past P |
| Review every 7 days | The base can extend and its pivot move |
| Stop watching if below $L on the close | L: the base's low |

| On a holding | How the level is picked | From |
|---|---|---|
| Sell if below $S | S: the base's low or 8% under the buy, whichever is higher; at least 1 ATR under the buy. A tighter floor under the base's last tight stretch is the run's to name (review 1.3) | Proposal |
| Sell if below $P on the close (Send to Agent) | P: the pivot. A close back under it is a failed breakout: sell it before the floor. A sale on the close, beside the floor (review F2-6; a look in review 1.3) | Proposal |
| Trim 33% if above $E | E: 20% above the pivot, what the buy expects. (review 1.3) | Proposal |
| Review 20 sessions after the buy | No progress in 10–20 sessions is a failed breakout | Template |
| Review every 7 days | | Kept |

*Can't be written:*

- The Trend Template: the run answering the buy checks `chart.trendTemplate`.
- "The next report at least 10 trading days away".
- A close under the 21-day EMA.
- The 8-week rule: the playbook's rules carry it, and the run decides.

### Pullback to a rising average (`MA_PULLBACK`): all three analysts

| On a watch | How the level is picked |
|---|---|
| Buy if within 2% of the 50-day average (or the 20-day), above the 200-day average and up 1% from yesterday's close | The day the stock turns up off the average its pullbacks held, in a long uptrend; the 20-day for a leader that never comes back to its 50-day |
| Review every 7 days | Re-checks that the average is still rising |
| Stop watching if below the 50-day average on the close and on 1.5× normal volume or more and down 1% from yesterday's close | A close below the 50-day on volume ends the setup |

| On a holding | How the level is picked | From |
|---|---|---|
| Sell if below $S | S: 1 ATR under the average bought, or under the buy if that is lower; at most 8% under the buy | Proposal |
| Sell if below the 50-day average on the close and on 1.5× normal volume or more and down 1% from yesterday's close | A close below the 50-day on volume: the setup is over | Template |
| Review if above $H | H: the prior high the pullback came from, sent to the agent now; a breakout point: hold, add, or move it to Base breakout (expert review 1.16-2, Dec 9) | Proposal |
| Review 10 sessions after the buy | Ten sessions to reclaim the prior high | Template |
| Review every 7 days | | Kept |

*Can't be written:* the 50-day still rising and below-average volume on the pullback, which the run answering the buy checks. The turn is in the buy: up 1% on the day, so a buy never fires while the stock is still falling (CPA, 2026-11-20).

### Post-earnings drift (`PEAD`): PEAD Specialist

| On a watch | How the level is picked |
|---|---|
| None before the report | The account's look after a report wakes a run on the report's first trading day |
| Buy if above $M and within 3 trading days after the report's first trading day | M: the middle of the report day, the first session that traded the report, gap or no gap (expert review 1.6). Written on days 1–3 after a report with EPS 5%+ over, a revenue beat and guidance raised, on a report day that closed above the close before the report, beat the S&P that day and traded 2×+ its 20-day volume, judged once that day has closed; not already 10% past the report day's middle; already true then, so it fires at the next check. Past day 3 it no longer fires: past them the playbook no longer applies |
| Review every 7 days | The first one after day 3 re-writes the stock on the pullback playbook or lets it go |
| Stop watching if below $L on the close | L: the report day's low |

| On a holding | How the level is picked | From |
|---|---|---|
| Sell if below $S | S: the report day's low or 8% under the buy, whichever is higher; at least 1 ATR under the buy | Proposal |
| Review every 7 days | | Kept |

No trim and no look of its own after the buy (expert review 1.6): the drift pays through its few big winners and runs to the next report, about 60 trading days, where the account's look before a report comes. The buy expects twice its risk above the buy in about 60 trading days.

*Can't be written:*

- A wake on the session after the report.
- "Out before the next print" as a sale, because an earnings condition only takes a review. The playbook's words say it: held through with a cushion of the risk, else sold before.
- Estimate revisions.

### Episodic pivot (`EPISODIC_PIVOT`): PEAD Specialist

| On a watch | How the level is picked |
|---|---|
| Review if gapped up 8% or more and on 3× normal volume or more | Send to Agent: the run reads the news and writes the lines below |
| Buy if above $H and below $C | H: the gap day's high (decided in review 1.7: one buy, no second entry on a day-2 hold); C: 5% past H |
| Review every 7 days | The first look moves the levels to the finished gap day; two weeks with no buy and the gap has become a base, re-written on another of the analyst's playbooks that fits, or let go |
| Stop watching if below $L on the close | L: the gap day's low |

| On a holding | How the level is picked | From |
|---|---|---|
| Sell if below $L | L: the gap day's low, at least 1 ATR under the buy | Proposal |
| Review if below $M on the close | M: the gap day's middle. Send to Agent | Proposal |
| Review 5 sessions after the buy | A gap buy not above the buy by now has failed more often than not | Template |
| Trim 33% if 5 sessions after the buy and up 1% from what we paid | A third off once the gap has worked; then the floor moves up to the buy | Template |

*Can't be written:* "not up 30% in the 3 months before the news" and the news itself, which are research.

### Compounder accumulation (`COMPOUNDER_ACCUMULATION`): Secular Compounder

| On a watch | How the level is picked |
|---|---|
| Buy if above $P and on 1.5× normal volume or more and below $C and above the 200-day average | P: the base's pivot; C: 5% past P (expert review 1.0a-5) |
| Buy if within 2% of the 50-day average and the 50-day average is rising and above the 200-day average | A pullback to a rising 50-day (expert review g-pullback-rising) |
| Buy if within 3% of the 200-day average and the 200-day average is rising and above the 200-day average | The deeper pullback, a great business marked down in a long uptrend |
| Review every 30 days | |
| Review if below the 200-day average on the close | Has the business broken, or only its price? |

A gap is not a compounder's buy: the old "back above the 50-day" line was true at once on any stock above both averages, so it bought the day a watch was written and on gaps (expert review 1.0a-5).

The watch has no price end: a business leaves the list when it breaks (the named invalidation, a cut forecast, a margin break), at a look.

| On a holding | How the level is picked | From |
|---|---|---|
| Sell if below $S | S: under the last swing low, at most 15% under the buy, at least the playbook's ATR distance under it | Proposal |
| Review if below the 200-day average on the close | Has the business broken, or only its price? | Template |
| Add if up 7% from what we paid and within 10% of the 52-week high | The second half, the same dollars as the first, never true on the same day as the 15% give-back from the high (expert review 1.0a-4) | Template |
| Review every 30 days | | Kept |

The buy comes in two equal halves: the first sized so a sale at the floor costs the risk per trade, the second the dollars of the filled first buy (`addSize`). There is no take-profit, and no measure reads a valuation.

*Can't be written:* the quality tests and the named invalidation, which the reviews read.

## The others

- **Momentum-leader flag** (`MOMENTUM_FLAG`), on the Tech Leaders analyst (expert review 1.9a):
  - *Watch:* Buy if above $F and on 1.5× normal volume or more and below $C (F: the flag's high; C: 5% above it) · Review every 7 days · Stop watching if below $L on the close (L: the flag's low).
  - *With the buy:* Sell if below $S (S: the flag's low or 8% under the buy, whichever is higher; at least 1 ATR under the buy) · Sell if below $F on the close, sent to the agent at once (a close back inside the flag is a failed flag; a sale on the close beside the floor, review F2-6).
  - *At the fill:* Review 20 sessions after the buy (gone nowhere in a month has failed) · Add if above the 20-day high and on 1.5× normal volume or more, 10 sessions or more after the buy and up 1% from what we paid (half again; the floor stays) · Review every 7 days.
  - No trim: most flags fail small and a few run for months. What a buy expects: +20% from the buy within 30 trading days.
- The oversold bounce, near the 52-week high, estimate revisions, sector rotation (expert review 1.9c–f) and insider cluster buying (1.9b) were deleted. No playbook is only a screen: each carries its own buy. Insider buying stays in each stock's research, and any trigger can watch it (the `insiders` measure).

## 9.5, as PRs

1. **No hidden timing, no status-based meaning.**
   - Delete `watchedFloorOnClose` (`types.ts`, the trigger evaluator, `live-evaluate.ts`, `TriggerPill.tsx`). A Stop watching line saves its own "only on the close" setting, the same setting any typed price has, and the pill and the dialog show it.
   - Stop watching becomes its own stored action. Delete the "sells" label switch in `describe.ts`, the evaluator's sale-on-a-watch branch (`stop-watching.ts`), and the schema's DEMOTE → EXIT mapping. A "Sell if" line exists only on a holding.
   - One data update, so nothing fires differently: the 8 watch sale lines on the live account get the Stop watching action and their "only on the close" setting, and the one stored DEMOTE becomes Stop watching.
   - **The sell price moves onto the proposal.** `place_trade` takes `sell_if_below` with its reason from the agent. Until PR 3 makes it a template, the agent reads it from the setup's sell rule. `place_trade` stops reading it off the stock's triggers (`planOfRow`). The fill writes the approved price as "Sell if below $S", as it already does for the proposal's price, and removes the Stop watching lines. So a watch line never becomes a sale, even for one PR.
2. **A playbook is a list of trigger templates.**
   - **The shape.** Each playbook stores its triggers in the shape the analyst's Triggers tab uses, plus one field: when the trigger is written (on a watch, with the buy proposal, or at the fill). The pre-catalyst's in-window lines are watch templates that the run answering its 70-day review writes.
   - **Prices.** A price in a template is a named chart level (`{pivot}`, `{swingLow}`, `{priorHigh}`, `{gapDayLow}`, …), the same `{placeholder}` mechanism the buy template already uses. A number that depends on the buy (the breakout's one-risk percent) is named the same way. The agent fills it, with its reason, when it writes the trigger.
   - **Storage.** Templates are stored on the account, the way the account's own rules are (`Account.triggers` + `triggersSeededAt`): seeded once from this spec's tables, then the owner's to edit. For anything a template now carries (the chase limit, the partial, the time limit, the beat-and-fade switch), they replace `Account.setupOverrides`. The ATR distance, the widest sell distance and the risk multiplier stay as numbers.
   - **Settings.** Settings → Playbook shows and edits the templates with the same trigger form the analyst's Triggers tab uses. The thesis shows its playbook.
   - **Deleted.** The hardcoded exits in `setup-exits.ts`. The prose fields in `setups.ts` that become templates (`stop`, `target`, `trail`, `time`, `manage`). The horizon clock (`defaultTriggersForHorizon`, `CADENCE_DAYS_BY_HORIZON`, and their two fallbacks: the shown review date in `defaults.ts`, and `watchlist.actions.ts`), because each playbook's review clock is a template. What stays prose (preconditions, confirmation) is research guidance, never a trigger.
   - **One reader.** The Writer, the trigger run, the fill and `update_thesis` all read the one list. `update_thesis` is included because it writes the exits when a review names the setup on a stock we hold (`heldSetupExitOps`). Nothing else writes a playbook trigger.
3. **The writers use the list.**
   - The Writer writes the watch templates.
   - The trigger run fills the proposal templates when it proposes the buy: "Sell if below $S", now read from the playbook's template, plus the take-profit and the breakout's one-risk review. `place_trade` takes each price with its reason, and the proposal shows each as its trigger.
   - The fill removes the buying-window reviews. It writes the approved take-profit with its template's action ("Trim 50% if above", where today a new upper price lands as a review), and writes the fill templates.
   - A sale back to watch removes the Sell lines and writes the watch templates.

**Rough size, in net app code:**

| PR | Size | Lines |
|---|---|---|
| 1 | Small | About +260 / −180, plus a one-time data update for 9 lines |
| 2 | Large, the bulk | About +700 / −900. Adds a column, the seed and the form reuse; deletes `setup-exits.ts`, about 300 lines of `setups.ts` prose and manage fields, the overrides a template now carries, and the horizon clock |
| 3 | Medium | About +350 / −200 |

## Checked against recent trades

These lines were replayed on real daily prices against the last five sales, three passed stocks and five watched ones:

- **A sell line at the swing low matters.** One pre-catalyst holding sold at its swing low three days before a 20% gap down; it is about 40% under the buy today.
- **A falling 50-day isn't a pullback.** "Within 2% of the 50-day" on a falling average would have bought a watched stock that is down more than 40% since.
- **A reclaim written once goes stale.** Moved weekly to the 20-day high, one pre-catalyst watch would have bought its run-up, about 12% higher today.

## Decided

1. **The take-profit for the breakout, PEAD and the pullback** is at the prior high above the buy, or twice the risk above the buy when there is no prior high.
2. **A pre-catalyst trade sells 7 days before the event date.**
3. **"Stop when buying" stays:** the owner's switch in Settings → Triggers. When on, it applies at the fill after the approved sell price is written.
