# Playbooks

**Every playbook, with its rules.** The 8 trade playbooks, the kinds of trade an analyst can take, then the 4 watching playbooks, one per analyst, that a watched stock waits on until a way in starts. Each is two parts: its words (what it is, what qualifies, how to read it, its rules) and its triggers.

This file is built from `SETUPS` in `lib/agent/knowledge/setups.ts`; don't edit it by hand. These are the defaults: an account sees each playbook's triggers in Settings → Playbook (`lib/agent/knowledge/playbooks.ts`; the seed is `playbook-templates.ts`), and can change its floor trigger's closest distance there (`setup-overrides.ts`). A `{name}` in a trigger is a chart price the run fills when it writes the trigger. How an analyst picks its playbooks is [Analysts](../concepts/analysts.md); how the Writer uses one is [the Writer](../agents/writer.md).

Each trade playbook carries its own buy condition. A watching playbook's triggers only ask for a look: when one decides a way has started, the stock moves onto that way's trade playbook.

## Base breakout

`BASE_BREAKOUT`

A stock in a long uptrend that has moved sideways for 4 or more weeks in a tightening range under a clear ceiling, bought the day it breaks out on heavy volume. A trade of weeks to months: it expects 20% above the pivot in about 8 weeks, where a third comes off, and a close back under the pivot is a failed breakout.

**What qualifies:**

- A long uptrend: the price above its 50-day average, the 50-day above the 150-day, the 150-day above the 200-day and the 200-day higher than 20 sessions ago, within 25% of the 52-week high, 30% or more off the 52-week low, and ahead of the S&P over both 3 and 6 months
- A base on the chart's Base line: 20+ sessions inside a 15% range, its last 10 sessions tighter than the base
- The next report at least 10 trading days away
- The market in an uptrend: the S&P over its 50-day, or turned up (its first close back over its 20-day since its low); breakouts fail most in a falling market

**How to read it:**

- A real breakout is above the pivot and holding, not a poke that slips back
- Breakout-day volume below average is a breakout that may not hold

**Its rules** (size, adds, a report, the floor, a flush, after a sale):

- Sized at the analyst's trade size, full or half, the analyst's call on each buy; an add is half
- Adds on strength only: a second buy on a new base above the first, never below what we paid
- A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it
- As it works, the floor moves up under each new tight stretch, keeping part of the gain
- A broken floor sells at the floor, a market flush included
- After a sale, it is watched again for a new base and its pivot

**Triggers on a watch:**

- Buy if above {pivot} and on 1.5× normal volume or more and below {pivotChase}. The base's pivot plus 0.1–0.3%, and at most 5% past it.
- Review every 7 days. The base can extend and its pivot move.
- Stop watching if below {baseLow} · only on the close. The base's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The base's low, at least a normal day's move (1 ATR) under the buy. A tighter floor under the base's last tight stretch is the run's to name.
- Sell if below {pivot} · only on the close. A close back under the pivot is a failed breakout: sell it before the floor.
- Trim 33% if above {pivotExpected}. A third at what the buy expects. A stock that gets here within 3 weeks of the buy is a leader: hold it 8 weeks and leave this trim.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.
- Review 20 trading days after the buy. No progress in 10–20 sessions is a failed breakout.

## Momentum-leader flag

`MOMENTUM_FLAG`

A leader whose last leg ran 30% or more pauses in a short, shallow flag above its rising averages, and is bought the day it clears the flag's high on heavy volume, at most 5% past it. A buy expects 20% within about 6 weeks. Most flags fail small and a few run for months, so it takes no trim and is held for the run; a close back inside the flag or the flag's low sells it.

**What qualifies:**

- Its last leg rose 30% or more in about 3 months
- Above its 50- and 200-day averages
- Paused at least 3 sessions off its 20-day high, and no more than 25% under it
- An average daily range of 3% or more
- The next report at least 10 trading days away

**How to read it:**

- It clears the flag's high on a day the range widens upward, and holds

**Its rules** (size, adds, a report, the floor, a flush, after a sale):

