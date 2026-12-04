# Situations library

**Every situation, and exactly what the agent is sent.** The 11 codes in rank order, each with when it is true, where its text goes and the text itself. Then, once, what every stock in a situation carries.

This file is built from `SITUATIONS` in `lib/agent/situations.ts`, the skill files in `lib/agent/engine/skills/` and `ROW_FIELDS` in `lib/agent/row-for-model.ts`; don't edit it by hand. What situations are and where they come from is [Situations](../concepts/situations.md).

## How a situation works

1. A situation is raised by one of your triggers firing, or by one of three checks in the code. Nothing else raises one, and nothing is stored: it is worked out each time the stock is read (`situationsFor`).
2. The stock shows one tag, the same on its line of the stock table, on its page and on the row an agent reads: the decision on the table, then why. A trigger's action is the decision and its condition is the why ("Possible sell · below $804", "Review · every 30 days"). A check in the code shows its name and its fact ("Floor to fix · 2.1% of the account below here"). An agent's row puts the situation's code in front.
3. The situation does one thing: it picks the text below. The text goes to the run that answers. The morning run's list carries one `guidance` entry per situation on the day's list, however many stocks share it. A trigger run gets its stock's texts with the fire. No other read carries a text; the chat reads one from the knowledge library when it is asked to act.
4. A text can have a part for a stock we hold and a part for a stock we watch. A run is sent the part that fits its stock, whole and as written. No code writes or changes a word of it.

## The situations, and what raises each

| Situation | Raised by | When |
|---|---|---|
| **Possible sell** | A trigger | A Sell or Trim trigger fired on a holding. A sale you declined or let lapse keeps it while the price is still past the trigger. |
| **Possible buy** | A trigger | A Buy trigger fired on a watch, or is true when the morning run reads the stock. |
| **Possible add** | A trigger | An Add trigger fired on a holding. |
| **Report coming** | A trigger | A Review trigger that watches the company's earnings report fired in the days before the report. |
| **Report out** | A trigger | A Review trigger that watches the company's earnings report or its result fired after the report. |
| **SEC filing** | A trigger | A Review trigger that watches the company's SEC filings fired. |
| **News or big move** | A trigger | A Review trigger that watches the Market Reviewer's high notes, a % move, volume or a gap fired. |
| **Review** | A trigger | A “Review every N days” trigger came due, or a Review trigger on a price level, an average or another indicator fired. |
| **Floor to fix** | A check in the code | A holding has no working floor (no “Sell if below” trigger, or every one fired with the price still past it); its floor would lose more than 1.5 times its analyst's risk per trade; or, once up by its playbook's floor width, its floor would give back more than that width. |
| **Just sold** | A check in the code | The stock was sold in the last two weeks and no run has looked at it since. |
| **Promoted to live** | A check in the code | A paper analyst was promoted to live money, and its holdings need a decision. |

## What every stock in a situation carries

The same row, whatever the situation and whoever reads it. A stock an agent opens by its ticker gets the same row. To stop sending a field, delete its line in `ROW_FIELDS`.

**On every row:**

| Field | What it is |
|---|---|
| `stock` | The ticker, held or watch, the direction, the playbook by name (or that it has none), the outlook and conviction |
| `id` | The thesis id a note or a trade names |
| `price` | The price, the day's move and when it printed |
| `triggers` | Every trigger as its sentence, with a price line's dollars today and how far the price is from it: the stock's own with their ids, then the ones it inherits (on one analyst's list, an inherited rule that hasn't fired is said once above the rows) |
| `chart` | This morning's averages (the 50-day's direction), range, how far the price is from the 52-week high, RSI, the ATR in dollars and as a % of the price, strength against the S&P and volume |
| `belief` | The belief |
| `opinion` | The analyst's full view of the stock at today's price; its first paragraph is the summary |
| `research` | When the research was written and at what price |
| `kpis` | The KPIs: what tells us the belief is right, each with the reading that says on track, the reading that says wrong, and when it is read |
| `conviction_rationale` | Why the conviction is what it is |
| `said` | Its Activity: the last 3 reviews, 3 news notes, 3 of the owner's notes and the owner's last decline, from the last 45 days |
| `street` | Wall Street's ratings, target range and EPS consensus |

**Only on a stock it applies to:**

