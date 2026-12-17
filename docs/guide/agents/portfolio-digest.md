# The Portfolio Digest

**Your account's day, written at 8 PM from one snapshot of your portfolio.** Before it starts it reads the portfolio snapshot, the stock table and the trades waiting for you; its first message is the date line. It may search the web for what happened to a holding that moved.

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

1. **Its instructions:** write 3 to 5 short paragraphs, about 1,200 characters, on how the account did that day and which holdings moved it, what was bought or sold, each proposal waiting for you in a short sentence, and what stands out about the account as a whole. A proposal's reason is on the proposal, where you answer it, so the summary doesn't repeat it (Hindsight Issues T-80). It gives no view of its own on whether to approve a proposal: it has read no thesis, and the reason on the proposal is the view of the agent that has. Every number comes from the snapshot. A proposal is not a trade until you approve it. It never names a new price level.
2. **What it reads before it starts** (its record's up-front calls, in this order):
   1. **The account** (`get_positions()`), which opens with the portfolio snapshot, written by code: no run logs, no ids, no buying power.
   2. **The stock table** (`get_stocks`, held stocks a line each): each holding as its line, the same table every account agent reads ([concepts/agents](../concepts/agents.md#lists-of-stocks-and-trades-on-the-run-page)).
   3. **The trades waiting for you** (`get_trades()`), a line each.
3. **Its first message:** the date line. The schedule writes it no message.

## Web search

When a holding's number moved that day and nothing it was given says why, it looks up what happened and says so in a few words. It searches with OpenAI's own web search, inside its call.

## The portfolio snapshot

The one set of numbers about your account, as plain text: what `get_positions` opens with. With made-up amounts, it reads:

```
The account, Wed, Nov 11 at the close
Value $80,000.00 · cash $40,000.00 (50.0% of the account)
Wed, Nov 11: +0.6% (+$500) · since the start: −20.0% (−$20,000) on $100,000 put in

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
- **By sector and industry:** each GICS sector's share of the account, with its industries under it, each with its share and its stocks, largest first (expert review 1.14-4, from each stock's saved place, `StockInfo.gicsSubIndustry`). Desks read the account this way: how much is in semiconductors, how much in software, rolled up to the sector. A holding not classified yet is listed apart. Facts, never limits. Which stocks in different industries move together (CEG and GEV ride the same power demand as the chips) is the reader's judgment, written fresh each time, never a saved label.
- **Bought or sold:** orders the broker filled that day, each said the way a trade's line says a fill (`fillLine`, `lib/agent/proposal-line.ts`): the time, the stock, the trade and its shares, the fill price, a trim's or closing sale's dollars against what the position paid a share, a short's cover included ("made +$420", `saleDollars` in `lib/trading/sale-result.ts`, in the position's words), and the analyst. A proposal is never listed here.
- **Not in it:** each holding and each trade waiting for you, said once a run: a holding as its row in the stock table, a waiting trade as `get_trades`' line (ER-150). Nor the past week, month and year or how hard the account swings with the S&P: no agent's decision used them, and the dashboard header keeps the week, month and year (ER-189, the owner's call).

## Who reads it

- You: the digest on the home page, on the digest card's **Portfolio** tab (the Market tab beside it holds the 9:00 [market digest](market-reviewer.md); the card opens on whichever was written last; a click opens it whole, in a dialog whose dropdown opens any agent's newest write-up), and its run on /runs.
- The snapshot itself, written fresh: any agent that calls `get_positions`; the Portfolio Manager, this digest and the chat (before each of your messages) read it before they start (ER-189).
- The digest: any agent that calls `get_writeups` for it; none reads it up front. The [market numbers](market-reviewer.md#the-market-numbers) (`get_market_context`) and the latest 9:00 [market digest](market-reviewer.md) (`get_writeups`, the newest, stamped with when it was written, so the agent judges its age) are read up front by the agents whose records list them: the chat, the morning run, the Portfolio Manager and the Market Reviewer (its own last digest) both; the look back, the trigger run and the post-trade write-up the market alone; the Writer, the Holding refresh and After the buy neither. The house rules tell them: the reads made before the first message are context, not instructions; a stock's own read is right over any other copy of the stock (a digest, a note, an earlier read), and the account's own read over any other copy of the account.

<details>
<summary>Technical details</summary>

#### Runs as
`portfolio-digest` at 8:00 PM ET, Mon–Fri, one read-only run per traded book (`lib/inngest/functions/portfolio-digest.ts`), opened and kept by the agent runner (`runAgentAsRun`, `lib/agent/engine/run.ts`).

#### Model
`gpt-5.4` on OpenAI's Responses API (since Dec 10, 2026, ER-132: OpenAI's own search is offered there, not on Chat Completions), up to 6 steps with a 6,000-token budget a step and 300 seconds (`lib/agent/digest-writer.ts`). When the run writes nothing, no digest is kept and the home page keeps the last one written (until Dec 10, 2026 the snapshot's own lines stood in, saved as the digest). On the same snapshot, gpt-4o skipped a waiting proposal and told the owner what to do with the cash. Its instructions (its own text, the same on every run), its reads before it starts (`get_positions()`, `get_stocks` for the held stocks at a line's depth and `get_trades()`, its record's `calls`, made through the tools by the engine) and its one tool (`web_search`, OpenAI's own search: `toolsByName`, `lib/agent/model.ts`) are its record, `PORTFOLIO_DIGEST` in `lib/agent/engine/agents/portfolio-digest.ts`, which the agent engine (`lib/agent/engine/build.ts`) builds the request from. Its run is about the account (`digestArgs`); its job's snapshot is saved with the digest, and `get_positions` reads the account again for the model, the same moment's numbers.

#### The snapshot
`loadPortfolioSnapshot` (`lib/portfolio/load-snapshot.ts`) reads the broker, the quotes and the orders, and the account's history once with `loadBrokerHistory` (the dashboard passes it the read its chart is drawn from); `buildSnapshot`, `snapshotText` and `portfolioPieceText` (`lib/portfolio/snapshot.ts`) make the numbers and the text. A holding's 5- and 20-day moves are the trigger check's own measure off the 06:30 chart numbers, its conviction is its thesis's, and its sector and industry are its saved GICS place (`getStockGics`, summed by `industryLines`). The snapshot is kept as it was sent, in the run's request (What was sent, below).

#### Where the digest is kept
Its reply is its write-up: its record names its `writeup`, and the agent runner keeps it on the run as a `RunEvent` of type `writeup` (`lib/agent/writeups.ts`), the one place every agent's write-up is kept and read. The home page reads the newest of every agent that keeps one (`getLatestWriteups`, `lib/actions/digest.actions.ts`, each dated by the day it was written in New York), and `get_writeups` reads this one for any agent. Until Dec 10, 2026 the job saved it in a table of its own; its rows from runs were copied over (`prisma/migrations/20261211000000_writeups_one_place`) and the table was dropped in December 2026 (Hindsight Issues T-76).

#### What was sent
One `RunMessage` row with role `request` per call, shown by the Context panel (`lib/agent/run-requests.ts`, `components/agent/RunContext.tsx`).

</details>
