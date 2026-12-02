# The expert review: ledger

The running record of the review in `docs/PRINCIPLES.md` §8. One lead session (`/expert-review`) runs it. For each unit, one at a time, the lead starts a fresh session (`/expert-review-unit <unit>`) that reviews the unit in the details, taking both perspectives (§1).

**How to use this file**
- Every session reads it whole before starting. "Changed shared things" says what earlier units changed that a later unit may quote.
- Only the lead edits it. When a unit finishes, the lead updates the unit's row (status, PR), adds anything later units must know to "Changed shared things", and marks the next unit **Next**.
- A unit that finds something wrong outside its own scope reports it to the lead, who writes one line under "Structure questions" or "Found, not yet assigned". Nobody fixes it outside its unit.
- Status values: **Next**, Building, In review (PR open), Done, Deleted.
- **Since Nov 20 each unit has two steps** (§8): a proposal page of before → after changes, resting on how traders in that style work, then, after the owner's yes, one PR with the changes he kept. Our book is small and was paused mid-rebuild, so its counts never make the case for a change. The owner picks the order; the current one is "The run order" below.
- **Every part gets the same review and its own verdict** (PRINCIPLES §8; the owner, Dec 2). The Depth column is unit 0's usage counts (`docs/plans/EXPERT_REVIEW_USAGE.md`): evidence, never how deep a review goes. A part nothing used is asked why. One session may take two small parts, as long as each gets the full review and a verdict of its own.
- **What the reviews show beyond their own part** is in `docs/plans/EXPERT_REVIEW_FINDINGS.md`.

## The run order (Dec 2)

Units run in this order, not by their numbers. An analyst is reviewed beside the playbooks it uses, so each step is read together on one page or in back-to-back units.

1. **1.0i, the MU test: who owns emerging tech leaders.** Needs the market replay's MU and NVDA output. **Next.**
2. **1.0a, the Secular Compounder.** Its page is out (Dec 2); it is built after 1.0i decides where MU, NVDA, CEG, GEV and PLTR live.
3. **The event desk:** 1.0b Catalyst Event PM, 1.0d Mergers and Index Events, 1.8 the pre-catalyst playbook.
4. **The earnings desk:** 1.0c PEAD Specialist, 1.6 the drift after earnings, 1.7 the episodic pivot.
5. **The leaders desk:** 1.0e Quality Leaders, 1.9d sector rotation, 1.9e near the 52-week high (with whatever 1.0i decides).
6. **The shared playbooks:** 1.3 base breakout (1.4 pullback is done).
7. **The rest of layer 1:** 1.9a, 1.9b, 1.9c and 1.9f, the playbooks no analyst uses; 1.0f and 1.0g, the paused analysts; 1.0h, the builder; 1.10, the book and the market; 1.2, the measures.
8. **Layers 2–5,** in their order.

---

## Unit 0: usage, before anything else

