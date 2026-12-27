# Momentum-leader flag

**A leader that already ran hard, bought the day it clears a short, shallow pause on heavy volume, and held for the run.** It is how the firm buys the leaders of a new technology cycle while they run, and the Tech Leaders analyst holds them for the run, not the first pop. The rules below are the code's; the rest of this page is why they are what they are, the dated decisions, and what is still open.

## The rules

Built from the code (`lib/agent/knowledge/setups.ts`, `playbook-templates.ts`); don't edit it here.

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

## Why

**Who belongs.** A leader in the middle of a run: its last leg rose 30% or more in about 3 months, it is above its 50- and 200-day averages, it has paused at least 3 sessions off its 20-day high without falling more than 25% under it, it moves 3% or more a day, and its next report is at least 10 trading days away. Kullamägi trades this flag; it is the continuation of O'Neil's and Minervini's leaders. Each line is a fact the chart shows, so the agent and the market replay test the same thing. The old test asked for a rank in the market's top 1–2%, which no agent sees, and kept nothing out under its 200-day or days from a report: ENPH in April 2023 passed it and fell 17% through the floor on its report; under the five lines it fails three.

**What a buy expects.** +20% from the buy within 30 trading days, wrong under the floor. On the whole market from 2023 to Dec 2026, 1,077 flag buys passed the five lines: 27% reached +20% before the 8% floor within 30 sessions, a median 13 sessions in. Most flags fail small and a few run for months: on the Tech Leaders analyst's rules the median buy lost its 8% and the average made +3.3%. So the money is in the few, and the flag takes no trim: a third off at +20% or after a week cut the average from +3.3% to about +2.4%.

**The stocks it would have found.** A replay of our own playbooks over the market found this flag in NVDA at $19.19 in January 2023 and in MU near $106 in June 2025, the two leaders of the AI hardware cycle, early. It also found that our sell rules sold both within days. The buy was right; the sale was built for a short trade.

**Who holds it.** The Tech Leaders analyst (once the Quality Leaders seat, renamed by expert review 1.0i): AI hardware and the next cycle's leaders, $2B and up. Its playbooks, in order: the base breakout, this flag, the episodic pivot, and the pullback to a rising average. A leader is bought out of whichever pattern it shows; it is sold the same way whichever one bought it.

**The buy and the floor.** The buy is the flag's high on 1.5 times normal volume, and no more than 5% past it: the 107 buys that opened more than 5% past the flag made +0.2% on average, against +3.8% for those inside it. The floor is the flag's low, at least one ATR under the buy, priced from the chart, when that is closer than the analyst's widest stop (Tech Leaders' 8%); a deeper flag puts it at the widest. A floor one day's range under the buy did no better than 8%, and the buy day's low can't be known on a check every 5 minutes. A close back under the flag's high is a sale sent to the agent at once, beside the floor: a close back inside the flag is a failed flag, and selling it there took the median loss from 8% to about 2%, for a small cost to the average (+4.1% to +3.8%). Nothing sells by itself: the agent decides, and the sale waits for your approval.

**After the buy.** The Review 20 sessions after the buy asks whether a flag that has gone nowhere in a month has failed; one that is working is held for the run. The old Review 5 sessions in read as "sell it": the 222 buys not up by day 5 made +0.5% held and lost 3.0% sold then. On the holding's next new 20-day high, on 1.5 times normal volume, 10 or more sessions after the buy and while above it, the agent adds half again (326 such adds averaged +4.9%); the floor stays where the buy put it, because raising it to the buy cut the first buys' average. When a report is near, a holding up at least its risk (8%) may be held through it and one that isn't is sold before it, the drift's rule: held through with that cushion, 222 holdings made +30.5% against +23.3% sold the close before.

**Selling a leader.** A leader that works is sold by its analyst's two rules, on its Triggers tab, which every stock it holds inherits:

- "Sell if down 20% from the high since we bought and up 1% from what we paid", sent to the analyst. A leader gives back 20% or more in its normal pullbacks; it shares the account's 6% give-back's slot, so it replaces that line on this analyst's stocks, as the Secular Compounder's 15% does. It only fires while the stock is still up on the buy, so it locks in a gain and never adds a loss.
- "Sell if below the 50-day average · only on the close and on 1.5× normal volume or more", sent to the analyst. Big funds leaving a leader show as a heavy close under its 50-day (O'Neil's sell signal); a light close under it is a leader undercutting the line and reclaiming it.

Stop when buying is 8% on this analyst: every buy's sale is Auto, at the flag's low when that is closer and 8% under the buy otherwise, so a loss is capped where O'Neil caps it. The sale lives on the analyst, not on the playbook, because the four playbooks are shared with other analysts and a leader's sale doesn't depend on which pattern bought it. The agent that sets up a stock after a buy writes the playbook's holding lines and leaves this inherited sale alone: a stock's own trigger in the same slot would beat the analyst's.

