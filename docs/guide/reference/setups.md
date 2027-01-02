# Playbooks

**Every playbook, with its rules.** All 8, each in the same shape: its words (what it is, what qualifies, how to read it, its rules) and its triggers.

This file is built from `SETUPS` in `lib/agent/knowledge/setups.ts`; don't edit it by hand. These are the defaults: an account sees each playbook's triggers in Settings → Playbook (`lib/agent/knowledge/playbooks.ts`; the seed is `playbook-templates.ts`), and can change its floor trigger's closest distance there (`setup-overrides.ts`). A `{name}` in a trigger is a chart price the run fills when it writes the trigger. How an analyst picks its playbooks is [Analysts](../concepts/analysts.md); how the Writer uses one is [the Writer](../agents/writer.md).

A playbook's triggers say what it is looking for. A Review trigger's reason can name the playbook the stock moves onto when what it sees is real: naming another playbook takes the old one's lines off and puts the new one's on, each priced from today's chart; a line that can't be priced today is left off, and the reply says which.

## Base breakout

`BASE_BREAKOUT`

Buy the day a stock in a long uptrend clears the high of a tight base of 4 or more weeks on heavy volume, at most 5% past it. Sell on a close back under the base's high, or the moment it trades under the base's low, and trim a third on the way up; held for weeks to months. A base that tightens under a clear ceiling means the sellers are used up, and a breakout on heavy volume is the big funds buying what is left.

**What qualifies:**

- A long uptrend: the price above its 50-day average, the 50-day above the 150-day, the 150-day above the 200-day and the 200-day higher than 20 sessions ago, within 25% of the 52-week high, 30% or more off the 52-week low, and ahead of the S&P over both 3 and 6 months
- A base on the chart's Base line: 20+ sessions inside a 15% range, its last 10 sessions tighter than the base
- The next report at least 10 trading days away
- The market in an uptrend: the S&P over its 50-day, or turned up (its first close back over its 20-day since its low); breakouts fail most in a falling market

**How to read it:**

- A real breakout holds above the base's high; a poke that slips back is not one
- Breakout-day volume below average is a breakout that may not hold

**Its rules:**

- Sized at the analyst's trade size, full or half, the analyst's call on each buy; an add is half
- Adds on strength only: a second buy on a new base above the first, never below what we paid
- A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, otherwise it is sold before it
- As it works, the floor moves up under each new tight stretch, keeping part of the gain
- A stock up 20% within 3 weeks of the buy is a leader: it is held 8 weeks, untrimmed, and its floor moves only under a new tight stretch
- A broken floor sells at the floor, a market flush included
- After a sale, it is watched again for a new base

**Triggers on a watch:**

- Buy if above {pivot} and on 1.5× normal volume or more and below {pivotChase}. The base's pivot plus 0.1–0.3%, and at most 5% past it.
- Review every 7 days. The base can extend and its pivot move.
- Stop watching if below {baseLow} · only on the close. The base's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The base's low, at least a normal day's move (1 ATR) under the buy. A tighter floor under the base's last tight stretch is the run's to name.
- Sell if below {pivot} · only on the close. A close back under the pivot is a failed breakout: sell it before the floor.
- Trim 33% if above {pivotExpected}. A third at what the buy expects.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.
- Review 20 trading days after the buy. No progress in 10–20 sessions is a failed breakout.

## Momentum-leader flag

`MOMENTUM_FLAG`

Buy the day a leader that just ran 30% or more clears the high of a short, shallow flag on heavy volume, at most 5% past it. Sell on a close back inside the flag, or the moment it trades under the flag's low; no trim, held for the whole run, weeks to months. Most flags fail small and a few run for months, so the ones that work are held untrimmed to pay for the rest.

**What qualifies:**

- Its last leg rose 30% or more in about 3 months
- Above its 50- and 200-day averages
- Paused at least 3 sessions off its 20-day high, and no more than 25% under it
- An average daily range of 3% or more
- The next report at least 10 trading days away

**How to read it:**

- It clears the flag's high on a day the range widens upward, and holds

**Its rules:**

- Sized at the analyst's trade size, full or half, the analyst's call on each buy; an add is half
- Adds on strength only: half again on its next new high, never below what we paid
- In a cautious market, a leader still near its 52-week high and ahead of the S&P over the month is bought at half on the market's turn up (the S&P's first close back over its 20-day since its low)
- A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, otherwise it is sold before it
- As it works, the floor moves up under each new flag's low, keeping part of the gain
- A broken floor sells at the floor, a market flush included
- After a sale, it is watched again for a new flag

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

Buy above the gap day's high, at most 5% past it, sell under its low, take a third off after a week; held for weeks. A real news gap on heavy volume starts a move of months, because big funds need weeks to buy in.

