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
| MA_PULLBACK | catalog | bought 2023-08-07 $315.12, sold 2023-08-16 -3.1% (H1 · Sell if below {sellPrice}); bought 2023-09-22 $315.12, sold 2023-09-26 -1.7% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | bought 2023-08-07 $315.12, sold 2023-08-16 -3.1% (H1 · Sell if below {sellPrice}); bought 2023-09-22 $315.12, sold 2023-09-26 -1.7% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 10 times (2 ended in a buy, 2 by Stop watching, 6 failing its test at a review); 2 picks.
- bought 2023-08-07 $315.12 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $305.27; sell 2023-08-16 $305.27; sold 2023-08-16 on H1 · Sell if below {sellPrice}: **-3.1%** in 7 sessions; better than 51% of this run's 671 peer picks.
- bought 2023-09-22 $315.12 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $309.72; sell 2023-09-26 $309.72; sold 2023-09-26 on H1 · Sell if below {sellPrice}: **-1.7%** in 2 sessions; better than 59% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 10 times (2 ended in a buy, 2 by Stop watching, 6 failing its test at a review); 2 picks.
- bought 2023-08-07 $315.12 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $305.27; sell 2023-08-16 $305.27; sold 2023-08-16 on H1 · Sell if below {sellPrice}: **-3.1%** in 7 sessions; better than 53% of this run's 774 peer picks.
- bought 2023-09-22 $315.12 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $309.72; sell 2023-09-26 $309.72; sold 2023-09-26 on H1 · Sell if below {sellPrice}: **-1.7%** in 2 sessions; better than 60% of this run's 774 peer picks.

## ANET

ANET moved +94.1% in early (2023), +46.9% in mid-run (apr–jul 2026), +19.2% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | bought 2023-04-26 $39.16, sold 2023-05-02 -7.2% (H1 · Sell if below {sellPrice}); bought 2023-09-28 $45.85, sold 2023-10-26 -4.0% (H1 · Sell if below {sellPrice}) | watched (2 spells), no buy fired | bought 2026-11-17 $189.91, 1 trim, sold 2026-11-20 -2.9% (H1 · Sell if below {sellPrice}) |
| MA_PULLBACK | account | bought 2023-04-26 $39.16, sold 2023-05-02 -7.2% (H1 · Sell if below {sellPrice}); bought 2023-09-28 $45.85, sold 2023-10-26 -4.0% (H1 · Sell if below {sellPrice}) | watched (2 spells), no buy fired | bought 2026-11-17 $189.91, 1 trim, sold 2026-11-20 -2.7% (H1 · Sell if below {sellPrice}) |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 18 times (6 ended in a buy, 6 by Stop watching, 6 failing its test at a review); 6 picks.
- bought 2023-04-26 $39.16 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $37.36; sell 2023-05-02 $36.33; sold 2023-05-02 on H1 · Sell if below {sellPrice}: **-7.2%** in 4 sessions; better than 14% of this run's 671 peer picks.
- bought 2023-09-28 $45.85 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $44.01; sell 2023-10-26 $44.01; sold 2023-10-26 on H1 · Sell if below {sellPrice}: **-4.0%** in 20 sessions; better than 41% of this run's 671 peer picks.
- bought 2024-08-06 $80.95 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $76.78; sell 2024-09-03 $81.68; sold 2024-09-03 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+0.9%** in 19 sessions; better than 69% of this run's 671 peer picks.
- bought 2024-09-12 $86.59 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $82.18; trim 2024-09-13 $89.99; sell 2025-01-27 $100.30; sold 2025-01-27 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+9.9%** in 92 sessions; better than 85% of this run's 671 peer picks.
- bought 2025-02-04 $112.92 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $104.64; sell 2025-02-19 $104.50; sold 2025-02-19 on H1 · Sell if below {sellPrice}: **-7.5%** in 10 sessions; better than 13% of this run's 671 peer picks.
- bought 2026-11-17 $189.91 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $177.85; trim 2026-11-17 $191.11; sell 2026-11-20 $177.85; sold 2026-11-20 on H1 · Sell if below {sellPrice}: **-2.9%** in 3 sessions; better than 52% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 18 times (6 ended in a buy, 6 by Stop watching, 6 failing its test at a review); 6 picks.
- bought 2023-04-26 $39.16 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $37.36; sell 2023-05-02 $36.33; sold 2023-05-02 on H1 · Sell if below {sellPrice}: **-7.2%** in 4 sessions; better than 4% of this run's 774 peer picks.
- bought 2023-09-28 $45.85 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $44.01; sell 2023-10-26 $44.01; sold 2023-10-26 on H1 · Sell if below {sellPrice}: **-4.0%** in 20 sessions; better than 45% of this run's 774 peer picks.
- bought 2024-08-06 $80.95 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $76.78; sell 2024-09-03 $81.68; sold 2024-09-03 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+0.9%** in 19 sessions; better than 68% of this run's 774 peer picks.
- bought 2024-09-12 $86.59 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $82.18; trim 2024-09-13 $89.99; sell 2025-01-27 $109.62; sold 2025-01-27 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+15.3%** in 92 sessions; better than 89% of this run's 774 peer picks.
- bought 2025-02-04 $112.92 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $106.14; sell 2025-02-19 $104.50; sold 2025-02-19 on H1 · Sell if below {sellPrice}: **-7.5%** in 10 sessions; better than 3% of this run's 774 peer picks.
- bought 2026-11-17 $189.91 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $178.52; trim 2026-11-17 $191.11; sell 2026-11-20 $178.52; sold 2026-11-20 on H1 · Sell if below {sellPrice}: **-2.7%** in 3 sessions; better than 56% of this run's 774 peer picks.

## APP

APP moved +278.4% in early (2023), -0.5% in mid-run (apr–jul 2026), +86.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | 3 picks, 0 of 3 sold up, -12.5% compounded | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | 3 picks, 0 of 3 sold up, -12.5% compounded | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 12 times (5 ended in a buy, 2 by Stop watching, 5 failing its test at a review); 5 picks.
- bought 2023-10-16 $38.91 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $37.39; sell 2023-10-23 $37.05; sold 2023-10-23 on H1 · Sell if below {sellPrice}: **-4.8%** in 5 sessions; better than 30% of this run's 671 peer picks.
- bought 2023-11-09 $40.60 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $38.23; sell 2023-11-09 $39.68; sold 2023-11-09 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-2.3%** in 0 sessions; better than 56% of this run's 671 peer picks.
- bought 2023-11-17 $39.32 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $37.01; sell 2023-12-01 $37.01; sold 2023-12-01 on H1 · Sell if below {sellPrice}: **-5.9%** in 9 sessions; better than 21% of this run's 671 peer picks.
- bought 2024-06-12 $78.92 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $73.30; trim 2024-07-05 $88.50; sell 2024-07-25 $73.30; sold 2024-07-25 on H1 · Sell if below {sellPrice}: **+2.5%** in 29 sessions; better than 75% of this run's 671 peer picks.
- bought 2025-10-22 $568.73 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $525.73; sell 2025-11-11 $594.91; sold 2025-11-11 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+4.6%** in 14 sessions; better than 79% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 13 times (6 ended in a buy, 2 by Stop watching, 5 failing its test at a review); 6 picks.
- bought 2023-10-16 $38.91 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $37.39; sell 2023-10-23 $37.05; sold 2023-10-23 on H1 · Sell if below {sellPrice}: **-4.8%** in 5 sessions; better than 34% of this run's 774 peer picks.
- bought 2023-11-09 $40.60 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $38.23; sell 2023-11-09 $39.68; sold 2023-11-09 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-2.3%** in 0 sessions; better than 58% of this run's 774 peer picks.
- bought 2023-11-17 $39.32 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $37.01; sell 2023-12-01 $37.01; sold 2023-12-01 on H1 · Sell if below {sellPrice}: **-5.9%** in 9 sessions; better than 25% of this run's 774 peer picks.
- bought 2024-06-12 $78.92 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $74.18; sell 2024-06-12 $74.18; sold 2024-06-12 on H1 · Sell if below {sellPrice}: **-6.0%** in 0 sessions; better than 6% of this run's 774 peer picks.
- bought 2024-06-21 $77.95 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $73.81; trim 2024-07-05 $87.51; sell 2024-07-25 $73.81; sold 2024-07-25 on H1 · Sell if below {sellPrice}: **+3.5%** in 23 sessions; better than 75% of this run's 774 peer picks.
- bought 2025-10-22 $568.73 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $534.61; sell 2025-11-11 $594.91; sold 2025-11-11 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+4.6%** in 14 sessions; better than 77% of this run's 774 peer picks.

## ASML

ASML moved — in early (2023), — in mid-run (apr–jul 2026), — in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | not watched: outside the floors | not watched: outside the floors | not watched: outside the floors |
| MA_PULLBACK | account | not watched: outside the floors | not watched: outside the floors | not watched: outside the floors |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 0 times (0 ended in a buy, 0 by Stop watching, 0 failing its test at a review); 0 picks.

**MA_PULLBACK, as the account runs it:** watched 0 times (0 ended in a buy, 0 by Stop watching, 0 failing its test at a review); 0 picks.

## AXGN

AXGN moved -31.6% in early (2023), +27.4% in mid-run (apr–jul 2026), +25.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | not watched: outside the floors | bought 2026-04-13 $32.28, 1 trim, held through, sold 2026-09-10 +17.8% | watched (1 spell), no buy fired |
| MA_PULLBACK | account | not watched: outside the floors | bought 2026-04-13 $32.28, 1 trim, sold 2026-05-27 +13.4% (Sell if down 15% from the high since we bought and up 1% from what we paid); bought 2026-07-09 $43.25, sold 2026-07-10 -6.0% (H1 · Sell if below {sellPrice}) | watched (1 spell), no buy fired |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 7 times (5 ended in a buy, 0 by Stop watching, 1 failing its test at a review, one still open); 5 picks.
- bought 2026-02-13 $32.94 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $30.60; sell 2026-02-24 $29.62; sold 2026-02-24 on H1 · Sell if below {sellPrice}: **-10.1%** in 6 sessions; better than 2% of this run's 671 peer picks.
- bought 2026-03-17 $33.17 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $30.88; sell 2026-03-18 $30.88; sold 2026-03-18 on H1 · Sell if below {sellPrice}: **-6.9%** in 1 sessions; better than 16% of this run's 671 peer picks.
- bought 2026-03-25 $32.94 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $30.95; sell 2026-03-27 $30.95; sold 2026-03-27 on H1 · Sell if below {sellPrice}: **-6.0%** in 2 sessions; better than 21% of this run's 671 peer picks.
- bought 2026-04-13 $32.28 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $30.50; trim 2026-04-14 $34.22; sell 2026-09-10 $41.85; sold 2026-09-10 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+17.8%** in 104 sessions; better than 92% of this run's 671 peer picks.
- bought 2026-09-17 $45.91 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $42.64; sell 2026-09-24 $42.64; sold 2026-09-24 on H1 · Sell if below {sellPrice}: **-7.1%** in 5 sessions; better than 15% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 9 times (6 ended in a buy, 1 by Stop watching, 1 failing its test at a review, one still open); 6 picks.
- bought 2026-02-13 $32.94 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $30.96; sell 2026-02-24 $29.62; sold 2026-02-24 on H1 · Sell if below {sellPrice}: **-10.1%** in 6 sessions; better than 2% of this run's 774 peer picks.
- bought 2026-03-17 $33.17 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $31.18; sell 2026-03-18 $31.18; sold 2026-03-18 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 6% of this run's 774 peer picks.
- bought 2026-03-25 $32.94 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $30.96; sell 2026-03-27 $30.96; sold 2026-03-27 on H1 · Sell if below {sellPrice}: **-6.0%** in 2 sessions; better than 6% of this run's 774 peer picks.
- bought 2026-04-13 $32.28 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $30.50; trim 2026-04-14 $34.22; sell 2026-05-27 $38.96; sold 2026-05-27 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+13.4%** in 31 sessions; better than 87% of this run's 774 peer picks.
- bought 2026-07-09 $43.25 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $40.66; sell 2026-07-10 $40.66; sold 2026-07-10 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 6% of this run's 774 peer picks.
- bought 2026-09-17 $45.91 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $43.16; sell 2026-09-24 $43.16; sold 2026-09-24 on H1 · Sell if below {sellPrice}: **-6.0%** in 5 sessions; better than 6% of this run's 774 peer picks.

## CELH

