# Trigger runs

**When a stock moves, an analyst looks.** A trigger comes true, and within minutes its analyst reads that one stock and decides.

A fired trigger is the plan the analyst made with the research fresh. The run looks at the stock whole, as it is today, and carries the plan out unless something the plan didn't weigh says otherwise: it proposes the trade, redraws the line, or holds and says why. When the trigger was set to Auto, the trade is already made, and a different agent, the post-trade write-up, writes the note on it.

```facts
Model: gpt-5.4
Starts: Minutes after a fire
Steps: Up to 15
Tools: 16
Saves: a note, trigger edits, a trade or move proposal, a watch ended
```

```chat
caption: A sale trigger fires on SHOP during the day.
tools: Trigger fired on $SHOP
- SHOP: Sell if below $96 · $95.12 at 10:40 AM
tools: Pulling $SHOP's snapshot (+1 more)
- SHOP: $95.12 · 0.9% under the floor · volume 1.6× normal
- No company news since the report; software is down 2.4% on the day
text: Selling $SHOP (−3.4%) at $95.12. The floor sat under the gap-day low and broke on heavy volume with nothing new on the business. The drift has failed.
tools: Closing $SHOP position
- SHOP [sell] {Proposal}: Sell 120 shares at about $95.12 · waiting for your approval
```

## What it does

A trigger run is an analyst's short look at one stock, started when one of its [thesis](../concepts/theses.md)'s [triggers](../concepts/triggers.md) comes true. Its triggers said "buy here" and "sell there"; this is where they meet the live price. One stock, one decision, fifteen steps at most. Deep research goes to [the Writer](writer.md) instead.

Why a run and not an automatic order? A level is a call made days ago. The run looks at the stock today (the news, the case, the price, your words) before anything reaches you, and says what it saw either way. A reason that was already there when the trigger was written was weighed then, so it isn't a reason to pass now. Any fire can end in any move: a review can end in a buy, a sale or an add, the same as a buy or a sale can end in a pass.

## When it runs

Every five minutes while the market is open, plus a pass at 4:20 PM for levels read on the close, every trigger on every stock is checked. When a trigger set to **Send to Agent** comes true (every trigger but a review, unless you chose otherwise), the fire is written into Activity and a trigger run starts on that stock.

- **A trigger fires when it becomes true, like an order.** A buy, a review, a sale, an add or a trim fires on the first check its condition holds, and again only after a 4:20 PM close finds it false. A trade it leads to uses it up: when the order fills, it comes off the stock. Two buys on one stock true on the same check start one run.
- **Reviews are flagged for the morning, unless sent to the agent.** A review is a question, not an order, so by default (**Flag for Review**) it goes on the stock's list for the next [morning run](morning-runs.md). Set to **Send to Agent**, it starts a trigger run the same day, which answers it with the review's skill (each one is a run, about 6–18 cents). A fire on a watch with no view starts no run: code sends the stock to [the Writer](writer.md). A worrying new filing on a stock we hold always gets a look the same day.
- **A trim names its size.** The run is told "Trim 30% if above $150", and a partial sale it makes without naming a size sells that 30%.
- **An Auto trade is made first, then written up.** An Auto-sell, Auto-trim, Auto-buy or Auto-add happens with no agent deciding: the trigger run makes the trade the agent would have made, with the same tool, sizing and checks, and it goes through the same [approval](../concepts/approvals.md) as any trade. Then the same run reads the stock and writes the note, with no trade tools: the case for the trade, written as a [trade's reason](../concepts/theses.md) (the trade and why now, what the business is doing, what the price means, and what it loses where it's wrong), and whether the analyst backs it. That note is the trade's reason on the card and in the email. A refused trade is written up the same way. An Auto buy or add sent at once (approval off) is written up instead by the run after its fill, [After the buy](after-the-buy.md), so it is written up once. Like any trigger, it comes off the stock when its order fills.

## What it reads

<!-- asset: context trigger_run -->

