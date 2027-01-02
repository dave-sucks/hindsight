# Pullback to a rising average

**A leader in a confirmed uptrend, bought on the day it turns up off the rising average its pullbacks have held.** It is a trade of weeks to a few months, with the floor just under that average. The rules below are the code's; the rest of this page is why they are what they are, the dated decisions, and what is still open.

## The rules

Built from the code (`lib/agent/knowledge/setups.ts`, `playbook-templates.ts`); don't edit it here.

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

## Why

**Who belongs.** A leader that passes the Trend Template (Minervini: price above a rising 150- and 200-day, the 50-day above both, near its high and well off its low, ahead of the S&P), on its first or second pullback to the average since it broke out, on below-average volume. O'Neil finds the first and second pullbacks to the 50-day line the ones worth buying; later ones fail more often. Volume drying up on the way down says sellers are few; heavy volume says institutions are leaving. The Writer reads the Trend Template's score and its failing checks in the stock's chart block, and picks the playbook.

**A trade, not a compounder.** A pullback trader sells a leader on a heavy-volume close under its 50-day (O'Neil's sell signal) and looks again at the prior high. A compounder holder sits through both. Compounder accumulation carries the same pullback buy with a compounder's sale rules, so a business held for years is written there, and this playbook's horizons are trade and target.

**Buying the turn, not the touch.** Pullback traders buy the day the stock turns up off the average, not while it is still falling into it. A trigger works like an order: it fires once and is used up until a close finds it false. A buy on the touch alone fires mid-drop, and an analyst who passes then has lost the turn. So the buy is four conditions at once: within 2% of the 50-day, the 50-day rising, above the 200-day (Weinstein buys only in a stage 2 uptrend, above a rising 30-week average), and up 1% on the day. The run answering the buy checks the one thing the trigger can't read: below-average volume on the pullback.

**Selling.** The floor is one ATR under the average bought, or under the buy when that is lower. That gives the stock's normal daily range room under the line the trade leans on, and it is known the moment the buy fires, before the pullback's own low has formed. It is never wider than the analyst's widest stop (O'Neil's 7–8%); a deeper line puts the stop at the widest, and a stock too loose for even one ATR inside it is a pass (Minervini). The prior high is the first test and a breakout point: a Review comes when the stock gets back to it, and the agent holds, adds, or moves the stock to Base breakout; nothing is sold there by itself. A Review comes 20 sessions after the buy if the stock isn't back there.

## Decisions

