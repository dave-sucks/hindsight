# How a review works

**A review is one analyst answering one stock, and it ends with one note.** The analyst asks what the news did to the case, what the stock is worth at today's price, and whether to act, and the note carries all three answers.

Every [morning run](../agents/morning-runs.md) and every [trigger run](../agents/trigger-runs.md) is made of reviews. A review is the only time an analyst changes a [thesis](theses.md): its outlook, its conviction, its opinion and its [triggers](triggers.md). Every change it makes is in its note, so the stock's Activity says what each review found and what it did.

<!-- asset: review-flow -->

## When a stock gets a review

- **A morning run** reviews at each stock on its analyst's book that is in a [situation](situations.md): a review came due, a report or a filing landed, the Market Reviewer wrote a high note, a sale or a buy the price has reached, a floor to raise. A quiet stock is one line in the read and gets no review; a quiet watch is still answered from its line: moved, bought, let go or left, and why.
- **A trigger run** reviews at one stock, minutes after a trigger set to Send to Agent fires on it.

Other runs that write on a stock don't review, and their notes carry no verdict: the write-up after an Auto trade (the trade is already made), the [Portfolio Manager](../agents/portfolio-manager.md), [After the buy](../agents/after-the-buy.md), and your own notes in [chat](../agents/chat.md). [The Writer](../agents/writer.md) writes the thesis a review starts from.

## What the analyst reads

The stock's row: the belief, the KPIs, the opinion with its outlook, the conviction with its reason, the triggers with their sentences, and the price and the chart. Its Activity comes with it, newest first: the last 3 reviews, the newest 3 news notes and your newest 3 notes from the last 45 days, and your last answer on a trade, an approval or a decline with or without words, whatever its date. Your lines are whole; of the rest, the newest two are whole and the older ones their first sentence, each with the id a read asks for it by. The situation's skill says what to find out, in order. Before any note, the analyst searches the web once for the stock's latest news, so the note can say why it moved.

## Three questions, one call

An analyst answers three questions, in this order. They are separate on purpose: the case and the price move apart, and each answer changes only its own part of the thesis.

**1. Did the case change?** The case is the belief: why the business is worth owning. The verdict is what the news since the last review did to it, one word:

- **Stronger:** the evidence supports the belief more than before.
- **Unchanged:** nothing bore on it. A move in the price alone is unchanged, because the triggers already answer the price.
- **Weaker:** the evidence goes against it, not fatally.
- **Broken:** the belief no longer holds.

With nothing new, even on a repeat fire, the note is one line (what fired and what stands), and "unchanged" is its verdict: "Northwind is at $41, still under the $42 where we sell, and nothing else is new, so the sale of all 40 shares stands."

After a report or news, the verdict starts at the KPIs: the note gives each one's new reading. A KPI that missed is where the analyst reviews hardest, not the verdict by itself: a one-off, a change in how the company reports the number, or guidance raised past the miss can leave the belief standing.

Conviction is how sure the analyst is of the belief. It rises when the business does what the case said it would (a KPI on track at a report, estimates up after it) and falls when one misses; news that doesn't touch a KPI moves it nowhere, and neither does the price. It never moves against the verdict, a stronger or weaker verdict alone doesn't move it, and each change gives its reason in a sentence.

