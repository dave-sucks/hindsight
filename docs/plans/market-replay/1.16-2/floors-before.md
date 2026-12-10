# The ACN and ANET and APP and ASML and AXGN and CELH and CRDO and CRWD and CSCO and EME and ENPH and FIVE and FSLR and GEV and HIMS and HOOD and KEYS and META and MSFT and MU and NFLX and NVDA and PANW and PLTR and PRAX and SMCI and V and VRT and WOLF test: every playbook on the chip and AI-hardware peers, 2023-01-03 to 2026-12-01

Would any playbook have bought ACN or ANET or APP or ASML or AXGN or CELH or CRDO or CRWD or CSCO or EME or ENPH or FIVE or FSLR or GEV or HIMS or HOOD or KEYS or META or MSFT or MU or NFLX or NVDA or PANW or PLTR or PRAX or SMCI or V or VRT or WOLF, and sold well, early (2023), mid-run (April to July 2026) and in today's dip? Every playbook with a buy of its own runs daily over 982 sessions on a peer set chosen by industry, not by outcome, so a ACN result can be judged against everything else the same rules would have bought. Made by `scripts/market-replay.ts --peers` (no model calls).

## How it was run

- **Peers:** US common stocks whose Nasdaq industry is "Semiconductors", "Electronic Components", "Computer Communications Equipment", "Computer Manufacturing", "Computer peripheral equipment", "Electrical Products", "Telecommunications Equipment", "Radio And Television Broadcasting And Communications Equipment", or "Industrial Machinery/Components" in Nasdaq's Technology sector (chip equipment, power and cooling), with a market cap of at least $1B and an average dollar volume of at least $20M over the last 50 sessions, both as of the session before each day. 208 listed today; 207 have bars. Foreign companies' US shares (TSM, ASML, ARM) are not common stock and are left out, as are stocks delisted since 2023. Today's cap is scaled by the price then, which overstates a company that has since issued many shares.
- **The moments:** Early (2023) = 2023-01-03 to 2023-12-29; Mid-run (Apr–Jul 2026) = 2026-04-01 to 2026-07-31; The dip (last 20 sessions) = 2026-11-03 to 2026-12-01.
- **Each playbook** runs as in the market replay (who-belongs where numbers decide it, its triggers priced from the chart, each day walked open, low, high, close and the close pass), twice: as the catalog writes it, and as the account runs it (its playbook list and numbers, its rules, the rules of the analyst whose signature playbook it is, and Stop when buying). Approval is assumed; reviews change nothing.
- **Not replayed:** PEAD ("Reported 1 to 3 trading days ago: the buy is made in those days, and past them the playbook no longer applies"); PRE_CATALYST ("A yes-or-no decision on a date a regulator or the company has set: an FDA decision, an advisory committee vote, a dated trial readout. A guided window ("first half of 2027"), an earnings report, a merger closing or an index change is not one"). Their test reads a report day or a decision date, which the whole market has no dated list of here; the case set carries them for its drift and event cases (lib/market-replay/cases.ts, g-case-events).

## What our book did

**ACN:** 2 theses, the first 2026-06-14, the last 2026-11-17.

- By month written: 2026-06 1, 2026-11 1.
- Status now: passed 1, watching 1.
- Playbook: none 1, COMPOUNDER_ACCUMULATION 1.
- Why retired (the most common): none recorded.

**ANET:** 2 theses, the first 2026-08-19, the last 2026-12-08.

- By month written: 2026-08 1, 2026-12 1.
- Status now: retired 1, watching 1.
- Playbook: none 1, BASE_BREAKOUT 1.
- Why retired (the most common): SOLD 1.
- live, PEAD Specialist: held from 2026-08-20 at $183.83 to 2026-09-01 at $190.27.

**APP:** 0 theses.


**ASML:** 4 theses, the first 2026-04-03, the last 2026-06-22.

- By month written: 2026-04 1, 2026-05 1, 2026-06 2.
- Status now: retired 2, passed 1, watching 1.
- Playbook: none 3, COMPOUNDER_ACCUMULATION 1.
- Why retired (the most common): REPLACED 1; SOLD 1.
- live, Secular Compounder: held from 2026-09-04 at $1716.09 to 2026-10-28 at $1660.45.

**AXGN:** 1 theses, the first 2026-11-17, the last 2026-11-17.

- By month written: 2026-11 1.
- Status now: retired 1.
- Playbook: MA_PULLBACK 1.
- Why retired (the most common): DROPPED 1.

**CELH:** 0 theses.


**CRDO:** 2 theses, the first 2026-05-31, the last 2026-06-03.

- By month written: 2026-05 1, 2026-06 1.
- Status now: passed 1, retired 1.
- Playbook: none 2.
- Why retired (the most common): SOLD 1.
- live, PEAD Specialist: held from 2026-06-04 at $216.17 to 2026-06-23 at $274.92.

**CRWD:** 7 theses, the first 2026-05-31, the last 2026-10-02.

- By month written: 2026-05 2, 2026-06 2, 2026-08 2, 2026-10 1.
- Status now: passed 3, retired 2, watching 2.
- Playbook: none 6, COMPOUNDER_ACCUMULATION 1.
- Why retired (the most common): DROPPED 2.
- paper, Secular Compounder: held from 2026-07-16 at $205.02 to 2026-08-12 at $219.46.

**CSCO:** 3 theses, the first 2026-08-19, the last 2026-11-17.

- By month written: 2026-08 1, 2026-11 2.
- Status now: retired 1, passed 1, holding 1.
- Playbook: none 2, BASE_BREAKOUT 1.
- Why retired (the most common): DROPPED 1.
- live, Tech Leaders: held from 2026-12-03 at $108.49, still open.

**EME:** 1 theses, the first 2026-08-12, the last 2026-08-12.

- By month written: 2026-08 1.
- Status now: watching 1.
- Playbook: COMPOUNDER_ACCUMULATION 1.
- Why retired (the most common): none recorded.
- live, Secular Compounder: held from 2026-08-12 at $832.84 to 2026-08-28 at $759.72.

**ENPH:** 0 theses.


**FIVE:** 1 theses, the first 2026-09-09, the last 2026-09-09.

- By month written: 2026-09 1.
- Status now: retired 1.
- Playbook: PEAD 1.
- Why retired (the most common): SOLD 1.
- live, PEAD Specialist: held from 2026-09-10 at $248.05 to 2026-09-25 at $219.94.

**FSLR:** 0 theses.


**GEV:** 3 theses, the first 2026-06-03, the last 2026-06-14.

- By month written: 2026-06 3.
- Status now: passed 2, holding 1.
- Playbook: none 2, COMPOUNDER_ACCUMULATION 1.
- Why retired (the most common): none recorded.
- live, Secular Compounder: held from 2026-10-01 at $984.59, still open.

**HIMS:** 0 theses.


**HOOD:** 0 theses.


**KEYS:** 2 theses, the first 2026-05-17, the last 2026-11-19.

- By month written: 2026-05 1, 2026-11 1.
- Status now: passed 1, watching 1.
- Playbook: none 1, PEAD 1.
- Why retired (the most common): none recorded.
- live, PEAD Specialist: held from 2026-11-23 at $289.63 to 2026-11-30 at $288.54.

**META:** 7 theses, the first 2026-04-01, the last 2026-04-29.

- By month written: 2026-04 7.
- Status now: retired 7.
- Playbook: none 7.
- Why retired (the most common): REPLACED 4; SOLD 3.
- paper, Catalyst Event PM: held from 2026-04-01 at $573.72 to 2026-04-08 at $600.19.

**MSFT:** 30 theses, the first 2026-03-17, the last 2026-04-29.

- By month written: 2026-03 10, 2026-04 20.
- Status now: retired 30.
- Playbook: none 29, COMPOUNDER_ACCUMULATION 1.
- Why retired (the most common): REPLACED 26; SOLD 2; DROPPED 2.
- paper, Secular Compounder: held from 2026-03-17 at $399.86 to 2026-04-24 at $419.34.
- paper, PEAD Specialist: held from 2026-04-23 at $420.62 to 2026-04-24 at $420.62.
- live, Secular Compounder: held from 2026-10-06 at $531.01 to 2026-11-12 at $522.36.

**MU:** 54 theses, the first 2026-03-18, the last 2026-10-15.

