# Price targets

**Hindsight has no price target of its own, and no plan.** A stock has its [triggers](triggers.md) and nothing else. "Target" only ever means Wall Street's number, shown as a card and watchable by a rule, never a level we set.

## What a stock carries instead

Each of these is an ordinary trigger, written one at a time by an analyst or by you, and named for its kind:

- **The buy.** The price the analyst wants to pay: "Buy if above $401". On a stock we hold it is gone; what we paid is the fill.
- **The floor.** The sale that caps the loss: "Sell if below $384". A buy needs one; it sizes the trade. There is no minimum reward for taking a trade, and no ratio is computed: the house has no target to measure one against.
- **A Trim, only where the playbook has one.** "Trim 50% if above $X" at the prior high, put on as a Trim by the run after the fill, by its reference, priced by code from the chart and the buy. Most of the eight [playbooks](../reference/setups.md) carry none, and that is complete.

There is no separate field for any of them, no second way to write them and no template that stamps them. An agent changes one by its id, the way it changes any trigger.

## What a buy expects

A playbook can say what a buy on it expects: where the price should go and in about how many trading days, wrong under the floor. Only the pullback playbook says so today (the prior high, in 10 trading days); each other playbook's review writes its own. Code prices it from the chart when the buy is proposed and keeps it with the buy. The stock's row says it, with how far along it is on a holding and the room above against the risk below on a watch. It is not a target of ours: nothing trades on it and no trigger reads it. A move you want to act on is a trigger.

## Stop watching if

A stock we only watch has no floor. It has the place it would stop watching, its own kind of trigger: **"Stop watching if below $384 · only on the close"**. When the stock closes below it (the 4:20 PM pass, never an intraday dip, because that is how it is saved), the watch ends: the thesis retires as dropped, with one line in its Activity naming the trigger. No agent wakes and nothing waits for your approval, because no money moves. It never sells.

The holding's sale comes with the buy. By default it is the playbook's floor, priced by code from the chart by its floor's own words: the level they name (a pullback's or a run-up's swing low, a breakout's base low, a flag's low, a gap day's low, the drift's report day's low), or the other level they take when it is higher (a breakout's, flag's or PEAD's 8% under the buy, a pullback's one ATR under the average its buy trigger names), never past the % they allow, and held to the playbook's sale rules: at least its minimum ATR from the buy, and no further under it than the playbook's widest sale (a breakout's, flag's or PEAD's 8%, an insider cluster's 12%, a compounder's 15%), on every stock on that playbook. When a stock's minimum distance is already past its widest sale, no floor can keep both rules, so the buy is refused once and the stock stays on watch. Code never writes a floor that breaks its words. Where the words name no level the chart has (an insider cluster's lowest purchase price, a flush's low), or the default fails those rules, the analyst names the price itself, with its reason, and so it may whenever it sees a better level. An Auto buy whose floor can't be priced is refused, and says why. You can change it when you accept the buy, and a price you change is yours. When the buy goes through, the buy and the Stop watching line come off and "Sell if below" goes on at the price you approved. A fire of that line proposes the sale, which waits for you.

## Wall Street's targets

Every stock on the book has Wall Street's 12-month targets, pulled each morning: the low, the average and the high, with the ratings split and the EPS revisions. They are shown as the Analyst targets card on the stock's page and read by every agent on the stock's row, as Wall Street's numbers alone.

A rule can watch them. The Street's average, high and low are [trigger](triggers.md) variables, reached from below only: "Review if above the Street average" moves when analysts move. The Street is never a floor: "Sell if below the Street average" cannot be saved.

## Why

A target the house computed to clear a ratio was a number nobody believed, and it was quoted three times on every row an agent read. A plan written in boxes beside the triggers was a second copy that could disagree with them. The buy and the floor are the analyst's conviction in two triggers; the Street is evidence; the upside, where there is one, is a rule to look again. The Trade ticket's target box was the last place to type a target of our own; it is gone (expert review 2.4), and nothing reads or writes the position's old target column, which a later change drops.

## Technical details

A stock's prices are its triggers (`lib/agent/triggers/`), edited by `edit_triggers` (`add`, `edit`, `remove`); the Writer's save writes a new thesis's playbook watch triggers, priced from the chart. Nothing stores a price, and nothing sums the triggers into a buy, floor or target: an agent reads each trigger as its sentence, the sheet lists them in its Triggers section, and the chart draws one line per price trigger labelled with its sentence (`priceLines` in `lib/agent/triggers/price-levels.ts`, which keeps only that, a trigger's own price and the one-per-slot rule). Cards show none of them; the stock table's Buy and Floor cells and a row's trigger lines price them today where the check and the edit_triggers reply price them (`lineState` on `lineToday`, `lib/agent/triggers/distance.ts`), stored nowhere. What we paid is the position's `avgCost`. A buy carries its own sale: `place_trade` takes `sell_if_below` and `sell_reason`, holds it to the playbook's sale rules (`saleRuleProblem` in `lib/agent/position-sizing.ts`, with the account's playbook numbers and the 06:30 snapshot's ATR), sizes the buy off it and stores it on the pending position (`stopLoss`, `stopReason`); `armHeldLadderOnFill` (`lib/proposals/thesis-flips.ts`) writes it at the fill through the FLOOR level op. The playbook's other holding triggers are put on after the fill by After the buy, each by its reference through `edit_triggers`, priced by code from the chart and the buy (`lib/proposals/after-buy.ts`); a new proposal leaves `targetPrice` empty. A buy's expectation is `Setup.expectation` (`lib/agent/knowledge/setups.ts`), priced by `priceExpectation` (`lib/agent/expectation.ts`) in `place_trade` and stored on the buy's `Order.expectation`; a watch's is priced from today's chart at its buy line (`watchExpectation`, `buyLine`) when get_theses reads the stock, and the row's `expectation` line writes the words (`lib/agent/row-for-model.ts`). A Stop watching trigger retires the watch through `stopWatching` (`lib/agent/triggers/stop-watching.ts`), called by the trigger evaluator. The Street rows are `StreetConsensus`, one per stock per day (`lib/market-data/street-consensus-store.ts`); the Street variables are `street_avg`, `street_high` and `street_low` in `lib/agent/triggers/condition/variables.ts`, and the row's Street line is `streetLine` in `lib/market-data/street-consensus.ts`.