**2. What is the stock worth at today's price?** The outlook is what we expect of the stock from today's price, against the market: very bullish, bullish, neutral, bearish or very bearish ([what each step means](theses.md#how-a-review-ends)). The opinion is the full view at today's price that says why, and the next review on the stock starts from it. A stronger case can leave a stock that is no longer a buy, because the price has already paid for the good news: the outlook falls while the verdict is stronger.

The opinion is rewritten when the review changed the call:

- the outlook moved, or the case broke (always, with a new opinion);
- the news or the price changed what the analyst would do, even with the case as it was;
- the review proposes a buy, add, trim or sale the stored opinion doesn't support, such as one that says not to buy or to wait. "Not a buy" beside a waiting buy, or a hold beside a waiting sale, would tell you two things (LUXE, Dec 4, 2026). The verdict, the outlook and the conviction can stay as they were: a trim for the size of the position needs no bearish outlook.

When the call is as it was, the opinion stays as it is, and the note says what happened.

A new opinion is sent whole and replaces the old one, so a stock under review comes with its whole opinion, on its row or in full. A first opinion runs up to about 400 words, and after that it grows only with what is still open (ER-263, ER-217).

**3. Do we act?** The analyst proposes a sale or a trim, a buy or an add, changes a trigger, sends the stock back to the Writer, stops watching it, or leaves it. A buy is the analyst's trade size, full or half as the analyst picks (its note says why when it is half), and an add is half of it; code computes the dollars. With your approval switch on, the trade waits for you as a [proposal](approvals.md). Triggers change one at a time, each with its reason, and while your setting **Agents can only tighten a stop** is on (the default), a floor on a stock we hold only goes up. On a trigger run the fired trigger's action is where the analyst starts: when it does something else, the note says why.

Two reviews, in short:

- **A report beats, and the stock jumps 18% past the buy**. Stronger, conviction as it was, the outlook from bullish to neutral, the opinion rewritten ("not a buy at $250"), and the buy trigger moved back near the 50-day average.
- **A holding gives back 15% from its high and its sale fires.** Nothing about the company changed: unchanged. The analyst proposes the sale, so the opinion is rewritten to say why, with the verdict and the outlook as they were.

## What the save adds

The note is one item in the stock's Activity, titled with what the review decided and why the analyst looked, then its verdict ("Hold by Tech Leaders · Before earnings", then "Thesis stronger · Outlook now Bullish · Opinion updated", with what the review moved); the run's fire and trigger edits sit inside it. It answers the fire or the due review and restarts the review clock. Nothing adds verdicts up: the next review reads the current outlook and conviction with their reasons.

**The decision is saved by the app, not asked of the analyst.** When the run completes, code reads what it did on the stock and saves one of eight: Buy, Add, Trim, Sell, Stop watching, Pass, or, when it did none of those, Hold (a stock we own) or Keep watching (one we don't).

- A trade the tool refused is still the decision, with the refusal beside it: "Buy blocked". One refused and then placed in the same run is the trade.
- A trade an earlier run left waiting for you adds no new decision, and the title stays "Reviewed".
- Stop watching and Pass take a reason and no verdict, so their own line saves the decision. Any other line with no verdict saves none.
- A run that did not finish saves none, and reviews from before Dec 22, 2026 have none.

No agent reads the decision. It is kept with the review's date and price, so each one can be scored later.

A refused note comes back whole, with what to send. Everything the rows don't give to the save or to code is the analyst's judgment, written in its instructions and checked by the scored cases, not by code: whether the call changed, whether to trade, which way the outlook goes. Outlook is a soft value. No tool reads it to allow or refuse anything: a buy doesn't need a bullish outlook, and a bearish or a broken one forces no sale.

<details>
<summary>Technical details</summary>

#### Instructions
`lib/agent/engine/agents/how-a-review-ends.md`, imported by the morning run (`morning-run.md`) and the trigger run (`trigger-run.md`): the verdict, conviction, the outlook, and the opinion's opening sentences, which a review that changed its call rewrites and which a proposed trade must agree with. It imports `outlook.md`, what each step of the outlook means, `conviction.md`, what conviction is and what moves it, and `how-an-opinion-builds.md`, how long an opinion runs and what it grows with, all shared with the opinion's rules; the full guide to writing an opinion (`opinion-rules.md`) stays with the agents that write one whole: the Writer, the Holding refresh and chat. The trigger run's starting point on a fire is in `trigger-run.md`. What to find out in each situation is its skill (`lib/agent/engine/skills/`, named in `SITUATIONS`, `lib/agent/situations.ts`).

#### The save
`write_note` (`lib/agent/tools/write-note.ts`) takes a review's fields on a morning run or a trigger run (`isLook`; never the write-up after an Auto trade), its verdict required in the schema those runs are sent, one of the four. `reviewProblem` (`lib/agent/thesis-review.ts`) runs before `saveThesis` (`lib/agent/tools/update-thesis.ts`), and any opinion sent is saved. The verdict is `ThesisUpdate.verdict`, on the note's own line.

#### The decision
`saveReviewDecisions` (`lib/agent/review-decision.ts`), called by `endRun` (`lib/agent/run-end.ts`) on a run that completed, writes `ThesisUpdate.decision` and, on a refused trade, `decisionRefused`. The run's trades are its orders (`Order.runId`, `lib/proposals/run-orders.ts`), less the ones it took back; a refusal is a `GateRejection` no later call in the run answered. A refused sale doesn't record its size, so a refused trim is saved as Sell. `reviewTitle` (`components/agent/sheets/thesis-timeline-utils.ts`) draws it.

#### The read
`activityRead` in `lib/agent/stock-context.ts`: `READ` and `READ_DAYS`.

#### Trades
`sizeBuy` and `sizeAdd` (`lib/agent/position-sizing.ts`) size a buy or an add. The note becomes the proposal's reason at the end of the run (`putNotesOnRunProposals`, `lib/proposals/auto-writeup.ts`).

#### A fired buy
The pass that changes its line in the same run is in `lib/agent/engine/agents/buying.md`; when a fired trigger fires again is `shouldFire` (`lib/agent/triggers/evaluate.ts`).

#### Checked by
`lib/agent/thesis-review.test.ts`; `lib/agent/tools/write-note.opinion.replay.test.ts`, MU's Dec 1 note replayed; and the scored cases `mu-sale-then-note`, `mp-buy-line-then-note`, `cpa-same-call` and `crwd-stronger-after-jump` (`scripts/hero-cases/`).

#### The picture
`ReviewRows` in `components/docs/assets/reviews.tsx`: one row per thing a review reads, writes or acts on, and who checks it.
</details>