**What these rules would have done** (daily closes, the floor 8% under the buy):

| Buy | With the leader's rules | With the account's rules |
|---|---|---|
| NVDA, Jan 23, 2023, $19.19 | Sold Oct 17, 2023, $43.74, +128% | +9% |
| MU, Jun 5, 2025, $106 | Sold Nov 20, 2025, $201, +90% | +13% |
| MU, May 5, 2026, $640 | Sold Jul 7, 2026, $938, +47% | +20% in 5 sessions |

On the 21 flag holdings the replay held on the crash day, Nov 5, 2026, the heavy close sells 3, the give-back 2, a close back inside the flag 1, the add fires on 1 and 14 are held. On the rally, Nov 23, 13 are held, 1 hits its floor and no add or Review fires. Among the book's own leaders on the crash day, the heavy close fires at the 16:20 close pass on MU ($656 against a 50-day of $966, on 3.0 times normal volume) and NVDA ($181 against $220, on 2.6 times): both come to the analyst. On the rally, Nov 23 (the S&P up 4.7%, MU up 19%, NVDA up 31.5%), no leader sale fires; the account's review at 8% up does.

## Decisions

- **Dec 26, 2026 (Expert Review ER-276).** On a holding bought out of a flag, the flag's high is the one its buy broke out over. Before, it was the newest 20-day high, which after a breakout is the breakout's own: PANW's buy broke out over $481.24, and its close-back-inside sale would have been written at $503.50, true at the first close. A holding bought on another playbook, or with no trigger, still reads the newest 20-day high.
- **Dec 6, 2026 (expert review F2-6, the owner's yes).** The close back inside the flag is a sale sent to the agent, no longer a look: "Sell if below {flagHigh} · only on the close", beside the floor, as the breakout's pivot is. Stop when buying still sets only the floor to Auto. Stocks already holding the old look keep it, and it counts as this line: the sale is not written beside it; only new buys get the sale. The floor stays the floor whether it sells during the day or on the close: the account's risk and a proposed buy's floor read it, not this line.

- **Dec 3, 2026 (expert review 1.0i, the MU test).** The flag stays, words only: its one-liner no longer calls it "a trade of days to weeks", its summary no longer says no analyst runs it, and the review 7 days after the buy says why ("No follow-through in 5 sessions is a failed flag"). The test, the buy and the floor are unchanged. Quality Leaders becomes Tech Leaders: these four playbooks, the 52-week-high and sector-rotation screens off (they find stocks, they don't buy them), a $2B floor on size instead of $5B, the two sale rules above on its Triggers tab, and Stop when buying at 8%. The analyst settings are written by `scripts/expert-review-1-0i-tech-leaders.ts` after the owner merges. Momentum Breakout, paused and unused, is the owner's to delete.

- **Dec 3, 2026 (expert review 1.9a).** Keep, with fixes. Who belongs is five lines the chart checks; a buy expects +20% within 30 trading days; the buy stops 5% past the flag's high; the floor is the flag's low or 8% under the buy, priced by code like the breakout's, so a buy that names no floor is no longer refused; a close back inside the flag goes to the agent at once; the look after the buy moves from 5 sessions to 20; an add of half on the holding's next new high; a holding is kept through a report only with a cushion of its risk; no trim, held for the run. The market replay checks the five lines (its own PR).
- **Dec 3, 2026 (expert review 1.12-1, 1.12-6).** The playbook names its chart line and no % of its own. A buy's stop sits on that line when it is closer than the analyst's widest stop (its Stop when buying %); with no line on the chart, at the widest; with a deeper line, at the widest, and the buy's reply says how far inside the line it sits. A closer line is never widened.

## Open questions

- **Adding to a winner.** Answered for the flag Dec 3, 2026 (expert review 1.9a): an add of half on the holding's next new high. The breakout and the pullback don't add yet (gap g-leader-add).
- **An add only within N days of the buy.** Answered Dec 4, 2026 (expert review 1.2-5): days after the buy take a far end ("within the first 3 trading days after the buy") and join an "and".
- **A gap through the floor.** CRDO passed every line in February 2023 and gapped 40% through its floor on a customer warning. No rule catches that; only the size does.
- **A give-back in days' ranges.** A 20% give-back is one number for every leader; a give-back measured in the stock's own average daily range would fit a calm one and a wild one alike. That waits on unit 1.2.
- **The base breakout's trim.** Answered Dec 3, 2026 (expert review 1.3): the breakout takes a third at 20% above the pivot, and a stock that gets there within 3 weeks of the buy is held 8 weeks, so a leader is no longer trimmed early. See [the breakout playbook](breakout.md).
- **MU and NVDA today.** Both were bought before this seat existed, by other analysts; whether either moves to Tech Leaders, and what happens to NVDA's sale waiting since Nov 13, is the owner's call (gap g-mu-nvda-now).
