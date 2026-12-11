# How a review works

**A review is one analyst answering one stock, and it ends with one note.** The analyst asks what the news did to the case, what the stock is worth at today's price, and whether to act, and the note carries all three answers.

Every [morning run](../agents/morning-runs.md) and every [trigger run](../agents/trigger-runs.md) is made of reviews. A review is the only time an analyst changes a [thesis](theses.md): its outlook, its conviction, its opinion and its [triggers](triggers.md). Every change it makes is in its note, so the stock's Activity says what each review found and what it did.

<!-- asset: review-flow -->

## When a stock gets a review

- **A morning run** reviews at each stock on its analyst's book that is in a [situation](situations.md): a review came due, a report or a filing landed, the Market Reviewer wrote a high note, a sale or a buy the price has reached, a floor to raise. A quiet stock is one line in the read and gets no review.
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

After a report or news, the verdict starts at the KPIs: the note gives each one's new reading. A KPI that missed is where the analyst reviews hardest, not the verdict by itself: a one-off, a change in how the company reports the number, or guidance raised past the miss can leave the belief standing.

Conviction is how sure the analyst is of the belief. It rises when the business does what the case said it would (a KPI on track at a report, estimates up after it) and falls when one misses; news that doesn't touch a KPI moves it nowhere, and neither does the price. It never moves against the verdict, a stronger or weaker verdict alone doesn't move it, and each change gives its reason in a sentence.

**2. What is the stock worth at today's price?** The outlook is what we expect of the stock from here: bullish, neutral or bearish. The opinion is the full view at today's price that says why, and the next review on the stock starts from it. A stronger case can leave a stock that is no longer a buy, because the price has already paid for the good news: the outlook falls while the verdict is stronger.

The opinion is rewritten when the review changed the call:

- the outlook moved, or the case broke (always, with a new opinion);
- the news or the price changed what the analyst would do, even with the case as it was;
- the review proposes a buy, add, trim or sale the stored opinion doesn't support, such as one that says not to buy or to wait. "Not a buy" beside a waiting buy, or a hold beside a waiting sale, would tell you two things (LUXE, Dec 4, 2026). The verdict, the outlook and the conviction can stay as they were: a trim for the size of the position needs no bearish outlook.

When the call is as it was, the opinion stays as it is, and the note says what happened.

**3. Do we act?** The analyst proposes a sale or a trim, a buy or an add, changes a trigger, sends the stock back to the Writer, stops watching it, or leaves it. A buy is the analyst's trade size, full or half as the analyst picks (its note says why when it is half), and an add is half of it; code computes the dollars. With your approval switch on, the trade waits for you as a [proposal](approvals.md). Triggers change one at a time, each with its reason, and while your setting **Agents can only tighten a stop** is on (the default), a floor on a stock we hold only goes up. On a trigger run the fired trigger's action is where the analyst starts: when it does something else, the note says why.

Two reviews, in short:

- **A report beats, and the stock jumps 18% past the buy** (the picture). Stronger, conviction as it was, the outlook from bullish to neutral, the opinion rewritten ("not a buy at $250"), and the buy trigger moved back near the 50-day average.
- **A holding gives back 15% from its high and its sale fires.** Nothing about the company changed: unchanged. The analyst proposes the sale, so the opinion is rewritten to say why, with the verdict and the outlook as they were.

## What is saved

- **One note, one line in the stock's Activity:** what happened and why, what it means for why we own it, and what the analyst did. Its last word is the verdict, which the line says of the thesis under its title ("Reviewed · Before earnings", then "Thesis stronger · Outlook now Bullish · Opinion updated", with what the review moved); the run's fire and trigger edits sit inside that item. The note answers the fire or the due review and restarts the review clock.
- **The thesis's new state, in the same save:** an outlook, a conviction with its reason, an opinion. Nothing else in a review changes them, and nothing adds verdicts up: the next review reads the current outlook and conviction with their reasons.
- **A trade, if one was proposed:** its reason is the note, so you read one paragraph per trade, in the analyst's words.
- **Each trigger change:** its own Activity line, with its reason.

## What the save checks

Five things send a review's note back whole, with what to send:

1. It has no verdict.
2. Conviction rises without stronger, or falls without weaker or broken.
3. A new conviction comes with no reason, or a new outlook with no new opinion.
4. The stock has no outlook yet, and the note sets none. That happens once a stock.
5. The verdict is broken, and no new opinion comes with it.

Everything else is the analyst's judgment, written in its instructions and checked by the scored cases, not by code: whether the call changed, whether to trade, which way the outlook goes. Outlook is a soft value. No tool reads it to allow or refuse anything: a buy doesn't need a bullish outlook, and a bearish or a broken one forces no sale.

<details>
<summary>Technical details</summary>

#### Instructions
`lib/agent/engine/agents/how-a-review-ends.md`, imported by the morning run (`morning-run.md`) and the trigger run (`trigger-run.md`): the verdict, conviction, the outlook, and the opinion's opening sentences, which a review that changed its call rewrites and which a proposed trade must agree with. It imports `conviction.md`, what conviction is and what moves it, shared with the opinion's rules; the full guide to writing an opinion (`opinion-rules.md`) stays with the agents that write one whole: the Writer, the Holding refresh and chat. The trigger run's starting point on a fire is in `trigger-run.md`. What to find out in each situation is its skill (`lib/agent/engine/skills/`, named in `SITUATIONS`, `lib/agent/situations.ts`).

#### The save
`write_note` (`lib/agent/tools/write-note.ts`) takes a review's fields on a morning run or a trigger run (`isLook`; never the write-up after an Auto trade). `reviewProblem` (`lib/agent/thesis-review.ts`) runs before `saveThesis` (`lib/agent/tools/update-thesis.ts`), and any opinion sent is saved. The verdict is `ThesisUpdate.verdict`, on the note's own line.

#### The read
`activityRead` in `lib/agent/stock-context.ts`: `READ` and `READ_DAYS`.

#### Trades
`sizeBuy` and `sizeAdd` (`lib/agent/position-sizing.ts`) size a buy or an add. The note becomes the proposal's reason at the end of the run (`putNotesOnRunProposals`, `lib/proposals/auto-writeup.ts`).

#### Checked by
`lib/agent/thesis-review.test.ts`; `lib/agent/tools/write-note.opinion.replay.test.ts`, MU's Dec 1 note replayed; and the scored cases `mu-sale-then-note`, `mp-buy-line-then-note`, `cpa-same-call` and `crwd-stronger-after-jump` (`scripts/hero-cases/`).

#### The picture
`components/docs/look-canvas.tsx`, drawn like the trigger loop (`fire-canvas.tsx`).
</details>
