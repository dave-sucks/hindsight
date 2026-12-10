# Base breakout

**A leader in a Stage 2 uptrend, bought the day it breaks out of a tight base on heavy volume.** It is a trade of weeks to months: it expects 20% above the pivot in about 8 weeks, takes a third off there, and is sold on a close back under the pivot or at the floor. The rules below are the code's; the rest of this page is why they are what they are, the dated decisions, and what is still open.

## The rules

Built from the code (`lib/agent/knowledge/setups.ts`, `playbook-templates.ts`); don't edit it here.

Buy the day a stock in a long uptrend clears the high of a tight base of 4 or more weeks on heavy volume, at most 5% past it. Sell on a close back under the base's high, or the moment it trades under the low of its last tight area (the base's last 10 sessions), and trim a third on the way up; held for weeks to months. A base that tightens under a clear ceiling means the sellers are used up, and a breakout on heavy volume is the big funds buying what is left.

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
- A broken floor sells at the floor, a market flush included
- After a sale, it is watched again for a new base

**Triggers on a watch:**

- Buy if above {pivot} and on 1.5× normal volume or more and below {pivotChase}. The base's pivot plus 0.1–0.3%, and at most 5% past it.
- Review every 7 days. The base can extend and its pivot move.
- Stop watching if below {baseLow} · only on the close. The base's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The last tight area's low (the base's last 10 sessions), at least a normal day's move (1 ATR) under the buy.
- Sell if below {pivot} · only on the close. A close back under the pivot is a failed breakout: sell it before the floor.
- Trim 33% if above {pivotExpected}. A third at what the buy expects. A stock that gets here within 3 weeks of the buy is a leader: hold it 8 weeks and leave this trim.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.
- Review 20 trading days after the buy. No progress in 10–20 sessions is a failed breakout.

## Why

**Who belongs.** A stock that passes the Trend Template (Minervini: price above a rising 150- and 200-day, the 50-day above both, near its high and well off its low, ahead of the S&P), sitting in a base the chart shows: 20 or more sessions inside a 15% range, its last 10 sessions tighter than the base. O'Neil's and Minervini's bases tighten from left to right; the tight last stretch says the sellers are done. The next report is at least 10 trading days away (a breakout into earnings week is a coin flip), and the market is risk-on: breakouts fail most in a cautious market. The Writer reads the Trend Template's score and the Base line in the stock's chart block, and picks the playbook.

**The three stocks on the playbook on Dec 3, 2026,** by its own test (all Secular Compounder watches, compounder horizon):

| Stock | Trend Template | Base | Fits |
|---|---|---|---|
| TRV | 7/8 | last 10 sessions 5.8% | Yes; its buy is at $418 |
| AAPL | 7/8 (behind the S&P) | 9.8% deep, last 10 sessions 5.3% | The base does; it carries no buy line |
| GD | 5/8 | last 10 sessions 8.4% | No: its buy is a pullback to the 50-day, not a breakout |

The Secular Compounder's review (1.0a) took the playbook off that seat on Dec 3, 2026; each of the three moves to the compounder playbook or is dropped at its next rewrite.

**A trade, not a compounder.** A breakout trader sells a breakout that falls back under its pivot and takes part at 20–25%. A compounder holder sits through both. Compounder accumulation has its own breakout buy with a compounder's sale rules, so a business held for years is written there, and this playbook's horizons are trade and target.

**What a buy expects.** 20% above the pivot in about 40 trading days, wrong under the floor. O'Neil takes most breakout gains at 20–25% within about 8 weeks. On 137 chip and AI-hardware breakouts from 2023 to 2026, those that reached +20% took a median 25 trading days, 9 in 10 within 54. The stock's row shows how far along it is; nothing sells at that price.

**Selling.**
- **The pivot.** A breakout that closes back under its pivot has failed, and O'Neil and Minervini sell it before the stop. Of 96 replay breakouts that closed back under within 3 days, 75 later hit the floor and 5 reached +20%. A sale comes with the buy: "Sell if below the pivot · only on the close", sent to the agent at once, and the agent decides; nothing sells by itself, and the sale waits for your approval like any other. It sits beside the floor, not in its place: a trader keeps a hard stop under the base and sells a failed breakout on the close, and a stock may keep one sale that waits for the close as well as its floor. The floor is still the one Stop when buying makes Auto; a broker's stop can't wait for the close.
- **The floor.** The low of the base's last tight area (its last 10 sessions, Minervini's stop under the last contraction), at least one day's normal range under the buy, when that is closer than the analyst's widest stop (O'Neil's 7–8%); a deeper line puts the stop at the widest. Until Dec 3 the floor was the base's low alone, refused past 8%: on 122 whole-market breakouts it sat a median 15% under the buy, so every one was refused and the agent typed a price.
- **The trim.** A third at 20% above the pivot, the price the buy expects (Kullamägi takes a third into strength). A stock that gets there within 3 weeks of the buy is a leader: O'Neil holds it 8 weeks, so the trim's reason tells the agent to leave it. The old trim, half at the nearest old high above the buy, came within 3 days on 33 of 71 chip-stock trims at a median +5%: MU's Nov 9, 2023 breakout at $73.57 sold half the next day at +1.6%, then reached +20% on Dec 22.
- **No raise to the buy.** Breakouts often pull back to the pivot before they run (O'Neil), and a floor at the buy shakes them out. With the pivot sale in place, raising the floor to the buy at one risk cut the chip-stock breakouts from +0.83 to +0.61 risks a trade over six months.

## Decisions

- **Dec 6, 2026 (expert review F2-6, the owner's yes).** The close back under the pivot is a sale sent to the agent, no longer a look: "Sell if below {pivot} · only on the close", beside the floor. A holding may keep this failure line as well as its floor (its own slot); neither replaces the other, only you lower either, and an agent may raise either. Stop when buying still sets only the floor to Auto. Stocks already holding the old look keep it, and it counts as this line: the sale is not written beside it; only new buys get the sale. The floor stays the floor whether it sells during the day or on the close: the account's risk and a card's floor read it, not this line.
- **Dec 3, 2026 (expert reviews 1.9d and 1.9e, the owner's yes).** The near-the-52-week-high and sector-rotation playbooks are deleted. Each was a screen with no buy, floor or sale of its own: another playbook did the buying, and no stock was ever saved on either. A trader buys a stock at its high on its breakout or its flag, and the leader of a strong group on its own breakout or pullback. On the whole market (June 2025 to December 2026) the 52-week-high trigger fired about 35 times a day, and a buy there beat the S&P 44% of the time over 60 days. How far a stock is from its 52-week high, and its strength against the S&P and its sector fund, stay on its row and chart. The builder's Sector Rotation seat now buys with this playbook and the pullback.
- **Dec 3, 2026 (expert review 1.3, the owner's yes).** The breakout comes off the Catalyst Event PM's and Mergers and Index Events' playbooks (`scripts/expert-review-1-3-breakout-off-event-analysts.ts`). An event trader's edge is the dated event, and each one's strategy buys only inside an event window, whose buy is already a breakout; neither had used this playbook. Their other playbooks stay. With the Secular Compounder's review (1.0a) dropping it too, the breakout is Tech Leaders', whose sale rules suit a leader. It also keeps the account's 6% give-back off breakouts: on the chip-stock replay the account's sale rules cut the breakouts' average from +14.8% to +1.4%.
- **Dec 3, 2026 (expert review 1.3).** What a buy expects: 20% above the pivot in about 40 trading days, wrong under the floor. The trim is a third there, not half at the nearest old high. A close back under the pivot sends the stock to the agent at once, to sell it (a look, since a stock holds one floor). The look that raised the floor to the buy at one risk is gone. The floor is the base's low or 8% under the buy, whichever is higher. The words name the base the chart shows, drop the cup, the contraction depth and "volume drying up" (no difference either way on the replay), say the chase and the volume once (in the buy trigger), and the horizons are trade and target. On a replay of 137 chip-stock breakouts over 120 sessions, these rules made +0.90 risks a trade against +0.57 today; on the whole market from September to December 2026 (the S&P down 3.7%), −0.25 against −0.22. On the Nov 5 sell-off (S&P −4.4%) the pivot line fired on 15 held replay buys, sold at an average −4.1% against −5.5% held, and 11 of the 15 hit the floor later; on the Nov 23 rally (S&P +4.7%) the new trim fired on CON, GCT and TFX, and the pivot line stayed silent.
- **Dec 3, 2026 (expert review 1.12-1, 1.12-6).** The playbook names its chart line and no % of its own. A buy's stop sits on that line when it is closer than the analyst's widest stop (its Stop when buying %); with no line on the chart, at the widest; with a deeper line, at the widest, and the buy's reply says how far inside the line it sits. A closer line is never widened.
- **Dec 9, 2026 (expert review 1.16-2, the owner's call).** The floor moves from the base's low to the low of its last tight area (the base's last 10 sessions, `{tightLow}`); the analyst's stop still wins when that is further down. Replayed on 191 chip stocks and the case set's 29, 2023 to 2026: 188 breakouts, 35 floors moved, no trade ended differently (+16.18% a trade before, +16.19% after; as Tech Leaders runs it +2.33% and +2.34%). The tight area's low is usually still deeper than the 8% stop, so the stop sets the floor either way. Output: docs/plans/market-replay/1.16-2/.

## Open questions

- **Bases the chart doesn't see.** The chart's Base line finds sideways bases inside a 15% range; a cup or a deeper base with a tight handle is not on it. NVDA's May 2023 and MU's Nov 2023 breakouts had last stretches of 11.9% and 12.7%, looser than a tight base, and worked, so tightness stays a judgment at the buy, not a gate. Since Dec 5, 2026 (gap g-chart-bases) the chart also finds the two deeper bases (`lib/market-data/deep-bases.ts`): a cup with handle (O'Neil: 15–33% deep over 6 weeks to a year, the right side back within 10% of the lip, a handle of 1–5 weeks giving back at most 12% in the cup's upper half; the handle's high the pivot, its low the floor) and a contraction (Minervini: pullbacks each shallower than the last, the first 15–33%, the last 10% or less, back within 10% of the high and in the base's upper half). They sit on the chart beside the Base line, which is unchanged, and get_stock_data's reply carries them; no playbook reads them yet. On the case set they find MU's Aug 2025 cup and APP's Feb 2025 contraction, and none on the breakdowns (NVDA Jan 2022, GEV and ASML Oct 2026, SMCI Apr 2024). On the whole market from June to December 2026, a buy over the pivot of a Trend Template stock with no flat base reached +20% before its floor 2 times in 39 on a cup and 7 in 71 on a contraction, against 40 in 455 on the flat base; the floor came first 27, 48 and 247 times. Whether this playbook buys them waits for a market where breakouts work.
- **A retest of the pivot.** A breakout that dips to the pivot and holds is the buy point a second time; whether the agent adds there is open (gap g-already-working).
- **The market.** A breakout bought with the S&P above a rising 50-day hit its floor before +20% a little less often (80% against 86% on the whole market, 60% against 70% on the chip stocks). Modest, so the words ask for the market in an uptrend and the agent weighs it (gap g-breakout-market). Since expert review 1.10-6 (Dec 4) a market that has turned up (the S&P's first close back over its 20-day since its low) counts, as O'Neil buys once the market confirms a new uptrend: risk-on (the S&P back within 1% of its 50-day) came weeks after the turn, and on Dec 1 the S&P was 7% off its low and over its 20-day and still read cautious.
