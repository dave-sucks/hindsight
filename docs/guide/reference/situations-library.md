# Situations library

**Every situation, and exactly what the agent is sent.** The 11 codes in rank order, each with when it is true, where its text goes and the text itself. Then, once, what every stock in a situation carries.

This file is built from `SITUATIONS` in `lib/agent/situations.ts`, the skill files in `lib/agent/engine/skills/` and `ROW_FIELDS` in `lib/agent/row-for-model.ts`; don't edit it by hand. What situations are and where they come from is [Situations](../concepts/situations.md).

## How a situation works

1. A situation is raised by one of your triggers firing, or by one of three checks in the code. Nothing else raises one, and nothing is stored: it is worked out each time the stock is read (`situationsFor`).
2. The stock shows one tag, the same on its line of the stock table, on its page and on the row an agent reads: the decision on the table, then why. A trigger's action is the decision and its condition is the why ("Possible sell · below $804", "Review · every 30 days"). A check in the code shows its name and its fact ("Floor to fix · 2.1% of the account below here"). An agent's row puts the situation's code in front.
3. The situation does one thing: it picks the text below. The text goes to the run that answers. A list of our stocks read at a row's depth (the book every analyst's run is given) carries one `guidance` entry per situation on the list, however many stocks share it. A trigger run gets its stock's texts with the fire. A stock read by name carries its situations' names, not their texts; the chat reads one from the knowledge library when it is asked to act.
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
| **Floor to fix** | A check in the code | A holding has no working floor (no “Sell if below” trigger, or every one fired with the price still past it); a floor the owner didn't set sits further under what we paid than its analyst's widest stop; or, once up by its playbook's floor width, its floor would give back more than that width. |
| **Just sold** | A check in the code | The stock was sold in the last two weeks and no run has looked at it since. |
| **Promoted to live** | A check in the code | A paper analyst was promoted to live money, and its holdings need a decision. |

## What every stock in a situation carries

The same row, whatever the situation and whoever reads it, at one of two depths: the work list's row, and the row in full that a stock opened by its ticker gets. To stop sending a field, delete its line in `ROW_FIELDS`.

**On every row:**

| Field | What it is |
|---|---|
| `stock` | The ticker, held or watch, the direction, the playbook by name (or that it has none), the outlook and conviction |
| `id` | The thesis id a note or a trade names |
| `triggers` | Every trigger as its sentence, with a price line's dollars today and how far the price is from it, and for one that fired, when it fired and when it fires next: the stock's own with their ids and the reason each was written, then the ones it inherits |
| `belief` | The belief |
| `opinion` | The analyst's full view of the stock at today's price; its first paragraph is the summary |
| `research` | When the research was written and at what price |
| `kpis` | The KPIs: what tells us the belief is right, each with the reading that says on track, the reading that says wrong, and when it is read |
| `conviction_rationale` | Why the conviction is what it is |
| `said` | Its Activity from the last 45 days: the last 3 reviews, 3 news notes, 3 of the owner's notes; and the owner's last answer on a trade (an approval or a decline, with words or none) whatever its date |
| `street` | Wall Street's ratings, target range and EPS consensus |

**Only on a stock it applies to:**

| Field | What it is | Sent when |
|---|---|---|
| `analyst` | The analyst that covers it | the read covers more than one analyst |
| `situations` | Each situation it is in, as its tag: the decision on the table, then why | it is in one |
| `floor` | The floor: its price today, who set it, how far the price is from it, and what the position loses or keeps from cost at it, against the account | it is held |
| `expectation` | What the buy expected from its playbook: where to, in about how many trading days, and wrong under the floor; on a holding how far along it is, on a watch the room above against the risk below at today's price | its playbook names an expectation |
| `floor_risk` | How far under what we paid a floor the owner didn't set sits, past the analyst's widest stop and the price that limit puts it at, or that no working floor is left and all of it is at risk; and the structure between it and the price | it is held and a floor the owner didn't set sits past its analyst's widest stop, or no floor of its own can still sell |
| `proposal_waiting` | A trade on it that waits for the owner: its line as get_trades gives it, less the playbook the row names (when and at what price it was proposed, until when it waits, how often it was proposed before, the move and the S&P since, what a sale would realize), the trigger that made it, its order, the last close against the line it fired on, its limit and a buy's floor, and its reason | one waits |
| `waiting_elsewhere` | A trade on the ticker that waits for the owner under another thesis: its line as get_trades gives it (whose, what, when and at what price it was proposed, the move since), its size against the account, a buy's floor | one waits |
| `buyBlockedByFull` | Its buy can't go through: its analyst holds its limit of stocks | it is watched, its buy fired and its analyst is full |
| `heldThroughFloor` | The owner declined its sale or let it lapse: how often, their words, the low since | it is held, that happened in the last 7 days and the price is still past the floor |
| `repeat` | That the same trigger has fired again with nothing changed since | it has |
| `catalyst` | Its event date | its thesis has one, or its playbook needs one and it is missing |
| `last_report` | Its last report: what the company reported against the estimates, and how the report day (the first session that traded it) went: its move against the S&P's, its volume against normal, its low, middle and high | it reported in the last 10 trading days |