**What qualifies:**

- Not up 30% or more in the 3 months before the news
- A gap of 8% or more at the open, on at least 3× normal volume
- News that changes next year's numbers: a report with sales up 15% or more from a year earlier and guidance raised, an approval, or a contract large against sales; never an offer to buy the company

**How to read it:**

- It trades above the gap day's high within 10 trading days, without a close under the gap day's low
- A breakaway earnings gap fills within a month less than 30% of the time: the gap filling is the gap failing

**Its rules:**

- Buys half the analyst's trade size: the playbook is still proving itself here
- Adds nothing: the gap is bought once
- Its next report is a new event: it goes through only when up at least its risk; otherwise it is sold before it
- Once the third comes off, the floor moves up to the buy
- A broken floor sells at the floor, a market flush included
- After a sale, it is watched again only on a new gap of its own

**Triggers on a watch:**

- Review if gapped up 8% or more and on 3× normal volume or more. The run reads the news and writes the triggers below.
- Buy if above {gapDayHigh} and below {gapDayHighChase}. The gap day's high, and at most 5% past it.
- Review every 7 days. The first Review moves the levels to the finished gap day. Two weeks with no buy and the gap has become a base: the run writes the stock on another of the analyst's playbooks that fits, or lets it go.
- Stop watching if below {gapDayLow} · only on the close. The gap day's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The gap day's low, at least a normal day's move (1 ATR) under the buy.
- Review if below {gapDayMid} · only on the close. The gap day's middle, on the holding.

**Triggers at the fill:**

- Review 5 trading days after the buy. A gap buy not above the buy by now has failed more often than not: the run decides whether to sell before the floor.
- Trim 33% if 5 trading days after the buy and up 1% from what we paid. A third off once the gap has worked for 5 trading days; then the floor moves up to the buy.

## Post-earnings drift

`PEAD`

Buy while the stock holds above the middle of a strong report day, sell under that day's low, and hold to the next report with no trim; held for weeks. The market takes weeks to price a big surprise, so a report it bought hard on heavy volume keeps drifting, and the bigger that day's move, the further it drifts.

**What qualifies:**

- Reported 1 to 3 trading days ago: the buy is made in those days, and past them the playbook no longer applies
- An EPS surprise of 5% or more and a revenue beat; guidance raised
- The report day (the first session that traded the news) closed above the close before the report, beat the S&P that day, and traded at least 2× the 20-day average volume. Judge it only once that day has closed
- Not already 10% or more past the report day's middle
- Never a beat the market sold: a beat that gaps down is a fade signal, not a buy

**How to read it:**

- The surprise and the guidance confirmed from the release or the transcript
- A 20% report day is the best of it, not too late
- A buy more than 10% past the report day's middle is a chase
- A beat with flat or vague guidance is a weak drift
- Estimates revised up in the last four weeks, with Wall Street's average target well above the price, back a bullish outlook
- Estimates not revised up in the 1–10 days after the report is a drift that isn't coming

**Its rules:**

- Sized at the analyst's trade size, full or half, the analyst's call on each buy
- Adds nothing: the drift is bought once and held to the next report
- Goes through the next report only when up at least its risk; otherwise it is sold before it
- After a report, a gap down on heavy volume that closes near the day's low sells, beat or miss: that is how a drift reverses
- The floor stays at the report day's low until new structure forms above it
- A broken floor sells at the floor, a market flush included
- After a sale, it is let go until its next report

**Triggers on a watch:**

- Buy if above {reportDayMid} and within 3 trading days after the report's first trading day. The report held: above the report day's middle.
- Review every 7 days. The first one after day 3 re-writes the stock on the pullback playbook or lets it go.
- Stop watching if below {reportDayLow} · only on the close. The report day's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The report day's low, at least a normal day's move (1 ATR) under the buy.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.

## Pullback to a rising moving average

`MA_PULLBACK`

Buy the day a leader in a long uptrend, above its 200-day average, turns up within 2% of its rising 50-day average, the average its pullbacks have held. Sell a normal day's move under the 50-day, or on a heavy-volume down day that closes under it; back at the prior high, it is a breakout point, and the agent decides whether to hold, add or move it to Base breakout. Held for weeks to a few months: most buys that fail do it in the first two weeks, and the few that work run for two or three months, so those are held. Big holders buy more on quiet dips in a stock they want, so the 50-day its pullbacks have held is where they step in again.

**What qualifies:**

- A long uptrend: the price above its 50-day average, the 50-day above the 150-day, the 150-day above the 200-day and the 200-day higher than 20 sessions ago, within 25% of the 52-week high, 30% or more off the 52-week low, and ahead of the S&P over both 3 and 6 months
- Never a stock under a falling 200-day average: that is a downtrend, and its pullbacks are rallies to sell
- The first or second pullback to the 50-day since the stock broke out: touches with no new high between them are one pullback, and a third is late
- The pullback comes on below-average volume, not above: heavy volume on the way down is big holders selling

