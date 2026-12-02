# Market replay: Compounder accumulation (COMPOUNDER_ACCUMULATION), 2026-09-01 to 2026-12-01

What the playbook would have bought on the whole market over 64 trading days, and how each buy ended, from what was known each day. Made by `scripts/market-replay.ts` (no model calls). Every pick is listed, not only the winners.

## How it was run

- **Universe:** US common stocks and REITs listed on the NYSE, Nasdaq or NYSE American, with a market cap of at least $1B and an average dollar volume of at least $20M over the last 50 sessions, both as of the session before each day. Today's market cap is scaled by the price then; a stock delisted since (bought out, gone bust) is not in today's listings and so not replayed.
- **Who belongs**, checked each morning a stock isn't watched or held, and again at the watch's review clock: "Return on capital (operating income ÷ (total assets − current liabilities)) averaged at least 20% over the last five fiscal years, with no year under 15%"; "Free cash flow at least 80% of net income over those five years"; "The latest gross margin within 5 points of its five-year high, where the company reports one". Not checked (judgment): "A business that will be structurally more valuable in 3–5 years". The statements are Finnhub's filed annual reports, read as the Writer's quality numbers read them (`businessQuality`), filed by the day before; five filed years are required.
- **The playbook's triggers**, priced from the chart through the last session the way `pricedTemplate` prices them:
  - W1 · Buy if above {pivot} (the base's high) and above 1.5× normal volume and above the 200-day average (on the watch)
  - W2 · Buy if within 2% of the 50-day average and above the 200-day average (on the watch)
  - W3 · Buy if above the 50-day average and above the 200-day average (on the watch)
  - W4 · Review every 30 days (on the watch)
  - H1 · Sell if below {sellPrice} (the sell price) (with the buy)
  - H2 · Review every 30 days (at the fill)
  - H3 · Review 60 days after the buy (at the fill)
  - H4 · Add if above 7% from our entry (at the fill)
- **Each day** is walked as the five-minute check sees it, in the order worse for a long: the open, down to the low, up to the high, to the close, then the 16:20 close pass. A trigger fires when it becomes true and not again until a close finds it false (`shouldFire`). Volume so far isn't in a daily bar, so a volume condition is read only at the close pass, on the day's volume; a breakout's buy can fire there and nowhere earlier.
- **A buy** fills where its trigger first held. Its floor is the playbook's (`playbookFloor`); where the words refuse it, the replay names the nearest price the rules allow, marked ² in the table. A buy with no floor the rules allow at all is refused, as place_trade refuses it. Every sale, trim and add a trigger fires is taken at the price it first held; a review is counted and changes nothing (no agent is asked). Approval is assumed.
- **Not modelled:** a model's judgment (reviews, the Writer's choice, the run after the buy tailoring the holding triggers), news, earnings and filings triggers (no data here, so they never fire), portfolio limits and sizing. One buy per stock at a time; a stock can be bought again after it is sold.

## Base rates

SPY moved -3.7% over the range (2026-08-31 close to 2026-12-01 close). A return is on the dollars put in, the shares still held marked at the range's last close.

**The playbook as the catalog writes it** (its own triggers, no inherited rules):

| Picks | Sold | Still held | Win rate (sold) | Median hold (sold) | Average win | Average loss | Average per sold pick | All picks: up | All picks: average | All picks: median |
|---|---|---|---|---|---|---|---|---|---|---|
| 151 | 85 | 66 | 0% | 6 sessions | — | -6.8% | -6.8% | 30.5% | -1.4% | -2.7% |

With each day's high taken before its low instead: 157 picks, 0% of the sold ones up, average per sold pick -6.7%, all picks' median -2.8%. A daily bar doesn't say which came first; the two runs show what that assumption is worth.

