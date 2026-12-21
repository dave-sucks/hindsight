# Leader after a sector sell-off

**A leader knocked down with its whole group, on no news of its own, bought back as the selling ends.** The buy is its first close back over the 20-day average, once it holds a higher low and its group's fund has turned up too. The floor goes under the higher low. It adds half once, back over the 50-day, and once there the analyst's own sale rules for a leader take over. The rules below are the code's; the rest of this page is why they are what they are, the dated decisions, and what is still open.

## The rules

Built from the code (`lib/agent/knowledge/setups.ts`, `playbook-templates.ts`); don't edit it here.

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

## Why

**Who belongs.** A leader before the fall: up 50% or more in the year to a high set in the last 6 months. Now 20% or more under that high. Its group's fund (its GICS industry's, else its sector's) fell 10% or more over the same weeks, and the stock fell no more than 2.5 times as much. Its 200-day average is not falling. There is no bad news of its own. O'Neil and IBD buy the leaders that hold up best as their group turns. Weinstein never buys under a falling 30-week line. Studies of moves with and without news (Chan, 2003) find that a fall with no news of its own comes back, while one on bad news keeps going. The replay makes the same point: the same buy on a leader that fell alone lost 4.6% a buy.

**The buy waits for three things.**
- The stock closes back over its 20-day average.
- It has made a higher low since its 60-day low: a swing low at least 3% above that low, and no price has gone under it since.
- Its group's fund has closed back over its own 20-day.

Minervini waits for the higher low: the sellers tried again and couldn't make a new low. The group's turn says the money is coming back to the group, not only to one stock. On the review's 194 chip stocks (2021 to Dec 2026, a 50% cap on the fall), each piece raised the average buy:

| The buy | Buys | Average buy |
|---|---|---|
| The bounce alone | 516 | +3.0% |
| With the group turn | 383 | +4.3% |
| With the higher low too | 156 | +10.5% |

**The app's own replay.** The same 194 stocks, Sep 2021 to Dec 2026, run through the app's market replay (`lib/market-replay/engine.ts`): these triggers, SMH as every stock's fund, Tech Leaders' 8% stop and 20% give-back. It is weaker than the review's simulator.
- 464 buys, 27% won, +3.1% a buy on average.
- The median buy was −8.0%, and +1.2% with the best and worst 5 left out.
- By year: 2022 −7.4% (49 buys), 2023 −3.2%, 2024 +1.4%, 2025 +17.1% (122 buys), 2026 −1.4%.

The engine buys again after every floor, where the review allowed two tries per fall. It also buys on any close when all three are true, not only the day the stock crosses its 20-day. Neither replay reads the news, the playbook's main filter. The record is a few large runs (LITE +247% from Apr 2025, ALAB +208%, VIAV +192%) paying for many 8% losses, which is why it buys half.

**The floor** is the higher low, at least 1 ATR under the buy and never wider than the analyst's stop (8% on Tech Leaders). It is the low the stock held as the selling ended, so a trade under it means the turn failed.

**What it expects.** +20% from the buy within about 40 trading days, wrong under the higher low. A holding that isn't back over its 50-day 30 trading days after the buy gets a Review. The stock's row shows the expectation in numbers at the buy; nothing trades on it.

**The add.** Half the trade size, once, on the first close back over the 50-day on 1.5 times normal volume, on a day it is up 1% or more, 5 or more trading days after the buy and above it. That close is where a corrected leader shows the big buyers are back; a heavy day it falls is big holders selling. In the review's replay, the add lifted the average buy from +2.7% to +4.5%, before the up day was asked for.

**Half size.** The edge rests on a few huge runs: LITE made +1,268% from Apr 2025, CIEN +766%, SMCI +242%. Without the best and worst 5 buys, the average fell to +1.4%. In 2022, every buy lost its 8% floor. So a buy is half the trade size until 20 of our own buys on it beat the market, as the gap playbook's are.

## Decisions

- **Dec 21, 2026 (Expert Review ER-244, the owner's yes, training).** The add asks for a day the stock is up 1% or more. MU's add fired on Dec 18 on a 6.2% fall, on 1.67 times normal volume. Replayed on 192 chip and AI-hardware stocks, Sep 2021 to Dec 18, 2026 (478 buys, Tech Leaders' rules): the up day makes about the same money with fewer adds. For each $100 first bought, the profit was $5.55 with no add, $7.18 with the add as it was (187 adds) and $7.26 with the up day (153 adds). 34 adds never came; those had averaged −11.1%. 38 came on a later day, at a higher price, and averaged +15.1% where they had averaged +24.7%. So it is chosen for saying what the add means and for asking less often, not for more profit.
- **Dec 9, 2026 (the playbook reviews, the owner's yes: words and triggers say the same thing).** "Buys half until 20 of our own buys on it beat the market" is now "Buys half: the playbook is still proving itself here", for the same reason as the gap playbook's: no agent is sent that count.
- **Dec 5, 2026 (expert review 1.15, the owner's yes).** The playbook was added with its buy, floor, add and look (1.15-1, 1.15-2), and half size until 20 of our own buys beat the market (1.15-3). Two new trigger measures were built for it: the higher low (`higher_low`, with the chart keys `{flushLow}` and `{higherLow}`) and the group's fund against its own average (`fund`). Tech Leaders trades it as its fifth playbook (1.15-4), and MU moved onto it (1.15-5).

## Open questions

- **The record.** After 20 of our own buys, the owner decides between full size and no playbook.
- **2022.** In a bear market every buy lost its floor. The group's turn is the only market filter; whether the S&P's own trend should be one is open.
- **Tech Leaders' heavy close under the 50-day.** The analyst's rule sends a holding to the agent on a heavy down close under its 50-day, and a stock bought on this playbook is under its 50-day until the turn is done. In the app's replay it fired on about 1 in 5 buys. The playbook's rule tells the agent the leader rules take over only back over the 50-day; whether the agent holds on those pings is for the scored cases to show.
- **Buying again.** After a floor, the playbook's rule says it is watched again only after a new fall with its group. That is the agent's judgment; the replay buys again whenever the triggers allow, which is part of why it did worse than the review's two tries.