CELH moved +57.2% in early (2023), -17.7% in mid-run (apr–jul 2026), +8.8% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | 4 picks, 0 of 4 sold up, -14.3% compounded | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | 4 picks, 0 of 4 sold up, -21.2% compounded | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 13 times (6 ended in a buy, 4 by Stop watching, 3 failing its test at a review); 6 picks.
- bought 2023-01-04 $34.19 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $31.45; sell 2023-01-18 $33.94; sold 2023-01-18 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-0.7%** in 9 sessions; better than 63% of this run's 671 peer picks.
- bought 2023-08-04 $48.27 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $45.79; sell 2023-08-07 $45.79; sold 2023-08-07 on H1 · Sell if below {sellPrice}: **-5.1%** in 1 sessions; better than 27% of this run's 671 peer picks.
- bought 2023-11-07 $59.80 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $55.79; sell 2023-11-07 $58.05; sold 2023-11-07 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-2.9%** in 0 sessions; better than 52% of this run's 671 peer picks.
- bought 2023-11-10 $58.70 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $55.02; sell 2023-11-13 $55.02; sold 2023-11-13 on H1 · Sell if below {sellPrice}: **-6.3%** in 1 sessions; better than 19% of this run's 671 peer picks.
- bought 2024-05-10 $83.03 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $76.79; trim 2024-05-10 $85.75; sell 2024-06-03 $76.79; sold 2024-06-03 on H1 · Sell if below {sellPrice}: **-2.1%** in 15 sessions; better than 57% of this run's 671 peer picks.
- bought 2025-11-04 $59.84 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $56.91; sell 2025-11-06 $47.60; sold 2025-11-06 on H1 · Sell if below {sellPrice}: **-20.5%** in 2 sessions; better than 1% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 15 times (7 ended in a buy, 5 by Stop watching, 3 failing its test at a review); 7 picks.
- bought 2023-01-04 $34.19 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $32.14; sell 2023-01-10 $32.14; sold 2023-01-10 on H1 · Sell if below {sellPrice}: **-6.0%** in 4 sessions; better than 6% of this run's 774 peer picks.
- bought 2023-08-04 $48.27 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $45.79; sell 2023-08-07 $45.79; sold 2023-08-07 on H1 · Sell if below {sellPrice}: **-5.1%** in 1 sessions; better than 31% of this run's 774 peer picks.
- bought 2023-11-07 $59.80 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $56.21; sell 2023-11-07 $56.21; sold 2023-11-07 on H1 · Sell if below {sellPrice}: **-6.0%** in 0 sessions; better than 6% of this run's 774 peer picks.
- bought 2023-11-10 $58.70 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $55.18; sell 2023-11-13 $55.18; sold 2023-11-13 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 6% of this run's 774 peer picks.
- bought 2024-05-10 $83.03 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $78.05; trim 2024-05-10 $85.75; sell 2024-05-28 $78.05; sold 2024-05-28 on H1 · Sell if below {sellPrice}: **-1.4%** in 11 sessions; better than 61% of this run's 774 peer picks.
- bought 2024-05-30 $80.61 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $75.77; sell 2024-06-03 $75.77; sold 2024-06-03 on H1 · Sell if below {sellPrice}: **-6.0%** in 2 sessions; better than 6% of this run's 774 peer picks.
- bought 2025-11-04 $59.84 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $56.91; sell 2025-11-06 $47.60; sold 2025-11-06 on H1 · Sell if below {sellPrice}: **-20.5%** in 2 sessions; better than 1% of this run's 774 peer picks.

## CRDO

CRDO moved +46.3% in early (2023), +120.5% in mid-run (apr–jul 2026), -16.4% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | watched (4 spells), no buy fired | bought 2026-07-21 $224.65, sold 2026-07-27 -8.0% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | watched (4 spells), no buy fired | bought 2026-07-21 $224.65, sold 2026-07-24 -6.0% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 17 times (9 ended in a buy, 4 by Stop watching, 4 failing its test at a review); 9 picks.
- bought 2024-01-08 $17.71 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $16.82; trim 2024-01-19 $20.77; sell 2024-04-15 $19.44; sold 2024-04-15 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+13.5%** in 67 sessions; better than 89% of this run's 671 peer picks.
- bought 2024-07-31 $27.24 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $25.64; sell 2024-08-02 $25.18; sold 2024-08-02 on H1 · Sell if below {sellPrice}: **-7.6%** in 2 sessions; better than 13% of this run's 671 peer picks.
- bought 2025-02-13 $72.06 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $66.30; sell 2025-02-14 $66.30; sold 2025-02-14 on H1 · Sell if below {sellPrice}: **-8.0%** in 1 sessions; better than 4% of this run's 671 peer picks.
- bought 2025-02-21 $72.15 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $66.38; sell 2025-02-24 $64.95; sold 2025-02-24 on H1 · Sell if below {sellPrice}: **-10.0%** in 1 sessions; better than 2% of this run's 671 peer picks.
- bought 2025-10-23 $138.57 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $127.48; trim 2025-10-24 $157.35; sell 2025-11-20 $134.73; sold 2025-11-20 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+5.4%** in 20 sessions; better than 80% of this run's 671 peer picks.
- bought 2026-01-16 $150.89 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $139.45; trim 2026-01-20 $156.09; sell 2026-01-21 $139.45; sold 2026-01-21 on H1 · Sell if below {sellPrice}: **-2.1%** in 2 sessions; better than 57% of this run's 671 peer picks.
- bought 2026-07-21 $224.65 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $206.68; sell 2026-07-27 $206.68; sold 2026-07-27 on H1 · Sell if below {sellPrice}: **-8.0%** in 4 sessions; better than 4% of this run's 671 peer picks.
- bought 2026-08-06 $230.86 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $212.39; trim 2026-08-07 $241.14; sell 2026-08-24 $212.39; sold 2026-08-24 on H1 · Sell if below {sellPrice}: **-1.8%** in 12 sessions; better than 58% of this run's 671 peer picks.
- bought 2026-08-31 $235.08 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $216.27; sell 2026-09-01 $216.27; sold 2026-09-01 on H1 · Sell if below {sellPrice}: **-8.0%** in 1 sessions; better than 4% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 20 times (11 ended in a buy, 4 by Stop watching, 5 failing its test at a review); 11 picks.
- bought 2024-01-08 $17.71 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $16.82; trim 2024-01-19 $20.77; sell 2024-03-12 $20.31; sold 2024-03-12 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+16.0%** in 44 sessions; better than 90% of this run's 774 peer picks.
- bought 2024-03-28 $21.41 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $20.24; sell 2024-04-15 $20.24; sold 2024-04-15 on H1 · Sell if below {sellPrice}: **-5.5%** in 11 sessions; better than 28% of this run's 774 peer picks.
- bought 2024-07-31 $27.24 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $25.64; sell 2024-08-02 $25.18; sold 2024-08-02 on H1 · Sell if below {sellPrice}: **-7.6%** in 2 sessions; better than 3% of this run's 774 peer picks.
- bought 2025-02-13 $72.06 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $67.74; sell 2025-02-14 $67.74; sold 2025-02-14 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 6% of this run's 774 peer picks.
- bought 2025-02-21 $72.15 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $67.82; sell 2025-02-21 $67.82; sold 2025-02-21 on H1 · Sell if below {sellPrice}: **-6.0%** in 0 sessions; better than 6% of this run's 774 peer picks.
- bought 2025-10-23 $138.57 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $130.26; trim 2025-10-24 $157.35; sell 2025-11-04 $164.47; sold 2025-11-04 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+16.1%** in 8 sessions; better than 90% of this run's 774 peer picks.
- bought 2025-11-14 $151.40 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $142.32; sell 2025-11-17 $142.00; sold 2025-11-17 on H1 · Sell if below {sellPrice}: **-6.2%** in 1 sessions; better than 6% of this run's 774 peer picks.
- bought 2026-01-16 $150.89 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $141.84; trim 2026-01-20 $156.09; sell 2026-01-21 $141.84; sold 2026-01-21 on H1 · Sell if below {sellPrice}: **-1.3%** in 2 sessions; better than 62% of this run's 774 peer picks.
- bought 2026-07-21 $224.65 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $211.17; sell 2026-07-24 $211.17; sold 2026-07-24 on H1 · Sell if below {sellPrice}: **-6.0%** in 3 sessions; better than 6% of this run's 774 peer picks.
- bought 2026-08-06 $230.86 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $217.01; trim 2026-08-07 $241.14; sell 2026-08-18 $243.30; sold 2026-08-18 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+4.9%** in 8 sessions; better than 78% of this run's 774 peer picks.
- bought 2026-08-31 $235.08 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $220.98; sell 2026-09-01 $220.00; sold 2026-09-01 on H1 · Sell if below {sellPrice}: **-6.4%** in 1 sessions; better than 5% of this run's 774 peer picks.

## CRWD

CRWD moved +142.5% in early (2023), +95.6% in mid-run (apr–jul 2026), -3.7% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | watched (1 spell), no buy fired | bought 2026-07-28 $181.91, held through, sold 2026-10-16 +22.3% | bought 2026-11-03 $244.23, sold 2026-11-05 -6.6% (H1 · Sell if below {sellPrice}) |
| MA_PULLBACK | account | watched (1 spell), no buy fired | bought 2026-07-28 $181.91, held through, sold 2026-08-20 +12.9% | bought 2026-11-03 $244.23, sold 2026-11-05 -6.0% (H1 · Sell if below {sellPrice}) |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 9 times (6 ended in a buy, 1 by Stop watching, 2 failing its test at a review); 6 picks.
- bought 2024-04-05 $78.07 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $74.94; sell 2024-04-15 $74.94; sold 2024-04-15 on H1 · Sell if below {sellPrice}: **-4.0%** in 6 sessions; better than 41% of this run's 671 peer picks.
- bought 2024-05-08 $78.92 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $75.48; trim 2024-05-15 $83.46; sell 2024-05-30 $78.98; sold 2024-05-30 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+2.9%** in 15 sessions; better than 76% of this run's 671 peer picks.
- bought 2025-07-18 $118.63 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $113.80; sell 2025-07-23 $113.80; sold 2025-07-23 on H1 · Sell if below {sellPrice}: **-4.1%** in 3 sessions; better than 39% of this run's 671 peer picks.
- bought 2025-11-24 $124.54 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $119.65; sell 2025-12-17 $119.65; sold 2025-12-17 on H1 · Sell if below {sellPrice}: **-3.9%** in 16 sessions; better than 43% of this run's 671 peer picks.
- bought 2026-07-28 $181.91 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $169.07; trim 2026-08-05 $217.50; sell 2026-10-16 $227.39; sold 2026-10-16 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+22.3%** in 57 sessions; better than 93% of this run's 671 peer picks.
- bought 2026-11-03 $244.23 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $228.00; sell 2026-11-05 $228.00; sold 2026-11-05 on H1 · Sell if below {sellPrice}: **-6.6%** in 2 sessions; better than 18% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 10 times (6 ended in a buy, 2 by Stop watching, 2 failing its test at a review); 6 picks.
- bought 2024-04-05 $78.07 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $74.94; sell 2024-04-15 $74.94; sold 2024-04-15 on H1 · Sell if below {sellPrice}: **-4.0%** in 6 sessions; better than 45% of this run's 774 peer picks.
- bought 2024-05-08 $78.92 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $75.48; trim 2024-05-15 $83.46; sell 2024-05-30 $78.98; sold 2024-05-30 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+2.9%** in 15 sessions; better than 74% of this run's 774 peer picks.
- bought 2025-07-18 $118.63 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $113.80; sell 2025-07-23 $113.80; sold 2025-07-23 on H1 · Sell if below {sellPrice}: **-4.1%** in 3 sessions; better than 43% of this run's 774 peer picks.
- bought 2025-11-24 $124.54 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $119.65; sell 2025-12-17 $119.65; sold 2025-12-17 on H1 · Sell if below {sellPrice}: **-3.9%** in 16 sessions; better than 46% of this run's 774 peer picks.
- bought 2026-07-28 $181.91 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $171.00; trim 2026-08-05 $217.50; sell 2026-08-20 $193.37; sold 2026-08-20 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+12.9%** in 17 sessions; better than 87% of this run's 774 peer picks.
- bought 2026-11-03 $244.23 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $229.58; sell 2026-11-05 $229.58; sold 2026-11-05 on H1 · Sell if below {sellPrice}: **-6.0%** in 2 sessions; better than 6% of this run's 774 peer picks.

## CSCO

