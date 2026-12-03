# Situations

**It knows what needs attention.** A situation is a reason a stock needs an answer today: a sale fired, a buy level came, a report landed, a review came due.

Situations are how the agents spend their attention. On a given morning a few stocks on a book of forty are in one; those get the work, and the rest are one quiet line each.

<!-- asset: card situations -->

## Where they come from

Two things raise a situation, and nothing else does.

- **One of your triggers.** A Sell, Trim, Buy, Add or Review trigger fired, on the stock itself or inherited from its analyst or the account. The review clock is a trigger too: "Review every 30 days" comes due 30 days after the last look. Seven of the ten situations are raised this way.
- **One of three checks in the code.** A holding's floor lags its gain; a stock was just sold; a paper analyst was promoted to live.

The floor itself is a trigger ("Sell if below $804"). "Floor to fix" is the check that compares that trigger with the gain.

A situation is worked out each time the stock is read and never stored, from one set of facts, so the read, the thesis sheet and a run's close-out can't disagree.

<!-- asset: situation-flow -->

A stock can be in several at once. The most urgent leads, and none are hidden behind it.

## How they're answered

What to do in each situation is written once, as a short skill: one markdown file that says what to find out, in order, what can follow, and what done looks like. A skill names no tool and has nothing filled in by code. It has a part for a stock we hold and a part for a stock we watch, and the run is sent the part that fits its stock.

What an analyst may do is the same every time (propose a sale, a trim, a buy or an add, change its triggers, send the stock to [the Writer](../agents/writer.md), stop watching, or leave it), so it is said once, in the morning run's and the trigger run's own instructions, and in no skill.

The note is the write-up of what the situation sent the agent to find out. Every note has the same shape, set once in the house rules: what is going on and why, what it means for why we own it, then one sentence on what the analyst did.