- **Jan 2, 2027 (the head trader's review).** The buy itself now needs the 50-day rising, as the words always said. The Review after the buy, and what a buy expects, move from 10 to 20 trading days. The reason on the buy no longer names the 20-day average, which it never read. The words say which pullback is best (the market's strongest stocks), that a light dip under the line that comes back is a normal test, that touches with no new high between them are one pullback (Investor's Business Daily counts them so), and that a leader far above its 50-day is another playbook's buy. The stop is unchanged. What it was tested on is below.

  The market replay, no model asked, on every third US stock over $1B by name, Jan 2023 to Dec 2026, a stop at most 8% under the buy. Stocks since delisted are not in it.

  | Version | Buys | Up | Average | Against the S&P, same days |
  |---|---|---|---|---|
  | Before | 1,954 | 22% | +0.5% | −0.8 |
  | The 50-day must be rising (this change) | 1,744 | 22% | +0.5% | −0.8 |
  | And a stop 8% under the buy | 1,553 | 30% | +1.0% | −1.0 |
  | And up 2% on the day, not 1% | 859 | 25% | +1.6% | −0.1 |
  | And up 1% on the close, filled next morning | 840 | 24% | +1.2% | −0.5 |

  So the triggers alone don't beat the S&P in any version, and no change to the turn or the stop was kept: up 2% did no better over the last 8 months of the whole market (−1.6 against −1.7), heavier volume on the turn only looked better because the replay reads it at the close, and the wider stop won more often without earning more than the market. What did separate them: the strongest tenth of the market by 6-month gain beat the S&P by 0.6 a buy, and every weaker group trailed it. That failed over the last 8 months of the whole market, where the strongest stocks' pullbacks did worse than the rest, so it is a word for the analyst to weigh and not a condition on the buy. Of the buys still held after 10 sessions and not yet back at the prior high, the average went on from +3.3% to +4.2%, so day 10 is too early to call one a failure. The median winner was held 59 sessions, the median loser 5.

- **Dec 9, 2026 (the playbook reviews, the owner's yes: words and triggers say the same thing).** Its words name the 50-day, the one average its buy reads (within 2% of it, above the 200-day, up 1% on the day), where they said "the rising average".
- **Dec 3, 2026 (expert review 1.9f, the owner's yes).** The oversold bounce (buy a 2-day RSI under 10 above the 200-day, sell above 65) is deleted, with the builder's Oversold Bounce seat. It is a mechanical trade of one to five days that pays about +0.6% a trade over many trades; here each buy waits for approval and is sized by risk to its floor, so the floor sat as far away as the gain (MU on Nov 2: 0.67 to 1). Buying weakness in a leader is this playbook's job. MU's Nov 2 dip stays in the case set as a stay-away with no playbook.
- **Dec 3, 2026 (expert review 2.4).** What a buy expects: the prior high the pullback came from, in about 10 trading days, wrong under the floor. Its trim and its 10-session review already said so; now the stock's row says it in numbers. A holding reads "Bought Dec 3 at $108.49 on Pullback to a rising moving average, to $126.50 (+16.6%) in about 10 trading days; wrong under $94.61. So far +0.9%, 5% of the move, in 0 of 10 days." A watch reads the same from its buy line, with the room left above today's price against the risk to the floor. It is a fact on the row, priced by code at the buy and kept with it; nothing trades on it. This is the one playbook whose words already imply an expectation; each other playbook's review writes its own.
- **Dec 2, 2026 (expert review 1.4).** The horizons are trade and target. The buy waits for the turn (up 1% on the day) and the long uptrend (above the 200-day). "Confirm a buy by" names only what a run can check at the fire. The floor is one ATR under the average, at most 8% under the buy, on every stock on the playbook. A replay of the real trigger check showed the old buy firing CPA at 2:30 PM on Nov 20 at $137.44, down 2.3% on the day, as it did in production, and LUXE at 10:30 AM at $9.88, down 6.4%. The new buy was silent on Nov 20 and Nov 23 and fired on NDAQ's turn on Oct 9 at 10:50 AM, $93.34.
- **Dec 2, 2026 (expert review 0.3).** "Never a stock under a falling 200-day average" is in the playbook's words. The review proposed the app refuse such a pick; the owner chose words over a block. Its buy already needs the stock above the 200-day, so a stock under a falling one is never bought by the trigger; the words keep the Writer from picking the playbook for it at all.
- **Dec 3, 2026 (expert review 1.12-1, 1.12-6).** The playbook names its chart line and no % of its own. A buy's stop sits on that line when it is closer than the analyst's widest stop (its Stop when buying %); with no line on the chart, at the widest; with a deeper line, at the widest, and the buy's reply says how far inside the line it sits. A closer line is never widened.
- **Dec 3, 2026 (gap g-heavy-close-up-day).** The heavy close under the 50-day, on the watch (Stop watching) and on the holding (the sale), also needs the stock down 1% or more on the day. Heavy volume on a day the stock closes up is buying, not the distribution the line is there to catch.
- **Dec 9, 2026 (expert review 1.16-2).** The half trim at the prior high is a Review sent to the agent now. The prior high is a breakout point, and a trader there decides: hold, add, or move the stock to Base breakout. Nothing sells there by itself. Not replayed: a Review asks the agent, and the replay can't ask one.

## Open questions

- **Does breaking the setup end the watch?** Yes, on volume. The setup is the rising average, so a close under the 50-day on 1.5× volume ends the watch: that is distribution, O'Neil's sell signal. A close under it on light volume does not: leaders undercut the line and reclaim it. A stock that keeps sliding is bought by nothing, since the buy needs it within 2% of the 50-day and above the 200-day, and the 7-day Review decides whether it still belongs. On the compounder, by contrast, the business ends the watch, never the price.
- **A turn that gaps out of the band.** CPA and LUXE turned on Nov 23 with gaps that opened 6% and 14% over their 50-day averages, and the buy didn't fire. That is the price of waiting for the turn; a breakout or a reclaim is another playbook's buy.