- Sized at the analyst's trade size, full or half, the analyst's call on each buy; an add is half
- Adds on strength only: half again on its next new high, never below what we paid
- In a cautious market, a leader still near its 52-week high and ahead of the S&P over the month is bought on the market's turn up (its first close back over its 20-day since its low) at half, without waiting for risk-on
- A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it
- As it works, the floor moves up under each new flag's low, keeping part of the gain
- A broken floor sells at the floor, a market flush included
- After a sale, it is watched again for a new flag's high

**Triggers on a watch:**

- Buy if above {flagHigh} and on 1.5× normal volume or more and below {flagHighChase}. The flag's high, and at most 5% past it.
- Review every 7 days. Re-checks the flag.
- Stop watching if below {flagLow} · only on the close. The flag's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The flag's low, at least a normal day's move (1 ATR) under the buy. A tighter floor under the flag's last tight days is the run's to name.
- Sell if below {flagHigh} · only on the close. A close back inside the flag is a failed flag: sell it before the floor.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.
- Review 20 trading days after the buy. A flag that has gone nowhere in a month has failed; one that is working is held for the run.
- Add if above the 20-day high and on 1.5× normal volume or more and 10 trading days after the buy and up 1% from what we paid. Half again on the holding's next new high, 10 or more sessions after the buy and above it. The floor stays where the buy put it.

## Episodic pivot / earnings gap

`EPISODIC_PIVOT`

A neglected stock reprices on unexpected news with volume many times average; institutions need weeks to build positions, so real gaps start multi-month moves, and breakaway earnings gaps fill within a month under 30% of the time. A trade of weeks: bought above the gap day's high, sold under its low, a third off after a week. A buy expects 25% within about 30 trading days.

**What qualifies:**

- Not up 30% or more in the 3 months before the news
- A gap of 8% or more at the open, on at least 3× normal volume
- News that changes next year's numbers: a report with sales up 15% or more from a year earlier and guidance raised, an approval, or a contract large against sales; never an offer to buy the company

**How to read it:**

- It trades above the gap day's high within 10 trading days, without a close under the gap day's low
- A buy more than 5% past the gap day's high is a chase: wait for the next line
- The gap filling is the gap failing

**Its rules** (size, adds, a report, the floor, a flush, after a sale):

- Buys half the analyst's trade size until 20 of our own gap buys beat the market: the playbook is still proving itself here
- The buy sits on the gap day's high, a line the report day drew, and stays there while the stock shows whether the news holds; a % move from yesterday's close is a new price after every close, so as a buy it waits for one day's move, not for the news to hold
- Adds nothing: the gap is bought once, and a third comes off once it works
- Bought after its news; its next report is a new event, gone through only when up at least its risk
- Once the third comes off, the floor moves up to the buy
- A broken floor sells at the floor, a market flush included
- After a sale, it is watched again only on a new gap of its own

**Triggers on a watch:**

- Review if gapped up 8% or more and on 3× normal volume or more. The run reads the news and writes the triggers below.
- Buy if above {gapDayHigh}. The gap day's high.
- Review every 7 days. The first look moves the levels to the finished gap day. Two weeks with no buy and the gap has become a base: the run writes the stock on another of the analyst's playbooks that fits, or lets it go.
- Stop watching if below {gapDayLow} · only on the close. The gap day's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The gap day's low, at least a normal day's move (1 ATR) under the buy.
- Review if below {gapDayMid} · only on the close. The gap day's middle, on the holding.

**Triggers at the fill:**

- Review 5 trading days after the buy. A gap buy not above the buy by now has failed more often than not: the run decides whether to sell before the floor.
- Trim 33% if 5 trading days after the buy and up 1% from what we paid. A third off once the gap has worked for 5 trading days; then the floor moves up to the buy.

## Post-earnings drift

`PEAD`

A report the market took hard and higher, on heavy volume, keeps drifting for weeks; the bigger that day's move, the stronger the drift, so a 20% day is the best of the setup, not too late. Bought while the stock holds above the report day's middle, sold under that day's low, and held to the next report, about 60 trading days, with no trim on the way. A buy expects twice its risk in that time. When the next report is near, a holding up at least its risk may be held through it; one that isn't is sold before it.