| Field | What it is | Sent when |
|---|---|---|
| `company` | What the company sells, to whom and how it makes money | the read names the stock (by ticker or id) or asks for the research; one analyst's list leaves it off |
| `analyst` | The analyst that covers it | the read covers more than one analyst |
| `situations` | Each situation it is in: its code, then its tag (the decision on the table, then why) | it is in one |
| `watched` | When we started watching it, the price then, and the move since | it is watched |
| `position` | The shares, what we paid, the gain, what it is worth and its share of the account, when it was bought, and the high since with how far under it the price is | it is held |
| `floor` | The floor: its price today, who set it, how far the price is from it, and what the position loses or keeps from cost at it, against the account | it is held |
| `expectation` | What the buy expected from its playbook: where to, in about how many trading days, and wrong under the floor; on a holding how far along it is, on a watch the room above against the risk below at today's price | its playbook names an expectation |
| `floor_risk` | How much of the account the floor would lose, over the 1.5 times the analyst's risk per trade a floor may risk, or that no working floor is left and all of it is at risk; and the structure between it and the price | it is held and its floor risks too much, or no floor of its own can still sell |
| `proposal_waiting` | A trade on it that waits for the owner: when and at what price it was proposed, the move and the dollars since, on a sale the first sale proposed since the last buy, the trigger that made it or its expiry, and its reason | one waits |
| `waiting_elsewhere` | A trade on the ticker that waits for the owner under another thesis: whose, what, its size against the account, when and at what price it was proposed, the move since, a buy's floor | one waits |
| `playbook_checks` | What its playbook checks, and on a watch the triggers that come with the buy | its playbook is named |
| `setup` | Its playbook's name and failure signs, in one line | its playbook has no checks to list |
| `buyBlockedByFull` | Its buy can't go through: its analyst holds its limit of stocks | it is watched, its buy fired and its analyst is full |
| `heldThroughFloor` | The owner declined its sale or let it lapse: how often, their words, the low since | it is held, that happened in the last 7 days and the price is still past the floor |
| `repeat` | That the same trigger has fired again with nothing changed since | it has |
| `catalyst` | Its event date | its thesis has one, or its playbook needs one and it is missing |
| `last_report` | Its last report: what the company reported against the estimates, and how the report day (the first session that traded it) went: its move against the S&P's, its volume against normal, its low, middle and high | it reported in the last 10 trading days |
| `supersededBy` | The newer thesis that replaced it | one did |
| `paper_record` | Its record on paper: days held, the gain, the reviews | it was promoted to live |

**Only when the agent asks for it:**

| Field | What it is |
|---|---|
| `bull_case` | The bull case |
| `bear_case` | The bear case |
| `history` | The raw Activity log |

## Promoted to live

`PROMOTED_AWAITING` · rank 1 of 11 · `promoted.md`

**Raised by:** a check in the code. A paper analyst was promoted to live money, and its holdings need a decision.

**How it reads, in each place it shows:**

<!-- asset: situation-named PROMOTED_AWAITING -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; one text for every stock.

```text
Promoted to live. This stock was promoted to live money and its paper position was closed at promotion. It needs a decision this run. Its paper record, the days held, the result and the reviews, comes with the stock.

1. What has happened with the company and the stock since the paper buy: its news, its sector, the market?
2. Does the case still hold at today's price, against the thesis and its triggers?

What can follow, one of these: buy it again with live money, or watch it again so the next run looks at it again. A note in place of the decision leaves the stock promoted, and it is asked again on the next run.

Done: one note on what the company and the stock have done since the paper buy, and whether the case holds at today's price; then, in one sentence, bought with live money or why it waits.
```

## Possible sell

`SALE_FIRED` · rank 2 of 11 · `sale-fired.md`

**Raised by:** a trigger. A Sell or Trim trigger fired on a holding. A sale you declined or let lapse keeps it while the price is still past the trigger.

**How it reads, in each place it shows:**

<!-- asset: situation-named SALE_FIRED -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; a part for a stock we hold, a part for a stock we watch.

```text
A sale or trim trigger fired. Written in advance for this holding, it fired or is true now, or the owner declined that sale and the price is still past it. The trigger was the decision, made while calm. This look checks only what it could not know.

1. Why did we plan to sell here? The trigger's reason says: a floor under the buy, a give-back, a broken trend, a profit at a price, or an event ahead. Say why this price sells: the risk isn't worth it, the business is worth this, or the money has a better use.
2. Is the price still past it? A give-back counts from the high since we bought, not one read off a chart.
3. What is new today in the company, its sector and the market? Is there evidence the stock should go well above what we expected, such as a bid?
4. Did the owner decline this sale? Read their words.

A stock we hold. Propose the sale or the trim. Hold only on that new evidence. "Nothing in the business broke" is no reason: we knew it when we set the trigger. After a decline, propose it again only with today's reasons, and quote the owner's words. A stop the owner declined or let expire no longer guards the holding, so keep the holding and set the next stop from today's price: just under the recent low or the nearest support on the chart, or about 5% under today's price when the chart shows none. The note says the new stop and what it would lose. A working stop only moves up. Far under the floor on a day the market flushes, sell the first bounce: add a sale at the broken floor or the 20-day average, whichever is nearer. You can raise the sale price. Two sales that fired together get one decision.

Done: one note on why we planned to sell here and what happened today, with the sale, the trim, or the evidence that holds it.
```