**Shorter at a row's depth (the work list):**

| Field | At a row |
|---|---|
| `triggers` | each of its own as its sentence with its id, no reason; an inherited rule only when it fired, the rest said once above the rows |
| `proposal_waiting` | its reason by its first sentence |
| `belief` | its first sentence |
| `opinion` | its first paragraph, the summary |
| `conviction_rationale` | its first sentence |
| `said` | since the last look: its analyst's newest review and every line since, however many, 3 of the owner's notes from the 45 days, and the owner's last answer on a trade whatever its date |

**Only in full (a read at detail full):**

| Field | What it is |
|---|---|
| `company` | What the company sells, to whom and how it makes money |
| `bull_case` | The bull case |
| `bear_case` | The bear case |
| `supersededBy` | The newer thesis that replaced it |
| `paper_record` | Its record on paper: days held, the gain, the reviews |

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
A sale or trim trigger fired. It fired or is true now, or the owner declined its sale, or the sale lapsed, and the price is still past it.

1. Why did we plan to sell here? Its reason says: a floor, a give-back, a broken trend, a profit at a price, or an event ahead. Say why this price sells: the risk isn't worth it, the business is worth this, or the money has a better use.
2. Is the price still past it? A give-back counts from the high since we bought, not a chart's.
3. What is new today in the company, its sector and the market? Is there evidence the stock should go well above what we expected, such as a bid?
4. Did the owner decline this sale? Read their words.

A stock we hold. Propose the sale or the trim. Hold only on that new evidence. After the owner declines the sale, the stop stays where it is: raise it, or propose the sale again with today's reasons, quoting the owner; never lower it. A lapsed sale is one the owner never answered: no proposal waits for the owner, nothing was decided, and the stock sits past its floor with nothing protecting it. Propose it again with today's reasons, or set a working floor under today's price, inside the analyst's widest stop, and say in numbers why the stock is held; standing by a sale that is not there is neither. Far under the floor in a market flush, sell as the playbook's rules say: at the floor, or the first bounce. Two sales that fired together get one decision.

Done: one note. With the sale or the trim, it is that trade's reason, by "A trade's reason" in How you write; held, why we planned to sell here, today's news and what holds it; with nothing new, one line.
```

## Possible buy

`BUY_FIRED` · rank 3 of 11 · `buy-fired.md`

**Raised by:** a trigger. A Buy trigger fired on a watch, or is true when the morning run reads the stock.

**How it reads, in each place it shows:**

<!-- asset: situation-named BUY_FIRED -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; a part for a stock we hold, a part for a stock we watch.

```text
A buy trigger fired: one written in advance to buy this stock fired or is true now.

1. What is new today? A report or news since the last close, its sector, the market. Fresh bad news isn't the buy the playbook meant.
2. Did it confirm by the playbook's checks?
3. How did it get there? A quiet pullback's buy crossed by a big gap isn't that buy: wait for the gap to settle. If it touched the buy and slipped back, say so.
4. Is a report due before the trade can build a cushion? The playbook's rules say whether a buy waits it out.
5. Was this buy passed or declined before? If that reason hasn't changed, pass again, and change the buy to wait for what clears it.

A stock we watch. Every check holds: propose the buy with its floor. Leave the buy as it is: the proposal waits on it. The market and how sure the case is decide a full or half buy, not whether to buy. A check failed: name it and leave the triggers saying what you wait for. A report is near and the playbook waits it out: put the buy after the report, or take it off and add a review after the report. Left as it is, it fires before the report. It didn't confirm: keep its price, add the missing sign. It ran too far for a floor: read what it is doing now (a base, a flag, a gap that held, a pullback) and move it onto the playbook of yours that fits. The case is weaker: take the buy off and keep a review that brings it back, or stop watching. Today's price is no reason for a new buy price.

Done: one note. With the buy, it is the buy's reason, by "A trade's reason" in How you write; without it, what is new and what you wait for; with nothing new, one line.
```

## Possible add

`ADD_FIRED` · rank 4 of 11 · `add-fired.md`

**Raised by:** a trigger. An Add trigger fired on a holding.

**How it reads, in each place it shows:**

<!-- asset: situation-named ADD_FIRED -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; a part for a stock we hold, a part for a stock we watch.

```text
An add trigger fired: a line written in advance to buy more of this holding is true now. Check that it still fits.

