# The market replay

A tool for the expert review (`docs/PRINCIPLES.md` §8), not agent context: what a
playbook would have bought on the whole US market over a range of days, and how
each buy ended, from what was known each day. No model is asked anything. The
outputs are in `docs/plans/market-replay/`.

## The case set

55 moments, 2022 to today, where a skilled trader would have bought, held, sold
or stayed away, each with its playbook's expectation and what happened (review
T3): `lib/market-replay/cases.ts`, explained in
[CASE_SET.md](market-replay/CASE_SET.md). Every buy-and-sell review is judged
against it; the nightly replay (T4) runs it.

## What it does

- **The universe, each day:** US common stocks and REITs over a $1B cap and $20M of
  average daily dollar volume (50 sessions), both from the session before.
  Today's listings scaled by the price then; stocks delisted since are missing
  (a survivorship bias in the winners' favour).
- **Who belongs:** the playbook's "Needs" that numbers can decide
  (`lib/market-replay/belongs.ts`, each tied to its line by index and held to the
  setup's text by a test): the Trend Template, the gap and its volume, price over
  the 200-day, the flag's leg, averages, pause and daily range (read from the
  sessions the chart was drawn from, expert review 1.9a), and the compounder's
  filed-statement numbers (`businessQuality`, filed by the day before). Lines
  that are judgment, or need data the replay doesn't hold (a report date), are
  listed as not checked. A stock whose filings give no number for a line (no
  year's return on capital, a year's free cash flow or net income not filed),
  and that fails no line it has numbers for, has "no numbers": it isn't
  watched, and the report counts it apart from the stocks that failed
  (`verdict`, expert review 1.0a-7).
- **The watch:** written the morning a stock belongs, its WATCH triggers priced
  from the chart the way `pricedTemplate` prices them; re-tested and re-priced at
  the playbook's review clock; ended by Stop watching (which keeps it off for the
  clock's days), by failing the test at a review, or by a buy.
- **Each day** is walked as the five-minute check sees it (open, low, high, close,
  then the 16:20 close pass), through the app's own `shouldFire` and
  `conditionHolds`: a trigger fires when it becomes true and not again until a
  close finds it false. Volume conditions read only at the close.
- **A buy** fills where its trigger first held, with the playbook's floor
  (`playbookFloor`), its PROPOSAL and FILL triggers priced at the fill, and the
  inherited rules through `resolveLadder`. Adds, trims and sales are taken where
  their trigger first held.
- **Two runs per playbook:** as the catalog writes it, and as the account runs it
  (its playbook list and numbers, its rules and the signature analyst's, and Stop
  when buying through `autoStopOps`). The account is read inside a read-only
  transaction.
- **Not modelled:** a model's judgment (reviews are counted only), news, earnings
  and filing triggers, portfolio limits and sizing.

## How to run it

```bash
npx tsx --env-file=.env.local scripts/market-replay.ts --playbook MA_PULLBACK --from 2026-09-01 --to 2026-12-01 --account <id> --cache <dir>
```

```bash
npx tsx --env-file=.env.local scripts/market-replay.ts --peers --focus MU,NVDA --playbook all --from 2023-01-03 --to 2026-12-01 --account <id> --cache <dir>
```

Reuse `--cache` and a rerun makes no calls. The first run of a playbook that reads
statements fetches Finnhub's filed annual reports at 46 a minute (the key's limit is
60, shared with the app).

## What to read a run with

- **"As the catalog writes it"** is the playbook's own triggers and nothing
  else. Where a playbook's only sale is its floor (the momentum flag, the
  episodic pivot, the compounder), a pick that never falls back to the floor is
  held to the range's end: the reviews that would decide it are a model's call
  and aren't run. So its sold picks are all losers by construction; read the
  all-picks average and median, not the win rate.
