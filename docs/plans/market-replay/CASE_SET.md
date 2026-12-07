# The case set (expert review T3)

55 moments, from January 2022 to December 3, 2026, where a skilled trader would
have bought, held, sold or stayed away. Every review of how we buy and sell is
judged against them, and the nightly replay (review T4) runs them with today's
playbooks and rules. The data is `lib/market-replay/cases.ts`. No agent is sent
it. The write-up, with every case and what each later review should take from
it: https://claude.ai/artifact/DYNaPUyxDPbajNw3ZnKBxn.

## Where the cases come from

- The market replay's MU and NVDA test (T2): its picks, fills and floors.
- Our watchlist (review 0.1), our buys (0.3) and the comeback week (0.4). Review
  0.4 owns the verdict and the scored case for its four moments (NVDA Nov 13,
  PANW and MU Nov 20, KEYS Nov 24); here they carry `frozenBy04`.
- Moments from 2022 to 2025 that the book never traded, chosen so a lesson from
  one week can't pass alone: 2022's fall, 2023's run and Aug–Oct dip, 2024,
  2025's Feb–Apr fall and turn.

## Each case

| Field | What it means |
|---|---|
| `id` | `<ticker>-<date>-<what>`, e.g. `csco-2026-12-03-extended`. Reviews quote it. |
| `date` | The moment, an Eastern trading day. |
| `boughtOn` | When the playbook's buy would have filled, if that is a later day. An episodic pivot buys the first day above the gap day's high within 10 sessions. `null`: it never did. |
| `price` | The price of the decision: our fill, a proposal's price, the replay's fill, or that day's close. |
| `move` | What a skilled trader would have done: `BUY`, `ADD`, `HOLD`, `SELL` or `STAY_AWAY`. |
| `market` | The kind of market it happened in (`2022 fall` … `Nov 2026`). |
| `playbook` | The playbook that fits the moment. For a stay-away, the playbook it would have been bought on. `null` for a sale or a hold. |
| `why` | A trader's reason, in a sentence or two. |
| `ours` | What our book, or the replay with the account's rules, did. |
| `source`, `link` | The review or replay it came from. |
| `survivorBias` | A name that looked like a leader and failed. |
| `extended` | Bought far past its buy point, where being wrong costs about as much as being right pays. |
| `contested` | A reasonable trader could have done otherwise. The outcome is in `after`. |
| `chart` | At the moment: the close, the % above or below the 50- and 200-day, the % off the 52-week high, and whether the 50-day was rising. |
| `after` | % from `price` to the close 5, 20, 60 and 120 sessions later; the best high and worst low within 60; to date; the S&P over the same 20 sessions; sessions since. `null` where the days haven't come yet. |
| `expectation` | The fitting playbook's expectation, priced on this case: `target`, `by` (sessions; 999 means up to 7 days before an event that hasn't come yet), `wrongBelow` (the floor), `rewardPct`, `riskPct`, `rewardToRisk`, and `outcome` (`reached`, `wrong first`, `neither in time`, `open`, or `no buy`) with the day it happened (`on`). The floor counts first when both fall on one day. |
| `event` | The drift and event cases only. A report: `day` (the first session that traded it), the close before, that day's open, high, low and close, `changePct`, `volumeRatio` (against the 20 sessions before), `spyPct` and `session` (which session after the report the case's day is, 1 = the report day). A decision: its `date` and what it is. |

## The working expectations

`EXPECTATIONS` in the same file is T3's starting expectation for each playbook,
from how traders in each style work: how much, by when, and where it's wrong.
Each playbook review confirms or changes its own line (gap g-expectation). These
numbers are written into no playbook and no agent's text.

| Playbook | Expects | Who works this way |
|---|---|---|
| Base breakout | +20% from the pivot within 40 sessions; wrong under the base low, at most 8% under the buy | O'Neil, Minervini |
| Momentum flag | +20% from the buy within 30 sessions; wrong under the floor (the flag's low, at most 8% under the buy) | Kullamägi, Minervini |
| Episodic pivot | +25% within 30 sessions; wrong under the gap day's low (confirmed by review 1.7, now the playbook's own) | Kullamägi, Bonde |
| Drift after earnings | +10% within 60 sessions; wrong under the report day's low or 8% under the buy, whichever is higher | Bernard & Thomas |
| Pullback | Back to the prior high, about +10%, within 20 sessions; wrong 1 ATR under the average | Minervini, O'Neil |
| Compounder | +15% within a year, ahead of the S&P; wrong at most 15% under the buy, or when the business breaks | Fisher, Terry Smith |
| Before an event | +20% by 7 days before the event; wrong under the swing low | Event-driven biotech traders |

## What it can't say

- **Survivor bias.** Every name still trades, and the moments were picked
  knowing the outcome. Eleven cases are leaders that failed, set against the
  famous winners; the whole-market replay is the check on picking.
- **Daily bars.** The order of the high and the low inside a day is unknown; the
  floor is read first.
- **Drift and event cases** (10 of 55) carry their report day (its bar, the
  close before, its volume against the 20 sessions before and the S&P's day) or
  their decision date in `event`, and run through the drift's and the
  before-an-event playbook's own test on the bars saved beside them
  (`lib/market-replay/case-events.test.ts`, gap g-case-events). The test checks
  the lines numbers decide (the window, the report day, how far past its middle;
  the decision's date); the surprise, the guidance, the vote and the runway stay
  judgment. Two readings it gives: NVDA on Aug 31, 2026 belonged, and what was
  wrong was the buy under the report day's middle with its low broken; PANW's
  buy-back on Nov 25, 2026 is the fifth session after its report, outside the
  drift's 1–3. The whole-market replay still can't run these two playbooks: it
  has no dated list of every stock's reports or decisions.
- **The four 0.4 moments** keep 0.4's verdict; this set doesn't redo them.
- **Deleted playbooks** (expert review 1.9c–f): MU's Nov 2, 2026 dip, once the
  oversold bounce's, stays as a stay-away with no playbook: no kept playbook
  buys a leader breaking down.