**What qualifies:**

- Reported 1 to 3 trading days ago: the drift's buy is made in those days, and past them the setup no longer applies
- An EPS surprise of 5% or more and a revenue beat; guidance raised
- The report day (the first session that traded the news) closed above the close before the report, beat the S&P that day, and traded at least 2× the 20-day average volume. Judged once that day has closed: a pick made before it trades has nothing to judge yet
- Not already 10% or more past the report day's middle
- Never a beat the market sold: a beat that gaps down is a fade signal, not a buy

**How to read it:**

- The surprise and the guidance confirmed from the release or the transcript
- A buy more than 10% past the report day's middle is a chase
- A beat with flat or vague guidance is a weak drift
- Estimates not revised up in the 1–10 days after the report is a drift that isn't coming

**Its rules** (size, adds, a report, the floor, a flush, after a sale):

- Sized at the analyst's trade size, full or half, the analyst's call on each buy
- The buy sits on the report day's middle, a line the report day drew, and stays there while the stock shows whether the report holds; a % move from yesterday's close is a new price after every close, so as a buy it waits for one day's move, not for the report to hold
- Adds nothing: the drift is bought once and held to the next report
- Estimates revised up in the last four weeks, with Wall Street's average target well above the price, back a bullish outlook
- Goes through the next report only when up at least its risk, else it is sold before it
- After a report, a gap down on heavy volume that closes near the day's low is a sale, beat or miss: a drift reverses that way
- The floor stays at the report day's low until new structure forms above it
- A broken floor sells at the floor, a market flush included
- After a sale, it is let go until its next report

**Triggers on a watch:**

- Buy if above {reportDayMid}. The report held: above the report day's middle.
- Review every 7 days. The first one after day 3 re-writes the stock on the pullback playbook or lets it go.
- Stop watching if below {reportDayLow} · only on the close. The report day's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The report day's low, at least a normal day's move (1 ATR) under the buy.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.

## Pullback to a rising moving average

`MA_PULLBACK`

A leader in a confirmed uptrend, bought on the day it turns up off the rising average its pullbacks have held, with the floor a normal day's move under that average. A trade of weeks to a few months: it expects the prior high in about 10 trading days, where half comes off, and a close under the 50-day on heavy volume ends it.

**What qualifies:**

- A long uptrend: the price above its 50-day average, the 50-day above the 150-day, the 150-day above the 200-day and the 200-day higher than 20 sessions ago, within 25% of the 52-week high, 30% or more off the 52-week low, and ahead of the S&P over both 3 and 6 months
- Never a stock under a falling 200-day average: that is a downtrend, and its pullbacks are rallies to sell
- The first or second pullback to the average since the stock broke out
- The pullback comes on below-average volume, not above: heavy volume on the way down is big holders selling

**How to read it:**

- The 50-day still rising, and the pullback on below-average volume
- A buy more than 5% past the price its buy trigger fired at is a chase
- A pullback on rising volume is the pullback failing

**Its rules** (size, adds, a report, the floor, a flush, after a sale):

- Sized at the analyst's trade size, full or half, the analyst's call on each buy; an add is half
- Bought at the turn up off the average, never on the falling day; under a falling 200-day it is left alone
- Adds on strength only: the next pullback to the rising average that holds, once the buy is up, never below what we paid
- A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it
- As it works, the floor moves up under each higher low on the average, keeping part of the gain
- A broken floor, or a close below the 50-day on heavy volume on a down day, sells, a market flush included
- After a sale, it is watched again at its next pullback to a rising average

**Triggers on a watch:**

- Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close. The day the stock turns up off the average its pullbacks held, in a long uptrend; the 20-day for a leader that never comes back to its 50-day.
- Review every 7 days. Re-checks that the average is still rising.
- Stop watching if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close. A close below the 50-day on volume ends the pullback.

