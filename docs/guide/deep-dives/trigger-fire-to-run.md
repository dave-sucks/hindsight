# From a trigger fire to a run

**Every five minutes the whole book is checked, and what a fire wakes depends on what it is.** A buy, add, trim or sale wakes an analyst. A review waits for morning. A Stop watching line on a stock we only watch ends the watch, with no one woken.

This page follows a [trigger](../concepts/triggers.md) from the price check to the [trigger run](../agents/trigger-runs.md) it starts.

## The five-minute pass

While the market is open, the check loads every stock an active analyst holds or watches, and every stock a paused analyst still holds, with its rules resolved from the thesis, the analyst and the account. It prices up to 200 stocks in one call and reads what the rules need: the chart numbers written at 6:30 AM (a stock added since gets its numbers on the spot), today's volume, the earnings calendar and new filings. Each trigger is checked in its own catch: one that can't be read is logged and skipped, and the rest are still checked.

At 4:20 PM a close pass runs for the rules that wait for the closing price, with the day's closing bar as the price. A Stop watching line on a stock we only watch is written as one of them: it reacts to a close, never an intraday dip.

When the Market Reviewer saves a high note, around 9:00 AM, the triggers that watch its notes are checked then too.

## Does it fire

`shouldFire` answers, in this order:

1. **Does the condition hold?** If not, nothing else matters.
2. **A buy or an add on a stale quote** never fires. In market hours, a price older than 15 minutes isn't today's price; at the open, the last close was once served as "now". A sale or a review still fires on a stale quote, because missing a stop is worse.
3. **Has it fired since a close found it false?** A trigger fires when it becomes true, then not again until a 4:20 PM close finds its condition false; after that the next check it holds fires it. No five-minute check makes it ready, so a stock wobbling around the line all day fires it once. A declined sale, or a buy the run passed on, fires again only after a close back on the other side; until then a sale that holds stays on the morning run's list. A buy the run passed on stays on the stock and fires again then, on whatever is true: every reply that lists the stock's triggers says, for one that fired, when it fired and when it fires next, so the run that passes for a reason that lasts changes the buy or takes it off ([Triggers](../concepts/triggers.md)). Nothing in the check mutes a trigger after a pass. A filing fires once per filing, and a report trigger (before or after it) once per report, whatever else has fired.

The check has first claim on prices. Every other caller is refused a quote once a vendor's per-minute allowance falls to a reserve, so a busy page can't leave stops unpriced.

## Where a fire goes

Where it goes is the trigger's On fire. A trade says who decides (Auto or Send to Agent); a review says when (Send to Agent or Flag for Review):

- **Send to Agent** (unset, every action but a review): an `app/thesis.trigger.fired` event starts a trigger run.
- **Flag for Review** (unset, a review): written to Activity and left for the next [morning run](../agents/morning-runs.md). A red filing on a stock we hold starts a run the same day.
- **Auto** (only ever chosen): no agent decides. The trigger run makes the trade the agent would have: a sale closes the position, a trim sells its share, a buy or an add is sized and checked by the buy's own rules, and paid from cash while your Use margin setting is off. It goes to the [approval](../concepts/approvals.md) gate like any other trade. Then the same run reads the stock and writes the trade up, with no trade tools, from the write-up's own instructions (not a [situation](../concepts/situations.md)). Its note replaces the trade's one plain line, so the proposal and the email carry the analyst's words; the email waits for it. A refused trade is written up too. When a trade's order fills, the trigger behind it comes off the stock, whatever its mode. With nothing to trade (a buy on a stock we hold), the agent is asked instead.
- **A paused analyst's stock:** only the sales on a stock it still holds are checked. Each one that fires comes to you as a sale and never wakes the analyst: an Auto-sell goes through your approval switch as usual; Send to Agent was asking for judgment, so it always waits for your approval.
- **A stock we only watch,** when its Stop watching line fires ("Stop watching if below $384 · only on the close"): we stop watching it on the spot. The thesis retires as dropped, with one Activity line naming the trigger. No run starts and nothing is proposed: no money moves. A review above a price on a watch is an ordinary review.

If a trigger run fails, the fire isn't lost. It is tried again five minutes later, up to three tries in all, and then you get an email naming the stock and the trigger. A try that left a trade or a proposal is never repeated; if its run wrote no note, the trade waits with no reason, so you get the email too. One where the analyst answered (its note, or a finished run) and a later step failed isn't repeated either: you get the email, whatever the trigger, since what the answer led to may not have reached you. An Auto trade goes again only while its trigger still holds.

## One run per question

Several rules stop one move from waking the desk twice:

- **Together:** every fire on one stock in one pass that asks for its analyst goes to one run, which sees them all: the one that moves the most money leads (a sale, a trim, an add, a buy, then a review) and the others are listed with it. Each still gets its own Activity line. A fire set to Auto makes its own trade first, with Auto fires asking the same thing folded into one trade, and the run that follows sees its trade.
- **A trade already waiting:** a fire goes its own way whether or not a trade waits for you on the stock. The run sees the waiting trade on the stock's row and leaves it, withdraws it, or proposes the trade it wants now, which replaces it; the same kind of trade again leaves the waiting one as it is and adds its trigger to it. Every proposal waits the trading days you set (3 by default), to that day's close. It ends sooner only on your answer or its analyst taking it back; a close back past the line doesn't end it. A sale already sent to Alpaca leaves nothing to sell, so a sale or trim fire on it starts no run.
- **One run per stock at a time:** two fires that don't fold, seconds apart, run one after the other. The second starts once the first is done, sees what it did, and ends there if the stock is no longer watched or held.

## The high the trails use