- **The text goes to the run that answers.** A [morning run](../agents/morning-runs.md) gets the skills for the situations on its own list, once per read however many stocks share one; a [trigger run](../agents/trigger-runs.md) gets those of the one stock it woke for.
- **One tag everywhere.** A stock in a situation shows the decision on the table, then why. A trigger's action is the decision and what it watches is the why: “Possible sell · below $804”, “Possible trim 30% · above $150”, “Possible add · up 7% on the day”, “Review · every 30 days, 10 days overdue”. A review names no direction, because the look decides it. A check in the code shows its name and its fact, such as “Floor to fix · 2.1% of the account below here”. The tag is the same in the stock table, on the stock's page and on the row an agent reads, where the situation's code comes first (`situationLabels`, `lib/agent/situations.ts`). The trigger's own sentence, in Settings and on the stock, is unchanged (“Add if above 7% from yesterday's close”).
- **Earnings, a filing and a news note are reviews.** A trigger that watches one of them can only be a Review today, and the review is sent that event's instructions.
- **Every other reader gets the name.** A read of one stock by ticker, the [Portfolio Manager](../agents/portfolio-manager.md)'s rows and [chat](../agents/chat.md) see each situation by name on the stock's row. The skills are listed in the knowledge library, so chat reads one when you ask it to act. You see the names on the thesis sheet.
- One note on the stock answers every situation it's in: the stock gets one [look](looks.md). Many answers end in a [proposal](approvals.md), a trigger moved, or the stock sent back to the Writer.
- Nothing is stored. Answer a situation and it's gone; leave it and it's back tomorrow.
- **A card waiting for you silences nothing.** A stock is in a situation the same way whether or not a trade waits for your approval, and its row says what waits: the trade, when and at what price it was proposed, the trigger that made it and its reason. A stock has one card at a time: a run that wants a different trade proposes it and the new one replaces the card, a run that no longer wants the trade withdraws it, and the same kind of trade again leaves the card as it is. One thing waits on a card: a sale you declined before is not raised beside a new card for that sale, which is the sale asked again.
- How often each one comes up, and what the runs did with it, is on Performance, under Agent work.

## The situations

A situation is why a stock is in front of its analyst now. Each is raised by a trigger or by a check in the code.

| Situation | Raised by | When |
|---|---|---|
| **Possible sell** | A trigger | A Sell or Trim trigger fired on a holding. A sale you declined keeps it while the price is still past the trigger. |
| **Possible buy** | A trigger | A Buy trigger fired on a watch, or is true when the morning run reads the stock. |
| **Possible add** | A trigger | An Add trigger fired on a holding. |
| **Earnings report** | A trigger | A trigger that watches the company's earnings report fired, before the report or after it. Its text is added to whatever the trigger's action is: a review, or a sale. |
| **SEC filing** | A trigger | A trigger that watches the company's SEC filings fired. |
| **News** | A trigger | A trigger that watches the Market Reviewer's notes fired: it wrote a high note on the stock. |
| **Review** | A trigger | A “Review every N days” trigger came due, or a Review trigger on a price or a move fired. |
| **Floor to fix** | A check in the code | A holding's floor (its “Sell if below” trigger) locks in much less than its gain, or a sale there would lose more than 1.5% of the account. |
| **Just sold** | A check in the code | The stock was sold in the last two weeks and no run has looked at it since. |
| **Promoted to live** | A check in the code | A paper analyst was promoted to live money, and its holdings need a decision. |

A possible sell is not raised while a sale card for the stock waits for you. News needs the rule "Review if the Market Reviewer writes a high note on it", which is yours to save.

On a watch, a review, a report and news can each end in a buy: when the case is stronger and the playbook's buy is true today, the analyst proposes it.

Some things are deliberately not situations. A buy into a full analyst is refused by the buy tool, which says to name the holding the stock would replace. A sale that already waits for you stays as it is: the sell tool says it waits and makes no second card. A watch with no view yet has no case to review: when its review clock or one of its triggers comes due, code sends it to the Writer, and no run is asked to. Your own words are not a situation either: a note you write, a trigger you edit, a floor you move, an approval you resize and a decline with a comment all stay in the stock's Activity, where every look reads them, and put no stock on a list. A sale you declined is still carried by the possible sell while the price is past it.

A trade a trigger set to Auto made is written up by its own agent, the post-trade write-up (or, for a buy or an add sent at once, [After the buy](../agents/after-the-buy.md)), from its own instructions; it is not a situation.

Each one's code, what it means and the exact text an agent is sent are in the [Situations library](../reference/situations-library.md).

## Why a fired trigger reads as it does

A trigger is a decision made in advance, while calm, with the research fresh. The look that follows a fire checks only what the trigger could not know: what is new today. It does not re-decide the case.

- **A sale or trim.** The look asks why we planned to sell at this price (what the trigger guards: a floor under the buy, a give-back from the high, a broken trend, a profit taken at a price, getting out before an event; and why that price sells: the risk from here isn't worth it, the business is worth that, or the money has a better use), whether the price is still past it, and whether anything new today says the stock should go well above what we expected when we set the trigger, such as a bid for the company. A walk down the reasons we own it is not asked for: the trigger was written knowing them, and a look that re-reads them talks itself out of the sale the trigger already decided.
- **A buy.** The look asks what is new on the company, whether the playbook's buy confirmed, whether the price holds, whether a report comes before the trade can build a cushion, and whether the buy was passed on before. The market and conviction set the size (`lib/agent/position-sizing.ts` already halves a buy in a cautious market), not whether to buy.
- **An add.** The look asks whether the position is up, why the stock moved, and where the floor goes under the bigger position. Wall Street's target is not one of the questions.

## Decisions

- **The trigger is the decision.** The agent proposes the sale or trim and says why we planned to sell at that price. It holds only on new evidence that the stock should go well above what we expected when we set the trigger. "Nothing in the business broke" is no reason to hold: we knew that when we set it (expert review 3.2, your yes on 2026-12-02).
- **How long the trade is meant to last decides a report and an add.** A trade meant for weeks skips the two weeks before a report, adds only on a gain, reads a bounce inside a fall as no strength, and raises the floor after an add so the whole position can't turn into a loss. One meant for years doesn't wait on a report, may add on a fall while the case holds (never into a stock under its falling 200-day), and keeps its floor where its playbook puts it.
- **After a decline, the agent names the recent low as the price it would sell at; only you move a floor down.** A sale you let lapse is not a decline: it is no longer named in the skill or here.
- **Volume is left out only while the day is young.** Volume so far is not a day's volume before mid-session; after it, the playbook's volume check counts.
- **A move is spent** when the stock is far above its averages on the heaviest volume of the run: a trim, not an add.
- **The codes are named for what fired:** `SALE_FIRED`, `BUY_FIRED`, `ADD_FIRED` (were `PROTECTIVE_SALE`, `BUY_ARRIVES`, `ADD_OR_WINNER`). A saved morning read under an old name still counts as the new one.

## Open questions

- A playbook text that calls a give-back "never an automatic sale" disagrees with the sale skill; the playbook's own review decides it.
- The trigger run's instructions still carry rules about a fired trigger (the next gain checkpoint after an add, a sale cut to a trim on news) that belong in these skills; the trigger run's review moves them.

<details>
<summary>Technical details</summary>

#### The list
`situationsFor` in `lib/agent/situations.ts`, over the flags from `computeNeedsAction`, today's lead first. A fired trigger maps by what it watches when that is a report, a filing or a news note, and by its action (`fireCodes`); any other is a review. A watch with no view carries no flag (`computeNeedsAction`); `sendNoViewWatch` (`lib/agent/thesis-writer-dispatch.ts`) sends it to the Writer from the morning job and from a fire. A sale or trim card waiting for you is read there, as a waiting buy is: `computeNeedsAction` leaves out the sale fires, the sales true now and the declined sale, and nothing else. The close-out owes the stocks the read lists (`listsTheStock`), so it owes these too.

#### The texts
The skill files in `lib/agent/engine/skills/`, one per situation, named in `SITUATIONS`; `lib/agent/situation-skills.ts` reads them and picks the part for a stock we hold or one we watch. Each is held under 1,500 characters by test, with no tool name and nothing for code to fill in. Promoted to live keeps its text in the table. An Auto trade's note is written by its own agent, the post-trade write-up (`lib/agent/engine/agents/post-trade-writeup.ts`), which gets no situations.

#### One feed
`loadWorkInputs` and `loadStockFacts`, shared by the read, the thesis sheet, the quote route and the run close-out.

#### Sent by
`get_theses`, on the morning run's own list only, once per read and only for the codes on it; a trigger run gets its stock's through the `situations` context item. Every other read carries the names on the row. `read_knowledge_library` (topic `situation`) lists the skills and returns one.

#### Counted by
`lib/performance/agent-work.ts` reads each morning run's codes back from its saved thread (the first `get_theses` result) for the Agent work tab (`components/performance/AgentWorkTab.tsx`); a code saved before the 2026-11-15 merge, or under a fired situation's name before 2026-12-02, counts as the one it is now (`MERGED_CODE`), and a trigger run's situation is its trigger's action's.
</details>