**How to read it:**

- The best are the market's strongest stocks: of two pullbacks, the stronger stock is the one to buy
- A light-volume dip a little under the 50-day that comes back over it is a normal test, not a break
- A leader far above its 50-day is not this trade: say which other buy it is near, a base or a flag, rather than only waiting for the 50-day
- A buy more than 5% above the price its buy line fired at is a chase
- A pullback on rising volume is the pullback failing

**Its rules:**

- Sized at the analyst's trade size, full or half, the analyst's call on each buy; an add is half
- Adds on strength only: the next pullback to the rising 50-day that holds, once the buy is up, never below what we paid
- A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, otherwise it is sold before it
- As it works, the floor moves up under each higher low on the 50-day, keeping part of the gain
- A broken floor sells at the floor, a market flush included
- After a sale, it is watched again at its next pullback to a rising 50-day

**Triggers on a watch:**

- Buy if within 2% of the 50-day average and the 50-day average is rising and above the 200-day average and up 1% from yesterday's close. The day the stock turns up off its rising 50-day, the average its pullbacks held, in a long uptrend.
- Review every 7 days. Is it still a leader, and is the pullback still quiet?
- Stop watching if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close. A close below the 50-day on volume ends the pullback.

**Triggers with the buy:**

- Sell if below {sellPrice}. A normal day's move (1 ATR) under the average bought, or under the buy if that is lower.
- Review if above {priorHigh}. The prior high the pullback came from, a breakout point: hold, add, or move it to Base breakout.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.
- Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close. A close below the 50-day on volume: the pullback is over.
- Review 20 trading days after the buy. A month in and not back at its prior high: is it still a leader, or has the money moved on?

## Pre-catalyst run-up (PDUFA and dated binaries)

`PRE_CATALYST`

Buy at half size 70 to 21 calendar days before the date of a yes-or-no decision, on a new 20-day high, and sell 7 days before the date, or under the last swing low; held for weeks. Holding through the answer is a choice made on purpose, at a size that survives a 60% fall. Investors bid a stock up into a known date, so the run-up pays without betting on the answer. A stock falling into its date is often the market pricing a no.

**What qualifies:**

- A yes-or-no decision on a date a regulator or the company has set: an FDA decision, an advisory committee vote, a dated trial readout. A guided window ("first half of 2027"), an earnings report, a merger closing or an index change is not one
- A positive advisory-committee vote if one happened
- Cash runway past the decision, and no stock sale waiting: a company that has run into its date often sells stock before the answer
- A company worth under $1B with a single drug qualifies only when the decision is a supplemental approval or a label expansion, never its first approval
- A decision big enough to move the stock: one that is a small part of a large company's business brings no run-up

**How to read it:**

- Nothing in the stock's own news since the watch was written that changes the odds of a yes
- No peer's decision on the same kind of drug went against it: a read-across from a peer's no is the run-up failing
- A new 20-day high inside the window is the run-up starting, and the buy: being near its 52-week high or well over its 20-day average doesn't make it late. A buy more than 5% past that new high is a chase
- A stock falling inside the window is left alone, however good the data: a bounce isn't the run-up. It is a buy when it makes a new 20-day high
- A run-up that stalls inside the window is one that isn't coming

**Its rules:**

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

Buy a great business at a fair price, in two equal halves, while it is in a long uptrend: on a quiet pullback to its rising 50-day, a deeper one to its rising 200-day, or a clean breakout. Sell under its last swing low; held for years. A business that earns high returns on its capital keeps adding to what the stock is worth, so time in it is the edge.

**What qualifies:**

- Return on capital (operating income ÷ (total assets − current liabilities)) averaged at least 20% over the last five fiscal years, with no year under 15%. Where most of that capital is goodwill and intangibles, what it paid for the companies it bought, the bar is read on tangible capital (the same without them): what the business itself earns. The return with them is what its purchases earn, and the case says whether they are earning their price
- Free cash flow at least 80% of net income over those five years
- The latest gross margin within 5 points of its five-year high, where the company reports one
- Earnings per share that can grow about 10% a year or more for the next five years, from sources the case names: prices, volumes, new products, room to reinvest, fewer shares

**How to read it:**