A trail measures the give-back from the highest price since the buy (the lowest, for a short). Every five-minute check raises that mark before it reads any trigger: from the live price, and for a stock held since before today's open, from the day's high so far, so a spike between two checks still counts. A price that isn't live moves nothing. The 4:20 PM close pass raises it once more from the finished day's bar, so a high in the last minutes of the day counts too. A mark is never lowered.

<details>
<summary>Technical details</summary>

#### The pass
`lib/inngest/functions/trigger-evaluator.ts`: cron `*/5 9-16` weekdays ET, then `isMarketOpen()` for the intraday session or `isClosePassTick` (16:20–16:34) for the close. Each stock is read by `readStocks` in `lib/agent/triggers/check-read.ts`: prices from `getLiveQuotes` in `lib/market-data/live-quote.ts` with `caller: "trigger-check"`, capped at 200 tickers. Chart numbers from `TickerIndicators` through `ensureIndicatorSnapshots`; filings from `fetchBookFilings`; earnings from `fetchEarningsWindow`. `evaluateThesisTriggers` wraps each `shouldFire` in its own try/catch.

#### Fire rules
`shouldFire` in `lib/agent/triggers/evaluate.ts`. Reasons: `no-match`, `stale-quote` (ENTER and ADD only), `fired` (it fired after the last close that found it false: `firedSinceFalseClose`, `lastFiredAt` against `falseAtCloseAt`; a filing and a heads-up read once per event, `oncePerEvent`). The close pass marks a fired trigger ready (`stampFalseAtClose` in `trigger-evaluator.ts`) only with every input it reads loaded. When a fired trigger fires next, in words, is `firesNextWords` and `firedWords` beside `shouldFire`, read off the same rule (`waitsForAFalseClose`): the words every reply listing a stock's triggers, the stock's row and `withdraw_trade` use.

#### Stale quotes and budget
`STALE_QUOTE_MS` (15 minutes) and `staleForTrading` in `lib/market-data/quote-age.ts`. `RESERVED_SHARE` in `lib/market-data/quote-budget.ts`: 20% of Alpaca's limit and 75% of Finnhub's are held back from every caller but the trigger check.

#### Routing
A trigger fires on the timing it saved (`settings.close`); nothing changes it at check time. A `STOP_WATCHING` fire on a watch runs `stopWatching` in `lib/agent/triggers/stop-watching.ts`; on a promoted row the fire is written down for the morning run. Reviews write a `TRIGGER_FIRED` row; `filingNeedsSameDayLook` in `lib/market-data/sec-events.ts`. Which fires wait for the morning and which trade with no agent is `waitsForMorning` and `doItTrade` in `lib/agent/triggers/fire-mode.ts`. An Auto-sell is the `direct-close` step in `lib/inngest/functions/tactical-run.ts` and calls `closeOpenPosition`; a paused analyst's sale takes the same step with `propose: true` unless it is Auto (`pausedAnalystTriggers` and `PAUSED_SALE_NOTE` in `lib/agent/triggers/paused.ts`); a trim, buy or add is the `do-it` step, which calls the trade tool with `doItCall`; its trigger comes off when its order fills (`takeOffFilled`, `lib/agent/triggers/filled.ts`). The post-trade write-up then writes the note on it (`POST_TRADE_WRITEUP` in `lib/agent/engine/agents/post-trade-writeup.ts`, with no trade tools; `recordFor` in `lib/agent/system-prompts/intraday-tactical.ts` picks it), and `putNotesOnRunProposals` in `lib/proposals/auto-writeup.ts` puts its note on the order before the run reads finished. A buy or an add that was sent, not proposed, is written up after its fill by [After the buy](../agents/after-the-buy.md) instead (`writtenUpAfterFill`); `proposal-pending-email` waits for `app/proposal.note.written`.

#### A failed run
A run that ended failed (the model, an Auto trade, a missing note) ends `tactical-run` failed, and its `onFailure` is `retryThenTell` (`lib/inngest/retry-then-tell.ts`) with `fireLeft` and `tellFire` (`lib/agent/triggers/lost-fire.ts`). A try that left an order (waiting, sent or filled) isn't repeated, and when its run wrote no note on the stock the order has no reason, so the owner is emailed; one that left a finished run or a note its run wrote isn't repeated and the owner is emailed, for every trigger (a change saved with no note answers nothing, `isNotelessEdit`); an Auto trade whose trigger no longer holds (`trueNowIds`) goes to the owner instead. Otherwise the event is sent again after five minutes (`RUN_TRIES`, `recoveryTry`) without its fire price, so the retry reads the price now, or the owner is emailed (`lib/emails/run-lost.ts`). A retry moves the fire's Activity line onto its own run.

#### Folding and snoozes
`collapseFires` in `lib/agent/triggers/co-fire.ts`: a stock's fires that ask its analyst fold into one event, led by `LEAD` (EXIT, TRIM, ADD, ENTER, then the rest); an Auto fire (`doItTrade`) is its own event, sent first, and Auto fires asking the same question fold. One trade waits per stock (the ticker on the book, whichever analyst's watch it is) is `makeRoomFor` in `lib/proposals/one-card.ts`. In `tactical-run.ts`, `check-sent-close` ends a sale or trim run when a close is already sent (PENDING). One run per stock at a time is the function's `concurrency` (limit 1, keyed on `thesisId`); `load-context` ends a run on a stock no longer watched or held.

#### Peak
`raiseWaterMarks` in `lib/trading/water-mark.ts`, called by the intraday pass before the check: writes `Position.peakPrice` / `peakAt` (and the trough) when a fresh quote moves them. The day's high is the quote's own Alpaca daily bar, regular hours only. On the close pass, `raiseMarksFromDayBars` reads `getTodaySessionBars` for every open position bought before that day's open.
</details>
