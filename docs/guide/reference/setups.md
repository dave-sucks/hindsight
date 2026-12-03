# Playbooks

**Every playbook, with its rules.** The 12 kinds of trade an analyst can take: what must be true first, the triggers each writes, and when it has failed.

This file is built from `SETUPS` in `lib/agent/knowledge/setups.ts`; don't edit it by hand. These are the defaults: an account sees each playbook's triggers in Settings → Playbook (`lib/agent/knowledge/playbooks.ts`; the seed is `playbook-templates.ts`), and can change its sell distance numbers there (`setup-overrides.ts`). A `{name}` in a trigger is a chart price the run fills when it writes the trigger. How an analyst picks its playbooks is [Analysts](../concepts/analysts.md); how the Writer uses one is [the Writer](../agents/writer.md).

A buy pattern carries its own buy condition. A screen only finds stocks; its buy comes from one of the buy patterns it names.

## Base breakout

`BASE_BREAKOUT` · playbook D1 · a buy pattern · horizons: trade, target

A Stage 2 stock that has moved sideways for 4+ weeks in a tightening range under a clear ceiling, bought the day it breaks out on heavy volume. A trade of weeks to months: it expects 20% above the pivot in about 8 weeks, and a close back under the pivot is a failed breakout.

**Before it applies:**

- Trend Template passes (price above a rising 150- and 200-day, the 50-day above both, within 25% of the 52-week high, 30%+ off the low, beating SPY)
- A base on the chart's Base line: 20+ sessions inside a 15% range, its last 10 sessions tighter than the base
- The next report at least 10 trading days away
- A risk-on market: breakouts fail most in a cautious one

**A buy is confirmed by:**

- Above the pivot and holding, not a poke that slips back

**Triggers on a watch:**

- Buy if above {pivot} and above 1.5× normal volume and below {pivotChase}. The base's pivot plus 0.1–0.3%, and at most 5% past it.
- Review every 7 days. The base can extend and its pivot move.
- Stop watching if below {baseLow} · only on the close. The base's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The base's low or 8% under the buy, whichever is higher; at least 1 ATR under the buy. A tighter floor under the base's last tight stretch is the run's to name.
- Review if below {pivot} · only on the close. A close back under the pivot is a failed breakout: sell it before the floor.
- Trim 33% if above {pivotExpected}. A third at what the buy expects. A stock that gets here within 3 weeks of the buy is a leader: hold it 8 weeks and leave this trim.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.
- Review 28 days after the buy. 20 sessions. No progress in 10–20 sessions is a failed breakout.

**When it's failing:**

- Closes back under the pivot
- Breakout-day volume below average

## Momentum-leader flag

`MOMENTUM_FLAG` · playbook D2 · a buy pattern · horizons: trade

A leader that already ran pulls back in an orderly way and surfs its rising short averages; the next leg starts when the range expands upward.

**Before it applies:**

- Already moved 30–100%+ in 1–3 months (top 1–2% by 1/3/6-month return)
- An average daily range of 3–5% or more
- Orderly pullback: higher lows, tightening range, riding the rising 10/20-day
- Dollar volume enough to fill the seat's size

**A buy is confirmed by:**

- Range expands upward out of the flag
- Volume ≥ 1.5× the 20-day average volume on the day it clears
- Price above the 10- and 20-day

**Triggers on a watch:**

- Buy if above {flagHigh} and above 1.5× normal volume. The flag's high.
- Review every 7 days. Re-checks the flag.
- Stop watching if below {flagLow} · only on the close. The flag's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The buy day's low, at most one ADR under the buy.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.
- Review 7 days after the buy. No follow-through in 5 sessions is a failed flag.

**When it's failing:**

- No follow-through in 3–5 days
- Closes back inside the flag

## Episodic pivot / earnings gap

`EPISODIC_PIVOT` · playbook D3 · a buy pattern · horizons: trade, target · risk × 0.5

A neglected stock reprices on unexpected news with volume many times average; institutions need weeks to build positions, so real gaps start multi-month moves. Breakaway earnings gaps fill within a month under 30% of the time.

**Before it applies:**

- Not up 30% or more in the 3 months before the news
- Gap ≥ 8% at the open on at least 3× normal volume
- News that changes next year's numbers: a report with sales up 15% or more from a year earlier and guidance raised, an approval, or a contract large against sales; never an offer to buy the company

**A buy is confirmed by:**

- It trades above the gap day's high within 10 trading days, without a close under the gap day's low

**Triggers on a watch:**

- Review if above 8% gap up and above 3× normal volume. The run reads the news and writes the triggers below.
- Buy if above {gapDayHigh}. The gap day's high.
- Review every 7 days. The first look moves the levels to the finished gap day. Two weeks with no buy and the gap has become a base: the run writes the stock on the base breakout or the momentum flag, or lets it go.
- Stop watching if below {gapDayLow} · only on the close. The gap day's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The gap day's low, at least 1 ATR under the buy.
- Review if below {gapDayMid} · only on the close. The gap day's middle, on the holding.

**Triggers at the fill:**