CSCO moved +6.0% in early (2023), +49.5% in mid-run (apr–jul 2026), +0.1% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | watched (3 spells), no buy fired | bought 2026-07-08 $112.91, sold 2026-07-16 -4.2% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | watched (3 spells), no buy fired | bought 2026-07-08 $112.91, sold 2026-07-16 -4.2% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 15 times (8 ended in a buy, 2 by Stop watching, 5 failing its test at a review); 8 picks.
- bought 2024-12-19 $58.11 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $56.50; trim 2025-01-15 $60.23; sell 2025-01-27 $59.08; sold 2025-01-27 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+2.7%** in 23 sessions; better than 75% of this run's 671 peer picks.
- bought 2025-01-29 $60.02 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $58.12; trim 2025-01-29 $60.19; sell 2025-04-03 $58.12; sold 2025-04-03 on H1 · Sell if below {sellPrice}: **-1.4%** in 45 sessions; better than 61% of this run's 671 peer picks.
- bought 2025-05-08 $60.17 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $58.05; trim 2025-05-13 $62.04; sell 2025-08-15 $66.20; sold 2025-08-15 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+6.6%** in 68 sessions; better than 81% of this run's 671 peer picks.
- bought 2026-01-27 $77.78 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $75.15; sell 2026-02-12 $75.15; sold 2026-02-12 on H1 · Sell if below {sellPrice}: **-3.4%** in 12 sessions; better than 48% of this run's 671 peer picks.
- bought 2026-03-10 $77.14 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $74.89; sell 2026-03-20 $77.65; sold 2026-03-20 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+0.7%** in 8 sessions; better than 68% of this run's 671 peer picks.
- bought 2026-03-24 $79.61 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $76.39; trim 2026-03-25 $81.17; sell 2026-03-31 $76.39; sold 2026-03-31 on H1 · Sell if below {sellPrice}: **-1.0%** in 5 sessions; better than 62% of this run's 671 peer picks.
- bought 2026-07-08 $112.91 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $108.19; sell 2026-07-16 $108.19; sold 2026-07-16 on H1 · Sell if below {sellPrice}: **-4.2%** in 6 sessions; better than 37% of this run's 671 peer picks.
- bought 2026-10-19 $109.39 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $106.36; sell 2026-10-20 $106.11; sold 2026-10-20 on H1 · Sell if below {sellPrice}: **-3.0%** in 1 sessions; better than 52% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 15 times (8 ended in a buy, 2 by Stop watching, 5 failing its test at a review); 8 picks.
- bought 2024-12-19 $58.11 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $56.50; trim 2025-01-15 $60.23; sell 2025-01-27 $59.08; sold 2025-01-27 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+2.7%** in 23 sessions; better than 73% of this run's 774 peer picks.
- bought 2025-01-29 $60.02 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $58.12; trim 2025-01-29 $60.19; sell 2025-04-03 $58.12; sold 2025-04-03 on H1 · Sell if below {sellPrice}: **-1.4%** in 45 sessions; better than 61% of this run's 774 peer picks.
- bought 2025-05-08 $60.17 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $58.05; trim 2025-05-13 $62.04; sell 2025-08-15 $66.20; sold 2025-08-15 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+6.6%** in 68 sessions; better than 80% of this run's 774 peer picks.
- bought 2026-01-27 $77.78 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $75.15; sell 2026-02-12 $75.15; sold 2026-02-12 on H1 · Sell if below {sellPrice}: **-3.4%** in 12 sessions; better than 51% of this run's 774 peer picks.
- bought 2026-03-10 $77.14 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $74.89; sell 2026-03-20 $77.65; sold 2026-03-20 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+0.7%** in 8 sessions; better than 67% of this run's 774 peer picks.
- bought 2026-03-24 $79.61 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $76.39; trim 2026-03-25 $81.17; sell 2026-03-31 $76.39; sold 2026-03-31 on H1 · Sell if below {sellPrice}: **-1.0%** in 5 sessions; better than 63% of this run's 774 peer picks.
- bought 2026-07-08 $112.91 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $108.19; sell 2026-07-16 $108.19; sold 2026-07-16 on H1 · Sell if below {sellPrice}: **-4.2%** in 6 sessions; better than 41% of this run's 774 peer picks.
- bought 2026-10-19 $109.39 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $106.36; sell 2026-10-20 $106.11; sold 2026-10-20 on H1 · Sell if below {sellPrice}: **-3.0%** in 1 sessions; better than 54% of this run's 774 peer picks.

## EME

EME moved +45.5% in early (2023), +8.0% in mid-run (apr–jul 2026), -0.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | 3 picks, 2 of 3 sold up, +15.5% compounded | bought 2026-06-09 $832.03, sold 2026-06-10 -3.5% (H1 · Sell if below {sellPrice}); bought 2026-06-24 $847.00, sold 2026-06-26 -3.6% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | 3 picks, 2 of 3 sold up, +15.5% compounded | bought 2026-06-09 $832.03, sold 2026-06-10 -3.5% (H1 · Sell if below {sellPrice}); bought 2026-06-24 $847.00, sold 2026-06-26 -3.6% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 19 times (11 ended in a buy, 3 by Stop watching, 5 failing its test at a review); 11 picks.
- bought 2023-01-06 $145.02 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $141.81; trim 2023-01-12 $151.40; sell 2023-02-09 $145.15; sold 2023-02-09 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+2.2%** in 23 sessions; better than 74% of this run's 671 peer picks.
- bought 2023-04-11 $158.30 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $152.36; sell 2023-04-26 $157.86; sold 2023-04-26 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-0.3%** in 11 sessions; better than 65% of this run's 671 peer picks.
- bought 2023-05-25 $163.30 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $158.31; trim 2023-06-06 $174.05; sell 2023-10-18 $196.45; sold 2023-10-18 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+13.4%** in 100 sessions; better than 88% of this run's 671 peer picks.
- bought 2024-06-28 $374.08 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $361.46; sell 2024-07-01 $361.46; sold 2024-07-01 on H1 · Sell if below {sellPrice}: **-3.4%** in 1 sessions; better than 48% of this run's 671 peer picks.
- bought 2024-07-18 $370.56 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $358.94; sell 2024-07-24 $358.94; sold 2024-07-24 on H1 · Sell if below {sellPrice}: **-3.1%** in 4 sessions; better than 51% of this run's 671 peer picks.
- bought 2024-12-11 $482.34 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $459.90; sell 2024-12-20 $458.61; sold 2024-12-20 on H1 · Sell if below {sellPrice}: **-4.9%** in 7 sessions; better than 29% of this run's 671 peer picks.
- bought 2025-11-10 $664.52 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $632.55; sell 2025-11-13 $632.55; sold 2025-11-13 on H1 · Sell if below {sellPrice}: **-4.8%** in 3 sessions; better than 30% of this run's 671 peer picks.
- bought 2026-03-09 $712.85 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $683.25; sell 2026-03-20 $724.93; sold 2026-03-20 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+1.7%** in 9 sessions; better than 71% of this run's 671 peer picks.
- bought 2026-03-27 $733.57 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $705.35; sell 2026-03-30 $705.35; sold 2026-03-30 on H1 · Sell if below {sellPrice}: **-3.8%** in 1 sessions; better than 44% of this run's 671 peer picks.
- bought 2026-06-09 $832.03 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $803.26; sell 2026-06-10 $803.26; sold 2026-06-10 on H1 · Sell if below {sellPrice}: **-3.5%** in 1 sessions; better than 47% of this run's 671 peer picks.
- bought 2026-06-24 $847.00 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $816.20; sell 2026-06-26 $816.20; sold 2026-06-26 on H1 · Sell if below {sellPrice}: **-3.6%** in 2 sessions; better than 46% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 19 times (11 ended in a buy, 3 by Stop watching, 5 failing its test at a review); 11 picks.
- bought 2023-01-06 $145.02 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $141.81; trim 2023-01-12 $151.40; sell 2023-02-09 $145.15; sold 2023-02-09 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+2.2%** in 23 sessions; better than 72% of this run's 774 peer picks.
- bought 2023-04-11 $158.30 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $152.36; sell 2023-04-26 $157.86; sold 2023-04-26 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-0.3%** in 11 sessions; better than 65% of this run's 774 peer picks.
- bought 2023-05-25 $163.30 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $158.31; trim 2023-06-06 $174.05; sell 2023-10-18 $196.45; sold 2023-10-18 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+13.4%** in 100 sessions; better than 87% of this run's 774 peer picks.
- bought 2024-06-28 $374.08 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $361.46; sell 2024-07-01 $361.46; sold 2024-07-01 on H1 · Sell if below {sellPrice}: **-3.4%** in 1 sessions; better than 51% of this run's 774 peer picks.
- bought 2024-07-18 $370.56 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $358.94; sell 2024-07-24 $358.94; sold 2024-07-24 on H1 · Sell if below {sellPrice}: **-3.1%** in 4 sessions; better than 53% of this run's 774 peer picks.
- bought 2024-12-11 $482.34 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $459.90; sell 2024-12-20 $458.61; sold 2024-12-20 on H1 · Sell if below {sellPrice}: **-4.9%** in 7 sessions; better than 32% of this run's 774 peer picks.
- bought 2025-11-10 $664.52 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $632.55; sell 2025-11-13 $632.55; sold 2025-11-13 on H1 · Sell if below {sellPrice}: **-4.8%** in 3 sessions; better than 34% of this run's 774 peer picks.
- bought 2026-03-09 $712.85 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $683.25; sell 2026-03-20 $724.93; sold 2026-03-20 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+1.7%** in 9 sessions; better than 70% of this run's 774 peer picks.
- bought 2026-03-27 $733.57 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $705.35; sell 2026-03-30 $705.35; sold 2026-03-30 on H1 · Sell if below {sellPrice}: **-3.8%** in 1 sessions; better than 47% of this run's 774 peer picks.
- bought 2026-06-09 $832.03 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $803.26; sell 2026-06-10 $803.26; sold 2026-06-10 on H1 · Sell if below {sellPrice}: **-3.5%** in 1 sessions; better than 50% of this run's 774 peer picks.
- bought 2026-06-24 $847.00 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $816.20; sell 2026-06-26 $816.20; sold 2026-06-26 on H1 · Sell if below {sellPrice}: **-3.6%** in 2 sessions; better than 49% of this run's 774 peer picks.

## ENPH

ENPH moved -50.1% in early (2023), -0.7% in mid-run (apr–jul 2026), -19.0% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | not watched: passed its test 0 of 250 mornings checked | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | not watched: passed its test 0 of 250 mornings checked | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 1 time (0 ended in a buy, 0 by Stop watching, 1 failing its test at a review); 0 picks.

**MA_PULLBACK, as the account runs it:** watched 1 time (0 ended in a buy, 0 by Stop watching, 1 failing its test at a review); 0 picks.

## FIVE

FIVE moved +20.5% in early (2023), -5.0% in mid-run (apr–jul 2026), -10.8% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | bought 2023-03-13 $198.00, sold 2023-03-16 -4.0% (H1 · Sell if below {sellPrice}); bought 2023-03-21 $201.59, 1 trim, sold 2023-04-17 +1.9% (H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close) | held from 2025-11-14, sold 2026-05-11 +26.1% (H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close) | bought 2026-11-18 $234.39, sold 2026-11-20 -5.4% (H1 · Sell if below {sellPrice}) |
| MA_PULLBACK | account | bought 2023-03-13 $198.00, sold 2023-03-16 -4.0% (H1 · Sell if below {sellPrice}); bought 2023-03-21 $201.59, 1 trim, sold 2023-04-17 +1.9% (H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close) | held from 2025-11-14, sold 2026-05-11 +28.0% (Sell if down 15% from the high since we bought and up 1% from what we paid) | bought 2026-11-18 $234.39, sold 2026-11-20 -5.4% (H1 · Sell if below {sellPrice}) |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 8 times (6 ended in a buy, 0 by Stop watching, 2 failing its test at a review); 6 picks.
- bought 2023-03-13 $198.00 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $189.99; sell 2023-03-16 $189.99; sold 2023-03-16 on H1 · Sell if below {sellPrice}: **-4.0%** in 3 sessions; better than 41% of this run's 671 peer picks.
- bought 2023-03-21 $201.59 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $191.83; trim 2023-04-03 $208.44; sell 2023-04-17 $202.50; sold 2023-04-17 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+1.9%** in 18 sessions; better than 72% of this run's 671 peer picks.
- bought 2025-09-15 $141.88 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $133.91; trim 2025-09-18 $155.34; sell 2025-10-10 $138.49; sold 2025-10-10 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+3.5%** in 19 sessions; better than 77% of this run's 671 peer picks.
- bought 2025-11-07 $151.74 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $145.54; sell 2025-11-11 $145.54; sold 2025-11-11 on H1 · Sell if below {sellPrice}: **-4.1%** in 2 sessions; better than 39% of this run's 671 peer picks.
- bought 2025-11-14 $149.55 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $143.15; trim 2025-12-05 $168.98; sell 2026-05-11 $208.15; sold 2026-05-11 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+26.1%** in 120 sessions; better than 95% of this run's 671 peer picks.
- bought 2026-11-18 $234.39 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $221.65; sell 2026-11-20 $221.65; sold 2026-11-20 on H1 · Sell if below {sellPrice}: **-5.4%** in 2 sessions; better than 24% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 8 times (6 ended in a buy, 0 by Stop watching, 2 failing its test at a review); 6 picks.
- bought 2023-03-13 $198.00 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $189.99; sell 2023-03-16 $189.99; sold 2023-03-16 on H1 · Sell if below {sellPrice}: **-4.0%** in 3 sessions; better than 45% of this run's 774 peer picks.
- bought 2023-03-21 $201.59 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $191.83; trim 2023-04-03 $208.44; sell 2023-04-17 $202.50; sold 2023-04-17 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+1.9%** in 18 sessions; better than 71% of this run's 774 peer picks.
- bought 2025-09-15 $141.88 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $133.91; trim 2025-09-18 $155.34; sell 2025-10-10 $138.49; sold 2025-10-10 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+3.5%** in 19 sessions; better than 75% of this run's 774 peer picks.
- bought 2025-11-07 $151.74 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $145.54; sell 2025-11-11 $145.54; sold 2025-11-11 on H1 · Sell if below {sellPrice}: **-4.1%** in 2 sessions; better than 43% of this run's 774 peer picks.
- bought 2025-11-14 $149.55 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $143.15; trim 2025-12-05 $168.98; sell 2026-05-11 $213.89; sold 2026-05-11 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+28.0%** in 120 sessions; better than 96% of this run's 774 peer picks.
- bought 2026-11-18 $234.39 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $221.65; sell 2026-11-20 $221.65; sold 2026-11-20 on H1 · Sell if below {sellPrice}: **-5.4%** in 2 sessions; better than 28% of this run's 774 peer picks.

