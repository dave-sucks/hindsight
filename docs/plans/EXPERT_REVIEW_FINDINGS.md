# What the reviews show

Each review builds only the fixes inside its own part (`docs/PRINCIPLES.md` §8). Anything bigger it finds goes here: an architecture change, a playbook to create, merge or delete, an analyst to create or change, a new agent or strategy, or a rule outside its part. Nothing is left out for being out of scope or too big.

Each entry says what was found, the evidence, what it would take, who found it, and its status. The lead brings each open entry to the owner, who decides: build it, put it on the Roadmap, or no. A unit adds its entries in its own PR, under the kind that fits.

Status: **Open** (the owner hasn't decided), **Yes** (with where it is built), **Roadmap**, **No**, **Done**.

## Architecture

- **The account's sell rules end a leader's run in days.** On MU and NVDA, 2023 to today, the account's 6% give-back and 6% Stop when buying sold every pick in 1 to 35 sessions: winners at +2% to +28%, losers at −6%. The same picks held on their playbooks' own triggers are still held today: NVDA from early 2023 at +220% to +716%, MU from June 2025 at +588%. The momentum flag, the episodic pivot and the compounder have no sale except the floor. Would take: a sale fit for a leading stock (on its playbook, in the stock's own volatility) and a decision on whether the account's 6% give-back applies to it. Found by the market replay (#1150), Dec 2. **Open:** 1.0i and 1.1.
- **The Writer's facts are put together in a second place.** `run-thesis-writer.ts` assembles them beside the catalog in `lib/agent/context/`. Found by 5.5. **Open:** 2.5.
- **Who may move a holding to another playbook?** Only the owner's chat today, so MU stays on a playbook it fails. Found by 5.5. **Open:** the owner, with 1.0i.
- **A stock holds one buy per typed price, and the chart has 16 keys.** A second buy at the same price silently edits the first, and a run limited to chart keys can't write any other level. Found by 4.2. **Open.**
- **A buy proposal waits on the owner for days.** PANW and PRAX each waited 3 trading days and ran 12–15% past their buy, and were then withdrawn as a chase. No log shows whether the email or push reached him. Found by the watchlist review, 5.4 and 3.2, Dec 2. **Open:** the owner (answer the same day; check the push).

- **A playbook's horizons reach no agent.** The Writer picks a playbook by its words (`writer.md` lines 19–20 send "buy the pullback" here); the horizons a playbook lists are read by code alone. Would take: a decision on whether horizons mean anything to an agent, then the words or the field. Found by 1.4. **Open.**
- **A buy with no playbook.** 9 of the 17 positions opened in 12 weeks had none, and 23 live stocks have none; they get their sell rules only from the analyst and the account. Should `place_trade` refuse one, the chat included, with "send it to the Writer to name one, then buy"? Would take: the owner's answer, since it changes what his chat can do, then unit 4.1 builds the refusal. Found by unit 0 and 1.1. **Open.**
- **A playbook's widest sale applied only on some holding periods** (`maxPctOn`). Found by 1.4 and 1.5. **Done:** #1091 applies it on every horizon.
- **The bookkeeping tools had no unit** (`complete_run`, `submit_thesis`, `record_run_summary`, `dispatch_thesis_research`, `wait_for_thesis_refresh`). Found by unit 0. **Yes:** unit 4.5 (the owner, Nov 19).
- **Sale proposals mostly expired:** 80 of 91 in 30 days. The approval switch and the owner's attention, not an agent's text. Found by unit 0. **Done:** since #1136 a proposal has no deadline.

## Playbooks: create, merge, delete or rethink

- **The rules would have bought NVDA in 2023 and MU in 2025–26; the playbook that did it is on no analyst.** The momentum-leader flag bought NVDA at $19.19 (Jan–May 2023) and MU from June 2025; base breakout and episodic pivot also bought NVDA in 2023. MU's chart buys in 2023 mostly lost. On today's dip nothing buys either stock except the oversold bounce, which lost 6% on MU. Would take: 1.0i deciding which analyst runs these, with 1.9a. Found by the market replay (#1150), Dec 2. **Open:** 1.0i.
- **The compounder never admits MU or NVDA.** MU is cyclical with a loss year in five; NVDA's FY2023 return on capital was 12.2%, under 15%. Finnhub gives 352 of 1,549 stocks no quality numbers, so they fail on missing data, not on the business. Found by the market replay, Dec 2. **Open:** 1.0a and 1.5.
- **No buy for a stock already working.** AXGN ran from $55 to $64 with its lows 8–15% above the 20-day; the pullback buy waits for a touch that a leader seldom gives. A trend trader buys the first orderly dip to the 10- or 20-day, or a short tight base. Found by the watchlist review, Dec 2. **Open:** 1.4 (reopened) and 1.3.
- **The pre-catalyst playbook goes on stocks whose event is months away.** SRRK (event Jun 30, 2027) and APMD can't buy until their window; SRRK broke out anyway. Its weekly review fires about 20 times before the window opens, and a moved event date leaves the window buys off (BBIO). Found by the watchlist review, 5.5 and 5.4. **Open:** 1.8 and 5.5.
- **About 18 of 38 watches have no buy trigger.** The Writer's own save took off LLY's buy that was true that day while its opinion called for a full first position; the Nov 25 backfill left VRT and EME with none. Found by 2.1, 5.5 and the watchlist review. **Open:** 0.2, 5.5, 4.2 (`TRADE_NOW`).

- **Does breaking the setup end the watch?** Every playbook unit asks it on its page, as its own question, never inferred. Found by the lead. **Open, per playbook.**
- **A playbook carries no base rates.** A trader knows a setup's typical hold, how often it works, and its usual win against its usual loss. None is on a playbook. The nightly replay can measure them; whether a playbook shows them is a question for after it runs. Found by the lead, Dec 2. **Open.**
- **Six playbooks had no pick, stock or position in 12 weeks** (momentum flag, insider cluster, estimate revision, sector rotation, near the 52-week high, oversold bounce), and four are on no live analyst. Why: badly written, no analyst that trades them, or no edge? Would take: units 1.9a–1.9f, each with what it would have found on the whole market. Found by unit 0. **Yes:** each is its own unit (the owner, Dec 2).

## Analysts: create or change

- **The Secular Compounder's text overrules the sale skill.** It treats a fired sale as "a prompt to think" and holds unless the business broke. Found by 3.2 and 5.4. **Open:** 1.0a.

- **No seat owns emerging tech leaders.** MU, NVDA, CEG, GEV and PLTR are the book's largest bets. MU is held on the compounder playbook, which it fails; NVDA is held under PEAD Specialist with no playbook. The owner: this trade has to be part of what the firm does. Would take: unit 1.0i (the MU test), with the market replay. Found by 1.0a and the owner, Dec 2. **Yes:** 1.0i, first in the run order.
- **The analysts' strategy texts carry trading mechanics their playbooks own, and some contradict them.** The Secular Compounder's "scale in over 3–6 months" and "I add on weakness" against one add on strength; the Catalyst Event PM's "exit 30 days past the catalyst" against a sale 7 days before the event. The texts run from 768 to 5,188 characters. Would take: units 1.0a–1.0h, against PRINCIPLES §4. Found by 1.5's session and the lead, Dec 2. **Yes:** units 1.0a–1.0h.
- **The account's 6% trail against the Secular Compounder's "down 15% from its high: a question, not a sale".** Found by 1.1. **Done:** the owner's Nov 23 rules put the compounder's 15% trail in the account trail's slot.

## Agents, jobs and strategies to build

- The learning loop (the nightly replay, the weekly look-back, the evening run review, the weekly model check) is on the Task Tracker, Expert Review group. Each review's findings here are what the loop checks later.

## Instructions and rules outside a unit

- **Wall Street's average target is read as a ceiling.** `research-rules.md` makes it a reason to pass, and the add skill asks about it. Found by 3.2 and 5.4. **Open:** 5.1 (the add skill's line goes in 3.2).
- **Advice inside facts.** The market numbers say "breakouts fail most here", and `floor-risk.ts` ends a fact with "Answer it: …". Found by 5.4, 3.2 and 2.1. **Open:** 2.3 and 3.5.
- **Rules for a fired trigger in `trigger-run.md`.** "Anchor to the KPIs, not the price", the trim override and the add's floor belong in the skills. Found by 3.2. **Yes:** 5.4 deletes them and 3.2 carries them, scored together.
- **A cautious market is read as "sit out".** The morning run's regime paragraph took breakouts off the table for 14 of 15 days, and the Portfolio Manager, fired by the S&P's +4.7% day, looked only at holdings. Found by the watchlist review, Dec 2. **Open:** 0.2.
- **Three holdings have no working floor.** On Dec 1 the fired lines on NVDA ($236), MU ($804) and IOT ($42.70) sat above the close; MU is 21.4% of the account. Found by 4.2 and 2.1. **Open:** the owner's call on each.
