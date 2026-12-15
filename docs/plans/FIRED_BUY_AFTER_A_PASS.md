# A fired buy after a pass: how it should work (ER-158)

Dec 15, 2026. A review and a plan; no code in this PR. Read on production: every buy
trigger that fired from Mon Dec 7 to Tue Dec 15 9:30 AM, its trigger run, the morning
runs on the same stock, every line edit, the close passes and the proposals. Times ET.

The owner asked: when a buy fires again, is that right (something changed) or noise
(the same trigger, the same facts)? Should the trigger edit itself, not fire, or go to a
triage agent first? And what about the same movement firing again the same day?

## 1. The fires

22 buy fires, on 13 stocks. "Line after" is what the run left on the stock.

| # | Stock | Fired | Trigger run | Line after | What came next |
|---|---|---|---|---|---|
| 1 | LUXE | Dec 7 11:05 | proposed half | left (proposal waits on it) | fired again Dec 8 (#2); owner declined Dec 10 |
| 2 | LUXE | Dec 8 10:10 | kept the waiting buy | left | owner declined Dec 10 |
| 3 | AAON | Dec 8 3:55 | proposed half | left | Dec 11 10:00 morning run withdrew it ("wait for a clean reclaim with real volume"), line left |
| 4 | IOT | Dec 8 4:20 | kept the waiting buy (proposed Dec 4) | left | owner declined Dec 9; the line was gone that evening, with no Activity line saying who took it off |
| 5 | ABBV | Dec 10 9:30 | proposed half | left (proposal waits) | close Dec 10 false; fired again Dec 11 (#16) |
| 6 | AAPL | Dec 10 9:30 | **pass**: wait for the Jan 27 report or a breakout over $360.83 | **left** | morning runs Dec 11 and 14 passed again, line left; fired again Dec 14 (#18) |
| 7 | AVAV | Dec 10 9:30 | **pass**: the stop would be 16% under, the limit is 8% | **taken off**, reviews kept | no re-fire; −7.8% to Dec 14 |
| 8 | CRWD | Dec 10 10:10 | **pass**: the stop would be ~20% under, the limit is 10% | **left** | the line stayed true at every close (no re-fire); morning runs Dec 11 and 14 passed again |
| 9 | TRV | Dec 10 10:35 | proposed half | left | withdrawn at the close by its own Stop watching line |
| 10 | ACN | Dec 10 11:30 | **pass**: the Dec 17 report, and the owner's Dec 3 no | **left** | close Dec 10 false; fired again Dec 11 (#11) |
| 11 | ACN | Dec 11 9:30 | **pass**, same reason, same facts | **left** | morning runs Dec 11 and 14 passed again |
| 12 | FEIM | Dec 11 9:30 | proposed half | left | 10:00 morning run withdrew it: back under the $77.69 report-day middle (a reason of that morning) |
| 13 | LUXE | Dec 11 9:30 | proposed half on a sibling line, the day after the owner's no, nothing new | left | morning run withdrew it Dec 14 |
| 14 | CPA | Dec 11 10:35 | proposed half | left | withdrawn Dec 14 when the morning run stopped watching it (ER-178) |
| 15 | AAON | Dec 11 11:00 | proposed half, on 0.13× volume, an hour after #3's withdrawal | left | filled 11:19 at $86.39 |
| 16 | ABBV | Dec 11 2:45 | kept the waiting buy | left | proposal still waits |
| 17 | FEIM | Dec 14 9:30 | proposed half at $81 (run failed before its note) | left | the stock had reclaimed the middle and held it on day 3 |
| 18 | AAPL | Dec 14 9:30 | **pass**, same reason as #6, same facts | **left** | close Dec 14 false: armed for the next dip |
| 19 | LLY | Dec 14 9:45 | proposed half (stop 1.2% under, ER-180) | left (proposal waits) | close Dec 14 false; fired again Dec 15 (#22) |
| 20 | LUXE | Dec 14 10:15 | **pass**: a line the 10:01 morning run wrote, true when written | rewritten twice | the rewrite fired at the close (#21) |
| 21 | LUXE | Dec 14 4:20 | **pass**: the line it wrote at 10:15 came true | rewritten to the 50-day | waiting |
| 22 | LLY | Dec 15 9:30 | kept the waiting buy | left | proposal waits |

### Totals

| What | Count | Fires | Input |
|---|---|---|---|
| Buy fires | 22 | all | 2.38M |
| Proposed | 10 | 1, 3, 5, 9, 12, 13, 14, 15, 17, 19 | |
| Kept a proposal already waiting on the stock | 4 | 2, 4, 16, 22 | 285k |
| Passed | 8 | 6, 7, 8, 10, 11, 18, 20, 21 | |
| Passed for a reason that lasts | 8 | the 8 passes | |
| …and left the line as it was | **5** | 6, 8, 10, 11, 18 | |
| …and took the line off | 1 | 7 (AVAV) | |
| …and rewrote it to something it then didn't want | 2 | 20, 21 | |
| Same trigger fired again on the same facts, after a pass or a withdrawal | **3** | 11, 15, 18 | 401k |
| Same trigger fired again while its own proposal waited | 4 | 2, 4, 16, 22 | 285k |
| Same trigger fired again after a real change | 1 | 17 (FEIM) | |
| Same trigger fired twice in one day | **0** | | |
| Morning runs that passed again on a line left armed | 6 | AAPL, ACN, CRWD on Dec 11 and 14 | |

After #1496 (merged Dec 11 9 PM, "change that trigger in the same run"): AAPL's pass
(#18) and the three Dec 14 morning passes all left their line: 0 of 4.

## 2. What the runs were missing

Both instruction files already say it. `buying.md`: "A buy trigger works like a standing
order. When you withdraw a waiting buy, or pass on one that fired, for a reason that will
still hold when it fires next, change that trigger in the same run." The buy-fired skill,
step 5: "Was this buy passed or declined before? If that reason hasn't changed, pass
again, and change the buy to wait for what clears it." AAPL's Dec 14 request had both.

What it didn't have:

1. **The fact, at the moment of the pass.** AAPL's `write_note` reply listed the line as
   "$345.97 today, 2.1% above the price", and nothing else. The price had slipped out of
   the band, so the reply's "true now, but it already fired… it fires again only after the
   stock closes back on the other side of it" (`whenItFires`, `lib/agent/triggers/true-now.ts`)
   didn't print: it prints only while the line holds. Nothing said that the line fired at
   9:30, would re-arm at that night's close, and would start the same run at the next dip.
2. **That the line is the analyst's to change.** AAPL's and ACN's lines were the playbook's
   pullback buy (W2), in its own words (ACN's put on by the playbook rebuild on Dec 9, after
   the owner's no on its old line). The pass named the lines it
   would buy on (the breakout over $360.83, the review after the report), both already on
   the stock, and left the one its own opinion said no to ("I would not start the
   position here on a routine pullback"). Nothing says a playbook's line, or the Writer's,
   is the analyst's to take off. CRWD shows it isn't only that: its line was the analyst's
   own, and it stayed too (before #1496).

AVAV (#7) is the right run: a pass whose reason lasts, the buy off, the reviews kept.

## 3. The map: every case a fired buy can be in

| Case | Example | An expert trader | The analyst | The reply says (tool) | Instruction today | Owner sees in Activity |
|---|---|---|---|---|---|---|
| A. Right fire, proposes | ABBV #5, TRV #9 | the order fills: buy | propose, leave the line (the proposal waits on it) | `place_trade`: the position, the floor, the size (exists) | buy-fired: "Every check holds: propose the buy with its floor. Leave the buy as it is" (exists) | the fire, the proposal, its reason |
| B. Pass, a reason that will still hold at the next cross | AAPL #6/#18, ACN #10/#11, CRWD #8, AVAV #7 | cancels the order, or moves it to the sign it waits for; never leaves an order he would refuse to fill | pass and change the line to the sign it waits for, or take it off with a review that brings it back | `write_note`: the line fired, when it re-arms, that the next cross is another run (missing, PR 1) | buying.md and buy-fired step 5 say it (exist); that any line on the stock is the analyst's is missing (PR 2) | the fire, the note, "Removed: … (reason)" |
| C. Pass, a reason of today (volume, the open, the market's day) | FEIM #12 (withdrawn: back under the middle) | keeps the order: tomorrow is another day | one line, the line stands; the close re-arms it | same reply as B, so the agent sees it will fire again and that this is what it wants | buy-fired: "A check failed: name it and leave the triggers saying what you wait for" (exists) | the fire, a one-line note |
| D. Withdraws a buy it proposed | AAON #3 → #15, FEIM #12 → #17, LUXE #13 | cancels the order with the reason it gives | the reason lasts: case B; of today: case C | `withdraw_trade`: the line that made it, and when it fires next (missing, PR 1) | buying.md: "When you withdraw a waiting buy… change that trigger" (exists) | "withdrawn", the note, any edit |
| E. Fires while the stock's own proposal waits | LUXE #2, IOT #4, ABBV #16, LLY #22 | the order is working; looks only if something changed | one line: keep, or withdraw with what changed | `write_note`: the proposal waiting and its age (exists in the row) | ER-130's one line when nothing is new (exists) | the fire, one line |
| F. The owner declined, the line crosses again | ACN #10 (no on Dec 3), LUXE #13 (no on Dec 10), CRWD #8 (no on Dec 3) | the client said no: no second pitch on the same facts; change or cancel the order | pass, and change the line to what is new since the no, or take it off | the owner's no is in Activity with his words (exists) | buying.md: "On the same facts, the answer is the same" (exists); step 5 (exists) | the fire, a note that quotes the no |
| G. The close re-armed it, the same movement crosses next day, nothing new | ACN #11, AAPL #18 | an order you left is an order you meant | as B: the run that passed should have changed it | as B | as B | today: a second identical note; after PRs 1–2, rare |
| H. A change makes it a buy now | FEIM #17: reclaimed the middle, held day 3 | the order fills | propose | `place_trade` (exists) | buy-fired step 5: "If that reason hasn't changed, pass again" implies a changed reason buys (exists) | the fire, the proposal, what changed |

Two more seen in the table, outside the owner's cases: a line written already true or
about to be (LUXE #20, #21), which ER-181 (#1528, merged Dec 15 9:29 AM) answers in
`edit_triggers`' reply; and a trigger run that failed before its note (FEIM #17), which
#1514 tells the owner about.

### What the reply should say (PR 1)

After AAPL's pass on Dec 14, `write_note`'s reply would end:

> Buy if within 2% of the 50-day average and the 50-day average is rising and above the
> 200-day average: $345.97 today, 2.1% above the price; it fired today at 9:30 AM at
> $339.40 and is still on the stock: it fires again after a close more than 2% from the
> 50-day, then the next time AAPL comes within 2% of it, as a new run on this stock.

And after a withdrawal (`withdraw_trade`), on AAON Dec 11:

> Withdrew buy 80 shares, waiting since Dec 8. The line that made it, Buy if above $85.99,
> is still on AAON: $85.99, 3.1% above the price ($83.39); it fires at the next check that
> finds AAON above it, every 5 minutes while the market is open.

(It fired an hour later, at 11:00, on 0.13× volume, and bought.)

Facts only, for every trigger the same way: a line that fired since its last false close
says when it fired and when it fires next, whether or not it holds this second. No
refusal, no advice.

### What the instruction should say (PR 2)

One sentence in `buying.md`'s first paragraph, after "change that trigger in the same
run":

> Every line on your stock is yours to change, whoever wrote it: the playbook's, the
> Writer's or your own; leave only the buys you would make.

## 4. The owner's four questions

**Should the same trigger fire twice?** Not on the same day, and it doesn't: a trigger
fires when it becomes true, then not again until the 16:20 close finds it false
(`shouldFire`). 0 of 22 fires repeated a trigger the same day. The same-day repeats you
saw on LUXE were new lines the runs had just written, true when written (ER-181 fixed
that reply). Across days, yes, after a close finds it false: that is how a standing order
works, and FEIM (#17) needed it, the one fire where something real changed. What should
stop the same-facts re-fire is the analyst changing the line when it passes. It didn't, 5
times of 6.

**Should it edit the triggers?** The analyst should, in the run that passes, the way AVAV
did. Code shouldn't: the reason a pass lasts is a judgment (AAPL's report is six weeks
out, FEIM's dip was one morning), and code can't tell them apart without deciding for
the agent.

**Should it just not fire?** No. A fire that comes back is either a change (FEIM) or a
line the analyst left on purpose; not firing would hide the first. If you want a buy to
wait for a morning look instead of a run now, that is already yours: the trigger's On fire,
Flag for Review.

**Should a triage agent look first?** No. The trigger run already is the cheap first
look: most passes here took 3 or 4 requests and 65k to 110k tokens. A triage agent would be a second run
with less in front of it, doing the trigger run's job.

## 5. What to build, in order

| PR | Layer | What | Check on live runs |
|---|---|---|---|
| 1 | Tool | Every reply that lists a stock's lines (`write_note`, `edit_triggers`) says, for each line that fired since its last false close, when it fired and when it fires next, whether or not it holds now (one change in `triggersNow`, `true-now.ts`); the row's "fired 12-14 09:30 ET" adds when it fires next; `withdraw_trade`'s reply, today "Withdrew … Your note says why", adds the line that made the proposal and its distance. | The next 10 passes or withdrawals on a fired buy: the reply shows the line's fire and next fire every time |
| 2 | Training | `buying.md`: every line on the stock is the analyst's to change; leave only the buys you would make (the sentence above). The guide's triggers concept says the same. | The next 10 passes for a reason that lasts: the line changed or off in the same run (today 1 of 6); no fire on the same facts after a pass (today 3 in 9 days); FEIM-type re-fires still propose |
| 3 | Docs | `docs/TRIGGERS.md` and `docs/guide/concepts/triggers.md`: a fired buy that is passed stays armed; the run that passes changes it; the map in §3, short. | `npx jest lib/docs` |

PR 1 first: the instruction exists twice and wasn't followed, so the fact goes in front of
the agent before more words do. Both are free checks on live runs (no scoring, owner,
Dec 10). The cost they save: 401k input on 3 same-facts fires, and 6 morning passes on
lines left armed, in 9 days.

Not now, worth watching: 4 fires (285k) re-looked at a buy already waiting for you. Each
said "keep it" at 400+ characters; ER-130 makes those one line. Whether a waiting
proposal should mute its own line is an "only when", yours to decide, not proposed here.

## 6. What must not be built, and why

- **Code that disarms a line after a pass.** "Code never takes a decision away from an
  agent or overrules one." Whether a pass lasts is the decision. FEIM's withdrawal was for
  a reason of that morning; the same code would have taken off the line that bought it
  three days later.
- **A count of fires** (fire at most N times, or stop after N passes). A rule that makes
  one trigger behave differently from its general rule is an "only when"; and the count
  can't tell AAPL's sixth same-facts fire from FEIM's first real one.
- **A new agent** (a triage step before the trigger run). The trigger run is the triage:
  the stock, the fire and the analyst's own last word are in its first message. A second
  agent adds a run and a hand-off and answers nothing the first can't.
- **A new field** (a "passed until" date, a "muted" flag on a trigger). A trigger is a
  condition and an action. A wait is written as a condition (after the report, on the
  close, on volume) or as a Review, both already there.

## Sources

Production, read only: `ThesisUpdate` (type `TRIGGER_FIRED`, action `ENTER`, Dec 7–15),
the trigger runs (`ResearchRun` mode `INTRADAY_TACTICAL`, by `parameters.triggerId`),
their notes and `RunMessage` request and thread, `Order` (buys from Dec 3), and each
thesis's `triggers` (`lastFiredAt`, `falseAtCloseAt`). AAPL Dec 14: run cmxnddmrw.
Code: `lib/agent/triggers/evaluate.ts` (`shouldFire`), `lib/agent/triggers/true-now.ts`
(`whenItFires`, `triggersNow`), `lib/agent/tools/thesis-reply.ts` (`withTriggersNow`),
`lib/agent/engine/agents/buying.md`, `lib/agent/engine/skills/buy-fired.md`.