## Possible buy

`BUY_FIRED` · rank 3 of 11 · `buy-fired.md`

**Raised by:** a trigger. A Buy trigger fired on a watch, or is true when the morning run reads the stock.

**How it reads, in each place it shows:**

<!-- asset: situation-named BUY_FIRED -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; a part for a stock we hold, a part for a stock we watch.

```text
A buy trigger fired: one written in advance to buy this stock fired or is true now. The case and the buy price were decided with fresh research; this look checks that nothing new stops it.

1. What is new today? A report or news since the last close, its sector, the market. Fresh bad news isn't the buy the playbook meant.
2. Did it confirm by the playbook's checks? Volume so far is under a day's: leave it out before mid-session.
3. How did it get there? A quiet pullback's buy crossed by a big gap isn't that buy: wait for the gap to settle. If it touched the buy and slipped back, say so.
4. Is a report due before the trade can build a cushion? A trade meant for weeks skips the two weeks before one; one meant for years buys through it.
5. Was this buy passed or declined before? If that reason hasn't changed, pass again.

A stock we watch. Every check holds: propose the buy with its floor. Leave the buy as it is: the proposal waits on it. The market and conviction set the size, not whether to buy. A check failed: name it and leave the triggers saying what you wait for. A report is near: keep the buy, add a review after it. It didn't confirm: keep its price, add the missing sign. It ran too far for a floor: buy a pullback at a chart level. The case is weaker: take the buy off and keep a review that brings it back, or stop watching. Today's price is no reason for a new buy price.

Done: one note on what is new and whether now is the time to buy, with the buy or what you wait for.
```

## Possible add

`ADD_FIRED` · rank 4 of 11 · `add-fired.md`

**Raised by:** a trigger. An Add trigger fired on a holding.

**How it reads, in each place it shows:**

<!-- asset: situation-named ADD_FIRED -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; a part for a stock we hold, a part for a stock we watch.

```text
An add trigger fired: a line written in advance to buy more of this holding is true now. Check that it still fits.

1. Are we up from what we paid? An add needs a gain, on a trade meant for weeks and on one meant for years: below our cost it is averaging into a loser, and a falling stock is telling us something.
2. Why did the stock move? Check the news, sector and market. A rise counts when it confirms the case: the event playing out, estimates rising, the stock above its rising averages. For a trade meant for weeks, a bounce in a fall is not strength. One meant for years never adds under a falling 200-day average.
3. Where does the floor go under the bigger position?
4. Did the owner decline this add? If nothing they named has changed since, pass.

A stock we hold. The move confirms the case: propose the add. A trade meant for weeks then raises the floor so the whole holding can't turn into a loss; one meant for years keeps its playbook's floor. It doesn't: raise the floor to lock in a real share of the gain, under structure on the chart. A floor at the buy price only guards against a loss. The move looks spent, far above its averages on the heaviest volume of the run: propose a trim. Not today, though the plan holds: keep the add and say what you wait for (a near report on a weeks-long trade: a review after it).

Done: one note on why the stock moved and whether it confirms why we own it, with the add and the raised floor, the trim, or the kept add and what it waits for.
```

## Report coming

`REPORT_AHEAD` · rank 5 of 11 · `report-ahead.md`

**Raised by:** a trigger. A Review trigger that watches the company's earnings report fired in the days before the report.

**How it reads, in each place it shows:**

<!-- asset: situation-named REPORT_AHEAD -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; a part for a stock we hold, a part for a stock we watch.

```text
A report is coming. A trigger on this company's earnings report fired: it reports in the next few days.

1. What is expected, and how has the stock moved into it?
2. Which KPI must the report clear? Your note sets that bar.
3. How far does this stock usually move on a report day? Previews often quote the move the options market expects.

A stock we hold. A floor does not hold through a report: the stock can open past it, and the gap is the loss. A trade meant for weeks with less gain than that usual move: trim before the report. One meant for years holds through it. Add nothing into the report.

A stock we watch. A trade meant for weeks waits for the report. One meant for years may buy before it.

Done: one note that names the bar the report must clear and the move this stock usually makes on one, with what you did about it.
```

