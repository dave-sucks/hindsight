# Situations

**It knows what needs attention.** A situation is a reason a stock needs an answer today: a sale fired, a buy level came, a report landed, the stock had a big day, a review came due.

Situations are how the agents spend their attention. On a given morning a few stocks on a book of forty are in one; those get the work, and the rest are one quiet line each.

<!-- asset: card situations -->

## Where they come from

Two things raise a situation, and nothing else does.

- **One of your triggers.** A Sell, Trim, Buy, Add or Review trigger fired, on the stock itself or inherited from its analyst or the account. The review clock is a trigger too: "Review every 30 days" comes due 30 days after the last review. Eight of the eleven situations are raised this way.
- **One of three checks in the code.** A holding's floor is missing, spent, too far or lags its gain; a stock was just sold; a paper analyst was promoted to live.

The floor itself is a trigger ("Sell if below $804"). "Floor to fix" is the check that compares that trigger with the price, what we paid and the gain. A floor that fired with the price still past it sells nothing more until a close back over it, so it is no working floor.

A situation is worked out each time the stock is read and never stored, from one set of facts, so the read, the thesis sheet and a run's close-out can't disagree.

<!-- asset: situation-flow -->

A stock can be in several at once. The most urgent leads, and none are hidden behind it.

## How they're answered

What to do in each situation is written once, as a short skill: one markdown file that says what to find out, in order, what can follow, and what done looks like. A skill names no tool and has nothing filled in by code. It has a part for a stock we hold and a part for a stock we watch, and the run is sent the part that fits its stock.

What an analyst may do is the same every time (propose a sale, a trim, a buy or an add, change its triggers, send the stock to [the Writer](../agents/writer.md), stop watching, or leave it), so it is said once, in the morning run's and the trigger run's own instructions, and in no skill.

The note is the write-up of what the situation sent the agent to find out. Every note has the same shape, set once in the house rules: what is going on and why, what it means for why we own it, then one sentence on what the analyst did.

