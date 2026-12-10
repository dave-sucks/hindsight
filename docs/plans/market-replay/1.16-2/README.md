# Hub row 1.16-2: the flag's early trim and trailing sale (Dec 9, 2026)

The chip stocks (the peer set of reviews 1.3 and 1.15) plus the case set's 29 stocks, 2023-01-03 to 2026-12-01, through the repo's script, before and after. "Alone" is the playbook as the catalog writes it; "ruled" as the account and Tech Leaders run it.

    CASES=ACN,ANET,APP,ASML,AXGN,CELH,CRDO,CRWD,CSCO,EME,ENPH,FIVE,FSLR,GEV,HIMS,HOOD,KEYS,META,MSFT,MU,NFLX,NVDA,PANW,PLTR,PRAX,SMCI,V,VRT,WOLF
    npx tsx --env-file=.env.local scripts/market-replay.ts --peers --focus $CASES --playbook MOMENTUM_FLAG \
      --from 2023-01-03 --to 2026-12-01 --account 34f5c589-e216-4afe-9ee8-613c13f300e7 --cache <dir> --out <dir>

The change: trim a third 3 to 5 trading days after the buy when up 10% or more; sell on a close under the 20-day average 5 or more trading days after the buy.

| | Trades | Win rate | Average | Median | Best | Without the best 3 | Sum |
|---|---|---|---|---|---|---|---|
| Before, alone | 263 | 16% | +6.73% | −3.80% | +579.1% | +1.04% | +1770% |
| After, alone | 305 | 36% | +2.16% | −1.90% | +139.5% | +1.14% | +658% |
| Trim only, alone | 263 | 21% | +6.15% | −3.30% | +579.1% | +0.96% | +1618% |
| Before, as Tech Leaders runs it | 305 | 31% | +1.82% | −2.80% | +217.0% | +0.61% | +555% |
| After, as Tech Leaders runs it | 309 | 36% | +1.58% | −1.90% | +162.1% | +0.65% | +489% |
| Trim only, as Tech Leaders runs it | 305 | 33% | +1.68% | −2.20% | +162.1% | +0.67% | +514% |

No gain. The 20-day sale doubles the win rate and cuts the runs that pay for the playbook: before, 25 flags were still held at the end at +122.7% on average. The trim alone takes a third off the same runs.