- By month written: 2026-03 14, 2026-04 35, 2026-05 2, 2026-06 1, 2026-07 1, 2026-10 1.
- Status now: retired 53, holding 1.
- Playbook: none 52, MA_PULLBACK 1, SECTOR_SELLOFF_LEADER 1.
- Why retired (the most common): REPLACED 30; DROPPED 20; SOLD 3.
- paper, Catalyst Event PM: held from 2026-04-02 at $367.89 to 2026-04-08 at $406.93.
- paper, Catalyst Event PM: held from 2026-04-12 at $417.72 to 2026-04-14 at $444.28.
- paper, Catalyst Event PM: held from 2026-04-21 at $452.19 to 2026-04-24 at $452.19.
- paper, PEAD Specialist: held from 2026-04-23 at $398.02 to 2026-04-27 at $524.17.
- paper, Secular Compounder: held from 2026-05-07 at $651.47 to 2026-05-07 at $659.50.
- paper, PEAD Specialist: held from 2026-05-08 at $691.32 to 2026-05-08 at $725.15.
- live, PEAD Specialist: held from 2026-05-26 at $943.67 to 2026-07-17 at $808.95.
- live, PEAD Specialist: held from 2026-07-17 at $895.93 to 2026-10-14 at $930.05.
- live, Tech Leaders: held from 2026-10-15 at $689.05, still open.

**NFLX:** 0 theses.


**NVDA:** 74 theses, the first 2026-03-18, the last 2026-11-18.

- By month written: 2026-03 14, 2026-04 56, 2026-05 1, 2026-08 1, 2026-11 2.
- Status now: retired 73, holding 1.
- Playbook: none 72, NONE 1, MA_PULLBACK 1.
- Why retired (the most common): REPLACED 55; DROPPED 14; SOLD 4.
- paper, Secular Compounder: held from 2026-03-18 at $181.71 to 2026-04-24 at $181.71.
- paper, Catalyst Event PM: held from 2026-04-11 at $185.96 to 2026-04-15 at $198.39.
- paper, PEAD Specialist: held from 2026-04-12 at $186.26 to 2026-04-24 at $186.26.
- paper, Catalyst Event PM: held from 2026-04-21 at $200.74 to 2026-04-24 at $202.59.
- paper, PEAD Specialist: held from 2026-04-29 at $211.13 to 2026-05-18 at $227.88.
- live, Tech Leaders: held from 2026-08-31 at $218.23, still open.

**PANW:** 4 theses, the first 2026-05-31, the last 2026-11-17.

- By month written: 2026-05 2, 2026-06 1, 2026-11 1.
- Status now: passed 2, retired 1, watching 1.
- Playbook: none 3, PEAD 1.
- Why retired (the most common): DROPPED 1.
- live, PEAD Specialist: held from 2026-11-19 at $357.46 to 2026-11-20 at $344.36.

**PLTR:** 5 theses, the first 2026-04-15, the last 2026-06-22.

- By month written: 2026-04 1, 2026-05 2, 2026-06 2.
- Status now: retired 2, passed 2, holding 1.
- Playbook: none 4, COMPOUNDER_ACCUMULATION 1.
- Why retired (the most common): SOLD 1; DROPPED 1.
- live, Secular Compounder: held from 2026-10-02 at $192.01, still open.

**PRAX:** 2 theses, the first 2026-07-17, the last 2026-11-13.

- By month written: 2026-07 1, 2026-11 1.
- Status now: retired 1, watching 1.
- Playbook: PRE_CATALYST 2.
- Why retired (the most common): DROPPED 1.
- live, Catalyst Event PM: held from 2026-07-20 at $318.81 to 2026-08-31 at $339.69.

**SMCI:** 5 theses, the first 2026-03-20, the last 2026-09-27.

- By month written: 2026-03 1, 2026-05 2, 2026-09 2.
- Status now: retired 4, passed 1.
- Playbook: none 4, NONE 1.
- Why retired (the most common): DROPPED 3; SOLD 1.
- paper, Secular Compounder: held from 2026-05-06 at $32.10 to 2026-05-07 at $35.37.

**V:** 1 theses, the first 2026-09-28, the last 2026-09-28.

- By month written: 2026-09 1.
- Status now: watching 1.
- Playbook: COMPOUNDER_ACCUMULATION 1.
- Why retired (the most common): none recorded.
- live, Secular Compounder: held from 2026-10-05 at $369.25 to 2026-11-19 at $405.14.

**VRT:** 1 theses, the first 2026-06-12, the last 2026-06-12.

- By month written: 2026-06 1.
- Status now: watching 1.
- Playbook: COMPOUNDER_ACCUMULATION 1.
- Why retired (the most common): none recorded.
- paper, Secular Compounder: held from 2026-06-12 at $301.44 to 2026-07-01 at $317.77.

**WOLF:** 0 theses.


## ACN

