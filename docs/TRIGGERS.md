# Hindsight — Triggers

> **The reference for the trigger system.** What a trigger is, which conditions
> fire on which path, the fire modes, and how a fire flows to a trade. Read this
> before touching `lib/agent/triggers/*`, the trigger-evaluator, or the trigger UI.
>
> Source of truth for mechanics. The thesis lifecycle that triggers hang off of
> is in [`THESIS_ARCHITECTURE.md`](./THESIS_ARCHITECTURE.md); the user-facing
> narrative is the guide's [Triggers](guide/concepts/triggers.md) doc (`/docs/triggers`).

---

## 1. What a trigger is

Each thesis carries a `triggers[]` JSONB array. A trigger is a tuple:

```ts
{ id, predicate, action, rationale, lastFiredAt?, falseAtCloseAt?, fireMode, trimPct? }
```

- **predicate** — the condition, in one shape (`lib/agent/triggers/condition/types.ts`):
  `{ watch, is?, value?, variable?, settings? }` for one condition, or
  `{ match: "all", conditions }` for two or more that must all hold (one level,
  no group inside a group). "Either one" is two triggers.
- **action** — what firing means: `ENTER | EXIT | REVIEW | ADD | TRIM | STOP_WATCHING`.
  Any condition takes any action: no measure limits which action a trigger
  carries. A sale (`EXIT`, "Sell if") is only on a stock we hold; `STOP_WATCHING`
  ("Stop watching if") only on one we don't. On the stock's own line the other
  is refused with the fix, never converted (`actionProblem` in
  `condition/actions.ts`), and that is the only refusal of an action. An account
  or analyst rule may carry any of them, a Stop watching rule included; a ladder
  reads a sale only on a holding and a Stop watching line only on a watch
  (`resolveLadder`), so a holding never inherits a Stop watching rule.
  A trigger on our position (a move from our buy price or the high since we
  bought, or a date count from the buy: `readsThePosition` in
  `condition/rules.ts`) is refused at the save on a stock we don't hold, with
  `POSITION_ON_A_WATCH`: it comes with the buy, or at the fill. A stored one is
  left as it is. An analyst or account rule on our position doesn't apply to a
  stock we don't own: `resolveLadder` leaves it off a watch's list, as it does
  a sale, an add and a trim.
  An action means the same thing whatever the stock's state.
- **rationale** — prose the agent reads when it acts.
- **lastFiredAt / falseAtCloseAt** — its fire state, written by the trigger check: when it last fired, and when a market close last found it false after that (see §6). There are no waits.
- **fireMode** — on fire: `DO_IT` (Auto), `ASK_NOW` (Send to Agent) or
  `NEXT_MORNING` (Flag for Review) (see §4). Every stored trigger names one.
- **trimPct** — a trim's size: the % of the position it sells, in every mode (50 when unset). The sentence says it ("Trim 30% if above $150"); Auto sells it, and a trigger run woken by the trim passes it to `manage_position` as the default `close_pct` (`ToolContext.firedTrim`).

The condition is the form's own fields: `watch` is the measure (the tab),
`is` the direction (the button group), `value` the number typed, `variable`
what it is measured from or what stands in for it (the `{x}` button), and
`settings` the measure's options. The pill, the popover, the dialog, the
agents' tools and the trigger check all read this one shape.

The agents spell it the way the form's input works. A price's one input is
`value`: a dollar number or a line (`sma50`, `sma200`). A filing's `value` is
which filing. `variable` is only what a % move or a day count is measured
from. So a model can't send a price and a line together. A line or a setting
the measure doesn't take is dropped, and so is "above" on a measure with no
direction (it reads its number or more); any other direction, or a number on a
measure that takes none, is refused with the fix. The schema
maps the result onto the stored shape. The condition is defined once per tool.

**One catalog entry per measure, no switches** (`lib/agent/triggers/condition/catalog.ts`
and `condition/measures/*`). Each entry carries everything about its measure:
its words, its number, its variables and settings, the label a protective sale on it closes with,
what the check must load for it, whether it is a typed price
level, and how the check reads it (`condition/read.ts`). Adding a measure is one
entry; nothing else switches on it.

**Storage holds the same shape.** Every writer writes it; the rows written
before the cutover were rewritten by its backfill. Anything else stored in a
trigger list (one condition type removed in August, kept on retired theses)
reads as "a removed condition" and is never checked.

Validation is one Zod gate (`triggers/schema.ts`) used by **every** writer — the
agent (`record_thesis`/`update_thesis`), the UI add/edit, and the reject dialog.
A condition is legal when its measure says so: `fits` (a button it has, a
variable it reads with that button, a number where it needs one) and `valid`
(every number in range) on the catalog entry, read for a whole trigger by
`whenValid` (`condition/valid.ts`). An invalid trigger is dropped at
evaluation, so the gate rejects it up front, with the list of measures.

## 2. The measures