- Review 7 days after the buy. 5 trading days. A gap buy not above the buy by now has failed more often than not: the run decides whether to sell before the floor.
- Trim 33% if 7 days after the buy and above 1% from our entry. A third off once the gap has worked for 5 trading days; then the floor moves up to the buy.

**When it's failing:**

- The gap fills
- A close under the gap day's middle
- Not above the buy 5 trading days after it

## Post-earnings drift

`PEAD` · playbook D4 · a buy pattern · horizons: target, trade

A report the market took hard and higher, on heavy volume, keeps drifting for weeks; the bigger that day's move, the stronger the drift, so a 20% day is the best of the setup, not too late. The drift runs to the next report, about 60 trading days, with no trim on the way. When the next report is near, a holding up at least its risk may be held through it; one that isn't is sold before it.

**Before it applies:**

- Reported in the last 1–3 sessions
- EPS surprise ≥ 5% and a revenue beat; guidance raised
- The report day (the first session that traded the news) closed above the close before the report, beat the S&P that day, and traded at least 2× the 20-day average volume. Judged once that day has closed: a pick made before it trades has nothing to judge yet
- Not already 10%+ past the report day's middle
- Never a beat the market sold: a beat that gaps down is a fade signal, not a buy

**A buy is confirmed by:**

- The report day closed up, beat the S&P and traded at least 2× its volume
- Surprise and guidance confirmed from the release or transcript

**Triggers on a watch:**

- Buy if above {reportDayMid}. The report held: above the report day's middle.
- Review every 7 days. The first one after day 3 re-writes the stock on the pullback playbook or lets it go.
- Stop watching if below {reportDayLow} · only on the close. The report day's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The report day's low or 8% under the buy, whichever is higher; at least 1 ATR under the buy.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.

**When it's failing:**

- The report day's low breaks
- A beat with flat or vague guidance
- Revisions don't follow in the 1–10 days after the print

## Pullback to a rising moving average

`MA_PULLBACK` · playbook D5 · a buy pattern · horizons: trade, target

A leader in a confirmed uptrend, bought on the day it turns up off the rising average its pullbacks have held, with the floor just under that average. A trade of weeks to a few months: half comes off at the prior high, and a close under the 50-day on heavy volume ends it.

**Before it applies:**

- Trend Template passes (price above a rising 150- and 200-day, the 50-day above both, within 25% of the 52-week high, 30%+ off the low, beating SPY)
- Never a stock under a falling 200-day average: that is a downtrend, and its pullbacks are rallies to sell
- The first or second pullback to the average since the stock broke out
- The pullback comes on below-average volume (healthy), not above (distribution)

**A buy is confirmed by:**

- The 50-day still rising
- The pullback came on below-average volume

**Triggers on a watch:**

- Buy if within 2% of the 50-day average and above the 200-day average and above 1% from yesterday's close. The day the stock turns up off the average its pullbacks held, in a long uptrend; the 20-day for a leader that never comes back to its 50-day.
- Review every 7 days. Re-checks that the average is still rising.
- Stop watching if below the 50-day average · only on the close and above 1.5× normal volume. A close below the 50-day on volume ends the pullback.

**Triggers with the buy:**

- Sell if below {sellPrice}. 1 ATR under the average bought, or under the buy if that is lower; at most 8% under the buy.
- Trim 50% if above {priorHigh}. The prior high the pullback came from.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.
- Sell if below the 50-day average · only on the close and above 1.5× normal volume. A close below the 50-day on volume: the pullback is over.
- Review 14 days after the buy. 10 sessions to reclaim the prior high.

**When it's failing:**

- Closes below the 50-day on heavy volume
- The pullback comes on rising volume

## Mean-reversion bounce in an uptrend (RSI-2)

`RSI2_BOUNCE` · playbook D6 · a buy pattern · horizons: trade

A stock above its 200-day that flushes hard for a few days tends to snap back within a week. Not a primary seat — a scale-in rule for a held compounder.

**Before it applies:**

- Price above the 200-day
- A sharp 2–5 day flush

**A buy is confirmed by:**

- Buy the close

**Triggers on a watch:**

- Buy if above the 200-day average and below RSI 10 · 2-day rsi. A flush in an uptrend.
- Review every 7 days. Re-checks the uptrend.
- Stop watching if below the 200-day average. It reads during the day.

**Triggers with the buy:**

- Sell if below {sellPrice}. The flush's low.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.
- Sell if below the 200-day average. The uptrend is over.
- Sell if above RSI 65 · 2-day rsi. The bounce is done.
- Review 7 days after the buy. 5 sessions.

**When it's failing:**

- Closes below the 200-day

## 52-week-high / relative-strength momentum

`RS_52W_HIGH` · playbook D7 · a screen · horizons: trade, target, compounder

Stocks near their 52-week high and ahead of the market keep outperforming for up to 12 months (George & Hwang). A ranking, not a trigger.

**Before it applies:**

- Within 5% of the 52-week high
- Beating SPY over 3–12 months; momentum is negative under 1 month — the window matters

Entered through `BASE_BREAKOUT`, `MOMENTUM_FLAG`, `MA_PULLBACK`.

**Triggers on a watch:**