| Unit | What | Status | PR |
|---|---|---|---|
| 0 | Count what production used over the last 30 days: calls per tool, how often each context item is sent and its size, how often each situation and each playbook occurs, and how often each trigger rule fires. Then sort every part below into: delete, bulk, or its own unit. No model calls; counts come from the database and market data. The counts are in `docs/plans/EXPERT_REVIEW_USAGE.md`; the sorting is carried into the Depth column below. | In review | [#1070](https://github.com/dave-sucks/hindsight/pull/1070) |

---

## Layer 1: the rulebook, or what we trade on

| Unit | What | Depth | Status | PR |
|---|---|---|---|---|
| 1.0a | Analyst: Secular Compounder. Its text is 5,188 characters; "scale in over 3–6 months" and "I add on weakness" contradict the compounder playbook's one add, on strength. The four sell-line edits from 1.5 wait for the owner's yes. Playbooks: compounder, base breakout, pullback | own: sent first on every run for it | | |
| 1.0b | Analyst: Catalyst Event PM. 3,041 characters; "exit 30 days past the catalyst date" contradicts the pre-catalyst playbook's sale 7 days before the event. Playbooks: pre-catalyst, base breakout, pullback | own | | |
| 1.0c | Analyst: PEAD Specialist. 2,057 characters, with its own entry ("1–3 days after the print") and exit ("a reversal candle with volume"). Playbooks: drift after earnings, episodic pivot, pullback | own | | |
| 1.0d | Analyst: Mergers and Index Events. 918 characters. Playbooks: pre-catalyst, base breakout, pullback | own | | |
| 1.0e | Analyst: Quality Leaders. 768 characters. Playbooks: sector rotation, near the 52-week high, pullback | own | | |
| 1.0f | Analyst: Momentum Breakout (paused, no playbooks, 1,400 characters): keep, rebuild or delete | own | | |
| 1.0g | Analyst: EV Catalyst Event Trader (paused, no playbooks, 1,103 characters): keep, rebuild or delete | own | | |
| 1.0h | The builder's seven parts (`lib/agent/modes.ts`), which write every new analyst's text | own | | |
| 1.0i | **The MU test: who owns emerging tech leaders.** The owner (Dec 2): buying emerging industry leaders in tech has to be part of what the firm does, and MU is why he built the app. Would any analyst and playbook have bought MU and NVDA, and sold them well, at three moments: early (2023, the memory cycle turning on AI demand), mid-run (April–July 2026) and today's dip after the AI selloff? One analyst with several playbooks, or several? Which existing playbooks cover each moment (base breakout, near the 52-week high, pullback, estimate revisions, sector rotation), and which is missing (a leader's reset after a sector washout)? Why did we see MU in about 65 theses and NVDA in about 85 from March to July 2026, retiring each, and hold MU only from Oct 15 on the compounder playbook (which it fails) and NVDA from Aug 30 under PEAD Specialist with no playbook? Read with Quality Leaders (1.0e) and Momentum Breakout (1.0f), the candidate seats. Evidence: the market replay's MU and NVDA timelines, judged against every peer the same rules would have bought. | own: the book's largest holdings | **Next** | |
| 1.1 | The rules for everything: the account's and each analyst's standing rules. Earnings (set), a big day on volume (not set; first count how often 5%, 7% and 10% moves on 2× volume happened on the book in 12 weeks, leaving out report days, then choose per analyst), and news that wakes a look. Also the stocks with no playbook (9 of 17 positions in 12 weeks; the owner, Nov 19): their rules are these rules, and should a stock be bought with no playbook at all? Also the trail's fire mode, since 80 of 91 sale proposals expired. | own: the account's 6% trail fired 98 times on 10 holdings; the filing and report rules 27 times | In review | [#1073](https://github.com/dave-sucks/hindsight/pull/1073) |
| 1.2 | The measures a rule can use (`lib/agent/triggers/condition/measures/`): are the measures traders actually use there (volume against normal, gap, distance from the 52-week high, relative strength, an average's slope), named the way traders say them? | own: no stored trigger uses `rsi`, `strength`, `gap` or `insiders` (keep-or-delete questions, not deletions on usage alone). From 1.1: a trail measured in the stock's own average true range, and volume read against the same time of day (today it is volume so far over 20 whole days, so a 2× test reads low until late in the session). | Paused (Nov 20: the owner took 1.5 first) | |
| 1.3 | Playbook: Base breakout | own, short: 3 picks, 1 trade in 12 weeks | | |
| 1.4 | Playbook: Pullback to a rising average (MA_PULLBACK) | own: the Writer's first choice (34 in 30 days) | Proposal page out (Dec 1): who belongs, the buy, "Confirm a buy by", the floor; the owner deciding | |
| 1.5 | Playbook: Compounder accumulation. Also: is a 200-day break the right end of a compounder watch, and the account's 6% trail against the compounder analyst's "down 15% from its high, a question, not a sale" (both below) | own: 4 of 7 holdings | In review, the lead's fixes checked. Before scoring (§7): the owner's call on the who-belongs test (five years of return on capital, cash flow and gross margin), the widest sale on every stock on the playbook, the strategy-text sentence on selling when a line fires, and a rebase | [#1091](https://github.com/dave-sucks/hindsight/pull/1091) |
| 1.6 | Playbook: Drift after earnings (PEAD) | own: 8 picks, 1 trade | | |
| 1.7 | Playbook: Episodic pivot | own: 1 pick, no trade | | |
| 1.8 | Playbook: Before an event (PRE_CATALYST) | own: 24 picks, 4 trades closed in 12 weeks | | |
| 1.9a | Playbook: Momentum-leader flag | own: no pick, no stock, no position in 12 weeks; on no live analyst | | |
| 1.9b | Playbook: Insider cluster buying | own: the same; on no live analyst | | |
| 1.9c | Playbook: Estimate-revision momentum | own: the same; on no live analyst | | |
| 1.9d | Playbook: Sector and theme rotation | own: the same; on Quality Leaders | | |
| 1.9e | Playbook: Near the 52-week high (`RS_52W_HIGH`) | own: the same; on Quality Leaders | | |
| 1.9f | Playbook: Oversold bounce in an uptrend (`RSI2_BOUNCE`) | own: the same; on no live analyst | | |
| 1.10 | The book and the market: position count, size in one stock and one sector, cash, and what the market is doing (sizing in `lib/agent/position-sizing.ts`, the Portfolio Manager) | own: every buy | | |

For each playbook unit, review all of it: what the watch waits for, the buy, the add, the trim, the floor, the sale rules, the review clock, the stop-watching line, and its sizing, against how traders in that style do it, with counts on the book.

## Layer 2: the screen, or what we look at

| Unit | What | Depth | Status | PR |
|---|---|---|---|---|
| 2.1 | The watchlist row: the columns a trader pins (as on Robinhood Legend or thinkorswim), their names, units, format and order, and how a quiet stock is sorted | own: `the_book` 119 sends at 14.5k characters, `get_theses` 92 calls | | |
| 2.2 | The holding row: what we paid, the gain, the share of the account, days held, distance to the floor | own: the same reads; every sale decision starts from it | | |
| 2.3 | The market block: the market numbers, the morning digest, and what the market is doing | own: `market_numbers` 346 sends, the two digests 217 | | |
| 2.4 | One stock in full (`get_stock_data` and the stock's data block) | own: `the_stock` 229 sends at 12.5k, `get_stock_data` 382 calls | | |
| 2.5 | The rest of the context catalog (`lib/agent/context/`, 19 items): merge to about 10 (roadmap E.13) | own, each item: 11 items, each small or rare | | |

## Layer 3: reactions

| Unit | What | Depth | Status | PR |
|---|---|---|---|---|
| 3.1 | How a skill is written and attached (the design is the owner's first: roadmap E.8) | own | | |
| 3.2 | A trigger written in advance fired: a sale or trim, a buy, an add (today `PROTECTIVE_SALE`, `BUY_ARRIVES`, `ADD_OR_WINNER`) | own: 109 trigger runs in 30 days (86 sales, 14 buys, 9 adds) | | |
| 3.3 | Something happened: a report, a filing, news or an unusual day | own: the filing and report rules fired 27 times; news and a big day have no rule yet (1.1) | | |
| 3.4 | Time to look again (today `REVIEW_DUE`) | own: 109 rows, 16 runs | | |
| 3.5 | What code finds with no trigger: a floor to fix, just sold, promoted to live | own, each: 1, 2 and 0 rows. Promoted stays, since two analysts are still on paper. | | |

Layer 3 follows the owner's Nov 19 design (roadmap E.8): three kinds of situation, one short skill each, with a holding part and a watch part. "A note to answer" is deleted in that design, so it has no unit. The nine skills shipped Nov 19 (#1074, `lib/agent/engine/skills/`), so the units review those files.

## Layer 4: actions

| Unit | What | Depth | Status | PR |
|---|---|---|---|---|
| 4.1 | The trade tools: `place_trade`, `add`, `sell` | own: 49 sales, 12 buys, 3 adds | | |
| 4.2 | `edit_triggers` | own: about 200 trigger edits | | |
| 4.3 | The note and status tools: `write_note`, `set_conviction`, `set_catalyst_date`, `stop_watching`, `watch_again`, `pass_on_stock`, `watch_stock` | own for `write_note` (about 215 calls); the other six each their own | | |
| 4.4 | The read tools (roadmap E.10): each kept or deleted on its own review | own, each; asked why for the unused: the five registered tools on no list, `read_database`, `manage_position` (file and test), and `list_runs`, `read_run`, `read_accuracy_reports`, `read_trade_results` off the chat's list | | |
| 4.5 | The bookkeeping tools: `complete_run`, `record_run_summary`, `submit_thesis`, `dispatch_thesis_research`, `wait_for_thesis_refresh` (added by the owner, Nov 19) | own: `complete_run` 232 calls, 21 refusals; `submit_thesis` 122 | | |

## Layer 5: jobs

| Unit | What | Depth | Status | PR |
|---|---|---|---|---|
| 5.1 | `rules.md` and `research-rules.md` (shared) | own: `rules.md` rides on seven agents | | |
| 5.1b | Each analyst's strategy text | Moved to 1.0a–1.0h (Dec 2) | | |
| 5.2 | The chat | own: 57 owner messages; the largest instructions (33.9k characters) | | |
| 5.3 | The morning run | own: 50 runs, 573k input tokens a run | | |
| 5.4 | The trigger run | own: 125 runs, the most of any agent | | |
| 5.5 | The Writer and the Holding refresh | own: 64 runs | | |
| 5.6 | After the buy, and the post-trade write-up | own: 1 and 39 runs; every fill | | |
| 5.7 | The Portfolio Manager | own, short: 3 runs | | |
| 5.8 | The Market Reviewer and the evening digest | own, each: 7 and 10 runs, short texts, no tools | | |
| 5.9 | Discovery | own, short: off, 2 runs | | |

---

## Changed shared things

What a finished unit changed that later units quote. Newest first.

- **The owner's standing rules, Nov 23 (applied in production, his decision):** 25 account and analyst rules became 13. Account: a 30-day clock, a look before and after a report, a material filing, a 6% trail that fires only while still up at least 1% from the buy, a look on a day up 8% and a day down 7% with no volume test, and a look on a Market Reviewer high note (all Send to Agent). The 14 stored close-only buys now read during the day; new ones follow when the intraday-buys PR merges, and #1091 must drop its close-only reclaim before it merges. Secular Compounder: a 15% trail with the same condition, in the account trail's slot. Catalyst and Mergers: 10 days before the event and the 8.01 filing. PEAD and Quality Leaders: none. Rules come back one at a time, when a real case calls for one. This replaces the two calls under unit 1.1 below.
- **Unit 1.5 (#1091, open):** the compounder's watch has no price end, each buy needs the stock above its 200-day, the floor sits at most 15% under the buy, and the second half is the first buy's dollars, once, with a cautious market's and a binary event's halving and the largest trade. A stock whose minimum ATR distance is past the 15% cap is refused once. A new Secular Compounder's seed sells on a 15% give-back from the high, in the account trail's slot. The owner's analyst is unchanged. Write-up: `docs/plans/EXPERT_REVIEW_1_5.md`.

- **Unit 1.1 (#1073):** a new account's rules are the reviewed set (`accountSeedTriggers`): the 6% trail off the high (Send to Agent), a look on a big day up and on a big day down (7% from yesterday's close on at least 2× the 20-day average volume, Send to Agent), a look in the 5 days before a report (Flag for Review) and the day after (Send to Agent), the material-filing look and the 7-day clock. The up-7% add is gone from the seed: an add is a playbook's trigger on the stock. The owner's account is unchanged by the PR. A trigger's reason says only what it protects or waits for, never what to do when it fires. That is the fire mode's job or a skill's (3.x). Write-up: `docs/plans/EXPERT_REVIEW_1_1.md`.
- **Unit 1.1, the review's calls on the owner's account,** made in Settings → Triggers and his to refuse: the trail's On fire becomes Auto-sell (approvals stay on, so it is a proposal at the fire with no agent deciding first), and the two big-day looks are added. Replaced by the owner's Nov 23 rules above.
- **Unit 0 (#1070):** `docs/plans/EXPERT_REVIEW_USAGE.md` holds the 30-day counts for every tool, context item, situation, playbook and inherited rule, with each item's size. Quote it for any "how often" before counting again. Most of those 30 days ran on the old build, so any unit that measures a rule's effect counts again from Nov 17 (triggers work like orders) or Nov 19 (the one-job tools). Fire counts before Nov 17 include the old re-fires: 12 to 14 sale fires a day, 1 a day since.

## Structure questions

Moved to `docs/plans/EXPERT_REVIEW_FINDINGS.md` (Dec 2), with everything else the reviews show beyond their own part.

## Found, not yet assigned

Found before the review started, from the watch rewrite of Nov 19. Each belongs to a unit above.

- **1.5, the give-back on holdings already past it (the owner's decision):** all four live compounder holdings are 23–40% off their highs. Changing the 15% review into a sale is a new rule, true at the next check, so it raises four sale proposals at once.
- **1.5, the old stop-watching line:** it dropped FTNT and NOW at the Nov 20 close, and CRWD and WST still carry it.
- **4.2, a stop-watching line used as a review:** BWXT's fires on a 5% down day on 1.5× volume, and its reason says "worth reviewing". Fired, it ends the watch with no run.
- **3.5, a floor to fix:** `UNPROTECTED_GAIN`'s 6-point gap flags every compounder up 8% or more each morning. The gap should be the playbook's.

- **1.8, before an event:** the playbook ends the watch 21 days before the event date, while the Writer wanted a look after the decision (CORT, Nov 19).
- **1.5, compounder accumulation:** "Stop watching if below the 200-day average" was true on BWXT, ETN and NOW. The Writer took it off on BWXT and ETN because the business was strong. Is a 200-day break the right end of a compounder watch?
- **1.2 and 1.5, a rising 50-day that nothing checks:** "Only while the 50-day is rising" is only in the reason text of three playbooks' near-50-day buys (`playbook-templates.ts` lines 54, 73 and 102), and the condition also fires on a falling 50-day. Six Writer runs (NVDA, ETN, BWXT, FTNT, SRRK, PRAX) told the owner such a buy was "dormant" when it would fire. The fix belongs in the condition: a rising or falling setting on the average, so what fires is what the reason says. 1.2 builds the setting, after open PR #1076, which touches the same files. 1.5's page moves the words to "Confirm a buy by" until then. (From the Nov 20 production review.)
- ~~**1.1 and 1.3, price stops written long ago:**~~ Answered by 1.1: MSFT's line was written Nov 13, six days before it fired correctly on the close. A stop-watching line is not re-priced at each review, or it never fires. What MSFT lacked was a playbook (1.1's no-playbook question).
- **4.2 and 5.6, After the buy wrote a true add:** on Nov 19 it put "Add if below $406.88 · only on the close" on PANW at $361, already true when written. The owner removed it. (Found by 1.1.)
- **3.3, something happened:** what to check on a big day (the company's own news or the whole market) belongs in that skill, not in the big-day trigger's reason. (From 1.1.)
- **2.4, one stock in full:** a refresh rewrites the claim but not the research sections. MA's catalysts still listed October's report as upcoming after its Nov 19 refresh.
- **9.3 on the roadmap, a passed buy chased up:** WST's buy was moved up four days in a row after passes.
- **Yardstick (roadmap E.11):** a chat case is scored on its first step only, so a chat that reads a date first and would then write the plan counts as a miss.