**As the account and Secular Compounder runs it** (the account's playbook list and numbers, the inherited rules, and Stop when buying at 6%):

| Picks | Sold | Still held | Win rate (sold) | Median hold (sold) | Average win | Average loss | Average per sold pick | All picks: up | All picks: average | All picks: median |
|---|---|---|---|---|---|---|---|---|---|---|
| 168 | 104 | 64 | 7.7% | 8 sessions | +7.3% | -7.2% | -6.1% | 32.1% | -1.5% | -6.0% |

49 of the 151 picks were bought on the first day: the watch was written that morning and a buy trigger was already true, which fires at once. Without them: 102 picks, 0% of the sold ones up, average per sold pick -6.6%, all picks' median -2.5%.

### How the picks ended

The playbook alone:

| Ended by | From | Picks | Average return |
|---|---|---|---|
| H1 · Sell if below {sellPrice} | playbook | 85 | -6.8% |
| open | — | 66 | +5.5% |

As the account and Secular Compounder runs it:

| Ended by | From | Picks | Average return |
|---|---|---|---|
| Stop when buying · Sell if below the line 6% under the buy | Stop when buying | 96 | -7.2% |
| open | — | 64 | +6.0% |
| Sell if below 15% from the high since we bought and above 1% from our entry | analyst | 8 | +7.3% |

### Counts

- Watches written: 172; Stop watching fired: 0.
- Buys that fired with no floor the playbook's rules allow (place_trade refuses them): 0.
- Watch triggers not written for want of a chart number: "Buy if above {pivot} and above 1.5× normal volume and above the 200-day average" 64.

## The best ten it caught

Each stock's best pick, marked with what the account's book did with it by the pick's last day (`Thesis`, `Position`).

The playbook alone:

| Stock | Bought | At | Sold | Ended by | Return | Our book |
|---|---|---|---|---|---|---|
| CRAI | 2026-10-01 | $168.84 | still held | open | +33.2% | never saw |
| HLF | 2026-10-13 | $14.03 | still held | open | +26.2% | never saw |
| EXPO | 2026-09-01 | $70.96 | still held | open | +23.9% | never saw |
| QLYS | 2026-09-14 | $162.56 | still held | open | +23.4% | never saw |
| BBY | 2026-09-01 | $81.53 | still held | open | +22.9% | never saw |
| BRBR | 2026-11-18 | $13.21 | still held | open | +19.4% | never saw |
| IDXX | 2026-10-29 | $574.11 | still held | open | +18.6% | never saw |
| MAS | 2026-10-15 | $70.58 | still held | open | +18.0% | never saw |
| ALLE | 2026-10-15 | $154.24 | still held | open | +17.4% | never saw |
| MA | 2026-10-05 | $559.29 | still held | open | +14.4% | watched (since 2026-09-28, watching now, MA_PULLBACK) |

As the account and Secular Compounder runs it:

| Stock | Bought | At | Sold | Ended by | Return | Our book |
|---|---|---|---|---|---|---|
| CRAI | 2026-10-01 | $168.84 | still held | open | +33.2% | never saw |
| EXPO | 2026-10-01 | $66.55 | still held | open | +32.1% | never saw |
| BBY | 2026-09-01 | $81.53 | still held | open | +22.9% | never saw |
| EXLS | 2026-09-09 | $35.48 | still held | open | +20.5% | never saw |
| HLF | 2026-11-04 | $14.69 | still held | open | +20.5% | never saw |
| BRBR | 2026-11-18 | $13.21 | still held | open | +19.4% | never saw |
| QLYS | 2026-09-14 | $162.56 | 2026-11-05 | Sell if below 15% from the high since we bought and above 1% from our entry | +19.1% | never saw |
| IDXX | 2026-10-29 | $574.11 | still held | open | +18.6% | never saw |
| MANH | 2026-09-09 | $207.92 | still held | open | +18.0% | never saw |
| MAS | 2026-10-15 | $70.58 | still held | open | +18.0% | never saw |

## Every pick (the playbook alone)

¹ bought on the range's first day. ² a floor the replay named inside the playbook's rules where its words refused one.

| Stock | Bought | At | Floor | Trims / adds | Sold | At | Ended by | Sessions | Return | Our book |
|---|---|---|---|---|---|---|---|---|---|---|
| AAPL¹ | 2026-09-01 | $316.98 | $300.57 | add 09-21 $339.17 | still held | — | open | 63 | +7.2% | held (from 2026-10-02 to 2026-10-20) |
| ADBE¹ | 2026-09-01 | $288.26 | $251.20 | — | 2026-09-10 | $251.20 | Sell if below $251.20 | 6 | -12.9% | watched (since 2026-05-31, retired now) |
| ALLE¹ | 2026-09-01 | $155.84 | $151.96² | — | 2026-09-01 | $151.96 | Sell if below $151.96 | 0 | -2.5% | never saw |
| ANET¹ | 2026-09-01 | $195.77 | $182.83 | — | 2026-09-03 | $182.83 | Sell if below $182.83 | 2 | -6.6% | held (from 2026-08-20 to 2026-09-01) |
| BBY¹ | 2026-09-01 | $81.53 | $78.13² | add 09-02 $87.24 | still held | — | open | 63 | +22.9% | never saw |
| CHE¹ | 2026-09-01 | $521.72 | $508.01² | — | 2026-09-15 | $508.01 | Sell if below $508.01 | 9 | -2.6% | never saw |
| CL¹ | 2026-09-01 | $90.37 | $88.56² | — | 2026-09-08 | $88.04 | Sell if below $88.56 | 4 | -2.6% | never saw |
| COKE¹ | 2026-09-01 | $196.83 | $184.69 | — | 2026-09-09 | $184.69 | Sell if below $184.69 | 5 | -6.2% | never saw |
| CRAI¹ | 2026-09-01 | $173.87 | $161.11 | — | 2026-09-22 | $161.11 | Sell if below $161.11 | 14 | -7.3% | never saw |
| CTAS¹ | 2026-09-01 | $202.89 | $196.50 | — | 2026-09-17 | $196.50 | Sell if below $196.50 | 11 | -3.1% | never saw |
| ERIE¹ | 2026-09-01 | $258.53 | $246.99 | — | 2026-09-08 | $246.99 | Sell if below $246.99 | 4 | -4.5% | never saw |
| EXLS¹ | 2026-09-01 | $38.17 | $32.44² | add 10-20 $40.84 | still held | — | open | 63 | +12.0% | never saw |
| EXPD¹ | 2026-09-01 | $189.43 | $164.35 | add 11-02 $202.69 | still held | — | open | 63 | +3.9% | never saw |
| EXPO¹ | 2026-09-01 | $70.96 | $60.32² | add 10-22 $75.93 | still held | — | open | 63 | +23.9% | never saw |
| FAST¹ | 2026-09-01 | $49.12 | $44.06 | add 10-15 $52.56 | still held | — | open | 63 | +5.3% | never saw |
| FHI¹ | 2026-09-01 | $63.24 | $61.78² | — | 2026-09-02 | $61.78 | Sell if below $61.78 | 1 | -2.3% | never saw |
| FTNT¹ | 2026-09-01 | $167.42 | $148.25 | add 09-23 $179.14 | 2026-10-29 | $127.96 | Sell if below $148.25 | 41 | -26.1% | watched (since 2026-09-28, retired now, COMPOUNDER_ACCUMULATION) |
| HALO¹ | 2026-09-01 | $107.45 | $91.33² | add 09-22 $114.97 | 2026-11-19 | $91.33 | Sell if below $91.33 | 56 | -17.8% | passed (2026-08-19) |
| HESM¹ | 2026-09-01 | $40.75 | $38.57 | — | 2026-09-24 | $38.57 | Sell if below $38.57 | 16 | -5.3% | never saw |
| HPQ¹ | 2026-09-01 | $29.75 | $25.29² | add 09-02 $31.83 | still held | — | open | 63 | -0.7% | watched (since 2026-05-24, retired now) |
| HRMY¹ | 2026-09-01 | $39.38 | $37.48 | add 09-02 $42.14 | 2026-10-12 | $37.48 | Sell if below $37.48 | 28 | -7.9% | never saw |
| IT¹ | 2026-09-01 | $197.47 | $172.65 | — | 2026-09-08 | $172.65 | Sell if below $172.65 | 4 | -12.6% | never saw |
| ITW¹ | 2026-09-01 | $275.04 | $263.55 | — | 2026-09-09 | $263.55 | Sell if below $263.55 | 5 | -4.2% | never saw |
| JKHY¹ | 2026-09-01 | $167.39 | $149.19 | — | 2026-09-22 | $149.19 | Sell if below $149.19 | 14 | -10.9% | never saw |
| KMB¹ | 2026-09-01 | $108.00 | $105.55² | — | 2026-09-04 | $105.55 | Sell if below $105.55 | 3 | -2.3% | never saw |
| LECO¹ | 2026-09-01 | $277.89 | $269.90² | — | 2026-09-01 | $269.90 | Sell if below $269.90 | 0 | -2.9% | never saw |
| LMT¹ | 2026-09-01 | $557.51 | $487.15 | add 10-22 $596.54 | still held | — | open | 63 | +4.0% | passed (2026-06-12) |
| MA¹ | 2026-09-01 | $589.65 | $556.06 | — | 2026-09-22 | $556.06 | Sell if below $556.06 | 14 | -5.7% | watched (since 2026-09-28, watching now, MA_PULLBACK) |
| MANH¹ | 2026-09-01 | $221.09 | $187.93² | add 10-21 $236.57 | still held | — | open | 63 | +10.9% | never saw |
| MCO¹ | 2026-09-01 | $501.89 | $468.37 | — | 2026-09-10 | $468.37 | Sell if below $468.37 | 6 | -6.7% | never saw |
| MEDP¹ | 2026-09-01 | $595.52 | $571.01 | add 09-23 $637.21 | still held | — | open | 63 | -1.4% | never saw |
| MLI¹ | 2026-09-01 | $62.02 | $54.50 | — | 2026-10-20 | $54.50 | Sell if below $54.50 | 34 | -12.1% | never saw |
| MO¹ | 2026-09-01 | $69.38 | $63.92 | add 10-15 $74.50 | still held | — | open | 63 | +5.3% | never saw |
| MSFT¹ | 2026-09-01 | $497.52 | $477.15 | add 10-05 $532.35 | 2026-12-01 | $477.15 | Sell if below $477.15 | 63 | -7.2% | held (from 2026-10-06 to 2026-11-12) |
| MSI¹ | 2026-09-01 | $487.74 | $414.58² | add 11-05 $521.88 | still held | — | open | 63 | +8.3% | never saw |
| MSM¹ | 2026-09-01 | $119.54 | $116.44² | — | 2026-09-02 | $116.44 | Sell if below $116.44 | 1 | -2.6% | never saw |
| PAYC¹ | 2026-09-01 | $241.77 | $205.50² | add 10-20 $258.69 | still held | — | open | 63 | -5.0% | never saw |
| PAYX¹ | 2026-09-01 | $127.34 | $118.48 | — | 2026-09-08 | $118.48 | Sell if below $118.48 | 4 | -7.0% | never saw |
| PG¹ | 2026-09-01 | $147.58 | $142.14 | — | 2026-09-10 | $142.14 | Sell if below $142.14 | 6 | -3.7% | watched (since 2026-03-19, retired now) |
| PM¹ | 2026-09-01 | $190.35 | $184.02 | — | 2026-09-04 | $184.02 | Sell if below $184.02 | 3 | -3.3% | never saw |
| QLYS¹ | 2026-09-01 | $183.25 | $155.76² | — | 2026-09-11 | $155.76 | Sell if below $155.76 | 7 | -15.0% | never saw |
| RMD¹ | 2026-09-01 | $239.90 | $203.92² | — | still held | — | open | 63 | -2.0% | never saw |
| SCCO¹ | 2026-09-01 | $203.10 | $184.08 | — | 2026-09-14 | $184.08 | Sell if below $184.08 | 8 | -9.4% | never saw |
| SEIC¹ | 2026-09-01 | $110.57 | $95.40 | — | still held | — | open | 63 | -5.3% | never saw |
| TNET¹ | 2026-09-01 | $70.46 | $64.80 | — | 2026-09-24 | $64.80 | Sell if below $64.80 | 16 | -8.0% | never saw |
| TTC¹ | 2026-09-01 | $97.00 | $94.77² | — | 2026-09-03 | $94.77 | Sell if below $94.77 | 2 | -2.3% | passed (2026-06-14) |
| V¹ | 2026-09-01 | $379.65 | $358.05 | — | 2026-10-01 | $358.05 | Sell if below $358.05 | 21 | -5.7% | watched (since 2026-09-28, watching now, COMPOUNDER_ACCUMULATION) |
| VRSK¹ | 2026-09-01 | $195.11 | $174.44 | — | 2026-09-09 | $174.44 | Sell if below $174.44 | 5 | -10.6% | never saw |
| VRSN¹ | 2026-09-01 | $290.78 | $271.10 | add 10-22 $311.13 | still held | — | open | 63 | +9.1% | never saw |
| ALLE | 2026-09-02 | $152.65 | $148.69² | — | 2026-10-07 | $148.69 | Sell if below $148.69 | 24 | -2.6% | never saw |
| LECO | 2026-09-02 | $269.00 | $260.63² | — | 2026-09-10 | $260.63 | Sell if below $260.63 | 5 | -3.1% | never saw |
| QCOM | 2026-09-02 | $167.87 | $156.23 | add 09-08 $180.40 | 2026-11-05 | $150.06 | Sell if below $156.23 | 45 | -13.7% | watched (since 2026-04-28, retired now) |
| ULTA | 2026-09-02 | $555.80 | $493.11 | add 10-15 $600.00 | still held | — | open | 62 | +11.7% | never saw |
| FHI | 2026-09-03 | $61.29 | $59.78² | — | 2026-09-11 | $59.78 | Sell if below $59.78 | 5 | -2.5% | never saw |
| LOGI | 2026-09-03 | $100.85 | $94.78 | add 10-20 $107.91 | 2026-10-30 | $94.78 | Sell if below $94.78 | 40 | -9.1% | never saw |
| MSCI | 2026-09-03 | $572.97 | $550.52 | — | 2026-09-08 | $550.52 | Sell if below $550.52 | 2 | -3.9% | never saw |
| ANET | 2026-09-04 | $192.82 | $182.83 | add 09-22 $206.32 | 2026-10-15 | $182.83 | Sell if below $182.83 | 28 | -8.3% | held (from 2026-08-20 to 2026-09-01) |
| DCI | 2026-09-04 | $91.38 | $89.14² | — | 2026-09-10 | $89.07 | Sell if below $89.14 | 3 | -2.5% | never saw |
| MSM | 2026-09-04 | $119.58 | $116.53² | add 10-01 $127.95 | 2026-10-22 | $116.53 | Sell if below $116.53 | 33 | -5.7% | never saw |
| EME | 2026-09-08 | $763.64 | $668.82 | add 10-06 $817.09 | 2026-10-22 | $668.82 | Sell if below $668.82 | 32 | -15.3% | held (earlier, to 2026-08-28) |
| LRCX | 2026-09-08 | $315.44 | $297.78 | — | 2026-09-10 | $297.78 | Sell if below $297.78 | 2 | -5.6% | held (earlier, to 2026-06-17) |
| META | 2026-09-08 | $622.29 | $537.27 | add 09-14 $665.85 | still held | — | open | 59 | +0.7% | held (earlier, to 2026-04-08) |
| PM | 2026-09-08 | $184.17 | $179.72² | add 10-08 $197.06 | 2026-12-01 | $179.72 | Sell if below $179.72 | 59 | -5.6% | never saw |
| TER | 2026-09-08 | $365.03 | $310.28² | add 09-22 $390.58 | 2026-10-22 | $310.28 | Sell if below $310.28 | 32 | -17.8% | never saw |
| TTC | 2026-09-08 | $94.25 | $91.57² | — | 2026-09-14 | $91.57 | Sell if below $91.57 | 4 | -2.8% | passed (2026-06-14) |
| WSM | 2026-09-08 | $229.24 | $215.78 | add 10-06 $245.29 | 2026-11-20 | $215.78 | Sell if below $215.78 | 53 | -9.0% | never saw |
| PAYX | 2026-09-09 | $117.02 | $113.82² | — | 2026-09-22 | $113.82 | Sell if below $113.82 | 9 | -2.7% | never saw |
| COKE | 2026-09-10 | $189.57 | $183.08² | add 10-15 $202.84 | still held | — | open | 57 | +9.3% | never saw |
| CL | 2026-09-11 | $89.76 | $88.12² | — | 2026-09-11 | $88.12 | Sell if below $88.12 | 0 | -1.8% | never saw |
| IT | 2026-09-11 | $176.77 | $168.33² | add 09-14 $189.14 | still held | — | open | 56 | -1.9% | never saw |
| ERIE | 2026-09-14 | $253.32 | $244.80² | — | 2026-09-16 | $244.80 | Sell if below $244.80 | 2 | -3.4% | never saw |
| MCO | 2026-09-14 | $480.90 | $468.37 | — | 2026-09-15 | $468.37 | Sell if below $468.37 | 1 | -2.6% | never saw |
| PG | 2026-09-14 | $147.49 | $142.50 | add 10-15 $158.32 | still held | — | open | 55 | +12.6% | watched (since 2026-03-19, retired now) |
| QLYS | 2026-09-14 | $162.56 | $138.18² | add 09-14 $173.94 | still held | — | open | 55 | +23.4% | never saw |
| SCCO | 2026-09-15 | $190.00 | $180.84² | add 09-22 $203.30 | 2026-10-23 | $180.84 | Sell if below $180.84 | 28 | -7.9% | never saw |
| TTC | 2026-09-15 | $93.91 | $91.03 | add 10-15 $100.48 | still held | — | open | 54 | +9.4% | passed (2026-06-14) |
| CHE | 2026-09-16 | $510.81 | $496.75² | — | 2026-09-22 | $496.75 | Sell if below $496.75 | 4 | -2.8% | never saw |
| CTAS | 2026-09-18 | $197.96 | $194.21² | — | 2026-09-23 | $194.21 | Sell if below $194.21 | 3 | -1.9% | never saw |
| LRCX | 2026-09-21 | $301.23 | $278.04 | add 09-29 $323.63 | 2026-10-15 | $275.19 | Sell if below $278.04 | 18 | -11.8% | held (earlier, to 2026-06-17) |
| LECO | 2026-09-22 | $263.02 | $243.62 | add 10-27 $281.43 | still held | — | open | 49 | -1.7% | never saw |
| ITW | 2026-09-23 | $274.27 | $261.35 | — | 2026-09-30 | $261.35 | Sell if below $261.35 | 5 | -4.7% | never saw |
| MA | 2026-09-23 | $556.10 | $546.68² | — | 2026-10-01 | $546.68 | Sell if below $546.68 | 6 | -1.7% | watched (since 2026-09-28, watching now, MA_PULLBACK) |
| MCO | 2026-09-23 | $477.61 | $466.77² | — | 2026-09-24 | $466.77 | Sell if below $466.77 | 1 | -2.3% | never saw |
| CTAS | 2026-09-24 | $198.24 | $194.30² | — | 2026-10-02 | $194.30 | Sell if below $194.30 | 6 | -2.0% | never saw |
| AMAT | 2026-09-25 | $481.92 | $411.51 | add 10-01 $516.65 | 2026-10-16 | $411.51 | Sell if below $411.51 | 15 | -17.5% | watched (since 2026-08-19, retired now) |
| CDNS | 2026-09-25 | $325.58 | $276.74² | add 10-01 $348.37 | still held | — | open | 46 | -7.3% | never saw |
| CHE | 2026-09-25 | $512.55 | $499.26² | — | 2026-10-01 | $499.26 | Sell if below $499.26 | 4 | -2.6% | never saw |
| TNET | 2026-09-25 | $65.77 | $63.50² | — | 2026-09-28 | $63.50 | Sell if below $63.50 | 1 | -3.5% | never saw |
| TT | 2026-09-25 | $447.28 | $413.97 | add 10-06 $478.59 | 2026-10-29 | $413.97 | Sell if below $413.97 | 24 | -10.5% | never saw |
| ACN | 2026-10-01 | $215.98 | $183.58² | add 10-16 $231.10 | still held | — | open | 42 | +2.0% | watched (since 2026-11-17, watching now, COMPOUNDER_ACCUMULATION) |
| CRAI | 2026-10-01 | $168.84 | $156.97 | add 10-13 $180.66 | still held | — | open | 42 | +33.2% | never saw |
| TNET | 2026-10-01 | $66.02 | $63.84² | — | 2026-10-02 | $63.84 | Sell if below $63.84 | 1 | -3.3% | never saw |
| LSTR | 2026-10-02 | $174.98 | $165.06 | — | 2026-10-23 | $165.06 | Sell if below $165.06 | 15 | -5.7% | never saw |
| V | 2026-10-02 | $361.12 | $355.30² | add 10-09 $386.40 | still held | — | open | 41 | +13.8% | watched (since 2026-09-28, watching now, COMPOUNDER_ACCUMULATION) |
| CHE | 2026-10-05 | $512.91 | $491.88 | add 10-28 $548.81 | still held | — | open | 40 | +2.2% | never saw |
| MA | 2026-10-05 | $559.29 | $550.01² | add 10-12 $598.44 | still held | — | open | 40 | +14.4% | watched (since 2026-09-28, watching now, MA_PULLBACK) |
| CTAS | 2026-10-07 | $197.15 | $191.09 | add 10-15 $212.34 | still held | — | open | 38 | +9.6% | never saw |
| LOPE | 2026-10-08 | $158.44 | $143.79 | — | 2026-11-05 | $143.79 | Sell if below $143.79 | 20 | -9.2% | never saw |
| TNET | 2026-10-08 | $66.11 | $61.83 | add 10-16 $71.37 | 2026-10-29 | $61.83 | Sell if below $61.83 | 15 | -9.9% | never saw |
| CL | 2026-10-09 | $88.64 | $86.38 | add 10-15 $94.84 | still held | — | open | 36 | +6.0% | never saw |
| MUSA | 2026-10-09 | $528.84 | $500.01 | — | 2026-11-04 | $500.01 | Sell if below $500.01 | 18 | -5.5% | never saw |
| MCO | 2026-10-12 | $470.10 | $438.01 | add 11-02 $503.01 | still held | — | open | 35 | -1.3% | never saw |
| COST | 2026-10-13 | $965.73 | $883.10 | add 11-02 $1033.33 | still held | — | open | 34 | +7.9% | never saw |
| HLF | 2026-10-13 | $14.03 | $11.93² | add 11-03 $15.01 | still held | — | open | 34 | +26.2% | never saw |
| MNST | 2026-10-13 | $44.14 | $41.05 | add 10-19 $47.23 | still held | — | open | 34 | -7.0% | never saw |
| ALLE | 2026-10-15 | $154.24 | $142.00 | add 10-22 $170.00 | still held | — | open | 32 | +17.4% | never saw |
| GGG | 2026-10-15 | $81.66 | $76.44 | — | 2026-10-22 | $73.11 | Sell if below $76.44 | 5 | -10.5% | never saw |
| ITW | 2026-10-15 | $272.49 | $255.69 | add 11-04 $292.62 | still held | — | open | 32 | +1.2% | never saw |
| JKHY | 2026-10-15 | $156.19 | $141.74 | add 11-04 $167.12 | still held | — | open | 32 | +9.0% | never saw |
| KMB | 2026-10-15 | $102.87 | $93.95 | add 10-22 $110.07 | still held | — | open | 32 | +1.0% | never saw |
| KTB | 2026-10-15 | $71.72 | $62.47 | add 10-22 $76.74 | still held | — | open | 32 | +12.3% | never saw |
| MAS | 2026-10-15 | $70.58 | $66.26 | add 10-21 $75.52 | still held | — | open | 32 | +18.0% | never saw |
| MSCI | 2026-10-15 | $572.35 | $533.45 | add 10-22 $612.41 | still held | — | open | 32 | +9.1% | never saw |
| VRSK | 2026-10-15 | $188.20 | $161.51 | add 10-22 $201.37 | still held | — | open | 32 | +3.6% | never saw |
| ADBE | 2026-10-16 | $254.75 | $227.00 | — | 2026-11-18 | $227.00 | Sell if below $227 | 23 | -10.9% | watched (since 2026-05-31, retired now) |
| PAYX | 2026-10-16 | $112.42 | $98.00 | add 11-05 $120.46 | still held | — | open | 31 | -1.7% | never saw |
| ERIE | 2026-10-20 | $246.10 | $217.20 | add 10-30 $263.33 | still held | — | open | 29 | +7.1% | never saw |
| HRMY | 2026-10-20 | $39.16 | $37.77² | — | 2026-10-22 | $37.77 | Sell if below $37.77 | 2 | -3.5% | never saw |
| ORLY | 2026-10-20 | $90.66 | $83.01 | add 11-25 $97.01 | still held | — | open | 29 | -1.1% | never saw |
| AWI | 2026-10-21 | $170.75 | $159.70 | — | 2026-10-27 | $156.77 | Sell if below $159.70 | 4 | -8.2% | never saw |
| AZO | 2026-10-22 | $3269.24 | $2778.85² | — | still held | — | open | 27 | -1.5% | never saw |
| IDT | 2026-10-22 | $83.46 | $70.94² | — | still held | — | open | 27 | -13.1% | never saw |
| YETI | 2026-10-22 | $44.16 | $38.69 | add 11-04 $47.25 | 2026-11-12 | $38.69 | Sell if below $38.69 | 15 | -15.3% | never saw |
| MSM | 2026-10-26 | $120.83 | $116.24² | — | 2026-11-04 | $116.24 | Sell if below $116.24 | 7 | -3.8% | never saw |
| WDFC | 2026-10-27 | $218.95 | $187.78 | add 11-04 $234.28 | still held | — | open | 24 | -1.7% | never saw |
| FHI | 2026-10-29 | $57.62 | $53.82 | add 11-02 $61.65 | still held | — | open | 22 | +2.4% | never saw |
| HRMY | 2026-10-29 | $38.97 | $35.99 | — | 2026-11-04 | $34.50 | Sell if below $35.99 | 4 | -11.5% | never saw |
| IDXX | 2026-10-29 | $574.11 | $501.17 | add 11-02 $625.00 | still held | — | open | 22 | +18.6% | never saw |
| POOL | 2026-10-29 | $202.93 | $172.49² | add 11-04 $217.14 | still held | — | open | 22 | +2.1% | never saw |
| BKE | 2026-10-30 | $47.44 | $40.32² | — | still held | — | open | 21 | -9.5% | never saw |
| HD | 2026-10-30 | $334.53 | $284.35² | add 11-05 $360.70 | still held | — | open | 21 | +2.4% | never saw |
| AWI | 2026-11-02 | $169.46 | $159.70 | add 11-25 $181.32 | still held | — | open | 20 | +3.6% | never saw |
| OTIS | 2026-11-02 | $76.29 | $64.85² | — | still held | — | open | 20 | +2.7% | never saw |
| TNET | 2026-11-02 | $66.36 | $61.83 | — | 2026-11-19 | $61.83 | Sell if below $61.83 | 13 | -6.8% | never saw |
| WING | 2026-11-02 | $163.38 | $138.87² | add 11-04 $174.82 | still held | — | open | 20 | -5.8% | never saw |
| DPZ | 2026-11-04 | $341.80 | $290.53² | — | still held | — | open | 18 | +2.9% | never saw |
| LOGI | 2026-11-04 | $99.83 | $96.27² | — | 2026-11-06 | $96.27 | Sell if below $96.27 | 2 | -3.6% | never saw |
| LOW | 2026-11-04 | $225.34 | $191.54² | — | still held | — | open | 18 | +5.0% | never saw |
| WMS | 2026-11-04 | $143.32 | $122.84 | — | 2026-11-05 | $122.70 | Sell if below $122.84 | 1 | -14.4% | never saw |
| MUSA | 2026-11-05 | $517.52 | $499.27² | — | 2026-11-09 | $499.27 | Sell if below $499.27 | 2 | -3.5% | never saw |
| MCD | 2026-11-09 | $282.35 | $240.00² | — | still held | — | open | 15 | -3.7% | never saw |
| MSM | 2026-11-09 | $120.30 | $111.76 | — | 2026-11-18 | $111.76 | Sell if below $111.76 | 7 | -7.1% | never saw |
| QCOM | 2026-11-09 | $174.55 | $165.47² | — | 2026-11-17 | $165.47 | Sell if below $165.47 | 6 | -5.2% | watched (since 2026-04-28, retired now) |
| ANET | 2026-11-10 | $188.61 | $177.59² | add 11-12 $201.81 | 2026-11-20 | $177.59 | Sell if below $177.59 | 8 | -8.9% | held (from 2026-08-20 to 2026-09-01) |
| MUSA | 2026-11-10 | $518.80 | $500.01 | — | 2026-11-23 | $500.01 | Sell if below $500.01 | 9 | -3.6% | never saw |
| LOGI | 2026-11-11 | $99.88 | $92.70 | — | still held | — | open | 13 | -1.1% | never saw |
| BRBR | 2026-11-18 | $13.21 | $11.23² | add 11-19 $14.13 | still held | — | open | 8 | +19.4% | never saw |
| TNET | 2026-11-24 | $65.35 | $62.58² | — | 2026-11-30 | $62.58 | Sell if below $62.58 | 3 | -4.2% | never saw |
| QCOM | 2026-11-27 | $173.40 | $148.25 | — | still held | — | open | 2 | -1.6% | watched (since 2026-04-28, retired now) |
| ANET | 2026-12-01 | $187.50 | $159.38² | — | still held | — | open | 0 | +4.4% | held (from 2026-08-20 to 2026-09-01) |
| MSM | 2026-12-01 | $118.35 | $102.85 | — | still held | — | open | 0 | +0.2% | never saw |