1. Does the playbook add here? Its rules say whether it adds on strength, on weakness, or not at all, and on what terms. Does the case say why we would own more?
2. Why did the stock move, and whose move was it: the company's, its group's or the market's? Check the news, sector and market. A rise counts when it confirms the case: the event playing out, estimates rising, the stock above its rising averages. A fall counts only where the playbook adds on weakness, on its terms.
3. Where does the floor go under the bigger position?
4. Did the owner decline this add? If nothing they named has changed since, pass.

A stock we hold. The playbook adds here and the case confirms it: propose the add, with the floor the playbook's rules give the bigger position. It doesn't: leave the add, and set the floor where the playbook's rules put it. The move looks spent, far above its averages on the heaviest volume of the run: propose a trim. Not today, though the plan holds: keep the add and say what you wait for (a near report the playbook doesn't buy into: a review after it).

Done: one note. With the add or the trim, it is that trade's reason, by "A trade's reason" in How you write; with the add kept, why the stock moved and what it waits for; with nothing new, one line.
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

A stock we hold. A floor does not hold through a report: the stock can open past it, and the gap is the loss. Do what the playbook's rules say before a report, set against the gain and that usual move: hold through it, or sell or trim before it. Add into a report only where the playbook's rules buy before one.

A stock we watch. The playbook's rules say whether a buy waits out the report or may come before it.

Done: one note that names the bar the report must clear and the move this stock usually makes on one, with what you did about it.
```

## Report out

`REPORT` · rank 6 of 11 · `report.md`

**Raised by:** a trigger. A Review trigger that watches the company's earnings report or its result fired after the report.

**How it reads, in each place it shows:**

<!-- asset: situation-named REPORT -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; a part for a stock we hold, a part for a stock we watch.

```text
A report is out: its report trigger fired, and it reported in the last few days.

1. What did they report against expectations? Judge a surprise on an estimate under $0.05 a share in dollars.
2. What did management say comes next? Read the call before trusting a number.
3. How did the stock take it: the gap, the volume, and where it closed in the day's range?
4. Which KPI does it touch, and did it clear the bar your note set before the report?

A stock we hold. A broken KPI is a sale: propose it. A gap down on heavy volume that closes near the day's low tends to keep falling for weeks, beat or miss: do what the playbook's rules say, a sale or a stay floored under that day's low. A miss the stock shrugged off stays, floored under structure: say what would change your mind. A beat on both lines, guidance raised: set the floor where the playbook's rules put it; add if the playbook adds. A profit beat with revenue short came from costs: raise nothing on it. A beat the stock fell on: the floor moves up where the playbook's rules move it.

A stock we watch. Read it as it trades after the report: what setup is it forming (a base, a flag, a gap that held, a pullback), and which playbook from your list fits it? Another one fits it now: move it onto that one. The case is stronger and the playbook's buy is true today: propose the buy. A KPI broke: stop watching, or send it to the Writer. Otherwise move the buy to where the chart now puts it, or leave it.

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
News or a big move: company news or a day far outside its normal. Activity says what woke you.

1. What happened, and when? Check the source against the stock's price and volume since. A report or filing since the last close is usually why. Repeats Activity or can't be confirmed: say so and stop.
2. Whose move was it? Set the stock's day beside its group's and the S&P's. A move far past its group's is the company's own, headline or not. Heavy volume with no news still means big holders are trading.
3. Which line of the case does it touch? Name it, or say none.
4. What follows?

A stock we hold. Proved the case wrong: propose the sale. Weakened it: set the floor where the playbook's rules put it; say what would make it a sale. Strengthened it: add if the playbook adds on strength. A fall with its group touches no line: the floor and sell triggers stand. Where the playbook adds on weakness and the case holds, it may add. Otherwise a fall ends in a hold, triggers reset to today's price, or a sale if a line broke; trim only at the playbook's trim or a spent move.

A stock we watch. Read it as it trades now: what setup is it forming (a base, a flag, a gap that held, a pullback), and which playbook from your list fits it? Broke the case: stop watching. Another playbook fits it now: move it onto that one. Stronger, its own buy true today: propose the buy. Otherwise move the buy to where the chart puts it, or leave it.

