# One playbook per stock: why our watches watch strong stocks run (Dec 9, 2026)

Read-only work. Nothing was built and no paid AI run was made. The production database was read inside `BEGIN READ ONLY`. Prices are Alpaca's daily bars through the Dec 8 close. The replays are free: the app's own trigger engine (`replayMarket`, `lib/market-replay/engine.ts`) on daily bars, with no model.

**The owner's rule, which everything here follows:** "No made-up concepts, no made-up fields, no rigid rules. A playbook is its words (what it's for) and its triggers (what it is looking for), nothing else. No kinds of playbook. No code that decides which playbook a stock may use or which actions a playbook may carry. Only hard stops: the owner's settings and what is impossible."

## In short

- **The problem is the one lens, not a missing pullback.** Since Sep 1 we had 63 watch periods on 61 theses. 20 of them watched their stock rise 15% or more. In the free replay, the watch's own playbook would have bought 3 of the 20 (live, none was bought). In 4 more, another playbook already on the same analyst's list would have fired a buy that made money (PANW, DOCU, ZS, LUXE). In 3 more, only another analyst's playbook would have (BBIO, CRWD, AXGN). EXEL was caught only by a playbook no analyst has. The other 9 are biotech event names and stocks that rose and then fell.
- **Nothing in the runs asks "which of my playbooks fits this stock now?"** A run on a watch gets the stock's own playbook in full. The others come as an index of names, and before #1384 (Dec 8) they did not come at all. Its instructions keep it on the playbook it has: the morning run moves a left-behind buy "to its playbook's chart line", the buy-fired skill says "it ran too far for a floor: buy a pullback", and the drift playbook's own clock says "re-writes the stock on the pullback playbook". Moving a stock was the Writer's job, and the Writer picks once. In three months, one run moved one watch onto another playbook (CPA, Dec 7).
- **The fix is training and context, no new tool or field.** `edit_triggers` already moves a stock (`setup_id`), and #1391 already makes the move the run's own job. What is still missing is three sentences and two pieces of context, listed in §3.
- **A caution from the data.** Taking whichever playbook's buy fires first does not make money: −0.8% average over all 63 watches, against +0.3% for the one playbook. The gain comes from reading the stock and naming the setup it is forming. That is a judgment, and it is why the fix is in the instructions and the context, not in code.
- **Secondary: one strategy no analyst has, a leader riding its 20-day average. Written out, but not recommended yet.** On our own 63 watches it made 33 buys: an average of +2.8%, a median of +2.1%, 58% winners, while the S&P lost 1.7% on the same days. It caught 10 of the 20 stocks that ran. On the whole market (3,009 stocks, June 2025 to December 2026) it trails the S&P: +1.2% against +1.6% on the same days, with a median of −3.6% and 22% winners. Our existing 50-day pullback looks the same there (+0.9% against +1.4%, 23% winners). The edge on our watches is the analysts' choice of stocks, not the chart pattern. By the owner's bar, "a playbook whose buys mostly lose doesn't go in", it waits.

---

## 1. What a run on a watched stock is given and told

What each run was really sent comes from its stored request (`RunMessage` role `request`), checked against the code on `main` at `c63b8cb12`.

