# Chat

**Ask anything. It sees the whole desk.** Chat is the one agent you talk to: about one analyst's book, or the whole account.

It reads the same theses and runs the same research as every other agent, and it can change a stock's triggers or propose a trade while you watch.

```facts
Model: claude-sonnet-4-6
Starts: When you type
Steps: Up to 45
Tools: 26
Saves: notes, trigger edits, conviction, catalyst date, watch status, proposals
```

```chat
caption: Chat with the Secular Compounder selected.
user: Why are we still holding AVGO after the report?
tools: Reading $AVGO's thesis
- AVGO: Holding since June · up 18.4% · floor $1,610 · Street average $2,050
- Beat by 6%, raised AI revenue guidance; the stock fell 3% on the day
text: The belief is intact. $AVGO (−3.1%) beat and raised; the drop was the sector selling, not the company. None of its KPIs has broken. It's 9% of your money, and 31% with the other chip stocks, so a bad week for chips is a bad week for you.
user: Good. Raise the floor to $1,650.
tools: Updating $AVGO's thesis
- AVGO: Floor raised from $1,610 to $1,650
```

## What it does

Chat answers questions about any stock, run, trade or analyst. It researches, does [Discovery](discovery.md)'s screening itself, sends stocks to [the Writer](writer.md), changes a stock's triggers and proposes trades. It runs on Claude Sonnet with thinking on.

The other agents run on a clock and act on what's saved. Chat is how your judgment gets into that record: as [triggers](../concepts/triggers.md), trigger edits and notes that every later run reads.

## When it runs

When you type. With an [analyst](../concepts/analysts.md) selected, chat works for that analyst: it reads the analyst's strategy and rules first, reads every analyst's stocks, and is told to trade and edit only that analyst's. With none selected, it reads every analyst's book, and an edit, sale or buy goes to the stock's own analyst under that analyst's rules. It asks which one only when two analysts hold the same stock. New coverage goes to the Writer with the analyst named; to start a thesis yourself, select the analyst first.

> What's waiting on me?
>
> Why did the 10 AM run sell SHOP?
>
> How have my drift trades done this quarter?
>
> /research CRWD
>
> What would make you sell LLY?

## What it reads

<!-- asset: context chat -->