- The price, as what it pays a year from here: the growth in earnings per share the case can name, plus the dividend yield. Count no rise in its P/E, and take off for a fall where the P/E is well above where the stock has usually traded. About 10% a year or more is a fair price; under that it waits, and the note names the price that would pay it. A P/E on its own, or a strong few months, doesn't say a price is too high
- When a buy fires and the case hasn't changed, the pullback it waited for is the reason to buy: it needs no fresh news, and a percent or two either way is nothing on a holding of years
- The case intact: a stock at new highs on a working case is working, not extended
- A bad quarter or a marked-down stock is a question: has the business broken, or only its price? A business that still clears every line at a lower price is a better buy, once the stock is back above its rising 200-day
- Failure is the business, never the price: the named invalidation, a guidance cut, a margin break. A watch ends at a Review of the business

**Its rules:**

- Buys in two equal halves: the first buy is half the analyst's trade size, and its add on strength is the second half, once the stock is up 7% from the buy and within 10% of its 52-week high
- Adds on weakness too, lowering the average: when the fall is the market's or its group's and not the company's, every line of the case and its KPIs hold, and the stock is still above its rising 200-day average. Never while it trades under its floor
- Holds through a report, and buys before one: the half first buy is its answer to a quarter nobody can call, so a report ahead is no reason to wait. After a report, a gap down on heavy volume that closes near the day's low keeps it only if every line of the case cleared, with the floor under that day's low
- Never trims or sells because the price has gone up, and keeps its playbook's floor: it never raises the floor to lock in a gain. A give-back from the high is sold by its analyst's sale rules, not by this playbook
- In a market flush that leaves it far under its floor, it sells the first bounce, not the low: the Review that finds it there puts the sale on at once, at the broken floor or the 20-day average, whichever is nearer
- After a sale, when the case survived, it is watched again on its pullback to a rising 50-day or 200-day average

**Triggers on a watch:**

- Buy if above {pivot} and on 1.5× normal volume or more and below {pivotChase} and above the 200-day average. Above the base's high on heavy volume, at most 5% past it, in a long uptrend.
- Buy if within 2% of the 50-day average and the 50-day average is rising and above the 200-day average. A pullback to a rising 50-day average, in a long uptrend.
- Buy if within 3% of the 200-day average and the 200-day average is rising and above the 200-day average. The deeper pullback, to a rising 200-day average: a great business marked down while its long uptrend holds.
- Review every 30 days. A monthly Review of the business between reports.
- Review if below the 200-day average · only on the close. The long uptrend is in doubt: has the business broken, or only its price?

**Triggers with the buy:**

- Sell if below {sellPrice}. Under the last swing low the stock held at least the playbook's distance under the buy: a business held for years gets room past its ordinary days, and the half first buy, not a nearer floor, keeps the dollars small.

**Triggers at the fill:**

- Review every 30 days. The watch's clock, kept on the holding.
- Review if below the 200-day average · only on the close. The long uptrend is in doubt: has the business broken, or only its price? A price alone is no reason to sell.
- Add if up 7% from what we paid and within 10% of the 52-week high. The second half, once the stock proves itself near its high, never on a bounce inside a fall.

## Leader after a sector sell-off

`SECTOR_SELLOFF_LEADER`

Buy at half size, on the close, the day a leader knocked down with its whole group, on no news of its own, closes back over its 20-day after a higher low, once its group's fund has closed back over its own 20-day too. Sell under that higher low; add half on its close back over the 50-day; held for weeks to months. A fall that is the group's and not the company's tends to come back, and the few big runs pay for many small losses.

**What qualifies:**

- Up 50% or more in the year to its 52-week high, set in the last 6 months: a leader before the fall
- 20% or more under that high since
- Its group's fund (its GICS industry's, else its sector's) fell 10% or more from its own high over the same weeks, and the stock fell no more than 2.5 times as much: it fell with its group, not alone
- Its 200-day average not falling: under a falling 200-day it is a downtrend, not a sell-off
- No bad news of its own: a guidance cut, a lost customer, an accounting question or a probe makes the fall the company's, and the stock no longer qualifies

**How to read it:**

- Nothing in the stock's own news since the watch was written that makes the fall the company's
- The group's fund turning with it, not the stock alone
- A buy more than 5% past the close back over the 20-day is a chase

**Its rules:**

- Buys half the analyst's trade size: the playbook is still proving itself here
- Adds once, half the trade size, on its first close back over the 50-day on heavy volume, on a day it rises, above the buy; the floor stays where the buy put it
- A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, otherwise it is sold before it
- Back over its 50-day, the analyst's own sale rules for a leader take over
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
- Add if above the 50-day average · only on the close and on 1.5× normal volume or more and up 1% from yesterday's close and 5 trading days after the buy and up 1% from what we paid. Half again on the first close back over the 50-day on heavy volume, on a day it rises, 5 or more trading days after the buy and above it: the big buyers are back. The floor stays where the buy put it.
- Review if 30 trading days after the buy and below the 50-day average · only on the close. Not back over its 50-day 30 trading days after the buy: the turn is taking too long.