## Report out

`REPORT` · rank 6 of 11 · `report.md`

**Raised by:** a trigger. A Review trigger that watches the company's earnings report or its result fired after the report.

**How it reads, in each place it shows:**

<!-- asset: situation-named REPORT -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; a part for a stock we hold, a part for a stock we watch.

```text
A report is out. A trigger on this company's earnings report fired: it reported in the last few days.

1. What did they report against expectations? Judge a surprise on an estimate under $0.05 a share in dollars.
2. What did management say comes next? Read the call before trusting a number.
3. How did the stock take it: the gap, the volume, and where it closed in the day's range?
4. Which KPI does it touch, and did it clear the bar your note set before the report?

A stock we hold. A broken KPI is a sale: propose it. A gap down on heavy volume that closes near the day's low tends to keep falling for weeks, beat or miss. On a trade meant for weeks, propose the sale. One meant for years stays only if every line of the case cleared, floored under that day's low. A miss the stock shrugged off stays, floored under structure: say what would change your mind. A beat on both lines, guidance raised: raise the floor, and add if the playbook allows it. A profit beat with revenue short came from costs: raise nothing on it. A beat the stock fell on: raise the floor.

A stock we watch. The case is stronger and the playbook's buy is true today: propose the buy. A KPI broke: stop watching, or send it to the Writer. Otherwise move the buy price to where the chart now puts it, or leave it.

A beat alone is no reason to buy, nor a miss alone to sell. Done: one note with the report against the bar, how the stock took it, and the verdict.
```

## SEC filing

`FILING` · rank 7 of 11 · `filing.md`

**Raised by:** a trigger. A Review trigger that watches the company's SEC filings fired.

**How it reads, in each place it shows:**

<!-- asset: situation-named FILING -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; a part for a stock we hold, a part for a stock we watch.

```text
A filing. The company filed with the SEC, and a trigger on its filings fired. The fire names the filing and its link.

1. What does the document say? Read it. Its item number names the kind of filing. Only the document says which way it cuts.
2. Which line of the case does it touch? Go down the KPIs. Name the line, or say it touches none.
3. What follows?

A stock we hold. A restatement means the numbers may be false: propose the sale unless it is clearly small and beside the case, and say which. Bankruptcy or a delisting notice: propose the sale. A late report, or a chief executive or finance chief leaving suddenly: find the stated reason. An investigation, the auditor or the numbers behind it: propose the sale, as for a restatement. Any other reason: raise the floor, and add nothing until it is settled. A planned succession changes nothing. An agreed takeover caps the stock at the deal price: weigh selling. New shares sold: add nothing, and check what the money is for.

A stock we watch. A restatement: take the buy off. Bankruptcy: stop watching. A late report or new shares sold: buy nothing into it.

It touches no line: do nothing, and say why in a sentence. Done: one note that says in plain words what the company filed, names the line it touches and gives the verdict, with whatever you did.
```

## News or big move

`NEWS` · rank 8 of 11 · `news.md`

**Raised by:** a trigger. A Review trigger that watches the Market Reviewer's high notes, a % move, volume or a gap fired.

**How it reads, in each place it shows:**

<!-- asset: situation-named NEWS -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; a part for a stock we hold, a part for a stock we watch.

```text
News or a big move. Something happened to this company, or the stock had a day far outside its normal. What woke you is in the stock's Activity.

1. What happened, and when? Read the source and check it against the stock's own price and volume since. A report or filing since the last close is usually why. If it repeats something already in Activity, or you can't confirm it, say so and stop.
2. Whose move was it? Set the stock's day beside its group's and the S&P's. A move far past its group's is the company's own, headline or not. Heavy volume with no news found still means big holders are buying or selling: say so.
3. Which line of the case does it touch? Go down the KPIs. Name the one line, or say it touches none.
4. What follows?

A stock we hold. It proved the case wrong: propose the sale. It weakened it: raise the floor, and say what would make it a sale. It strengthened it: add if the playbook allows one here, or do nothing. A fall ends in a hold, a raised floor, triggers fixed to today's price, or the sale when a line of the case broke. A trim comes only at the playbook's trim, or on a move that looks spent. A fall with its group touches no line, and the floor and sell triggers still stand. A working floor only moves up.

A stock we watch. It ended what the playbook was waiting for: send it to the Writer, or stop watching. News that broke the case ends the watch. The case is stronger and the playbook's buy is true today: propose the buy. A pullback in a long uptrend is bought at its playbook's turn up off the average, never on the falling day: swing traders buy the turn, not the fall. Under a falling 200-day average, leave it. Otherwise move the buy price to where the chart now puts it, or leave it.

It touches no line: do nothing, and say why in a sentence. Done: one note that says what happened and whose move it was, names the line it touches and gives the verdict.
```