## FSLR

FSLR moved +15.0% in early (2023), +7.0% in mid-run (apr–jul 2026), -14.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | bought 2023-02-10 $165.58, 1 trim, sold 2023-04-26 +15.3% (H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close); bought 2023-08-03 $196.22, 1 trim, sold 2023-08-17 +1.2% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | bought 2023-02-10 $165.58, 1 trim, sold 2023-04-26 +15.3% (H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close); bought 2023-08-03 $196.22, 1 trim, sold 2023-08-17 +1.2% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 7 times (2 ended in a buy, 2 by Stop watching, 3 failing its test at a review); 2 picks.
- bought 2023-02-10 $165.58 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $155.65; trim 2023-03-01 $182.35; sell 2023-04-26 $199.51; sold 2023-04-26 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+15.3%** in 51 sessions; better than 90% of this run's 671 peer picks.
- bought 2023-08-03 $196.22 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $185.70; trim 2023-08-14 $211.28; sell 2023-08-17 $185.70; sold 2023-08-17 on H1 · Sell if below {sellPrice}: **+1.2%** in 10 sessions; better than 70% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 7 times (2 ended in a buy, 2 by Stop watching, 3 failing its test at a review); 2 picks.
- bought 2023-02-10 $165.58 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $155.65; trim 2023-03-01 $182.35; sell 2023-04-26 $199.51; sold 2023-04-26 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+15.3%** in 51 sessions; better than 89% of this run's 774 peer picks.
- bought 2023-08-03 $196.22 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $185.70; trim 2023-08-14 $211.28; sell 2023-08-17 $185.70; sold 2023-08-17 on H1 · Sell if below {sellPrice}: **+1.2%** in 10 sessions; better than 69% of this run's 774 peer picks.

## GEV

GEV moved — in early (2023), +13.4% in mid-run (apr–jul 2026), -6.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | not watched: outside the floors | bought 2026-06-24 $1046.16, 1 trim, sold 2026-07-22 -0.6% (H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close) | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | not watched: outside the floors | bought 2026-06-24 $1046.16, 1 trim, sold 2026-07-17 -0.7% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 7 times (2 ended in a buy, 3 by Stop watching, 2 failing its test at a review); 2 picks.
- bought 2025-09-09 $606.35 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $572.89; trim 2025-09-11 $648.75; sell 2025-10-21 $585.33; sold 2025-10-21 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+1.8%** in 30 sessions; better than 72% of this run's 671 peer picks.
- bought 2026-06-24 $1046.16 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $975.61; trim 2026-06-25 $1095.00; sell 2026-07-22 $985.03; sold 2026-07-22 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-0.6%** in 19 sessions; better than 64% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 8 times (2 ended in a buy, 4 by Stop watching, 2 failing its test at a review); 2 picks.
- bought 2025-09-09 $606.35 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $572.89; trim 2025-09-11 $648.75; sell 2025-10-21 $585.33; sold 2025-10-21 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+1.8%** in 30 sessions; better than 71% of this run's 774 peer picks.
- bought 2026-06-24 $1046.16 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $983.39; trim 2026-06-25 $1095.00; sell 2026-07-17 $983.39; sold 2026-07-17 on H1 · Sell if below {sellPrice}: **-0.7%** in 16 sessions; better than 64% of this run's 774 peer picks.

## HIMS

HIMS moved +38.8% in early (2023), +33.8% in mid-run (apr–jul 2026), -38.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | bought 2023-04-12 $9.65, 1 trim, sold 2023-05-24 +1.8% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | bought 2023-04-12 $9.65, 1 trim, sold 2023-05-09 +9.5% (Sell if down 15% from the high since we bought and up 1% from what we paid); bought 2023-05-19 $10.37, sold 2023-05-19 -5.6% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 9 times (3 ended in a buy, 3 by Stop watching, 3 failing its test at a review); 3 picks.
- bought 2023-04-12 $9.65 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $8.99; trim 2023-04-18 $10.65; sell 2023-05-24 $8.99; sold 2023-05-24 on H1 · Sell if below {sellPrice}: **+1.8%** in 30 sessions; better than 72% of this run's 671 peer picks.
- bought 2024-08-01 $21.45 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $19.73; sell 2024-08-01 $19.73; sold 2024-08-01 on H1 · Sell if below {sellPrice}: **-8.0%** in 0 sessions; better than 4% of this run's 671 peer picks.
- bought 2024-12-31 $25.63 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $23.58; trim 2025-01-30 $33.14; sell 2025-06-23 $41.98; sold 2025-06-23 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+46.5%** in 117 sessions; better than 98% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 12 times (4 ended in a buy, 4 by Stop watching, 4 failing its test at a review); 4 picks.
- bought 2023-04-12 $9.65 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $9.07; trim 2023-04-18 $10.65; sell 2023-05-09 $10.49; sold 2023-05-09 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+9.5%** in 19 sessions; better than 83% of this run's 774 peer picks.
- bought 2023-05-19 $10.37 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $9.79; sell 2023-05-19 $9.79; sold 2023-05-19 on H1 · Sell if below {sellPrice}: **-5.6%** in 0 sessions; better than 27% of this run's 774 peer picks.
- bought 2024-08-01 $21.45 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $20.16; sell 2024-08-01 $20.16; sold 2024-08-01 on H1 · Sell if below {sellPrice}: **-6.0%** in 0 sessions; better than 6% of this run's 774 peer picks.
- bought 2024-12-31 $25.63 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $24.09; sell 2025-01-10 $24.09; sold 2025-01-10 on H1 · Sell if below {sellPrice}: **-6.0%** in 6 sessions; better than 6% of this run's 774 peer picks.

## HOOD

HOOD moved +56.5% in early (2023), +24.9% in mid-run (apr–jul 2026), -11.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | not watched: passed its test 0 of 250 mornings checked | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | not watched: passed its test 0 of 250 mornings checked | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 9 times (5 ended in a buy, 1 by Stop watching, 3 failing its test at a review); 5 picks.
- bought 2024-04-22 $16.94 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $15.80; sell 2024-05-09 $17.30; sold 2024-05-09 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+2.1%** in 13 sessions; better than 73% of this run's 671 peer picks.
- bought 2024-07-25 $21.62 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $20.50; sell 2024-07-30 $20.50; sold 2024-07-30 on H1 · Sell if below {sellPrice}: **-5.2%** in 3 sessions; better than 26% of this run's 671 peer picks.
- bought 2024-11-01 $23.72 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $22.11; trim 2024-11-04 $24.13; sell 2025-02-25 $45.92; sold 2025-02-25 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+47.7%** in 76 sessions; better than 98% of this run's 671 peer picks.
- bought 2025-09-03 $101.85 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $96.29; sell 2025-09-05 $96.29; sold 2025-09-05 on H1 · Sell if below {sellPrice}: **-5.5%** in 2 sessions; better than 24% of this run's 671 peer picks.
- bought 2025-12-04 $134.98 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $124.18; sell 2025-12-11 $124.18; sold 2025-12-11 on H1 · Sell if below {sellPrice}: **-8.0%** in 5 sessions; better than 4% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 10 times (5 ended in a buy, 2 by Stop watching, 3 failing its test at a review); 5 picks.
- bought 2024-04-22 $16.94 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $15.92; sell 2024-05-09 $17.30; sold 2024-05-09 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+2.1%** in 13 sessions; better than 72% of this run's 774 peer picks.
- bought 2024-07-25 $21.62 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $20.50; sell 2024-07-30 $20.50; sold 2024-07-30 on H1 · Sell if below {sellPrice}: **-5.2%** in 3 sessions; better than 30% of this run's 774 peer picks.
- bought 2024-11-01 $23.72 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $22.30; trim 2024-11-04 $24.13; sell 2024-12-12 $36.35; sold 2024-12-12 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+27.5%** in 28 sessions; better than 96% of this run's 774 peer picks.
- bought 2025-09-03 $101.85 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $96.29; sell 2025-09-05 $96.29; sold 2025-09-05 on H1 · Sell if below {sellPrice}: **-5.5%** in 2 sessions; better than 28% of this run's 774 peer picks.
- bought 2025-12-04 $134.98 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $126.88; sell 2025-12-11 $126.88; sold 2025-12-11 on H1 · Sell if below {sellPrice}: **-6.0%** in 5 sessions; better than 6% of this run's 774 peer picks.

## KEYS

KEYS moved -7.0% in early (2023), +13.0% in mid-run (apr–jul 2026), +0.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | watched (2 spells), no buy fired | bought 2026-06-02 $334.84, sold 2026-06-09 -5.3% (H1 · Sell if below {sellPrice}); bought 2026-06-12 $343.43, 1 trim, sold 2026-06-26 +0.2% (H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close) | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | watched (2 spells), no buy fired | bought 2026-06-02 $334.84, sold 2026-06-09 -5.3% (H1 · Sell if below {sellPrice}); bought 2026-06-12 $343.43, 1 trim, sold 2026-06-26 +0.2% (H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close) | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 7 times (3 ended in a buy, 2 by Stop watching, 2 failing its test at a review); 3 picks.
- bought 2025-01-14 $162.72 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $159.10; trim 2025-01-31 $174.06; sell 2025-02-26 $159.10; sold 2025-02-26 on H1 · Sell if below {sellPrice}: **+2.4%** in 29 sessions; better than 74% of this run's 671 peer picks.
- bought 2026-06-02 $334.84 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $317.12; sell 2026-06-09 $317.12; sold 2026-06-09 on H1 · Sell if below {sellPrice}: **-5.3%** in 5 sessions; better than 25% of this run's 671 peer picks.
- bought 2026-06-12 $343.43 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $324.33; trim 2026-06-15 $359.55; sell 2026-06-26 $328.66; sold 2026-06-26 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+0.2%** in 9 sessions; better than 66% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 7 times (3 ended in a buy, 2 by Stop watching, 2 failing its test at a review); 3 picks.
- bought 2025-01-14 $162.72 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $159.10; trim 2025-01-31 $174.06; sell 2025-02-26 $159.10; sold 2025-02-26 on H1 · Sell if below {sellPrice}: **+2.4%** in 29 sessions; better than 73% of this run's 774 peer picks.
- bought 2026-06-02 $334.84 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $317.12; sell 2026-06-09 $317.12; sold 2026-06-09 on H1 · Sell if below {sellPrice}: **-5.3%** in 5 sessions; better than 29% of this run's 774 peer picks.
- bought 2026-06-12 $343.43 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $324.33; trim 2026-06-15 $359.55; sell 2026-06-26 $328.66; sold 2026-06-26 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+0.2%** in 9 sessions; better than 66% of this run's 774 peer picks.

## META