- **The text goes to the run that answers.** A [morning run](../agents/morning-runs.md) gets the skills for the situations on its own list, once per read however many stocks share one; a [trigger run](../agents/trigger-runs.md) gets those of the one stock it woke for.
- **One tag everywhere.** A stock in a situation shows the decision on the table, then why. A trigger's action is the decision and what it watches is the why: “Possible sell · below $804”, “Possible trim 30% · above $150”, “Possible add · up 7% on the day”, “Review · every 30 days, 10 days overdue”. A review names no direction, because the review decides it. A check in the code shows its name and its fact, such as “Floor to fix · 2.1% of the account below here”. The tag is the same in the stock table and on the row an agent reads, where the situation's code comes first (`situationLabels`, `lib/agent/situations.ts`). On the stock's page the trigger that raised it is marked instead: a breathing blue dot on its pill, and a line in its popover ("No analyst has looked since it fired"; "Still live" for a sale that fired and no close has found false since; "True now at $729.41, not fired yet"; "Due, 2 days overdue"; `firedMarks`, `lib/thesis/fired-triggers.ts`). A situation no trigger raised, such as a floor to fix, has no mark there. The trigger's own sentence, in Settings and on the stock, is unchanged (“Add if above 7% from yesterday's close”).
- **A trade's look is the trade's; a review's is what woke it.** A Sell, Trim, Buy or Add trigger is sent that trade's skill, whatever it watches: the decision was made when it was written. A Review trigger is sent the skill for what it watches: a report coming or out, a filing, or news and a big move (a high note, a % move, volume or a gap, or a count of days after the event date). A review of anything else, the clock, a count of days from the buy, a window opening before the event or a price reaching a level, is a review. Each trigger measure names which it wakes in its catalog entry (`wakes`, `lib/agent/triggers/condition/measures/`).
- **Every other reader gets the name.** A read of one stock by ticker, the [Portfolio Manager](../agents/portfolio-manager.md)'s rows and [chat](../agents/chat.md) see each situation by name on the stock's row. The skills are listed in the knowledge library, so chat reads one when you ask it to act. You see the names on the thesis sheet.
- One note on the stock answers every situation it's in: the stock gets one [review](reviews.md). Many answers end in a [proposal](approvals.md), a trigger moved, or the stock sent back to the Writer.
- **Answer a situation and it's gone for the day.** Nothing is stored. An analyst's review answers every situation the stock is in, however each was raised, so the stock leaves the list, and its tag goes, until something new happens to it (a trigger fires, or you decline a sale). What still holds is back tomorrow; so is a situation nobody answered.
- **A proposal waiting for you silences nothing.** A stock is in a situation the same way whether or not a trade waits for your approval, and its row says what waits: the trade, when and at what price it was proposed, the trigger that made it and its reason. A stock has one proposal at a time: a run that wants a different trade proposes it and the new one replaces the old, a run that no longer wants the trade withdraws it, and the same kind of trade again leaves the waiting one as it is. One thing waits on a proposal: a sale you declined before is not raised beside a new proposal for that sale, which is the sale asked again.
- How often each one comes up, and what the runs did with it, is on Performance, under Agent work: count Stocks looked at, grouped by Situation.

## The situations

A situation is why a stock is in front of its analyst now. Each is raised by a trigger or by a check in the code.

| Situation | Raised by | When |
|---|---|---|
| **Possible sell** | A trigger | A Sell or Trim trigger fired on a holding. A sale you declined keeps it while the price is still past the trigger. |
| **Possible buy** | A trigger | A Buy trigger fired on a watch, or is true when the morning run reads the stock. |
| **Possible add** | A trigger | An Add trigger fired on a holding. |
| **Report coming** | A trigger | A Review trigger that watches the company's earnings report fired in the days before the report. |
| **Report out** | A trigger | A Review trigger that watches the company's earnings report or its result fired after the report. |
| **SEC filing** | A trigger | A Review trigger that watches the company's SEC filings fired. |
| **News or big move** | A trigger | A Review trigger that watches the Market Reviewer's high notes, a % move, volume or a gap fired, or one counted after the event date (the day after an FDA decision): your account's big-day looks (up or down 4% on twice the normal volume) are this. |
| **Review** | A trigger | A review set ahead of time came due: a “Review every N days” trigger, a count of days from the buy or before the event date, or a Review trigger on a price level, an average or another indicator. Its reason says what it waits for, and the review reads it first. |
| **Floor to fix** | A check in the code | A holding has no working floor (no “Sell if below” trigger, or every one fired with the price still past it); a floor the owner didn't set sits further under what we paid than its analyst's widest stop; or, once up by its analyst's widest stop, its floor would give back more than that. |
| **Just sold** | A check in the code | The stock was sold in the last two weeks and no run has looked at it since. |
| **Promoted to live** | A check in the code | A paper analyst was promoted to live money, and its holdings need a decision. |

A sale you declined is not raised again beside a new proposed sale of that stock. News or a big move needs a Review rule of yours: "Review if the Market Reviewer writes a high note on it", or one on a % move, volume or a gap, like your account's big-day looks.

On a watch, a review, a report and news can each end in a buy: when the case is stronger and the playbook's buy is true today, the analyst proposes it.

Some things are deliberately not situations. A buy into a full analyst is refused by the buy tool, which says to name the holding the stock would replace. A sale that already waits for you stays as it is: the sell tool says it waits and makes no second proposal. A watch with no view yet has no case to review: when its review clock or one of its triggers comes due, code sends it to the Writer, and no run is asked to. Your own words are not a situation either: a note you write, a trigger you edit, a floor you move, an approval you resize and a decline with a comment all stay in the stock's Activity, where every review reads them, and put no stock on a list. A sale you declined is still carried by the possible sell while the price is past it.

A trade a trigger set to Auto made is written up by its own agent, the post-trade write-up (or, for a buy or an add sent at once, [After the buy](../agents/after-the-buy.md)), from its own instructions; it is not a situation.

Each one's code, what it means and the exact text an agent is sent are in the [Situations library](../reference/situations-library.md).

## Why a fired trigger reads as it does

A trigger is a decision made in advance, while calm, with the research fresh. The review that follows a fire checks only what the trigger could not know: what is new today. It does not re-decide the case.

- **A sale or trim.** The review asks why we planned to sell at this price (what the trigger guards: a floor under the buy, a give-back from the high, a broken trend, a profit taken at a price, getting out before an event; and why that price sells: the risk from here isn't worth it, the business is worth that, or the money has a better use), whether the price is still past it, and whether anything new today says the stock should go well above what we expected when we set the trigger, such as a bid for the company. A walk down the reasons we own it is not asked for: the trigger was written knowing them, and a review that re-reads them talks itself out of the sale the trigger already decided.
- **A buy.** The review asks what is new on the company, whether the playbook's buy confirmed, whether the price holds, whether a report comes before the trade can build a cushion, and whether the buy was passed on before. The market and how sure the case is decide a full or half buy, not whether to buy.
- **An add.** The review asks whether the position is up, why the stock moved, and where the floor goes under the bigger position. Wall Street's target is not one of the questions.

## Why something that happened reads as it does

A report, a filing, a headline or a big day is the market telling us something before the case says it. The review finds out what happened and what it means for why we own the stock (expert review 3.3).

- **A big move: whose move was it?** The review sets the stock's day beside its group's and the S&P's. A move far past its group's is the company's own, headline or not, and heavy volume with no news found still means big holders are buying or selling: traders read the price and volume before the news, because funds sell before the reason is public. A report or filing since the last close is usually why. A fall with the group touches no line of the case, and the floor and sell triggers still stand as set.
- **A report coming: a floor doesn't hold through it.** The stock can open past its floor, and the gap is the loss. The review asks how far this stock usually moves on a report day, and does what the playbook's rules say against that move: hold through it, or sell or trim before it. A watch waits out the report or may buy before it, as its playbook's rules say.
- **A report out: how the stock took it.** A gap down on heavy volume that closes near the day's low tends to keep falling for weeks, beat or miss (the drift after earnings runs the way the market reacted). The playbook's rules say what follows: a sale, or a stay floored under that day's low. A miss the stock shrugged off stays.
- **A filing: a late report, or a sudden exit at the top.** A late report, or a chief executive or finance chief leaving suddenly, with an investigation, the auditor or the numbers behind it, is a sale, as a restatement is: these are the usual first signs of one. With an ordinary reason, the floor goes up and nothing is added until it is settled.
- **A buy line crossed by a big gap.** A buy meant for a quiet pullback that a big gap carries through is not that buy: the review waits for the gap to settle, and reads the report or news since the last close first.

## Decisions

- **The trigger is the decision.** The agent proposes the sale or trim and says why we planned to sell at that price. It holds only on new evidence that the stock should go well above what we expected when we set the trigger. "Nothing in the business broke" is no reason to hold: we knew that when we set it (expert review 3.2, your yes on 2026-12-02).
- **The playbook's rules decide a report, an add, the floor, a flush and what follows a sale.** Each playbook says them in its rules, printed under its Needs wherever an agent reads the playbook; the situations say "what the playbook's rules say". The breakout, flag and pullback add on strength only, never below what we paid, and skip the 10 trading days before a report. The compounder adds on strength and on weakness too, when the fall is the market's or its group's, the case holds and it is still above its rising 200-day, never while it trades under its floor; it holds through a report and keeps its floor. Earlier this was one rule for every stock, split by weeks or years (expert review 1.12-7; gap g-style-rules-shared, Dec 3).
- **After a decline, the agent names the recent low as the price it would sell at; only you move a floor down.** A sale you let lapse is not a decline: nobody answered it, no proposal waits for you, and the stock sits past its floor with nothing protecting it. The agent proposes the sale again with today's reasons, or sets a working floor under today's price, inside the analyst's widest stop, and says in numbers why it holds; standing by a sale that is not there is neither (GEV, Dec 11, 2026: a $730 floor fired, its sale proposal ran out unanswered, and the next morning's run "stood by the full sale" with the stock 6% under the line and no proposal waiting).
- **A sale missed in a market-wide flush sells as the playbook's rules say.** The compounder sells the first bounce at the broken floor or the 20-day average, whichever is nearer (Weinstein's second chance); the others sell at the floor. A floor that only just broke still sells that day (expert review 0.4; gap g-style-rules-shared).
- **A stock sold in a market-wide fall is watched again on its playbook's buy.** When it fell with the market and the reason we owned it survived, the sale protected the money; the Just sold look watches it again on the buy its playbook's rules name after a sale, rather than letting it go (expert review 0.4).
- **Volume counts from the first minutes.** The stock's line reads today's volume against what is normal by this time of day, so a 9:35 breakout is judged on its volume like one at 3:00. The buy look's old "leave volume out before mid-session" is gone (expert review g-volume-pace, Dec 3).
- **A move is spent** when the stock is far above its averages on the heaviest volume of the run: a trim, not an add.
- **An agent reads a situation by its name, never its code** (expert review F1, Dec 6). A row's tag ("Possible sell · below $804"), and the keys of a `get_stocks` read's guidance are the situation's name. An agent that read `SALE_FIRED` wrote it into notes you read. The codes stay in the code, the saved reads and the library.
- **The codes are named for what fired:** `SALE_FIRED`, `BUY_FIRED`, `ADD_FIRED` (were `PROTECTIVE_SALE`, `BUY_ARRIVES`, `ADD_OR_WINNER`). A saved morning read under an old name still counts as the new one.
- **A big day is news, not a routine review.** From Nov 23 your "down 7%" and "up 8%" rules woke 40 looks that were sent the routine review's text, which opens "nothing may have happened". A review woken by a % move, volume or a gap is now sent the news skill (expert review 3.3, Dec 3).
- **A review starts with why the review was set** (expert review 3.4, Dec 4). The routine-look text opened "Nothing may have happened" and treated the weekly clock, a 5-day check after a gap buy and a close back under a breakout's pivot alike. Now the first step reads the review's reason. On a holding, a failure sign of its playbook, or its time limit come with the stock not working, is the sale the playbook planned: propose it, and hold only on new evidence; each playbook's own failure signs decide, so a compounder's 60-day check still asks about the business. "No change" is a full answer, said in a line; a price review that brings the same answer twice moves to the price that would change the answer, or comes off (GEV's look under $747 fired Nov 20 and Nov 24 with the same "holding").
- **A review is the full check a trader makes weekly** (expert review 3.4-5, Dec 4). The review had only asked why it was set and when to sell, so GEV slid about 25% under our cost through two looks that answered "holding". It still opens with the review's reason, then asks, in order: what the stock did that set off no trigger (its month against the S&P and its sector, the volume, the 50-day and its high), what happened to the company, the KPIs, whether the playbook is working (on a holding, how much of the expected move has come in the days used), and what is coming with a trigger set for it. A holding: the sale the playbook planned on a broken KPI or a failure sign; working, the floor and adds where the playbook's rules say; slipping with nothing broken, name what it waits for and set the sale at the price that ends the wait; and "would you buy it today?". A watch no closer to its buy than a month ago with nothing coming says why it still earns its place, or stops being watched; otherwise its buy moves to where the chart now puts it, or stays. A price review that brings the same answer twice moves or comes off.
- **The day after an event is news.** A review counted after the event date (the day after an FDA decision: APMD, BBIO, COGT, PRAX, SRRK, AGIO) is sent the news skill; a window opening before the event stays a review (expert review 3.4).
- **A holding with no working floor is a floor to fix every morning** (expert review 3.5, your yes on Dec 3). On Dec 1 NVDA, MU and IOT each had a floor that had fired and was still passed, and none was flagged: the check read the spent floor as protection. Now the stock's line says "No working floor" with what we hold, all of it at risk. The review reads a floor that fired and stayed passed as the plan saying sell, and proposes the sale, on the first bounce in a market-wide flush; otherwise it sets a floor just under structure or trims to the size that floor allows.
- **A floor's limit is the analyst's widest stop, from what we paid, and never on your own floor** (expert review F4, your yes on Dec 7). The flag compared what a floor would lose with 1.5% of the account, from a risk-per-trade setting you couldn't see and that sized nothing after Dec 4. In its last 30 days it flagged only floors you set yourself (CEG and GEV, which you lowered Nov 27, and NVDA), and on Dec 4 an agent proposed selling 2 of GEV's 9 shares against your stop. Now it flags a floor an agent or a buy set that sits further under what we paid than the analyst's widest stop ("Stop when buying"), the limit an agent's stop already can't break when it is written. A floor gets there when a buy fills above its plan or an add raises the average cost (CEG in September: the $220 floor 21.5% under the fill). The line names the price the limit puts the floor at, and says when no floor under today's price fits. Your floor, on the stock or inherited from your rules, is never flagged for its distance; the stock's floor line still says what it loses in dollars and as a share of the account. The risk-per-trade setting is deleted.
- **When the floor is yours, the size moves, not the floor.** Leaving both is only for an event in the next few days that a tight floor would shake out, and the note names it (expert review 3.5).
- **A winner's floor is held to its playbook's width.** A stock is flagged once it is up by its playbook's floor width (a trade's 8%, the compounder's 15%) and its floor would give back more than that width. Before, every winner up 8% with its floor 6 points under was flagged, so a compounder in its normal room was asked every morning (expert review 3.5).
- **The Just sold look reads what the stock did after the sale.** Its line says who sold it in plain words ("its floor sold it", "you sold it") and the move since, the stock from the sale price and the S&P from its close before the sale, from the stored closes. Whatever sold it, when the reason survived, the price that proves the sale wrong is the stock back over the level it broke, the floor or its 20-day average, on good volume; when the reason broke, the stock goes however far it bounced (expert review 3.5).
- **Promoted to live is a skill file like the others.** Its text moved out of the code's table into `promoted.md`, in the same shape, naming no field or tool (expert review 3.5).
- **The Writer reads the stock's situations too.** They come with its `get_stocks` read of the stock, made before it starts, as the trigger run's do, so a promoted stock's text reaches the Writer from its skill alone and the paragraph that was in every research run is gone (gap g-promotion-skill).
- **A report is two moments.** The review before a report (how much to carry into the gap) and the review after it (how the stock took it) are two skills, `REPORT_AHEAD` and `REPORT`, so each gets its own room. A saved read's `REPORT` counts as the report out.

- **A review answers every situation for the day** (Dec 21, your yes). A fired review or a report left the list once an analyst wrote on the stock, but a sale still past its trigger, a floor to fix, a buy still true and a review clock set to every day did not. On Dec 21 MU's sell trigger fired at 10:00 and a trigger run reviewed it; at 10:03 the morning run was handed the same "Possible sell" and "Floor to fix" and wrote the same note. From Dec 7 to 21, nine stocks came back this way with no trigger fired since their review. A promoted stock stays until it is decided.

## Open questions

- A playbook text that calls a give-back "never an automatic sale" disagrees with the sale skill; the playbook's own review decides it.
- The trigger run's instructions still carry rules about a fired trigger (the next gain checkpoint after an add, a sale cut to a trim on news) that belong in these skills; the trigger run's review moves them.
- No agent can see how a stock moved on its past report days: the report-coming look can only find the usual move in a preview (gap g-report-moves on the Expert Review hub).
- What happens when a compounder's quiet buy line is crossed by a gap (wait for it to settle, or leave the gap to a playbook that buys gaps) is the compounder playbook's review to decide.
- Early warnings beyond one day's move (heavy selling short of the big-day line, news during the trading day) are open on the hub as your settings or a build, in the floor decision pack from review 3.5.

<details>
<summary>Technical details</summary>

#### The list
`situationsFor` in `lib/agent/situations.ts`, over the flags from `computeNeedsAction`, today's lead first. A fired trade trigger maps by its action; a fired review by what its measures wake (`wakesOf`: a report coming or out, a filing, news or a big move, a report or filing taking the place of news); any other is a review (`fireCodes`). Once its analyst reviewed the stock today (`reviewedToday`, off `lastReviewedAt`, New York's day), only a promotion, a fire since the review and a sale declined since it are left. A watch with no view carries no flag (`computeNeedsAction`); `sendNoViewWatch` (`lib/agent/thesis-writer-dispatch.ts`) sends it to the Writer from the morning job and from a fire. A proposed sale or trim waiting for you is read there, as a waiting buy is: `computeNeedsAction` leaves out only the declined sale. The close-out owes the stocks the read lists (`listsTheStock`), so it owes these too.