## Floor to fix

`PROTECTION` · rank 9 of 11 · `floor-to-fix.md`

**Raised by:** a check in the code. A holding has no working floor (no “Sell if below” trigger, or every one fired with the price still past it); its floor would lose more than 1.5 times its analyst's risk per trade; or, once up by its playbook's floor width, its floor would give back more than that width.

**How it reads, in each place it shows:**

<!-- asset: situation-named PROTECTION -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; a part for a stock we hold, a part for a stock we watch.

```text
The floor needs fixing. This holding has no working floor, or its floor would lose more than a floor may risk, or it locks in far less than the gain. The stock's line has the numbers.

1. What has carried the stock here, and is it still going? Look at its news, its results and its sector.
2. What does the floor lock in, and what would it lose? A floor that fired with the price still past it sells nothing more.
3. Where is real structure on the chart? The 20-day low, a swing low, the breakout price, an average.

A stock we hold. A floor that fired and stayed passed is the plan saying sell: propose the sale. On a day the whole market flushes, sell the first bounce instead, at the broken floor or the 20-day average, whichever is nearer, and say the floor you would set if it is kept. Otherwise raise the floor to just under that structure, or set one there, or propose a trim to the size that floor allows. A trade meant for years gets more room than one meant for weeks. When the floor is the owner's, move the size, not the floor. Leave both only for an event in the next few days that a tight floor would shake out, and name it. A round number is not structure, nor is the buy price by reflex. That the business is intact says whether to own the stock, not how much it can lose.

Done: one note on how the stock got here and what drives it now, with the new floor and what it locks in, the trim, the sale, or the event that holds it.
```

## Review

`REVIEW_DUE` · rank 10 of 11 · `review.md`

**Raised by:** a trigger. A “Review every N days” trigger came due, or a Review trigger on a price level, an average or another indicator fired.

**How it reads, in each place it shows:**

<!-- asset: situation-named REVIEW_DUE -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; a part for a stock we hold, a part for a stock we watch.

```text
A review. Nothing may have happened. The review clock came due, or the price reached a level you asked to look at again.

1. What has happened to the company and the stock since your last note? If nothing, say so.
2. Is the case still true? Go down the KPIs. Name any line that has happened or failed.
3. Is the playbook still working? Check its failure signs and its time limit.
4. Do the triggers still fit the price? Look for a buy price the stock has left behind, a floor far under the gain, a trigger that fired and was never replaced.

A stock we hold. A line proved the case wrong: propose the sale. Otherwise fix the triggers that no longer fit, or leave them.

A stock we watch. The case is stronger and the playbook's buy is true today: propose the buy. The case no longer holds: stop watching. The research is too old to judge: send it to the Writer. Otherwise fix its triggers or leave them.

Change how often you look only with a reason: slower for a quiet stock, sooner before an event. Done: one note with what changed since the last one and the verdict. If you gave the same answer last time, change a trigger or say what is different now.
```

## Just sold

`SOLD_ONE_REVIEW` · rank 11 of 11 · `just-sold.md`

**Raised by:** a check in the code. The stock was sold in the last two weeks and no run has looked at it since.

**How it reads, in each place it shows:**

<!-- asset: situation-named SOLD_ONE_REVIEW -->

**Its text goes to:** the morning run's list only; one text for every stock.

```text
Just sold. This analyst sold the stock in the last two weeks and no run has looked back yet. This is the one look a sold stock gets. The sale's price, date and reason come with the stock, with what it and the S&P have done since.

1. What have the company and the stock done since we sold?
2. Did the reason we owned it survive the sale? Is an event still ahead?
3. Is it worth watching again?

What can follow: watch it again with a buy priced off today's chart; watch it again on a review clock; watch it again with nothing set, which costs nothing; or let it go. A sold stock nobody looks at again is research already paid for and thrown away.

Whatever sold it, its floor, a give-back or the owner: when the reason we owned it survived, the price that proves the sale wrong is the stock back over the level it broke, the floor or its 20-day average, on good volume. Watch it again with the buy there. A stock that fell with the whole market was sold to protect the money, not because the case broke; letting it go throws away a case that still stands. When the reason broke, let it go however far it has bounced.

Done: one note that says what the stock has done since the sale and whether the reason we owned it survived, with whether you watch it again and for what, or let it go.
```
