# Triggers

**A stock has triggers and nothing else.** A trigger is one sentence that says when to act on a stock: "Buy if near $401", "Sell if below $384", "Review 7 days before earnings".

Triggers are how a thesis acts while nobody is watching. They're checked all day, and when one comes true, the right agent looks at the stock.

<!-- asset: card triggers -->

## A condition and an action

Every trigger pairs a condition with one of five actions:

- **Buy** a stock we watch.
- **Add** to a winner we hold.
- **Trim** part of a position.
- **Sell**: the floor, the trail or a time limit.
- **Review**: look again and decide, with no order behind it.

The same sentence shows everywhere: on the thesis sheet, in Activity, and in what the agent reads. A [thesis](theses.md)'s buy and floor are triggers like any other: there is no plan or price target beside them ([Price targets](price-targets.md)).

## What a trigger can watch

Six kinds: the price, the chart's indicators, earnings, filings, news and a schedule. Pick one to see real examples and how each is checked.

<!-- asset: trigger-kinds -->

Every measure, with its numbers, variables, settings and the shape it's saved in: [Trigger measures](../reference/trigger-measures.md).

## Where a stock's triggers come from

A stock answers to three layers of triggers, and the closest one wins:

1. **Its thesis.** [The Writer](../agents/writer.md) names its playbook, and the save writes that playbook's watch triggers, each priced by code from the chart; then the Writer tailors them with `edit_triggers`, each change with its reason, and adds any of its own. Nothing else is added. At the fill, the watch triggers come off and the floor goes on: the buy, the "Stop watching if below" and the triggers marked as the playbook's watch triggers come off, and "Sell if below" goes on at the approved price. Then one run on the stock, [After the buy](../agents/after-the-buy.md), puts on the playbook's holding triggers by reference, each fitted to the thesis with its reason. A trigger written by hand stays. Nothing is written from the horizon: a holding with no playbook inherits the account's review clock. After that, runs keep them current one trigger at a time, and you can edit any of them on the thesis sheet.
2. **Its analyst.** The [analyst](analysts.md)'s rules cover every stock it holds, like the Secular Compounder's "Review if below the 200-day average".
3. **The account.** Rules for every stock on the account, set in Settings → Triggers. A new account starts with these, all yours to change:
   - "Sell if below 15% from the high since we bought", on every holding, set to Send to Agent. An analyst's own give-back (Tech Leaders' and PEAD Specialist's 20%) replaces it on that analyst's stocks.
   - A look every 7 days, for a stock with no review clock of its own.
   - A look on a big day: up 4% or more from yesterday's close on at least twice the normal volume (measured against the volume normal by that time of day), and the same down. Each is set to Send to Agent.
   - Three looks at a holding that is losing, each set to Send to Agent: 5% under what we paid; a fast fall, down 10% from the close 5 days ago and 10% under its high since we bought; and a gain that's gone, a holding that was up 10% or more since we bought and is now under what we paid. A "% move" can be read at the high since we bought instead of today's price: that is our best gain since the buy.
   - A look in the 5 days before a report (Flag for Review), and one the day after it (Send to Agent).
   - A look when the company files something material with the SEC (Flag for Review).

**The account's own triggers, on the market.** Three triggers belong to the account and to no stock: "Run the Portfolio Manager if the S&P is down 2% on the day", the same for up 2%, and "if the S&P closes back over its 20-day average for the first time after closing 8% or more under its high" (its turn up, read on the close), set in their own section in Settings → Triggers: each one's percent, and on or off. No stock inherits them. When one fires, the [Portfolio Manager](../agents/portfolio-manager.md) runs once for the account. Each fires like every trigger: when it becomes true, and not again until a close finds it false.

An inherited rule is never copied onto the thesis, so changing an analyst's style changes every holding at once. Every edit, from any layer, is one line in the stock's Activity. On the stock's Triggers, an inherited rule has a dashed border, and each row ("Review if", "Sell if") shows every one of the stock's own triggers, then the first two it inherits, then a dashed "+9 more" that opens the rest.

**Stop when buying.** Like a broker's stop on buy: with "Automatically set Stop Limits when Buying a Stock" on, a new holding's sale floor is set to Auto-sell, so a fired stop's sale card comes straight to you.

- **No floor, or one further down than the setting's percent:** the sale floor is that percent under the price when you approve the buy, moved to that percent under what you paid once the fill comes in, set as yours, so only you can lower it.
- **A closer floor** (the playbook's chart line, or the analyst's own): it stays where it is, with its note, and becomes the sale. No look line is made above it.