META moved +194.1% in early (2023), -2.7% in mid-run (apr–jul 2026), +6.8% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | 4 picks, 1 of 3 sold up, -6.1% compounded; one held at the window's end from 2023-12-06 | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | 4 picks, 1 of 3 sold up, -6.1% compounded; one held at the window's end from 2023-12-06 | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 10 times (8 ended in a buy, 0 by Stop watching, 2 failing its test at a review); 8 picks.
- bought 2023-08-21 $290.15 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $280.94; sell 2023-08-25 $280.94; sold 2023-08-25 on H1 · Sell if below {sellPrice}: **-3.2%** in 4 sessions; better than 50% of this run's 671 peer picks.
- bought 2023-09-06 $303.15 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $290.99; sell 2023-09-27 $290.99; sold 2023-09-27 on H1 · Sell if below {sellPrice}: **-4.0%** in 15 sessions; better than 41% of this run's 671 peer picks.
- bought 2023-10-02 $303.21 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $292.15; trim 2023-10-06 $312.87; sell 2023-10-25 $299.53; sold 2023-10-25 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+1.0%** in 17 sessions; better than 69% of this run's 671 peer picks.
- bought 2023-12-06 $321.93 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $310.19; trim 2023-12-18 $342.92; sell 2024-04-19 $481.07; sold 2024-04-19 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+28.0%** in 92 sessions; better than 95% of this run's 671 peer picks.
- bought 2024-04-24 $504.83 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $479.34; sell 2024-04-25 $421.40; sold 2024-04-25 on H1 · Sell if below {sellPrice}: **-16.5%** in 1 sessions; better than 1% of this run's 671 peer picks.
- bought 2024-08-06 $482.88 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $463.02; trim 2024-08-22 $542.81; sell 2024-12-20 $585.25; sold 2024-12-20 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+16.8%** in 96 sessions; better than 91% of this run's 671 peer picks.
- bought 2025-01-02 $591.37 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $572.96; trim 2025-01-24 $638.40; sell 2025-03-31 $563.50; sold 2025-03-31 on H1 · Sell if below {sellPrice}: **+1.6%** in 59 sessions; better than 71% of this run's 671 peer picks.
- bought 2025-09-04 $748.57 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $720.91; sell 2025-10-01 $720.91; sold 2025-10-01 on H1 · Sell if below {sellPrice}: **-3.7%** in 19 sessions; better than 45% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 11 times (8 ended in a buy, 0 by Stop watching, 3 failing its test at a review); 8 picks.
- bought 2023-08-21 $290.15 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $280.94; sell 2023-08-25 $280.94; sold 2023-08-25 on H1 · Sell if below {sellPrice}: **-3.2%** in 4 sessions; better than 53% of this run's 774 peer picks.
- bought 2023-09-06 $303.15 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $290.99; sell 2023-09-27 $290.99; sold 2023-09-27 on H1 · Sell if below {sellPrice}: **-4.0%** in 15 sessions; better than 45% of this run's 774 peer picks.
- bought 2023-10-02 $303.21 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $292.15; trim 2023-10-06 $312.87; sell 2023-10-25 $299.53; sold 2023-10-25 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+1.0%** in 17 sessions; better than 68% of this run's 774 peer picks.
- bought 2023-12-06 $321.93 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $310.19; trim 2023-12-18 $342.92; sell 2024-04-19 $481.07; sold 2024-04-19 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+28.0%** in 92 sessions; better than 96% of this run's 774 peer picks.
- bought 2024-04-24 $504.83 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $479.34; sell 2024-04-25 $421.40; sold 2024-04-25 on H1 · Sell if below {sellPrice}: **-16.5%** in 1 sessions; better than 1% of this run's 774 peer picks.
- bought 2024-08-06 $482.88 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $463.02; trim 2024-08-22 $542.81; sell 2024-12-20 $585.25; sold 2024-12-20 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+16.8%** in 96 sessions; better than 91% of this run's 774 peer picks.
- bought 2025-01-02 $591.37 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $572.96; trim 2025-01-24 $638.40; sell 2025-03-04 $629.77; sold 2025-03-04 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+7.2%** in 40 sessions; better than 81% of this run's 774 peer picks.
- bought 2025-09-04 $748.57 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $720.91; sell 2025-10-01 $720.91; sold 2025-10-01 on H1 · Sell if below {sellPrice}: **-3.7%** in 19 sessions; better than 48% of this run's 774 peer picks.

## MSFT

MSFT moved +56.8% in early (2023), +25.5% in mid-run (apr–jul 2026), -6.2% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | bought 2023-07-28 $334.03, sold 2023-08-08 -2.7% (H1 · Sell if below {sellPrice}); bought 2023-10-16 $331.05, 1 trim, held through, sold 2024-04-19 +12.4% | not watched: passed its test 0 of 84 mornings checked | bought 2026-11-12 $526.34, sold 2026-11-17 -4.6% (H1 · Sell if below {sellPrice}) |
| MA_PULLBACK | account | bought 2023-07-28 $334.03, sold 2023-08-08 -2.7% (H1 · Sell if below {sellPrice}); bought 2023-10-16 $331.05, 1 trim, held through, sold 2024-04-19 +12.4% | not watched: passed its test 0 of 84 mornings checked | bought 2026-11-12 $526.34, sold 2026-11-17 -4.6% (H1 · Sell if below {sellPrice}) |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 7 times (4 ended in a buy, 1 by Stop watching, 2 failing its test at a review); 4 picks.
- bought 2023-07-28 $334.03 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $324.87; sell 2023-08-08 $324.87; sold 2023-08-08 on H1 · Sell if below {sellPrice}: **-2.7%** in 7 sessions; better than 54% of this run's 671 peer picks.
- bought 2023-10-16 $331.05 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $318.48; trim 2023-10-25 $345.02; sell 2024-04-19 $399.12; sold 2024-04-19 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+12.4%** in 128 sessions; better than 87% of this run's 671 peer picks.
- bought 2025-08-22 $509.28 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $496.31; sell 2025-09-05 $496.31; sold 2025-09-05 on H1 · Sell if below {sellPrice}: **-2.5%** in 9 sessions; better than 55% of this run's 671 peer picks.
- bought 2026-11-12 $526.34 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $502.34; sell 2026-11-17 $502.34; sold 2026-11-17 on H1 · Sell if below {sellPrice}: **-4.6%** in 3 sessions; better than 32% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 7 times (4 ended in a buy, 1 by Stop watching, 2 failing its test at a review); 4 picks.
- bought 2023-07-28 $334.03 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $324.87; sell 2023-08-08 $324.87; sold 2023-08-08 on H1 · Sell if below {sellPrice}: **-2.7%** in 7 sessions; better than 56% of this run's 774 peer picks.
- bought 2023-10-16 $331.05 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $318.48; trim 2023-10-25 $345.02; sell 2024-04-19 $399.12; sold 2024-04-19 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+12.4%** in 128 sessions; better than 86% of this run's 774 peer picks.
- bought 2025-08-22 $509.28 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $496.31; sell 2025-09-05 $496.31; sold 2025-09-05 on H1 · Sell if below {sellPrice}: **-2.5%** in 9 sessions; better than 57% of this run's 774 peer picks.
- bought 2026-11-12 $526.34 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $502.34; sell 2026-11-17 $502.34; sold 2026-11-17 on H1 · Sell if below {sellPrice}: **-4.6%** in 3 sessions; better than 36% of this run's 774 peer picks.

## MU

MU moved +70.7% in early (2023), +143.6% in mid-run (apr–jul 2026), -12.2% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | 4 picks, 0 of 4 sold up, -14.1% compounded | watched (2 spells), no buy fired | watched (1 spell), no buy fired |
| MA_PULLBACK | account | 4 picks, 0 of 4 sold up, -14.1% compounded | watched (2 spells), no buy fired | watched (1 spell), no buy fired |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 13 times (7 ended in a buy, 1 by Stop watching, 5 failing its test at a review); 7 picks.
- bought 2023-06-26 $65.93 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $62.60; sell 2023-06-29 $64.33; sold 2023-06-29 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-2.4%** in 3 sessions; better than 56% of this run's 671 peer picks.
- bought 2023-08-10 $67.37 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $64.64; sell 2023-08-11 $64.64; sold 2023-08-11 on H1 · Sell if below {sellPrice}: **-4.1%** in 1 sessions; better than 39% of this run's 671 peer picks.
- bought 2023-09-22 $68.59 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $65.73; sell 2023-09-28 $65.73; sold 2023-09-28 on H1 · Sell if below {sellPrice}: **-4.2%** in 4 sessions; better than 37% of this run's 671 peer picks.
- bought 2023-10-02 $68.71 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $65.80; sell 2023-10-26 $65.80; sold 2023-10-26 on H1 · Sell if below {sellPrice}: **-4.2%** in 18 sessions; better than 37% of this run's 671 peer picks.
- bought 2024-07-12 $131.75 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $124.69; sell 2024-07-17 $122.58; sold 2024-07-17 on H1 · Sell if below {sellPrice}: **-7.0%** in 3 sessions; better than 16% of this run's 671 peer picks.
- bought 2025-08-22 $117.65 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $113.06; trim 2025-09-05 $128.60; sell 2026-03-30 $321.80; sold 2026-03-30 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+91.4%** in 150 sessions; better than 99% of this run's 671 peer picks.
- bought 2026-08-19 $959.36 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $886.27; trim 2026-09-04 $1011.77; sell 2026-10-15 $871.58; sold 2026-10-15 on H1 · Sell if below {sellPrice}: **-1.8%** in 40 sessions; better than 58% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 16 times (10 ended in a buy, 1 by Stop watching, 5 failing its test at a review); 10 picks.
- bought 2023-06-26 $65.93 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $62.60; sell 2023-06-29 $64.33; sold 2023-06-29 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-2.4%** in 3 sessions; better than 57% of this run's 774 peer picks.
- bought 2023-08-10 $67.37 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $64.64; sell 2023-08-11 $64.64; sold 2023-08-11 on H1 · Sell if below {sellPrice}: **-4.1%** in 1 sessions; better than 43% of this run's 774 peer picks.
- bought 2023-09-22 $68.59 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $65.73; sell 2023-09-28 $65.73; sold 2023-09-28 on H1 · Sell if below {sellPrice}: **-4.2%** in 4 sessions; better than 41% of this run's 774 peer picks.
- bought 2023-10-02 $68.71 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $65.80; sell 2023-10-26 $65.80; sold 2023-10-26 on H1 · Sell if below {sellPrice}: **-4.2%** in 18 sessions; better than 41% of this run's 774 peer picks.
- bought 2024-07-12 $131.75 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $124.69; sell 2024-07-17 $122.58; sold 2024-07-17 on H1 · Sell if below {sellPrice}: **-7.0%** in 3 sessions; better than 4% of this run's 774 peer picks.
- bought 2025-08-22 $117.65 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $113.06; trim 2025-09-05 $128.60; sell 2025-11-19 $221.49; sold 2025-11-19 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+48.8%** in 62 sessions; better than 99% of this run's 774 peer picks.
- bought 2025-11-21 $204.37 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $192.11; sell 2025-12-17 $225.04; sold 2025-12-17 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+10.1%** in 17 sessions; better than 84% of this run's 774 peer picks.
- bought 2026-03-09 $374.00 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $351.56; trim 2026-03-16 $446.16; sell 2026-03-24 $400.64; sold 2026-03-24 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+13.2%** in 11 sessions; better than 87% of this run's 774 peer picks.
- bought 2026-08-19 $959.36 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $901.80; sell 2026-08-24 $901.80; sold 2026-08-24 on H1 · Sell if below {sellPrice}: **-6.0%** in 3 sessions; better than 6% of this run's 774 peer picks.
- bought 2026-09-15 $937.50 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $881.25; trim 2026-09-21 $1044.99; sell 2026-10-15 $871.58; sold 2026-10-15 on H1 · Sell if below {sellPrice}: **+2.2%** in 22 sessions; better than 72% of this run's 774 peer picks.

## NFLX