#### The texts
The skill files in `lib/agent/engine/skills/`, one per situation, named in `SITUATIONS`; `lib/agent/situation-skills.ts` reads them and picks the part for a stock we hold or one we watch. Each is held under 1,650 characters by test, with no tool name and nothing for code to fill in; every situation has one, promoted to live (`promoted.md`) included. An Auto trade's note is written by its own agent, the post-trade write-up (`lib/agent/engine/agents/post-trade-writeup.ts`), which gets no situations.

#### One feed
`loadWorkInputs` and `loadStockFacts`, shared by the read, the thesis sheet, the quote route and the run close-out. `loadWorkInputs` also reads each analyst's widest stop and most in one stock, and the account's playbook numbers, for the floor check and the position line.

#### Floor to fix
`computeLadderHealth` (`lib/agent/ladder-health.ts`) finds the floor still able to sell (`workingFloor`; a floor that fired with the price still past it is in `spentFloors`) and the unprotected gain against the analyst's widest stop (`floorWidthPct`, from `loadWorkInputs`; 8% when none). `floorTooFar` (`lib/agent/floor-risk.ts`) writes the line: no working floor, or a working floor that isn't the owner's (`isOwnersFloor`: a trigger he set, or an inherited rule) further under the average cost than the analyst's widest stop, measured as `stopCapProblem` measures it (`lib/agent/triggers/stop-cap.ts`).

#### Just sold
`soldReview` (`lib/agent/sold-review.ts`): the sale's day, price and result, who sold it (`soldByWords`, from the closing order's `closeSource`) and `sinceSaleLine` from the 6:30 snapshots of the stock and SPY. The 6:30 job keeps a stock sold in the last two weeks among its tickers so those closes exist.

#### Sent by
`get_stocks` at a row's depth or in full, once per read, only for the situations on it and under each one's name (`guidanceFor`, `lib/agent/situation-skills.ts`, in `lib/agent/tools/our-stocks.ts`): the morning run's read of its stocks in a situation, and the trigger run's and the Writer's read of their stock, each an up-front call. A read at a line's depth carries the names on the line only. `read_knowledge_library` (topic `situation`) lists the skills and returns one, by its name on the stock's row or by its code.

#### Counted by
`lib/performance/agent-work.ts` reads each morning run's codes back from its saved thread (the first `get_stocks` result), and `lib/performance/facts.ts` makes each listed stock one row for the Agent work tab (`components/performance/AgentWorkTab.tsx`); a code saved before the 2026-11-15 merge, or under a fired situation's name before 2026-12-02, counts as the one it is now (`MERGED_CODE`), and a trigger run's situation is its trigger's action's.
</details>
