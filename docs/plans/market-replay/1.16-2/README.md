# Hub row 1.16-2: the pullback's prior high (Dec 9, 2026)

The chip stocks (the peer set of reviews 1.3 and 1.15) plus the case set's 29 stocks, 2023-01-03 to 2026-12-01, through the repo's script: before on main (half sold at the prior high), after on this branch (a Review there, nothing sold). The replay asks no agent, so "after" is the case where the agent holds at every Review. "Alone" is the playbook as the catalog writes it; "ruled" is as the account and its analyst run it.

    CASES=ACN,ANET,APP,ASML,AXGN,CELH,CRDO,CRWD,CSCO,EME,ENPH,FIVE,FSLR,GEV,HIMS,HOOD,KEYS,META,MSFT,MU,NFLX,NVDA,PANW,PLTR,PRAX,SMCI,V,VRT,WOLF
    npx tsx --env-file=.env.local scripts/market-replay.ts --peers --focus $CASES --playbook MA_PULLBACK \
      --from 2023-01-03 --to 2026-12-01 --account 34f5c589-e216-4afe-9ee8-613c13f300e7 --cache <dir> --out <dir>

| | Trades | Win rate | Average | Median | Worst | Best | Without the best 3 | Sum |
|---|---|---|---|---|---|---|---|---|
| Before, alone | 671 | 34% | +1.77% | −3.30% | −30.5% | +204.8% | +1.13% | +1187% |
| After, alone | 671 | 24% | +3.09% | −4.10% | −45.8% | +391.9% | +1.92% | +2071% |
| Before, as the account runs it | 774 | 34% | +1.27% | −3.50% | −30.5% | +104.7% | +0.95% | +981% |
| After, as the account runs it | 774 | 28% | +2.01% | −4.10% | −45.8% | +199.9% | +1.43% | +1559% |

266 of the 774 trades sold half at the prior high before. Without that sale, the average and the average without the best 3 both rise. The cost: fewer winners, and the full position takes a gap through the floor. The worst is VISN, bought 2026-03-31: −45.8% against −20.7% when half had been sold.