| Run | The stock's own playbook | The analyst's other playbooks | What the chart is doing now | What it is told about the playbook |
|---|---|---|---|---|
| **Morning run** (`morning-run.ts`) | Not in full. The book table names it on each row. | `playbook_index`: each one's name and "about", and any one in full through `read_knowledge_library`. Before #1384 it got only the rules (`playbook_rules`, the PEAD Specialist's request, Dec 7). | One row per stock: price, day, volume, the buy and how far it is, since the watch, 5-day, vs S&P 1 and 3 months, vs 50-day, off the 52-week high. No 20-day, no base, flag, gap or report-day lines. | Step 2: "One leading the S&P whose buy the price has left far behind gets its buy moved to **its playbook's** chart line, a buy now on **its playbook**, or a pass… The other lines are quiet stocks, not today's work." |
| **Trigger run** (a Review, news, a buy) (`trigger-run.ts`) | In full (`the_playbook`). | `playbook_index` since #1384. The Dec 3 PANW and Dec 8 LUXE requests had **none**. | One `chart` line: 20, 50 and 200-day, RSI, 20-day range, 52-week high, ATR, vs S&P, 5 and 20-day. The base, flag, swing and gap lines the other playbooks' buys are priced from are only in `get_stock_data`, which nothing tells it to read for that. | `what-holds.md`: "A stock that has become another kind of stock than its playbook manages **goes to the Writer**." `review.md`: "Another playbook fits: **send it to the Writer**." `news.md`: "Ended what the playbook waited for: **send it to the Writer**." `buy-fired.md`: "It ran too far for a floor: **buy a pullback at a chart level**." |
| **The Writer** (`writer.ts`) | It chooses one. | `playbooks`, in full. | `stock_data`, the full chart block. | "Choose its playbook the way a trader files a stock under a setup: by what the stock is doing now." It is right, but it runs once per thesis, plus refreshes. |

Words inside the playbooks that keep a stock where it is:
- Drift (`PEAD`), its 7-day clock: "The first one after day 3 re-writes the stock **on the pullback playbook** or lets it go." It names one destination, when a drift that keeps running is a flag or a breakout.
- Pullback (`MA_PULLBACK`), its buy's reason: "the 20-day for a leader that never comes back to its 50-day". The trigger reads only the 50-day, so the words promise a buy the trigger never makes.

