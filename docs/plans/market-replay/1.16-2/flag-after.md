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
| MOMENTUM_FLAG | catalog | not watched: passed its test 0 of 250 mornings checked | not watched: passed its test 0 of 84 mornings checked | watched (2 spells), no buy fired |
| MOMENTUM_FLAG | account | not watched: passed its test 0 of 250 mornings checked | not watched: passed its test 0 of 84 mornings checked | watched (2 spells), no buy fired |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 3 times (0 ended in a buy, 1 by Stop watching, 2 failing its test at a review); 0 picks.

**MOMENTUM_FLAG, as the account runs it:** watched 3 times (0 ended in a buy, 1 by Stop watching, 2 failing its test at a review); 0 picks.

## ANET

ANET moved +94.1% in early (2023), +46.9% in mid-run (apr–jul 2026), +19.2% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | bought 2023-03-08 $37.10, sold 2023-04-06 +7.7% (H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy) | watched (5 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | bought 2023-03-08 $37.10, sold 2023-04-06 +7.7% (H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy) | watched (5 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 25 times (3 ended in a buy, 2 by Stop watching, 20 failing its test at a review); 3 picks.
- bought 2023-03-08 $37.10 (Buy if above $36.29 and on 1.5× normal volume or more and below $38.10), floor $34.13; sell 2023-04-06 $39.96; sold 2023-04-06 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+7.7%** in 21 sessions; better than 83% of this run's 305 peer picks.
- bought 2025-09-10 $150.72 (Buy if above $145.46 and on 1.5× normal volume or more and below $152.73), floor $138.66; sell 2025-09-12 $139.39; sold 2025-09-12 on H2 · Sell if below {flagHigh} · only on the close: **-7.5%** in 2 sessions; better than 14% of this run's 305 peer picks.
- bought 2026-08-04 $190.51 (Buy if above $189.82 and on 1.5× normal volume or more and below $199.31), floor $175.27; sell 2026-08-07 $188.67; sold 2026-08-07 on H2 · Sell if below {flagHigh} · only on the close: **-1.0%** in 3 sessions; better than 59% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 25 times (3 ended in a buy, 2 by Stop watching, 20 failing its test at a review); 3 picks.
- bought 2023-03-08 $37.10 (Buy if above $36.29 and on 1.5× normal volume or more and below $38.10), floor $34.87; sell 2023-04-06 $39.96; sold 2023-04-06 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+7.7%** in 21 sessions; better than 82% of this run's 309 peer picks.
- bought 2025-09-10 $150.72 (Buy if above $145.46 and on 1.5× normal volume or more and below $152.73), floor $141.68; sell 2025-09-12 $141.68; sold 2025-09-12 on H1 · Sell if below {sellPrice}: **-6.0%** in 2 sessions; better than 5% of this run's 309 peer picks.
- bought 2026-08-04 $190.51 (Buy if above $189.82 and on 1.5× normal volume or more and below $199.31), floor $179.08; sell 2026-08-07 $188.67; sold 2026-08-07 on H2 · Sell if below {flagHigh} · only on the close: **-1.0%** in 3 sessions; better than 59% of this run's 309 peer picks.

## APP

APP moved +278.4% in early (2023), -0.5% in mid-run (apr–jul 2026), +86.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | bought 2023-09-18 $44.01, sold 2023-09-19 -8.0% (H1 · Sell if below {sellPrice}) | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | bought 2023-09-18 $44.01, sold 2023-09-19 -6.0% (H1 · Sell if below {sellPrice}) | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 35 times (4 ended in a buy, 5 by Stop watching, 26 failing its test at a review); 4 picks.
- bought 2023-09-18 $44.01 (Buy if above $43.76 and on 1.5× normal volume or more and below $45.95), floor $40.49; sell 2023-09-19 $40.49; sold 2023-09-19 on H1 · Sell if below {sellPrice}: **-8.0%** in 1 sessions; better than 3% of this run's 305 peer picks.
- bought 2024-03-18 $68.15 (Buy if above $65.67 and on 1.5× normal volume or more and below $68.95), floor $62.70; sell 2024-04-15 $71.43; sold 2024-04-15 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+4.8%** in 19 sessions; better than 79% of this run's 305 peer picks.
- bought 2024-09-11 $97.57 (Buy if above $93.70 and on 1.5× normal volume or more and below $98.39), floor $89.76; trim 2024-09-16 $111.40; add 2024-10-21 $158.85; sell 2024-12-10 $321.06; sold 2024-12-10 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+139.5%** in 63 sessions; better than 100% of this run's 305 peer picks.
- bought 2025-07-31 $390.70 (Buy if above $375.50 and on 1.5× normal volume or more and below $394.28), floor $359.44; sell 2025-08-01 $379.17; sold 2025-08-01 on H2 · Sell if below {flagHigh} · only on the close: **-3.0%** in 1 sessions; better than 41% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 37 times (4 ended in a buy, 5 by Stop watching, 28 failing its test at a review); 4 picks.
- bought 2023-09-18 $44.01 (Buy if above $43.76 and on 1.5× normal volume or more and below $45.95), floor $41.37; sell 2023-09-19 $41.37; sold 2023-09-19 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 5% of this run's 309 peer picks.
- bought 2024-03-18 $68.15 (Buy if above $65.67 and on 1.5× normal volume or more and below $68.95), floor $64.06; sell 2024-03-19 $64.06; sold 2024-03-19 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 5% of this run's 309 peer picks.
- bought 2024-09-11 $97.57 (Buy if above $93.70 and on 1.5× normal volume or more and below $98.39), floor $91.72; trim 2024-09-16 $111.40; add 2024-10-21 $158.85; sell 2024-12-09 $354.99; sold 2024-12-09 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+162.1%** in 62 sessions; better than 100% of this run's 309 peer picks.
- bought 2025-07-31 $390.70 (Buy if above $375.50 and on 1.5× normal volume or more and below $394.28), floor $367.26; sell 2025-08-01 $367.26; sold 2025-08-01 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 5% of this run's 309 peer picks.

## ASML

ASML moved — in early (2023), — in mid-run (apr–jul 2026), — in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | not watched: outside the floors | not watched: outside the floors | not watched: outside the floors |
| MOMENTUM_FLAG | account | not watched: outside the floors | not watched: outside the floors | not watched: outside the floors |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 0 times (0 ended in a buy, 0 by Stop watching, 0 failing its test at a review); 0 picks.

**MOMENTUM_FLAG, as the account runs it:** watched 0 times (0 ended in a buy, 0 by Stop watching, 0 failing its test at a review); 0 picks.

## AXGN

AXGN moved -31.6% in early (2023), +27.4% in mid-run (apr–jul 2026), +25.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | not watched: outside the floors | bought 2026-06-17 $44.57, sold 2026-06-23 +0.3% (H2 · Sell if below {flagHigh} · only on the close) | watched (1 spell), no buy fired |
| MOMENTUM_FLAG | account | not watched: outside the floors | bought 2026-06-17 $44.57, sold 2026-06-23 +0.3% (H2 · Sell if below {flagHigh} · only on the close) | watched (1 spell), no buy fired |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 10 times (2 ended in a buy, 2 by Stop watching, 6 failing its test at a review); 2 picks.
- bought 2026-01-26 $34.72 (Buy if above $34.71 and on 1.5× normal volume or more and below $36.45), floor $31.94; sell 2026-01-27 $34.59; sold 2026-01-27 on H2 · Sell if below {flagHigh} · only on the close: **-0.4%** in 1 sessions; better than 62% of this run's 305 peer picks.
- bought 2026-06-17 $44.57 (Buy if above $44.22 and on 1.5× normal volume or more and below $46.43), floor $41.00; sell 2026-06-23 $44.69; sold 2026-06-23 on H2 · Sell if below {flagHigh} · only on the close: **+0.3%** in 3 sessions; better than 64% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 10 times (2 ended in a buy, 2 by Stop watching, 6 failing its test at a review); 2 picks.
- bought 2026-01-26 $34.72 (Buy if above $34.71 and on 1.5× normal volume or more and below $36.45), floor $32.64; sell 2026-01-27 $34.59; sold 2026-01-27 on H2 · Sell if below {flagHigh} · only on the close: **-0.4%** in 1 sessions; better than 63% of this run's 309 peer picks.
- bought 2026-06-17 $44.57 (Buy if above $44.22 and on 1.5× normal volume or more and below $46.43), floor $41.90; sell 2026-06-23 $44.69; sold 2026-06-23 on H2 · Sell if below {flagHigh} · only on the close: **+0.3%** in 3 sessions; better than 65% of this run's 309 peer picks.

## CELH

CELH moved +57.2% in early (2023), -17.7% in mid-run (apr–jul 2026), +8.8% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | watched (10 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | watched (10 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 25 times (3 ended in a buy, 5 by Stop watching, 17 failing its test at a review); 3 picks.
- bought 2024-02-27 $67.52 (Buy if above $65.16 and on 1.5× normal volume or more and below $68.42), floor $62.12; trim 2024-03-01 $81.00; sell 2024-03-27 $83.43; sold 2024-03-27 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+22.4%** in 21 sessions; better than 93% of this run's 305 peer picks.
- bought 2025-06-24 $45.41 (Buy if above $44.77 and on 1.5× normal volume or more and below $47.01), floor $41.78; sell 2025-07-16 $44.45; sold 2025-07-16 on H2 · Sell if below {flagHigh} · only on the close: **-2.1%** in 15 sessions; better than 47% of this run's 305 peer picks.
- bought 2026-01-20 $56.69 (Buy if above $54.28 and on 1.5× normal volume or more and below $56.99), floor $52.15; sell 2026-01-26 $54.54; sold 2026-01-26 on H2 · Sell if below {flagHigh} · only on the close: **-3.8%** in 4 sessions; better than 31% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 25 times (3 ended in a buy, 5 by Stop watching, 17 failing its test at a review); 3 picks.
- bought 2024-02-27 $67.52 (Buy if above $65.16 and on 1.5× normal volume or more and below $68.42), floor $63.47; trim 2024-03-01 $81.00; sell 2024-03-27 $84.68; sold 2024-03-27 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+23.6%** in 21 sessions; better than 95% of this run's 309 peer picks.
- bought 2025-06-24 $45.41 (Buy if above $44.77 and on 1.5× normal volume or more and below $47.01), floor $42.69; sell 2025-07-16 $44.45; sold 2025-07-16 on H2 · Sell if below {flagHigh} · only on the close: **-2.1%** in 15 sessions; better than 49% of this run's 309 peer picks.
- bought 2026-01-20 $56.69 (Buy if above $54.28 and on 1.5× normal volume or more and below $56.99), floor $53.29; sell 2026-01-26 $54.54; sold 2026-01-26 on H2 · Sell if below {flagHigh} · only on the close: **-3.8%** in 4 sessions; better than 33% of this run's 309 peer picks.

## CRDO

CRDO moved +46.3% in early (2023), +120.5% in mid-run (apr–jul 2026), -16.4% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | bought 2023-02-01 $17.94, sold 2023-02-15 -40.5% (H1 · Sell if below {sellPrice}) | watched (6 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | bought 2023-02-01 $17.94, sold 2023-02-15 -40.5% (H1 · Sell if below {sellPrice}) | watched (6 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 32 times (7 ended in a buy, 2 by Stop watching, 23 failing its test at a review); 7 picks.
- bought 2023-02-01 $17.94 (Buy if above $17.65 and on 1.5× normal volume or more and below $18.53), floor $16.50; sell 2023-02-15 $10.67; sold 2023-02-15 on H1 · Sell if below {sellPrice}: **-40.5%** in 10 sessions; better than 0% of this run's 305 peer picks.
- bought 2024-01-19 $20.78 (Buy if above $20.77 and on 1.5× normal volume or more and below $21.81), floor $19.12; sell 2024-01-31 $20.51; sold 2024-01-31 on H2 · Sell if below {flagHigh} · only on the close: **-1.3%** in 8 sessions; better than 56% of this run's 305 peer picks.
- bought 2024-02-09 $22.55 (Buy if above $22.49 and on 1.5× normal volume or more and below $23.61), floor $20.75; sell 2024-02-12 $22.47; sold 2024-02-12 on H2 · Sell if below {flagHigh} · only on the close: **-0.4%** in 1 sessions; better than 62% of this run's 305 peer picks.
- bought 2024-07-15 $33.09 (Buy if above $32.78 and on 1.5× normal volume or more and below $34.42), floor $30.44; sell 2024-07-17 $30.44; sold 2024-07-17 on H1 · Sell if below {sellPrice}: **-8.0%** in 2 sessions; better than 3% of this run's 305 peer picks.
- bought 2025-01-17 $80.02 (Buy if above $78.80 and on 1.5× normal volume or more and below $82.74), floor $73.62; sell 2025-01-27 $68.26; sold 2025-01-27 on H1 · Sell if below {sellPrice}: **-14.7%** in 5 sessions; better than 1% of this run's 305 peer picks.
- bought 2025-05-08 $51.39 (Buy if above $49.44 and on 1.5× normal volume or more and below $51.91), floor $47.28; trim 2025-05-13 $56.53; add 2025-06-03 $71.92; sell 2025-07-18 $93.47; sold 2025-07-18 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+48.8%** in 48 sessions; better than 98% of this run's 305 peer picks.
- bought 2025-09-05 $140.82 (Buy if above $134.35 and on 1.5× normal volume or more and below $141.07), floor $129.55; trim 2025-09-10 $156.10; sell 2025-09-25 $144.94; sold 2025-09-25 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+5.5%** in 14 sessions; better than 81% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 35 times (7 ended in a buy, 2 by Stop watching, 26 failing its test at a review); 7 picks.
- bought 2023-02-01 $17.94 (Buy if above $17.65 and on 1.5× normal volume or more and below $18.53), floor $16.86; sell 2023-02-15 $10.67; sold 2023-02-15 on H1 · Sell if below {sellPrice}: **-40.5%** in 10 sessions; better than 0% of this run's 309 peer picks.
- bought 2024-01-19 $20.78 (Buy if above $20.77 and on 1.5× normal volume or more and below $21.81), floor $19.53; sell 2024-01-31 $20.51; sold 2024-01-31 on H2 · Sell if below {flagHigh} · only on the close: **-1.3%** in 8 sessions; better than 56% of this run's 309 peer picks.
- bought 2024-02-09 $22.55 (Buy if above $22.49 and on 1.5× normal volume or more and below $23.61), floor $21.20; sell 2024-02-12 $22.47; sold 2024-02-12 on H2 · Sell if below {flagHigh} · only on the close: **-0.4%** in 1 sessions; better than 63% of this run's 309 peer picks.
- bought 2024-07-15 $33.09 (Buy if above $32.78 and on 1.5× normal volume or more and below $34.42), floor $31.10; sell 2024-07-17 $31.10; sold 2024-07-17 on H1 · Sell if below {sellPrice}: **-6.0%** in 2 sessions; better than 5% of this run's 309 peer picks.
- bought 2025-01-17 $80.02 (Buy if above $78.80 and on 1.5× normal volume or more and below $82.74), floor $75.22; sell 2025-01-27 $68.26; sold 2025-01-27 on H1 · Sell if below {sellPrice}: **-14.7%** in 5 sessions; better than 1% of this run's 309 peer picks.
- bought 2025-05-08 $51.39 (Buy if above $49.44 and on 1.5× normal volume or more and below $51.91), floor $48.31; trim 2025-05-13 $56.53; add 2025-06-03 $71.92; sell 2025-06-10 $68.84; sold 2025-06-10 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+15.9%** in 22 sessions; better than 92% of this run's 309 peer picks.
- bought 2025-09-05 $140.82 (Buy if above $134.35 and on 1.5× normal volume or more and below $141.07), floor $132.37; trim 2025-09-10 $156.10; sell 2025-09-24 $150.19; sold 2025-09-24 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+8.0%** in 13 sessions; better than 84% of this run's 309 peer picks.

## CRWD

CRWD moved +142.5% in early (2023), +95.6% in mid-run (apr–jul 2026), -3.7% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | bought 2023-07-19 $39.40, sold 2023-07-20 -6.0% (H2 · Sell if below {flagHigh} · only on the close) | watched (3 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | bought 2023-07-19 $39.40, sold 2023-07-20 -6.0% (H1 · Sell if below {sellPrice}) | watched (3 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 33 times (3 ended in a buy, 2 by Stop watching, 28 failing its test at a review); 3 picks.
- bought 2023-07-19 $39.40 (Buy if above $38.93 and on 1.5× normal volume or more and below $40.88), floor $36.25; sell 2023-07-20 $37.02; sold 2023-07-20 on H2 · Sell if below {flagHigh} · only on the close: **-6.0%** in 1 sessions; better than 19% of this run's 305 peer picks.
- bought 2025-06-03 $122.19 (Buy if above $118.56 and on 1.5× normal volume or more and below $124.49), floor $112.41; sell 2025-06-04 $112.41; sold 2025-06-04 on H1 · Sell if below {sellPrice}: **-8.0%** in 1 sessions; better than 3% of this run's 305 peer picks.
- bought 2026-09-14 $235.38 (Buy if above $233.88 and on 1.5× normal volume or more and below $245.57), floor $216.55; sell 2026-10-14 $249.29; sold 2026-10-14 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+5.9%** in 22 sessions; better than 81% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 33 times (3 ended in a buy, 2 by Stop watching, 28 failing its test at a review); 3 picks.
- bought 2023-07-19 $39.40 (Buy if above $38.93 and on 1.5× normal volume or more and below $40.88), floor $37.04; sell 2023-07-20 $37.04; sold 2023-07-20 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 5% of this run's 309 peer picks.
- bought 2025-06-03 $122.19 (Buy if above $118.56 and on 1.5× normal volume or more and below $124.49), floor $114.86; sell 2025-06-04 $113.69; sold 2025-06-04 on H1 · Sell if below {sellPrice}: **-7.0%** in 1 sessions; better than 3% of this run's 309 peer picks.
- bought 2026-09-14 $235.38 (Buy if above $233.88 and on 1.5× normal volume or more and below $245.57), floor $221.26; sell 2026-10-14 $249.29; sold 2026-10-14 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+5.9%** in 22 sessions; better than 81% of this run's 309 peer picks.

## CSCO

CSCO moved +6.0% in early (2023), +49.5% in mid-run (apr–jul 2026), +0.1% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | not watched: passed its test 0 of 250 mornings checked | watched (2 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | not watched: passed its test 0 of 250 mornings checked | watched (2 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 3 times (0 ended in a buy, 2 by Stop watching, 1 failing its test at a review); 0 picks.

**MOMENTUM_FLAG, as the account runs it:** watched 3 times (0 ended in a buy, 2 by Stop watching, 1 failing its test at a review); 0 picks.

## EME

EME moved +45.5% in early (2023), +8.0% in mid-run (apr–jul 2026), -0.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | not watched: passed its test 0 of 250 mornings checked | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | not watched: passed its test 0 of 250 mornings checked | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 6 times (0 ended in a buy, 0 by Stop watching, 6 failing its test at a review); 0 picks.

**MOMENTUM_FLAG, as the account runs it:** watched 6 times (0 ended in a buy, 0 by Stop watching, 6 failing its test at a review); 0 picks.

## ENPH

ENPH moved -50.1% in early (2023), -0.7% in mid-run (apr–jul 2026), -19.0% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | not watched: passed its test 0 of 250 mornings checked | watched (2 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | not watched: passed its test 0 of 250 mornings checked | watched (2 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 6 times (0 ended in a buy, 1 by Stop watching, 5 failing its test at a review); 0 picks.

**MOMENTUM_FLAG, as the account runs it:** watched 6 times (0 ended in a buy, 1 by Stop watching, 5 failing its test at a review); 0 picks.

## FIVE

FIVE moved +20.5% in early (2023), -5.0% in mid-run (apr–jul 2026), -10.8% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | watched (2 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | watched (2 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 18 times (2 ended in a buy, 2 by Stop watching, 14 failing its test at a review); 2 picks.
- bought 2025-06-04 $121.24 (Buy if above $118.95 and on 1.5× normal volume or more and below $124.90), floor $111.54; sell 2025-06-13 $121.83; sold 2025-06-13 on H2 · Sell if below {flagHigh} · only on the close: **+0.5%** in 7 sessions; better than 65% of this run's 305 peer picks.
- bought 2026-02-20 $220.09 (Buy if above $210.33 and on 1.5× normal volume or more and below $220.85), floor $202.48; sell 2026-03-06 $215.28; sold 2026-03-06 on H2 · Sell if below {flagHigh} · only on the close: **-2.2%** in 10 sessions; better than 46% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 18 times (2 ended in a buy, 2 by Stop watching, 14 failing its test at a review); 2 picks.
- bought 2025-06-04 $121.24 (Buy if above $118.95 and on 1.5× normal volume or more and below $124.90), floor $113.97; sell 2025-06-13 $121.83; sold 2025-06-13 on H2 · Sell if below {flagHigh} · only on the close: **+0.5%** in 7 sessions; better than 66% of this run's 309 peer picks.
- bought 2026-02-20 $220.09 (Buy if above $210.33 and on 1.5× normal volume or more and below $220.85), floor $206.88; sell 2026-03-06 $215.28; sold 2026-03-06 on H2 · Sell if below {flagHigh} · only on the close: **-2.2%** in 10 sessions; better than 47% of this run's 309 peer picks.

## FSLR

FSLR moved +15.0% in early (2023), +7.0% in mid-run (apr–jul 2026), -14.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | watched (5 spells), no buy fired | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | watched (5 spells), no buy fired | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 14 times (2 ended in a buy, 2 by Stop watching, 10 failing its test at a review); 2 picks.
- bought 2025-08-15 $199.95 (Buy if above $190.66 and on 1.5× normal volume or more and below $200.19), floor $183.95; sell 2025-08-21 $192.00; sold 2025-08-21 on H2 · Sell if below {flagHigh} · only on the close: **-4.0%** in 4 sessions; better than 30% of this run's 305 peer picks.
- bought 2025-10-15 $244.40 (Buy if above $237.20 and on 1.5× normal volume or more and below $249.06), floor $224.85; sell 2025-10-17 $231.85; sold 2025-10-17 on H2 · Sell if below {flagHigh} · only on the close: **-5.1%** in 2 sessions; better than 22% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 14 times (2 ended in a buy, 2 by Stop watching, 10 failing its test at a review); 2 picks.
- bought 2025-08-15 $199.95 (Buy if above $190.66 and on 1.5× normal volume or more and below $200.19), floor $187.95; sell 2025-08-21 $192.00; sold 2025-08-21 on H2 · Sell if below {flagHigh} · only on the close: **-4.0%** in 4 sessions; better than 32% of this run's 309 peer picks.
- bought 2025-10-15 $244.40 (Buy if above $237.20 and on 1.5× normal volume or more and below $249.06), floor $229.74; sell 2025-10-17 $231.85; sold 2025-10-17 on H2 · Sell if below {flagHigh} · only on the close: **-5.1%** in 2 sessions; better than 28% of this run's 309 peer picks.

## GEV

GEV moved — in early (2023), +13.4% in mid-run (apr–jul 2026), -6.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | not watched: outside the floors | watched (5 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | not watched: outside the floors | watched (5 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 14 times (2 ended in a buy, 2 by Stop watching, 10 failing its test at a review); 2 picks.
- bought 2025-06-27 $519.66 (Buy if above $500.72 and on 1.5× normal volume or more and below $525.76), floor $478.09; sell 2025-07-01 $506.00; sold 2025-07-01 on H2 · Sell if below {flagHigh} · only on the close: **-2.6%** in 2 sessions; better than 44% of this run's 305 peer picks.
- bought 2026-01-28 $711.59 (Buy if above $701 and on 1.5× normal volume or more and below $736.05), floor $654.66; trim 2026-02-03 $782.75; sell 2026-03-05 $815.01; sold 2026-03-05 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+13.0%** in 25 sessions; better than 87% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 14 times (2 ended in a buy, 2 by Stop watching, 10 failing its test at a review); 2 picks.
- bought 2025-06-27 $519.66 (Buy if above $500.72 and on 1.5× normal volume or more and below $525.76), floor $488.48; sell 2025-07-01 $488.48; sold 2025-07-01 on H1 · Sell if below {sellPrice}: **-6.0%** in 2 sessions; better than 5% of this run's 309 peer picks.
- bought 2026-01-28 $711.59 (Buy if above $701 and on 1.5× normal volume or more and below $736.05), floor $668.89; trim 2026-02-03 $782.75; sell 2026-03-05 $815.01; sold 2026-03-05 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+13.0%** in 25 sessions; better than 88% of this run's 309 peer picks.

## HIMS

HIMS moved +38.8% in early (2023), +33.8% in mid-run (apr–jul 2026), -38.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | bought 2023-04-18 $11.00, 1 trim, sold 2023-05-09 +1.2% (H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy) | bought 2026-07-01 $37.57, sold 2026-07-08 -8.0% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | bought 2023-04-18 $11.00, 1 trim, sold 2023-05-09 +1.2% (H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy) | bought 2026-07-01 $37.57, sold 2026-07-08 -6.0% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 20 times (7 ended in a buy, 3 by Stop watching, 10 failing its test at a review); 7 picks.
- bought 2023-04-18 $11.00 (Buy if above $10.65 and on 1.5× normal volume or more and below $11.18), floor $10.12; trim 2023-04-24 $12.10; sell 2023-05-09 $10.65; sold 2023-05-09 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+1.2%** in 15 sessions; better than 68% of this run's 305 peer picks.
- bought 2024-01-02 $9.64 (Buy if above $9.24 and on 1.5× normal volume or more and below $9.70), floor $8.87; sell 2024-01-03 $9.05; sold 2024-01-03 on H2 · Sell if below {flagHigh} · only on the close: **-6.1%** in 1 sessions; better than 18% of this run's 305 peer picks.
- bought 2024-02-06 $9.42 (Buy if above $9.27 and on 1.5× normal volume or more and below $9.73), floor $8.67; add 2024-02-26 $10.25; sell 2024-04-02 $14.99; sold 2024-04-02 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+54.8%** in 38 sessions; better than 98% of this run's 305 peer picks.
- bought 2024-10-07 $19.44 (Buy if above $19.36 and on 1.5× normal volume or more and below $20.33), floor $17.88; sell 2024-10-08 $18.75; sold 2024-10-08 on H2 · Sell if below {flagHigh} · only on the close: **-3.5%** in 1 sessions; better than 34% of this run's 305 peer picks.
- bought 2024-10-14 $20.50 (Buy if above $19.99 and on 1.5× normal volume or more and below $20.99), floor $18.86; trim 2024-10-21 $22.55; sell 2024-10-30 $18.86; sold 2024-10-30 on H1 · Sell if below {sellPrice}: **-2.1%** in 12 sessions; better than 47% of this run's 305 peer picks.
- bought 2025-10-15 $62.76 (Buy if above $60.55 and on 1.5× normal volume or more and below $63.58), floor $57.74; sell 2025-10-16 $59.15; sold 2025-10-16 on H2 · Sell if below {flagHigh} · only on the close: **-5.8%** in 1 sessions; better than 20% of this run's 305 peer picks.
- bought 2026-07-01 $37.57 (Buy if above $35.99 and on 1.5× normal volume or more and below $37.79), floor $34.56; sell 2026-07-08 $34.56; sold 2026-07-08 on H1 · Sell if below {sellPrice}: **-8.0%** in 4 sessions; better than 3% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 20 times (7 ended in a buy, 3 by Stop watching, 10 failing its test at a review); 7 picks.
- bought 2023-04-18 $11.00 (Buy if above $10.65 and on 1.5× normal volume or more and below $11.18), floor $10.34; trim 2023-04-24 $12.10; sell 2023-05-09 $10.65; sold 2023-05-09 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+1.2%** in 15 sessions; better than 69% of this run's 309 peer picks.
- bought 2024-01-02 $9.64 (Buy if above $9.24 and on 1.5× normal volume or more and below $9.70), floor $9.06; sell 2024-01-03 $9.06; sold 2024-01-03 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 5% of this run's 309 peer picks.
- bought 2024-02-06 $9.42 (Buy if above $9.27 and on 1.5× normal volume or more and below $9.73), floor $8.85; add 2024-02-26 $10.25; sell 2024-04-02 $14.99; sold 2024-04-02 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+54.8%** in 38 sessions; better than 99% of this run's 309 peer picks.
- bought 2024-10-07 $19.44 (Buy if above $19.36 and on 1.5× normal volume or more and below $20.33), floor $18.27; sell 2024-10-08 $18.75; sold 2024-10-08 on H2 · Sell if below {flagHigh} · only on the close: **-3.5%** in 1 sessions; better than 36% of this run's 309 peer picks.
- bought 2024-10-14 $20.50 (Buy if above $19.99 and on 1.5× normal volume or more and below $20.99), floor $19.27; trim 2024-10-21 $22.55; sell 2024-10-30 $19.27; sold 2024-10-30 on H1 · Sell if below {sellPrice}: **-0.7%** in 12 sessions; better than 60% of this run's 309 peer picks.
- bought 2025-10-15 $62.76 (Buy if above $60.55 and on 1.5× normal volume or more and below $63.58), floor $58.99; sell 2025-10-16 $58.99; sold 2025-10-16 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 5% of this run's 309 peer picks.
- bought 2026-07-01 $37.57 (Buy if above $35.99 and on 1.5× normal volume or more and below $37.79), floor $35.32; sell 2026-07-08 $35.32; sold 2026-07-08 on H1 · Sell if below {sellPrice}: **-6.0%** in 4 sessions; better than 5% of this run's 309 peer picks.

## HOOD

HOOD moved +56.5% in early (2023), +24.9% in mid-run (apr–jul 2026), -11.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | bought 2023-12-20 $12.62, sold 2023-12-21 +2.1% (H2 · Sell if below {flagHigh} · only on the close) | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | bought 2023-12-20 $12.62, sold 2023-12-21 +2.1% (H2 · Sell if below {flagHigh} · only on the close) | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 39 times (9 ended in a buy, 7 by Stop watching, 23 failing its test at a review); 9 picks.
- bought 2023-12-20 $12.62 (Buy if above $12.39 and on 1.5× normal volume or more and below $13.01), floor $11.61; sell 2023-12-21 $12.89; sold 2023-12-21 on H2 · Sell if below {flagHigh} · only on the close: **+2.1%** in 1 sessions; better than 72% of this run's 305 peer picks.
- bought 2024-03-14 $18.05 (Buy if above $17.62 and on 1.5× normal volume or more and below $18.50), floor $16.61; sell 2024-03-19 $17.24; sold 2024-03-19 on H2 · Sell if below {flagHigh} · only on the close: **-4.5%** in 3 sessions; better than 25% of this run's 305 peer picks.
- bought 2024-05-17 $20.09 (Buy if above $19.47 and on 1.5× normal volume or more and below $20.44), floor $18.48; sell 2024-05-23 $19.24; sold 2024-05-23 on H2 · Sell if below {flagHigh} · only on the close: **-4.2%** in 4 sessions; better than 27% of this run's 305 peer picks.
- bought 2024-05-30 $21.84 (Buy if above $21.21 and on 1.5× normal volume or more and below $22.27), floor $20.09; sell 2024-05-31 $20.90; sold 2024-05-31 on H2 · Sell if below {flagHigh} · only on the close: **-4.3%** in 1 sessions; better than 26% of this run's 305 peer picks.
- bought 2024-06-06 $22.97 (Buy if above $22.40 and on 1.5× normal volume or more and below $23.52), floor $21.13; sell 2024-06-07 $22.18; sold 2024-06-07 on H2 · Sell if below {flagHigh} · only on the close: **-3.4%** in 1 sessions; better than 35% of this run's 305 peer picks.
- bought 2024-07-16 $24.63 (Buy if above $24.28 and on 1.5× normal volume or more and below $25.49), floor $22.66; sell 2024-07-18 $22.83; sold 2024-07-18 on H2 · Sell if below {flagHigh} · only on the close: **-7.3%** in 2 sessions; better than 14% of this run's 305 peer picks.
- bought 2024-10-30 $28.21 (Buy if above $27.60 and on 1.5× normal volume or more and below $28.98), floor $25.95; sell 2024-10-31 $25.95; sold 2024-10-31 on H1 · Sell if below {sellPrice}: **-8.0%** in 1 sessions; better than 3% of this run's 305 peer picks.
- bought 2024-11-06 $29.86 (Buy if above $28.58 and on 1.5× normal volume or more and below $30.01), floor $27.47; trim 2024-11-11 $32.94; sell 2024-12-18 $37.08; sold 2024-12-18 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+19.6%** in 29 sessions; better than 92% of this run's 305 peer picks.
- bought 2025-09-19 $124.78 (Buy if above $123.44 and on 1.5× normal volume or more and below $129.61), floor $114.80; sell 2025-09-25 $122.65; sold 2025-09-25 on H2 · Sell if below {flagHigh} · only on the close: **-1.7%** in 4 sessions; better than 53% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 39 times (9 ended in a buy, 7 by Stop watching, 23 failing its test at a review); 9 picks.
- bought 2023-12-20 $12.62 (Buy if above $12.39 and on 1.5× normal volume or more and below $13.01), floor $11.86; sell 2023-12-21 $12.89; sold 2023-12-21 on H2 · Sell if below {flagHigh} · only on the close: **+2.1%** in 1 sessions; better than 72% of this run's 309 peer picks.
- bought 2024-03-14 $18.05 (Buy if above $17.62 and on 1.5× normal volume or more and below $18.50), floor $16.97; sell 2024-03-19 $16.97; sold 2024-03-19 on H1 · Sell if below {sellPrice}: **-6.0%** in 3 sessions; better than 5% of this run's 309 peer picks.
- bought 2024-05-17 $20.09 (Buy if above $19.47 and on 1.5× normal volume or more and below $20.44), floor $18.88; sell 2024-05-23 $19.24; sold 2024-05-23 on H2 · Sell if below {flagHigh} · only on the close: **-4.2%** in 4 sessions; better than 30% of this run's 309 peer picks.
- bought 2024-05-30 $21.84 (Buy if above $21.21 and on 1.5× normal volume or more and below $22.27), floor $20.53; sell 2024-05-31 $20.53; sold 2024-05-31 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 5% of this run's 309 peer picks.
- bought 2024-06-06 $22.97 (Buy if above $22.40 and on 1.5× normal volume or more and below $23.52), floor $21.59; sell 2024-06-07 $22.18; sold 2024-06-07 on H2 · Sell if below {flagHigh} · only on the close: **-3.4%** in 1 sessions; better than 37% of this run's 309 peer picks.
- bought 2024-07-16 $24.63 (Buy if above $24.28 and on 1.5× normal volume or more and below $25.49), floor $23.15; sell 2024-07-18 $23.15; sold 2024-07-18 on H1 · Sell if below {sellPrice}: **-6.0%** in 2 sessions; better than 5% of this run's 309 peer picks.
- bought 2024-10-30 $28.21 (Buy if above $27.60 and on 1.5× normal volume or more and below $28.98), floor $26.52; sell 2024-10-31 $26.02; sold 2024-10-31 on H1 · Sell if below {sellPrice}: **-7.8%** in 1 sessions; better than 3% of this run's 309 peer picks.
- bought 2024-11-06 $29.86 (Buy if above $28.58 and on 1.5× normal volume or more and below $30.01), floor $28.07; trim 2024-11-11 $32.94; sell 2024-12-12 $36.35; sold 2024-12-12 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+18.0%** in 25 sessions; better than 93% of this run's 309 peer picks.
- bought 2025-09-19 $124.78 (Buy if above $123.44 and on 1.5× normal volume or more and below $129.61), floor $117.29; sell 2025-09-25 $122.65; sold 2025-09-25 on H2 · Sell if below {flagHigh} · only on the close: **-1.7%** in 4 sessions; better than 53% of this run's 309 peer picks.

## KEYS

KEYS moved -7.0% in early (2023), +13.0% in mid-run (apr–jul 2026), +0.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | not watched: passed its test 0 of 250 mornings checked | bought 2026-06-18 $363.67, sold 2026-06-23 -3.0% (H2 · Sell if below {flagHigh} · only on the close) | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | not watched: passed its test 0 of 250 mornings checked | bought 2026-06-18 $363.67, sold 2026-06-23 -3.0% (H2 · Sell if below {flagHigh} · only on the close) | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 6 times (2 ended in a buy, 0 by Stop watching, 4 failing its test at a review); 2 picks.
- bought 2026-02-20 $243.54 (Buy if above $242.62 and on 1.5× normal volume or more and below $254.75), floor $224.06; trim 2026-02-25 $301.48; sell 2026-03-20 $277.53; sold 2026-03-20 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+17.2%** in 20 sessions; better than 90% of this run's 305 peer picks.
- bought 2026-06-18 $363.67 (Buy if above $359.05 and on 1.5× normal volume or more and below $377), floor $334.58; sell 2026-06-23 $352.58; sold 2026-06-23 on H2 · Sell if below {flagHigh} · only on the close: **-3.0%** in 2 sessions; better than 41% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 6 times (2 ended in a buy, 0 by Stop watching, 4 failing its test at a review); 2 picks.
- bought 2026-02-20 $243.54 (Buy if above $242.62 and on 1.5× normal volume or more and below $254.75), floor $228.93; trim 2026-02-25 $301.48; sell 2026-03-09 $267.93; sold 2026-03-09 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+14.6%** in 11 sessions; better than 89% of this run's 309 peer picks.
- bought 2026-06-18 $363.67 (Buy if above $359.05 and on 1.5× normal volume or more and below $377), floor $341.85; sell 2026-06-23 $352.58; sold 2026-06-23 on H2 · Sell if below {flagHigh} · only on the close: **-3.0%** in 2 sessions; better than 43% of this run's 309 peer picks.

## META

META moved +194.1% in early (2023), -2.7% in mid-run (apr–jul 2026), +6.8% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | watched (4 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | watched (4 spells), no buy fired | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 5 times (0 ended in a buy, 2 by Stop watching, 3 failing its test at a review); 0 picks.

**MOMENTUM_FLAG, as the account runs it:** watched 5 times (0 ended in a buy, 2 by Stop watching, 3 failing its test at a review); 0 picks.

## MSFT

MSFT moved +56.8% in early (2023), +25.5% in mid-run (apr–jul 2026), -6.2% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | not watched: passed its test 0 of 250 mornings checked | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | not watched: passed its test 0 of 250 mornings checked | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 0 times (0 ended in a buy, 0 by Stop watching, 0 failing its test at a review); 0 picks.

**MOMENTUM_FLAG, as the account runs it:** watched 0 times (0 ended in a buy, 0 by Stop watching, 0 failing its test at a review); 0 picks.

## MU

MU moved +70.7% in early (2023), +143.6% in mid-run (apr–jul 2026), -12.2% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | watched (2 spells), no buy fired | watched (4 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | watched (2 spells), no buy fired | watched (4 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 28 times (3 ended in a buy, 2 by Stop watching, 23 failing its test at a review); 3 picks.
- bought 2024-04-01 $124.30 (Buy if above $122.46 and on 1.5× normal volume or more and below $128.58), floor $114.36; sell 2024-04-10 $122.20; sold 2024-04-10 on H2 · Sell if below {flagHigh} · only on the close: **-1.7%** in 7 sessions; better than 53% of this run's 305 peer picks.
- bought 2024-06-05 $133.71 (Buy if above $133.30 and on 1.5× normal volume or more and below $139.97), floor $123.01; sell 2024-06-06 $130.07; sold 2024-06-06 on H2 · Sell if below {flagHigh} · only on the close: **-2.7%** in 1 sessions; better than 43% of this run's 305 peer picks.
- bought 2025-12-19 $265.92 (Buy if above $264.75 and on 1.5× normal volume or more and below $277.99), floor $244.65; trim 2025-12-29 $292.51; add 2026-01-06 $343.43; sell 2026-02-09 $383.50; sold 2026-02-09 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+25.8%** in 33 sessions; better than 94% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 28 times (3 ended in a buy, 2 by Stop watching, 23 failing its test at a review); 3 picks.
- bought 2024-04-01 $124.30 (Buy if above $122.46 and on 1.5× normal volume or more and below $128.58), floor $116.84; sell 2024-04-10 $122.20; sold 2024-04-10 on H2 · Sell if below {flagHigh} · only on the close: **-1.7%** in 7 sessions; better than 53% of this run's 309 peer picks.
- bought 2024-06-05 $133.71 (Buy if above $133.30 and on 1.5× normal volume or more and below $139.97), floor $125.69; sell 2024-06-06 $130.07; sold 2024-06-06 on H2 · Sell if below {flagHigh} · only on the close: **-2.7%** in 1 sessions; better than 44% of this run's 309 peer picks.
- bought 2025-12-19 $265.92 (Buy if above $264.75 and on 1.5× normal volume or more and below $277.99), floor $249.96; trim 2025-12-29 $292.51; add 2026-01-06 $343.43; sell 2026-02-04 $387.17; sold 2026-02-04 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+26.8%** in 30 sessions; better than 96% of this run's 309 peer picks.

## NFLX

NFLX moved +65.1% in early (2023), -25.4% in mid-run (apr–jul 2026), -2.1% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | bought 2023-01-20 $34.25, sold 2023-02-10 +1.4% (H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy) | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | bought 2023-01-20 $34.25, sold 2023-02-10 +1.4% (H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy) | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 5 times (1 ended in a buy, 0 by Stop watching, 4 failing its test at a review); 1 pick.
- bought 2023-01-20 $34.25 (Buy if above $33.67 and on 1.5× normal volume or more and below $35.35), floor $31.51; sell 2023-02-10 $34.74; sold 2023-02-10 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+1.4%** in 15 sessions; better than 70% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 5 times (1 ended in a buy, 0 by Stop watching, 4 failing its test at a review); 1 pick.
- bought 2023-01-20 $34.25 (Buy if above $33.67 and on 1.5× normal volume or more and below $35.35), floor $32.20; sell 2023-02-10 $34.74; sold 2023-02-10 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+1.4%** in 15 sessions; better than 70% of this run's 309 peer picks.

## NVDA

NVDA moved +238.9% in early (2023), +15.1% in mid-run (apr–jul 2026), -22.5% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | bought 2023-02-23 $23.66, sold 2023-03-01 -4.1% (H2 · Sell if below {flagHigh} · only on the close) | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | bought 2023-02-23 $23.66, sold 2023-03-01 -4.1% (H2 · Sell if below {flagHigh} · only on the close) | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 28 times (1 ended in a buy, 3 by Stop watching, 24 failing its test at a review); 1 pick.
- bought 2023-02-23 $23.66 (Buy if above $23.05 and on 1.5× normal volume or more and below $24.20), floor $21.77; sell 2023-03-01 $22.70; sold 2023-03-01 on H2 · Sell if below {flagHigh} · only on the close: **-4.1%** in 4 sessions; better than 29% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 28 times (1 ended in a buy, 3 by Stop watching, 24 failing its test at a review); 1 pick.
- bought 2023-02-23 $23.66 (Buy if above $23.05 and on 1.5× normal volume or more and below $24.20), floor $22.24; sell 2023-03-01 $22.70; sold 2023-03-01 on H2 · Sell if below {flagHigh} · only on the close: **-4.1%** in 4 sessions; better than 31% of this run's 309 peer picks.

## PANW

PANW moved +111.3% in early (2023), +107.0% in mid-run (apr–jul 2026), +13.0% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | watched (3 spells), no buy fired | watched (2 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | watched (3 spells), no buy fired | watched (2 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 10 times (0 ended in a buy, 0 by Stop watching, 10 failing its test at a review); 0 picks.

**MOMENTUM_FLAG, as the account runs it:** watched 10 times (0 ended in a buy, 0 by Stop watching, 10 failing its test at a review); 0 picks.

## PLTR

PLTR moved +167.4% in early (2023), -15.9% in mid-run (apr–jul 2026), +1.2% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | 4 picks, 0 of 4 sold up, -11.7% compounded | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 17 mornings checked |
| MOMENTUM_FLAG | account | 4 picks, 0 of 4 sold up, -9.8% compounded | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 17 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 44 times (9 ended in a buy, 6 by Stop watching, 29 failing its test at a review); 9 picks.
- bought 2023-02-14 $9.22 (Buy if above $9.21 and on 1.5× normal volume or more and below $9.67), floor $8.48; sell 2023-02-17 $9.20; sold 2023-02-17 on H2 · Sell if below {flagHigh} · only on the close: **-0.2%** in 3 sessions; better than 63% of this run's 305 peer picks.
- bought 2023-04-14 $8.81 (Buy if above $8.65 and on 1.5× normal volume or more and below $9.08), floor $8.11; sell 2023-04-18 $8.73; sold 2023-04-18 on H2 · Sell if below {flagHigh} · only on the close: **-0.9%** in 2 sessions; better than 60% of this run's 305 peer picks.
- bought 2023-07-31 $19.84 (Buy if above $19 and on 1.5× normal volume or more and below $19.95), floor $18.25; sell 2023-08-02 $18.25; sold 2023-08-02 on H1 · Sell if below {sellPrice}: **-8.0%** in 2 sessions; better than 3% of this run's 305 peer picks.
- bought 2023-11-10 $19.67 (Buy if above $19.17 and on 1.5× normal volume or more and below $20.13), floor $18.10; sell 2023-11-27 $19.08; sold 2023-11-27 on H2 · Sell if below {flagHigh} · only on the close: **-3.0%** in 10 sessions; better than 41% of this run's 305 peer picks.
- bought 2024-03-06 $26.16 (Buy if above $25.53 and on 1.5× normal volume or more and below $26.81), floor $24.07; sell 2024-03-11 $25.35; sold 2024-03-11 on H2 · Sell if below {flagHigh} · only on the close: **-3.1%** in 3 sessions; better than 38% of this run's 305 peer picks.
- bought 2024-09-09 $34.60 (Buy if above $33.13 and on 1.5× normal volume or more and below $34.79), floor $31.83; sell 2024-10-31 $41.56; sold 2024-10-31 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+20.1%** in 38 sessions; better than 93% of this run's 305 peer picks.
- bought 2025-02-03 $83.74 (Buy if above $82.24 and on 1.5× normal volume or more and below $86.35), floor $77.04; trim 2025-02-06 $101.09; sell 2025-02-24 $90.68; sold 2025-02-24 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+12.4%** in 14 sessions; better than 86% of this run's 305 peer picks.
- bought 2025-09-19 $182.39 (Buy if above $177.90 and on 1.5× normal volume or more and below $186.80), floor $167.80; sell 2025-09-26 $177.57; sold 2025-09-26 on H2 · Sell if below {flagHigh} · only on the close: **-2.6%** in 5 sessions; better than 44% of this run's 305 peer picks.
- bought 2026-10-08 $198.78 (Buy if above $194.78 and on 1.5× normal volume or more and below $204.52), floor $182.88; sell 2026-10-16 $186.03; sold 2026-10-16 on H2 · Sell if below {flagHigh} · only on the close: **-6.4%** in 6 sessions; better than 17% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 44 times (9 ended in a buy, 6 by Stop watching, 29 failing its test at a review); 9 picks.
- bought 2023-02-14 $9.22 (Buy if above $9.21 and on 1.5× normal volume or more and below $9.67), floor $8.67; sell 2023-02-17 $9.20; sold 2023-02-17 on H2 · Sell if below {flagHigh} · only on the close: **-0.2%** in 3 sessions; better than 64% of this run's 309 peer picks.
- bought 2023-04-14 $8.81 (Buy if above $8.65 and on 1.5× normal volume or more and below $9.08), floor $8.28; sell 2023-04-18 $8.73; sold 2023-04-18 on H2 · Sell if below {flagHigh} · only on the close: **-0.9%** in 2 sessions; better than 60% of this run's 309 peer picks.
- bought 2023-07-31 $19.84 (Buy if above $19 and on 1.5× normal volume or more and below $19.95), floor $18.65; sell 2023-08-02 $18.65; sold 2023-08-02 on H1 · Sell if below {sellPrice}: **-6.0%** in 2 sessions; better than 5% of this run's 309 peer picks.
- bought 2023-11-10 $19.67 (Buy if above $19.17 and on 1.5× normal volume or more and below $20.13), floor $18.49; sell 2023-11-27 $19.08; sold 2023-11-27 on H2 · Sell if below {flagHigh} · only on the close: **-3.0%** in 10 sessions; better than 43% of this run's 309 peer picks.
- bought 2024-03-06 $26.16 (Buy if above $25.53 and on 1.5× normal volume or more and below $26.81), floor $24.59; sell 2024-03-11 $25.35; sold 2024-03-11 on H2 · Sell if below {flagHigh} · only on the close: **-3.1%** in 3 sessions; better than 41% of this run's 309 peer picks.
- bought 2024-09-09 $34.60 (Buy if above $33.13 and on 1.5× normal volume or more and below $34.79), floor $32.52; sell 2024-10-31 $41.56; sold 2024-10-31 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+20.1%** in 38 sessions; better than 94% of this run's 309 peer picks.
- bought 2025-02-03 $83.74 (Buy if above $82.24 and on 1.5× normal volume or more and below $86.35), floor $78.72; trim 2025-02-06 $101.09; sell 2025-02-20 $102.91; sold 2025-02-20 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+22.2%** in 12 sessions; better than 95% of this run's 309 peer picks.
- bought 2025-09-19 $182.39 (Buy if above $177.90 and on 1.5× normal volume or more and below $186.80), floor $171.45; sell 2025-09-26 $177.57; sold 2025-09-26 on H2 · Sell if below {flagHigh} · only on the close: **-2.6%** in 5 sessions; better than 45% of this run's 309 peer picks.
- bought 2026-10-08 $198.78 (Buy if above $194.78 and on 1.5× normal volume or more and below $204.52), floor $186.85; sell 2026-10-16 $186.85; sold 2026-10-16 on H1 · Sell if below {sellPrice}: **-6.0%** in 6 sessions; better than 5% of this run's 309 peer picks.

## PRAX

PRAX moved -37.6% in early (2023), -4.5% in mid-run (apr–jul 2026), +42.1% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | not watched: outside the floors | watched (1 spell), no buy fired | watched (2 spells), no buy fired |
| MOMENTUM_FLAG | account | not watched: outside the floors | watched (1 spell), no buy fired | watched (2 spells), no buy fired |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 16 times (1 ended in a buy, 3 by Stop watching, 11 failing its test at a review, one still open); 1 pick.
- bought 2025-02-14 $90.77 (Buy if above $90.33 and on 1.5× normal volume or more and below $94.85), floor $83.51; sell 2025-02-18 $83.51; sold 2025-02-18 on H1 · Sell if below {sellPrice}: **-8.0%** in 1 sessions; better than 3% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 16 times (1 ended in a buy, 3 by Stop watching, 11 failing its test at a review, one still open); 1 pick.
- bought 2025-02-14 $90.77 (Buy if above $90.33 and on 1.5× normal volume or more and below $94.85), floor $85.32; sell 2025-02-18 $85.32; sold 2025-02-18 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 5% of this run's 309 peer picks.

## SMCI

SMCI moved +246.3% in early (2023), +24.7% in mid-run (apr–jul 2026), -15.8% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | bought 2023-08-08 $34.74, sold 2023-08-09 -14.5% (H1 · Sell if below {sellPrice}) | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | bought 2023-08-08 $34.74, sold 2023-08-09 -14.5% (H1 · Sell if below {sellPrice}) | watched (1 spell), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 25 times (5 ended in a buy, 3 by Stop watching, 17 failing its test at a review); 5 picks.
- bought 2023-08-08 $34.74 (Buy if above $33.79 and on 1.5× normal volume or more and below $35.48), floor $31.96; sell 2023-08-09 $29.71; sold 2023-08-09 on H1 · Sell if below {sellPrice}: **-14.5%** in 1 sessions; better than 1% of this run's 305 peer picks.
- bought 2024-01-09 $34.37 (Buy if above $32.76 and on 1.5× normal volume or more and below $34.40), floor $31.62; sell 2024-01-16 $32.63; sold 2024-01-16 on H2 · Sell if below {flagHigh} · only on the close: **-5.1%** in 4 sessions; better than 22% of this run's 305 peer picks.
- bought 2024-01-30 $51.30 (Buy if above $49.68 and on 1.5× normal volume or more and below $52.16), floor $47.20; trim 2024-02-02 $59.25; add 2024-02-14 $88.06; sell 2024-03-19 $91.10; sold 2024-03-19 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+39.2%** in 34 sessions; better than 97% of this run's 305 peer picks.
- bought 2025-06-20 $45.32 (Buy if above $44.83 and on 1.5× normal volume or more and below $47.07), floor $41.69; sell 2025-06-23 $41.69; sold 2025-06-23 on H1 · Sell if below {sellPrice}: **-8.0%** in 1 sessions; better than 3% of this run's 305 peer picks.
- bought 2025-06-25 $46.61 (Buy if above $46.18 and on 1.5× normal volume or more and below $48.49), floor $42.88; add 2025-07-28 $60.05; sell 2025-08-06 $46.79; sold 2025-08-06 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **-7.1%** in 29 sessions; better than 15% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 26 times (5 ended in a buy, 3 by Stop watching, 18 failing its test at a review); 5 picks.
- bought 2023-08-08 $34.74 (Buy if above $33.79 and on 1.5× normal volume or more and below $35.48), floor $32.66; sell 2023-08-09 $29.71; sold 2023-08-09 on H1 · Sell if below {sellPrice}: **-14.5%** in 1 sessions; better than 1% of this run's 309 peer picks.
- bought 2024-01-09 $34.37 (Buy if above $32.76 and on 1.5× normal volume or more and below $34.40), floor $32.31; sell 2024-01-16 $32.63; sold 2024-01-16 on H2 · Sell if below {flagHigh} · only on the close: **-5.1%** in 4 sessions; better than 28% of this run's 309 peer picks.
- bought 2024-01-30 $51.30 (Buy if above $49.68 and on 1.5× normal volume or more and below $52.16), floor $48.22; trim 2024-02-02 $59.25; add 2024-02-14 $88.06; sell 2024-02-16 $88.87; sold 2024-02-16 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+36.4%** in 13 sessions; better than 98% of this run's 309 peer picks.
- bought 2025-06-20 $45.32 (Buy if above $44.83 and on 1.5× normal volume or more and below $47.07), floor $42.60; sell 2025-06-23 $42.60; sold 2025-06-23 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 5% of this run's 309 peer picks.
- bought 2025-06-25 $46.61 (Buy if above $46.18 and on 1.5× normal volume or more and below $48.49), floor $43.81; add 2025-07-28 $60.05; sell 2025-08-06 $46.79; sold 2025-08-06 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **-7.1%** in 29 sessions; better than 3% of this run's 309 peer picks.

## V

V moved +25.3% in early (2023), +21.1% in mid-run (apr–jul 2026), -0.1% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | not watched: passed its test 0 of 250 mornings checked | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | not watched: passed its test 0 of 250 mornings checked | not watched: passed its test 0 of 84 mornings checked | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 0 times (0 ended in a buy, 0 by Stop watching, 0 failing its test at a review); 0 picks.

**MOMENTUM_FLAG, as the account runs it:** watched 0 times (0 ended in a buy, 0 by Stop watching, 0 failing its test at a review); 0 picks.

## VRT

VRT moved +251.6% in early (2023), -3.6% in mid-run (apr–jul 2026), -9.6% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | bought 2023-01-09 $14.82, sold 2023-01-18 -2.3% (H2 · Sell if below {flagHigh} · only on the close); bought 2023-10-10 $40.58, sold 2023-10-13 -3.6% (H2 · Sell if below {flagHigh} · only on the close) | watched (6 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |
| MOMENTUM_FLAG | account | bought 2023-01-09 $14.82, sold 2023-01-18 -2.3% (H2 · Sell if below {flagHigh} · only on the close); bought 2023-10-10 $40.58, sold 2023-10-13 -3.6% (H2 · Sell if below {flagHigh} · only on the close) | watched (6 spells), no buy fired | not watched: passed its test 0 of 20 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 48 times (6 ended in a buy, 6 by Stop watching, 36 failing its test at a review); 6 picks.
- bought 2023-01-09 $14.82 (Buy if above $14.52 and on 1.5× normal volume or more and below $15.25), floor $13.63; sell 2023-01-18 $14.48; sold 2023-01-18 on H2 · Sell if below {flagHigh} · only on the close: **-2.3%** in 6 sessions; better than 46% of this run's 305 peer picks.
- bought 2023-10-10 $40.58 (Buy if above $40.15 and on 1.5× normal volume or more and below $42.16), floor $37.33; sell 2023-10-13 $39.10; sold 2023-10-13 on H2 · Sell if below {flagHigh} · only on the close: **-3.6%** in 3 sessions; better than 33% of this run's 305 peer picks.
- bought 2024-01-30 $56.66 (Buy if above $55.93 and on 1.5× normal volume or more and below $58.73), floor $52.13; sell 2024-02-21 $58.55; sold 2024-02-21 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+3.3%** in 15 sessions; better than 76% of this run's 305 peer picks.
- bought 2024-04-25 $90.35 (Buy if above $88.70 and on 1.5× normal volume or more and below $93.14), floor $83.12; sell 2024-04-26 $93.49; sold 2024-04-26 on H2 · Sell if below {flagHigh} · only on the close: **+3.5%** in 1 sessions; better than 77% of this run's 305 peer picks.
- bought 2024-09-12 $86.76 (Buy if above $83.75 and on 1.5× normal volume or more and below $87.94), floor $79.82; sell 2024-10-31 $109.29; sold 2024-10-31 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+26.0%** in 35 sessions; better than 95% of this run's 305 peer picks.
- bought 2026-02-09 $202.00 (Buy if above $200.40 and on 1.5× normal volume or more and below $210.42), floor $185.84; sell 2026-02-10 $199.62; sold 2026-02-10 on H2 · Sell if below {flagHigh} · only on the close: **-1.2%** in 1 sessions; better than 58% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 48 times (6 ended in a buy, 6 by Stop watching, 36 failing its test at a review); 6 picks.
- bought 2023-01-09 $14.82 (Buy if above $14.52 and on 1.5× normal volume or more and below $15.25), floor $13.93; sell 2023-01-18 $14.48; sold 2023-01-18 on H2 · Sell if below {flagHigh} · only on the close: **-2.3%** in 6 sessions; better than 47% of this run's 309 peer picks.
- bought 2023-10-10 $40.58 (Buy if above $40.15 and on 1.5× normal volume or more and below $42.16), floor $38.15; sell 2023-10-13 $39.10; sold 2023-10-13 on H2 · Sell if below {flagHigh} · only on the close: **-3.6%** in 3 sessions; better than 35% of this run's 309 peer picks.
- bought 2024-01-30 $56.66 (Buy if above $55.93 and on 1.5× normal volume or more and below $58.73), floor $53.26; sell 2024-02-21 $58.55; sold 2024-02-21 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+3.3%** in 15 sessions; better than 76% of this run's 309 peer picks.
- bought 2024-04-25 $90.35 (Buy if above $88.70 and on 1.5× normal volume or more and below $93.14), floor $84.93; sell 2024-04-26 $93.49; sold 2024-04-26 on H2 · Sell if below {flagHigh} · only on the close: **+3.5%** in 1 sessions; better than 77% of this run's 309 peer picks.
- bought 2024-09-12 $86.76 (Buy if above $83.75 and on 1.5× normal volume or more and below $87.94), floor $81.55; sell 2024-10-31 $109.29; sold 2024-10-31 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+26.0%** in 35 sessions; better than 96% of this run's 309 peer picks.
- bought 2026-02-09 $202.00 (Buy if above $200.40 and on 1.5× normal volume or more and below $210.42), floor $189.88; sell 2026-02-10 $199.62; sold 2026-02-10 on H2 · Sell if below {flagHigh} · only on the close: **-1.2%** in 1 sessions; better than 58% of this run's 309 peer picks.

## WOLF

WOLF moved -37.0% in early (2023), +44.7% in mid-run (apr–jul 2026), +6.9% in the dip (last 20 sessions).

### At the three moments

| Playbook | Run | Early (2023) | Mid-run (Apr–Jul 2026) | The dip (last 20 sessions) |
|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | not watched: passed its test 0 of 250 mornings checked | bought 2026-04-16 $26.54, sold 2026-04-17 -3.7% (H2 · Sell if below {flagHigh} · only on the close); bought 2026-04-24 $31.23, sold 2026-04-27 -8.0% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 17 mornings checked |
| MOMENTUM_FLAG | account | not watched: passed its test 0 of 250 mornings checked | bought 2026-04-16 $26.54, sold 2026-04-17 -6.0% (H1 · Sell if below {sellPrice}); bought 2026-04-24 $31.23, sold 2026-04-27 -6.0% (H1 · Sell if below {sellPrice}) | not watched: passed its test 0 of 17 mornings checked |

### Every pick, start to end

**MOMENTUM_FLAG, as the catalog writes it:** watched 5 times (2 ended in a buy, 0 by Stop watching, 3 failing its test at a review); 2 picks.
- bought 2026-04-16 $26.54 (Buy if above $25.90 and on 1.5× normal volume or more and below $27.20), floor $24.42; sell 2026-04-17 $25.56; sold 2026-04-17 on H2 · Sell if below {flagHigh} · only on the close: **-3.7%** in 1 sessions; better than 32% of this run's 305 peer picks.
- bought 2026-04-24 $31.23 (Buy if above $30.25 and on 1.5× normal volume or more and below $31.76), floor $28.73; sell 2026-04-27 $28.73; sold 2026-04-27 on H1 · Sell if below {sellPrice}: **-8.0%** in 1 sessions; better than 3% of this run's 305 peer picks.

**MOMENTUM_FLAG, as the account runs it:** watched 5 times (2 ended in a buy, 0 by Stop watching, 3 failing its test at a review); 2 picks.
- bought 2026-04-16 $26.54 (Buy if above $25.90 and on 1.5× normal volume or more and below $27.20), floor $24.95; sell 2026-04-17 $24.95; sold 2026-04-17 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 5% of this run's 309 peer picks.
- bought 2026-04-24 $31.23 (Buy if above $30.25 and on 1.5× normal volume or more and below $31.76), floor $29.36; sell 2026-04-27 $29.36; sold 2026-04-27 on H1 · Sell if below {sellPrice}: **-6.0%** in 1 sessions; better than 5% of this run's 309 peer picks.

## The peers: what the same rules bought

Every pick is in the CSV beside this file. Sold picks only in the win rate and averages; the all-picks median marks the ones still held at the last close.

| Playbook | Run | Picks | Still held | Sold ones up | Avg win | Avg loss | Avg per sold pick | All picks' average | All picks' median | Median hold |
|---|---|---|---|---|---|---|---|---|---|---|
| MOMENTUM_FLAG | catalog | 305 | 0 | 36.4% | +14.2% | -4.7% | +2.2% | +2.2% | -1.9% | 3 |
| MOMENTUM_FLAG | account | 309 | 0 | 35.6% | +12.6% | -4.5% | +1.6% | +1.6% | -1.9% | 3 |

**MOMENTUM_FLAG, as the catalog writes it:** the best five and the worst five.

- APP: bought 2024-09-11 $97.57 (Buy if above $93.70 and on 1.5× normal volume or more and below $98.39), floor $89.76; trim 2024-09-16 $111.40; add 2024-10-21 $158.85; sell 2024-12-10 $321.06; sold 2024-12-10 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+139.5%** in 63 sessions
- LITE: bought 2025-06-04 $80.28 (Buy if above $80 and on 1.5× normal volume or more and below $84), floor $73.86; add 2025-07-15 $98.14; sell 2025-10-06 $160.60; sold 2025-10-06 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+87.9%** in 85 sessions
- MRVL: bought 2026-03-31 $99.05 (Buy if above $95.05 and on 1.5× normal volume or more and below $99.80), floor $91.13; trim 2026-04-06 $109.45; add 2026-05-26 $208.26; sell 2026-06-26 $266.77; sold 2026-06-26 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+87.3%** in 60 sessions
- PENG: bought 2026-05-04 $32.40 (Buy if above $31.30 and on 1.5× normal volume or more and below $32.87), floor $29.81; trim 2026-05-07 $38.24; sell 2026-06-26 $62.28; sold 2026-06-26 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+67.7%** in 37 sessions
- LITE: bought 2025-10-24 $179.30 (Buy if above $178.49 and on 1.5× normal volume or more and below $187.41), floor $164.96; trim 2025-10-29 $201.09; add 2025-11-10 $259.89; sell 2026-01-05 $357.05; sold 2026-01-05 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+59.4%** in 48 sessions
- …
- SMCI: bought 2023-08-08 $34.74 (Buy if above $33.79 and on 1.5× normal volume or more and below $35.48), floor $31.96; sell 2023-08-09 $29.71; sold 2023-08-09 on H1 · Sell if below {sellPrice}: **-14.5%** in 1 sessions
- CRDO: bought 2025-01-17 $80.02 (Buy if above $78.80 and on 1.5× normal volume or more and below $82.74), floor $73.62; sell 2025-01-27 $68.26; sold 2025-01-27 on H1 · Sell if below {sellPrice}: **-14.7%** in 5 sessions
- PENG: bought 2025-09-10 $25.64 (Buy if above $25.14 and on 1.5× normal volume or more and below $26.40), floor $23.59; add 2025-10-06 $29.30; sell 2025-10-08 $22.19; sold 2025-10-08 on H1 · Sell if below {sellPrice}: **-17.1%** in 20 sessions
- COHR: bought 2025-08-07 $113.82 (Buy if above $111.61 and on 1.5× normal volume or more and below $117.19), floor $104.71; sell 2025-08-14 $91.10; sold 2025-08-14 on H1 · Sell if below {sellPrice}: **-20.0%** in 5 sessions
- CRDO: bought 2023-02-01 $17.94 (Buy if above $17.65 and on 1.5× normal volume or more and below $18.53), floor $16.50; sell 2023-02-15 $10.67; sold 2023-02-15 on H1 · Sell if below {sellPrice}: **-40.5%** in 10 sessions

**MOMENTUM_FLAG, as the account runs it:** the best five and the worst five.

- APP: bought 2024-09-11 $97.57 (Buy if above $93.70 and on 1.5× normal volume or more and below $98.39), floor $91.72; trim 2024-09-16 $111.40; add 2024-10-21 $158.85; sell 2024-12-09 $354.99; sold 2024-12-09 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+162.1%** in 62 sessions
- LITE: bought 2025-06-04 $80.28 (Buy if above $80 and on 1.5× normal volume or more and below $84), floor $75.46; add 2025-07-15 $98.14; sell 2025-09-25 $146.62; sold 2025-09-25 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+71.6%** in 78 sessions
- AAOI: bought 2026-02-20 $51.68 (Buy if above $50.80 and on 1.5× normal volume or more and below $53.34), floor $48.58; trim 2026-02-25 $57.20; sell 2026-03-03 $91.50; sold 2026-03-03 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+55.1%** in 7 sessions
- HIMS: bought 2024-02-06 $9.42 (Buy if above $9.27 and on 1.5× normal volume or more and below $9.73), floor $8.85; add 2024-02-26 $10.25; sell 2024-04-02 $14.99; sold 2024-04-02 on H6 · Sell if below the 20-day average · only on the close and 5 trading days after the buy: **+54.8%** in 38 sessions
- MRVL: bought 2026-03-31 $99.05 (Buy if above $95.05 and on 1.5× normal volume or more and below $99.80), floor $93.11; trim 2026-04-06 $109.45; sell 2026-05-19 $163.33; sold 2026-05-19 on Sell if down 15% from the high since we bought and up 1% from what we paid: **+46.9%** in 34 sessions
- …
- SMCI: bought 2023-08-08 $34.74 (Buy if above $33.79 and on 1.5× normal volume or more and below $35.48), floor $32.66; sell 2023-08-09 $29.71; sold 2023-08-09 on H1 · Sell if below {sellPrice}: **-14.5%** in 1 sessions
- CRDO: bought 2025-01-17 $80.02 (Buy if above $78.80 and on 1.5× normal volume or more and below $82.74), floor $75.22; sell 2025-01-27 $68.26; sold 2025-01-27 on H1 · Sell if below {sellPrice}: **-14.7%** in 5 sessions
- PENG: bought 2025-09-10 $25.64 (Buy if above $25.14 and on 1.5× normal volume or more and below $26.40), floor $24.10; add 2025-10-06 $29.30; sell 2025-10-08 $22.19; sold 2025-10-08 on H1 · Sell if below {sellPrice}: **-17.1%** in 20 sessions
- COHR: bought 2025-08-07 $113.82 (Buy if above $111.61 and on 1.5× normal volume or more and below $117.19), floor $106.99; sell 2025-08-14 $91.10; sold 2025-08-14 on H1 · Sell if below {sellPrice}: **-20.0%** in 5 sessions
- CRDO: bought 2023-02-01 $17.94 (Buy if above $17.65 and on 1.5× normal volume or more and below $18.53), floor $16.86; sell 2023-02-15 $10.67; sold 2023-02-15 on H1 · Sell if below {sellPrice}: **-40.5%** in 10 sessions
