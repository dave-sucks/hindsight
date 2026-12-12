# The Portfolio Digest

**Your account's day, written at 8 PM from one snapshot of your portfolio.** It is given its instructions and, after the date line, the portfolio snapshot, the stock table, the trades waiting for you and, on a day the Portfolio Manager wrote, what it wrote. It may search the web for what happened to a holding that moved.

It never trades. It is a run you can open on the Agents page (`/agents`), and its Context button shows exactly what the model was sent.

```facts
Model: gpt-5.4
Starts: Weekdays · 8:00 PM ET
Steps: up to 6
Tools: web search
Saves: The digest, and the snapshot it read
```

## What it is given

<!-- asset: context portfolio_digest -->

1. **Its instructions:** write 3 to 6 short paragraphs on how the account did that day and which holdings moved it, what was bought or sold, each proposal waiting for you with the reason it was proposed, what stands out about the account as a whole and, on a day the Portfolio Manager wrote, what it did and the top of its ranking. It gives no view of its own on whether to approve a proposal: it has read no thesis, and the reason on the proposal is the view of the agent that has. Every number comes from the snapshot. A proposal is not a trade until you approve it. It never names a new price level.
2. **The portfolio snapshot,** written by code: no run logs, no ids, no buying power.
3. **The stock table:** each holding as its row, the same table every account agent reads ([concepts/agents](../concepts/agents.md#lists-of-stocks-and-trades-on-the-run-page)).
4. **The trades waiting for you,** a line each with its reason, in the words `get_trades` uses (`waiting_trades`, `lib/agent/context/waiting-trades.ts`).
5. **What the Portfolio Manager wrote today,** only on a day it ran (Thursday, or a day one of the account's market triggers fired): the digest says what it did, so it reaches the home page. On any other day the digest is sent nothing of it, since you have already read the older one.

## Web search

When a holding's number moved that day and nothing it was given says why, it looks up what happened and says so in a few words. It searches with OpenAI's own web search, inside its call.

## The portfolio snapshot

The one set of numbers about your account, as plain text. With made-up amounts, it reads:

```
The account, Wed, Nov 11 at the close
Value $80,000.00 · cash $40,000.00 (50.0% of the account)
Wed, Nov 11: +0.6% (+$500) · since the start: −20.0% (−$20,000) on $100,000 put in
Past week: −2.4% (−$2,000) · past month: −9.1% (−$8,000) · past year: −15.8% (−$15,000)

The account moves about 0.9% for each 1% the S&P moves (the stocks alone 1.5%), from each holding's last 90 trading days.

By sector and industry (GICS), largest first:
- Information Technology: 31.3% of the account
  - Semiconductors & Semiconductor Equipment: 31.3% of the account · AAA
- Utilities: 18.8% of the account
  - Electric Utilities: 18.8% of the account · BBB

Bought or sold on Wed, Nov 11: nothing.
```

Where each number comes from:

- **Cash, shares and what you paid:** your broker account.
- **The account's value:** the cash and each holding at the app's price (`accountValueOf`, `lib/portfolio/account-value.ts`). Every "share of the account" an agent reads, here, in the stock table and in a trade tool's reply, divides by it.
- **Prices:** the app's one price, the same as everywhere else: the latest trade while the market is open, the close outside it. The broker's own after-hours marks are never a holding's price. At 10 PM on Nov 11 the broker valued CEG at an after-hours $271.81 and called its day −1.1%; it closed at $274.73, up 2.6%.
- **The day:** for each stock, what its shares are worth now less what they were worth at the prior close, less what that day's buys cost, plus what that day's sales brought in. A stock that didn't trade that day is flat.
- **Since you started:** the account's value less the money you put in, net of withdrawals.
- **The past week, month and year:** the dashboard header's 1W, 1M and 1Y, from the same function (`periodChange`, `lib/portfolio/periods.ts`): over the last 7, 30 or 365 days, what the account's value less the money put in moved, from the broker's history of the account ending at the snapshot's value: for the week its 15-minute marks, from the same time 7 days back (after hours included, as the dashboard's 1W), each deposit dated by the day it shows in the daily history; for the month and year its daily closes. A deposit or a withdrawal inside the period is not a gain or a loss. Each is against the account's value at the period's start. A period that reaches back to the account's first day is the whole account, already said as since the start, so the line says the account is younger than that.
- **How hard it swings with the market:** each holding's beta against the S&P (how much it moved for each 1% SPY moved over its last 90 trading days, from the 06:30 chart snapshot, `betaVsSpy` in `lib/market-data/beta.ts`), weighed by its value: over the whole account, where cash moves nothing, and over the stocks alone (expert review 1.14-5). Risk desks lead with it. On Oct 28 the account was 1.1 (the stocks alone 1.4); the S&P fell 10.7% to Nov 20, which predicts −11.9%, and the stocks held that day lost 13.1%. A holding without 90 days of history is named and left out.
- **By sector and industry:** each GICS sector's share of the account, with its industries under it, each with its share and its stocks, largest first (expert review 1.14-4, from each stock's saved place, `StockInfo.gicsSubIndustry`). Desks read the account this way: how much is in semiconductors, how much in software, rolled up to the sector. A holding not classified yet is listed apart. Facts, never limits. Which stocks in different industries move together (CEG and GEV ride the same power demand as the chips) is the reader's judgment, written fresh each time, never a saved label.
- **Bought or sold:** orders the broker filled that day, each said the way a trade's line says a fill (`fillLine`, `lib/agent/proposal-line.ts`): the time, the stock, the trade and its shares, the fill price, a trim's or closing sale's dollars against what the position paid a share, a short's cover included ("made +$420", `saleDollars` in `lib/trading/sale-result.ts`, in the position's words), and the analyst. A proposal is never listed here.
- **Not in it:** each holding and each trade waiting for you. Each is said once a run: a holding as its row in the stock table, a waiting trade as its line under Waiting for the owner (ER-150).

## Who reads it

- You: the digest on the home page, on the digest card's **Portfolio** tab (the Market tab beside it holds the 9:00 [market digest](market-reviewer.md); the card opens on whichever was written last), and its run on /runs.
- The agents whose context lists them, in the Market and portfolio reads: the [market numbers](market-reviewer.md#the-market-numbers), the latest 9:00 [market digest](market-reviewer.md), the snapshot, written fresh for that request, and the latest portfolio digest, each digest from the last 4 days and stamped with when it was written. The chat gets all four; the morning run all but the portfolio digest, since the snapshot is the account as of its request; the Portfolio Manager all but the portfolio digest, so it forms its own view; the Market Reviewer the numbers and the snapshot; the trigger run the market numbers and the snapshot (its cash and industries before a buy or an add); the post-trade write-up and the Writer the market numbers alone; After the buy none of them. The house rules tell them: where these and a stock's own row differ, the row is right; where the portfolio digest and the snapshot differ, the snapshot is right.

<details>
<summary>Technical details</summary>

#### Runs as
`portfolio-digest` at 8:00 PM ET, Mon–Fri, one read-only run per traded book (`lib/inngest/functions/portfolio-digest.ts`), opened and kept by the agent runner (`runAgentAsRun`, `lib/agent/engine/run.ts`).

#### Model
`gpt-5.4` on OpenAI's Responses API (since Dec 10, 2026, ER-132: OpenAI's own search is offered there, not on Chat Completions), up to 6 steps with a 6,000-token budget a step and 300 seconds (`lib/agent/digest-writer.ts`). When the run writes nothing, no digest is kept and the home page keeps the last one written (until Dec 10, 2026 the snapshot's own lines stood in, saved as the digest). On the same snapshot, gpt-4o skipped a waiting proposal and told the owner what to do with the cash. Its instructions (its own text, the same on every run) and its context (the portfolio, then `manager_writeup_today`, after the date line) and its one tool (`web_search`, OpenAI's own search: `toolsByName`, `lib/agent/model.ts`) are its record, `PORTFOLIO_DIGEST` in `lib/agent/engine/agents/portfolio-digest.ts`, which the agent engine (`lib/agent/engine/build.ts`) builds the request from, naming each part for the run's Context panel. Its run is about the account, and it is handed the snapshot its job read (`digestArgs`), so the digest and the snapshot in its Context panel are one read.

#### The Portfolio Manager's write-up
`manager_writeup_today` (`lib/agent/context/manager-writeup.ts`) reads the Portfolio Manager's newest write-up in the book written before the run and sends it only when it was written on the run's own day, Eastern (`todaysWriteup`, `lib/agent/portfolio-manager/run.ts`); on any other day the digest's request has no such block. The Portfolio Manager and the look back read the account agents' last write-ups whatever their day (`account_writeups`). The run's book is the one the job runs it for: the date line and the write-up are that book's.

#### The snapshot
`loadPortfolioSnapshot` (`lib/portfolio/load-snapshot.ts`) reads the broker, the quotes and the orders, and the account's history once with `loadBrokerHistory` (the dashboard passes it the read its chart is drawn from); `buildSnapshot`, `snapshotText` and `portfolioPieceText` (`lib/portfolio/snapshot.ts`) make the numbers and the text, the week, month and year with `periodChange` (`lib/portfolio/periods.ts`), the dashboard header's function. A holding's 5- and 20-day moves are the trigger check's own measure off the 06:30 chart numbers, its conviction is its thesis's, and its sector and industry are its saved GICS place (`getStockGics`, summed by `industryLines`). The snapshot is kept as it was sent, in the run's request (What was sent, below).

#### Where the digest is kept
Its reply is its write-up: its record names its `writeup`, and the agent runner keeps it on the run as a `RunEvent` of type `writeup` (`lib/agent/writeups.ts`), the one place every agent's write-up is kept and read. The home page's card reads the newest (`getLatestDigest`, `lib/actions/digest.actions.ts`, dated by the day it was written in New York), and so do the Market and portfolio reads. Until Dec 10, 2026 the job saved it in a table of its own; its rows from runs were copied over (`prisma/migrations/20261211000000_writeups_one_place`) and the table was dropped in December 2026 (Hindsight Issues T-76).

#### The Market and portfolio reads
`loadPieces` (`lib/agent/context/market-and-portfolio.ts`, over `loadPortfolioPieces` in `lib/agent/portfolio-block.ts`) reads them once per run, and the agent engine prints each one the agent's record lists under the one heading: the market numbers (`loadMarketNumbers`, `lib/market-data/load-market-numbers.ts`), the latest market digest (without its links, `withoutLinks`), the snapshot and the latest digest, under `## Market and portfolio`. The numbers and the snapshot are read in parallel, each given up after 15 seconds (5 in the chat) with one line saying it couldn't be read. The chat gets them on its newest message (its record is a conversation; `chatNewest`, `lib/agent/system-prompts/chat.ts`), so its system prompt stays cached.

#### What was sent
One `RunMessage` row with role `request` per call, shown by the Context panel (`lib/agent/run-requests.ts`, `components/agent/RunContext.tsx`).

</details>
