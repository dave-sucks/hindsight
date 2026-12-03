# Momentum-leader flag

**A leader that already ran hard, bought the day it breaks out of a tight, orderly pullback on volume, with the floor under that day's low.** It is how the firm buys the leaders of a new technology cycle while they run, and the Tech Leaders analyst holds them for the run, not the first pop. The rules below are the code's; the rest of this page is why they are what they are, the dated decisions, and what is still open.

## The rules

Built from the code (`lib/agent/knowledge/setups.ts`, `playbook-templates.ts`); don't edit it here.

`MOMENTUM_FLAG` · playbook D2 · a buy pattern · horizons: trade

A leader that already ran pulls back in an orderly way and surfs its rising short averages; the next leg starts when the range expands upward.

**Before it applies:**

- Already moved 30–100%+ in 1–3 months (top 1–2% by 1/3/6-month return)
- An average daily range of 3–5% or more
- Orderly pullback: higher lows, tightening range, riding the rising 10/20-day
- Dollar volume enough to fill the seat's size

**A buy is confirmed by:**

- Range expands upward out of the flag
- Volume ≥ 1.5× the 20-day average volume on the day it clears
- Price above the 10- and 20-day

**Triggers on a watch:**

- Buy if above {flagHigh} and above 1.5× normal volume. The flag's high.
- Review every 7 days. Re-checks the flag.
- Stop watching if below {flagLow} · only on the close. The flag's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The buy day's low, at most one ADR under the buy.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.
- Review 7 days after the buy. No follow-through in 5 sessions is a failed flag.

**When it's failing:**

- No follow-through in 3–5 days
- Closes back inside the flag

## Why

**Who belongs.** The top one or two percent of the market by its 1-, 3- and 6-month return: a stock that already moved 30–100% or more in a few months, with a wide daily range (3–5% or more), now pulling back in an orderly way, with higher lows and a tightening range, riding its rising 10- and 20-day averages. Kullamägi trades this flag; it is the continuation of O'Neil's and Minervini's leaders. The next leg starts when the range expands upward out of the flag on heavy volume. Most flags fail small and a few run for months, so the money is in the few: the catalog's peers lost 8% on the median trade and made 23% on the average one.

**The stocks it would have found.** A replay of our own playbooks over the market found this flag in NVDA at $19.19 in January 2023 and in MU near $106 in June 2025, the two leaders of the AI hardware cycle, early. It also found that our sell rules sold both within days. The buy was right; the sale was built for a short trade.

**Who holds it.** The Tech Leaders analyst (once the Quality Leaders seat, renamed by expert review 1.0i): AI hardware and the next cycle's leaders, $2B and up. Its playbooks, in order: the base breakout, this flag, the episodic pivot, and the pullback to a rising average. A leader is bought out of whichever pattern it shows; it is sold the same way whichever one bought it.

**Selling a leader.** The playbook's floor is under the buy day's low, at most one day's range under the buy: a breakout that falls back through the day it broke out has failed. A leader that works is sold by its analyst's two rules, on its Triggers tab, which every stock it holds inherits:

- "Sell if below 20% from the high since we bought and above 1% from our entry", sent to the analyst. A leader gives back 20% or more in its normal pullbacks; it shares the account's 6% give-back's slot, so it replaces that line on this analyst's stocks, as the Secular Compounder's 15% does. It only fires while the stock is still up on the buy, so it locks in a gain and never adds a loss.
- "Sell if below the 50-day average · only on the close and above 1.5× normal volume", sent to the analyst. Big funds leaving a leader show as a heavy close under its 50-day (O'Neil's sell signal); a light close under it is a leader undercutting the line and reclaiming it.

Stop when buying is 8% on this analyst: every buy gets a hard sale 8% under it, so a loss is capped where O'Neil caps it. The sale lives on the analyst, not on the playbook, because the four playbooks are shared with other analysts and a leader's sale doesn't depend on which pattern bought it. The agent that sets up a stock after a buy writes the playbook's holding lines and leaves this inherited sale alone: a stock's own trigger in the same slot would beat the analyst's.

**What these rules would have done** (daily closes, the floor 8% under the buy):

| Buy | With the leader's rules | With the account's rules |
|---|---|---|
| NVDA, Jan 23, 2023, $19.19 | Sold Oct 17, 2023, $43.74, +128% | +9% |
| MU, Jun 5, 2025, $106 | Sold Nov 20, 2025, $201, +90% | +13% |
| MU, May 5, 2026, $640 | Sold Jul 7, 2026, $938, +47% | +20% in 5 sessions |

On the crash day, Nov 5, 2026 (the S&P down 4.4%), the heavy close fires at the 16:20 close pass on MU ($656 against a 50-day of $966, on 3.0 times normal volume) and NVDA ($181 against $220, on 2.6 times): both come to the analyst. On the rally, Nov 23 (the S&P up 4.7%, MU up 19%, NVDA up 31.5%), no leader sale fires; the account's review at 8% up does.

## Decisions

- **Dec 3, 2026 (expert review 1.0i, the MU test).** The flag stays, words only: its one-liner no longer calls it "a trade of days to weeks", its summary no longer says no analyst runs it, and the review 7 days after the buy says why ("No follow-through in 5 sessions is a failed flag"). The test, the buy and the floor are unchanged. Quality Leaders becomes Tech Leaders: these four playbooks, the 52-week-high and sector-rotation screens off (they find stocks, they don't buy them), a $2B floor on size instead of $5B, the two sale rules above on its Triggers tab, and Stop when buying at 8%. The analyst settings are written by `scripts/expert-review-1-0i-tech-leaders.ts` after the owner merges. Momentum Breakout, paused and unused, is the owner's to delete.

## Open questions

- **Adding to a winner.** A leader trader adds as it sets up again, above what they paid. No playbook writes that add yet (gap g-leader-add).
- **A give-back in days' ranges.** A 20% give-back is one number for every leader; a give-back measured in the stock's own average daily range would fit a calm one and a wild one alike. That waits on unit 1.2.
- **The base breakout's trim.** Answered Dec 3, 2026 (expert review 1.3): the breakout takes a third at 20% above the pivot, and a stock that gets there within 3 weeks of the buy is held 8 weeks, so a leader is no longer trimmed early. See [the breakout playbook](breakout.md).
- **MU and NVDA today.** Both were bought before this seat existed, by other analysts; whether either moves to Tech Leaders, and what happens to NVDA's sale waiting since Nov 13, is the owner's call (gap g-mu-nvda-now).