ACN moved +31.5% in early (2023), -16.3% in mid-run (apr–jul 2026), -12.8% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | watched (7 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | watched (7 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 10 times (0 ended in a buy, 1 by Stop watching, 9 failing its test at a review); 0 picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 10 times (0 ended in a buy, 1 by Stop watching, 9 failing its test at a review); 0 picks.

## ANET

ANET moved +94.1% in early (2023), +46.9% in mid-run (apr–jul 2026), +19.2% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | bought 2023-03-08 $37.10, sold 2023-05-02 -8.0% (H1 · Sell if below {sellPrice}); bought 2023-08-31 $48.81, sold 2023-09-11 -1.0% (H2 · Sell if below {pivot} · only on the close) | watched (2 spells), no buy fired | watched (1 spell), no buy fired |
| BASE_BREAKOUT | account | bought 2023-03-08 $37.10, sold 2023-05-02 -8.0% (H1 · Sell if below {sellPrice}); bought 2023-08-31 $48.81, sold 2023-09-11 -1.0% (H2 · Sell if below {pivot} · only on the close) | watched (2 spells), no buy fired | watched (1 spell), no buy fired |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 22 times (6 ended in a buy, 3 by Stop watching, 13 failing its test at a review); 6 picks.
- bought 2023-03-08 $37.10 (Buy if above $36.29 and on 1.5× normal volume or more and below $38.10), floor $34.13; sell 2023-05-02 $34.13; sold 2023-05-02 on H1 · Sell if below {sellPrice}: **-8.0%** in 38 sessions; better than 3% of this run's 188 peer picks.
- bought 2023-08-31 $48.81 (Buy if above $48.48 and on 1.5× normal volume or more and below $50.90), floor $44.91; sell 2023-09-11 $48.30; sold 2023-09-11 on H2 · Sell if below {pivot} · only on the close: **-1.0%** in 6 sessions; better than 60% of this run's 188 peer picks.
- bought 2024-01-24 $65.62 (Buy if above $64.30 and on 1.5× normal volume or more and below $67.52), floor $60.37; sell 2024-02-21 $63.62; sold 2024-02-21 on H2 · Sell if below {pivot} · only on the close: **-3.0%** in 19 sessions; better than 39% of this run's 188 peer picks.
- bought 2024-06-13 $82.92 (Buy if above $82.26 and on 1.5× normal volume or more and below $86.37), floor $76.29; sell 2024-06-14 $82.13; sold 2024-06-14 on H2 · Sell if below {pivot} · only on the close: **-1.0%** in 1 sessions; better than 60% of this run's 188 peer picks.
- bought 2024-06-21 $84.34 (Buy if above $82.26 and on 1.5× normal volume or more and below $86.37), floor $77.59; sell 2024-07-24 $81.47; sold 2024-07-24 on H2 · Sell if below {pivot} · only on the close: **-3.4%** in 22 sessions; better than 34% of this run's 188 peer picks.
- bought 2024-09-20 $96.12 (Buy if above $92.04 and on 1.5× normal volume or more and below $96.64), floor $88.43; trim 2024-12-06 $110.45; sell 2025-02-27 $91.57; sold 2025-02-27 on H2 · Sell if below {pivot} · only on the close: **+1.7%** in 108 sessions; better than 78% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 23 times (6 ended in a buy, 3 by Stop watching, 14 failing its test at a review); 6 picks.
- bought 2023-03-08 $37.10 (Buy if above $36.29 and on 1.5× normal volume or more and below $38.10), floor $34.13; sell 2023-05-02 $34.13; sold 2023-05-02 on H1 · Sell if below {sellPrice}: **-8.0%** in 38 sessions; better than 4% of this run's 242 peer picks.
- bought 2023-08-31 $48.81 (Buy if above $48.48 and on 1.5× normal volume or more and below $50.90), floor $44.91; sell 2023-09-11 $48.30; sold 2023-09-11 on H2 · Sell if below {pivot} · only on the close: **-1.0%** in 6 sessions; better than 61% of this run's 242 peer picks.
- bought 2024-01-24 $65.62 (Buy if above $64.30 and on 1.5× normal volume or more and below $67.52), floor $60.37; sell 2024-02-21 $63.62; sold 2024-02-21 on H2 · Sell if below {pivot} · only on the close: **-3.0%** in 19 sessions; better than 39% of this run's 242 peer picks.
- bought 2024-06-13 $82.92 (Buy if above $82.26 and on 1.5× normal volume or more and below $86.37), floor $76.29; sell 2024-06-14 $82.13; sold 2024-06-14 on H2 · Sell if below {pivot} · only on the close: **-1.0%** in 1 sessions; better than 61% of this run's 242 peer picks.
- bought 2024-06-21 $84.34 (Buy if above $82.26 and on 1.5× normal volume or more and below $86.37), floor $77.59; sell 2024-07-24 $81.47; sold 2024-07-24 on H2 · Sell if below {pivot} · only on the close: **-3.4%** in 22 sessions; better than 33% of this run's 242 peer picks.
- bought 2024-09-20 $96.12 (Buy if above $92.04 and on 1.5× normal volume or more and below $96.64), floor $88.43; trim 2024-12-06 $110.45; sell 2025-01-27 $106.86; sold 2025-01-27 on Sell if down 20% from the high since we bought and up 1% from what we paid: **+12.4%** in 86 sessions; better than 84% of this run's 242 peer picks.

## APP

APP moved +278.4% in early (2023), -0.5% in mid-run (apr–jul 2026), +86.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | watched (3 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | watched (3 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 9 times (1 ended in a buy, 1 by Stop watching, 7 failing its test at a review); 1 pick.
- bought 2025-08-06 $390.57 (Buy if above $375.50 and on 1.5× normal volume or more and below $394.28), floor $359.32; trim 2025-08-08 $455.08; sell 2026-02-05 $375.23; sold 2026-02-05 on H2 · Sell if below {pivot} · only on the close: **+2.8%** in 126 sessions; better than 81% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 12 times (1 ended in a buy, 1 by Stop watching, 10 failing its test at a review); 1 pick.
- bought 2025-08-06 $390.57 (Buy if above $375.50 and on 1.5× normal volume or more and below $394.28), floor $359.32; trim 2025-08-08 $455.08; sell 2025-10-06 $596.49; sold 2025-10-06 on Sell if down 20% from the high since we bought and up 1% from what we paid: **+40.8%** in 42 sessions; better than 98% of this run's 242 peer picks.

## ASML

ASML moved — in early (2023), — in mid-run (apr–jul 2026), — in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | not watched: outside the floors | not watched: outside the floors | not watched: outside the floors |
| BASE_BREAKOUT | account | not watched: outside the floors | not watched: outside the floors | not watched: outside the floors |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 0 times (0 ended in a buy, 0 by Stop watching, 0 failing its test at a review); 0 picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 0 times (0 ended in a buy, 0 by Stop watching, 0 failing its test at a review); 0 picks.

## AXGN

AXGN moved -31.6% in early (2023), +27.4% in mid-run (apr–jul 2026), +25.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | not watched: outside the floors | bought 2026-06-17 $44.57, sold 2026-06-23 +0.3% (H2 · Sell if below {pivot} · only on the close); bought 2026-06-26 $44.93, sold 2026-07-10 -8.0% (H1 · Sell if below {sellPrice}) | watched (1 spell), no buy fired |
| BASE_BREAKOUT | account | not watched: outside the floors | bought 2026-06-17 $44.57, sold 2026-06-23 +0.3% (H2 · Sell if below {pivot} · only on the close); bought 2026-06-26 $44.93, sold 2026-07-10 -8.0% (H1 · Sell if below {sellPrice}) | watched (1 spell), no buy fired |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 9 times (3 ended in a buy, 2 by Stop watching, 3 failing its test at a review, one still open); 3 picks.
- bought 2026-01-26 $34.72 (Buy if above $34.71 and on 1.5× normal volume or more and below $36.45), floor $31.94; sell 2026-01-27 $34.59; sold 2026-01-27 on H2 · Sell if below {pivot} · only on the close: **-0.4%** in 1 sessions; better than 67% of this run's 188 peer picks.
- bought 2026-06-17 $44.57 (Buy if above $44.45 and on 1.5× normal volume or more and below $46.67), floor $41.00; sell 2026-06-23 $44.69; sold 2026-06-23 on H2 · Sell if below {pivot} · only on the close: **+0.3%** in 3 sessions; better than 72% of this run's 188 peer picks.
- bought 2026-06-26 $44.93 (Buy if above $44.76 and on 1.5× normal volume or more and below $47), floor $41.34; sell 2026-07-10 $41.34; sold 2026-07-10 on H1 · Sell if below {sellPrice}: **-8.0%** in 9 sessions; better than 3% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 9 times (3 ended in a buy, 2 by Stop watching, 3 failing its test at a review, one still open); 3 picks.
- bought 2026-01-26 $34.72 (Buy if above $34.71 and on 1.5× normal volume or more and below $36.45), floor $31.94; sell 2026-01-27 $34.59; sold 2026-01-27 on H2 · Sell if below {pivot} · only on the close: **-0.4%** in 1 sessions; better than 68% of this run's 242 peer picks.
- bought 2026-06-17 $44.57 (Buy if above $44.45 and on 1.5× normal volume or more and below $46.67), floor $41.00; sell 2026-06-23 $44.69; sold 2026-06-23 on H2 · Sell if below {pivot} · only on the close: **+0.3%** in 3 sessions; better than 70% of this run's 242 peer picks.
- bought 2026-06-26 $44.93 (Buy if above $44.76 and on 1.5× normal volume or more and below $47), floor $41.34; sell 2026-07-10 $41.34; sold 2026-07-10 on H1 · Sell if below {sellPrice}: **-8.0%** in 9 sessions; better than 4% of this run's 242 peer picks.

## CELH

CELH moved +57.2% in early (2023), -17.7% in mid-run (apr–jul 2026), +8.8% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | bought 2023-11-08 $59.76, sold 2023-11-09 -2.7% (H2 · Sell if below {pivot} · only on the close) | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | bought 2023-11-08 $59.76, sold 2023-11-09 -2.7% (H2 · Sell if below {pivot} · only on the close) | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 10 times (2 ended in a buy, 0 by Stop watching, 8 failing its test at a review); 2 picks.
- bought 2023-11-08 $59.76 (Buy if above $58.54 and on 1.5× normal volume or more and below $61.47), floor $54.98; sell 2023-11-09 $58.12; sold 2023-11-09 on H2 · Sell if below {pivot} · only on the close: **-2.7%** in 1 sessions; better than 43% of this run's 188 peer picks.
- bought 2025-08-07 $50.12 (Buy if above $48.47 and on 1.5× normal volume or more and below $50.89), floor $46.11; trim 2025-08-18 $58.16; sell 2025-11-06 $46.11; sold 2025-11-06 on H1 · Sell if below {sellPrice}: **-0.1%** in 64 sessions; better than 71% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 11 times (2 ended in a buy, 1 by Stop watching, 8 failing its test at a review); 2 picks.
- bought 2023-11-08 $59.76 (Buy if above $58.54 and on 1.5× normal volume or more and below $61.47), floor $54.98; sell 2023-11-09 $58.12; sold 2023-11-09 on H2 · Sell if below {pivot} · only on the close: **-2.7%** in 1 sessions; better than 44% of this run's 242 peer picks.
- bought 2025-08-07 $50.12 (Buy if above $48.47 and on 1.5× normal volume or more and below $50.89), floor $46.11; trim 2025-08-18 $58.16; sell 2025-09-22 $51.34; sold 2025-09-22 on Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+6.9%** in 31 sessions; better than 77% of this run's 242 peer picks.

## CRDO

CRDO moved +46.3% in early (2023), +120.5% in mid-run (apr–jul 2026), -16.4% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | watched (4 spells), no buy fired | watched (2 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | watched (4 spells), no buy fired | watched (2 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 23 times (0 ended in a buy, 0 by Stop watching, 23 failing its test at a review); 0 picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 23 times (0 ended in a buy, 0 by Stop watching, 23 failing its test at a review); 0 picks.

## CRWD

CRWD moved +142.5% in early (2023), +95.6% in mid-run (apr–jul 2026), -3.7% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | bought 2023-10-06 $44.17, sold 2023-10-26 -2.9% (H2 · Sell if below {pivot} · only on the close) | watched (3 spells), no buy fired | watched (1 spell), no buy fired |
| BASE_BREAKOUT | account | bought 2023-10-06 $44.17, sold 2023-10-26 -2.9% (H2 · Sell if below {pivot} · only on the close) | watched (3 spells), no buy fired | watched (1 spell), no buy fired |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 9 times (2 ended in a buy, 0 by Stop watching, 7 failing its test at a review); 2 picks.
- bought 2023-10-06 $44.17 (Buy if above $43.16 and on 1.5× normal volume or more and below $45.32), floor $40.64; sell 2023-10-26 $42.91; sold 2023-10-26 on H2 · Sell if below {pivot} · only on the close: **-2.9%** in 14 sessions; better than 40% of this run's 188 peer picks.
- bought 2024-01-09 $68.44 (Buy if above $65.45 and on 1.5× normal volume or more and below $68.72), floor $62.96; trim 2024-02-07 $78.54; sell 2024-07-24 $64.54; sold 2024-07-24 on H2 · Sell if below {pivot} · only on the close: **+1.1%** in 135 sessions; better than 75% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 12 times (2 ended in a buy, 1 by Stop watching, 9 failing its test at a review); 2 picks.
- bought 2023-10-06 $44.17 (Buy if above $43.16 and on 1.5× normal volume or more and below $45.32), floor $40.64; sell 2023-10-26 $42.91; sold 2023-10-26 on H2 · Sell if below {pivot} · only on the close: **-2.9%** in 14 sessions; better than 40% of this run's 242 peer picks.
- bought 2024-01-09 $68.44 (Buy if above $65.45 and on 1.5× normal volume or more and below $68.72), floor $62.96; trim 2024-02-07 $78.54; sell 2024-04-17 $73.00; sold 2024-04-17 on Sell if down 20% from the high since we bought and up 1% from what we paid: **+9.3%** in 68 sessions; better than 80% of this run's 242 peer picks.

## CSCO

CSCO moved +6.0% in early (2023), +49.5% in mid-run (apr–jul 2026), +0.1% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | bought 2023-08-17 $54.73, sold 2023-09-21 -2.5% (H2 · Sell if below {pivot} · only on the close) | held from 2025-05-14, still held, +50.5% | held from 2025-05-14, still held, +50.5% |
| BASE_BREAKOUT | account | bought 2023-08-17 $54.73, sold 2023-09-21 -2.5% (H2 · Sell if below {pivot} · only on the close) | watched (2 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 8 times (3 ended in a buy, 0 by Stop watching, 5 failing its test at a review); 3 picks.
- bought 2023-08-17 $54.73 (Buy if above $54.14 and on 1.5× normal volume or more and below $56.85), floor $50.35; sell 2023-09-21 $53.34; sold 2023-09-21 on H2 · Sell if below {pivot} · only on the close: **-2.5%** in 24 sessions; better than 44% of this run's 188 peer picks.
- bought 2025-02-12 $62.53 (Buy if above $62.32 and on 1.5× normal volume or more and below $65.44), floor $57.53; sell 2025-03-10 $62.06; sold 2025-03-10 on H2 · Sell if below {pivot} · only on the close: **-0.8%** in 17 sessions; better than 63% of this run's 188 peer picks.
- bought 2025-05-14 $61.29 (Buy if above $59.92 and on 1.5× normal volume or more and below $62.92), floor $56.39; trim 2025-10-30 $73.00; still held: **+50.5%** in 389 sessions; better than 92% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 17 times (5 ended in a buy, 1 by Stop watching, 11 failing its test at a review); 5 picks.
- bought 2023-08-17 $54.73 (Buy if above $54.14 and on 1.5× normal volume or more and below $56.85), floor $50.35; sell 2023-09-21 $53.34; sold 2023-09-21 on H2 · Sell if below {pivot} · only on the close: **-2.5%** in 24 sessions; better than 45% of this run's 242 peer picks.
- bought 2025-02-12 $62.53 (Buy if above $62.32 and on 1.5× normal volume or more and below $65.44), floor $57.53; sell 2025-03-10 $62.06; sold 2025-03-10 on H2 · Sell if below {pivot} · only on the close: **-0.8%** in 17 sessions; better than 64% of this run's 242 peer picks.
- bought 2025-05-14 $61.29 (Buy if above $59.92 and on 1.5× normal volume or more and below $62.92), floor $56.39; sell 2025-08-15 $66.20; sold 2025-08-15 on Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+8.0%** in 64 sessions; better than 78% of this run's 242 peer picks.
- bought 2025-11-13 $77.38 (Buy if above $74.84 and on 1.5× normal volume or more and below $78.58), floor $71.19; sell 2026-01-07 $74.72; sold 2026-01-07 on H2 · Sell if below {pivot} · only on the close: **-3.4%** in 36 sessions; better than 33% of this run's 242 peer picks.
- bought 2026-02-03 $83.11 (Buy if above $80.82 and on 1.5× normal volume or more and below $84.86), floor $76.46; sell 2026-02-12 $76.46; sold 2026-02-12 on H1 · Sell if below {sellPrice}: **-8.0%** in 7 sessions; better than 4% of this run's 242 peer picks.

## EME

EME moved +45.5% in early (2023), +8.0% in mid-run (apr–jul 2026), -0.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | bought 2023-04-27 $171.44, sold 2023-05-01 -2.2% (H2 · Sell if below {pivot} · only on the close) | watched (4 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | bought 2023-04-27 $171.44, sold 2023-05-01 -2.2% (H2 · Sell if below {pivot} · only on the close) | watched (4 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 21 times (1 ended in a buy, 4 by Stop watching, 16 failing its test at a review); 1 pick.
- bought 2023-04-27 $171.44 (Buy if above $169.89 and on 1.5× normal volume or more and below $178.38), floor $157.72; sell 2023-05-01 $167.62; sold 2023-05-01 on H2 · Sell if below {pivot} · only on the close: **-2.2%** in 2 sessions; better than 47% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 21 times (1 ended in a buy, 4 by Stop watching, 16 failing its test at a review); 1 pick.
- bought 2023-04-27 $171.44 (Buy if above $169.89 and on 1.5× normal volume or more and below $178.38), floor $157.72; sell 2023-05-01 $167.62; sold 2023-05-01 on H2 · Sell if below {pivot} · only on the close: **-2.2%** in 2 sessions; better than 49% of this run's 242 peer picks.

## ENPH

ENPH moved -50.1% in early (2023), -0.7% in mid-run (apr–jul 2026), -19.0% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | not watched: passed its test 0 of 250 mornings checked | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | not watched: passed its test 0 of 250 mornings checked | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 1 time (0 ended in a buy, 0 by Stop watching, 1 failing its test at a review); 0 picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 1 time (0 ended in a buy, 0 by Stop watching, 1 failing its test at a review); 0 picks.

## FIVE

FIVE moved +20.5% in early (2023), -5.0% in mid-run (apr–jul 2026), -10.8% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | bought 2023-04-10 $216.72, sold 2023-04-13 -3.0% (H2 · Sell if below {pivot} · only on the close) | held from 2025-12-04, still held, +24.3% | held from 2025-12-04, still held, +24.3% |
| BASE_BREAKOUT | account | bought 2023-04-10 $216.72, sold 2023-04-13 -3.0% (H2 · Sell if below {pivot} · only on the close) | held from 2025-12-04, sold 2026-05-11 +22.3% (Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close) | watched (1 spell), no buy fired |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 7 times (4 ended in a buy, 0 by Stop watching, 3 failing its test at a review); 4 picks.
- bought 2023-04-10 $216.72 (Buy if above $212.56 and on 1.5× normal volume or more and below $223.19), floor $199.38; sell 2023-04-13 $210.23; sold 2023-04-13 on H2 · Sell if below {pivot} · only on the close: **-3.0%** in 3 sessions; better than 39% of this run's 188 peer picks.
- bought 2025-07-17 $139.67 (Buy if above $137.30 and on 1.5× normal volume or more and below $144.17), floor $128.50; sell 2025-07-24 $137.04; sold 2025-07-24 on H2 · Sell if below {pivot} · only on the close: **-1.9%** in 5 sessions; better than 49% of this run's 188 peer picks.
- bought 2025-08-27 $144.41 (Buy if above $143.88 and on 1.5× normal volume or more and below $151.07), floor $132.86; sell 2025-09-09 $142.96; sold 2025-09-09 on H2 · Sell if below {pivot} · only on the close: **-1.0%** in 8 sessions; better than 60% of this run's 188 peer picks.
- bought 2025-12-04 $168.42 (Buy if above $167.92 and on 1.5× normal volume or more and below $176.32), floor $154.95; trim 2026-01-06 $201.50; still held: **+24.3%** in 248 sessions; better than 89% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 9 times (4 ended in a buy, 0 by Stop watching, 5 failing its test at a review); 4 picks.
- bought 2023-04-10 $216.72 (Buy if above $212.56 and on 1.5× normal volume or more and below $223.19), floor $199.38; sell 2023-04-13 $210.23; sold 2023-04-13 on H2 · Sell if below {pivot} · only on the close: **-3.0%** in 3 sessions; better than 39% of this run's 242 peer picks.
- bought 2025-07-17 $139.67 (Buy if above $137.30 and on 1.5× normal volume or more and below $144.17), floor $128.50; sell 2025-07-24 $137.04; sold 2025-07-24 on H2 · Sell if below {pivot} · only on the close: **-1.9%** in 5 sessions; better than 52% of this run's 242 peer picks.
- bought 2025-08-27 $144.41 (Buy if above $143.88 and on 1.5× normal volume or more and below $151.07), floor $132.86; sell 2025-09-09 $142.96; sold 2025-09-09 on H2 · Sell if below {pivot} · only on the close: **-1.0%** in 8 sessions; better than 61% of this run's 242 peer picks.
- bought 2025-12-04 $168.42 (Buy if above $167.92 and on 1.5× normal volume or more and below $176.32), floor $154.95; trim 2026-01-06 $201.50; sell 2026-05-11 $208.15; sold 2026-05-11 on Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+22.3%** in 107 sessions; better than 91% of this run's 242 peer picks.

## FSLR

FSLR moved +15.0% in early (2023), +7.0% in mid-run (apr–jul 2026), -14.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | watched (5 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | watched (5 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 9 times (1 ended in a buy, 2 by Stop watching, 6 failing its test at a review); 1 pick.
- bought 2025-12-22 $284.59 (Buy if above $281.55 and on 1.5× normal volume or more and below $295.63), floor $261.82; sell 2025-12-23 $269.39; sold 2025-12-23 on H2 · Sell if below {pivot} · only on the close: **-5.3%** in 1 sessions; better than 16% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 9 times (1 ended in a buy, 2 by Stop watching, 6 failing its test at a review); 1 pick.
- bought 2025-12-22 $284.59 (Buy if above $281.55 and on 1.5× normal volume or more and below $295.63), floor $261.82; sell 2025-12-23 $269.39; sold 2025-12-23 on H2 · Sell if below {pivot} · only on the close: **-5.3%** in 1 sessions; better than 17% of this run's 242 peer picks.

## GEV

GEV moved — in early (2023), +13.4% in mid-run (apr–jul 2026), -6.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | not watched: outside the floors | watched (3 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | not watched: outside the floors | watched (3 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 9 times (0 ended in a buy, 2 by Stop watching, 7 failing its test at a review); 0 picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 9 times (0 ended in a buy, 2 by Stop watching, 7 failing its test at a review); 0 picks.

## HIMS

HIMS moved +38.8% in early (2023), +33.8% in mid-run (apr–jul 2026), -38.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | bought 2023-04-18 $11.00, sold 2023-05-11 -3.9% (H2 · Sell if below {pivot} · only on the close) | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | bought 2023-04-18 $11.00, sold 2023-05-11 -3.9% (H2 · Sell if below {pivot} · only on the close) | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 12 times (1 ended in a buy, 0 by Stop watching, 11 failing its test at a review); 1 pick.
- bought 2023-04-18 $11.00 (Buy if above $10.65 and on 1.5× normal volume or more and below $11.18), floor $10.12; sell 2023-05-11 $10.57; sold 2023-05-11 on H2 · Sell if below {pivot} · only on the close: **-3.9%** in 17 sessions; better than 27% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 12 times (1 ended in a buy, 0 by Stop watching, 11 failing its test at a review); 1 pick.
- bought 2023-04-18 $11.00 (Buy if above $10.65 and on 1.5× normal volume or more and below $11.18), floor $10.12; sell 2023-05-11 $10.57; sold 2023-05-11 on H2 · Sell if below {pivot} · only on the close: **-3.9%** in 17 sessions; better than 27% of this run's 242 peer picks.

## HOOD

HOOD moved +56.5% in early (2023), +24.9% in mid-run (apr–jul 2026), -11.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | not watched: passed its test 0 of 250 mornings checked | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | not watched: passed its test 0 of 250 mornings checked | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 9 times (1 ended in a buy, 0 by Stop watching, 8 failing its test at a review); 1 pick.
- bought 2024-07-16 $24.63 (Buy if above $24.28 and on 1.5× normal volume or more and below $25.49), floor $22.66; sell 2024-07-17 $24.18; sold 2024-07-17 on H2 · Sell if below {pivot} · only on the close: **-1.8%** in 1 sessions; better than 51% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 9 times (1 ended in a buy, 0 by Stop watching, 8 failing its test at a review); 1 pick.
- bought 2024-07-16 $24.63 (Buy if above $24.28 and on 1.5× normal volume or more and below $25.49), floor $22.66; sell 2024-07-17 $24.18; sold 2024-07-17 on H2 · Sell if below {pivot} · only on the close: **-1.8%** in 1 sessions; better than 54% of this run's 242 peer picks.

## KEYS

KEYS moved -7.0% in early (2023), +13.0% in mid-run (apr–jul 2026), +0.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | watched (2 spells), no buy fired | watched (4 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | watched (2 spells), no buy fired | watched (4 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 10 times (2 ended in a buy, 2 by Stop watching, 6 failing its test at a review); 2 picks.
- bought 2025-01-31 $178.35 (Buy if above $175.39 and on 1.5× normal volume or more and below $184.16), floor $164.08; sell 2025-02-07 $174.32; sold 2025-02-07 on H2 · Sell if below {pivot} · only on the close: **-2.3%** in 5 sessions; better than 45% of this run's 188 peer picks.
- bought 2026-01-28 $221.50 (Buy if above $220.12 and on 1.5× normal volume or more and below $231.13), floor $203.78; sell 2026-01-30 $216.33; sold 2026-01-30 on H2 · Sell if below {pivot} · only on the close: **-2.3%** in 2 sessions; better than 45% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 10 times (2 ended in a buy, 2 by Stop watching, 6 failing its test at a review); 2 picks.
- bought 2025-01-31 $178.35 (Buy if above $175.39 and on 1.5× normal volume or more and below $184.16), floor $164.08; sell 2025-02-07 $174.32; sold 2025-02-07 on H2 · Sell if below {pivot} · only on the close: **-2.3%** in 5 sessions; better than 47% of this run's 242 peer picks.
- bought 2026-01-28 $221.50 (Buy if above $220.12 and on 1.5× normal volume or more and below $231.13), floor $203.78; sell 2026-01-30 $216.33; sold 2026-01-30 on H2 · Sell if below {pivot} · only on the close: **-2.3%** in 2 sessions; better than 47% of this run's 242 peer picks.

## META

META moved +194.1% in early (2023), -2.7% in mid-run (apr–jul 2026), +6.8% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | bought 2023-07-05 $294.37, sold 2023-08-17 -3.2% (H2 · Sell if below {pivot} · only on the close) | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | bought 2023-07-05 $294.37, sold 2023-08-17 -3.2% (H2 · Sell if below {pivot} · only on the close) | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 13 times (4 ended in a buy, 1 by Stop watching, 8 failing its test at a review); 4 picks.
- bought 2023-07-05 $294.37 (Buy if above $289.79 and on 1.5× normal volume or more and below $304.28), floor $270.82; sell 2023-08-17 $285.09; sold 2023-08-17 on H2 · Sell if below {pivot} · only on the close: **-3.2%** in 31 sessions; better than 36% of this run's 188 peer picks.
- bought 2024-09-20 $561.35 (Buy if above $544.23 and on 1.5× normal volume or more and below $571.44), floor $516.44; trim 2025-01-27 $653.08; sell 2025-04-03 $531.62; sold 2025-04-03 on H2 · Sell if below {pivot} · only on the close: **+1.8%** in 133 sessions; better than 79% of this run's 188 peer picks.
- bought 2025-06-27 $733.63 (Buy if above $708.87 and on 1.5× normal volume or more and below $744.31), floor $674.94; sell 2025-07-16 $702.91; sold 2025-07-16 on H2 · Sell if below {pivot} · only on the close: **-4.2%** in 12 sessions; better than 23% of this run's 188 peer picks.
- bought 2025-08-01 $750.01 (Buy if above $747.90 and on 1.5× normal volume or more and below $785.30), floor $690.01; sell 2025-08-20 $747.72; sold 2025-08-20 on H2 · Sell if below {pivot} · only on the close: **-0.3%** in 13 sessions; better than 67% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 14 times (5 ended in a buy, 1 by Stop watching, 8 failing its test at a review); 5 picks.
- bought 2023-07-05 $294.37 (Buy if above $289.79 and on 1.5× normal volume or more and below $304.28), floor $270.82; sell 2023-08-17 $285.09; sold 2023-08-17 on H2 · Sell if below {pivot} · only on the close: **-3.2%** in 31 sessions; better than 37% of this run's 242 peer picks.
- bought 2024-09-20 $561.35 (Buy if above $544.23 and on 1.5× normal volume or more and below $571.44), floor $516.44; sell 2024-12-20 $585.25; sold 2024-12-20 on Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+4.3%** in 64 sessions; better than 75% of this run's 242 peer picks.
- bought 2025-01-24 $647.49 (Buy if above $638.40 and on 1.5× normal volume or more and below $670.32), floor $595.69; sell 2025-03-06 $627.93; sold 2025-03-06 on H2 · Sell if below {pivot} · only on the close: **-3.0%** in 28 sessions; better than 39% of this run's 242 peer picks.
- bought 2025-06-27 $733.63 (Buy if above $708.87 and on 1.5× normal volume or more and below $744.31), floor $674.94; sell 2025-07-16 $702.91; sold 2025-07-16 on H2 · Sell if below {pivot} · only on the close: **-4.2%** in 12 sessions; better than 24% of this run's 242 peer picks.
- bought 2025-08-01 $750.01 (Buy if above $747.90 and on 1.5× normal volume or more and below $785.30), floor $690.01; sell 2025-08-20 $747.72; sold 2025-08-20 on H2 · Sell if below {pivot} · only on the close: **-0.3%** in 13 sessions; better than 69% of this run's 242 peer picks.

## MSFT

MSFT moved +56.8% in early (2023), +25.5% in mid-run (apr–jul 2026), -6.2% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | bought 2023-05-31 $328.39, sold 2023-08-09 -1.9% (H2 · Sell if below {pivot} · only on the close) | not watched: passed its test 0 of 84 mornings checked | bought 2026-11-04 $555.80, sold 2026-11-05 -3.6% (H2 · Sell if below {pivot} · only on the close) |
| BASE_BREAKOUT | account | bought 2023-05-31 $328.39, sold 2023-08-09 -1.9% (H2 · Sell if below {pivot} · only on the close) | not watched: passed its test 0 of 84 mornings checked | bought 2026-11-04 $555.80, sold 2026-11-05 -3.6% (H2 · Sell if below {pivot} · only on the close) |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 11 times (3 ended in a buy, 0 by Stop watching, 8 failing its test at a review); 3 picks.
- bought 2023-05-31 $328.39 (Buy if above $322.72 and on 1.5× normal volume or more and below $338.86), floor $302.12; sell 2023-08-09 $322.23; sold 2023-08-09 on H2 · Sell if below {pivot} · only on the close: **-1.9%** in 48 sessions; better than 49% of this run's 188 peer picks.
- bought 2024-03-14 $425.22 (Buy if above $420.82 and on 1.5× normal volume or more and below $441.86), floor $393.50; sell 2024-03-15 $416.42; sold 2024-03-15 on H2 · Sell if below {pivot} · only on the close: **-2.1%** in 1 sessions; better than 48% of this run's 188 peer picks.
- bought 2026-11-04 $555.80 (Buy if above $551.15 and on 1.5× normal volume or more and below $578.71), floor $511.34; sell 2026-11-05 $535.93; sold 2026-11-05 on H2 · Sell if below {pivot} · only on the close: **-3.6%** in 1 sessions; better than 31% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 11 times (3 ended in a buy, 0 by Stop watching, 8 failing its test at a review); 3 picks.
- bought 2023-05-31 $328.39 (Buy if above $322.72 and on 1.5× normal volume or more and below $338.86), floor $302.12; sell 2023-08-09 $322.23; sold 2023-08-09 on H2 · Sell if below {pivot} · only on the close: **-1.9%** in 48 sessions; better than 52% of this run's 242 peer picks.
- bought 2024-03-14 $425.22 (Buy if above $420.82 and on 1.5× normal volume or more and below $441.86), floor $393.50; sell 2024-03-15 $416.42; sold 2024-03-15 on H2 · Sell if below {pivot} · only on the close: **-2.1%** in 1 sessions; better than 51% of this run's 242 peer picks.
- bought 2026-11-04 $555.80 (Buy if above $551.15 and on 1.5× normal volume or more and below $578.71), floor $511.34; sell 2026-11-05 $535.93; sold 2026-11-05 on H2 · Sell if below {pivot} · only on the close: **-3.6%** in 1 sessions; better than 31% of this run's 242 peer picks.

## MU

MU moved +70.7% in early (2023), +143.6% in mid-run (apr–jul 2026), -12.2% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | bought 2023-05-18 $67.57, sold 2023-06-29 -4.8% (H2 · Sell if below {pivot} · only on the close); bought 2023-11-09 $73.57, 1 trim, held through, sold 2025-04-04 +0.6% | watched (2 spells), no buy fired | watched (1 spell), no buy fired |
| BASE_BREAKOUT | account | bought 2023-05-18 $67.57, sold 2023-06-29 -4.8% (H2 · Sell if below {pivot} · only on the close); bought 2023-11-09 $73.57, 1 trim, held through, sold 2024-02-13 +13.2% | watched (2 spells), no buy fired | watched (1 spell), no buy fired |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 13 times (2 ended in a buy, 0 by Stop watching, 11 failing its test at a review); 2 picks.
- bought 2023-05-18 $67.57 (Buy if above $64.44 and on 1.5× normal volume or more and below $67.66), floor $62.16; sell 2023-06-29 $64.33; sold 2023-06-29 on H2 · Sell if below {pivot} · only on the close: **-4.8%** in 28 sessions; better than 18% of this run's 188 peer picks.
- bought 2023-11-09 $73.57 (Buy if above $72.34 and on 1.5× normal volume or more and below $75.96), floor $67.68; trim 2023-12-22 $86.81; sell 2025-04-04 $67.68; sold 2025-04-04 on H1 · Sell if below {sellPrice}: **+0.6%** in 350 sessions; better than 74% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 15 times (3 ended in a buy, 0 by Stop watching, 12 failing its test at a review); 3 picks.
- bought 2023-05-18 $67.57 (Buy if above $64.44 and on 1.5× normal volume or more and below $67.66), floor $62.16; sell 2023-06-29 $64.33; sold 2023-06-29 on H2 · Sell if below {pivot} · only on the close: **-4.8%** in 28 sessions; better than 20% of this run's 242 peer picks.
- bought 2023-11-09 $73.57 (Buy if above $72.34 and on 1.5× normal volume or more and below $75.96), floor $67.68; trim 2023-12-22 $86.81; sell 2024-02-13 $81.53; sold 2024-02-13 on Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+13.2%** in 64 sessions; better than 86% of this run's 242 peer picks.
- bought 2024-02-27 $91.85 (Buy if above $90.04 and on 1.5× normal volume or more and below $94.54), floor $84.50; sell 2024-02-28 $89.71; sold 2024-02-28 on H2 · Sell if below {pivot} · only on the close: **-2.3%** in 1 sessions; better than 47% of this run's 242 peer picks.

## NFLX

NFLX moved +65.1% in early (2023), -25.4% in mid-run (apr–jul 2026), -2.1% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | bought 2023-12-18 $48.61, held through, sold 2024-01-02 -3.6% | held from 2024-10-18, sold 2026-06-22 +2.1% (H2 · Sell if below {pivot} · only on the close) | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | bought 2023-12-18 $48.61, held through, sold 2024-01-02 -3.6% | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 15 times (2 ended in a buy, 2 by Stop watching, 11 failing its test at a review); 2 picks.
- bought 2023-12-18 $48.61 (Buy if above $48.27 and on 1.5× normal volume or more and below $50.68), floor $44.72; sell 2024-01-02 $46.85; sold 2024-01-02 on H2 · Sell if below {pivot} · only on the close: **-3.6%** in 9 sessions; better than 31% of this run's 188 peer picks.
- bought 2024-10-18 $76.39 (Buy if above $73.60 and on 1.5× normal volume or more and below $77.28), floor $70.28; trim 2024-11-20 $88.32; sell 2026-06-22 $72.88; sold 2026-06-22 on H2 · Sell if below {pivot} · only on the close: **+2.1%** in 417 sessions; better than 79% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 19 times (4 ended in a buy, 2 by Stop watching, 13 failing its test at a review); 4 picks.
- bought 2023-12-18 $48.61 (Buy if above $48.27 and on 1.5× normal volume or more and below $50.68), floor $44.72; sell 2024-01-02 $46.85; sold 2024-01-02 on H2 · Sell if below {pivot} · only on the close: **-3.6%** in 9 sessions; better than 31% of this run's 242 peer picks.
- bought 2024-10-18 $76.39 (Buy if above $73.60 and on 1.5× normal volume or more and below $77.28), floor $70.28; trim 2024-11-20 $88.32; sell 2025-01-10 $83.77; sold 2025-01-10 on Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+11.6%** in 56 sessions; better than 83% of this run's 242 peer picks.
- bought 2025-01-23 $98.49 (Buy if above $94.18 and on 1.5× normal volume or more and below $98.89), floor $90.61; sell 2025-03-06 $90.61; sold 2025-03-06 on H1 · Sell if below {sellPrice}: **-8.0%** in 29 sessions; better than 4% of this run's 242 peer picks.
- bought 2025-07-01 $129.36 (Buy if above $126.28 and on 1.5× normal volume or more and below $132.59), floor $119.01; sell 2025-07-18 $120.92; sold 2025-07-18 on Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-6.5%** in 12 sessions; better than 14% of this run's 242 peer picks.

## NVDA

NVDA moved +238.9% in early (2023), +15.1% in mid-run (apr–jul 2026), -22.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | bought 2023-05-24 $30.54, still held, +413.0% | held from 2023-05-24, still held, +413.0% | held from 2023-05-24, still held, +413.0% |
| BASE_BREAKOUT | account | bought 2023-05-24 $30.54, sold 2023-10-17 +43.9% (Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close) | watched (4 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 1 time (1 ended in a buy, 0 by Stop watching, 0 failing its test at a review); 1 pick.
- bought 2023-05-24 $30.54 (Buy if above $29.22 and on 1.5× normal volume or more and below $30.68), floor $28.10; still held: **+413.0%** in 883 sessions; better than 99% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 21 times (3 ended in a buy, 2 by Stop watching, 16 failing its test at a review); 3 picks.
- bought 2023-05-24 $30.54 (Buy if above $29.22 and on 1.5× normal volume or more and below $30.68), floor $28.10; sell 2023-10-17 $43.94; sold 2023-10-17 on Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+43.9%** in 100 sessions; better than 99% of this run's 242 peer picks.
- bought 2024-01-08 $52.25 (Buy if above $50.55 and on 1.5× normal volume or more and below $53.08), floor $48.07; trim 2024-01-24 $60.66; sell 2024-04-19 $77.92; sold 2024-04-19 on Sell if down 20% from the high since we bought and up 1% from what we paid: **+38.2%** in 71 sessions; better than 97% of this run's 242 peer picks.
- bought 2025-10-28 $201.03 (Buy if above $195.62 and on 1.5× normal volume or more and below $205.40), floor $184.95; sell 2025-11-05 $195.21; sold 2025-11-05 on H2 · Sell if below {pivot} · only on the close: **-2.9%** in 6 sessions; better than 40% of this run's 242 peer picks.

## PANW

PANW moved +111.3% in early (2023), +107.0% in mid-run (apr–jul 2026), +13.0% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | watched (7 spells), no buy fired | watched (1 spell), no buy fired | watched (1 spell), no buy fired |
| BASE_BREAKOUT | account | watched (7 spells), no buy fired | watched (1 spell), no buy fired | watched (1 spell), no buy fired |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 22 times (0 ended in a buy, 1 by Stop watching, 20 failing its test at a review, one still open); 0 picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 22 times (0 ended in a buy, 1 by Stop watching, 20 failing its test at a review, one still open); 0 picks.

## PLTR

PLTR moved +167.4% in early (2023), -15.9% in mid-run (apr–jul 2026), +1.2% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | watched (5 spells), no buy fired | held from 2024-09-10, still held, +285.8% | held from 2024-09-10, still held, +285.8% |
| BASE_BREAKOUT | account | watched (5 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 16 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 11 times (2 ended in a buy, 0 by Stop watching, 9 failing its test at a review); 2 picks.
- bought 2024-08-09 $30.01 (Buy if above $29.83 and on 1.5× normal volume or more and below $31.32), floor $27.61; sell 2024-08-12 $29.38; sold 2024-08-12 on H2 · Sell if below {pivot} · only on the close: **-2.1%** in 1 sessions; better than 48% of this run's 188 peer picks.
- bought 2024-09-10 $34.76 (Buy if above $33.13 and on 1.5× normal volume or more and below $34.79), floor $31.98; trim 2024-10-04 $39.76; still held: **+285.8%** in 558 sessions; better than 98% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 18 times (3 ended in a buy, 1 by Stop watching, 14 failing its test at a review); 3 picks.
- bought 2024-08-09 $30.01 (Buy if above $29.83 and on 1.5× normal volume or more and below $31.32), floor $27.61; sell 2024-08-12 $29.38; sold 2024-08-12 on H2 · Sell if below {pivot} · only on the close: **-2.1%** in 1 sessions; better than 51% of this run's 242 peer picks.
- bought 2024-09-10 $34.76 (Buy if above $33.13 and on 1.5× normal volume or more and below $34.79), floor $31.98; trim 2024-10-04 $39.76; sell 2025-01-08 $67.84; sold 2025-01-08 on Sell if down 20% from the high since we bought and up 1% from what we paid: **+68.5%** in 83 sessions; better than 100% of this run's 242 peer picks.
- bought 2025-11-04 $190.74 (Buy if above $188.20 and on 1.5× normal volume or more and below $197.61), floor $175.48; sell 2025-11-05 $187.90; sold 2025-11-05 on H2 · Sell if below {pivot} · only on the close: **-1.5%** in 1 sessions; better than 58% of this run's 242 peer picks.

## PRAX

PRAX moved -37.6% in early (2023), -4.5% in mid-run (apr–jul 2026), +42.1% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | not watched: outside the floors | watched (3 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | not watched: outside the floors | watched (3 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 11 times (0 ended in a buy, 0 by Stop watching, 11 failing its test at a review); 0 picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 11 times (0 ended in a buy, 0 by Stop watching, 11 failing its test at a review); 0 picks.

## SMCI

SMCI moved +246.3% in early (2023), +24.7% in mid-run (apr–jul 2026), -15.8% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | watched (10 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| BASE_BREAKOUT | account | watched (10 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 18 times (0 ended in a buy, 0 by Stop watching, 18 failing its test at a review); 0 picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 18 times (0 ended in a buy, 0 by Stop watching, 18 failing its test at a review); 0 picks.

## V

V moved +25.3% in early (2023), +21.1% in mid-run (apr–jul 2026), -0.1% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | watched (4 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | bought 2026-11-05 $422.59, sold 2026-11-19 -4.8% (H2 · Sell if below {pivot} · only on the close) |
| BASE_BREAKOUT | account | watched (4 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | bought 2026-11-05 $422.59, sold 2026-11-19 -4.8% (H2 · Sell if below {pivot} · only on the close) |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 11 times (1 ended in a buy, 1 by Stop watching, 8 failing its test at a review, one still open); 1 pick.
- bought 2026-11-05 $422.59 (Buy if above $414.60 and on 1.5× normal volume or more and below $435.33), floor $388.78; sell 2026-11-19 $402.25; sold 2026-11-19 on H2 · Sell if below {pivot} · only on the close: **-4.8%** in 10 sessions; better than 18% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 11 times (1 ended in a buy, 1 by Stop watching, 8 failing its test at a review, one still open); 1 pick.
- bought 2026-11-05 $422.59 (Buy if above $414.60 and on 1.5× normal volume or more and below $435.33), floor $388.78; sell 2026-11-19 $402.25; sold 2026-11-19 on H2 · Sell if below {pivot} · only on the close: **-4.8%** in 10 sessions; better than 20% of this run's 242 peer picks.

## VRT

VRT moved +251.6% in early (2023), -3.6% in mid-run (apr–jul 2026), -9.6% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | bought 2023-10-10 $40.58, sold 2023-10-13 -3.6% (H2 · Sell if below {pivot} · only on the close) | held from 2024-01-24, still held, +195.1% | held from 2024-01-24, still held, +195.1% |
| BASE_BREAKOUT | account | bought 2023-10-10 $40.58, sold 2023-10-13 -3.6% (H2 · Sell if below {pivot} · only on the close) | watched (3 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 4 times (2 ended in a buy, 0 by Stop watching, 2 failing its test at a review); 2 picks.
- bought 2023-10-10 $40.58 (Buy if above $40.41 and on 1.5× normal volume or more and below $42.43), floor $37.33; sell 2023-10-13 $39.10; sold 2023-10-13 on H2 · Sell if below {pivot} · only on the close: **-3.6%** in 3 sessions; better than 31% of this run's 188 peer picks.
- bought 2024-01-24 $52.82 (Buy if above $50.72 and on 1.5× normal volume or more and below $53.26), floor $48.59; trim 2024-02-02 $60.86; still held: **+195.1%** in 716 sessions; better than 97% of this run's 188 peer picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 17 times (2 ended in a buy, 0 by Stop watching, 15 failing its test at a review); 2 picks.
- bought 2023-10-10 $40.58 (Buy if above $40.41 and on 1.5× normal volume or more and below $42.43), floor $37.33; sell 2023-10-13 $39.10; sold 2023-10-13 on H2 · Sell if below {pivot} · only on the close: **-3.6%** in 3 sessions; better than 31% of this run's 242 peer picks.
- bought 2024-01-24 $52.82 (Buy if above $50.72 and on 1.5× normal volume or more and below $53.26), floor $48.59; trim 2024-02-02 $60.86; sell 2024-06-06 $87.42; sold 2024-06-06 on Sell if down 20% from the high since we bought and up 1% from what we paid: **+48.9%** in 93 sessions; better than 99% of this run's 242 peer picks.

## WOLF

WOLF moved -37.0% in early (2023), +44.7% in mid-run (apr–jul 2026), +6.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| BASE_BREAKOUT | catalog | not watched: passed its test 0 of 250 mornings checked | watched (2 spells), no buy fired | not watched: passed its test 0 of 17 mornings checked |
| BASE_BREAKOUT | account | not watched: passed its test 0 of 250 mornings checked | watched (2 spells), no buy fired | not watched: passed its test 0 of 17 mornings checked |

### Every pick, start to end

**BASE_BREAKOUT, as the catalog writes it:** watched 3 times (0 ended in a buy, 0 by Stop watching, 3 failing its test at a review); 0 picks.

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** watched 3 times (0 ended in a buy, 0 by Stop watching, 3 failing its test at a review); 0 picks.

## The peers: what the same rules bought

Every pick is in the CSV beside this file. Sold picks only in the win rate and averages; the all-picks median marks the ones still held at the last close.

| Playbook | Run | Picks | Still held | Sold ones up | Avg win | Avg loss | Avg per sold pick | All picks' average | All picks' median | Median hold |
|---|---|---|---|---|---|---|---|---|---|---|
| BASE_BREAKOUT | catalog | 188 | 27 | 16.8% | +2.8% | -3.9% | -2.8% | +16.2% | -1.9% | 6 |
| BASE_BREAKOUT | account | 242 | 1 | 29.9% | +17.3% | -4.0% | +2.3% | +2.3% | -2.2% | 10 |

**BASE_BREAKOUT, as the catalog writes it:** the best five and the worst five.

- CLS: bought 2024-01-22 $31.64 (Buy if above $30.36 and on 1.5× normal volume or more and below $31.88), floor $29.11; trim 2024-02-02 $36.43; still held: **+425.7%** in 718 sessions
- DELL: bought 2023-06-16 $49.67 (Buy if above $49.10 and on 1.5× normal volume or more and below $51.56), floor $45.70; trim 2023-09-01 $64.09; still held: **+418.8%** in 867 sessions
- NVDA: bought 2023-05-24 $30.54 (Buy if above $29.22 and on 1.5× normal volume or more and below $30.68), floor $28.10; still held: **+413.0%** in 883 sessions
- PLTR: bought 2024-09-10 $34.76 (Buy if above $33.13 and on 1.5× normal volume or more and below $34.79), floor $31.98; trim 2024-10-04 $39.76; still held: **+285.8%** in 558 sessions
- AVGO: bought 2023-05-18 $67.79 (Buy if above $64.85 and on 1.5× normal volume or more and below $68.09), floor $62.37; trim 2023-05-26 $77.82; still held: **+275.8%** in 887 sessions
- …
- TSEM: bought 2025-01-24 $54.74 (Buy if above $54.27 and on 1.5× normal volume or more and below $56.98), floor $50.36; sell 2025-01-27 $50.10; sold 2025-01-27 on H1 · Sell if below {sellPrice}: **-8.5%** in 1 sessions
- FN: bought 2024-01-19 $201.96 (Buy if above $199.99 and on 1.5× normal volume or more and below $209.99), floor $185.80; sell 2024-02-06 $183.89; sold 2024-02-06 on H1 · Sell if below {sellPrice}: **-8.9%** in 12 sessions
- FTNT: bought 2023-06-05 $71.27 (Buy if above $69.68 and on 1.5× normal volume or more and below $73.16), floor $65.57; sell 2023-08-04 $60.42; sold 2023-08-04 on H1 · Sell if below {sellPrice}: **-15.2%** in 42 sessions
- PENG: bought 2025-09-11 $26.16 (Buy if above $25.94 and on 1.5× normal volume or more and below $27.24), floor $24.07; sell 2025-10-08 $22.19; sold 2025-10-08 on H1 · Sell if below {sellPrice}: **-15.2%** in 19 sessions
- WCC: bought 2024-02-12 $192.53 (Buy if above $185.73 and on 1.5× normal volume or more and below $195.02), floor $177.13; sell 2024-02-13 $152.00; sold 2024-02-13 on H1 · Sell if below {sellPrice}: **-21.1%** in 1 sessions

**BASE_BREAKOUT, as the account and Tech Leaders runs it:** the best five and the worst five.

- PLTR: bought 2024-09-10 $34.76 (Buy if above $33.13 and on 1.5× normal volume or more and below $34.79), floor $31.98; trim 2024-10-04 $39.76; sell 2025-01-08 $67.84; sold 2025-01-08 on Sell if down 20% from the high since we bought and up 1% from what we paid: **+68.5%** in 83 sessions
- AEIS: bought 2025-06-27 $132.31 (Buy if above $129.74 and on 1.5× normal volume or more and below $136.23), floor $121.73; sell 2026-01-08 $210.99; sold 2026-01-08 on Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+59.5%** in 134 sessions
- VRT: bought 2024-01-24 $52.82 (Buy if above $50.72 and on 1.5× normal volume or more and below $53.26), floor $48.59; trim 2024-02-02 $60.86; sell 2024-06-06 $87.42; sold 2024-06-06 on Sell if down 20% from the high since we bought and up 1% from what we paid: **+48.9%** in 93 sessions
- NVDA: bought 2023-05-24 $30.54 (Buy if above $29.22 and on 1.5× normal volume or more and below $30.68), floor $28.10; sell 2023-10-17 $43.94; sold 2023-10-17 on Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+43.9%** in 100 sessions
- APP: bought 2025-08-06 $390.57 (Buy if above $375.50 and on 1.5× normal volume or more and below $394.28), floor $359.32; trim 2025-08-08 $455.08; sell 2025-10-06 $596.49; sold 2025-10-06 on Sell if down 20% from the high since we bought and up 1% from what we paid: **+40.8%** in 42 sessions
- …
- APH: bought 2025-01-22 $38.92 (Buy if above $37.89 and on 1.5× normal volume or more and below $39.78), floor $35.81; sell 2025-01-27 $35.49; sold 2025-01-27 on H1 · Sell if below {sellPrice}: **-8.8%** in 3 sessions
- FN: bought 2024-01-19 $201.96 (Buy if above $199.99 and on 1.5× normal volume or more and below $209.99), floor $185.80; sell 2024-02-06 $183.89; sold 2024-02-06 on H1 · Sell if below {sellPrice}: **-8.9%** in 12 sessions
- FTNT: bought 2023-06-05 $71.27 (Buy if above $69.68 and on 1.5× normal volume or more and below $73.16), floor $65.57; sell 2023-08-04 $60.42; sold 2023-08-04 on H1 · Sell if below {sellPrice}: **-15.2%** in 42 sessions
- PENG: bought 2025-09-11 $26.16 (Buy if above $25.94 and on 1.5× normal volume or more and below $27.24), floor $24.07; sell 2025-10-08 $22.19; sold 2025-10-08 on H1 · Sell if below {sellPrice}: **-15.2%** in 19 sessions
- WCC: bought 2024-02-12 $192.53 (Buy if above $185.73 and on 1.5× normal volume or more and below $195.02), floor $177.13; sell 2024-02-13 $152.00; sold 2024-02-13 on H1 · Sell if below {sellPrice}: **-21.1%** in 1 sessions