**What the runs actually wrote.** Of 828 notes on the 63 watches, 151 (18%) say the stock is still waiting, extended, or that the run is not chasing it. The rate was the same on the stocks that ran (64 of 302) as on the rest. In real requests:
- **PANW, Dec 3**, a trigger run after an 8% day to a new high, 27% up in 5 days. It was given only the drift playbook, with a buy at $350.52, 22.8% under the price, left there by an earlier run. It wrote "still watching rather than chasing it." The stock ended 37% above where the watch restarted.
- **AXGN, Nov 23 and Dec 2**: "still watching rather than buying because the stock has not pulled back enough." It never came within 24% of its 50-day.
- **EXEL**, on the pullback playbook (not on its analyst's list), had 12 of 28 notes saying "extended, wait". It rode its 20-day from $58 to $72.
- **MA**: "keeping it on watch rather than chasing it", three times, while it rose 19%.

**Moves between playbooks since Sep 1**, from `fieldChanges.setupId` in Activity: four in all. One was a run on a watch (CPA, the morning run, Dec 7, pullback to breakout). One was the Writer (CSCO), and two were on MU, a holding.

**Several strategies on one holding.** A stock stores one playbook (`Thesis.setupId`), and a run may add any trigger of its own with its reason. What stops "add if this, sell if that, hold longer otherwise" today is the one-per-slot rule (`PLAYBOOKS.md` §8 #1, already the owner's call). No new field is needed for it.

## 2. In the data: which playbook would have caught each stock that ran

**Method.** For each of the 63 watch periods (the stock's watch from its start, or Sep 1, to its end or Dec 8), every catalog playbook was replayed alone through the app's trigger engine. A buy could fire only while the stock was watched. The buy was held under that playbook's floor and sale triggers, plus the account's and the analyst's rules and Stop when buying, as the account runs them, then marked at the Dec 8 close. Not modelled: what an agent decides when a buy fires, and the pre-event playbook's window, since the replay has no event dates. A "buy" here means the playbook's buy trigger fired.

**All 63 watches** (a buy is counted each time one fires; the S&P is over the same days):

| Playbook | Buys | Stocks | Avg | Median | Winners | Worst | S&P same days |
|---|---|---|---|---|---|---|---|
| The watch's own playbook, as built | 19 | 11 | +0.3% | +2.7% | 53% | −28.3% | −1.9% |
| The first buy of any playbook on its analyst's list | 32 | 28 | −0.8% | −2.4% | 38% | −28.3% | −1.1% |
| The first buy of any playbook in the catalog | 60 | 53 | −1.2% | −3.2% | 32% | −31.5% | −1.2% |
| Base breakout | 7 | 6 | **+6.6%** | +12.3% | 57% | −8.0% | −5.6% |
| Pullback to a rising average (50-day) | 48 | 28 | +1.2% | −2.3% | 40% | −7.9% | −1.5% |
| Compounder accumulation | 43 | 25 | −0.9% | −4.4% | 40% | −28.3% | −2.0% |
| Leader after a sector sell-off | 31 | 24 | −0.5% | −0.3% | 42% | −28.4% | −1.9% |
| Episodic pivot | 58 | 36 | −1.7% | −4.8% | 34% | −31.5% | −0.7% |
| Momentum flag | 18 | 13 | −3.8% | −2.8% | 17% | −31.6% | −1.7% |
| *New:* leader riding its 20-day (§4) | 33 | 20 | **+2.8%** | +2.1% | 58% | −26.8% | −1.7% |

How to read it:
- Monday's replay found +1.6% for "every playbook of its own analyst". The same idea on this sample gives −0.8%, because the first trigger to fire is often a gap buy or a pullback buy that fails within a day (CRWD Sep 1, PANW Nov 20, ZS Nov 19, each −5 to −8%). Moving a stock onto whichever buy fires first is not the fix.
- The episodic pivot fires far more often here than it would live: the replay skips its "what qualifies" (an 8% gap on 3× volume with real news), which a run reads.

**Per stock that ran 15% or more.** Each row is the first buy of each playbook that fired, its return to Dec 8 (or its sale), and the S&P over the same days. ★ means the playbook is on the stock's own analyst's list.

| Stock · analyst · its playbook | Best rise / to Dec 8 | Playbooks that would have caught it | Caught by its own analyst's list? |
|---|---|---|---|
| **PANW** · PEAD Specialist · Drift | +37% / +37% | ★Episodic pivot Nov 27 @ $367 → **+27.4%**; Flag Nov 30 @ $404 → +16.6%. (★Pullback Nov 20 → −5.5%) | **Yes**, the gap buy, a week after the report |
| **DOCU** · PEAD Specialist · Drift | +29% / +29% | 20-day Oct 7 @ $68.90 → +28.8%; Breakout Oct 15 @ $77.52 → +14.6%; ★Pullback Nov 20 @ $75.81 → +16.4% | **Yes**, late (Nov 20); earlier only by the breakout (Tech Leaders') or the 20-day (no one's) |
| **NDAQ** · Secular Compounder · Pullback (not on its list) | +25% / +25% | ★Compounder Sep 28 @ $93.23 → **+20.4%**; Breakout Oct 22 @ $103.30 → +12.3% | **Yes**: it was filed on a playbook its analyst doesn't have |
| **ZS** · PEAD Specialist · none | +25% / +55% | ★Episodic pivot Nov 30 @ $247.90 → **+17.4%** | **Yes** |
| **CPA** · Mergers (off) · Pullback | +15% / +11% | ★Pullback Nov 18 @ $135.79 → +10.2% | Yes, its own playbook |
| **LUXE** · PEAD Specialist · Pullback | +26% / +9% | ★Episodic pivot Sep 18 @ $9.57 → +5.5% | Yes, small |
| **MA** · Secular Compounder · Pullback (not on its list) | +19% / +19% | Pullback Oct 7 @ $572 → +11.7%; 20-day Nov 20 → +7.1% | Only by its own playbook, which isn't on its analyst's list |
| **BBIO** · Catalyst Event PM · Pre-event | +39% / +35% | Breakout Oct 30 @ $74.95 → +18.1%; Flag Oct 29 → +17.9% | No: only Tech Leaders' playbooks (the pre-event buy isn't modelled) |
| **EXEL** · Catalyst Event PM · Pullback (not on its list) | +25% / +18% | 20-day Oct 2 @ $58.52 → **+17.3%** | **No one's** |
| **AXGN** · Catalyst Event PM · Pullback (not on its list) | +16% / +16% | 20-day Nov 23 @ $56.92 → +12.9%; Sector sell-off Nov 17 → +16.0% | **No one's** (or Tech Leaders') |
| **CRWD** · PEAD Specialist · none | +30% / +20% | 20-day Sep 3 @ $208 → +10 to +22% by how it sells; Compounder Sep 2 → +9.8%. (★Gap −8.0%, ★Pullback −6.6%) | **No**: its own analyst's buys both lost |
| **HPE** · PEAD Specialist · none | +25% / −20% | 20-day Sep 9 → +3 to +11%, sold before the fall; ★Gap −3.3% | Not a miss: it fell 32% after |
| **HROW** · Catalyst Event PM · none | +25% / +21% | Only the gap, −5.6% | Nothing fits: straight up, no pause |
| **PRAX, SRRK, APMD, COGT, MLTX, IBRX, SMMT** · Catalyst Event PM | +15% to +37% | The pre-event playbook (not modelled). PRAX's live buy fired on Nov 24 and the card went unanswered (Dec 8 review). Others: gap or flag buys, mostly losers; COGT and IBRX fell 10% and 41% | The event track, not this question |

**Counts over the 20 that ran:**
- Caught by the watch's own playbook: 3 (NDAQ, MA, CPA, in the replay; live, none of the three was bought). NDAQ and MA were filed on the pullback, which isn't on the Secular Compounder's list; NDAQ's analyst's own compounder buy would also have caught it (+20.4%).
- Caught with a gain by another playbook on the same analyst's list: 4 more (PANW, DOCU, ZS, LUXE). **This is the one-lens problem.**
- Caught only by another analyst's playbook: 3 (BBIO by Tech Leaders' breakout or flag, CRWD by the Secular Compounder's compounder, AXGN by Tech Leaders' sector sell-off). The breakout also catches DOCU three weeks before its own analyst's pullback does.
- Caught only by a strategy no analyst has, the 20-day: 1 (EXEL). The 20-day also catches AXGN, CRWD and DOCU earlier than anything else.
- The biotech event names (7) and HPE and HROW: not this problem.