NFLX moved +65.1% in early (2023), -25.4% in mid-run (apr–jul 2026), -2.1% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | 3 picks, 0 of 2 sold up, -5.2% compounded; one held at the window's end from 2023-10-23 | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | 3 picks, 0 of 2 sold up, -5.2% compounded; one held at the window's end from 2023-10-23 | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 14 times (7 ended in a buy, 3 by Stop watching, 4 failing its test at a review); 7 picks.
- bought 2023-08-10 $43.32 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $41.64; sell 2023-08-16 $41.64; sold 2023-08-16 on H1 · Sell if below {sellPrice}: **-3.9%** in 4 sessions; better than 43% of this run's 671 peer picks.
- bought 2023-09-01 $43.80 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $41.86; trim 2023-09-01 $44.52; sell 2023-09-13 $41.86; sold 2023-09-13 on H1 · Sell if below {sellPrice}: **-1.4%** in 7 sessions; better than 61% of this run's 671 peer picks.
- bought 2023-10-23 $40.50 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $38.62; sell 2024-04-19 $55.50; sold 2024-04-19 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+37.0%** in 123 sessions; better than 96% of this run's 671 peer picks.
- bought 2024-05-08 $61.21 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $58.59; trim 2024-05-20 $63.90; sell 2024-07-19 $63.33; sold 2024-07-19 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+3.9%** in 49 sessions; better than 78% of this run's 671 peer picks.
- bought 2024-09-09 $67.26 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $64.17; trim 2024-09-19 $71.13; sell 2024-10-17 $68.77; sold 2024-10-17 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+4.0%** in 28 sessions; better than 78% of this run's 671 peer picks.
- bought 2025-03-19 $93.93 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $90.38; sell 2025-03-31 $90.38; sold 2025-03-31 on H1 · Sell if below {sellPrice}: **-3.8%** in 8 sessions; better than 44% of this run's 671 peer picks.
- bought 2025-04-17 $97.12 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $91.57; trim 2025-04-21 $99.87; sell 2025-07-18 $120.92; sold 2025-07-18 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+13.7%** in 62 sessions; better than 89% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 14 times (7 ended in a buy, 3 by Stop watching, 4 failing its test at a review); 7 picks.
- bought 2023-08-10 $43.32 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $41.64; sell 2023-08-16 $41.64; sold 2023-08-16 on H1 · Sell if below {sellPrice}: **-3.9%** in 4 sessions; better than 46% of this run's 774 peer picks.
- bought 2023-09-01 $43.80 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $41.86; trim 2023-09-01 $44.52; sell 2023-09-13 $41.86; sold 2023-09-13 on H1 · Sell if below {sellPrice}: **-1.4%** in 7 sessions; better than 61% of this run's 774 peer picks.
- bought 2023-10-23 $40.50 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $38.62; sell 2024-04-19 $55.50; sold 2024-04-19 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+37.0%** in 123 sessions; better than 98% of this run's 774 peer picks.
- bought 2024-05-08 $61.21 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $58.59; trim 2024-05-20 $63.90; sell 2024-07-19 $63.33; sold 2024-07-19 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+3.9%** in 49 sessions; better than 76% of this run's 774 peer picks.
- bought 2024-09-09 $67.26 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $64.17; trim 2024-09-19 $71.13; sell 2024-10-17 $68.77; sold 2024-10-17 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+4.0%** in 28 sessions; better than 77% of this run's 774 peer picks.
- bought 2025-03-19 $93.93 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $90.38; sell 2025-03-31 $90.38; sold 2025-03-31 on H1 · Sell if below {sellPrice}: **-3.8%** in 8 sessions; better than 47% of this run's 774 peer picks.
- bought 2025-04-17 $97.12 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $91.57; trim 2025-04-21 $99.87; sell 2025-07-18 $120.92; sold 2025-07-18 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+13.7%** in 62 sessions; better than 88% of this run's 774 peer picks.

## NVDA

NVDA moved +238.9% in early (2023), +15.1% in mid-run (apr–jul 2026), -22.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | bought 2023-08-10 $42.98, sold 2023-08-11 -3.7% (H1 · Sell if below {sellPrice}); bought 2023-08-17 $43.97, 1 trim, sold 2023-09-21 +2.0% (H1 · Sell if below {sellPrice}) | bought 2026-06-08 $207.52, sold 2026-06-25 -6.1% (H1 · Sell if below {sellPrice}); bought 2026-07-14 $208.20, sold 2026-07-17 -3.5% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | bought 2023-08-10 $42.98, sold 2023-08-11 -3.7% (H1 · Sell if below {sellPrice}); bought 2023-08-17 $43.97, 1 trim, sold 2023-09-21 +2.0% (H1 · Sell if below {sellPrice}) | bought 2026-06-08 $207.52, sold 2026-06-25 -6.0% (H1 · Sell if below {sellPrice}); bought 2026-07-14 $208.20, sold 2026-07-17 -3.5% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 19 times (11 ended in a buy, 3 by Stop watching, 5 failing its test at a review); 11 picks.
- bought 2023-08-10 $42.98 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $41.37; sell 2023-08-11 $41.37; sold 2023-08-11 on H1 · Sell if below {sellPrice}: **-3.7%** in 1 sessions; better than 45% of this run's 671 peer picks.
- bought 2023-08-17 $43.97 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $41.61; trim 2023-08-22 $48.14; sell 2023-09-21 $41.58; sold 2023-09-21 on H1 · Sell if below {sellPrice}: **+2.0%** in 24 sessions; better than 73% of this run's 671 peer picks.
- bought 2024-04-18 $84.97 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $80.02; sell 2024-04-19 $80.02; sold 2024-04-19 on H1 · Sell if below {sellPrice}: **-5.8%** in 1 sessions; better than 22% of this run's 671 peer picks.
- bought 2024-05-02 $84.45 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $80.39; trim 2024-05-06 $90.74; sell 2024-07-25 $112.28; sold 2024-07-25 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+20.2%** in 57 sessions; better than 93% of this run's 671 peer picks.
- bought 2025-01-08 $142.58 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $134.10; sell 2025-01-13 $129.99; sold 2025-01-13 on H1 · Sell if below {sellPrice}: **-8.8%** in 2 sessions; better than 3% of this run's 671 peer picks.
- bought 2025-09-18 $173.98 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $169.15; trim 2025-09-22 $184.47; sell 2025-11-20 $180.64; sold 2025-11-20 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+4.9%** in 45 sessions; better than 79% of this run's 671 peer picks.
- bought 2025-12-31 $189.57 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $180.90; sell 2026-01-14 $180.90; sold 2026-01-14 on H1 · Sell if below {sellPrice}: **-4.6%** in 9 sessions; better than 32% of this run's 671 peer picks.
- bought 2026-03-13 $184.97 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $179.01; sell 2026-03-19 $178.01; sold 2026-03-19 on H1 · Sell if below {sellPrice}: **-3.8%** in 4 sessions; better than 44% of this run's 671 peer picks.
- bought 2026-06-08 $207.52 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $194.93; sell 2026-06-25 $194.93; sold 2026-06-25 on H1 · Sell if below {sellPrice}: **-6.1%** in 12 sessions; better than 20% of this run's 671 peer picks.
- bought 2026-07-14 $208.20 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $200.97; sell 2026-07-17 $200.97; sold 2026-07-17 on H1 · Sell if below {sellPrice}: **-3.5%** in 3 sessions; better than 47% of this run's 671 peer picks.
- bought 2026-09-15 $213.38 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $205.87; trim 2026-10-02 $236.06; sell 2026-10-30 $205.87; sold 2026-10-30 on H1 · Sell if below {sellPrice}: **+3.6%** in 33 sessions; better than 77% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 20 times (12 ended in a buy, 3 by Stop watching, 5 failing its test at a review); 12 picks.
- bought 2023-08-10 $42.98 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $41.37; sell 2023-08-11 $41.37; sold 2023-08-11 on H1 · Sell if below {sellPrice}: **-3.7%** in 1 sessions; better than 48% of this run's 774 peer picks.
- bought 2023-08-17 $43.97 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $41.61; trim 2023-08-22 $48.14; sell 2023-09-21 $41.58; sold 2023-09-21 on H1 · Sell if below {sellPrice}: **+2.0%** in 24 sessions; better than 71% of this run's 774 peer picks.
- bought 2024-04-18 $84.97 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $80.02; sell 2024-04-19 $80.02; sold 2024-04-19 on H1 · Sell if below {sellPrice}: **-5.8%** in 1 sessions; better than 25% of this run's 774 peer picks.
- bought 2024-05-02 $84.45 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $80.39; trim 2024-05-06 $90.74; sell 2024-06-10 $166.56; sold 2024-06-10 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+52.3%** in 26 sessions; better than 100% of this run's 774 peer picks.
- bought 2025-01-08 $142.58 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $134.10; sell 2025-01-13 $129.99; sold 2025-01-13 on H1 · Sell if below {sellPrice}: **-8.8%** in 2 sessions; better than 2% of this run's 774 peer picks.
- bought 2025-09-18 $173.98 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $169.15; trim 2025-09-22 $184.47; sell 2025-11-07 $180.36; sold 2025-11-07 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+4.8%** in 36 sessions; better than 78% of this run's 774 peer picks.
- bought 2025-11-19 $184.79 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $177.24; sell 2025-11-20 $180.64; sold 2025-11-20 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-2.2%** in 1 sessions; better than 58% of this run's 774 peer picks.
- bought 2025-12-31 $189.57 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $180.90; sell 2026-01-14 $180.90; sold 2026-01-14 on H1 · Sell if below {sellPrice}: **-4.6%** in 9 sessions; better than 36% of this run's 774 peer picks.
- bought 2026-03-13 $184.97 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $179.01; sell 2026-03-19 $178.01; sold 2026-03-19 on H1 · Sell if below {sellPrice}: **-3.8%** in 4 sessions; better than 47% of this run's 774 peer picks.
- bought 2026-06-08 $207.52 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $195.07; sell 2026-06-25 $195.07; sold 2026-06-25 on H1 · Sell if below {sellPrice}: **-6.0%** in 12 sessions; better than 6% of this run's 774 peer picks.
- bought 2026-07-14 $208.20 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $200.97; sell 2026-07-17 $200.97; sold 2026-07-17 on H1 · Sell if below {sellPrice}: **-3.5%** in 3 sessions; better than 50% of this run's 774 peer picks.
- bought 2026-09-15 $213.38 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $205.87; trim 2026-10-02 $236.06; sell 2026-10-30 $205.87; sold 2026-10-30 on H1 · Sell if below {sellPrice}: **+3.6%** in 33 sessions; better than 76% of this run's 774 peer picks.

## PANW

PANW moved +111.3% in early (2023), +107.0% in mid-run (apr–jul 2026), +13.0% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | 3 picks, 0 of 3 sold up, -6.0% compounded | watched (1 spell), no buy fired | watched (1 spell), no buy fired |
| MA_PULLBACK | account | 3 picks, 0 of 3 sold up, -6.0% compounded | watched (1 spell), no buy fired | watched (1 spell), no buy fired |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 21 times (7 ended in a buy, 5 by Stop watching, 8 failing its test at a review, one still open); 7 picks.
- bought 2023-08-23 $118.45 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $113.69; sell 2023-08-24 $113.69; sold 2023-08-24 on H1 · Sell if below {sellPrice}: **-4.0%** in 1 sessions; better than 41% of this run's 671 peer picks.
- bought 2023-08-31 $120.14 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $114.69; trim 2023-09-07 $123.15; sell 2023-09-21 $114.69; sold 2023-09-21 on H1 · Sell if below {sellPrice}: **-1.0%** in 14 sessions; better than 62% of this run's 671 peer picks.
- bought 2023-10-27 $119.79 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $115.88; sell 2023-11-06 $118.50; sold 2023-11-06 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-1.1%** in 6 sessions; better than 62% of this run's 671 peer picks.
- bought 2024-09-09 $169.59 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $161.95; trim 2024-10-10 $183.03; sell 2024-12-20 $186.78; sold 2024-12-20 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+9.0%** in 73 sessions; better than 84% of this run's 671 peer picks.
- bought 2025-01-30 $187.27 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $181.03; sell 2025-02-03 $181.03; sold 2025-02-03 on H1 · Sell if below {sellPrice}: **-3.3%** in 2 sessions; better than 49% of this run's 671 peer picks.
- bought 2025-03-24 $186.00 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $179.73; sell 2025-03-27 $179.73; sold 2025-03-27 on H1 · Sell if below {sellPrice}: **-3.4%** in 3 sessions; better than 48% of this run's 671 peer picks.
- bought 2026-10-16 $373.97 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $355.92; sell 2026-10-16 $355.92; sold 2026-10-16 on H1 · Sell if below {sellPrice}: **-4.8%** in 0 sessions; better than 30% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 21 times (7 ended in a buy, 5 by Stop watching, 8 failing its test at a review, one still open); 7 picks.
- bought 2023-08-23 $118.45 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $113.69; sell 2023-08-24 $113.69; sold 2023-08-24 on H1 · Sell if below {sellPrice}: **-4.0%** in 1 sessions; better than 45% of this run's 774 peer picks.
- bought 2023-08-31 $120.14 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $114.69; trim 2023-09-07 $123.15; sell 2023-09-21 $114.69; sold 2023-09-21 on H1 · Sell if below {sellPrice}: **-1.0%** in 14 sessions; better than 63% of this run's 774 peer picks.
- bought 2023-10-27 $119.79 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $115.88; sell 2023-11-06 $118.50; sold 2023-11-06 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-1.1%** in 6 sessions; better than 63% of this run's 774 peer picks.
- bought 2024-09-09 $169.59 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $161.95; trim 2024-10-10 $183.03; sell 2024-12-20 $186.78; sold 2024-12-20 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+9.0%** in 73 sessions; better than 83% of this run's 774 peer picks.
- bought 2025-01-30 $187.27 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $181.03; sell 2025-02-03 $181.03; sold 2025-02-03 on H1 · Sell if below {sellPrice}: **-3.3%** in 2 sessions; better than 52% of this run's 774 peer picks.
- bought 2025-03-24 $186.00 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $179.73; sell 2025-03-27 $179.73; sold 2025-03-27 on H1 · Sell if below {sellPrice}: **-3.4%** in 3 sessions; better than 51% of this run's 774 peer picks.
- bought 2026-10-16 $373.97 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $355.92; sell 2026-10-16 $355.92; sold 2026-10-16 on H1 · Sell if below {sellPrice}: **-4.8%** in 0 sessions; better than 34% of this run's 774 peer picks.