**Triggers with the buy:**

- Sell if below {sellPrice}. A normal day's move (1 ATR) under the average bought, or under the buy if that is lower.
- Trim 50% if above {priorHigh}. The prior high the pullback came from.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.
- Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close. A close below the 50-day on volume: the pullback is over.
- Review 10 trading days after the buy. 10 sessions to reclaim the prior high.

## Pre-catalyst run-up (PDUFA and dated binaries)

`PRE_CATALYST`

A dated yes-or-no decision. Trade the run-up: buy a new 20-day high 70 to 21 days before the date at half size, and sell 7 days before it, never holding the coin flip by accident; or hold through at a size that survives a 60% fall. A run-up buy expects 20% by its sale.

**What qualifies:**

- A yes-or-no decision on a date a regulator or the company has set: an FDA decision, an advisory committee vote, a dated trial readout. A guided window ("first half of 2027"), an earnings report, a merger closing or an index change is not one
- A positive advisory-committee vote if one happened
- Cash runway past the decision
- Sub-$1B single-asset names: supplemental approvals and label expansions only

**How to read it:**

- Nothing in the stock's own news since the watch was written that changes the odds of a yes
- No peer's decision on the same kind of drug went against it: a read-across from a peer's no is the run-up failing
- A buy more than 5% past the new 20-day high is a chase
- A run-up that stalls inside the window is one that isn't coming

**Its rules** (size, adds, a report, the floor, a flush, after a sale):

- Buys half the analyst's trade size: the run-up is a bet into a yes-or-no decision. Held through the decision, a 60% fall may cost at most 0.5% of the account: about a quarter of a run-up position
- Adds nothing: the run-up is sized once
- An earnings report inside the window is not the decision: the decision date rules the trade
- A broken floor sells at the floor, a market flush included
- After the decision, an approval can start a new trade on another playbook

**Triggers on a watch:**

- Buy if above the 20-day high and within 70 to 21 days before the event date. A new 20-day high, read live: the market has started pricing the event up.
- Review 70 to 66 days before the event date. The buying window opens.
- Stop watching if below {swingLow} · only on the close. The last swing low.
- Review 1 day after the event date. The decision is out: an approval often starts the next trade.

**Triggers with the buy:**

- Sell if below {sellPrice}. The last swing low that day, at least a normal day's move (1 ATR) under the buy.

**Triggers at the fill:**

- Sell 7 days before the event date. Out before a no can halve the stock overnight. Holding through is the agent's call when it fires.

## Compounder accumulation

`COMPOUNDER_ACCUMULATION`

A great business held for years, bought in two equal halves while it is in a long uptrend, sold at the floor under its last low, or on a 15% give-back from its high while still up on the buy.

**What qualifies:**

- Return on capital (operating income ÷ (total assets − current liabilities)) averaged at least 20% over the last five fiscal years, with no year under 15%
- Free cash flow at least 80% of net income over those five years
- The latest gross margin within 5 points of its five-year high, where the company reports one
- A business that will be structurally more valuable in 3–5 years

**How to read it:**

- The case intact: a stock at new highs on a working case is working, not extended
- Failure is the business, never the price: the named invalidation, a guidance cut, a margin break. A watch ends at a look at the business, because the buys already wait for the stock to be above its 200-day average

**Its rules** (size, adds, a report, the floor, a flush, after a sale):

- Buys in two equal halves: the first buy is half the analyst's trade size, and its add on strength is the second half, once the stock is up 7% from the buy and within 10% of its 52-week high
- Adds on weakness too, lowering the average, when the fall is the market's or its group's and not the company's, every line of the case and its KPIs hold, and the stock is still above its rising 200-day average; never while it trades under its floor
- Holds through a report, with a heads-up 7 days before it, and may buy before one; after a gap down on heavy volume that closes near the day's low it stays only if every line of the case cleared, floored under that day's low
- Keeps its playbook's floor: it never raises the floor to lock in a gain, and sells on the 15% give-back while up
- In a market flush that breaks the floor, it sells the first bounce, not the low: a Sell if above at the broken floor or the 20-day average, whichever is nearer, put on the stock at the look that finds it far under its floor
- After a sale, when the case survived, it is watched again on its pullback to a rising 50-day average