- **Your portfolio, on every message:** the Market and portfolio reads ride on your newest message: the [market numbers](market-reviewer.md#the-market-numbers), the latest 9:00 [market digest](market-reviewer.md), the [portfolio snapshot](portfolio-digest.md#the-portfolio-snapshot) (the numbers and the snapshot both written by code for that message). Not the 8 PM [digest](portfolio-digest.md): it says what was waiting and held last evening, which the live portfolio, the stock table and `get_trades` say as of now; `get_writeups` reads it when you ask.
- **Pinned to an analyst:** the analyst ends its instructions (its strategy, its rules, the stocks it may cover, its playbooks by name; `read_knowledge_library` reads one in full), and the analyst's stocks ride on each message, as its morning run reads them: its `get_theses` read, a quiet stock a line, a stock in a situation its row, with what each situation asks once. Its reads (`get_theses`, `get_positions`, `get_trades`) cover every analyst's, as at the portfolio level, so it can say what a trade does to the whole book; its instructions keep its trades and edits to the pinned analyst's stocks (`place_trade` would buy another analyst's stock for that analyst, as at the portfolio level). At the portfolio level, the analysts end its instructions instead, a line each with its room (the analyst's line, the rows `list_analysts` answers with), and the account's stock table rides on each message, as the Portfolio Manager reads it: every stock we own or watch, a trade waiting, the next report.
- **Your book:** `get_theses`, and the portfolio on each message, the stocks, positions and cash. A stock in a [situation](../concepts/situations.md) says so by name on its row; when you ask chat to act on one, it reads that situation's skill from the knowledge library first.
- **The account's money, on call:** `get_portfolio`, the snapshot as the message's portfolio part prints it (value and cash, the day and since the start, the account by sector and industry, today's fills), for a question later in a long thread.
- **Your queue:** `get_trades`, what's waiting for you (and when each ends), or what you answered, a line each: the price it was proposed at, your answer and when, a fill's price, the price now, the move since (from the fill once filled), the S&P over the same days and what your answer made or lost in dollars (on a sale or trim still waiting, what it would realize at the price now); with `detail: full`, its reason and how it ended.
- **The write-ups:** `get_writeups`, the write-ups the account's agents keep (the market digest, the evening summary, the Portfolio Manager's, the look back's): one agent's, newest first, each with the day it was written. The newest market digest is already on each message.
- **The positions and the record:** `get_positions`, the positions open, sold or both, a row each in the same columns: the shares and what we paid; an open one's worth, gain and day in dollars and its share of the account; a sold one's buy and sale, what it made (its trims included), R, the S&P over the same days and what it gave back from its high. Or the totals by analyst or by playbook. A position's own buy, adds, trims and sale are `get_trades` by its id. What an analyst did on a stock is in the stock's Activity, on its row.
- **Research:** the market data, filings, earnings and the web, the same tools as every other agent.

Every message you send reaches chat with the date line: the day, the time and whether the account is paper or live. A lookup older than 15 minutes is hidden from it, so it looks again before it quotes a price. A conversation picked up days later never answers from the old numbers. What chat changed (a trade, an edit, a note) stays visible, so it never does it twice.

## How it advises

Chat is your advisor. You make every decision; its job is that each one is made with the numbers in front of you. It agrees when the facts agree, and says plainly when they don't.

- **It changes a call only on a new fact,** and names the fact. When you push back with nothing new, it keeps its call and says what would change its mind.
- **Every trade comes with the whole book.** Before it advises a buy, an add or a hold, and before it places a trade you name, it says your stake in the stock after it, how much of your money would then be in stocks that rise and fall with it, and what you'd lose at its floor.
- **A waiting sale is judged against the plan.** A sale a stock's own trigger proposed is the plan made at the buy. To advise against it, chat names what is new since the floor was set and what holding costs if the stock keeps falling; "the company is fine" was known when the floor was set.
- **In a sharp fall or jump,** when you want to act now, it puts the plan you set when calm next to the move, says which it would follow, and leaves the choice to you.

## What it decides

When your message is clear ("raise the floor to $1,650", "sell NVDA"), chat says in one sentence what it's doing and what it does to your book, and does it, without asking twice.

- **Edit a trigger:** `edit_triggers`, by the trigger's id, landing in Activity like any other edit. A price you name becomes a trigger on the [thesis](../concepts/theses.md). With your setting **Agents can only tighten a stop** on (the default), chat raises a floor on its own; to lower one, or to loosen or take off a watch's Stop watching line, it asks you first, showing the stock, the trigger's sentence, what changes and its reason, and **Deny** / **Approve**. Approve makes the edit, its Activity line ending "with your yes in the chat"; Deny changes nothing. With the setting off, it can move its own floors either way without asking. A floor you set is always yours to move.
- **Move a stock onto another playbook:** `edit_triggers` with the playbook, when the stock has become a different trade, in the same words every analyst run reads (`what-holds.md`): a stock whose call hasn't changed stays on its playbook, and one that has run past its buy gets the buy its new setup needs, or none.
- **Change the belief or direction:** only the Writer can. Chat sends the stock to the Writer, or sets its conviction (`set_conviction`) or catalyst date (`set_catalyst_date`).
- **Trade:** a [proposal](../concepts/approvals.md) like any analyst's. Chat can name a size, and it's used as given. A buy for an analyst with no free slot is refused. While a buy waits on you, its triggers stay as proposed.
- **Research:** "research CRWD" or `/research` starts the Writer with `dispatch_thesis_research`, for the pinned analyst or, named by its name, another (unpinned, it always names one); your own `/research` goes even outside the analyst's band, so chat's send is not held to the analyst's universe as an agent's is; `wait_for_thesis_refresh` brings the thesis back into the conversation.
- **Pass, watch, stop watching, watch again:** "we looked, and we pass" on a stock we don't cover is `pass_on_stock`, with the stock and the reason: saved as Passed, never woken, so the idea isn't pitched again, whether or not its quote was pulled first (expert review 4.3); for the pinned analyst, or, unpinned, the one it names, as `watch_stock` does (the pass goes on that analyst's manual run). A stock we watch is dropped with `stop_watching`; a sold one goes back on watch with `watch_again`. A stock you want back at a price, with no view yet, goes on watch with `watch_stock` (for the pinned analyst, or the one it names) with its look-again, a price, the next report or the event's date (saved as the stock's event date, looked at the day after), which code writes as its one review; later changes go through `edit_triggers`; a stock with a view goes to the Writer.

It never approves or declines a proposal, and never offers to: when it asks about a waiting trade, it asks what you want to do with the stock, and your answer to the trade is your click on the proposal. That's always your click.

## What happens next

The analysts never see this conversation. What reaches them is a note on the stock's thesis, in your words: why you like it or doubt it, what you're waiting for.

- **Your decision is saved.** When you tell chat what you'll do with a stock we hold or watch (hold through a waiting sale, sell, wait for something), it writes that as your note on the stock, after its advice: what you decided and the reason you gave, in your words, never its own, and shows it. A date or price you wait for also becomes a trigger. Until Dec 9 it answered "noted" and saved nothing, and the next day's runs on NVDA, GEV and MU never saw the hold.
- **Chat asks first otherwise.** When research reaches a conclusion, it drafts the note, asks you, and saves it only on your yes.
- **A note is read, not queued.** It stays in the stock's Activity, where every later review reads it. It puts no stock on a run's list: to ask for a review, ask chat for one, or set a review trigger that is true now.
- **A note is information, not an order.** A run weighs it, and says so when it decides against it.
- **A price is never just words.** "Sell under $62" becomes a trigger, and the note says why.

## Why

**An advisor is worth most when you want to do something costly.** The value a good advisor adds is mostly talking a client out of expensive moves, not picking stocks (Vanguard's "Advisor's Alpha" puts this coaching at about 1.5% a year, the largest part of an advisor's worth). An advisor that agrees once you're upset is no check at all. On Oct 5 chat told you to let the MSFT buy expire, then said "approve it" minutes later when you pushed back, with nothing new.

**Stocks that fall together, not one stock.** On Oct 28 five AI and power stocks were 53% of the money in stocks, and in 27 chats it never gave that number. Each holding's share of the account is on every message in its Held row, and each industry's and sector's in the portfolio snapshot; which holdings in different industries move together is the advisor's judgment, so it says the share with every trade (expert review 1.14-6: the instructions no longer say "bet").

**The plan was made with the research fresh.** O'Neil and Minervini cut a loss at the level set at the buy whatever the story, because holding losers is the costliest habit investors have (Shefrin and Statman, 1985). The old text judged a waiting sale on "whether a key number broke or the stock is just down", so on Nov 20 chat advised holding MU, GEV and PLTR, down 24% to 34%, because the companies were fine. It's the same rule the trigger run follows: carry out the plan unless something it didn't weigh has changed.

**The text is the job, not the app.** The old text was 28,300 characters: a third was a step-by-step routine for a pasted list of stocks, a fifth described the database and its status codes. The tools describe themselves, so the text says who chat is and how it advises.

## Decisions

- **Dec 10, 2026 (the tools plan, `docs/plans/TOOLS.md` PR 5; your yes on ER-126).** `suggest_config` left chat: changing an analyst is the builder's and the editor's, which keep it. `get_portfolio_context` is deleted: the portfolio on each message carries the book.
- **Dec 3, 2026 (expert review unit 5.2).** The instructions were rewritten whole, from 28,300 to about 8,600 characters: chat opens as your advisor; a call changes only on a new fact; every buy, add, hold or named trade comes with its stake, the share of your money in stocks that move with it, and the loss at its floor, then your trade is placed without asking twice; a sale a trigger proposed is judged against the plan made at the buy; in a sharp move it puts the plan next to what you're about to do. Your authority is unchanged: you name the size, nothing is refused, and every trade waits for your approval.

## Open questions

- **Scoring.** The rewrite is scored with the rest of the batch, once: the five chat cases and four new ones cut from these chats where you push back and the right answer has to hold (`docs/PRINCIPLES.md` §7).
- **Stocks that move together.** The portfolio snapshot gives each sector's and industry's share with its stocks (expert review 1.14-4); which stocks in different industries move together is chat's judgment, said in its own words.
- **The house rules' first line.** Answered Dec 4, 2026 (expert review 5.1-1): they open with "what the owner decides is final" (a trade approved or declined, a setting, a stop) and "what the owner thinks of a stock is weighed like any other fact", so a call that differs says so, with the numbers.

## Tools

Everything chat can call, read from `lib/agent/modes.ts`.

<!-- asset: tools chat -->

<details>
<summary>Technical details</summary>

#### Mode
`principal` in `lib/agent/modes.ts`: `claude-sonnet-4-6` with a 4,000-token thinking budget, up to 45 steps. The model can be switched in the chat.

#### Scope
With an analyst selected, the chat is a `PRINCIPAL_CHAT` run on that analyst, so its edits and trades are recorded like a morning run's.

#### Prompt
Its record, `CHAT` (`lib/agent/engine/agents/chat.ts`). Its instructions are one fixed text with the house rules (`chat.md`, about 8,600 characters before the rules), the same on every run: who it is (your advisor), how it advises, what being pinned to an analyst means and what the portfolio level means, how trades, notes and research work, and one paragraph on sorting a pasted list of stocks; then what holds every time (`what-holds.md`, the morning run's and trigger run's own: the approval, one trade a stock, and when a stock moves onto another playbook). How the app works is in each tool's own description, not in the text. Pinned, the analyst's text ends them, as every run of it reads it: its heading names it with its id and its book, then what it is for, its strategy, its rules with its room and its playbooks. At the portfolio level, the analysts do, a line each. Its first message is your conversation. Its facts are read for the chat's scope by one loader each (`lib/agent/context/`), and the agent engine (`buildConversation`, `lib/agent/engine/build.ts`) builds the instructions and the newest message's context together, naming each part for the chat's Context. The time and the Market and portfolio block ride on your newest message.

#### Edits
`edit_triggers` saves chat's trigger edits as an agent's (`actor: "AGENT"`), so the floor ratchet applies. Your own edits on the thesis sheet are the principal's and skip it.

#### Notes
`write_note`, when you ask for one, when you tell it what you'll do with a stock, or after a yes on `ask_question`. It writes on one stock, or once to several stocks, one analyst or the whole account.

#### Old lookups
`hideOldLookups` and `withNewestParts` in `lib/agent/old-lookups.ts`; the date line is the engine's (`dateLine`, `lib/agent/engine/engine.ts`), and the chat's record lists the reads that ride with it (`context`, `conversation`). Every tool result carries `at`, the time it ran (`defineTool`).

#### Route
`app/api/agent/[mode]/route.ts`

#### What was sent
The chat's Context shows the request its newest message started with, exactly as it was sent, kept by `modelFor` (`lib/agent/model.ts`): its instructions one row per part, your conversation, then your newest message: the date line and each read, then your words.
</details>