- Review if within 5% of the 52-week high and above 0 points ahead of the S&P. A screen: the run writes the breakout's, flag's or pullback's triggers.

**When it's failing:**

- Relative strength rolls over

## Pre-catalyst run-up (PDUFA and dated binaries)

`PRE_CATALYST` · playbook D8 · a buy pattern · horizons: catalyst · risk × 0.5

A dated yes-or-no decision. Trade the run-up (buy 70 to 21 days before, sell 7 before, never holding the coin flip by accident) or hold through at a size that survives a 60% fall.

**Before it applies:**

- A yes-or-no decision on a date a regulator or the company has set: an FDA decision, an advisory committee vote, a dated trial readout. A guided window ("first half of 2027"), an earnings report, a merger closing or an index change is not one
- A positive advisory-committee vote if one happened
- Cash runway past the decision
- Sub-$1B single-asset names: supplemental approvals and label expansions only

**A buy is confirmed by:**

- Nothing in the stock's own news since the watch was written that changes the odds of a yes
- No peer's decision on the same kind of drug went against it

**Triggers on a watch:**

- Buy if above the 20-day high and within 70 to 21 days before the event date. A new 20-day high, read live: the market has started pricing the event up.
- Review 70 to 66 days before the event date. The buying window opens.
- Stop watching if below {swingLow} · only on the close. The last swing low.
- Review 1 day after the event date. The decision is out: an approval often starts the next trade.

**Triggers with the buy:**

- Sell if below {sellPrice}. The last swing low that day, at least 1 ATR under the buy.

**Triggers at the fill:**

- Sell 7 days before the event date. Out before a no can halve the stock overnight. Holding through is the agent's call when it fires.

**When it's failing:**

- Run-up stalls inside the window
- Negative read-across from a peer's decision

## Insider cluster buying

`INSIDER_CLUSTER` · playbook D9 · a screen · horizons: target, compounder

Three or more insiders buying within a month predicts positive returns over 6–12 months — roughly double a single buy.

**Before it applies:**

- 3+ insiders buying on the open market within 30 days, ideally including independent directors
- Stronger in small and mid caps

Entered through `BASE_BREAKOUT`, `MA_PULLBACK`.

**Triggers on a watch:**

- Review if at least 3 insiders buying. A screen: the run writes the breakout's or pullback's triggers.

**Triggers with the buy:**

- Sell if below {sellPrice}. The lowest insider purchase price, or 12% under the buy if that is higher.

**When it's failing:**

- Insiders sell into the rally

## Estimate-revision momentum

`ESTIMATE_REVISION` · playbook D10 · a screen · horizons: target

Rising estimates extend post-earnings drift; the Zacks Rank in one line.

**Before it applies:**

- Consensus EPS estimates rose in the last 30 days, especially right after a print
- Cite a revision only from a source you actually read: no data we hold has the revision number

Entered through `PEAD`, `MA_PULLBACK`.

**When it's failing:**

- Revisions turn down

## Compounder accumulation

`COMPOUNDER_ACCUMULATION` · playbook D11 · a buy pattern · horizons: compounder

A great business held for years, bought in two equal halves while it is in a long uptrend, sold at the floor under its last low, or on a 15% give-back from its high while still up on the buy.

**Before it applies:**

- Return on capital (operating income ÷ (total assets − current liabilities)) averaged at least 20% over the last five fiscal years, with no year under 15%
- Free cash flow at least 80% of net income over those five years
- The latest gross margin within 5 points of its five-year high, where the company reports one
- A business that will be structurally more valuable in 3–5 years

Entered through `BASE_BREAKOUT`, `MA_PULLBACK`.

**A buy is confirmed by:**

- The thesis intact
- The 50-day average rising
- A stock at new highs on a working thesis is working, not extended

**Triggers on a watch:**

- Buy if above {pivot} and above 1.5× normal volume and above the 200-day average. Above the base's high on heavy volume, in a long uptrend.
- Buy if within 2% of the 50-day average and above the 200-day average. A pullback to a rising 50-day average, in a long uptrend.
- Buy if above the 50-day average and above the 200-day average. Back above the 50-day average, in a long uptrend.
- Review every 30 days. A monthly look at the business between reports.

**Triggers with the buy:**

- Sell if below {sellPrice}. Under the last swing low, the last low the stock held: at most 15% under the buy and at least the playbook's ATR distance under it.

**Triggers at the fill:**

- Review every 30 days. The watch's clock, kept on the holding.
- Review 60 days after the buy. The business checkpoint.
- Add if above 7% from our entry. The second half.

**When it's failing:**

- The named invalidation happens
- Guidance cut
- Margin break

## Sector and theme rotation

`SECTOR_ROTATION` · playbook D12 · a screen · horizons: target, trade

Stocks move in groups and leadership rotates; three longs in one group are one bet.

**Before it applies:**

- The stock's group is Leading or Improving by relative strength vs SPY and its slope
- Buy the leader in a leading group; skip the best chart in a lagging group

Entered through `BASE_BREAKOUT`, `MA_PULLBACK`.

**When it's failing:**

- The group turns Lagging — a review for every name in it