A tighter floor you set yourself is left exactly as it is, including a stop you type on the Trade ticket (on a stock you don't hold the ticket starts empty: the price you type is your sale). With the setting on, a buy is sized for the wider of the floor and the setting's line, so a loss at the sale floor stays within the analyst's risk per trade. Turn it on for the account in Settings → Triggers; an analyst's Triggers tab shows the account's choice until you give the analyst its own, and "Use account setting" puts it back. Adding to a stock you already hold doesn't move the floor. With it off, the buy sets no floor of its own: the stock keeps the one it has.

**The widest stop.** The setting's percent is also the analyst's widest stop. The owner picks it; code holds no ceiling on it (Dec 4). A buy that names no stop gets its playbook's chart line when that is closer, else the widest (see [price targets](price-targets.md)). No agent sets a stop on a stock we hold further under it than that, always measured from what we paid. A stop an agent moves up is never refused: NVDA bought at $218.23 with your stop at $148, an agent may move it to $150. When the stock has fallen so far that even the lowest stop allowed sits above today's price, the agent is told no stop under today's price fits, with the numbers, and proposes the sale or leaves the stop to you. Your own stops are yours: the setting binds the agents, never you. A new analyst starts at 8%.

## When one comes true

Triggers are checked every five minutes while the market is open, plus a pass at 4:20 PM for levels that read the close. A price line or a % move can be set to "only on the close": then only the 4:20 PM pass reads it, so a drop that comes back by the bell doesn't count.

Days after the buy count trading days, the day of the buy being 0: "Review 20 trading days after the buy" is twenty sessions, whatever holidays fall between. Days after a report count from the first session that traded it: the report day for a report before the open, the next session for one after the close. The review clock and days around the event date count calendar days. A named day ("Review on Dec 8, 2026": the day after an investor day or a conference) is true from that day on in New York, so it fires once. Once a run has answered its fire (a note or a decision on the stock), the next close pass takes it off with one Activity line ("Review on Dec 8, 2026 done, removed"), as a filled order comes off; a fire still waiting for the morning run stays, so that run reads what fired. Each day is its own trigger, so a stock can carry two. It belongs to one stock: an analyst's or the account's rule can't be a named day, and a day more than two years out is refused. A review clock shortened to land near a day would keep firing after it.

> **Triggers work like orders.** A trigger fires when it becomes true; one already true when you write it, or change its condition, fires at the next check. After that it fires again only once a market close (4:20 PM) has found it false: a stock wobbling around the line all day fires it once. A trade it leads to uses it up: when a trim or add fills, its trim or add triggers that fired come off the stock (never a sale's). A proposal you decline, or one that expires or is withdrawn, uses nothing up.

| | How often it fires |
|---|---|
| Buy | When it becomes true, then again after a close where it no longer holds. Two buys on one stock true on the same check start one run. The fill takes every buy off. |
| Add | When it becomes true, then again after a close where it no longer holds. Its fill takes it off. |
| Trim | When it becomes true, then again after a close where it no longer holds. Its fill takes it off. |
| Sell | When it becomes true, then again after a close back on the other side. Until then the stock is on the morning run's list every day, declined or not, until a new sale price is set or a close goes back past the line. While a sale waits for your approval nothing new starts; it waits the trading days you set (3 by default) for your answer, and a close back past the line doesn't take it down. |
| Review | When it becomes true, then again after a close where it no longer holds. A review clock fires when due; the review starts the next period. |

There are no waits. A filing fires once per filing, an earnings heads-up once per report and a news note once per note, whatever else has fired. A trigger's card says when it fired and what makes it ready again: "Fired Nov 18 · fires again after a close back above $150".

**Two conditions are "and".** A trigger can need two conditions at once ("above $46.92, on 1.5× volume"). For either of two, write two triggers. A date count before the event can be one of them: it is then a window, the days the other condition may fire in ("Buy if above $H and within 70 days before the event date", the pre-catalyst buys). A window can shut before the day, too: "within 70 to 21 days before the event date" buys only until three weeks out. Days after the buy can be a window the same way: "Sell if below the 20-day average · only on the close and within the first 3 trading days after the buy" reads only in the first three sessions of a holding. On its own it is a schedule and can't buy.

What happens next is the trigger's **On fire**, in the next section. The whole path from the price check to the run, with every rule that holds a fire back: [From fire to run](../deep-dives/trigger-fire-to-run.md).

Which triggers fired, how often the same one fired again, and what each fire led to are on Performance, under Agent work: one chart of fires you can group by action, On fire, what it measures or level, the steps from a fire to a fill, and the triggers that fired most.

## On fire

Where each fire goes, and how what the agent writes comes back to the stock:

<!-- asset: fire-loop -->

| | Auto | Send to Agent | Flag for Review |
|---|---|---|---|
| What happens | The trade, with no agent deciding, then the analyst's write-up of it. With your approval switch on, it comes to you as a proposal right away | A trigger run starts within minutes: one stock, one decision | Goes on the stock's list; the next morning run answers it |
| Buy | ✓ only you set it | ✓ default | — (a trade can't wait for the morning) |
| Add | ✓ only you set it | ✓ default | — (a trade can't wait for the morning) |
| Trim | ✓ sells its size; only you | ✓ default | — (a trade can't wait for the morning) |
| Sell | ✓ agents may set it | ✓ default | — (a trade can't wait for the morning) |
| Review | — (a review is asking) | ✓ the same day | ✓ default |

What a trigger does when it comes true. A trade (a buy, an add, a trim or a sale) says who decides: Auto or Send to Agent. A review says when: Send to Agent (now) or Flag for Review (the next morning run).

- **Auto** (Auto-sell, Auto-buy, Auto-add, Auto-trim): the trade, with no agent deciding; the analyst then writes it up, and says so if it would have done something else. It's sized and checked exactly as an agent's would be: with your Use margin setting off, a buy is paid from cash; a trim sells its size. An Auto-buy names no sale of its own (no one chose one, and a watch's line is never the sale), so it gets its playbook's floor, priced from the chart and held to the playbook's sale rules; with none it is refused, and the refusal is a line in the stock's Activity. With nothing to trade (a buy on a stock we already hold), the agent is asked instead. A review can't be Auto; it is asking.
- **Send to Agent:** a [trigger run](../agents/trigger-runs.md) starts within minutes to look at that one stock and decide.
- **Flag for Review:** a review's only. The fire goes on the stock's list and the next [morning run](../agents/morning-runs.md) answers it. A worrying new filing on a stock we hold still gets a look the same day. A trade isn't offered it: a buy or a sale that waits until tomorrow morning isn't the trade its level was for. To look at a stock in the morning when something happens, the trigger is a Review, and a review on a watch can end in a buy.

**A trim's size** is its own field, shown whenever the action is Trim: the share of the position it sells (50% filled in). It means the same thing in every mode, and the trigger says it everywhere: "Trim 30% if above $150". Auto sells that share. A trigger run woken by the trim sells it too unless the analyst names another size, and the morning run reads it in the same sentence.

Left unset, a review is Flag for Review and everything else is Send to Agent. Auto is always chosen: the stop set when buying and a new analyst's trailing sale are Auto-sells.

An Auto-buy, Auto-add or Auto-trim is yours alone: you set it on the stock itself, or chat sets it at your word, never as an account or analyst rule. Like every trigger, it comes off the stock when its order fills, with a line in Activity ("Its order filled, so it came off: Trim 30% if above $150"). An agent may set an Auto-sell.

Every trade, the agent's or an Auto one, goes through your [approval](approvals.md) switch for its side, buys or sales: with it on, it is a proposal you approve, and an Auto trade waits for you like any other. The dialog says so under On fire.

- **On a stock we only watch,** the line that ends the watch is its own action, "Stop watching if below $384 · only on the close": when it fires, on the timing it saved, it retires the thesis on the spot with one line in its Activity, and its buys go with it: one waiting for your approval is withdrawn, and one you approved that is still working at the broker is cancelled there. If that buy filled first, the stock is a holding and the watch stays, with why in its Activity. No agent wakes and nothing is proposed. The same happens when an analyst stops watching or passes on a stock it watches, or you remove it from the watchlist; and a buy card you approve after its watch ended is withdrawn, not sent. It has no other On fire choice. A "Sell if", "Add if" or "Trim if" line is only on a stock we hold, and a "Buy if" line only on a watch; the other is refused with the fix (to buy more of a holding, an "Add if"), and so is any trigger on our position (a move from our buy price, the high since we bought, days since the buy): it goes on after the buy.

Otherwise the stock is now in a [situation](situations.md), which tells the agent how to answer it.

## How an agent changes them

Every agent changes a stock's triggers one at a time with `edit_triggers`: add one, edit one by its id, or remove one by its id, each with its reason. An agent is shown each id cut to its first 4 characters, longer only where two triggers on the stock (or a rule it inherits) start alike, as git names a commit, and the save takes it or the full one (`lib/agent/triggers/short-id.ts`, resolved in `applyTriggerOps`). The shown id can grow by a character when a look-alike arrives and shrink when it leaves; one an agent already holds still names its trigger, or, once it starts two, is refused with both named. It can name a different trigger only if its own was removed and a new one starts with the same 4 characters, about 1 in 65,536. An edit can change a trigger's number, its action, its timing, or its whole condition: to add volume to a buy, the agent sends the buy's condition and the volume together. The trigger keeps its id, a new condition fires as new, and every rule that holds on an add holds on it (only you lower a floor, the widest stop, which action fits the stock, one trigger of each kind). The reply says what the trigger now reads. A change that can't be made comes back with the rule, what to do instead and the number, and the rest of the call still lands. An agent run prices from the chart: a price is a chart key (the gap day's low, the last swing low) or a live line (the 50-day average), and code writes today's number. Only chat types a price, from your words.

Every reply ends with the stock's triggers against the price, the way an order ticket shows a working order against the last trade:

> PANW now, $393.29:
> Buy if below $350.52: $350.52, 10.9% under the price.
> Stop watching if below $350.51 · only on the close: $350.51, 10.9% under the price.

A line on an average gives the average's number today. A line already true says so: it fires at the next trigger check (every 5 minutes while the market is open), at the 4:20 PM check if it waits for the close, or, if it already fired, only after the stock closes back on the other side of it. A buy or add on a % move from yesterday's close gives its line today and where a close at today's price moves it tomorrow: every close moves that line, so it is true only on a day the stock makes the move (DOCU, Dec 4: "up 16% from yesterday's close" was $89.00 that day, and a close at $91.51 would put it at $106.15). A watch left with nothing that can buy it says "No buy", and a holding whose every floor fired and is still passed says "No working floor". Each saved trigger also says what happens when it fires: for a Stop watching line, the stock leaves the watchlist and no agent looks. These are facts, not refusals: what to do about them is the agent's call.

## Floors only go up

On a stock we hold, no agent can lower a floor, widen a trail, remove a protective trigger, or slow a sale down (from Auto-sell to Send to Agent); the save refuses it, and says where the floor stands against the price and when it fired. No agent can make a buy, add or trim Auto. On a stock we only watch, its Stop watching line only tightens the same way: no agent can lower it or wait longer for it, and none can remove it or move it to another measure while the stock keeps a buy; it comes off with the buy, and you can change it on the stock's sheet. An agent that thinks the watch is over stops watching the stock. After you say No to a stop's sale, the stop stays exactly where it is: it fires again like any trigger, once a 4:20 PM close finds it false and the price crosses it again. An agent may raise it, or propose the sale again with today's reasons; only you lower it, from the stock's page.

Both rules are one setting of yours, **Agents can only tighten a stop or a Stop watching line** (Settings → Triggers), on by default and the same for every stock and every analyst. Turned off, an agent may lower a stop too, inside the analyst's widest stop, and loosen or remove a watch's Stop watching line.

## A trigger you set is yours

A trigger you set (marked "set by the owner" on the row every agent reads) stays yours, whatever any agent does. An agent may do one thing to it: tighten your stop on a stock we hold, by moving its price, while **Agents can only tighten a stop** is on. The stop is still yours afterwards: its note keeps your words with the new price, then says the agent raised it, from your price, and why ("Sell if below $720. You set this. An agent raised it from $710: under Friday's low."). Anything else (its words, when it fires, replacing it, removing it, lowering it, or moving it at all with the switch off) is refused, and the agent is told to say in its note what it would change and why: you decide. Your chat, acting on your word, is you. The same holds for every trigger you set, the stops that come with a buy included.

## Why

A trader always sees a working order against the last price, and knows which of his orders would fill now. An agent editing a trigger had neither: it got back the trigger's sentence and nothing else. On Nov 30 a morning run re-sent PANW's buy at $350.52 with the price at $393.29: the buy sat 10.9% under the price, a cent above the line that would end the watch on the same close, and the reply said "Buy: wording updated". On Nov 19 six watches lost their last buy in one Writer pass and nothing said so; WST's runs moved a buy that had fired to the price four times in a week. A tool's job on a judgment call is to state the consequence in numbers and let the agent decide, so the reply now shows each line against the price, says which already hold, and names a watch with no buy and a holding with no working floor.

The floor rule stays a rule. Seven tries to lower a floor since Nov 17 were all on floors the price had already passed (NVDA, IOT, MU, PLTR): a trader whose stop was hit sells, he doesn't lower the stop. The refusal now says so in numbers ("It is 50.6% above the price and fired Nov 13") and what to do instead: propose the sale, or name the floor you'd set in the note.

A level is marked off the chart, not typed from memory. Only the Writer and After the buy had to use a chart key or a line; a trigger or morning run could type any number (ZS's $210 buy was written with the price already 8.7% past it). Every agent run now prices from the chart; chat types a price only from your words.

## Decisions

- **Dec 6, 2026 (your yes, tracker stop-watching-working-buy).** A watch that ends takes its working buy with it, not just a waiting card: a Stop watching line, an analyst's stop_watching or pass, and your Remove each cancel an approved buy still working at the broker, and a card approved after its watch ended is withdrawn, not sent. Before, the buy kept working, and a fill after the watch ended would have left shares with no thesis and no floor. A buy that filled first keeps the stock, now a holding.
- **Dec 2, 2026 (expert review 4.2).** The reply ends with the stock's triggers against the price, read by the trigger check's own reader; it says which hold now and when they fire, "No buy" on a watch nothing can buy and "No working floor" on a holding whose floors all fired and are passed. Each saved trigger says what a fire does. Refusals say the rule, the next move and the number: an inherited rule is yours to change and the stock's own trigger of that kind beats it; a floor only you lower, with its distance and when it fired; an unknown id lists the stock's ids. A trigger's reason says what it protects or waits for; its action and its On fire setting say what happens. A removal needs a reason. Every agent run prices from the chart (a typed price sent anyway is refused with the fix; the trigger's own price sent back is a wording edit). Your floor rule stays as it is.
- **Dec 5, 2026 (gap g-day-only-buy-lines).** A buy or add on a % move from yesterday's close says, in the reply, its line today and tomorrow's after a close at today's price, so the agent sees it buys a day's move, not a level. On Dec 4 two of four buy cards rode such lines: DOCU's "up 16% from yesterday's close" and ABBV's "up 1% on the day". The Writer is told that a buy on a report goes on a line the report day drew (its middle, as Post-earnings drift prices it, or the gap day's high, as Episodic pivot does), which stays put while the stock works. Nothing is refused.
- **Dec 3, 2026 (expert review 5.6).** After the buy has no block of its own on the floor it was bought with: its instructions say to leave it, and the rule every agent has (only you lower or remove a floor) still applies.

- **Dec 3, 2026 (expert review 1.11-7).** A stop whose sale you declined or let expire is replaced by the analyst with one under today's price, instead of staying above the price guarding nothing. A working stop still only moves up, and nothing moves while a sale waits.
- **Dec 4, 2026 (your call, replacing 1.11-7).** After you say No to a stop's sale, the stop stays as it is; no agent lowers it, only you, from the stock's page. "Agents can only raise a stop" is now a switch in Settings → Triggers, on by default, instead of a rule hidden in code. The widest stop is always measured from what we paid, and a stop an agent raises is never refused by it.
- **Dec 4, 2026 (code-rules audit, g-audit-watch-line).** The watch's Stop watching rule, which lived in code, is part of the same switch, renamed "Agents can only tighten a stop or a Stop watching line". It stays on, so nothing changes until you turn it off.
- **Dec 5, 2026 (your call, #1219's switch).** A trigger you set stays yours. On Dec 4 a research refresh reworded your MU stop at $710 and it became the agent's; PLTR's, CEG's and NVDA's had gone the same way, by a raise or a reword. Now an agent may only tighten your stop, while your switch allows it, and it stays yours, with the raise said on it; every other change is refused with "say it in your note". On your yes (Dec 5), MU's and NVDA's were put back under your name at the prices they have, in your words; PLTR's ($172.23) and CEG's ($230.53) are put back the same way, with the agent's raise from your $170 and $230 said on them.
- **Dec 4, 2026 (expert review 1.2). A % move can wait for the close, like a price line ("Stop watching if down 5% from yesterday's close · only on the close"). The sentences read the way a trader says them: "down 15% from the high since we bought", "up 1% from what we paid" (our cost has one name everywhere), "on 2× normal volume or more", "gapped up 8% or more", "ahead of the S&P by 5 points or more over 3 months". Days after a report count from the first session that traded it (CRWD reported Dec 2 after the close; its "on the day" look never fired). Days after the buy count trading days, so the playbooks say the sessions they mean (20, 10, 5, 42), and they can stop: "within the first 3 trading days after the buy". The RSI and the earnings beat or miss are no longer things a trigger can watch: no style here trades on either, and RSI stays on the stock's row. A line set for any time in the day still reads the price at each 5-minute check, your call: a dip that comes back between two checks isn't what a sell line is for.
- **Dec 3, 2026 (expert review 4.1). Each action says what it does and which stock it is for, in the tool's own description: a line meant to bring a look before any trade is a Review. "Add if" and "Trim if" on a watch, and "Buy if" on a holding, are refused with the fix, as "Sell if" on a watch already was. When some of a call's edits are refused and the rest land, the reply names each refused one and why ("Refused: … — only you lower a floor"), and each is recorded as a refusal, shown in Activity like a refused trade (MU, Dec 1: an agent's cut of your $804 floor to $650 was refused, and you saw only the review that landed). A line that reads the chart, on a stock with no chart numbers yet, says it "can't be checked until the chart numbers load at 6:30 AM" (LLY, Dec 1: saved at 12:37 AM, its "Buy if above the 50-day" already true and unsaid). Nothing changes in what fires.
- **Dec 6, 2026 (expert review F1-2).** The trigger tool says what each condition's number is. Volume, a gap, strength against the S&P, a higher low, insider buying and the review clock took a bare number, and nothing told an agent whether 1.5 meant 1.5 times normal volume, 1.5% or 1.5 points. Each now has one line from its catalog entry ("today's volume so far is that many times its normal volume by this time of day"), printed in the [trigger measures](../reference/trigger-measures.md) reference too.

## Open questions

- **Blocking a buy line the price has already crossed.** When the Writer or After the buy tries to save a buy or add line that is already true at today's price, the app blocks it; trigger runs, morning runs and chat can save the same line. Every agent is now told the line is already true and will fire at the next check, so the block may go and the agent decide. Held for your call.
- **A level no chart level names.** A trigger or morning run that wants a price no chart level gives (a number from a filing, an older base) uses the nearest one or a moving average until review 1.2 adds chart levels.

<details>
<summary>Technical details</summary>

#### Shape
`{ watch, is?, value?, variable?, settings? }`, or `{ match: "all", conditions }` for two or more that must all hold, one level deep. Stored on the thesis, the analyst or the account.

#### Catalog
One entry per measure in `lib/agent/triggers/condition/measures/`, grouped into the six types by `catalog.ts`. Words from `describe.ts`. Each direction button carries what it fires on (`means`, "above fires once the price is above the value (a breakout, adding on strength)"): the agents' tools describe `is` with it (`directionWords`, read by `lib/agent/triggers/schema.ts`), and the measures reference prints it.

#### Check
`trigger-evaluator.ts`: every 5 minutes in market hours, plus a close pass 16:20–16:34 ET. Chart measures read the 06:30 `TickerIndicators` snapshot.

#### Fire semantics
`shouldFire` in `lib/agent/triggers/evaluate.ts`: a trigger fires when its condition holds and it has not fired since a close last found it false (`firedSinceFalseClose`, `lastFiredAt` against `falseAtCloseAt`); a filing and a heads-up read once per event (`oncePerEvent`). The close pass stamps `falseAtCloseAt` on each fired trigger whose condition is false on the close, with every input it reads loaded (`stampFalseAtClose`, `trigger-evaluator.ts`); an inherited rule's is in `Thesis.triggerState`. A change to the condition or action clears both (`freshFire`, `ops.ts`). A sale fire on a position whose sale is still waiting is dropped unstamped (`saleUnderWay`, `lib/proposals/position-lock.ts`). The morning read's `TRIGGER_MATCHING_NOW` reads a sale or trim on its condition alone (`conditionHolds`), so it stays listed while it holds.

#### On fire
`fireMode` in `lib/agent/triggers/fire-mode.ts`: `DO_IT` (Auto), `ASK_NOW` (Send to Agent) or `NEXT_MORNING` (Flag for Review, refused on anything but a `REVIEW` by `fireModeProblem`), stamped on every write. An Auto trade is the tool an agent would call (`doItCall`, `lib/agent/triggers/do-it.ts`), so the approval switch, sizing and checks are the same. A trim's or add's fill takes its triggers off the stock (`takeOffFilled`, `lib/agent/triggers/filled.ts`, from `lib/inngest/functions/reconcile-orders.ts`).

#### Write path
`applyTriggerOps` in `lib/agent/triggers/ops.ts`, shared by `edit_triggers` (through the save), the trigger editor and the buy going through (`armHeldLadderOnFill`, which removes the buy and Stop watching triggers and every trigger marked `playbook: "WATCH"` and writes "Sell if below" at the approved price; the playbook's holding triggers are put on after the fill by After the buy, through `edit_triggers`, `lib/proposals/after-buy.ts`). A new thesis's watch triggers are its playbook's, written by the Writer's save (`writerPlaybookWrites`, `lib/agent/run-thesis-writer.ts`); the save has no field for a trigger. An `edit_triggers` add is one of the stock's playbook triggers by its reference (W1, W2… its watch triggers; H1, H2… a holding's, `playbookRefs`), or one of the agent's own, where a price or a move may be a chart key (`{gapDayHigh}`, the list in `PLACEHOLDERS`, `lib/agent/knowledge/setups.ts`): code writes today's number (`pricedTemplate` and `fillValue` in `lib/agent/knowledge/playbooks.ts`, the chart from `lib/proposals/fill-chart.ts`) before the save, and refuses an unknown key, naming the valid ones, or one the chart can't give today, with why. A live line (an average, a high or low, our entry, the high since we bought) stays a line, read at every check. Every agent run prices only that way: its `edit_triggers` (`schemaFor`) takes a key or a line wherever a trigger is a price, and an edit moves a price to a key (`price`); a number that isn't a price (a %, days, a volume multiple) stays a number. A typed price on an edit is refused with the fix by `priceEditsWith`, unless it is the trigger's own price (then the edit is its other fields). An edit's `condition` (g-edit-condition, `EDIT_CONDITION` in `lib/agent/triggers/schema.ts`) is the add's condition schema, keys priced the same way by `priceEditsWith`; the save passes it to the edit op as `predicate`, which keeps the id, clears the fire state when it changes (`freshFire`), needs an agent's reason, refuses a number sent beside it, and refuses a condition that turns it into a kind the stock already has (`collision`). The trigger editor writes a whole condition through the `replace` op, with the same rules. Chat (`PRINCIPAL_CHAT`) takes a typed price.

#### The reply
`triggersNow` in `lib/agent/triggers/true-now.ts`, after the save, through `readNow` (the live price, the 06:30 snapshot and the open position, as the check reads them): one line per stored trigger with its distance (a buy's move from yesterday's close, its line today and tomorrow, is `dayMoveWords`; `triggerLine` in `lib/agent/triggers/distance.ts`, which reads the line through `lineToday`, the same `variableLevel` and `snapshotLevel` the check's price reader uses in `condition/read.ts`), `holdingNow` for which hold, and `firedSinceFalseClose` for one that already fired. Each saved line's fire is `onFireMeans` in `fire-mode.ts`. The floor refusal's numbers are `describeRatchetViolation` with the price (`ratchet.ts`); the unknown or inherited id's words are `notStored` in `ops.ts`. Which action fits which stock is `actionProblem` in `condition/actions.ts`, read by every write path and the dialog's action menu (`allowedActions`). A chart line with no snapshot says `NO_CHART_YET`. The refused edits of a call that landed are `refusedTriggerOps` in `lib/agent/gate-rejections.ts`: `edit_triggers` names them in its reply, and `defineTool` records each as a `GateRejection` (gate code `trigger_op_refused`) after the landed call answers the earlier ones. The action words are `TRIGGER_ACTION_WORDS` in `lib/agent/triggers/schema.ts`.

#### The account's rules
Stored on `Account.triggers` (Settings → Triggers). A new account's are `accountSeedTriggers` in `lib/agent/triggers/seed-account.ts`: the review clock, `accountStandingRules` in `lib/agent/triggers/defaults.ts` (the trail, the two big-day looks and the three looks at a losing holding, expert review 1.11-1 to 1.11-4, 1.12-4, 1.12-5; the best gain since the buy is the % move's `at: "peak"` setting, read in `lib/agent/triggers/condition/read.ts`), and the earnings and filing wakes. An account never seeded reads `unseededAccountFallback`, with the same ids on every read.

#### The market triggers
Stored on `Account.marketTriggers`, a column no stock's ladder reads, and checked by `checkMarketTriggers` (`lib/agent/triggers/market.ts`) on the trigger check's passes. Its measures (`market`, `market_turn`) are marked `account` on the catalog, which keeps it out of the Add trigger menu and the agents' schema. Settings writes them through the account rules' write path at their own level (`MARKET`, `lib/actions/level-triggers.ts`). See [Portfolio Manager](../agents/portfolio-manager.md).

#### Stop watching
`STOP_WATCHING` is its own action ("Stop watching if", `actionLabel` in `condition/describe.ts`), on a stock we don't hold and never as an account or analyst rule. Its timing is its saved `settings.close`, shown the same in the pill and the dialog. The trigger evaluator sends its fire on a WATCHING thesis to `stopWatching` (`lib/agent/triggers/stop-watching.ts`), which retires it as DROPPED with one Activity line; on a promoted row, or a watch whose buy filled before it could be cancelled or whose cancel the broker didn't confirm, the fire is written down for the morning run, with why. A watch's buys go with it by every door (the line, `stop_watching` once its save's own check passes, a pass through `record_thesis`, `removeWatchlistItem`), through `lib/proposals/watch-ends.ts`, found as a fill finds its watch (the analyst's orders on the ticker, and any naming the thesis): `cancelWorkingBuys` cancels a working buy at the broker first (`cancelPosition`, `lib/actions/closeTrade.actions.ts`, which reads a still-cancelling order again and takes an order sent in the last two minutes with no broker id as unconfirmed), and `endTheWatchsBuys`, in the write that ends the watch, withdraws a waiting card and reads the buys once more, rolling the write back (`WatchKept`) on one approved or filled since. `approveProposal` reads the watch under the same row lock (`watchEndedForBuy`) and withdraws a buy card whose watch ended (`WATCH_ENDED`). A cancel that finds the order filled leaves it PENDING for the order sync, which records every fill (`reconcile-orders.ts`). `resolveLadder` (`lib/agent/triggers/levels.ts`) reads a sale only on a holding and a Stop watching line only on a watch.

#### Floors
`protectiveRatchetViolations` in `lib/agent/triggers/ratchet.ts`; a watch's Stop watching lines, `watchLineViolations` in the same file. Your edits on the sheet are exempt from both. A trigger you set (`source: "PRINCIPAL"`) is checked by `ownersReason` in `applyTriggerOps` (`lib/agent/triggers/ops.ts`): an agent's op on it is refused unless it is `hisRaise` (only its price moved, tighter, with the switch on), which keeps it `PRINCIPAL` and writes its note with `raisedNote`; the chat on your word (`ownersWord`) is exempt. `applyTriggerPutBack` (`lib/actions/thesis-edit.ts`) puts one an agent took over back under your name, at its price, through your own write path; its optional `words` keep a raise an agent made said on it, as `raisedNote` writes it. Both run while `Account.agentsOnlyRaiseStops` is on (default true): the save (`lib/agent/tools/update-thesis.ts`) reads it for a holding and a watch alike and passes it to `applyTriggerOps` (`lib/agent/triggers/ops.ts`), where a read that fails keeps it on. Saved by `saveAgentsOnlyRaiseStops` in `lib/actions/stop-raise.actions.ts` (an owner or editor, on their own account), from `AgentsRaiseStopsSetting` on `app/(settings)/settings/triggers/page.tsx`.

#### Stop when buying
`autoStopOps` and `loadAutoStop` in `lib/trading/auto-stop.ts`, applied by `armHeldLadderOnFill` after the trade's own levels: the sale floor `DO_IT`, added or raised to the line as the owner's, or a closer floor kept where it is. An approval prices it off the live price then (`approveProposal`, `lib/proposals/execute.ts`); the fill moves it to the line under the price paid (`autoStopFillOps`, applied by `moveStopWhenBuyingToFill` in `lib/inngest/functions/reconcile-orders.ts`). The line sizes nothing (g-sizing-ways). `Account.autoStopOnBuy` / `autoStopPct` (default off, 8%); `AgentConfig` holds the same two, null meaning the account's. Saved by `saveAutoStop` in `lib/actions/auto-stop.actions.ts` (0.5–99%). The widest stop is `stopCapProblem` in `lib/agent/triggers/stop-cap.ts`, measured from the buy, run by `applyTriggerOps` on an agent's add or changed stop on a holding (`loadStopCap` reads what we paid and the analyst's percent); a stop at or above the one it replaces passes (`raisesStop`, `ops.ts`), the owner's own stops pass, and a fill's own levels (SYSTEM) are what the buy approved. A new analyst's 8% is `NEW_ANALYST_DEFAULTS` (`lib/analyst-settings.ts`).

#### The card
The card's line is `TriggerPill.tsx`, its words `firesAgainWords` in `condition/describe.ts`. A row's cut is `rowShown` and `INHERITED_SHOWN` in `components/agent/sheets/ThesisTriggersSection.tsx`.

#### Reference
`docs/TRIGGERS.md` · `docs/plans/TRIGGER_MODEL.md` · `docs/plans/TRIGGER_TYPES.md`
</details>