No line touched: do nothing and say why. Done: one note on what happened, whose move it was, the line it touches and the verdict; with nothing new, one line.
```

## Floor to fix

`PROTECTION` · rank 9 of 11 · `floor-to-fix.md`

**Raised by:** a check in the code. A holding has no working floor (no “Sell if below” trigger, or every one fired with the price still past it); a floor the owner didn't set sits further under what we paid than its analyst's widest stop; or, once up by its playbook's floor width, its floor would give back more than that width.

**How it reads, in each place it shows:**

<!-- asset: situation-named PROTECTION -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; a part for a stock we hold, a part for a stock we watch.

```text
The floor needs fixing. This holding has no working floor, or a floor the owner didn't set sits further under what we paid than the analyst's widest stop, or it locks in far less than the gain. The stock's line has the numbers.

1. What has carried the stock here, and is it still going? Look at its news, its results and its sector.
2. What does the floor lock in, and what would it lose? A floor that fired with the price still past it sells nothing more.
3. Where is real structure on the chart? The 20-day low, a swing low, the breakout price, an average.

A stock we hold. A floor that fired and stayed passed is the plan saying sell: propose the sale. On a day the whole market flushes, do what the playbook's rules say: sell at the floor, or sell the first bounce where its rules name one, and say the floor you would set if it is kept. Otherwise set the floor just under that structure, with the room the playbook's rules give it, inside the analyst's widest stop; when no floor under today's price fits, propose the sale. When the floor is the owner's, move the size, not the floor. Leave both only for an event in the next few days that a tight floor would shake out, and name it. A round number is not structure, nor is the buy price by reflex. That the business is intact says whether to own the stock, not how much it can lose.

Done: one note on how the stock got here and what drives it now, with the new floor and what it locks in, the trim, the sale, or the event that holds it; with nothing new, one line.
```

## Review

`REVIEW_DUE` · rank 10 of 11 · `review.md`

**Raised by:** a trigger. A “Review every N days” trigger came due, or a Review trigger on a price level, an average or another indicator fired.

**How it reads, in each place it shows:**

<!-- asset: situation-named REVIEW_DUE -->

**Its text goes to:** the morning run's list, or the trigger run with the fire; a part for a stock we hold, a part for a stock we watch.

```text
A Review you set ahead of time came due. Its reason says what to answer.

1. What did the stock do since your last note that set off nothing? Its month against the S&P and its sector, its volume, its 50-day and high.
2. What happened to the company: news, filings, estimates?
3. Does the case hold, KPI by KPI?
4. On a holding: how much of its expected move came in the days used?
5. What is coming, and is a trigger set for it: the report or event, the price that proves or breaks the case?

A stock we hold. A KPI broke, a failure sign of its playbook happened, or its time limit came with the stock not working: propose the playbook's planned sale; hold only on new evidence. The stock is working: raise the floor or add as its playbook says. Slipping, nothing broken: name what you wait for, and set the sale at the price that ends the wait. Would you buy it today? If not, what holds it?

A stock we watch. Read it as it trades now: what setup is it forming (a base, a flag, a gap that held, a pullback), and which playbook from your list fits it? Its own buy is true today, the case holds: propose the buy. Another playbook fits it, or the setup its reason names is starting: move it onto that one. The case broke: stop watching. No closer to its buy than a month ago, nothing coming: say why it still earns its place, or stop watching. Otherwise move its buy to where the chart now puts it, or leave it.

A price Review that gives the same answer twice: move it to the price that would change your answer, or take it off. Done: one note, what changed and the verdict; no change is an answer. With nothing new, one line.
```

## Just sold

`SOLD_ONE_REVIEW` · rank 11 of 11 · `just-sold.md`

**Raised by:** a check in the code. The stock was sold in the last two weeks and no run has looked at it since.

**How it reads, in each place it shows:**

<!-- asset: situation-named SOLD_ONE_REVIEW -->

**Its text goes to:** the morning run's list only; one text for every stock.

```text
Just sold. This analyst sold the stock in the last two weeks and no run has looked back yet. This is the one review a sold stock gets. The sale's price, date and reason come with the stock, with what it and the S&P have done since.

1. What have the company and the stock done since we sold?
2. Did the reason we owned it survive the sale? Is an event still ahead?
3. Is it worth watching again?

What can follow: watch it again with a buy priced off today's chart; watch it again on a review clock; watch it again with nothing set, which costs nothing; or let it go. A sold stock nobody looks at again is research already paid for and thrown away.

Whatever sold it, its floor, a give-back or the owner: when the reason we owned it survived, watch it again on its playbook's buy, as its rules say after a sale. A stock that fell with the whole market was sold to protect the money, not because the case broke; letting it go throws away a case that still stands. When the reason broke, let it go however far it has bounced.

Done: one note that says what the stock has done since the sale and whether the reason we owned it survived, with whether you watch it again and for what, or let it go.
```