Its first message opens with the date line. Of the Market and portfolio reads it gets the [market numbers](market-reviewer.md#the-market-numbers) alone, written by code when the request is built (the S&P 500 and Nasdaq 100, the regime, the 11 sectors, VIXY, our stocks reporting in the next 14 days), printed before the stock's row. It gets no portfolio snapshot and no digest: its decision is on one stock, whose position is on its row, the analyst's open slots are in the analyst's text, and code sizes a buy. The rest of the account is the [Portfolio Manager](portfolio-manager.md)'s. The write-up of an Auto trade gets the same, as every run about a stock does.

The stock's row, the same one `get_theses` gives every agent: the position, every trigger with its id, the belief, the opinion, the KPIs, why the conviction, the playbook's checks, Wall Street's view, and the stock's Activity as one list: from the last 45 days, the last 3 reviews, 3 news notes of medium or high impact, 3 of your notes and your last decline (see [Theses](../concepts/theses.md); the Thesis tab's Agent insights is a different cut, the newest 5 with a note). A fire or a trigger edit is not in that list: a trigger that fired says so on its own line. A trigger you set or changed says so on its line with the day and what it was before ("Sell if below $804 · set by the owner Nov 11, was $930.60"; the row says "the owner", since to an agent "you" is the agent), read from the stock's own Activity. A trigger's note is on it only when you or an analyst wrote one; a note the app wrote (a template's, or a default that only restates the trigger) isn't shown. The stock's playbook is in its instructions, with its lines for where the stock is, each marked on the stock or not: on a holding its holding lines, the same block [After the buy](after-the-buy.md) reads, so an add or a sale fire is judged against the plan written for that stock (a compounder adds on weakness, a breakout only on strength); on a watch its watch lines. Its message is the fire, from the trigger check, said once, in the words the row uses: "A trigger fired on $ACN: "Buy if within 2% of the 50-day average" at $230.59 (trigger …)." Then what else the check knows (a report's numbers, what fired with it, on a pre-event buy the days to the event date), then the ask. The trigger's note is on the row beside its id. The instructions for each [situation](../concepts/situations.md) the stock is in end its instructions. The row already has the price, the averages and Wall Street's view, and `get_stock_data` says so in its description: it is for a fresh quote before a trade, another stock or a rival, or the chart's swings, base and gaps. One web search gives the stock's latest news, so the note can say why it moved.

Right after a trigger set to Auto makes or tries a trade, the run that writes it up is its own agent, with no trade tools. Its message opens with the fire by its label: "Your Auto-sell on $IOT fired: "Sell if below $41.42" at $41.30 (trigger …). It made its trade with no analyst deciding." Then the trade, and the message ends there: what to do with it is in its instructions. It is sent this:

<!-- asset: context post_trade_writeup -->

A give-back is measured from the highest price since the buy, over the whole holding, and the fire's message says that high and the line as numbers: "The drop is measured from $990.00, the highest price since we bought, checked every five minutes over the whole time we've held it. The sale line is $841.50, 15% under it." That a lower high read off a short chart is no reason to call the fire false, and that declining a sale takes something new about the business, is the sale skill's to say.

## What it decides

- **Act:** propose the sale or the trim with `sell`, the add with `add`, or the buy with `place_trade`. Its sale is the playbook's chart line, priced by code from the chart, when it is closer than the analyst's widest stop, else the widest; the run names its own with `sell_if_below` and `sell_reason` when it sees a better level inside the widest. You see it, and can change it, when you accept the buy. The playbook's other holding triggers (its Trim, a review) are put on after the buy fills by [After the buy](after-the-buy.md), each by its reference, priced by code from the chart and the buy. On the live account, the [proposal](../concepts/approvals.md) reaches your queue, your email and your phone at once.
- **Tighten the sale:** move the trigger to a price the chart gives, a chart key or a line (`edit_triggers`); the reply shows each of the stock's triggers against the price. It can raise a floor; it can never lower one, widen a trail or delete a protective trigger on a stock we hold (your setting "Agents can only tighten a stop or a Stop watching line", on by default). After you say No to a stop's sale, the stop stays where it is: the agent raises it or proposes the sale again with today's reasons. If it thinks a floor's price is wrong, it says so and names the price, and lowering it is yours to do on the thesis.
- **Write a playbook's watch triggers:** a review on a stock we only watch can be a playbook's way in (an episodic pivot's gap). Every trigger run is shown the stock's own playbook (what it is and what it needs; what confirms a buy and what failure looks like are on the stock's row, said once), with its lines for where the stock is, a watch's or a holding's, each marked on the stock or not (a stock with no playbook is told it has none), and adds the one that fits with `edit_triggers`, each trigger by its reference (W1, W2…): code prices each from the chart that day and marks it the playbook's.
- **Move a watch onto the way it sees, or back:** `edit_triggers`' playbook choice (`setup_id`) on a watch takes the old playbook's watch lines off and puts the new one's on, priced from today's chart, by the Writer's own rule, with one line on the stock's Activity. From a watching playbook onto a trade playbook that is the way's buy; back onto the watching playbook, its looks. If code can't price the buy today, the move is refused with the reason and nothing changes; a buy now at the market is still the run's to make. On a stock we hold, the same choice switches the playbook that manages the trade.
- **Write up an Auto trade:** with no trade tools, the case for the trade, written as a [trade's reason](../concepts/theses.md) (the trade and why now, what the business is doing, what the price means, and what it loses where it's wrong), and whether it backs it. An Auto line is a decision made ahead of time, so it backs it unless today's look finds something new the line didn't weigh (news on the company, a part of the case that broke, your words). A floor is where the buy said we were wrong, so "the business hasn't broken" is no reason against one; the same for a give-back. When it doesn't back it, it says what is new and what it would do instead; you decide on the card. Its note is the trade's reason.
- **Hold, with a reason:** what is going on with the stock and why it isn't acting. A sale it doesn't make stays on the morning run's list every day until a close goes back past the line, and so does one you declined or let lapse; the trigger fires again, with a new run, only after a close back on the other side. While a trade waits for your approval on the stock, the run sees it on the stock's row and leaves it, withdraws it (`withdraw_trade`), or proposes the trade it wants now, which replaces it; the same kind of trade again leaves the card as it is.
- **Weigh a buy's stop:** when the reply to a buy says the chart's line is deeper than the widest stop, or that a normal day can reach the stop, the run decides again, from its instructions (`buying.md`): wait for a closer price or a calmer range, pass, buy half, or keep the buy and say why. A buy waiting for approval is withdrawn first (`withdraw_trade`), then proposed again at half; one already sent, because buys need no approval, is trimmed to half with `sell` or kept with its reason.

Whatever it decides, it leaves the stock's triggers saying what it now waits for, and leaves them as they are when nothing went stale. What goes stale in each situation is that situation's skill's to say: an add raises the floor under the bigger position, a floor to fix moves up under the chart's structure. A filled trim or add uses up the trims or adds behind it on its own. The triggers that came with the buy were written at the fill, and the analyst's and the account's rules apply on their own.

## What happens next

The run is one [look](../concepts/looks.md) at one stock. It ends with at most one trade, one `write_note` that says what it did and why, linked to the trigger that fired, and carrying the look's verdict; the run ends with its note. On a stock we watch it can also stop watching (`stop_watching`), which retires the thesis as dropped with the run's reason as its note, and it writes no other; it can't put a sold or dropped stock back on watch. A stock we hold is sold, never dropped. The run's note on the stock is the reason on any trade it makes, whether it wrote the note before or after the trade (expert review 4.5-3): the card, the email and Activity show it as the one paragraph on the trade. If you wrote on the stock or declined a trade since its last note, the note answers you inside the story of the stock. The note is what a trigger run owes: one that stops without it failed, and the run page says so ([how a run ends](../concepts/agents.md#how-a-run-ends)).

- **A buy goes through:** the stock becomes a holding. Its buy and its Stop watching line come off, "Sell if below" goes on at the price approved on the proposal, and [After the buy](after-the-buy.md) puts on its holding triggers.
- **A sale goes through:** the thesis is retired as sold, and the next [morning run](morning-runs.md) gives it one look back.

## Why

**A trigger is the plan, made with the research fresh.** O'Neil and Minervini set the buy and the sale before the trade, while calm, and then carry them out; the run's job is to find what the plan didn't weigh, not to argue it again. A trigger sent to the analyst is still a plan: it says "I think I want to act here, but look at the stock whole first." So the run looks at the stock as it is today and carries the plan out unless the look finds a reason against it the plan didn't weigh: news on the company, a line of the case that broke, the price no longer where the trigger put it, or your words. A report date or a Street target known when the trigger was written isn't one (ACN's pass on Dec 1 rested on both, known since Nov 17).

**A review can end in any move.** A review fires because something we expected to matter happened. The look can show that it calls for a buy, a sale or an add now, as the KEYS review did with a buy on Nov 23. The old "REVIEW means research-only" line said otherwise and contradicted three skills. So did its example of trimming instead of selling when a drop "looks overdone", which is the second-guessing a stop exists to prevent.

**What it is told, and where.** How to weigh a fire is said once, in its instructions, for every fire. What a stock in a situation needs (raise the floor after an add, re-set a stale floor, how a give-back is counted) is that situation's skill's, and the instructions no longer copy it. The message is the fire's facts: the trigger in the row's own words, its price and id, the high a give-back is counted from as numbers, the days to an event. Code writes no rule into it, so a pre-event buy's window is the playbook's words, which the run is sent whole. On a holding the run sees its playbook's holding triggers, because MU's add fire on Dec 1 was judged with only the compounder's watch half in front of it.

**When there's no live price.** The run's quote comes from Alpaca's snapshot, with Finnhub behind it. If both fail, or the quote budget is spent on the trigger check, `get_stock_data` says "Live price unavailable" and uses the last close. Then the price the trigger fired at, minutes old, is the latest the run has.

## Decisions

- **Dec 9, 2026 (expert review 1.16-5).** The trigger run can name the stock's playbook (`setup_id`), as After the buy could: a look on a watch moves it onto the way it sees, or back. On a watch the choice now writes the lines, as on a stock we hold; before, it changed only the name.

- **Dec 2, 2026 (expert review unit 5.4).** The instructions became three short parts: the job (with the plan carried out unless something it didn't weigh has changed), what the run can do (every trade through your approval switch, any fire can end in any move, a holding is sold and never dropped), and how the run ends (one stock, at most one trade, the trade first and the note after it, a stop-watching reason is the note, the note answers what you said). The belief/KPI section, the step-by-step framework, the action map and the output-discipline list are gone; they repeated the house rules, the skills or the tools. The message opens "A trigger fired on $T" with no "Tactical run" or declared action, says "which the owner wrote", gives a give-back's high and line as numbers, and gives a pre-event buy the days to its event alone. The ask no longer says "act if warranted". The playbook's holding triggers are on the run's record.
- **Dec 3, 2026 (expert review unit 5.6).** The Auto write-up's instructions were rewritten plain: an Auto line is a decision made ahead of time, backed unless something new; a floor or a give-back is no place for "the business hasn't broken" (MU's ten hold notes, Nov 2–13). The KPI walk, the forbidden-endings list and the hard constraints are gone. Its message opens "Your Auto-sell on $T fired" with no declared action, and says "which the owner wrote" and "the owner's approval".
- **Dec 4, 2026 (code-rules audit, g-audit-deep-line and g-audit-too-volatile).** The run imports `buying.md` (shared with the morning run): when the right stop is out of the widest stop's reach, a trader waits for a closer price or a calmer range, passes, or buys half; buying anyway is allowed with its reason. A too-volatile buy is no longer refused by the tool.
- **Dec 6, 2026 (expert review F1, the second read: each rule said once).** The same ideas reached a run three to five times and the copies had begun to disagree (four texts said a floor only moves up, as if your setting were fixed). Each now has one home. What a fired trigger is (a decision made ahead of time, carried out unless today shows something it didn't weigh) is in Reading a stock, and left the trigger run's text, chat's and two situation texts. The write-up after an Auto trade keeps its own two sentences, because its trade is already made: it backs the trade unless today shows news on the company, a part of the case that broke, or your words, and the price since the trade is not one. What holds on every trade is five sentences the morning run and the trigger run share, where each had its own list of tools. Who may lower a floor is one line among the analyst's rules, written from your setting as it stands: with it on, an agent can raise a floor, yours included (it stays yours), and lowering or removing one, or a watch's Stop watching line, is yours; with it off, an agent moves its own floors either way and yours is yours to move. How a note is written is a third of its length: who reads it, a note's three parts, a trade's reason, one test for any word (would a neighbor who doesn't follow stocks know it) and one example. Three lessons stay, a sentence each: a trade's reason is the case, never a log of the run or the process the card shows; something that didn't happen is never a reason; and when the trade tool refused a trade, the note says what it reported and what the agent did instead. The opinion on a note is sent whole, because the save replaces the stored one; the two lists of banned words are gone, and the tests still scan what is written for the app's shorthand. A run's message ends when its facts end: the sentence that repeated the job is gone from the trigger run's, the write-up's and After the buy's.

## Open questions

- **Scoring.** The change is scored with the rest of the review's agent work, once, `--inputs-only` first (`docs/PRINCIPLES.md` §7).
- **The pre-event window.** Whether 70 to 21 days is the right window is the playbook's question (unit 1.8). The proposal you approve still carries the full window line.

## Tools

Everything a trigger run can call, read from `lib/agent/modes.ts`.

<!-- asset: tools trigger -->

<details>
<summary>Technical details</summary>

#### Wake
`lib/inngest/functions/trigger-evaluator.ts` sends `app/thesis.trigger.fired`; `tactical-run.ts` starts the run. A fire set to the next morning run (a review, unless set otherwise) writes its fire and waits, unless a same-day filing calls for a look (`filingNeedsSameDayLook`).

#### Mode
`tactical` in `lib/agent/modes.ts`: `gpt-5.4`, up to 15 steps.

#### Prompt
Its record, `TRIGGER_RUN` (`lib/agent/engine/agents/trigger-run.ts`), whose run is about the thesis. Its instructions are one document, `trigger-run.md`, the same on every run, which imports what holds on every trade (`@what-holds.md`), how a buy's stop is weighed (`@buying.md`), how a look ends (`@how-a-look-ends.md`) and the rules (`@rules.md`: the house rules, how it writes and Reading a stock, where what a fired trigger is, is said once). Its context is read for the thesis by one loader per fact (`lib/agent/context/`): the analyst it works for, the stock's playbook and the stock's situations are sent with the instructions, where they were measured (the analyst first, the situations last); the market numbers and the stock's row from `row-for-model.ts` are in its first message after the date line. Its message is the fire from the trigger check (`fireMessage`, `lib/agent/system-prompts/intraday-tactical.ts`): the trigger's sentence, the price it fired at and its id, the fire's facts (on a pre-event buy, `eventDateLine` in `lib/agent/knowledge/setups.ts`; the proposal keeps `preCatalystWindowLine`), and nothing after the facts. `tactical-run.ts` hands the engine the thesis and the run's tools; the agent engine (`buildAgentRequest`, `lib/agent/engine/build.ts`) reads the facts and builds the request, naming each part for the run's Context panel.

#### Fire rules
`shouldFire` in `lib/agent/triggers/evaluate.ts`: a trigger fires when its condition holds and it has not fired since a close last found it false (`firedSinceFalseClose`). Every fire on one stock in one pass that asks its analyst folds into one run, led by the fire that moves the most money; an Auto fire makes its own trade first (`collapseFires`, `lib/agent/triggers/co-fire.ts`).

#### Floors
`lib/agent/triggers/ratchet.ts` refuses any agent edit that lowers, widens, deletes or slows a protective sale while `Account.agentsOnlyRaiseStops` is on (Settings → Triggers, on by default). Your edits on the thesis sheet don't go through it.

#### Auto
`fireMode: DO_IT` skips the agent's decision: a sale goes to `closeOpenPosition`; a trim, a buy or an add calls `sell`, `add` or `place_trade` with the trigger's own arguments (`doItCall`), a buy or an add held to the cash while Use margin is off, as every buy is (`cashProblem`, `lib/trading/margin.ts`). The order carries `autoTradeLine` until the write-up's note replaces it (`putNotesOnRunProposals`, `lib/proposals/auto-writeup.ts`). A buy or an add that was sent, not proposed, is written up by After the buy at its fill instead (the run's `writtenUpAfterFill`). The write-up is its own agent, `POST_TRADE_WRITEUP` (`lib/agent/engine/agents/post-trade-writeup.ts`): its own fixed instructions, no trade tools, the same stock and trigger blocks, and no situations (`recordFor` picks it).

#### What was sent
The run page's Context shows the request the run's newest model call started with (its own, or a follow-up after it), exactly as it was sent, kept by `modelFor` (`lib/agent/model.ts`). Above the conversation the page draws the stock as its row was read, the same `get_theses` read its first message carries, saved on the run when it starts (`saveShown`, `lib/agent/book-card.ts`; `stockOnScreen` in `context/the-stock.ts`) and drawn by `ThesisCardRenderer`; it is not a tool call. The conversation opens with its message, the fire and the ask (`openingOf`, `lib/agent/engine/engine.ts`); the instructions and the reads are in Context.
</details>