**Triggers on a watch:**

- Buy if above {pivot} and on 1.5× normal volume or more and below {pivotChase} and above the 200-day average. Above the base's high on heavy volume, at most 5% past it, in a long uptrend.
- Buy if within 2% of the 50-day average and the 50-day average is rising and above the 200-day average. A pullback to a rising 50-day average, in a long uptrend.
- Review every 30 days. A monthly look at the business between reports.

**Triggers with the buy:**

- Sell if below {sellPrice}. Under the last swing low, the last low the stock held, at least the playbook's ATR distance under the buy.

**Triggers at the fill:**

- Review every 30 days. The watch's clock, kept on the holding.
- Review 42 trading days after the buy. The business checkpoint.
- Add if up 7% from what we paid and within 10% of the 52-week high. The second half, once the stock proves itself near its high, never on a bounce inside a fall.

## Leader after a sector sell-off

`SECTOR_SELLOFF_LEADER`

A leader knocked down with its whole group, on no news of its own, bought back as the selling ends: its first close over the 20-day once it holds a higher low and its group's fund has turned up too, at half size. The floor goes under the higher low, and its one add is half on its close back over the 50-day. It expects +20% in about 40 trading days, and a few runs pay for many small losses.

**What qualifies:**

- Up 50% or more in the year to its 52-week high, set in the last 6 months: a leader before the fall
- 20% or more under that high since
- Its group's fund (its GICS industry's, else its sector's) fell 10% or more from its own high over the same weeks, and the stock fell no more than 2.5 times as much: it fell with its group, not alone
- Its 200-day average not falling: under a falling 200-day it is a downtrend, not a sell-off
- No bad news of its own: a guidance cut, a lost customer, an accounting question or a probe makes the fall the company's, and this playbook doesn't buy it

**How to read it:**

- Nothing in the stock's own news since the watch was written that makes the fall the company's: news of its own turns the group's fall into the company's
- The group's fund turning with it, not the stock alone
- A buy more than 5% past the close back over the 20-day is a chase

**Its rules** (size, adds, a report, the floor, a flush, after a sale):

- Buys half the analyst's trade size until 20 of our own buys on it beat the market: the playbook is still proving itself here
- Bought on the close back over the 20-day, only once the stock has made a higher low since its low and its group's fund has closed back over its own 20-day; never on the way down
- Adds once, half the trade size, on its first close back over the 50-day on heavy volume, 5 or more trading days after the buy and above it; the floor stays where the buy put it
- A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it
- Back over its 50-day, the analyst's own sale rules for a leader take over; not back over it 30 trading days after the buy, it gets a look
- A broken floor sells at the floor, a market flush included
- After a sale, it is watched again only after a new fall with its group

**Triggers on a watch:**

- Buy if above the 20-day average · only on the close and holding a higher low 3% or more above the 60-day low and its group's fund is above its 20-day average · only on the close. The first close back over the 20-day, once the stock holds a higher low since its low and its group's fund has closed back over its own 20-day: the selling is done in the stock and in its group.
- Review every 7 days. Re-checks that the fall is still the group's and not the company's.
- Stop watching if the 200-day average is falling. A falling 200-day: the sell-off has become a downtrend.

**Triggers with the buy:**

- Sell if below {sellPrice}. Under the higher low, the low the stock held as the selling ended, at least a normal day's move (1 ATR) under the buy and never wider than the analyst's stop.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.
- Add if above the 50-day average · only on the close and on 1.5× normal volume or more and 5 trading days after the buy and up 1% from what we paid. Half again on the first close back over the 50-day on heavy volume, 5 or more trading days after the buy and above it: the big buyers are back. The floor stays where the buy put it.
- Review if 30 trading days after the buy and below the 50-day average · only on the close. Not back over its 50-day 30 trading days after the buy: the turn is taking too long.

