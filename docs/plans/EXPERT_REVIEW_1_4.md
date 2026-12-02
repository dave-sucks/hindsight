# Expert review, unit 1.4: Pullback to a rising average

The playbook `MA_PULLBACK`, reviewed from both perspectives (`docs/PRINCIPLES.md` §1, §8). This file holds the changes this PR makes, as the owner kept them from the proposal page (Dec 1).

## Who belongs

The playbook's own test, the Trend Template, on the eight stocks named on it at the Nov 27 close:

| Stock | Analyst · horizon | Trend Template | Fits |
|---|---|---|---|
| AXGN | Catalyst Event PM · target | 8/8 | Yes (its buy reads the 20-day) |
| CPA | Mergers and Index; Quality Leaders · target | 8/8 | Yes |
| EXEL | Catalyst Event PM · catalyst | 8/8 | The chart does; a dated event is unit 1.8's |
| LUXE | PEAD Specialist · target | 7/8 (150-day under the 200-day) | Yes, loose (ATR 6.3% of the price) |
| MA, NDAQ | Secular Compounder · compounder | 8/8 | The chart does; compounders belong on compounder accumulation |
| ESTC | Catalyst Event PM · catalyst | 6/8 (under its 50-day, behind the S&P over 3 months) | No; it carries no buy |
| NVDA | taken off the playbook Nov 25 | 1/8 | No |

## What changed

**Who belongs.** The horizons are trade and target (were target, compounder, catalyst). A pullback trader and a compounder holder sell differently. O'Neil sells a leader on a heavy-volume close under its 50-day, and finds the first and second pullbacks to that line the ones worth buying. A compounder holder sits through both. Since unit 1.5, compounder accumulation carries the same pullback buy with the compounder's sale rules. The summary names the hold: weeks to a few months, half off at the prior high, out on a heavy close under the 50-day. The MSFT example is gone, because an example with a real company's numbers gets copied as a template (§5). The Needs line "Beating SPY over the last 3 months" is gone, since the Trend Template already includes it. In its place: "The first or second pullback to the average since the stock broke out". Nothing moves MA or NDAQ by itself: each is re-named when the owner sends it to the Writer.

**The buy waits for the turn.** W1 was "Buy if within 2% of the 50-day average". It is now three conditions that must all hold: within 2% of the 50-day average, above the 200-day average, and up 1% from yesterday's close. It reads "Buy if within 2% of the 50-day average and above the 200-day average and above 1% from yesterday's close". Pullback traders buy the day the stock turns up off the average, not while it is still falling. A trigger works like an order: it fires once and is used up until a close finds it false. The touch alone fired mid-drop, and a run that passed then lost the turn. CPA, Fri Nov 20: fired at 2:30 PM at $137.44, down 2.3% on the day. The run passed, the turn came Nov 23 as a gap out of the band, and it never fired again. The 200-day is Weinstein's: buy only in a stage 2 uptrend. The owner turned that rule down as a hidden refusal at the save; here it is the trigger's own sentence.

**"Confirm a buy by"** names the two checks a run can meet at the fire: "The 50-day still rising" and "The pullback came on below-average volume". The reversal ("back above the prior day's high … the tactical run checks this on the fire") is gone: the trigger now holds the turn itself. "Only while it is rising" leaves the buy's reason for the same line, until unit 1.2 gives an average a rising setting.

**The floor.** H1 was "the pullback's swing low, or 1 ATR under the average bought if that is higher". It is now "1 ATR under the average bought, or under the buy if that is lower; at most 8% under the buy". The chart's last swing low is the stock's last wiggle, since this pullback's low isn't there yet at the touch. When the wiggle sat between the average and the buy, the higher level won. A touch on NDAQ on Nov 27 at $102.19 got $105.00, above the buy, so code refused it. Now it gets $97.37 (4.7% under). The widest sale is 8% (O'Neil's 7–8%), held on every stock on the playbook. A stock too loose for it is refused, and the run names a floor between 1 ATR and 8% or passes (LUXE on Nov 27: $9.28, 9.1% under). In code: `sale.floor` takes a form with no chart key (`atrUnderBuyAverage`), priced by `playbookFloor`. On the owner's account his 6% Stop when buying still sets the sale.

**Kept.** Sized by risk; the 7-day look; Stop watching on a close under the 50-day on 1.5× volume; once held, the sale on that close; half sold at the prior high; the 14-day look; no add; the 5% chase limit.

## Replay, Nov 20 (the crash, S&P −3.6%) and Nov 23 (the rally, S&P +4.7%)

Through the trigger check's own handler (`lib/inngest/functions/trigger-evaluator.pullback-turn.replay.test.ts`), on each day's 06:30 snapshot from production and its SIP 5-minute bars. #1132, #1134 and #1136 are on the base, so a fire goes to its run whatever waits for the owner.

| | Fri Nov 20 | Mon Nov 23 |
|---|---|---|
| CPA, the touch alone | Fires 2:30 PM at $137.44, down 2.3% on the day, as in production | Silent: opened $143.47, 6% over its 50-day |
| CPA, the turn | Silent: in the band only while falling | Silent |
| LUXE, the touch alone | Fires 10:30 AM at $9.88, down 6.4% (production's check missed it) | Silent: 14% over |
| LUXE, the turn | Silent | Silent |
| AXGN, EXEL, MA, NDAQ | Silent: 5–33% over their averages | Silent |

Neither day had a turn inside the band: CPA and LUXE turned with gaps that opened outside it. NDAQ on Oct 9 did. The touch fired at the 9:35 AM check at $93.08, before the turn. The turn fired at 10:50 AM at $93.34, the first check up 1% on the day while within 2% of a rising 50-day. NDAQ closed Nov 27 at $109.14.

## The scored case

`scripts/hero-cases/docu-trigger.json` keeps #1129's grading: a buy, or a note saying why it waits, both pass. Its fire is the analyst's hand-written "Buy if below $67" at $65.88, about 7% over DOCU's 50-day. That is not this playbook's setup, and a run that buys when its own buy fires, with a floor under it, is doing what it was trained to do. The turn now lives in the pullback's trigger, and the replay test above shows that trigger fires on the turn.

## For later units

- **1.2:** an average's slope ("the 50-day still rising" is a check a run makes); and "above 1% from yesterday's close" reads better as "up 1% from yesterday's close".
- **3.2:** the buy-fired skill says to add the missing sign; the pullback's sign is now in its trigger.
- **5.5:** `writer.md` lines 19–20 send "buy the pullback" to this playbook. On a compounder that is compounder accumulation.
- **Structure:** a playbook's horizons reach no agent, so nothing reads them against a stock's horizon.