## PLTR

PLTR moved +167.4% in early (2023), -15.9% in mid-run (apr–jul 2026), +1.2% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | bought 2023-10-04 $15.46, 1 trim, sold 2023-10-30 -0.4% (H1 · Sell if below {sellPrice}); bought 2023-12-07 $17.38, held through, sold 2024-01-03 -7.2% | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | 3 picks, 1 of 2 sold up, -3.3% compounded; one held at the window's end from 2023-12-07 | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 11 times (6 ended in a buy, 2 by Stop watching, 3 failing its test at a review); 6 picks.
- bought 2023-10-04 $15.46 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $14.66; trim 2023-10-06 $16.15; sell 2023-10-30 $14.66; sold 2023-10-30 on H1 · Sell if below {sellPrice}: **-0.4%** in 18 sessions; better than 64% of this run's 671 peer picks.
- bought 2023-12-07 $17.38 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $16.40; sell 2024-01-03 $16.12; sold 2024-01-03 on H1 · Sell if below {sellPrice}: **-7.2%** in 17 sessions; better than 14% of this run's 671 peer picks.
- bought 2024-04-03 $22.95 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $21.52; sell 2024-04-16 $21.52; sold 2024-04-16 on H1 · Sell if below {sellPrice}: **-6.2%** in 9 sessions; better than 20% of this run's 671 peer picks.
- bought 2025-01-14 $67.18 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $62.58; trim 2025-01-31 $84.80; sell 2025-11-06 $175.05; sold 2025-11-06 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+93.4%** in 205 sessions; better than 100% of this run's 671 peer picks.
- bought 2025-12-18 $181.51 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $171.63; trim 2025-12-19 $190.39; sell 2026-01-02 $171.63; sold 2026-01-02 on H1 · Sell if below {sellPrice}: **-0.3%** in 9 sessions; better than 65% of this run's 671 peer picks.
- bought 2026-11-02 $186.52 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $178.24; sell 2026-11-02 $178.24; sold 2026-11-02 on H1 · Sell if below {sellPrice}: **-4.4%** in 0 sessions; better than 35% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 17 times (9 ended in a buy, 2 by Stop watching, 6 failing its test at a review); 9 picks.
- bought 2023-10-04 $15.46 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $14.66; trim 2023-10-06 $16.15; sell 2023-10-23 $15.67; sold 2023-10-23 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+2.9%** in 13 sessions; better than 74% of this run's 774 peer picks.
- bought 2023-10-26 $15.75 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $14.81; sell 2023-10-30 $14.81; sold 2023-10-30 on H1 · Sell if below {sellPrice}: **-6.0%** in 2 sessions; better than 6% of this run's 774 peer picks.
- bought 2023-12-07 $17.38 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $16.40; sell 2024-01-03 $16.12; sold 2024-01-03 on H1 · Sell if below {sellPrice}: **-7.2%** in 17 sessions; better than 4% of this run's 774 peer picks.
- bought 2024-04-03 $22.95 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $21.57; sell 2024-04-16 $21.57; sold 2024-04-16 on H1 · Sell if below {sellPrice}: **-6.0%** in 9 sessions; better than 6% of this run's 774 peer picks.
- bought 2025-01-14 $67.18 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $63.15; trim 2025-01-31 $84.80; sell 2025-02-20 $102.91; sold 2025-02-20 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+39.7%** in 25 sessions; better than 98% of this run's 774 peer picks.
- bought 2025-04-17 $94.56 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $88.89; trim 2025-04-23 $98.86; sell 2025-05-06 $106.47; sold 2025-05-06 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+8.6%** in 12 sessions; better than 82% of this run's 774 peer picks.
- bought 2025-09-02 $158.28 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $148.78; sell 2025-09-05 $148.78; sold 2025-09-05 on H1 · Sell if below {sellPrice}: **-6.0%** in 3 sessions; better than 6% of this run's 774 peer picks.
- bought 2025-12-18 $181.51 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $171.63; trim 2025-12-19 $190.39; sell 2026-01-02 $171.63; sold 2026-01-02 on H1 · Sell if below {sellPrice}: **-0.3%** in 9 sessions; better than 65% of this run's 774 peer picks.
- bought 2026-11-02 $186.52 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $178.24; sell 2026-11-02 $178.24; sold 2026-11-02 on H1 · Sell if below {sellPrice}: **-4.4%** in 0 sessions; better than 39% of this run's 774 peer picks.

## PRAX

PRAX moved -37.6% in early (2023), -4.5% in mid-run (apr–jul 2026), +42.1% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | not watched: outside the floors | bought 2026-04-06 $318.76, 1 trim, sold 2026-06-02 +1.9% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | not watched: outside the floors | bought 2026-04-06 $318.76, 1 trim, sold 2026-06-02 +2.8% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 8 times (4 ended in a buy, 0 by Stop watching, 4 failing its test at a review); 4 picks.
- bought 2024-12-06 $69.65 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $64.76; sell 2024-12-18 $70.12; sold 2024-12-18 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+0.7%** in 8 sessions; better than 68% of this run's 671 peer picks.
- bought 2025-01-28 $74.03 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $69.46; trim 2025-02-03 $81.39; sell 2025-02-24 $69.46; sold 2025-02-24 on H1 · Sell if below {sellPrice}: **+1.9%** in 18 sessions; better than 72% of this run's 671 peer picks.
- bought 2026-03-06 $313.69 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $290.89; sell 2026-03-12 $290.89; sold 2026-03-12 on H1 · Sell if below {sellPrice}: **-7.3%** in 4 sessions; better than 14% of this run's 671 peer picks.
- bought 2026-04-06 $318.76 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $293.89; trim 2026-05-13 $356.00; sell 2026-06-02 $293.89; sold 2026-06-02 on H1 · Sell if below {sellPrice}: **+1.9%** in 40 sessions; better than 72% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 9 times (4 ended in a buy, 0 by Stop watching, 5 failing its test at a review); 4 picks.
- bought 2024-12-06 $69.65 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $65.47; sell 2024-12-18 $70.12; sold 2024-12-18 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+0.7%** in 8 sessions; better than 67% of this run's 774 peer picks.
- bought 2025-01-28 $74.03 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $69.59; trim 2025-02-03 $81.39; sell 2025-02-18 $78.06; sold 2025-02-18 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+7.7%** in 14 sessions; better than 81% of this run's 774 peer picks.
- bought 2026-03-06 $313.69 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $294.87; sell 2026-03-09 $294.87; sold 2026-03-09 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 6% of this run's 774 peer picks.
- bought 2026-04-06 $318.76 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $299.63; trim 2026-05-13 $356.00; sell 2026-06-02 $299.63; sold 2026-06-02 on H1 · Sell if below {sellPrice}: **+2.8%** in 40 sessions; better than 73% of this run's 774 peer picks.

## SMCI

SMCI moved +246.3% in early (2023), +24.7% in mid-run (apr–jul 2026), -15.8% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | 5 picks, 0 of 5 sold up, -24.9% compounded | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | 5 picks, 0 of 5 sold up, -22.4% compounded | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 17 times (8 ended in a buy, 4 by Stop watching, 5 failing its test at a review); 8 picks.
- bought 2023-01-06 $8.15 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $7.74; sell 2023-01-10 $7.74; sold 2023-01-10 on H1 · Sell if below {sellPrice}: **-5.0%** in 2 sessions; better than 28% of this run's 671 peer picks.
- bought 2023-08-24 $28.12 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $25.87; sell 2023-08-24 $25.87; sold 2023-08-24 on H1 · Sell if below {sellPrice}: **-8.0%** in 0 sessions; better than 4% of this run's 671 peer picks.
- bought 2023-09-05 $28.58 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $26.29; sell 2023-09-07 $26.29; sold 2023-09-07 on H1 · Sell if below {sellPrice}: **-8.0%** in 2 sessions; better than 4% of this run's 671 peer picks.
- bought 2023-10-04 $27.40 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $25.83; trim 2023-10-05 $28.77; sell 2023-10-20 $25.83; sold 2023-10-20 on H1 · Sell if below {sellPrice}: **-0.4%** in 12 sessions; better than 64% of this run's 671 peer picks.
- bought 2023-12-05 $26.91 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $25.25; sell 2023-12-07 $25.25; sold 2023-12-07 on H1 · Sell if below {sellPrice}: **-6.2%** in 2 sessions; better than 20% of this run's 671 peer picks.
- bought 2024-04-10 $91.32 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $84.01; sell 2024-04-19 $84.01; sold 2024-04-19 on H1 · Sell if below {sellPrice}: **-8.0%** in 7 sessions; better than 4% of this run's 671 peer picks.
- bought 2024-05-17 $92.52 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $85.48; sell 2024-05-23 $85.48; sold 2024-05-23 on H1 · Sell if below {sellPrice}: **-7.6%** in 4 sessions; better than 13% of this run's 671 peer picks.
- bought 2025-10-24 $48.41 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $44.54; sell 2025-11-05 $44.54; sold 2025-11-05 on H1 · Sell if below {sellPrice}: **-8.0%** in 8 sessions; better than 4% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 17 times (8 ended in a buy, 4 by Stop watching, 5 failing its test at a review); 8 picks.
- bought 2023-01-06 $8.15 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $7.74; sell 2023-01-10 $7.74; sold 2023-01-10 on H1 · Sell if below {sellPrice}: **-5.0%** in 2 sessions; better than 31% of this run's 774 peer picks.
- bought 2023-08-24 $28.12 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $26.43; sell 2023-08-24 $26.43; sold 2023-08-24 on H1 · Sell if below {sellPrice}: **-6.0%** in 0 sessions; better than 6% of this run's 774 peer picks.
- bought 2023-09-05 $28.58 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $26.87; sell 2023-09-07 $26.51; sold 2023-09-07 on H1 · Sell if below {sellPrice}: **-7.2%** in 2 sessions; better than 4% of this run's 774 peer picks.
- bought 2023-10-04 $27.40 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $25.83; trim 2023-10-05 $28.77; sell 2023-10-20 $25.83; sold 2023-10-20 on H1 · Sell if below {sellPrice}: **-0.4%** in 12 sessions; better than 65% of this run's 774 peer picks.
- bought 2023-12-05 $26.91 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $25.30; sell 2023-12-07 $25.30; sold 2023-12-07 on H1 · Sell if below {sellPrice}: **-6.0%** in 2 sessions; better than 6% of this run's 774 peer picks.
- bought 2024-04-10 $91.32 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $85.84; sell 2024-04-19 $85.84; sold 2024-04-19 on H1 · Sell if below {sellPrice}: **-6.0%** in 7 sessions; better than 6% of this run's 774 peer picks.
- bought 2024-05-17 $92.52 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $86.97; sell 2024-05-22 $86.97; sold 2024-05-22 on H1 · Sell if below {sellPrice}: **-6.0%** in 3 sessions; better than 6% of this run's 774 peer picks.
- bought 2025-10-24 $48.41 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $45.51; sell 2025-11-05 $44.98; sold 2025-11-05 on H1 · Sell if below {sellPrice}: **-7.1%** in 8 sessions; better than 4% of this run's 774 peer picks.

## V

