# Chat

**Ask anything. It sees the whole desk.** Chat is the one agent you talk to: about one analyst's book, or the whole account.

It reads the same theses and runs the same research as every other agent, and it can change a stock's triggers or propose a trade while you watch.

```facts
Model: claude-sonnet-5-5
Starts: When you type
Steps: Up to 45
Tools: 24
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

Before each message you send, it reads (its record's up-front calls, in this order, made again for every message so each answer reads them as they are now):
1. **The analysts** (`get_analysts`): pinned, the analyst in full (its strategy, its rules with its room, the stocks it may cover, its playbooks by name; `get_playbooks` reads one in full); at the portfolio level, every analyst a line with the stocks it may cover and its room.
2. **The account** (`get_positions`): the [portfolio snapshot](portfolio-digest.md#the-portfolio-snapshot), written by code for that message, then each position we sold.
3. **The stocks we hold** (`get_stocks`, held stocks a line each): pinned, the analyst's; at the portfolio level, every analyst's.
4. **The market** (`get_market_context`): the [market numbers](market-reviewer.md#the-market-numbers).
5. **The market digest** (`get_writeups` for the Market Reviewer): the latest 9:00 [digest](market-reviewer.md).

Then your message, after the date line. Not the 8 PM [digest](portfolio-digest.md): it says what was waiting and held last evening, which the live portfolio, the stock table and `get_trades` say as of now; `get_writeups` reads it when you ask. Its own reads (`get_stocks`, `get_positions`, `get_trades`) cover every analyst's when pinned too, as at the portfolio level, so it can say what a trade does to the whole book; its instructions keep its trades and edits to the pinned analyst's stocks (`place_trade` would buy another analyst's stock for that analyst, as at the portfolio level).

- **Your book:** `get_stocks`, and the account read before each message, the stocks, positions and cash. A stock in a [situation](../concepts/situations.md) says so by name on its row; when you ask chat to act on one, it reads that situation's skill from the knowledge library first.
- **Your queue:** `get_trades`, what's waiting for you (and when each ends), or what you answered, a line each: the price it was proposed at, your answer and when, a fill's price, the price now, the move since (from the fill once filled), the S&P over the same days and what your answer made or lost in dollars (on a sale or trim still waiting, what it would realize at the price now); with `detail: full`, its reason and how it ended. Or the totals by analyst, by playbook or by your answer (`group`): how many trades, how many at each answer, and what the answers made and lost.
- **The write-ups:** `get_writeups`, the write-ups the account's agents keep (the market digest, the evening summary, the Portfolio Manager's, the look back's): one agent's, newest first, each with the day it was written. The newest market digest is already read before each message.
- **The account and our record:** `get_positions`, the portfolio snapshot, then each position we sold, a row each: what it made (its trims included), R, the S&P over the same days, what it gave back from its high and why it closed. Or the record by analyst or by playbook. A stock we hold is its row in `get_stocks`. A position's own buy, adds, trims and sale are `get_trades` by its id. What an analyst did on a stock is in the stock's Activity, on its row.
- **Research:** the market data, filings, earnings and the web, the same tools as every other agent.

Every message you send reaches chat after the date line: the day, the time and whether the account is paper or live. A lookup older than 15 minutes is hidden from it, so it looks again before it quotes a price; it reads as a lookup that worked and ran then, never as one that failed. A conversation picked up days later never answers from the old numbers. What chat changed (a trade, an edit, a note) stays visible, so it never does it twice.

## How it advises

Chat is your stock expert. On a trading question it leads with its own call (the trade, its size, its stop) and why, in what the company and the stock did, inside your settings: when one of them stops the trade it would make, it gives the best trade inside it, never a setting changed to fit one trade. What's yours is your yes or no on each trade (your click on the proposal), a size you name, and your settings. It agrees when the facts agree, and says plainly when they don't.

- **It changes a call only on a new fact,** and names the fact. When you push back with nothing new, it keeps its call and says what would change its mind.
- **Every trade comes with the whole book.** Before it advises a buy, an add or a hold, and before it places a trade you name, it says your stake in the stock after it, how much of your money would then be in stocks that rise and fall with it, and what you'd lose at its floor.
- **A waiting buy is judged on the stock first.** Asked about a proposal, chat reads the order that waits now, the stock in full and its playbook, then answers in one order: does the stock meet what qualifies a buy on its playbook, what is new since the buy was written, and only then the shares, the price and the stop (`is-it-a-buy.md`, the morning and trigger runs' own words). It knows every number on the ticket is yours to change when you accept, so a proposal written at another price is never why it says no: it gives the numbers it would put on the ticket now. Near the close, the yes or no and those numbers come first.
- **A waiting sale is judged against the plan.** A sale a stock's own trigger proposed is the plan made at the buy. To advise against it, chat names what is new since the floor was set and what holding costs if the stock keeps falling; "the company is fine" was known when the floor was set.
- **In a sharp fall or jump,** when you want to act now, it puts the plan you set when calm next to the move, and says which it would follow and why.
- **Every question comes with its answer.** It may ask you something (`ask_question`), but its advice comes first, in its message, and the first option is its recommended answer, marked Recommended, with why; each other option says what it costs or gains, in numbers. No option changes one of your settings to fit one trade.
- **A stop that doesn't fit the buy** is weighed as the morning and trigger runs weigh it, in their own words (`stop-doesnt-fit.md`): wait for a price closer to the chart's line, pass, or buy half so a stop inside the analyst's widest stop risks less. Buying anyway is allowed when the case is worth a stop above its support, and it says why.

## What it decides

When your message is clear ("raise the floor to $1,650", "sell NVDA"), chat says in one sentence what it's doing and what it does to your book, and does it, without asking twice.

- **Edit a trigger:** `edit_triggers`, by the trigger's id, landing in Activity like any other edit. A price you name becomes a trigger on the [thesis](../concepts/theses.md). With your setting **Agents can only tighten a stop** on (the default), chat raises a floor on its own; to lower one, or to loosen or take off a watch's Stop watching line, it asks you first, showing the stock, the trigger's sentence, what changes and its reason, and **Deny** / **Approve**. Approve makes the edit, its Activity line ending "with your yes in the chat"; Deny changes nothing. With the setting off, it can move its own floors either way without asking. A floor you set is always yours to move.
- **Move a stock onto another playbook:** `edit_triggers` with the playbook, when the stock has become a different trade, in the same words every analyst run reads (`what-holds.md`): a stock whose call hasn't changed stays on its playbook, and one that has run past its buy gets the buy its new setup needs, or none.
- **Change the belief or direction:** only the Writer can. Chat sends the stock to the Writer, or sets its conviction (`set_conviction`) or catalyst date (`set_catalyst_date`).
- **Trade:** a [proposal](../concepts/approvals.md) like any analyst's. Chat can name a size, and it's used as given. A buy for an analyst with no free slot is refused. While a buy waits on you, its triggers stay as proposed.
- **Research:** "research CRWD" or `/research` starts the Writer with `dispatch_thesis_research`, for the pinned analyst or, named by its name, another (unpinned, it always names one); your own `/research` goes even outside the analyst's band, so chat's send is not held to the analyst's universe as an agent's is; `wait_for_thesis_refresh` brings the thesis back into the conversation.
- **Pass, watch, stop watching, watch again:** "we looked, and we pass" on a stock we don't cover is `pass_on_stock`, with the stock and the reason: saved as Passed, never woken, so the idea isn't pitched again, whether or not its quote was pulled first (expert review 4.3); for the pinned analyst, or, unpinned, the one it names, as `watch_stock` does (the pass goes on that analyst's manual run). A stock we watch is dropped with `stop_watching`; a sold one goes back on watch with `watch_again`. A stock you want back at a price, with no view yet, goes on watch with `watch_stock` (for the pinned analyst, or the one it names) with its look-again, a price, the next report or the event's date (saved as the stock's event date, looked at the day after), which code writes as its one review; later changes go through `edit_triggers`; a stock with a view goes to the Writer.

It never approves or declines a proposal, and never offers to: on a waiting trade it says whether it would approve it, and why, and your answer is your click on the proposal.

## What happens next

The analysts never see this conversation. What reaches them is a note on the stock's thesis, in your words: why you like it or doubt it, what you're waiting for.

- **Your decision is saved.** When you tell chat what you'll do with a stock we hold or watch (hold through a waiting sale, sell, wait for something), it writes that as your note on the stock, after its advice: what you decided and the reason you gave, in your words, never its own, and shows it. A date or price you wait for also becomes a trigger. Until Dec 9 it answered "noted" and saved nothing, and the next day's runs on NVDA, GEV and MU never saw the hold.
- **Chat asks first otherwise.** When research reaches a conclusion, it gives its call, drafts the note, asks you, and saves it only on your yes.
- **A note is read, not queued.** It stays in the stock's Activity, where every later review reads it. It puts no stock on a run's list: to ask for a review, ask chat for one, or set a review trigger that is true now.
- **A note is information, not an order.** A run weighs it, and says so when it decides against it.
- **A price is never just words.** "Sell under $62" becomes a trigger, and the note says why.

## Why

**An expert makes the call.** You rely on chat for the trading call as you would on any expert, and a list of choices with no pick is the one answer you can't use. On Dec 17 chat laid out a JBL buy whose chart stop sat 12.3% under the buy, past the analyst's 8% widest stop, then asked you to choose from four options with no pick of its own; asked for one, it suggested raising the analyst's widest stop. Minutes later the trigger run met the same numbers and decided: half the trade size, the stop at the analyst's limit, just under the middle of the report day. That is the buy you approved. In 21 chats over the 30 days before, chat handed the call back 6 times; all 8 runs that met a stop deeper than the limit decided by themselves.

**An advisor is worth most when you want to do something costly.** The value a good advisor adds is mostly talking a client out of expensive moves, not picking stocks (Vanguard's "Advisor's Alpha" puts this coaching at about 1.5% a year, the largest part of an advisor's worth). An advisor that agrees once you're upset is no check at all. On Oct 5 chat told you to let the MSFT buy expire, then said "approve it" minutes later when you pushed back, with nothing new.

**Stocks that fall together, not one stock.** On Oct 28 five AI and power stocks were 53% of the money in stocks, and in 27 chats it never gave that number. Each holding's share of the account is read before every message, on its line in the stock table, and each industry's and sector's in the portfolio snapshot; which holdings in different industries move together is the advisor's judgment, so it says the share with every trade (expert review 1.14-6: the instructions no longer say "bet").

**The plan was made with the research fresh.** O'Neil and Minervini cut a loss at the level set at the buy whatever the story, because holding losers is the costliest habit investors have (Shefrin and Statman, 1985). The old text judged a waiting sale on "whether a key number broke or the stock is just down", so on Nov 20 chat advised holding MU, GEV and PLTR, down 24% to 34%, because the companies were fine. It's the same rule the trigger run follows: carry out the plan unless something it didn't weigh has changed.

**The text is the job, not the app.** The old text was 28,300 characters: a third was a step-by-step routine for a pasted list of stocks, a fifth described the database and its status codes. The tools describe themselves, so the text says who chat is and how it advises.

## Decisions

- **Dec 29, 2026 (Expert Review ER-309, training).** A proposal is judged by the stock, then the price, then the order. On APMD's waiting buy chat gave five answers in a week (no, yes, no, yes, no), the first four over the order's numbers (its price, its stop), which are all yours to change on the ticket. It opened the stock's playbook only for the last, and the playbook rules the stock out: a company under $1B with one drug isn't bought before that drug's first approval. The analyst's runs had that line in front of them and proposed the buy twice, so they read the same text. Checked for free on the same reads; not scored.
- **Dec 20, 2026 (your yes, a tool).** Chat moved from Claude Sonnet 4.6 to Sonnet 5.5, at medium effort in place of a 4,000-token thinking budget, which 5.5 refuses. List prices: $3 to $2 a million tokens in, $15 to $10 out, $0.30 to $0.10 read from the cache; 5.5 counts up to about 30% more tokens for the same text, so about 17% less on the week of Dec 12's 28 messages ($4.90). Its instructions didn't change. Not scored: you judge its answers in the chat.
- **Dec 17, 2026 (Expert Review ER-208, training and a tool).** Chat opens as your stock expert, not an advisor who leaves every decision with you: a trading question gets its call (the trade, its size, its stop) and why. The house rules every agent reads say the trading call is the agent's, made inside your settings: a setting that stops a trade gets the best trade inside it, never the setting changed; a size you name is yours. `ask_question` asks for the advice before the question and the recommended answer first, marked Recommended. Chat and the Portfolio Manager read how a buy's stop is weighed when it doesn't fit, the morning and trigger runs' own text, from its own file (`stop-doesnt-fit.md`, which `buying.md` imports); what to do with a buy already proposed stays in `buying.md`, since it names `withdraw_trade`, which chat doesn't have. Not scored: judged on live chats, where questions with no recommended answer and settings offered to fit a trade should be none.
- **Dec 10, 2026 (the tools plan, `docs/plans/TOOLS.md` PR 5; your yes on ER-126).** `suggest_config` left chat: changing an analyst is the builder's and the editor's, which keep it. `get_portfolio_context` is deleted: the portfolio on each message carries the book.
- **Dec 3, 2026 (expert review unit 5.2).** The instructions were rewritten whole, from 28,300 to about 8,600 characters: chat opens as your advisor; a call changes only on a new fact; every buy, add, hold or named trade comes with its stake, the share of your money in stocks that move with it, and the loss at its floor, then your trade is placed without asking twice; a sale a trigger proposed is judged against the plan made at the buy; in a sharp move it puts the plan next to what you're about to do. Your authority is unchanged: you name the size, nothing is refused, and every trade waits for your approval.

## Open questions

- **Scoring.** The rewrite is scored with the rest of the batch, once: the five chat cases and four new ones cut from these chats where you push back and the right answer has to hold (`docs/PRINCIPLES.md` §7).
- **Stocks that move together.** The portfolio snapshot gives each sector's and industry's share with its stocks (expert review 1.14-4); which stocks in different industries move together is chat's judgment, said in its own words.
- **The house rules' first line.** Answered Dec 4, 2026 (expert review 5.1-1): they open with "what the owner decides is final" (a trade approved or declined, a setting, a stop) and "what the owner thinks of a stock is weighed like any other fact", so a call that differs says so, with the numbers. Since Dec 17 (ER-208) they also say the trading call is the agent's, made inside your settings.

## Tools

Everything chat can call, read from `lib/agent/modes.ts`.

<!-- asset: tools chat -->

<details>
<summary>Technical details</summary>

#### Mode
`principal` in `lib/agent/modes.ts`: `claude-sonnet-5-5` at medium effort (it decides how much to think), up to 45 steps. The model can be switched in the chat.

#### Scope
With an analyst selected, the chat is a `PRINCIPAL_CHAT` run on that analyst, so its edits and trades are recorded like a morning run's.

#### Prompt
Its record, `CHAT` (`lib/agent/engine/agents/chat.ts`). Its instructions are one fixed text with the house rules (`chat.md`, about 10,200 characters before the rules), the same on every run: who it is (your stock expert), how it advises, what being pinned to an analyst means and what the portfolio level means, how trades, notes and research work, and one paragraph on sorting a pasted list of stocks (from how it advises to the record is `how-you-advise.md`, which [a connected app's skill](../concepts/connected-apps.md#what-an-app-is-taught) imports too); then what holds every time (`what-holds.md`, the morning run's and trigger run's own: the approval, one trade a stock, and when a stock moves onto another playbook), whether a stock is a buy (`is-it-a-buy.md`) and how a buy's stop is weighed when it doesn't fit (`stop-doesnt-fit.md`), both theirs too, through `buying.md`. How the app works is in each tool's own description, not in the text. `chat.md` is all of them (`buildPrincipalSystemPrompt()`, `lib/agent/system-prompts/chat.ts`, takes no arguments): nothing about the analyst or the book is added to them. Its first message is your conversation. Its record's up-front calls (`get_analysts`, `get_positions`, `get_stocks`, `get_market_context`, `get_writeups`) are made for the chat's scope before each of your messages (`buildConversation`, `lib/agent/engine/build.ts`) and sent just before it, as an earlier turn (`withNewestCalls`, `lib/agent/engine/calls.ts`); the date line goes on your newest message.

#### Edits
`edit_triggers` saves chat's trigger edits as an agent's (`actor: "AGENT"`), so the floor ratchet applies. Your own edits on the thesis sheet are the principal's and skip it.

#### Notes
`write_note`, when you ask for one, when you tell it what you'll do with a stock, or after a yes on `ask_question`. It writes on one stock, or once to several stocks, one analyst or the whole account.

#### Old lookups
`hideOldLookups` and `withNewestParts` in `lib/agent/old-lookups.ts`; the date line is the engine's (`dateLine`, `lib/agent/engine/engine.ts`), and the chat's record lists the calls made before it (`calls`, `conversation`). Every tool result carries `at`, the time it ran (`defineTool`).

#### Route
`app/api/agent/[mode]/route.ts`

#### What was sent
The chat's Context shows the request its newest message started with, exactly as it was sent, kept by `modelFor` (`lib/agent/model.ts`): its instructions one row per part, your conversation, then the up-front calls made for your newest message, then that message: the date line, then your words.
</details>
