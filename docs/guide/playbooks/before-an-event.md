# Before an event

**The run-up into a dated yes-or-no decision: an FDA decision, an advisory committee vote, a dated trial readout.** The stock is bought in the 70 to 21 calendar days before the decision, on a new 20-day high or on a dip 10% or more under it the day it turns up, at half the trade size, and sold a week before it. Holding through the decision is the agent's call when that sale fires, at a size a no can't hurt. The rules below are the code's; the rest of this page is why they are what they are, the dated decisions, and what is still open.

## The rules

Built from the code (`lib/agent/knowledge/setups.ts`, `playbook-templates.ts`); don't edit it here.

Buy at half size 70 to 21 calendar days before the date of a yes-or-no decision, on a new 20-day high or on a dip 10% or more under it the day it turns up, and sell 7 days before the date, or under the last swing low; held for weeks. Holding through the answer is a choice made on purpose, at a size that survives a 60% fall. Investors bid a stock up into a known date, so the run-up pays without betting on the answer, and a dip inside the window is the same run-up bought cheaper.

**What qualifies:**

- A yes-or-no decision on a date a regulator or the company has set: an FDA decision, an advisory committee vote, a dated trial readout. A guided window ("first half of 2027"), an earnings report, a merger closing or an index change is not one
- A positive advisory-committee vote if one happened
- Cash runway past the decision
- A company worth under $1B with a single drug qualifies only when the decision is a supplemental approval or a label expansion, never its first approval

**How to read it:**

- Nothing in the stock's own news since the watch was written that changes the odds of a yes
- No peer's decision on the same kind of drug went against it: a read-across from a peer's no is the run-up failing
- A buy more than 5% past the new 20-day high is a chase
- A dip is bought only after its own news is read: a dip on the company's own news or a peer's bad decision on the same kind of drug changes the odds, and more than 15% under the 20-day high needs a reason found first
- A run-up that stalls inside the window is one that isn't coming

**Its rules:**

- Buys half the analyst's trade size: the run-up is a bet into a yes-or-no decision. Held through the decision, a 60% fall may cost at most 0.5% of the account: about a quarter of a run-up position
- Adds nothing: the run-up is sized once
- An earnings report inside the window is not the decision: the decision date rules the trade
- A broken floor sells at the floor, a market flush included
- After the decision, an approval can start a new trade on another playbook

**Triggers on a watch:**

- Buy if above the 20-day high and within 70 to 21 days before the event date. A new 20-day high, read live: the market has started pricing the event up.
- Buy if down 10% from the 20-day high and up 1% from yesterday's close and within 70 to 21 days before the event date. The dip: 10% or more under its 20-day high and turning up on the day, inside the window: the run-up bought cheaper.
- Review 70 to 66 days before the event date. The buying window opens.
- Stop watching if below {swingLow} · only on the close. The last swing low.
- Review 1 day after the event date. The decision is out: an approval often starts the next trade.

**Triggers with the buy:**

- Sell if below {sellPrice}. The last swing low that day, at least a normal day's move (1 ATR) under the buy.

**Triggers at the fill:**

- Sell 7 days before the event date. Out before a no can halve the stock overnight. Holding through is the agent's call when it fires.

## Why


**Who belongs.** A stock with a yes-or-no decision on a date a regulator or the company has set. The run-up exists because a binary lands on a known day: holders who want exposure to a yes buy in the weeks before, and the price climbs into the date. A guided window ("first half of 2027") has no day to run up to. An earnings report has its own playbooks. A merger target trades a fixed spread to the deal price, not a run-up. An index change is over in days. The other three tests are the event desks' own: a good advisory committee vote if there was one, cash past the decision (a company that must raise money right after a yes sells stock into the pop), and for a company under $1B with one product only a label expansion, never a first approval.

**The evidence.** Expert review 1.8 replayed the playbook on 40 FDA decisions from 2022 to 2025 (daily bars; the names were picked knowing the outcome, 30 approvals and 10 rejections, so the averages flatter it):

| | Result |
|---|---|
| Median move from 70 days out to 7 days out | +13.3% |
| Decisions that gave a buy | 33 of 40 |
| The trade, sold 7 days before | mean +7.6%, median +8.6%, 21 winners |
| Reached +20% before the floor | 17 of 33 (median best +23.6%) |
| Floor hit | 10 of 33 |
| Held through the decision instead | mean +2.8%, worst −87.5% |
| Rejections, the next day | median −62.5% |

**Buying.** Two ways in, both 70 to 21 calendar days before the event. The run-up: the price over its 20-day high, read live. A run-up trader wants proof the market has started pricing a yes, and a new 20-day high is that proof; a stock sitting on its 50-day weeks before a decision is often the market pricing a no. A window opening 70 days out beat 56 days (+1.5%) and 42 days (+0.9%). The buy stops 21 days out: by then the run-up happened or it didn't, and a late buy has little run left and the full decision ahead. Requiring the stock above its 50-day as well added nothing (+6.7%).