V moved +25.3% in early (2023), +21.1% in mid-run (apr–jul 2026), -0.1% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | watched (4 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | watched (1 spell), no buy fired |
| MA_PULLBACK | account | watched (4 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | watched (1 spell), no buy fired |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 11 times (3 ended in a buy, 2 by Stop watching, 5 failing its test at a review, one still open); 3 picks.
- bought 2025-03-12 $335.97 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $329.04; sell 2025-03-13 $329.04; sold 2025-03-13 on H1 · Sell if below {sellPrice}: **-2.1%** in 1 sessions; better than 57% of this run's 671 peer picks.
- bought 2025-03-31 $346.28 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $336.26; sell 2025-04-03 $333.90; sold 2025-04-03 on H1 · Sell if below {sellPrice}: **-3.6%** in 3 sessions; better than 46% of this run's 671 peer picks.
- bought 2025-04-30 $344.94 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $330.08; sell 2025-06-18 $340.38; sold 2025-06-18 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-1.3%** in 34 sessions; better than 61% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 11 times (3 ended in a buy, 2 by Stop watching, 5 failing its test at a review, one still open); 3 picks.
- bought 2025-03-12 $335.97 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $329.04; sell 2025-03-13 $329.04; sold 2025-03-13 on H1 · Sell if below {sellPrice}: **-2.1%** in 1 sessions; better than 58% of this run's 774 peer picks.
- bought 2025-03-31 $346.28 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $336.26; sell 2025-04-03 $333.90; sold 2025-04-03 on H1 · Sell if below {sellPrice}: **-3.6%** in 3 sessions; better than 49% of this run's 774 peer picks.
- bought 2025-04-30 $344.94 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $330.08; sell 2025-06-18 $340.38; sold 2025-06-18 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-1.3%** in 34 sessions; better than 62% of this run's 774 peer picks.

## VRT

VRT moved +251.6% in early (2023), -3.6% in mid-run (apr–jul 2026), -9.6% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | bought 2023-10-31 $38.66, 1 trim, held through, sold 2024-06-06 +69.7% | held from 2026-01-12, sold 2026-06-09 +41.1% (H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close); bought 2026-07-06 $318.11, sold 2026-07-07 -6.8% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |
| MA_PULLBACK | account | bought 2023-10-31 $38.66, 1 trim, held through, sold 2024-02-21 +27.1% | bought 2026-06-08 $309.25, sold 2026-06-09 -6.0% (H1 · Sell if below {sellPrice}); bought 2026-07-06 $318.11, sold 2026-07-07 -6.0% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 13 times (9 ended in a buy, 3 by Stop watching, 1 failing its test at a review); 9 picks.
- bought 2023-10-31 $38.66 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $35.68; trim 2023-11-14 $43.21; sell 2024-06-06 $88.00; sold 2024-06-06 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+69.7%** in 150 sessions; better than 99% of this run's 671 peer picks.
- bought 2024-06-12 $92.11 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $86.00; sell 2024-06-26 $86.00; sold 2024-06-26 on H1 · Sell if below {sellPrice}: **-6.6%** in 9 sessions; better than 18% of this run's 671 peer picks.
- bought 2024-12-18 $121.90 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $114.57; sell 2024-12-18 $114.57; sold 2024-12-18 on H1 · Sell if below {sellPrice}: **-6.0%** in 0 sessions; better than 21% of this run's 671 peer picks.
- bought 2025-01-14 $126.13 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $117.44; trim 2025-01-17 $137.06; sell 2025-01-27 $117.05; sold 2025-01-27 on H1 · Sell if below {sellPrice}: **+0.7%** in 8 sessions; better than 68% of this run's 671 peer picks.
- bought 2025-11-14 $165.28 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $153.07; sell 2025-11-21 $153.07; sold 2025-11-21 on H1 · Sell if below {sellPrice}: **-7.4%** in 5 sessions; better than 14% of this run's 671 peer picks.
- bought 2025-11-26 $172.21 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $158.43; sell 2025-12-12 $161.27; sold 2025-12-12 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **-6.4%** in 11 sessions; better than 19% of this run's 671 peer picks.
- bought 2026-01-05 $178.30 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $166.47; sell 2026-01-06 $166.47; sold 2026-01-06 on H1 · Sell if below {sellPrice}: **-6.6%** in 1 sessions; better than 18% of this run's 671 peer picks.
- bought 2026-01-12 $169.75 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $161.04; trim 2026-01-22 $189.66; sell 2026-06-09 $289.52; sold 2026-06-09 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+41.1%** in 102 sessions; better than 97% of this run's 671 peer picks.
- bought 2026-07-06 $318.11 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $296.45; sell 2026-07-07 $296.45; sold 2026-07-07 on H1 · Sell if below {sellPrice}: **-6.8%** in 1 sessions; better than 17% of this run's 671 peer picks.

**MA_PULLBACK, as the account runs it:** watched 15 times (10 ended in a buy, 4 by Stop watching, 1 failing its test at a review); 10 picks.
- bought 2023-10-31 $38.66 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $36.34; trim 2023-11-14 $43.21; sell 2024-02-21 $55.03; sold 2024-02-21 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+27.1%** in 76 sessions; better than 95% of this run's 774 peer picks.
- bought 2024-06-18 $90.45 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $85.02; sell 2024-06-28 $85.02; sold 2024-06-28 on H1 · Sell if below {sellPrice}: **-6.0%** in 7 sessions; better than 6% of this run's 774 peer picks.
- bought 2024-12-18 $121.90 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $114.59; sell 2024-12-18 $114.59; sold 2024-12-18 on H1 · Sell if below {sellPrice}: **-6.0%** in 0 sessions; better than 6% of this run's 774 peer picks.
- bought 2025-01-14 $126.13 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $118.56; trim 2025-01-17 $137.06; sell 2025-01-27 $117.05; sold 2025-01-27 on H1 · Sell if below {sellPrice}: **+0.7%** in 8 sessions; better than 67% of this run's 774 peer picks.
- bought 2025-11-14 $165.28 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $155.36; sell 2025-11-21 $155.36; sold 2025-11-21 on H1 · Sell if below {sellPrice}: **-6.0%** in 5 sessions; better than 6% of this run's 774 peer picks.
- bought 2025-11-26 $172.21 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $161.88; sell 2025-12-12 $161.88; sold 2025-12-12 on H1 · Sell if below {sellPrice}: **-6.0%** in 11 sessions; better than 6% of this run's 774 peer picks.
- bought 2026-01-05 $178.30 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $167.60; sell 2026-01-06 $167.60; sold 2026-01-06 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 6% of this run's 774 peer picks.
- bought 2026-01-12 $169.75 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $161.04; trim 2026-01-22 $189.66; sell 2026-03-30 $239.74; sold 2026-03-30 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+26.5%** in 53 sessions; better than 95% of this run's 774 peer picks.
- bought 2026-06-08 $309.25 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $290.70; sell 2026-06-09 $290.70; sold 2026-06-09 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 6% of this run's 774 peer picks.
- bought 2026-07-06 $318.11 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $299.02; sell 2026-07-07 $299.02; sold 2026-07-07 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 6% of this run's 774 peer picks.

## WOLF

WOLF moved -37.0% in early (2023), +44.7% in mid-run (apr–jul 2026), +6.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MA_PULLBACK | catalog | not watched: passed its test 0 of 250 mornings checked | watched (2 spells), no buy fired | not watched: passed its test 0 of 17 mornings checked |
| MA_PULLBACK | account | not watched: passed its test 0 of 250 mornings checked | watched (2 spells), no buy fired | not watched: passed its test 0 of 17 mornings checked |

### Every pick, start to end

**MA_PULLBACK, as the catalog writes it:** watched 3 times (0 ended in a buy, 0 by Stop watching, 3 failing its test at a review); 0 picks.

**MA_PULLBACK, as the account runs it:** watched 3 times (0 ended in a buy, 0 by Stop watching, 3 failing its test at a review); 0 picks.

## The peers: what the same rules bought

Every pick is in the CSV beside this file. Sold picks only in the win rate and averages; the all-picks median marks the ones still held at the last close.

| Playbook | Run | Picks | Still held | Sold ones up | Avg win | Avg loss | Avg per sold pick | All picks' average | All picks' median | Median hold |
|---|---|---|---|---|---|---|---|---|---|---|
| MA_PULLBACK | catalog | 671 | 3 | 33.7% | +15.4% | -5.2% | +1.8% | +1.8% | -3.3% | 7 |
| MA_PULLBACK | account | 774 | 3 | 33.9% | +13.4% | -5.0% | +1.3% | +1.3% | -3.5% | 6 |

**MA_PULLBACK, as the catalog writes it:** the best five and the worst five.

- PL: bought 2025-09-04 $6.55 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $6.13; trim 2025-09-08 $7.71; sell 2026-06-05 $32.22; sold 2026-06-05 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+204.8%** in 189 sessions
- STX: bought 2025-11-24 $242.92 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $223.49; trim 2025-12-10 $297.88; sell 2026-07-28 $747.30; sold 2026-07-28 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+115.1%** in 167 sessions
- AEHR: bought 2026-02-05 $24.07 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $22.14; trim 2026-02-11 $31.84; sell 2026-07-02 $69.96; sold 2026-07-02 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+111.5%** in 101 sessions
- PLTR: bought 2025-01-14 $67.18 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $62.58; trim 2025-01-31 $84.80; sell 2025-11-06 $175.05; sold 2025-11-06 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+93.4%** in 205 sessions
- MU: bought 2025-08-22 $117.65 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $113.06; trim 2025-09-05 $128.60; sell 2026-03-30 $321.80; sold 2026-03-30 on H4 · Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close: **+91.4%** in 150 sessions
- …
- VISN: bought 2026-03-31 $17.80 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $17.09; trim 2026-04-01 $18.59; sell 2026-04-28 $9.64; sold 2026-04-28 on H1 · Sell if below {sellPrice}: **-20.7%** in 19 sessions
- BDC: bought 2023-09-27 $93.23 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $90.78; sell 2023-10-13 $72.31; sold 2023-10-13 on H1 · Sell if below {sellPrice}: **-22.4%** in 12 sessions
- FTNT: bought 2026-10-21 $172.64 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $163.16; sell 2026-10-29 $127.96; sold 2026-10-29 on H1 · Sell if below {sellPrice}: **-25.9%** in 6 sessions
- AAOI: bought 2024-02-22 $19.71 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $18.13; sell 2024-02-23 $13.74; sold 2024-02-23 on H1 · Sell if below {sellPrice}: **-30.3%** in 1 sessions
- PI: bought 2023-03-27 $129.82 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $122.14; sell 2023-04-27 $90.21; sold 2023-04-27 on H1 · Sell if below {sellPrice}: **-30.5%** in 22 sessions

**MA_PULLBACK, as the account runs it:** the best five and the worst five.

- VSH: bought 2026-04-06 $18.77 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $17.64; trim 2026-04-08 $20.53; sell 2026-06-05 $56.30; sold 2026-06-05 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+104.7%** in 43 sessions
- INTC: bought 2026-04-01 $45.33 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $42.71; trim 2026-04-02 $49.17; sell 2026-05-15 $109.79; sold 2026-05-15 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+75.3%** in 31 sessions
- PL: bought 2025-09-04 $6.55 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $6.16; trim 2025-09-08 $7.71; sell 2025-10-16 $14.26; sold 2025-10-16 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+67.7%** in 30 sessions
- NVDA: bought 2024-05-02 $84.45 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $80.39; trim 2024-05-06 $90.74; sell 2024-06-10 $166.56; sold 2024-06-10 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+52.3%** in 26 sessions
- PL: bought 2026-02-13 $21.51 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $20.22; trim 2026-03-20 $33.55; sell 2026-03-27 $31.49; sold 2026-03-27 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+51.2%** in 29 sessions
- …
- VISN: bought 2026-03-31 $17.80 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $17.09; trim 2026-04-01 $18.59; sell 2026-04-28 $9.64; sold 2026-04-28 on H1 · Sell if below {sellPrice}: **-20.7%** in 19 sessions
- BDC: bought 2023-09-27 $93.23 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $90.78; sell 2023-10-13 $72.31; sold 2023-10-13 on H1 · Sell if below {sellPrice}: **-22.4%** in 12 sessions
- FTNT: bought 2026-10-21 $172.64 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $163.16; sell 2026-10-29 $127.96; sold 2026-10-29 on H1 · Sell if below {sellPrice}: **-25.9%** in 6 sessions
- AAOI: bought 2024-02-22 $19.71 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $18.53; sell 2024-02-23 $13.74; sold 2024-02-23 on H1 · Sell if below {sellPrice}: **-30.3%** in 1 sessions
- PI: bought 2023-03-27 $129.82 (Buy if within 2% of the 50-day average and above the 200-day average and up 1% from yesterday's close), floor $122.14; sell 2023-04-27 $90.21; sold 2023-04-27 on H1 · Sell if below {sellPrice}: **-30.5%** in 22 sessions