- **"As the account runs it"** adds the owner's rules: on this account, a 6%
  give-back once 1% up (the account's; 15% under the Secular Compounder) and
  Stop when buying at 6%. These sell most picks inside two weeks.
- Survivorship: stocks delisted since are missing, which flatters the long runs.

## Findings: three months on the whole market (2026-09-01 to 2026-12-01)

SPY −3.7% over the range. Full tables, endings, the best ten and every pick:
[MA_PULLBACK](market-replay/2026-09-01_2026-12-01_MA_PULLBACK.md),
[COMPOUNDER_ACCUMULATION](market-replay/2026-09-01_2026-12-01_COMPOUNDER_ACCUMULATION.md).

| Playbook | Run | Picks | Sold ones up | Avg per sold pick | All picks' median |
|---|---|---|---|---|---|
| MA_PULLBACK | catalog | 581 | 13.7% | −3.3% | −3.1% |
| MA_PULLBACK | account | 616 | 29.1% | −1.8% | −2.3% |
| COMPOUNDER_ACCUMULATION | catalog | 151 | 0% (floor is its only sale) | −6.8% | −2.7% |
| COMPOUNDER_ACCUMULATION | account | 168 | 7.7% | −6.1% | −6.0% |

- **The pullback** lost in a falling tape. Its own floor ended 378 of 581 picks
  (average −4.2%); its close under the 50-day on volume ended 97 near flat. As the
  account runs it, Stop when buying at 6% ended 254 (−5.8%) and the 6% give-back
  140 (+6.1%). Taking each day's high before its low changes almost nothing
  (13.6% vs 13.7%), so the result doesn't hang on the order assumed inside a bar.
- **The compounder** bought 151 times; the 66 still held are up 5.5% on average,
  and every one sold was its floor. Most of the best ten were stocks our book
  never saw (CRAI, EXPO, QLYS, BBY, IDXX).
- **Missing statements decide much of the compounder's test.** Of 1,549 stocks
  with Finnhub filings, 352 give no quality numbers at all, 200 have under five
  years, and 432 have no free-cash-flow number for the cash line; 231 have a
  latest year filed without a balance sheet (MU's FY2026 among them). A stock
  with a gap fails the test on the data, not the business. Since expert review
  1.0a-7 the report counts those stocks apart, as "no numbers".

## Findings: the MU and NVDA test (2023-01-03 to 2026-12-01)

Full report: [peers_MU_NVDA](market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md);
every peer pick: [the CSV](market-replay/peers_MU_NVDA_2023-01-03_2026-12-01_picks.csv).
The peers are 194 US chip and AI-hardware stocks by Nasdaq industry, chosen
before any result was read: chips, components, networking and computer equipment,
electrical products, and chip-equipment makers. The industry tags also pull in some
carriers and security-software companies (VZ, T, PANW, FTNT), which were kept
rather than edited after the fact. The floors are $1B and $20M a day. The six
playbooks whose test numbers can decide ran. PEAD and PRE_CATALYST did not: their
test is an event with no data here.

**The moments.** MU: +70.7% in 2023, +143.6% from April to July 2026, −12.2% over
the last 20 sessions. NVDA: +238.9%, +15.1%, −22.5%.

| | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (Nov 3 – Dec 1) |
|---|---|---|---|
| **NVDA**, catalog | Momentum flag bought Jan 23 at $19.19, base breakout May 24 at $30.54, episodic pivot May 30 at $40.60: all still held (+716%, +220%, +286%) | still held from 2023; the pullback bought twice and lost (−6.1%, −3.5%) | not bought; fails the Trend Template every morning |
| **NVDA**, account | the same buys, sold by the 6% give-back or Stop when buying within days: base breakout +27.6% in a week, episodic pivot −6% the next day, momentum flag four picks, +9.2% compounded | the pullback lost twice | not bought |
| **MU**, catalog | the chart playbooks bought and mostly lost: pullback 0 of 4 up, momentum flag −8% twice, base breakout −8% then +4% held to 2025 | momentum flag held from 2025-06-05, +588% to today; the pullback held Aug 2025 to Mar 2026 for +91.4% (half trimmed at +9%) | RSI-2 bought and lost 6% in two days |
| **MU**, account | base breakout +2% then +14.1% (Nov 2023) | momentum flag bought May 5 at $640 (+20.2% in 5 sessions) and May 26 at $896 (+12.4%) | RSI-2 −6% |

- **Early: yes, on the chart.** The breakout, momentum and episodic-pivot buys
  caught NVDA in its first months. The compounder never could: NVDA's lowest year
  of the five (FY2023, 12.2% return on capital) is under the test's 15%, and
  Finnhub has no capex for FY2022–23, so its cash line has no number.
- **The account's rules, not the buys, decide the outcome.** The catalog
  versions held NVDA for four years. As the account runs them, its rules sold
  every NVDA and MU pick within 1 to 35 sessions: the winners for +2% to +28% each
  on the 6% give-back, the losers at −6% on Stop when buying (−17% on one gap). Across
  the peers the same rules turn each playbook into many short trades averaging
  +1% to +2% a sold pick. The catalog versions show the opposite: losers cut at
  the floor, and a few huge winners lifting the all-picks average (+15% to +45%)
  over a negative median.
- **The sale side has no trigger but the floor** in the momentum flag, the
  episodic pivot and the compounder. What sells a winner there is a review, a
  model's call. Two things are left to the playbook units, and the replay can't
  answer either: an expert's trail (a close under the 10- or 20-day) on those
  playbooks, and whether a 6% give-back belongs on a leader.
- **The dip:** no playbook would buy MU or NVDA in the last 20 sessions except
  the RSI-2 bounce, which lost 6% on MU. NVDA is out of its Trend Template.
- **The compounder never admits MU:** it is cyclical, with a FY2023 loss in its
  five years, a −9.7% lowest return and 7% cash conversion. The book's live MU
  position from Oct 15 is on the compounder playbook, a Writer's call that the
  test's own numbers would refuse.

**Our book beside the rules** (`Thesis` and `Position`, read-only):
- MU: 65 theses from 2026-03-18 (58 in March–April), 64 retired: 37 replaced, 18
  invalidated. Paper positions from March 25. Live from May 26 under the PEAD
  Specialist ($943.67, sold Jul 17 at $808.95), again Jul 17 to Oct 14, and from
  Oct 15 under the Secular Compounder. The rules' best MU trade, the momentum
  flag from June 2025, was a year before the book's first thesis.
- NVDA: 93 theses from 2026-03-18 (89 in March–April), 92 retired: 71 replaced.
  Paper from March 18. Live from Aug 31 under the PEAD Specialist at $218.23, with
  no playbook. The rules had NVDA from January 2023.

The question for unit 1.0i is who should own an emerging tech leader. On these
peers, the chart playbooks (breakout, momentum flag, episodic pivot) find one
early and the compounder can't. What the holding earns is decided by the sale
side: the account's give-back and Stop when buying against the playbook's floor
and reviews.
