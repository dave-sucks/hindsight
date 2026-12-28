# Trigger measures

**Every condition a trigger can watch, with the shape it's saved in.** The thirteen measures, grouped by the six types of the Add trigger menu.

This file is built from `MEASURES` in `lib/agent/triggers/condition/catalog.ts` and the examples in `lib/docs/trigger-examples.ts`; don't edit it by hand. What a trigger is and when one fires is [Triggers](../concepts/triggers.md).

## The shape

A trigger is an action and a condition. A condition is one shape everywhere (the form, the save, the agents' tools): `{ watch, is?, value?, variable?, settings? }`, or `{ match: "all", conditions: [...] }` for two or more that must all hold. Either of two is two triggers. `watch` names the measure below; the rest are that measure's own fields. Anything else in a trigger list reads as a removed condition.

Actions are `ENTER` (buy), `ADD`, `TRIM`, `EXIT` (sell), `STOP_WATCHING` and `REVIEW`, and every measure takes any of them: a trigger is a condition and an action. Only what can't happen on the stock is refused (`actionProblem`, `lib/agent/triggers/condition/actions.ts`): a sale, an add or a trim on a stock we only watch, a buy or Stop watching on one we hold. Every trigger reads as one sentence, from `describe.ts`.

## Price

A level, a line on the chart, or a move from somewhere that matters. Read against the live price every five minutes while the market is open. A level marked only on the close waits for the 4:20 PM pass and the day's closing price, and a floor on a stock you only watch always does. The move from what we paid and the give-back from the high read the position itself: its average cost and the highest price since the buy.

### Price

`watch: "price"` · is: `below` / `above` · value: more than $0 · reads: the live quote

`is`: below fires once the price is below the value (a pullback); above fires once the price is above the value (a breakout, adding on strength).

Takes: is below (a pullback to it) or above (a break through it) the price in value; never below a Street target. settings.close.

**Variables** (stands in for the number):

- `prev_close`: Yesterday's close
- `close_5d`: Close 5 days ago
- `close_20d`: Close 20 days ago
- `entry`: What we paid (only once we own the stock)
- `peak`: High since we bought (only once we own the stock)
- `sma20`: 20-day average
- `sma50`: 50-day average
- `sma150`: 150-day average
- `sma200`: 200-day average
- `high20`: 20-day high
- `low20`: 20-day low
- `high52`: 52-week high
- `low52`: 52-week low
- `street_avg`: Street average target
- `street_high`: Street high target
- `street_low`: Street low target

**Settings:**

- `close`: When it is checked, default false

**Examples:**

- "Sell if below $40.80". The floor. Under the breakout shelf, and above the rising 20-day.

  ```json
  {"action":"EXIT","predicate":{"watch":"price","is":"below","value":40.8}}
  ```

- "Review if above the Street's average target". Past the Street's average target the easy part is done: look again, and let the analyst say whether to press or take it. The Street moves, and so does this line.

  ```json
  {"action":"REVIEW","predicate":{"watch":"price","is":"above","variable":"street_avg"}}
  ```

- "Review if below the 200-day average". A long-term holding losing its 200-day is worth a Review. A state, so it asks at most weekly.

  ```json
  {"action":"REVIEW","predicate":{"watch":"price","is":"below","variable":"sma200"}}
  ```

### Move

`watch: "move"` · is: `below` / `near` / `above` · value: more than 0% and under 100% · reads: the live quote

`is`: below fires once the price is down that % or more from the line in variable (from the high since we bought: a trail; from the 20-day high: a dip); near fires once the price is within that % of the line (an average, the 52-week high); above fires once the price is up that % or more from the line.

Takes: is near (within) value % of an average or high52; below or above by value % from a recent close or entry; below from peak (the high since we bought: a trail) or high20 (that % or more under the 20-day high). settings.close, settings.at.

**Variables** (the number is measured from it):

- `prev_close`: Yesterday's close
- `close_5d`: Close 5 days ago
- `close_20d`: Close 20 days ago
- `entry`: What we paid (only once we own the stock)
- `peak`: High since we bought (only once we own the stock)
- `sma20`: 20-day average
- `sma50`: 50-day average
- `sma150`: 150-day average
- `sma200`: 200-day average
- `high20`: 20-day high
- `low20`: 20-day low
- `high52`: 52-week high
- `low52`: 52-week low
- `street_avg`: Street average target
- `street_high`: Street high target
- `street_low`: Street low target

**Settings:**

- `close`: When it is checked, default false
- `at`: Read at, default price

**Examples:**

- "Buy if within 2% of the 20-day average". Buy the pullback, not the spike: the setup is true near a rising average.

  ```json
  {"action":"ENTER","predicate":{"watch":"move","is":"near","value":2,"variable":"sma20"}}
  ```

- "Sell if down 12% from the high since we bought". A trail. Its line follows the highest price since the buy and never comes down.

  ```json
  {"action":"EXIT","predicate":{"watch":"move","is":"below","value":12,"variable":"peak"}}
  ```

- "Trim 50% if up 15.6% from what we paid". Take a partial at twice the risk.

  ```json
  {"action":"TRIM","predicate":{"watch":"move","is":"above","value":15.6,"variable":"entry"}}
  ```

- "Add if up 7% from yesterday's close". A big up day on a holding asks whether to press it.

  ```json
  {"action":"ADD","predicate":{"watch":"move","is":"above","value":7,"variable":"prev_close"}}
  ```

## Indicator

The chart's own numbers: volume, strength against the S&P, gaps, which way an average is heading, a higher low, the group's fund, the day's move against the group. Read from the chart numbers computed at 6:30 AM each trading day: moving averages, highs and lows, strength against the S&P, recent gaps, the 60-day low and the higher low after it (the newest swing low since, 5 sessions each side, that no low has gone under; a price under it takes it away), and the stock's group fund (its GICS industry's, else its sector's) against the fund's own 20-, 50- or 200-day average, the fund's own numbers from the same morning; the day's move against the group is the stock's % on the day less that fund's, from the live price of each. They sit next to the live price on every pass. Volume and gaps also read today's volume so far. During the session a volume trigger compares it with the normal volume by that time of day; after the close, the whole day's with the 20-day average.

### Volume

`watch: "volume"` · value: more than 0× and up to 50× · reads: snapshot, volume

Takes: value: today's volume so far as a multiple of normal by this time of day, or more (2 = twice). It counts a falling day's volume (selling) the same as a rising day's (buying): for one of them, add a move from prev_close.

**Examples:**

- "Review if on 2× normal volume or more". Twice the normal volume means someone knows something. Look before it moves.

  ```json
  {"action":"REVIEW","predicate":{"watch":"volume","value":2}}
  ```

### vs. S&P

`watch: "strength"` · value: from -100 to 500 points · reads: snapshot

Takes: value: its return minus the S&P's, in percentage points, over settings.window 1M, 3M or 6M (negative: no further behind than that).

**Settings:**

- `window`: Measured over, default 3M

**Examples:**

- "Review if ahead of the S&P by 5 points or more over 3 months". Leading the market by 5 points over three months: a leader worth a closer look.

  ```json
  {"action":"REVIEW","predicate":{"watch":"strength","value":5,"settings":{"window":"3M"}}}
  ```

### Gap up

`watch: "gap"` · value: more than 0% and up to 100% · reads: snapshot

Takes: value: the % it opened above yesterday's close, or more.

**Examples:**

- "Buy if gapped up 8% or more". An 8% gap up at the open: an episodic pivot.

  ```json
  {"action":"ENTER","predicate":{"watch":"gap","value":8}}
  ```

### Average's direction

`watch: "trend"` · is: `above` / `below` · no number · reads: snapshot

`is`: above fires once the average is more than 0.5% higher than 20 sessions ago; below fires once the average is more than 0.5% lower than 20 sessions ago.

Takes: is above (rising) or below (falling): the average in value, sma50 or sma200, against 20 sessions ago.

**Variables** (stands in for the number):

- `sma50`: 50-day average
- `sma200`: 200-day average

**Examples:**

- "Review if the 200-day average is falling". The 200-day average has turned down: the long uptrend a pullback buy needs is gone.

  ```json
  {"action":"REVIEW","predicate":{"watch":"trend","is":"below","variable":"sma200"}}
  ```

### Higher low

`watch: "higher_low"` · value: from 0% to 50% · reads: snapshot

Takes: value: the % its newest swing low since the 60-day low sits above that low, the price still above it.

**Examples:**

- "Review if holding a higher low 3% or more above the 60-day low". A leader knocked down with its group has dipped again and held above the low: the selling may be done, so look at it again.

  ```json
  {"action":"REVIEW","predicate":{"watch":"higher_low","value":3}}
  ```

### Group's fund

`watch: "fund"` · is: `above` / `below` · no number · reads: snapshot, fund

`is`: above fires once the stock's group fund (its GICS industry's, else its sector's) is above the average; below fires once it is below the average.

Takes: is above or below: its group's fund (its GICS industry's, else its sector's) against the average in value, sma20, sma50 or sma200. settings.close.

**Variables** (stands in for the number):

- `sma20`: 20-day average
- `sma50`: 50-day average
- `sma200`: 200-day average

**Settings:**

- `close`: When it is checked, default false

**Examples:**

- "Review if its group's fund is above its 20-day average · only on the close". The whole group sold off; its fund closing back over its 20-day says the money is coming back to the group, so look at the leader again.

  ```json
  {"action":"REVIEW","predicate":{"watch":"fund","is":"above","variable":"sma20","settings":{"close":true}}}
  ```

### vs. its group

`watch: "group_move"` · is: `below` / `above` · value: more than 0 and up to 50 points · reads: snapshot, fund

`is`: below fires once the stock's move on the day is that many points or more under its group fund's (its GICS industry's, else its sector's); above fires once the stock's move on the day is that many points or more over its group fund's.

Takes: is below (behind) or above (ahead); value: points between its % on the day and its group fund's.

**Examples:**

- "Review if behind its group's fund by 4 points or more on the day". Down 4 points more than its group on the day: something happened to the company, not to its industry. A stock that falls with its whole group has had the group's day.

  ```json
  {"action":"REVIEW","predicate":{"watch":"group_move","is":"below","value":4}}
  ```

## Earnings

Before a report, and in the days after the first session that traded it. Read from the earnings calendar on every pass, one call for the whole book. A heads-up fires before the report date, once per report. After a report counts trading days from the first session that traded it: the report day for one before the open, the next session for one after the close. Its fire carries the figures in its Activity line.

### Report date

`watch: "report"` · is: `before` / `after` · value: a whole number from 1 to 14 days · reads: earnings

`is`: before fires once the next report is that many days away or fewer (a heads-up); after fires once the last report's first trading day was that many trading days ago or fewer (0: that day itself: the report day for a report before the open, the next session for one after the close).

Takes: is before: the next report is value days away or fewer (1 to 14); after: its first trading day was value trading days ago or fewer (0 to 5; 0 is that day).

**Examples:**

- "Review if within 3 days before earnings". Three days out: decide whether to hold through the print.

  ```json
  {"action":"REVIEW","predicate":{"watch":"report","is":"before","value":3}}
  ```

- "Review if on the report's first trading day". The day the market trades the print: how the stock takes it is the verdict.

  ```json
  {"action":"REVIEW","predicate":{"watch":"report","is":"after","value":0}}
  ```

## Filing

What the company tells the SEC, and what its insiders buy. Read live from SEC EDGAR, once per pass for every stock with a filing trigger, looking back four days. Each filing fires once; filings cluster, so there's no rest period. Insider buying counts the buyers of open-market purchases from Form 4s, refreshed every morning: each person or fund once, however many filings it makes (a fund filing as three entities, or two owners reporting one joint purchase, is one buyer).

### SEC filing

`watch: "filing"` · no number · reads: filings

Takes: value: the filing, by 8-K item ("item 5.02") or form ("form S-3"), or "anything material" or "a red flag".

**Variables** (stands in for the number):

- `tier:MATERIAL`: Anything material
- `tier:RED`: A red flag
- `item:1.01`: Major agreement signed (8-K 1.01)
- `item:1.02`: Major agreement ended (8-K 1.02)
- `item:1.03`: Bankruptcy or receivership (8-K 1.03)
- `item:1.04`: Mine safety shutdown (8-K 1.04)
- `item:1.05`: Cybersecurity incident (8-K 1.05)
- `item:2.01`: Acquisition or sale completed (8-K 2.01)
- `item:2.03`: New debt (8-K 2.03)
- `item:2.04`: Debt accelerated (8-K 2.04)
- `item:2.05`: Restructuring or layoffs (8-K 2.05)
- `item:2.06`: Asset write-down (8-K 2.06)
- `item:3.01`: Delisting notice (8-K 3.01)
- `item:3.02`: Shares sold privately (8-K 3.02)
- `item:3.03`: Shareholder rights changed (8-K 3.03)
- `item:4.01`: Auditor change (8-K 4.01)
- `item:4.02`: Past financials can't be relied on (8-K 4.02)
- `item:5.01`: Change in control (8-K 5.01)
- `item:5.02`: Officer or director leaving or joining (8-K 5.02)
- `item:5.03`: Bylaws or fiscal year changed (8-K 5.03)
- `item:5.04`: Benefit-plan trading halted (8-K 5.04)
- `item:5.05`: Ethics code changed (8-K 5.05)
- `item:5.06`: Shell company status changed (8-K 5.06)
- `item:5.07`: Shareholder vote (8-K 5.07)
- `item:5.08`: Director nominations (8-K 5.08)
- `item:7.01`: Press release (8-K 7.01)
- `item:8.01`: Other events (8-K 8.01)
- `form:NT 10-K`: Late annual report (NT 10-K)
- `form:NT 10-Q`: Late quarterly report (NT 10-Q)
- `form:SCHEDULE 13D`: Activist stake (5%+) (SCHEDULE 13D)
- `form:424B5`: Shares or bonds offered (424B5)
- `form:S-3`: Registration to sell shares or bonds (S-3)

**Examples:**

- "Review if it files something material with the SEC". Anything material: a deal, a departure, a guidance change.

  ```json
  {"action":"REVIEW","predicate":{"watch":"filing","variable":"tier:MATERIAL"}}
  ```

- "Review if it files a red-flag filing with the SEC". A red flag: a restatement, an auditor change, a going-concern note.

  ```json
  {"action":"REVIEW","predicate":{"watch":"filing","variable":"tier:RED"}}
  ```

- "Review if it files an 8-K 8.01 (other events)". Other events, where companies announce FDA dates and trial results.

  ```json
  {"action":"REVIEW","predicate":{"watch":"filing","variable":"item:8.01"}}
  ```

### Insider buying

`watch: "insiders"` · value: a whole number from 1 to 10 insiders · reads: snapshot

Takes: value: how many insiders bought in settings.days, 30 or 90 (30 unless said), each person or fund once.

**Settings:**

- `days`: Look-back, a whole number from 1 to 90 days, default 30

**Examples:**

- "Review if at least 3 insiders buying · in the last 90 days". Three insiders buying with their own money is a signal worth reading.

  ```json
  {"action":"REVIEW","predicate":{"watch":"insiders","value":3,"settings":{"days":90}}}
  ```

## News

A high note from the Market Reviewer on the stock. Read right after the Market Reviewer saves its 9:00 AM notes, and on every pass in market hours. Only a note it marked high counts; a medium or low note starts nothing. One fire per stock per note: a note holds only if it was written after the trigger last fired, and within the last day.

### News note

`watch: "note"` · no number · reads: notes

Takes: the Market Reviewer's high-impact news note on the stock; nothing more.

**Examples:**

- "Review if the Market Reviewer writes a high note on it". Something happened to the company that could change what we do today.

  ```json
  {"action":"REVIEW","predicate":{"watch":"note"}}
  ```

## Schedule

Clocks, not conditions: look again, or leave on time. Every N days counts calendar days from the last real review, so a stock someone just looked at waits its full interval. After the buy counts trading days from the fill, the day of the buy being 0, and can shut after a far end (the first 3 trading days after the buy) so it joins a condition. Around the event date counts calendar days from the date on the thesis. On a named day is true from that day on in New York, so it fires once.

### Repeat

`watch: "repeat"` · value: a whole number from 1 to 365 days · a clock, stands alone

Takes: value: that many calendar days since the stock's last review.

**Examples:**

- "Review every 30 days". The review clock: re-underwrite a quiet holding once a month.

  ```json
  {"action":"REVIEW","predicate":{"watch":"repeat","value":30}}
  ```

### From a date

`watch: "from_date"` · is: `after` / `before` / `on` · value: a whole number from 0 to 260 days · a clock, stands alone

`is`: after fires once that many days have passed since the date in variable (from the buy: trading days, the buy's day being 0); with until after the buy, and no more than until trading days; before fires once the event date is that many days away or fewer; with until, and more than until days away; on fires once the day in settings.date has come (New York), with no value and no variable; for an investor day or a conference, name the day after it.

Takes: is after: value days since variable "buy" (trading days, its day 0) or "event"; before: value days or fewer to the event; settings.until shuts the window. on: the day in settings.date (YYYY-MM-DD), nothing more.

**Variables** (the number is measured from it):

- `buy`: The buy
- `event`: The event date

**Settings:**

- `until`: When the window shuts: days before the event (70 to 21 days before), or trading days after the buy (the first 3), a whole number from 1 to 364 days
- `date`: The day, YYYY-MM-DD (On only)

**Examples:**

- "Sell 42 trading days after the buy". The setup's time limit, in trading days: out before the next report if it hasn't worked.

  ```json
  {"action":"EXIT","predicate":{"watch":"from_date","is":"after","value":42,"variable":"buy"}}
  ```

- "Review 10 days before the event date". Ten days before the FDA decision: size up, hold, or step aside.

  ```json
  {"action":"REVIEW","predicate":{"watch":"from_date","is":"before","value":10,"variable":"event"}}
  ```

- "Review on Dec 7, 2026". The R&D day: one look at what it showed, then nothing more (g-look-on-a-day).

  ```json
  {"action":"REVIEW","predicate":{"watch":"from_date","is":"on","settings":{"date":"2026-12-07"}}}
  ```

## The account's own

A trigger on the market belongs to the account (`Account.marketTriggers`, `lib/agent/triggers/market.ts`), not to a stock: no stock inherits it, and no Add trigger menu or agent's tool offers it. Its one action is `RUN_PORTFOLIO_MANAGER`: when it fires it starts one Portfolio Manager run for the account. Checked every 5 minutes in market hours, never on a quote older than 15 minutes; the turn is read on the 4:20 PM close pass, from two years of SPY's daily closes.

### S&P move

`watch: "market"` · is: `below` / `above` · value: more than 0% and up to 20% · reads: the live quote

`is`: below fires once the S&P 500 is down that % or more from yesterday's close; above fires once the S&P 500 is up that % or more from yesterday's close.

**Example:**

- "Run the Portfolio Manager if the S&P is down 2% on the day".

  ```json
  {"action":"RUN_PORTFOLIO_MANAGER","predicate":{"value":2,"watch":"market","is":"below"}}
  ```

### S&P turn

`watch: "market_turn"` · value: more than 0% and up to 50% · reads: closes

**Example:**

- "Run the Portfolio Manager if the S&P closes back over its 20-day average for the first time after closing 8% or more under its high".

  ```json
  {"action":"RUN_PORTFOLIO_MANAGER","predicate":{"value":8,"watch":"market_turn"}}
  ```