# Watching playbooks

## Tech leader watch

`LEADER_WATCH`

The leaders of a new technology cycle, and the companies that supply it, that we want to own. A stock sits here until it gives us one of five ways in, and the way it gives decides the trade, its floor and how we sell. Most weeks a stock here needs nothing; the triggers say when to look.

**What qualifies:**

- Sales up 20% or more on a year ago, and growing faster than a year ago
- Above its 200-day average, with the 200-day rising
- Within 25% of its 52-week high
- Ahead of the S&P over 3 months
- For the sell-off way, the price facts are read as of before its group fell: a leader can drop 30–40% and under its 200-day in a group sell-off

**The ways in** (each moves the stock onto a trade playbook):

- Breakout from a base, onto Base breakout: Four or more weeks sideways (a flat base within about 15%, a cup to a third deep), ending in a tight area on drying volume; it starts on a close above the base's high on heavy volume
- A flag after a run, onto Momentum-leader flag: Up 30% or more in about 3 months, then 3 to 15 quiet days within 10–15% of the high, on light volume; it starts when the stock clears the flag's high on heavy volume
- A gap on news, onto Episodic pivot / earnings gap: Opens 8% or more higher on news that changes next year's numbers, trading at 3× its normal pace; it starts above the high of its first 30 minutes, on the gap day or within 10 trading days
- The first pullback, onto Pullback to a rising moving average: Back to a rising 50-day on light volume after a breakout; it starts the day the stock turns up 1% or more off the average
- Fell with its group, onto Leader after a sector sell-off: 20% or more under its high because its whole group fell, with no news of its own; it starts on its first close back over its 20-day, once it holds a higher low and its group's fund is back over its own 20-day

**How to read it:**

- Read the chart line on its row (basing, running, pulled back, gapped) and the trigger that fired
- A stock already 5% past its buy point is not a way in: wait for its next one, a flag, a new base, a pullback
- When two ways are true at once, take the one whose floor is closer

**When it's done:**

- Done when the reason it led is gone: growth slows two quarters in a row, the product that carried it fades, or its group stops leading

**Triggers on a watch:**

- Review if above the 20-day high and on 1.5× normal volume or more. A base or a flag may be breaking out: check the base, the volume, and how far past the high it is.
- Review if gapped up 8% or more and on 3× normal volume or more. News is repricing it: read the news; the first 30 minutes' high is the line.
- Review if within 2% of the 50-day average and the 50-day average is rising. The first pullback: buy the turn up, not the falling day.
- Review if holding a higher low 3% or more above the 60-day low and its group's fund is above its 20-day average · only on the close. The group's selling may be over: is this the sell-off leader's way in?
- Review if on the report's first trading day. A report can start a gap, break a base, or end the case.
- Review every 14 days. Is it still a leader, and which way is it forming?

## Report watch

`REPORT_WATCH`

Companies whose latest report the market bought on heavy volume. The drift after a strong report runs for weeks, and the bigger the report day, the further it runs. A watch lives from one report to the next: a report that doesn't give us a way in leaves the stock waiting for the next one.

**What qualifies:**

- Beat earnings estimates by 5% or more, beat on sales, and raised guidance
- The report day closed up, beat the S&P that day, and traded at least 2× normal volume; a 15–20% day is the best of it, not too late
- Not already 5% past the report day's high at the first look

**The ways in** (each moves the stock onto a trade playbook):

- The drift, onto Post-earnings drift: It starts when the stock trades above the report day's high within 5 trading days of it
- A report day that gaps 8% or more, onto Episodic pivot / earnings gap: When the news changes next year's numbers by a lot; it starts above the first 30 minutes' high, that day or within 10 trading days. The drift or this, not both
- The second look, onto Pullback to a rising moving average: 1 to 6 weeks after the report day, back to its rising 50-day on light volume, turning up, with the next report 10 or more trading days away

**How to read it:**

- The size of the report day is the edge: a day under 5% is the weakest drift, worth half size or a pass
- A close under the report day's middle says the report isn't holding yet; a close under its low says the drift failed: no drift buy on this report