| Measure (`watch`) | Means | Number · variable · settings |
|---|---|---|
| `price` | The price against a typed level ("buy above $183"), or against a line from the chart: a moving average, the 20-day or 52-week high or low, a recent close, our entry, the high since we bought, or (from below only, since 2026-11-04) Wall Street's average, high or low 12-month target off the newest `StreetConsensus` row within 14 days — never a floor against the Street, and no row reads false. `settings.close` = the day must **close** past it (a typed price or an average: "Stop watching if below the 200-day average · only on the close") — the 5-minute passes skip it and the close pass (16:20–16:34 ET) reads the day's consolidated close. A typed level is the only **plan level** (buy, floor, target). Below or above a moving average is a state (§6). | `value` ($) **or** `variable`; `settings.close` |
| `move` | A % distance from something. From yesterday's close (`prev_close`): today's move off the quote. From the close 5 or 20 sessions back: off the snapshot. **From our entry** (`entry`): the cumulative % vs the open position's `avgCost` — not the day's move; LONG `(price−avg)/avg`, SHORT inverts. **From the high since we bought** (`peak`): the give-back off `Position.peakPrice` (high-water for LONG, low-water for SHORT, kept by the five-minute check from the live price and, for a position held since before the open, the session's high) — the trail. **Near** (`is: "near"`) an average or the 52-week high: within that %. Entry and peak are **HOLDING-only**: no open position in context ⇒ false. `settings.close` = only on the close, like a price line (expert review 1.2-2); not with `at: "peak"`. | `value` (%), `variable` required; `settings.close`, `settings.at` |
| `market_turn` | The S&P's first close back over its 20-day average after closing `value`% or more under its 52-week high, once per fall (a fall ends when SPY closes back within 2% of its high; `triggers/market-turn.ts`, expert review 1.10-5). **The account's own**, like `market`. Read on the 4:20 PM close pass only, from two years of SPY's daily closes; true on that one close, so a close pass missed that day loses the turn. | `value` (%) |
| `market` | The S&P 500's move on the day: SPY against its prior close, off the live quote. **The account's own**, never a stock's: stored on `Account.marketTriggers`, action `RUN_PORTFOLIO_MANAGER`, one Portfolio Manager run for the account when it fires (`triggers/market.ts`). No Add trigger menu and no agent's tool offers it; Settings → Triggers sets its percent and turns it on or off. Not read on a quote older than 15 minutes. | `value` (%), `is` below (down) or above (up) |
| `volume` | Today's volume so far ÷ the normal volume by this time of day: the 20-session average × the share of a day that has normally traded by now (`normalVolumeShare`, `lib/market-data/indicator-snapshot.ts`, a curve measured from the book's minute bars, held at its 30-minute share before 10:00). Outside the session and on the close pass it is the day's volume ÷ the average. | `value` (×) |
| `strength` | Return over the window minus the S&P's, percentage points, as of the last close. A state (§6). | `value`; `settings.window` 1M / 3M / 6M |
| `gap` | Opened ≥ `value`% over the prior close, whatever the volume — today, or the snapshot's latest session. Fires once per gap. | `value` (%) |
| `report` | **Before** a report: "reports within N days" (the heads-up; 14-day lookahead). **After** one: "up to N trading days after the report's first trading day", counting from the first session that traded it (0): the report day for one before the open or at an unknown hour, the next session for one after the close (`reactionDay`, expert review 1.2-4) — the post-report drift window. The trigger check looks 12 days back (`TRIGGER_EARNINGS_LOOKBACK_DAYS`) so 5 sessions after a Friday after-close report still read it. Off the Finnhub calendar on the cron (`triggers/earnings.ts`), one firm-wide call per pass. Each side fires once per report: the report dates it fired for are remembered (`firedReports`), and after a report one it fired on since the report traded counts too. A Review "after the next report" (the Writer's `review_after_next_report`, `watch_stock`'s) written while the last report still counts is saved remembering it, so it waits for the next one (`waitsForTheNextReport`, `triggers/next-report.ts`). The audit row carries the date, bell and estimates. | `value` (days) |
| `note` | The Market Reviewer wrote a high note on the stock (its 9:00 AM notes; medium and low start nothing). No value and no variable. It holds on a note written in the last day and after the trigger last fired, so each note fires once per stock. Checked when the notes are saved (the `app/market-notes.saved` pass, before the session) and on every pass in market hours. A review fire puts the stock in the news situation. |
| `filing` | The company filed something with the SEC. Keyed on the 8-K item or the form, never "a 10-Q was filed": `tier:MATERIAL` / `tier:RED` ("at least" — material matches serious too), `item:8.01`, `form:S-3`. Several events are several triggers, one each. Read live off EDGAR — one search per pass for every name carrying a filing trigger, 4-day lookback. **One fire per filing** (the filing IDs are remembered on the trigger, or in `triggerState` for an inherited rule); whatever its fired state, because filings cluster. A serious filing on a HOLDING spawns a tactical run the same day; everything else goes to the next daily review. The tier table is `lib/market-data/sec-events.ts`. | `variable` |
| `insiders` | At least N distinct insiders bought on the open market (Form 4 code P; grants and exercises excluded) within 30 or 90 days. Read from the snapshot's `insiderBuys` (Finnhub, refreshed 06:30 ET). The fire's audit row names the buyers. | `value`; `settings.days` |
| `repeat` | The review clock: N days since the last actual review (`lastReviewedAt`), repeating: it fires when due, and the review it asks for starts the next period (that day's close finds it false). | `value` (days) |
| `from_date` | N trading days after the buy (false until held; the buy's day is 0 — the playbook's time limits: "sell 20 trading days after the buy if still held"; with `settings.until` it shuts after that many, "the first 3 trading days after the buy", and joins an "and" as a window), or N days before or after the thesis's own `catalystDate` (the FDA decision, the deal close) — read off the thesis, never typed into the trigger. After the buy, or after the event, it stays true, so it fires once; before the event it is a window, and a close past the event makes it ready for the next one. Inside an "and", a count before the event is a window on the other condition (`window` on the entry): it may join one, reads "within N days before the event date", and lets the trigger buy ("Buy if above $H and within 70 days before the event date", the pre-catalyst buys). A window can also shut before the day: `settings.until` is its near end ("within 70 to 21 days before the event date" holds only while the event is 70 days away or fewer and more than 21). Or a named day (`is: "on"`, `settings.date` YYYY-MM-DD, no value, no variable, no `until`; the date goes with On only, and within two years): true from that day on in New York, so it fires once ("Review on Dec 8, 2026", the day after an investor day or a conference; g-look-on-a-day, LLY Dec 1 had shortened its review clock to land near one). The date is part of the trigger's slot (`identity`), so two days are two triggers. Once fired and answered (a run's note or decision on the stock since, `openFires`), the next close pass takes it off the stock with one Activity line (`takeOffSpentDays`, `lib/agent/triggers/spent-days.ts`); a fire still waiting for its run stays. A stock's own only: an analyst's or the account's rule refuses it (`levelProblem`). | `value` (days), `variable` buy / event, `settings.until` (days), `settings.date` (a named day) |

**What a review's look is about** is the measure's (`wakes` on its catalog entry, read by `wakesOf` in `lib/agent/situations.ts`): `report` before → a report coming, `report` after → a report out, `filing` → a filing, `note`, `volume`, `gap`, a `move` above or below, and a `from_date` count after the event date (the day after an FDA decision, expert review 3.4) or on a named day → news or a big move; a `from_date` count before the event (a window opening) or after the buy stays a review; a report or filing in the same trigger takes the place of news. Any other review is a review. A Sell, Trim, Buy or Add fire is its trade's look whatever it watches.

**A trail is one number.** Its line is the give-back % off the tracked high,
computed in ONE function, `lib/agent/triggers/trail.ts` → `trailFireLevel`,
which the evaluator, the floor-health block and the sheet's and trade page's
levels all call. The arming gain (`startOnceUpPct`), the range widening
(`widenAtr`), the big-winner switch on the move from our entry
(`fastWinnerPct` / `fastWinnerDays`), a gap's volume and look-back (`volume`,
`withinDays`) and "after earnings" starting later (`fromDay`) were deleted
2026-10: every setting a
trigger carries is a visible field in the trigger form, or it doesn't exist.
A stored trigger still carrying one of those keys reads without it
(`declaredOnly` in `condition/catalog.ts`).

**Days after the buy are trading days** (gap g-session-counts, Dec 4): the
buy's own day is 0, and holidays and weekends don't count, so a playbook's
time limit is the sessions its reason says ("no progress in 10–20 sessions is
a failed breakout" is `afterBuy(20)`; `lib/agent/knowledge/playbook-templates.ts`).
The review clock and days around the event date stay calendar days. Stored
counts were converted with the deploy, by the migration `20261204210000_trigger_measures_1_2`.

**Two conditions.** The dialog takes a second condition and posts
`{ match: "all", conditions: [a, b] }` — "on the report's first trading day and down 3% on the day
→ review". A schedule can't be one of the two
(it is a clock, not a condition). The dialog saves the whole trigger. An
agent's number edit (`edit_triggers`) moves the one condition with a number
that isn't a window: a pre-catalyst buy's price, never its 70 days. A trigger
with more than one such number (a breakout's pivot, volume and cap) is refused
with the fix, remove it and add the one you mean (`ops.ts`). Agents write `all` of up to
eight conditions, one level deep. There is no "or": either of two conditions
is two triggers (the 2026-11-21 migration split the three stored "or" triggers:
ACN's buy into three buys, the Catalyst Event PM's filing review into two, and
a retired BMRN review).

**How a trigger reads.** Everywhere — the pill, Activity, the agents' prompts,
the tactical kickoff — a trigger is one sentence from `condition/describe.ts`:
"Sell if below $150", "Review every 30 days", "Buy if within 2% of the 20-day
average", "Stop watching if below $132 · only on the close". The words come
from the action alone, never from whether we own the stock. There is no
second vocabulary.

**The chart measures read the daily indicator snapshot** (DAV-247):
`lib/inngest/functions/indicator-snapshot.ts` runs at 06:30 ET, computes the
chart for every ticker on the book with `lib/market-data/price-structure.ts`
(a year of SIP daily bars) and stores numbers — moving averages, 20-day /
52-week highs, the 20-day volume average, the last 60 closes, strength vs the
S&P, the last 10 sessions' gaps — in `TickerIndicators`. A condition says what
it needs (`reads` on its measure, `snapshot` on a variable or setting), and the
check loads only that. The evaluator reads the newest row next to the live
quote; a snapshot older than 5 days is ignored (logged). No snapshot ⇒ those
conditions read false. Volume and gap also read today's consolidated volume
(one batched Alpaca call, to the minute). The live quote itself is Alpaca's too —
the whole book in one call, Finnhub `/quote` behind it (`lib/market-data/live-quote.ts`).

**Deleted 2026-09-11 (DAV-247):** the signal-type, guidance-change and old
filing kinds. They needed the signal router, which has been off since
2026-05-31, and could never fire. A migration stripped them from every stored
ladder (207 rungs removed, 1 rewritten, 119 theses).

The move from our entry and the trail **are the gain-protection system**
(#477). The analysts' sell rules in §2a are built on them — the checkpoint /
loser rules are moves from entry, the trails are moves from the high. Both
complement the move from yesterday's close, which only ever sees the
single-day move: the move from entry catches the quiet cumulative
winner/bleeder, and the trail banks a run-up mechanically (the IONS failure —
see §2a and `docs/plans/THESIS_GAME_PLAN.md`).

## 2a. Standing sell rules live on each analyst

A holding inherits sell rules from its **analyst** (the analyst's Triggers
tab) and the **account** (Settings → Triggers), through the ordinary cascade:
thesis beats analyst beats account. A held thesis carries only what is its
own — the floor, the target, the catalyst exit, the review clock, the earnings
reviews. A rule may also end a watch ("Stop watching if below the 200-day
average · only on the close" on an analyst): every watch under it inherits it,
and no holding does (`resolveLadder`). The buy fill does not stamp sell rules or scale-ins onto the thesis:
a thesis rung beats every rule above it, so a stamped copy froze one 8% sell
onto every holding (ASML/CEG/WST carried an automatic 8% sale their
compounder mandate forbids) and made the rules above powerless.

The motivating failure for sell rules at all is still IONS: bought $73.83,
day-one floor at $65, ran +17%, three rubber-stamp reviews, then crashed and
fired the day-one floor for a LOSS.

As stored on 2026-11-19, read from the rows of the account that trades
(`Account.triggers` and `AgentConfig.triggers`, filtered to the account the
enabled analysts belong to — the database holds a second, empty account whose
rows are not these), with the account's looks as changed on 2026-12-03
(expert review 1.11-1 to 1.11-4, 1.12-4, 1.12-5). The account's rules were
reviewed in expert review unit 1.1 (`docs/plans/EXPERT_REVIEW_1_1.md`). A new
account starts with this list (`accountSeedTriggers`, `seed-account.ts`).

| Level | Rule | Does |
|---|---|---|
| Account | 15% off the high since we bought (6% until 2026-12-03) | EXIT — Send to Agent |
| Account | up 4% on the day on twice normal volume; the same down (8% up and 7% down, no volume, until 2026-12-03) | REVIEW — Send to Agent |
| Account | 5% under our entry | REVIEW — Send to Agent |
| Account | down 10% from the close 5 days ago and 10% under the high since we bought | REVIEW — Send to Agent |
| Account | was up 10% or more since we bought (the % move read at the high, `at: "peak"`) and now below our entry | REVIEW — Send to Agent |
| Account | every 7 days | REVIEW — the clock of a stock with none of its own |
| Account | reports earnings within 5 days | REVIEW — Flag for Review |
| Account | within 1 day after earnings | REVIEW — Send to Agent; a stock's own after-earnings review replaces it |
| Account | a material filing | REVIEW — Flag for Review; a red filing on a holding is looked at the same day |
| PEAD Specialist | up 10% from entry · down 12% from entry | REVIEW |
| Catalyst Event PM | 10 days before the event date | REVIEW |
| Catalyst Event PM | 30 days after the event date | REVIEW |
| Catalyst Event PM | an 8-K under item 8.01 | REVIEW |
| Catalyst Event PM | an 8-K under item 7.01 | REVIEW |
| Secular Compounder | 15% off the high | REVIEW |
| Secular Compounder | below the 200-day | REVIEW — once, again after a close back above (§6) |
| Secular Compounder | up 15% from entry · down 15% from entry | REVIEW |

Two things the table used to say that the rows do not:

- Nothing adds on a down day, and nothing adds on an up day either: the
  account's "up 7% in a day → add" is gone from the account and from a new
  account's rules. The Secular Compounder's "down 7% in a day → add" and the
  analysts' own sales (PEAD's 12% and the Compounder's 25% off the high) were
  removed from the starter rules on 2026-10-27; the account's give-back off
  the high (15% since 2026-12-03) governs every holding whose analyst has none.
- The Catalyst Event PM has no "down 10% → review". Its reviews are tied to the
  event date; the thesis carries the stop.

The table is a snapshot. The Triggers tabs are the source: Settings → Triggers
for the account, each analyst's Triggers tab for the rest.

**Target is a REVIEW checkpoint, not an auto-exit.** "Above the target" is a
REVIEW rung ("target hit — close, or trail higher with confidence intact"), so
a winner isn't blindly dumped at the first number. The hard stop ("sell if
below the stop", asks once a day) is the same on every stock. (The horizon
label that once made a TRADE stock's target an EXIT is retired, Dec 4, 2026.)

> **History — the trail came back, on purpose.** An earlier trailing-stop
> kind was **removed in #458**, which traded peak-trailing for the daily-%
> move. The trail (#477) is **not a revert of that decision** — it deliberately
> reinstates *cumulative* give-back protection **alongside** the daily-%
> condition, not instead of it. The daily-%
> rung catches a violent single session; the trail catches a slow round-trip off
> the peak (the IONS case). Both live on the ladder now; they cover different
> failure shapes.

## 3. The firing matrix — WHICH condition fires on WHICH path

There are two evaluation paths, sharing the pure `shouldFire` in
`triggers/evaluate.ts` (which reads each measure through `condition/read.ts`):

| Condition | Cron (5-min, market hours) | Daily-run inline |
|---|:--:|:--:|
| `price` at a typed level | ✅ | ✅ |
| **`move` from yesterday's close** (the % alerts) | ✅ **fires** | ⚠️ only if a daily change is supplied |
| `move` from the close 5 / 20 sessions back | ✅ (snapshot) | ✅ (snapshot) |
| **`move` from our entry** (HOLDING-only) | ✅ **fires** | ✅ |
| **`move` from the high since we bought — the trail** (HOLDING-only) | ✅ **fires** | ✅ |
| `price` vs an average or a high · `move` near one · `strength` · `insiders` | ✅ (snapshot) | ✅ (snapshot) |
| `volume` · `gap` | ✅ (snapshot + today's volume) | ❌ (no volume on that path) |
| `price` or `move` with `settings.close` — and any floor on a stock we don't hold | ✅ **close pass only** (16:20–16:34 ET) | ✅ (read as a plain level) |
| **`report`** | ✅ **fires** (calendar) | — |
| **`filing`** | ✅ **fires** (EDGAR) | — |
| `repeat` · `from_date` | ✅ | ✅ |

**The daily-move nuance (read this):** a move from yesterday's close fires on
the cron because the evaluator reads the quote's own daily % change
(`latestQuote.changePct` — the price against the prior session's close;
`check-read.ts`). It does **not** need candles. The moves from 5 or 20
sessions back read the snapshot's closes.

**The gain-protection nuance (read this):** the move from our entry and the
trail fire on the 5-min cron because the cron supplies the open position's
economics (`avgCost` for the move from entry, `peakPrice` for the trail — both
maintained per HOLDING) alongside the latest quote; no candles needed. Both are
**HOLDING-only**: with no open position in context (WATCHING theses, or a
caller that didn't join the position) they evaluate false rather than throw.
`peakPrice` is the water mark each intraday pass raises before it checks
anything (`lib/trading/water-mark.ts`): from the live price, and for a position
held since before today's open from the session's high off the same Alpaca
snapshot (regular hours only), so a spike between two passes counts. Only a
fresh quote moves it. The trail floor ratchets up with the high automatically,
so a give-back fires the EXIT with no memory required of any prior review.

**One trigger the check can't read never stops the pass.** The check runs each
trigger inside its own catch: an error is logged loudly with the trigger's id,
the stock and the thesis (`CHECK FAILED on …`), that trigger is skipped this
pass, and every other trigger on that stock and the rest of the book is still
checked.

## 4. On fire — three choices, two on a sale or trim

One field, `fireMode`, the same for every action, condition and author
(`lib/agent/triggers/fire-mode.ts`). The stored values are never shown; the
names are:

| `fireMode` | The name | On fire |
|---|---|---|
| **`DO_IT`** | Auto-sell / Auto-buy / Auto-add / Auto-trim | The trade, with no agent deciding; the same trigger run then writes it up with no trade tools, and its note becomes the trade's reason (`lib/proposals/auto-writeup.ts`). A sale closes the position (`closeOpenPosition`); a trim sells its `trimPct` (default 50) through `manage_position`; a buy goes through `place_trade` on a watched stock, an add through `manage_position` on a held one. Not offered on a review. |
| **`ASK_NOW`** | Send to Agent | `app/thesis.trigger.fired` → a trigger run (the tactical run) starts now and decides. |
| **`NEXT_MORNING`** | Flag for Review | The `TRIGGER_FIRED` row is written and no run starts; the next morning run answers it. A review's only: a trade that waits until tomorrow morning isn't the trade its level was for. |

**One default.** Unset (a template, an agent that names none), a review is
Flag for Review and everything else is Send to Agent. Auto is only ever chosen:
the seat rules' trails for a new analyst and the stop set when buying are Auto
on purpose. The write paths stamp the mode (`applyTriggerDefaults`), so every
stored trigger names one; the migration `20261022130000_on_fire_every_trigger`
wrote each existing trigger with the mode it already behaved as. A value a read
doesn't know is read as the default (Send to Agent for a sale).

**Flag for Review is a review's** (`fireModeProblem`, run by every write path,
for every author). A trade says who decides (Auto or Send to Agent); a review
says when (Send to Agent now, or Flag for Review the next morning). A buy, add,
trim or sale set to it is refused: "A trade can't wait for the morning: Flag
for Review is a review's. Choose Auto or Send to Agent, or make it a Review to
look at it in the morning." Sales and trims were refused from 2026-11-14, buys
and adds from 2026-12-03; none was stored either time, so nothing was migrated.

**Who may set Auto** (`fireModeProblem`, run by every write path):

- Never on a review: "A review asks the agent, so it can't be Auto."
- On a buy, an add or a trim, only the owner: the thesis sheet, or his chat
  acting on his word. The morning run, the writer and the trigger run are
  refused by id (`ownersWord` on `applyTriggerOps`; `record_thesis` refuses the
  mint). An agent may still move the level of the owner's Auto trigger, and may
  make a sale Auto (it only speeds up protection).
- On an account or analyst rule, only on a sale: a standing Auto buy, add or
  trim would fire on every stock under it. None is stored (2026-10-22).

**A trade a trigger leads to uses it up**, like a filled order, in every mode.
When a trim fills, the trim trigger behind it comes off through
`applyTriggerOps` (actor SYSTEM) with one Activity line, "Its order filled, so it
came off: Trim 30% if above $150" (`takeOffFilled`, `lib/agent/triggers/filled.ts`,
on every trim or add fill; an add's add trigger). Behind it: the one its
proposal named (`Order.triggerIds`), and nothing else; an order that names none
(an Auto trade sent with no card, or a trim the morning run or chat made) uses
the stock's own of that action that fired and hasn't been found false at a close
since (2026-12-09: before, a named order also took off every other trim that had
fired). Never another action: a trim answering a floor's fire leaves the
floor. A buy's fill takes off only the buy and Stop watching triggers (every
Review stays, 2026-12-09), and a sale closes the
position. The row is locked (`FOR UPDATE`) before the list is read, as in the
close pass's stamp. Only the stock's own triggers come off: an analyst or
account rule stays, and is ready again after a close finds it false. A declined,
expired or withdrawn proposal uses nothing up: the trigger has fired, and fires
again only after a close finds it false.

**Auto is the trade the agent would have made, minus the agent.** The
trigger run calls the same tool its agent would (`doItCall`,
`lib/agent/triggers/do-it.ts`), so the trade is sized and gated exactly as an
agent's: a buy needs a floor and a target on the plan, the analyst's
minimum score, a free position slot, and is a full buy of the analyst's trade
size (`sizeBuy`); an add is half the trade size inside the analyst's most in
one stock (`sizeAdd`). With
the owner's Use margin off, a buy or an add is paid from cash, as every buy is
(`cashProblem`, `lib/trading/margin.ts`). A buy never fires on a
stale price (`shouldFire`), and the fired price is the entry. A refused
trade writes a `GateRejection` row, which is the one Activity line the
attempt feed shows ("Buy blocked: The account has $1,000.00 in cash…"). With
nothing to trade (a sale on a stock we don't own, a buy on one we do) the
agent is asked instead.

A protective EXIT closes with a deterministic STOP/TARGET reason
(`closeReason` on the measure; `protectiveCloseReason`) — trail and gain-lock
give-backs tag STOP — so the P1-28 unapproved-exit cooldown exempts them, and a
rejected protective exit fires again after a close back on the other side. An Auto-sell on
any other condition (RSI, an average, volume, a gap, days from a date) closes as
TARGET when the condition is a rise for a long (a fall for a short), else STOP,
as the label (`autoSellCloseReason`; which way a condition goes is `rises` on
its measure; volume and a date go neither way).

**A sale's label is what fired.** The sell tool has no reason field: a sale
from a run woken by a protective trigger is that trigger's STOP or TARGET, and
any other sale is MANUAL (`sell.ts`). The label is a record: the
held-through-floor context in `get_theses` counts `closeReason=STOP` declines,
and the email and the trade page show it. It decides nothing about the stock:
every sale retires the thesis as SOLD, and the next morning run's Just sold
look decides whether it is watched again (`closeThesisForPosition`,
`lib/proposals/thesis-flips.ts`; `lib/agent/sold-review.ts`).

**Every mode still goes through the approval gate.** `closeOpenPosition` and
the trade tools ask the account's approval switch for that side **before** any
Alpaca submit. With the switch on, Auto **proposes** the trade (you
approve/reject) — it does **not** auto-trade. Auto saves the *agent* cost,
never the *approval* step. The dialog says "Waits for your approval." under On
fire when the switch for that side is on.

**Only the owner slows a protective sale.** On a held stock an agent may not
move a protective sale from Auto-sell to Send to Agent (`FIRE_MODE_SPEED`,
`ratchet.ts`), the same as it may not lower the line.

## 5. From fire to trade (the pipeline)

```
predicate matches
  → stamp lastFiredAt + write ThesisUpdate(TRIGGER_FIRED)
  → NEXT_MORNING (no red filing on a held stock)? stop: the morning run answers it
  → else emit app/thesis.trigger.fired
      → tactical-run consumer
          → DO_IT sale?            closeOpenPosition ──────────────┐
          → DO_IT trim/buy/add?    manage_position / place_trade ──┤
          → else                   GPT-5.5 agent ──────────────────┤→ approval switch
                                               └→ approvals on → PROPOSAL
                                                  approvals off → execute
```

**Triggers work like orders (2026-11-17).** A trigger fires when it becomes
true: one already true when it is written, or when its condition or action is
changed, fires at the next check. After it fires it does not fire again until a
market close (the 16:20 ET pass) finds its condition false; then it is ready,
and the next check it holds fires it. No five-minute check makes it ready, so a
stock wobbling around the line all day fires it once. A buy, a review, a sale, a
trim, an add: the same rule. "Buy if above $35" written with the stock at $40
fires on the next check, because it is true; a buy at or near today's price is
how you buy now. A buy or add never fires on a stale quote; a filing fires once
per filing and a report trigger (before or after it) once per report, whatever the fired state. Every fire on one
stock in one pass that asks its analyst folds into one trigger run, led by the
fire that moves the most money; an Auto fire makes its own trade first, and Auto
fires asking the same thing fold into one trade (`lib/agent/triggers/co-fire.ts`). The daily run's `TRIGGER_MATCHING_NOW`
asks the check's question ("true now, and ready") of a buy, an add or a review.
A sale or trim is listed when it has fired and no close has found it false since
(the close pass read it with every input; the morning read has no position or
chart numbers, so it can't re-read a trail or an average), or, never fired, when
it reads true now. So a sale that fired stays on the morning list
(SALE_FIRED) every day, declined or not, until a new sale price is set or a
close goes back past it. A declined sale holds nothing back: a trigger that fires
after it gets its run. A trade waiting for the owner holds nothing back either
(one card per stock, 2026-12-01): the fire is stamped and goes its own way, and
the run sees the card on the row and leaves it, withdraws it or replaces it. On the close, a trigger is read (to make
it ready, or to withdraw its card) only with every input it reads in hand,
yesterday's close included for the day's move.

Deleted 2026-11-17: the crossing (a buy or a review fired only when its
condition was false at the prior close, DAV-229), the written price a buy
written after the close was measured from, the buy re-arm after a run passed
on a wobble (DAV-343), the P1-37 snooze, the read-time floors on the wait, and
the waits themselves (`cooldownDays`). The migration
`20261121000000_trigger_fire_state_and_or_split` strips the stored waits and
splits every "or" into separate triggers; it writes no fire state.

**A proposal a fire leads to (a buy, add, trim or sale) waits the owner's
trading days** (expert review 1.13-1, 2026-12-05): every card, whoever made it,
waits `Account.cardWaitDays` trading days (default 3) to that day's bell
(`cardEndsAt`, `lib/proposals/card-life.ts`), and ends only on the owner's
answer, its analyst's take-back, or its time (`proposal-expiry`, which emails
the owner). It carries the triggers it answers (`Order.triggerIds`) and the
line it fired on (`Order.firedLine`, priced at the fire by `firedLineOf`,
`lib/agent/triggers/distance.ts`). While it waits, the stock's row and the card
say its trading days left and the last close against that line, its limit and
a buy's floor (`closeAgainstWords`, `lib/proposals/card-close.ts`, read when
shown, never stored). The 16:20 ET close pass withdraws nothing:
a trigger turning false, or coming off the stock, leaves its card waiting. A
re-fire while a card waits starts a run, and the card of the same kind stays
(`lib/proposals/one-card.ts`). A buy or an add a fire leads to, Auto or an
agent's, is priced from the fire: a Day limit at the fired price plus the
owner's `Account.buyChasePct` (3% by default; `fillInFor`,
`lib/trading/order-terms.ts`), sent as is or kept on the card for the owner's
ticket.

**Reviews wait for the morning by default:** a `REVIEW` fire means
"re-evaluate," not "act now" — it converts to a trade rarely, so unset it is
`NEXT_MORNING`: the `TRIGGER_FIRED` audit row, and the next morning run. A
review set to Send to Agent starts a trigger run, which answers it with the
review's situation guidance (each one costs a trigger run, about 6–18 cents;
it fires once until a close finds it false). A red filing on a stock we hold is looked at the
same day whatever is set (`filingNeedsSameDayLook`).

## 6. Fired, and ready again

A trigger's fire state is two times, written by the trigger check and nothing
else: `lastFiredAt`, when it last fired, and `falseAtCloseAt`, when a market
close last found its condition false. It has fired, and waits, while
`lastFiredAt` is later than `falseAtCloseAt` (`firedSinceFalseClose`,
`condition/describe.ts`). On the stock's own triggers they are inline; for an
analyst or account rule they are the stock's, in `Thesis.triggerState`
(`firedAt`, `falseAtCloseAt`), because the rule is shared.

The close pass reads every fired trigger with what it reads in hand (its
indicators, Street targets, earnings, filings and position): an input that
didn't load is not a false, and the trigger waits for the next close. A change
to a trigger's condition or action clears both times (`freshFire` in `ops.ts`; on
an inherited rule, every stock's `triggerState` entry for it). A change to its
mode or its note keeps them. The pill and the card say it: "Fired Nov 18 ·
fires again after a close back above $150" (`firesAgainWords`). An agent's
replies and its row say it in words, with when it fired and what the fire
starts (`firedWords` and `firesNextWords`, `evaluate.ts`, beside `shouldFire`).

How each measure reads:

- **A price, an average, a high or low, a move, the move from what we paid,
  the trail, volume:** fires on the check it becomes true, again after a close
  on the other side. A day's move or volume is that day's, so a day that closes
  past the line keeps it fired; the next day's close, read on its own move or
  volume, usually makes it ready.
- **Strength vs the S&P, insiders:** read off the morning's snapshot, so the
  close pass reads the prior close's; ready one close later than a price.
- **A gap:** once per gap; ready two closes after it (the next morning's
  snapshot still carries it).
- **A report, before or after:** once per report, whatever its fired state (after: true for
  its N trading days from the first session that traded it).
- **A filing:** once per filing, whatever its fired state.
- **The review clock:** fires when due; the review it asks for starts the next
  period. Unanswered it stays on the morning list (REVIEW_DUE), not fired again.
- **Days after the buy** (trading days, the buy's day 0), **days after the event:** true from then on, so once;
  days after the buy with `settings.until` shut after that many trading days ("the first 3"), a window inside an "and".
  **Days before the event:** a window, once per event.

## 7. Cadence + market hours

The trigger-evaluator cron is scheduled **every 5 minutes, `9-16` ET, Mon–Fri**,
but the price path only **evaluates during the regular session**:

- **Market-hours gate:** the cron's first tick is 9:00 ET (30 min before the
  open), the last spans past 16:00, and the `Mon–Fri` schedule doesn't skip
  holidays — all of which would evaluate price predicates against thin/erratic
  pre/after-market quotes (a daily-% trigger firing on a pre-market print). So
  the cron path gates on `isMarketOpen()` (regular session 9:30–16:00 ET,
  holiday-aware) and no-ops outside it.
- **The close pass:** the ticks from 16:20 to 16:34 ET on a trading day are
  not skipped: they evaluate only rungs with a price level read on the close (`settings.close`),
  with today's consolidated close (Alpaca SIP daily bar) as the price. A name
  with no bar for today is skipped rather than evaluated on a guess. Its fire
  state makes the three ticks fire a rung at most once. The close pass also
  reads every trigger that has fired and marks it ready (`falseAtCloseAt`)
  when its condition is false on the close (§6).
- **A trigger fires on the timing it saved.** A Stop watching line on a
  typed price is written "only on the close" (`settings.close`, the same
  setting any typed price has; the Writer writes it that way), so a watch
  ends on a close below the line, never an intraday touch (DAV-337, TRV
  2026-09-29: opened under its line, back above it that morning). The pill
  and the dialog show the setting saved; nothing changes it at check time.
  One saved intraday fires intraday, because that is what it says.
- **The account's market triggers** are read on the same passes, after the
  stocks, against one SPY quote (`checkMarketTriggers`,
  `lib/agent/triggers/market.ts`): the 5-minute passes fire the day's move,
  and the close pass marks each ready when the day closed with it false. The
  turn (`market_turn`) waits for the close: the close pass fires it, reading
  two years of SPY's daily closes with today's last. The turn is true on one
  close only, so a close pass that doesn't run that day, or can't read the
  closes (or gets fewer than two years of them), loses that fall's turn:
  nothing fires it later. A pass with no SPY quote, or one older than 15
  minutes, reads nothing.
- **Cap:** 200 unique tickers per tick.

## 8. Editing surfaces

Once a thesis exists, its triggers change **one at a time**, through one
function — `applyTriggerOps` in `lib/agent/triggers/ops.ts` (DAV-242) — and
the list it leaves is saved by one write, `saveTriggers` in
`lib/agent/triggers/save.ts` (the trigger check's fire-state stamps excepted).
An analyst's or the account's rules take the same ops and are saved by
`saveLevelRules` in `lib/actions/level-triggers.ts`:

- **UI** — `lib/actions/thesis-edit.ts` + `/api/theses/[id]/triggers`:
  `applyTriggerAdd`, `applyTriggerReplace` (the dialog's Save: condition,
  action and On fire in one write), `applyTriggerDelete` — each is one op. The reject dialog embeds the same
  editor (`editableOnly`: price/% triggers only).
- **Agent** — `update_thesis(add_triggers | edit_triggers | remove_trigger_ids)`,
  the only way a trigger changes; there are no level fields (2026-11-16: a stock
  has triggers and nothing else). `record_thesis` takes a whole `triggers`
  list — a mint is a new list by definition — and adds nothing to a watch.
- **A buy fill** removes every buy, every Stop watching trigger and every
  trigger marked `playbook: "WATCH"` (an edited one keeps its mark), writes
  "Sell if below $X" at the order's approved sell price (`Order.floor`:
  the analyst's `sell_if_below` on `place_trade`, with its `sell_reason` as
  the trigger's note; a price you set when you accepted the buy or on the Trade
  ticket is yours), the playbook's triggers that come with the buy (each
  number from the chart then and the buy, `withTheBuyTriggers`; a trim's
  size as the playbook lists it), and the
  playbook's fill triggers where the stock has none of that kind
  (`armHeldLadderOnFill`). A trigger that comes with the buy where you wrote
  one of the same kind is not written: yours stays, and the fill's Activity
  line names the one not written; one the save refuses gets its line too. A
  watch's trigger never becomes the sale. Never a rewrite: the analyst's
  other triggers and reviews survive the fill, and nothing is stamped from
  the fill price. An Auto-buy names no
  sale, so it writes none: the holding sells by its analyst's and the
  account's rules. The one automatic floor is **stop when buying** (`lib/trading/auto-stop.ts`), a
  setting on the account (Settings → Triggers) that an analyst may override
  (its Triggers tab). On, a new long holding's sale floor is DO_IT. With no floor, or one under
  the buy price less the setting's % (0.5–10, default 8; it is also the analyst's widest stop, below),
  the floor is that line —
  the price at approval, moved to the price paid when the fill lands:
  "Sell if below $X", stamped as the owner's — added, or the floor
  there moved to it in place. A closer floor an analyst or a template set
  stays where it is, with its note, set to DO_IT; no review line is made
  above it (expert review 1.12-1). A tighter floor the owner set is left
  exactly as it is, and a stop typed on the Trade ticket is the owner's
  (`approveProposal(…, { tradeTicket: true })` → `stopIsOwners`). With the
  setting on, the line decides when we sell; it never sizes the buy or the
  add (g-sizing-ways). An add to a holding never moves the lines.
- **A sale** retires the thesis as sold with its triggers as they were; the
  next morning run's Just sold look watches it again (`watch_again`, which
  takes off every line that needs a position: a sale, a trim, an add, and a
  line counted from our buy or our cost, as it does for a promoted stock not
  bought; expert review 4.3) or lets it go. Code never puts a sold stock back
  on watch itself.
- **Stop watching:** a STOP_WATCHING line on a stock we only watch, fired on
  its saved timing (§7), retires the thesis as dropped with one Activity line;
  its triggers are left as they were. Its buys go with it
  (`lib/proposals/watch-ends.ts`): one waiting for approval is withdrawn, one
  working at the broker is cancelled there first, and one that filled first
  keeps the watch (the stock is a holding). The same holds for
  `stop_watching`, a pass and Remove; a card approved after its watch ended
  is withdrawn, not sent. On a promoted row, or a watch
  kept that way, the fire is written down for the morning run, with why.
  There is no plan to set down.

Rules run per op on the resulting list; a refused op is returned by id with
the reason and the rest of the call lands (`data.trigger_ops` on the tool):

- One trigger per bucket, one per plan slot: adding a second upside sale,
  floor or review cadence **edits the one that is there**; a second floor or
  upside sale says it replaced the first ("Replaced "Sell if below $150" with
  "Sell if below $155""). Buys at prices stack (Dec 9): a buy under the price
  and a buy over it are two buckets, so a pullback buy and a breakout buy both
  stay; a second buy on the same side edits the first. A
  playbook's failure line, a sale at a price on the close marked as a
  holding's playbook line (`CLOSE_SALE`, `isCloseSaleLine`), is its own slot
  beside the floor (expert review F2-6): a holding may keep one of each. A
  floor on the close is still the floor. An edit that changes a trigger's
  kind into one the stock holds is refused, as an add's `collision`.
- An edited trigger keeps its id. A change to its condition or action starts it
  fresh (its fire state cleared, so a true one fires at the next check); a
  change to its mode or note keeps it.
- An edit can send a new `condition` in the add's shape, which replaces the
  old one whole (g-edit-condition, 2026-12-03): the same id, a fresh fire, an
  agent's reason, and every refusal an add gets. A number goes inside it, never
  beside it, and a condition that makes it a kind the stock already has is
  refused with that trigger's id.
- An edit names the trigger's new `value` in its own unit (a price, a %, a
  count of days; on an agent run a price is a chart key) and, if it changes, its
  `variable`. An agent's value edit needs a `reason` — the sentence moves with
  the number (the principal's edits get the number substituted). Adding and
  changing share their names (`condition`, `action`, `fire_mode`, `reason`,
  expert review F2-2), read onto the stored ones. A model that still sends the
  old `predicate`, `rationale`, `fireMode`, `price`, `level`, `pct` or `days`
  has it read as the new, and the edit is refused when the trigger holds a
  different kind of number, as before.
- On a held stock an agent may only tighten a protective sell level (§ the
  ratchet, DAV-185), and on a watch only tighten a Stop watching line, while
  the owner's "Agents can only tighten a stop or a Stop watching line" is on
  (`Account.agentsOnlyRaiseStops`, Settings → Triggers, on by default, the
  same for every stock and analyst; passed to `applyTriggerOps` by the save);
  the principal is exempt. In the owner's chat an agent's op the ratchet
  would refuse asks him instead (the AI SDK's tool approval,
  `lib/agent/owners-yes.ts`); on his Approve it lands as his yes
  (`ownersYes`, marked on the op and its Activity line) and every other rule
  still runs; on Deny nothing is written. Every other run keeps the refusal. After the owner says No to a stop's sale, the stop
  stays as it is and fires again like any trigger (the owner, Dec 4; the
  1.11-7 exception that let an agent move it under today's price is gone).
- A trigger the owner set (`source: "PRINCIPAL"`, "set by the owner" on the row an agent reads) is his, the
  same for every trigger he set (`ownersReason`, ops.ts, Dec 5): an agent may
  only tighten his stop on a held stock, by moving its price, while
  `agentsOnlyRaiseStops` is on, and the stop stays his (`hisRaise`: source kept,
  its note his words with the number moved, then "An agent raised it from $X:
  why", `raisedNote`). Any other op on it (its words, its mode, a replace, a
  removal, an add or a level that lands on it lower) is refused with "say it in
  your note". The chat acting on his word (`ownersWord`) is exempt. MU, Dec 4:
  a refresh reworded his $710 and stamped it the agent's.
- On a held long, a stop an agent adds or moves ("Sell if below $X", or a
  sale on the move down from our buy) sits no more than its analyst's widest
  stop (the stop-when-buying %, the owner's setting) under what we paid,
  never under a price that fell since; a stop at or above the one it replaces
  is a raise and always passes. When even the lowest stop allowed is at or
  above today's price, the refusal says no stop under today's price fits, in
  numbers. The owner's own stops pass, with no number in
  code over them (`stopCapProblem`, `stop-cap.ts`, expert review 1.12-2, Dec 4). A fill's levels
  (SYSTEM) are what the buy approved; a wider stop already stored is left.
- On a watch an agent may only tighten a Stop watching line: lowering it,
  waiting longer for it, or removing it or moving it to another measure while
  the stock keeps a buy, is refused (`watchLineViolations`, ratchet.ts,
  2026-11-25). It comes off with the buy. The principal is exempt, and so is
  the Writer's save taking off the old playbook's watch triggers
  (`playbook_off_ids`, code's).
- After all ops, ONE check on the derived plan: ordering everywhere, and a
  buy trigger where a floor or target is armed. A stop above the buy price is
  refused for anyone. There is no reward/risk (gone 2026-11-04, its ratio
  2026-11-16): the house sets no target of its own.

Nothing stores a level, and nothing sums the triggers into one: the agents
read each trigger as its sentence, and the chart draws one line per price
trigger labelled with its sentence (`priceLines`). The sale or upside trigger
an owner's edit moves is mirrored onto the open `Position` (the trade's own
sell price). The Activity feed shows the ops the
caller sent — "Entry $183 → $190", "Removed: Sell if below $110" — stored verbatim
on the row's `fieldChanges.triggerOps`.

## Key files

- `lib/agent/triggers/condition/` — the condition shape (`types.ts`), one catalog entry per measure (`catalog.ts`, `measures/*`), the variables (`variables.ts`), the rules that read the catalog (`rules.ts`), the check (`read.ts`), the words (`describe.ts`), the form's checks (`check.ts`), what the save accepts (`valid.ts`), what a fire names (`facts.ts`, server-only) and comparing stored conditions (`stored.ts`)
- `lib/agent/triggers/ops.ts` — the per-trigger write path (`applyTriggerOps` + `checkLadder`) every editor goes through once a thesis exists (§8)
- `lib/agent/triggers/save.ts` — `saveTriggers`, the one write of a stock's trigger list once it exists (§8)
- `lib/agent/triggers/types.ts` — the `Trigger` type
- `lib/agent/triggers/stop-watching.ts` — a STOP_WATCHING fire on a watch: the thesis retires as DROPPED
- `lib/agent/triggers/schema.ts` — the one Zod gate, and the condition a model writes (the measures listed from the catalog)
- `lib/agent/triggers/evaluate.ts` — `shouldFire`: the condition, a stale quote, fired since a false close
- `lib/agent/triggers/defaults.ts` — `mergeTriggers` + `accountStandingRules()` (the account's add prompts)
- `lib/inngest/functions/trigger-evaluator.ts` — the cron and close passes, one catch per trigger
- `lib/agent/triggers/check-read.ts` — `readStocks`: what the check reads for each stock, the one read of what is true now (place_trade, edit_triggers and the stock table read it too)
- `lib/agent/triggers/fire-mode.ts` — on fire: the three modes, their defaults, where a fire goes (`waitsForMorning`, `doItTrade`), the words
- `lib/agent/triggers/do-it.ts` — the trade tool call an Auto trigger makes
- `lib/agent/triggers/filled.ts` — a trigger whose trim or add filled comes off the stock
- `lib/inngest/functions/tactical-run.ts` — consumer (the agent, or an Auto trade)
- `lib/actions/thesis-edit.ts` — add / edit / delete / fire-mode write paths
- `components/agent/sheets/ThesisTriggersSection.tsx` — the trigger UI
