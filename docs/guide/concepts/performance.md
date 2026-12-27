# Performance

**Performance says how the trades did, what the agents decided and how it turned out, and whether the runs worked.** It is on the book the app is set to, paper or live, and reading it changes nothing.

## How it works

- **Three tabs.** Trading is the closed trades. Agent work is what the agents did. Health is the runs themselves.
- **The page has two settings:** the analyst and the date range. They change everything on it.
- **Figures sit at the top,** one number each. A share of a whole is also drawn as a gauge.
- **Each chart measures one thing.** On the chart you pick how its rows are grouped. Its settings button holds how they are drawn and what is left out: its filters, and its own date range when you want one different from the page's.
- **The table under a chart is the same groups.** Click a group for its rows, and a stock for its thesis.

## The charts

| Tab | Chart | What it measures |
|---|---|---|
| Trading | Realized P&L | What closed trades made, on the day each closed |
| Trading | Trades by result | How many trades closed in each band of gain or loss |
| Agent work | Decisions | How many of each decision: Buy, Add, Trim, Sell, Hold, Keep watching, Pass, Stop watching |
| Agent work | Decisions vs the S&P | How the stock did against the S&P after each decision |
| Agent work | Proposals | The trades put in front of you, and how each ended |
| Agent work | Proposals vs the S&P | How the stock did against the S&P after each proposal |
| Agent work | Trigger fires | Each time a trigger became true |
| Agent work | Research | Each thesis written |
| Health | Runs | Every run but a chat |
| Health | Tokens | What the runs read and wrote |
| Health | Refusals | Calls a tool said no to, or failed on |

## Reading a chart against the S&P

The figure is the average stock's gain or loss since that day, less the S&P's over the same trading days. After a buy, an add, a hold or a watch kept, up is good. After a trim, a sale, a pass or a watch stopped, down is good.

- **Scored** is how many are at least 5 trading days old. The rest have no result yet.
- With fewer than 10 results there is no average: the table shows a dash and the line stops.
- A stock counts once a day for each analyst. A trade, a pass or a stop stands over a hold or a watch the same day, and the same decision on later days counts once, from its first day.
- A trade counts as a decision when it was proposed, whether or not you approved it.
- The same proposal made again on a stock, ended the same way, is scored once.

<details>
<summary>Technical details</summary>

#### Where it lives
`app/(root)/performance/page.tsx` and `components/performance/`: the tabs and what each chart is made of in `tabs.tsx`, the controls, table and list every chart shares in `ChartCard.tsx`, the drawings in `charts.tsx`. A new question about rows already on the page is a way to group or a filter in `tabs.tsx`.

#### Loaded by
`lib/performance/facts.ts`, one load per tab, the first time it opens: `loadTrades`, `loadWork` and `loadHealth` (GET `/api/performance/trades`, `/work`, `/health`). Each returns every row on the book; filtering, grouping and counting happen in the browser (`lib/performance/slice.ts`).

#### Scored by
`resultsAfter` in `lib/performance/slice.ts`, on the stored bars (`DailyPrice`, SPY for the S&P), graded as a discovery pick is (`gradePick`, `lib/discovery/pick-grades.ts`). Never a live quote.

#### Decisions
`lib/performance/decisions.ts`. Nothing is stored for them: a trade is its `Order`, a pass or a stop the line that changed the status, a hold or a watch kept the review's own line. A review saves its decision (`ThesisUpdate.decision`) since Dec 22, 2026; an older one is read by the same rule, `decisionOf`, from the position its line saved, the orders its run made and the trades the tools refused. Who decided is the run's mode: a trade's run is on the order (`Order.runId`), else its trade decision, the run's own proposed event, or the review of the stock open when it was made. An Auto sale (`closeSource` `price_monitor`) is the trigger itself; one with none of these reads "Not saved".

#### Research
`lib/performance/theses.ts`. A thesis's first answer is the status on its CREATED Activity line; an older line carries none, and the thesis's own status stands in. Who asked is read from its run (`researchRunId`): a `DiscoveryPick` whose `writerRunId` is that run names its agent; a Writer run is named by the run that sent it (`parentRunId`), or with none by its `source`; any other run by its mode. Never `Thesis.source` or `sourceKind`. Status now is the newest thesis on the same analyst and ticker.
</details>