**When it's done:**

- Ten trading days before the next report, decide: keep it through the report (a new report day can start a new drift) or let it go
- Done when the case breaks, any day

**Triggers on a watch:**

- Review if within 5 trading days after the report's first trading day and above the 20-day high and on 1.5× normal volume or more. The report may be holding: check it trades above the report day's high, the drift's start.
- Review if on the report's first trading day and gapped up 8% or more and on 3× normal volume or more. A gap that big may be a pivot, not only a drift.
- Review if within 2% of the 50-day average and the 50-day average is rising. The second look, if the report day was 1 to 6 weeks ago.
- Review if within 14 days before earnings. Keep it through the report, or let it go.
- Review if on the report's first trading day. A new report can start a new drift.

## Compounder watch

`COMPOUNDER_WATCH`

Businesses that compound for years. We wait for one of three ways in and buy in two halves. The price picks the day; the business decides whether we keep watching.

**What qualifies:**

- Return on capital averaged 20% or more over five years, with no year under 15%
- Free cash flow at least 80% of net income over those years
- Gross margin within 5 points of its five-year high
- A business that will be worth more in 3 to 5 years, said in the thesis

**The ways in** (each moves the stock onto a trade playbook):

- A quiet pullback, onto Compounder accumulation: Within 2% of a rising 50-day, above the 200-day, turning up 1% or more on the day
- A clean breakout, onto Compounder accumulation: Above a base's high on heavy volume, at most 5% past it, above the 200-day
- A market-wide fall, onto Compounder accumulation: The S&P's first close back over its 20-day after a fall of 5% or more, with the stock above its 200-day and the case intact

**How to read it:**

- A great business at new highs is working, not extended
- A stock under a falling 200-day is not a way in: wait

**When it's done:**

- Done when the business breaks (the reason we named, a guidance cut, a margin break), never on a price

**Triggers on a watch:**

- Review if within 2% of the 50-day average and the 50-day average is rising and above the 200-day average. The quiet pullback may be here: buy the turn up.
- Review if above the 20-day high and on 1.5× normal volume or more and above the 200-day average. The clean breakout, if it is above its base's high and at most 5% past it.
- Review if on the report's first trading day. The business checkpoint.
- Review every 90 days. Is the business still one we want to own?

## Event watch

`EVENT_WATCH`

Small and mid-size drug and device companies with a yes-or-no decision on a date set in a filing. We buy the rise into the date at half size and sell before the answer. There are two ways in, both inside the run-up window. Days here are calendar days.

**What qualifies:**

- An FDA decision date, an advisory vote or a dated readout in the company's own filings; never a guided window
- 21 to 70 days away when we buy
- Cash to last past the decision
- A positive advisory vote, if there was one

**The ways in** (each moves the stock onto a trade playbook):

- The run-up, onto Pre-catalyst run-up (PDUFA and dated binaries): A new 20-day high inside the window: the market has started pricing the date
- The dip, onto Pre-catalyst run-up (PDUFA and dated binaries): 10% or more under its 20-day high inside the window, turning up 1% or more on the day, with nothing in its own news that changes the odds

**How to read it:**

- Read the stock's own news before buying a dip: a dip on a peer's bad decision on the same kind of drug is not a dip to buy
- More than 15% under its high, find out why first

**When it's done:**

- Done when the decision is out (unless another dated one follows), or the date slips out of the window
- Done earlier when the case breaks: the FDA asks for more, an advisory committee votes against it, a peer's drug of the same kind is turned down, or the company has to raise money before the decision

**Triggers on a watch:**

- Review 70 to 66 days before the event date. The window opens.
- Review if above the 20-day high and within 70 to 21 days before the event date. The run-up.
- Review if down 10% from the 20-day high and up 1% from yesterday's close and within 70 to 21 days before the event date. The dip.
- Review if the Market Reviewer writes a high note on it. FDA letters and trial results show up first in the news.
- Review 1 day after the event date. The answer is out: end the watch, or set the next date.