**The dip** (Dec 9, 2026, hub row 1.16-2). The second way in: 10% or more under its 20-day high, up 1% on the day, inside the same window. Event traders buy a pullback in the run-up as well as the new high; the turn up on the day keeps it from buying a stock still falling, and its own news is read first (a dip on a peer's bad decision on the same kind of drug changes the odds). Replayed with the repo's replay engine on the same 40 decisions, sold 7 days before the date, first buy per decision:

| | Run-up only | Run-up and the dip |
|---|---|---|
| On the playbook's own floor | 33 trades, 67% up, mean +8.6% | 40 trades, 57% up, mean +10.9% |
| On a 10% stop (Catalyst Event PM's since Dec 9) | 33 trades, 39% up, mean +0.3%, worst −24.7% | 40 trades, 43% up, mean +8.9%, worst −31.9% |

On a 10% stop the run-up buys alone barely pay (their floor sits a median 16% under the buy, so the stop sells them in a shake-out); the dip buys do, because the dip's own floor sits close (often 4 to 7% under the buy) and a 10% stop rarely cuts it. Without its three best trades the dip set still averages +4.1% against the run-up's −3.0%. The worst losses are gaps through the stop: CAPR's early rejection (−31.9%) and URGN (−50%, a re-buy after a first dip was sold). On the book's own four event watches from Sep 1 to Dec 7, 2026 the dip did not help: IBRX fell 40% into its date and the replay bought every dip; a trader reads the news and lets it go.

**Selling.** Out 7 days before the decision. Selling 3 days before made +5.8%, 14 days before +2.6%. Held through, REPL went from +22% sold to −67%, ATRA from +39% to −45%, ALDX in 2025 from +13% to −66%. The floor is the last swing low, at least 1 ATR under the buy: a median 16% under it, because small biotechs shake out. Capping the floor at 15% cut the average to +4.3%, at 10% to +1.4%. Half the normal risk keeps the dollars at a normal trade's half. No trim: a trim at the prior high cut the winners in half (TGTX, INSM and GERN rose 30 to 55%) and lowered the average (+6.9%). Cutting a slow run-up after 10 sessions lost money too (+3.2%), because run-ups often start late.

**Holding through.** The sale 7 days before is sent to the agent (Send to Agent), and that is the moment it decides whether to hold through. Event funds that hold through size the position so a no is a loss they planned: a 60% fall may cost at most 0.5% of the account, about a quarter of a run-up position. A bigger position is a run-up trade, not one to hold through.

**Reviews.** An event trader keeps a calendar. A watch gets one Review the day its window opens; one filed inside its window was just researched and gets none. A holding has no weekly Review: its sale a week before the event is its time limit, and the analyst's own review 10 days before the event still comes. When the window closes with no buy, the watch stays, silent, and gets one Review the day after the decision: an approval often starts the next trade (the day after approval RETA rose 202%, AXSM 38%, KRYS 34%), on whichever playbook fits it then.

**What a buy expects.** +20% from the buy by 7 days before the event, wrong under its floor. Code prices it the day of the buy and keeps it on the order; the stock's row says how far along it is and how many trading days are left. It is a fact, not a level: nothing sells at it.

**On a crash or a rally.** On Nov 20, 2026 (S&P −3.6%), Nov 23 (+4.7%), and Apr 4 and Apr 9, 2025, no event watch made a new 20-day high: the buys were silent before and after this change. CORT, LQDA and URGN closed under their swing low, and Stop watching fired, as before. The date Reviews fire on their dates whatever the market does.

## Decisions

- **Dec 9, 2026 (hub row 1.16-2, the event dip).** A second buy: 10% or more under its 20-day high and up 1% on the day, 70 to 21 calendar days before the event, the run-up bought cheaper. A dip is bought only after its own news is read. Replayed above.
- **Dec 9, 2026 (the playbook reviews, the owner's yes: words and triggers say the same thing).** "Sub-$1B single-asset names: supplemental approvals and label expansions only" is a full sentence: a company worth under $1B with a single drug qualifies only on a supplemental approval or a label expansion, never its first approval.
- **Dec 4, 2026 (g-sizing-ways, the owner's yes).** A buy is the analyst's trade size, full or half, no longer sized by risk. The half for a bet into a yes-or-no decision is now this playbook's first rule, "Buys half", which the run reads and follows, in place of the code's × 0.5 on the risk.
- **Dec 3, 2026 (expert review 1.8).** One buy, the live 20-day high, in a window 70 to 21 days before the event; the breakout buy, the weekly look that moved a typed 20-day high, the Stop watching at 21 days and the trim at the prior high are gone. A look when the window opens and one the day after the decision. Who belongs is a yes-or-no decision on a set date. Held through, the position is sized for a 60% fall. A buy expects +20% by 7 days before the event. The playbook's words say what its lines do, once. To end a window before the event, a date line can now name both ends ("70 to 21 days before the event date").
- **Dec 3, 2026 (expert review 1.0b).** Catalyst Event PM's strategy is rewritten around this playbook alone: the run-up into a drug or device decision on a set date, out before the answer, with dates only from the company's own words. The pullback comes off it, its universe is Health Care only, and its two standing reviews' reasons say what they ask. Then it is paused, with Mergers and Index Events: no stop up to the 10% ceiling keeps this trade worth making. The analyst builder's event template matches.
- **Dec 2, 2026 (expert review 0.3).** The playbook buys only at a new high, never near the 50-day.
- **Sep 29, 2026 (QB ruling).** One window, 70 to 21 days before the event.

## Open questions

- **The decision date is a set day, not a guess** (5.5-12). The research agent filed SRRK with Jun 30, 2027, the last day of "first half of 2027". Until an event date must be a day someone set, a guessed date can put a stock on this playbook.
- **What the drop would cost, on the row** (gap g-gap-through-floor). The agent deciding at the sale is told the 60% rule, not the dollars a no would cost on this position.
- **The other event desks' playbooks** (gap g-event-desk-playbooks). Mergers and Index Events used this playbook, but a merger spread and an index add are different trades, and no tool gives it a deal's terms or an index announcement. It is paused since Dec 3, 2026 (review 1.0b), and so is Catalyst Event PM: under the 10% stop ceiling, a stop sells this playbook's winners before the date.
- **After the decision** (gap g-after-the-decision). The day-after Review decides by hand what a post-approval playbook would write.