## 3. The fix, in layers

#1391 (merged Dec 9) did the first half. It deletes `watching.md`, and `what-holds.md`, `review.md` and `news.md` say "move it onto the playbook from your list that fits it now" instead of "send it to the Writer". Build on it; the items below are what is still missing after it.

### Training: one sentence each, the same for every stock and playbook

1. **`morning-run.md`, step 2 (your watches).** Today: "…gets its buy moved to its playbook's chart line, a buy now on its playbook, or a pass… The other lines are quiet stocks, not today's work." Change to: "Read each watch as it trades today, not through the playbook it was filed under: which of your playbooks fits what it is doing now? One that has left its buy behind is usually forming another setup (a base, a flag, a gap that held). Move it onto the playbook that fits, or pass with the reason. A quiet stock is one doing nothing new." Score the morning-run cases whose request changes.
2. **`skills/buy-fired.md`, a stock we watch.** Today: "It ran too far for a floor: buy a pullback at a chart level." Change to: "It ran too far for a floor: read what it is doing now, and move it onto the playbook from your list that fits (a base, a flag, a gap that held); a pullback is one of them, not the default." Score the buy-fired cases.
3. **`skills/review.md` and `skills/news.md`, a stock we watch** (after #1391). Add, before the buy: "Read the stock as it trades today before its playbook: which of your playbooks' buys is it closest to now?" This replaces nothing #1391 wrote; it puts the question first. Score the review and news cases.
4. **The playbooks' own words** (training, in the playbook). Drift's clock reason: "…re-writes the stock on the pullback playbook or lets it go" becomes "moves it onto the playbook from your list that fits what it is doing now, or lets it go". Pullback's buy reason: drop "the 20-day for a leader that never comes back to its 50-day" (its trigger reads only the 50-day; §4 is where the 20-day lives). Check against #1387, which rewrites every playbook's words.

### Context: what the run must see

5. **The trigger run gets the analyst's playbooks in full (`playbooks`), not the index (`playbook_index`).** A run that is asked to choose needs each playbook's "what qualifies" and its buy, and the index has only the name and the paragraph. The `playbooks` loader exists and says it is "for the runs that choose among them"; the trigger run now chooses. Size: 3 to 5 playbooks, about 2.5k characters each. One tick on `trigger-run.ts`'s record; check `prompt-size.test.ts`.
6. **The trigger run gets the chart lines the other playbooks' buys are priced from** (Base and pivot, Range, Swings, Gaps, Report day), not only the one-line `chart`. They exist as `stock_data`, which the Writer and After the buy already tick. One tick on `trigger-run.ts`.
7. **The morning run keeps the index** (it reads many stocks), and its book row gains one existing number for a watch: where the price is against its 20-day average, beside "vs 50-day". A running leader shows itself on the 20-day long before the 50-day. This is the one row change; it reads `sma20` from the indicator snapshot, which already has it. Any playbook in full is still `read_knowledge_library`.

### What is not needed
- **No new tool.** `edit_triggers` with `setup_id` moves a watch or a holding, re-prices the new playbook's lines from today's chart, and writes one Activity line. Its reply gives the new playbook's rules.
- **No new field, no new rule, no situation.** "A watch that left its buy behind" is already step 2 of the morning run. A situation for it would be code deciding which stocks are re-read.
- **One tool gap, already in #1392:** `edit_triggers` lets a run move a stock onto a playbook off its analyst's list (MA, NDAQ and EXEL sit on playbooks their analysts don't have). #1392 makes the analyst's list bind the tool, and that is the owner's setting applied the same way everywhere.

## 4. Secondary: a strategy no analyst has

**Recommendation: written out below for the owner to see, but not added now.** On our watches it is the best new buy; on the whole market it trails the S&P and most of its buys lose, as the existing 50-day pullback's do. Look at it again once the re-reading in §3 has run for a month: if runs move strong stocks onto the breakout, the flag and the gap, much of what it catches is caught already.

**What it is: a leader riding its 20-day average.** It caught EXEL, which nothing on any list caught, and AXGN, CRWD and DOCU before anything else. It is a strategy of its own, not a change to the pullback, because it is bought, floored and sold differently. Adding the 20-day buy to the pullback playbook (its floor still under the 50-day) did worse: +1.0% average, 43% winners, against +2.8% and 58%.

**Exits tested on the 63 watches** (all with the same two buys):

| Sale | Buys | Avg | Median | Winners | Worst |
|---|---|---|---|---|---|
| Floor + a close under the 50-day on heavy volume, down on the day (**chosen**) | 33 | +2.8% | +2.1% | 58% | −26.8% |
| Floor + 10% off the high since the buy | 42 | +2.0% | −0.4% | 50% | −26.8% |
| Floor + any close under the 20-day | 91 | +0.5% | −0.4% | 38% | −7.1% |
| The 20-day buy alone, sold on a close under the 20-day | 71 | +0.6% | −0.3% | 38% | −4.4% |

Selling on the first close under the 20-day churns: 91 buys, most of them sold within days. The −26.8% is FTNT, a report gap through the floor (Oct 29). Its rules make a buy wait out the 10 trading days before a report.

**Whole-market check** (an approximation in Python, not the app's engine: 3,009 listed stocks, June 2025 to Dec 1 2026, price over $10, $20M a day traded, ahead of the S&P over 3 months, an 8% widest stop):

| Variant (8% widest stop) | Buys | Avg | Median | Winners | S&P same days | Beat the S&P |
|---|---|---|---|---|---|---|
| Both buys, sold under the 50-day on volume (**the one written below**) | 5,669 | +1.2% | −3.6% | 22% | +1.6% | 20% |
| The 20-day buy alone, same sale | 4,941 | +0.5% | −3.4% | 20% | +1.4% | 18% |
| The shallow dip alone, same sale | 4,919 | +1.3% | −3.9% | 22% | +1.4% | 20% |
| Both buys, sold on a close under the 20-day | 11,077 | +0.1% | −1.4% | 32% | +0.5% | 29% |
| Both buys, 10% off the high | 8,571 | −0.5% | −3.2% | 29% | +0.8% | 27% |
| **The existing 50-day pullback, for comparison** | 2,987 | +0.9% | −3.9% | 23% | +1.4% | 20% |

On the whole market, every variant trails the S&P on the same days, and most buys lose: a few big winners carry the average. The existing 50-day pullback looks the same. The worst buys (−87%) are gaps through the floor that the approximation sells at the open. Our analysts' watches did far better with the same triggers (+2.8%, 58% winners), so on these numbers the edge is in the research that picks the stock, not in the pattern.

### The playbook: Leader riding its 20-day average

**Words**
- **name:** Leader riding its 20-day average
- **about:** A leader in a strong uptrend that never comes back to its 50-day: each shallow pause stops near its rising 20-day, or 4% or more under its 20-day high, and turns up. Bought the day it turns up off that pause, with the floor a normal day's move under the 20-day. Held for the run while the 50-day holds; a close under the 50-day on heavy volume on a down day, or the floor, ends it. A trade of weeks to a few months.
- **qualifies:**
  - Above a rising 50-day and above its 200-day average, within 15% of its 52-week high
  - Ahead of the S&P over 3 months
  - Has not closed under its 50-day in the last month: a stock that comes back to its 50-day is the pullback's trade
  - The next report at least 10 trading days away
- **howToRead:**
  - The pause comes on lighter volume than the run before it, and the turn day closes in the upper half of its range
  - A buy more than 5% past the price its buy trigger fired at is a chase
  - A pause that keeps going under the 20-day on rising volume is the run ending: let the 50-day decide
- **rules:**
  - Sized at the analyst's trade size, full or half, the analyst's call on each buy; an add is half
  - A buy waits out the 10 trading days before a report; a holding goes through one only when up at least its risk, else it is sold before it
  - Adds on strength only: the next turn off the 20-day that holds, once the buy is up, never below what we paid
  - As it works, the floor moves up under each pause's low
  - After a sale, it is watched again at its next pause off a rising 20-day, or moved onto the pullback when it comes back to its 50-day
- **expects:** `{ to: { pct: 15 }, by: { tradingDays: 30 } }`. The median winner here held about 40 sessions.

**Triggers.** Each one uses existing measures and chart keys; nothing new is computed.

| When written | Action | Condition (existing measures) | Reason |
|---|---|---|---|
| WATCH | ENTER | all: `move near 2% of sma20` · `price above sma50` · `trend sma50 rising` · `move near 15% of high52` · `move above 1% from prev_close` | The day it turns up off its rising 20-day, in a leader near its high. |
| WATCH | ENTER | all: `move below 4% from high20` · `price above sma50` · `trend sma50 rising` · `move near 15% of high52` · `move above 1% from prev_close` | The day it turns up from a shallow dip, 4% or more under its 20-day high. |
| WATCH | REVIEW (Flag for Review) | `repeat 7` | Is it still riding the 20-day, and which setup is it forming? |
| WATCH | STOP_WATCHING | `price below sma50, on the close` | Back under the 50-day: the run is over. If the 50-day holds, it is the pullback's trade. |
| PROPOSAL | EXIT (the floor) | `price below {sellPrice}`, floor `{ line: { atrUnderBuyAverage: true }, closestAtr: 1 }` | A normal day's move (1 ATR) under the 20-day, or under the buy if that is lower; never wider than the analyst's widest stop. |
| FILL | EXIT | all: `price below sma50, on the close` · `volume 1.5×` · `move below 1% from prev_close` | A close under the 50-day on heavy volume on a down day: the run is over. |
| FILL | REVIEW | `from_date after 10 trading days from the buy` | Ten sessions with no new high: is it still a leader? |

The first ENTER names `sma20` first, so `buyAverageOf` puts the floor under the 20-day.

**Missing chart number.** Traders ride the 10-day or the 21-day exponential average. The app computes neither (`PRICE_VARIABLES`: 20, 50, 150 and 200-day simple averages). The 20-day simple average is used here. Whether a 10-day would do better is untested.

**Which analyst would get it, if the owner adds it later** (the playbook list is the owner's setting):
- **Tech Leaders:** yes. Its strategy says "the pullback to a rising average for a leader I missed"; a leader's pullback is to its 20-day.
- **PEAD Specialist:** yes. Its strategy says "On the pullback when I missed a drift's first days"; a drift's pauses are on the 20-day (DOCU, CRWD).
- **Secular Compounder:** the owner's call. Its watches did well on it (V +18.7%, ABBV +10.8%, NDAQ +10.5%, TRV +9.7%, MA +7.1%), but so did its losers (FTNT −26.8%, CRWD −10%). Its strategy says "When it buys: on the compounder playbook", so a yes needs that sentence changed too. Adding the 20-day buy to the compounder's own triggers did not help: 0.0% against −0.9%.
- **Catalyst Event PM:** no. EXEL, AXGN and HROW are not its trade (no dated decision).

## 5. Each analyst's list against its strategy, and the book

| Analyst | Its list | What its strategy hunts that the list can't buy |
|---|---|---|
| Tech Leaders | Breakout, Flag, Gap, Pullback, Sector sell-off | A leader that never comes back to its 50-day (the 20-day, §4) |
| PEAD Specialist | Drift, Gap, Pullback | A drift that keeps running after its first days: a base or flag after the report (DOCU), and a drift's 20-day pause |
| Secular Compounder | Compounder | A compounder trending without a 50-day test. And 5 of its watches sit on playbooks it doesn't have: MA, NDAQ and ABBV on the pullback, AAPL, GD and TRV on the breakout |
| Catalyst Event PM | Pre-event | Matches its strategy. But 3 of its watches are not its trade: EXEL, AXGN (on the pullback, off its list) and HROW (none) |
| Mergers and Index Events (off) | Pre-event, Pullback | Its strategy is merger and index events, which a pre-event run-up doesn't trade, and it "never chases post-announcement". No playbook fits it today |

**The book on Dec 8:** 6 holdings, about $63k. Information Technology is 57% (MU alone 33%), Utilities 19% (CEG) and Industrials 11% (GEV): one AI and power bet. There are no holdings in Health Care, Financials, Consumer, Communication Services, Energy, Materials or Real Estate. By style: no drift, gap or event trade is held; everything is a trend leader or a compounder.

**Who could fill it:**
- The Secular Compounder's Financials and Health Care watches (MA, NDAQ, V, ICE, TRV, LLY, ABBV) have waited since September for a 50-day test. Four of them ran 10–25% on the 20-day.
- The PEAD Specialist covers every sector.
- Health Care growth leaders with no dated event (EXEL, AXGN, HROW) have no analyst whose strategy is theirs today. That is a new seat, the owner's call; `propose_move` can hand a watch to an analyst that fits.

## What was not checked
- What an agent would have decided when a buy fired. The replay takes every fire, and real runs read the news and what qualifies.
- The pre-event playbook: the replay has no event dates.
- Scoring of the training and context changes in §3: none is built. They are scored once per set (`docs/PRINCIPLES.md` §7) when built.
- Small samples: 63 watches, 20 that ran. The whole-market check in §4 is the larger test, and it is an approximation.
