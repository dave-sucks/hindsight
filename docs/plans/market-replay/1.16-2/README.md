# Hub row 1.16-2: replays (Dec 9, 2026)

The chip stocks (Nasdaq's semiconductor and AI-hardware industries, the peer set of reviews 1.3 and 1.15) plus the case set's 29 stocks (lib/market-replay/cases.ts), 2023-01-03 to 2026-12-01. Each run is the repo's script, before the change and after it; "alone" is the playbook as the catalog writes it (8% widest stop), "ruled" is as the account and the playbook's analyst run it (Tech Leaders: 8% stop, Stop when buying, its own and the account's triggers).

    CASES=ACN,ANET,APP,ASML,AXGN,CELH,CRDO,CRWD,CSCO,EME,ENPH,FIVE,FSLR,GEV,HIMS,HOOD,KEYS,META,MSFT,MU,NFLX,NVDA,PANW,PLTR,PRAX,SMCI,V,VRT,WOLF
    npx tsx --env-file=.env.local scripts/market-replay.ts --peers --focus $CASES --playbook BASE_BREAKOUT \
      --from 2023-01-03 --to 2026-12-01 --account 34f5c589-e216-4afe-9ee8-613c13f300e7 --cache <dir> --out <dir>

## Floors under the last tight area (base breakout)

| | Trades | Win rate | Average | Median | Worst | Without the best 3 |
|---|---|---|---|---|---|---|
| Before, alone (floor on the base's low) | 188 | 29% | +16.18% | −1.90% | −21.1% | +9.65% |
| After, alone (floor on the last tight area's low) | 188 | 29% | +16.19% | −1.90% | −21.1% | +9.65% |
| Before, as Tech Leaders runs it | 242 | 30% | +2.33% | −2.20% | −21.1% | +1.62% |
| After, as Tech Leaders runs it | 242 | 30% | +2.34% | −2.20% | −21.1% | +1.63% |

35 of the 188 floors moved, and none of those trades ended differently. 185 of 188 floors sit at the 8% stop before and after: at a breakout the tight area's low is usually still more than 8% under the buy, so the stop sets the floor either way.

Output: floors-before.md, floors-after.md and their _picks.csv.
