# Product, Vision, Strategy

**A disciplined trader, split into the parts a machine can do.**

Hindsight is an **agent trader**. Its **analysts** are agents: they research stocks, write and keep a thesis on each, and decide when to buy, add, trim and sell, through Alpaca, on paper and live. It trades well because of its **training** and its **context**, not because of rules in code. **Code** watches every price and does the arithmetic. **You**, the owner, hold the money: on the live account, every trade waits for your yes.

*Updated Dec 2, 2026, from the Hindsight Roadmap, the Hindsight Task Tracker and the code.*

This document says what Hindsight is and how it is meant to work. It is the same text as the owner's Product, Vision, Strategy page. Each part is marked in its Today column: **Built** works that way today, **Partly** works with a gap named beside it, **Not yet** is still to build. What is being built, and everything that shipped, is on the Hindsight Roadmap. Bugs, cleanup, checks, the owner's calls and the Expert Review's questions are on the Hindsight Task Tracker. How each part works in detail is in [the guide](guide/README.md); when this document and the code disagree, the code wins.

1. [What Hindsight is](#1--what-hindsight-is)
2. [The firm in one page](#2--the-firm-in-one-page)
3. [The desk](#3--the-desk)
4. [How a decision is made](#4--how-a-decision-is-made)
5. [What a trader looks at](#5--what-a-trader-looks-at)
6. [The seven decisions](#6--the-seven-decisions)
7. [What gets looked at, and when](#7--what-gets-looked-at-and-when)
8. [A stock's life](#8--a-stocks-life)
9. [How a fact becomes a decision](#9--how-a-fact-becomes-a-decision)
10. [Where it stands](#10--where-it-stands)
11. [Settled](#11--settled)

---

## 1 · What Hindsight is

**An agent trader. Its training and its context make the calls, not rules in code.**

Hindsight is built the way a good agent framework is built, with Claude Code as the model. When it trades well, it is because each agent was taught how an expert in its style works, and was given the facts that expert would have. When it trades badly, the fix is one of those two.

| A good agent framework | Hindsight |
|---|---|
| A few general tools, each clearly described | Buy, sell, trim, add, edit a trigger, write a note, withdraw a card, and the research tools |
| Instructions that teach how to work | Each agent's instructions, the playbooks, the situation skills |
| Context | Prices, the position, the thesis, its Activity, the playbook, the book |
| Permissions the owner sets, the same for every tool | Your settings: the approval switch, each trigger's On fire, an analyst's sizing and universe |
| Evals over many runs | The scored cases: real runs replayed from what they were sent, and graded |

### When an agent gets something wrong

1. What would an expert trader in that style have done, and why?
2. Did the agent have what that trader has: the facts, and the way of thinking?
3. Fix the one that was missing, and score it across many cases, not only the one that failed.
4. A reasonable call you disagree with is not a bug. It is in the stock's Activity, for you and for the look-back.
5. Something that must never happen is a setting you own, applied to every action and every trigger the same way.

**No "only when".** Code never takes a decision away from an agent, and never makes one action, trigger or stock behave differently from its general rule. The hard stops are your settings and what is impossible: no shares to sell, no cash, an id that doesn't exist. On a judgment call, a tool states the consequence in numbers and the agent decides. **Built:** the standard since Dec 1 (#1125). The rules still in the code are on the Task Tracker for your keep or delete.

### Who it's for

One owner now. You set the rules, approve every live trade, and are the only one who lowers a floor. It is built to be marketed later.

### Numbers are code. Judgment is the model. Money is you.

Code never gets tired and never feels fear, so it does the watching and the arithmetic. A model reads and weighs, so it does the judging. You hold the money, so you approve.

### What it is not

- **Not a news pipeline.** The old signals pipeline (sweeps, monitors, a router) was deleted in September. The Market Reviewer reads the market on the web each morning instead.
- **Not a rules engine.** How to trade a style lives in its analyst's instructions and its playbooks. A line that must hold is your setting.
- **Not a black box.** Every run's page shows what its model was sent, and every stock's Activity shows what was decided and why.
- **Not a fast trader.** Triggers are checked every five minutes in market hours and once at the close. No order waits at the broker.

---

## 2 · The firm in one page

**A trader's week is five jobs. Each is one agent, and each hands the next something written down.**

A person who trades for a living does five things, over and over. Hindsight gives each one to an agent, lets code do the watching and the arithmetic, and leaves the money with you.

| The job, as a trader does it | The agent | What starts it | What it leaves behind | Today |
|---|---|---|---|---|
| **1 · Know what is going on.** Before the open, read the market and the news on your names, and mark what matters. | **Market Reviewer** | 9:00 AM every market day | The market digest. A note on each stock its research touched, with a first read: which way it pushes the thesis, and how much it matters (low, medium, high). The stock's analyst rules on what it means. | **Built.** A high note starts a look that day, through the news rule you saved Nov 23. Whether high is marked right is a check on the Task Tracker. |
| **2 · Hold a view on each stock.** Write down why you'd own it and what you are waiting for. Go back to it only when something happens. | **The Writer** writes the thesis and its first triggers. **The stock's analyst** keeps it. | A trigger fires, a report or filing lands, a high note, a day up 8% or down 7%, its review clock, or you | One note with a verdict on the case (stronger, unchanged, weaker or broken) and the opinion. Sometimes a trigger edit, a card for you, a card withdrawn, or a request for new research. | **Built.** A big-move day gets the review skill, not the news skill: an Expert Review question. |
| **3 · Decide where the money goes.** Look across everything you hold and watch, starting with what changed, and ask what deserves the money now. | **Portfolio Manager** | Thursday at 10:30 AM, and a day the S&P moves 2% | Up to three cards. A stock sent for research, including one nobody covers yet. A write-up: where the money is, the ranking, what it did. "Nothing to do" on a quiet day. | **Partly.** It reads one table of every stock. On Nov 23 it skipped the two stocks flagged for it. Once a week since Dec 4; the look back at what we missed is on the Task Tracker. |
| **4 · Find the next idea.** Screen for what fits your style, and for what the account lacks. | **Discovery** | Its clock, per analyst; and you, in chat | Up to three stocks sent to the Writer, each with the playbook it fits and why. | **Not yet.** Built Nov 25 and switched off; when to launch it is your call. Discovery in chat works. Roadmap 13. |
| **5 · Check your work.** After a trade, ask whether the reason was right, and what you passed on that ran. | **Code**, one look by the analyst, and later **a look-back** | Each sale; Sundays; later, monthly | A grade on each closed trade. Later, a write-up for you: what worked by playbook, what was sold too early or too late, what we passed on that ran. Then edits to a playbook that you approve. | **Partly.** Each closed trade is graded and gets one look within two weeks; Sunday scorecards. No agent reads the grades yet. Roadmap 12; the nightly replay and the weekly look-back are on the Task Tracker. |

**Code** checks every trigger every five minutes, works out the chart numbers each morning and sizes every trade. **You** approve every live trade, and only you lower a floor.

### Three ways a buy happens. Only the first is a price.

- **A trigger written in advance fires.** The playbook's way in: a close above a level, a pullback to an average, a date before an event. **Built.**
- **Something happens and a look ends in a buy.** News that fits the thesis, a report, a day far outside the stock's normal. When the case is stronger and the playbook's buy is true today, a look on a watch proposes the buy. No trigger had to be written for it first. **Built**, Nov 19 to 23.
- **Nothing happened to the stock, and it still deserves the money.** The Portfolio Manager ranks it above something you hold, or above idle cash. **Built:** it may propose up to three trades a run.

All three end the same way: one card with its floor, sized by code, with one paragraph of reason, waiting for you.

### Where the running score lives

In the thesis, as the **opinion**. The **outlook**: what we expect of the stock from today's price, very bullish to very bearish, with why. **Conviction**: how sure we are the belief is right, low, medium or high. And at each look, the **verdict**: what that look concluded about the belief (stronger, unchanged, weaker or broken). Whether to buy, hold or sell today is a fourth thing, the call. Nothing is added up or re-scored each day, and a stock nobody had a reason to look at keeps what it had. A look rewrites the opinion only when its call changed, and a look that proposes a trade saves the opinion that supports it. **Built:** #1079, #1122, #1130.

---

## 3 · The desk

**One person can't watch every stock all day, re-read every case and hold their nerve at the stop. So the job is split by what each part does best.**

| Who | Its job | When |
|---|---|---|
| **You** | Set the account's rules. Approve every live trade. The only one who can lower a floor. | Whenever a card waits |
| **The analysts**: PEAD Specialist, Catalyst Event PM and Secular Compounder on the live account; Quality Leaders and Mergers and Index Events on paper | Each trades one style: its playbooks, its universe, its sizing, its own rules. Each owns its stocks: it keeps every stock's triggers right and answers every stock that needs a decision. | Morning runs at 10:00 on its run days; a trigger run within minutes when a trigger set to Send to Agent fires |
| **The Writer** | Researches one stock in depth and writes its thesis and the triggers its playbook calls for. | When a stock is new, or its case needs redoing |
| **After the buy** | Puts the playbook's holding triggers on the stock, fitted to its thesis. | Minutes after a buy or an add fills |
| **Market Reviewer** | Reads the market on the web, and writes the digest and a note on each stock its research touched. | 9:00 AM every market day |
| **Portfolio Manager** | Goes through every holding and every watch and asks one question: would we buy it today? May propose up to three trades across the analysts, send a stock to research, and ends with its write-up. What the account lacks is the monthly desk review's. It never changes a stock's thesis or triggers. | Thursday at 10:30 AM; a day the S&P moves 2% |
| **Portfolio Digest** | Your account's day: value, cash, every holding and its move, the day's trades, and the cards waiting for you with the reason each was proposed. It gives no view of its own on a waiting card. | 8 PM every market day |
| **Chat** | Talk to one analyst, or to the whole account: ask, start research, change triggers, trade at your word. | When you ask |
| **Code** | Checks every trigger every 5 minutes and at the 4:20 close pass, writes the chart numbers each morning, sizes every trade, matches orders to fills, and keeps the one set of account numbers everyone reads. | All day |

---

## 4 · How a decision is made

**Decide while calm. Look again when something changes.**

> **Is a trade decided in the moment, or set in advance as a trigger?** Both. The playbook sets the triggers in advance, while the research is fresh. When one fires, the analyst takes one look: what's new since, the news, and whether the case moved. Then it proposes, and you decide.
>
> **Is it a running score in your head, with many factors and some art?** Yes. That score is the case, and it's real. It's kept as the opinion, and it moves only when new evidence touches the case: a report, a note, a fired trigger's look. A price touching a level isn't evidence by itself.

Every decision has three layers. Each is written down, so the next look starts from what was decided instead of from a feeling.

1. **The case: the score in your head.** Why it goes up, what the market is missing, what event makes the market agree, what would prove us wrong, and how sure we are. It's built from evidence and moves only when new evidence touches it. Most of the art lives here: which setup this is, which number decides it, how to read the news. *Kept in the thesis: the company, the belief, the opinion, and the KPIs that would prove it wrong.* **Built.**
2. **The triggers: the playbook turned into conditions.** The stock's playbook says which triggers it gets. On a watch: a way in, a review, and a "Stop watching if" line. On a holding: a floor, a clock, and any trim or add. A watch never carries a sale, a profit check or a days-after-the-buy trigger: those come with the buy. There is no separate plan and no price target of our own; "target" means Wall Street's. The size comes from the floor and conviction. *Kept as the stock's triggers, priced by code from the chart.* **Built**, Nov 17 to 19; every watch with a playbook was rewritten under it.
3. **The moment: the price arrives.** A fired trigger wakes the stock's analyst for one look: what's new since the trigger was written, the news, and whether the case moved. **A buy** goes ahead unless something new stops it, because it was decided when the research was fresh. **A sell line** means the same for every analyst: when it fires, the default is to sell, unless something new about the business says hold. The analyst names what changed in the business, never how the price feels. *Buy:* **Built.** *Sale:* **waits for you** on the live account. Selling without your click was rejected Nov 16. Sell as the default decided Dec 2.

The art lives in the case and the opinion: when the Writer writes, at each review, and whenever a fact touches the case. A trigger decides when someone looks, never what they conclude.

### What a trigger does when it fires: its On fire

| On fire | What happens | Who may set it |
|---|---|---|
| **Send to Agent** | A trigger run on that stock, now. The analyst decides: propose the trade or a different one, change the triggers, or hold with a note. Its decision stands. | Any trigger. Decided Dec 1 (#1124). |
| **Auto** | The trade, with no agent deciding. The analyst writes up why a minute later. On the live account it still goes through your approval switch. | On a buy, add or trim, only you, on one stock. |
| **Flag for Review** | The stock comes up at its analyst's next morning run. | A review's only: a trade can't wait for the morning. |

### How a trigger fires: like an order

A trader's orders and alerts fire once: a buy-stop above a breakout, a stop-loss, a take-profit. A filled order is gone. The plan moves by writing the next level, not by hearing the old one again. Hindsight's triggers work the same way. **Built**, Nov 17 (#1005, #1006).

- **It fires when it becomes true.** One that is already true when it's written or changed counts, and fires at the next check.
- **After it fires, it fires again only after a close finds it false.** The 4:20 close pass, not any 5-minute check, so a stock sitting on its price fires once.
- **A trade it leads to uses it up.** It comes off when the trade fills. A filled trim or add also uses up the stock's own trim or add triggers behind it.
- **A buy or an add never fires on a stale price.** A sale or a review still does: skipping a stop is the worse failure.
- **Filings, reports, gaps and clocks need nothing extra.** Each is new when it happens.
- **No trigger has a wait.** Nothing is set per trigger or per type.

### One card per stock

A trade that waits for you is one card. A new trade on the stock replaces it, and the old card says what replaced it. Every run on the stock sees the card, with its reason, the trigger behind it and the price it was proposed at, and may leave it, withdraw it or replace it. A card waits the trading days you set (3 by default), to that day's close: until you answer, its analyst withdraws or replaces it, or its days run out, which emails you and is never a decline. Its trigger turning false doesn't take it down (Dec 5, expert review 1.13). A sale you decline doesn't go silent: while the price stays past the line, the analyst is asked again, and proposes the sale again or says why it holds. **Built**, Dec 1 (#1132, #1134, #1136). Open: whether the card shows the analyst's newest note, your call on the Task Tracker.

### What a trader sets, and when

| When | What's known | The triggers set | Today |
|---|---|---|---|
| **The watch is written** | Why to own it and what would prove it wrong; the report date; the chart: the pivot, the base low, the averages, the daily range; the Street | The playbook's watch triggers, priced from the chart: a way in (on a breakout, a close above the pivot on volume, no more than 5% past it), a "Stop watching if" line, and a review before the report. A pre-catalyst buy says its window. Nothing about selling, profit or days after the buy. | **Built.** The Writer's save writes them. A watch can't carry a trigger that needs a position: it is refused with the fix. |
| **With the buy** | The buy price, and the risk down to the floor | The floor: the analyst names it, or code prices the playbook's floor from the chart. At least one day's range under the buy, and no wider than the playbook allows: 8% on a breakout, 15% on a compounder. It goes on at the fill. | **Built** |
| **At the fill, and after every add** | The position | After the buy puts on the playbook's holding triggers, fitted to the thesis: a time check, the report decision, any trim or add. The watch's triggers come off. | **Built** |
| **While holding** | How it's working | Raise the floor as it works; add on strength; trim. Only you lower a floor. | **Built** |
| **At the sale** | Did the story break, or only the price? | Back to watch with a way back in, or let go. | **Built.** A sale back to watch keeps your triggers and takes off only what needs a position. |

### Three questions before any trade

| The question | Answered by | It sets | Today |
|---|---|---|---|
| **Is the case good?** | The thesis: conviction, and what would prove it wrong | How big. Low conviction risks half, medium three quarters, high the full amount. | **Built** |
| **Is now the time?** | The stock's triggers, from its playbook, and the event date | When | **Built** |
| **Is there room?** | The account (cash, the analyst's slots, the most in one stock) and the market (the S&P against its averages) | Whether to shrink it or skip it. Never a reason to buy. A cautious market halves new buys. | **Partly.** Nothing yet says when a buy adds to one big bet: Roadmap, "The book as one bet". |

The test for any trade: what we stand to make, weighted by how likely we're right, against what we stand to lose. The proposal says it in words, with a number only where the analyst can defend one.

---

## 5 · What a trader looks at

**Nobody reads every stock every day. A trader reads the alerts, scans a sorted list, and opens a few.**

A trading screen is a handful of short lists: positions, the watchlist, the day's movers, orders and alerts. Each row is a few numbers, sorted by one of them. Above the lists sit the market and the account. The trader reads top down: the market, the alerts, the top and bottom of each sorted list, then one stock in full.

Hindsight reads its stocks the same way, at three sizes. A quiet stock is one line. A stock in a situation is a row that carries one fixed set of extra fields. Any stock in full is one read by its ticker. An analyst's morning run reads its own book like this; the Portfolio Manager reads one table of every stock in the account. Above the stocks, every run reads the market's numbers; the morning run and the Portfolio Manager also read the account's money and the morning digest. **Partly:** built Nov 23 (#1092, #1094, #1098). The Market Reviewer, the chat and Discovery still read an older stock list (Task Tracker).

### Which stocks get attention: situations

A situation is why a stock is in front of its analyst now. There are three kinds, each with its own question. **A trigger written in advance fired:** does anything new stop it? **Something happened:** which line of the case does it touch? **It is time to look again:** is the case still true, and do the triggers still fit the price? Each situation has one short skill, with a part for a holding and a part for a watch: what to find out, what can follow, and what done looks like. What an analyst may do is said once, in its own instructions. The skill's text goes to the run that answers; every other reader gets its name. Situations are worked out when they're read, never stored. **Built**, Nov 19 (#1074).

| The situation | A trader's version | Who looks, and when |
|---|---|---|
| **A sale or trim trigger fired** | A stop alert went off | Its analyst, within minutes when the trigger is Send to Agent |
| **A buy trigger fired** | A buy alert went off | Its analyst, within minutes |
| **An add trigger fired** | A winner reached the level to press it | Its analyst, within minutes |
| **A report** | Earnings: what was expected before, what they said after | Its analyst, before and after the report |
| **A filing** | An 8-K landed: read the document, not its code | Its analyst, the day it lands |
| **News** | A headline that matters on one of your names | Its analyst, that day, when the note is high |
| **A review** | A calendar reminder, a big day, or a price worth a second look | Its analyst, at its next run, or at once when the trigger is Send to Agent |
| **The floor needs fixing** | A winner has run well past its stop | Its analyst, at its next run |
| **Just sold** | The look back after closing a trade | Its analyst, once, within two weeks |
| **Promoted to live** | A paper stock moved to the real account | Its analyst, once |

**Deliberately not situations.** A price close to a trigger: the trigger fires when it gets there. News that isn't high: it waits on the stock for its next look. A broker's rating change. A stock nobody has looked at for a while: its review clock covers that. A watch with no research yet: it goes to the Writer. Your own edits and answers: they stay in the stock's Activity, where every look reads them.

**The rule of thumb.** A situation should come up about as often as the decision it stands for. When one comes up far more often, something before it is wrong. In October and November most live sale cards expired unanswered while the same sale was asked again day after day. The daily asking stopped Nov 13, and one card per stock with no deadline replaced the rest on Dec 1.

**What only the Portfolio Manager notices** is not a mark on a stock, because no single stock shows it: one position has grown too big, several holdings are one bet, cash is idle while a watch is ready, the market is under its averages. Those come from the account and the market.

### Outlook, conviction, verdict and the call: four things, kept apart

A trader forms an opinion about a company and its stock, and the opinion is the reason to buy. Four things about it get mixed up, and Hindsight keeps each one separate. No rule forces them to move together: a broken belief usually means low conviction and, on a holding, a sale, and the instructions say so, but nothing enforces it.

| The thing | The question | Its values | When it changes | Today |
|---|---|---|---|---|
| **Outlook** | What do we expect of the stock from here? | Bullish, neutral or bearish, with a sentence of why | At a look that reviews the thesis. It can change with no company news: a big rally can turn bullish into neutral. | **Built.** Your own buy, hold or sell rating; the Writer sets it on every thesis (#1079). How every look uses it is an Expert Review question. |
| **Conviction** | How confident are we that the belief is right? | Low, medium or high, with a reason about the business | Only at a look whose verdict moved. Not how bullish we are, not how much upside is left, and not whether to buy today. High conviction in a neutral outlook is legitimate. | **Built** (#1079) |
| **Verdict** | What did this look conclude about the belief? | Stronger, unchanged, weaker or broken | Once per look. It is the analyst's judgment, and it names what it touched when there is something. A price fall with the belief intact is not "weaker". | **Partly.** One word per look (#1130). A verdict moved on price alone (MU, Nov 23) is an Expert Review question. |
| **The call** | What do we do with the money now? | Buy, add, hold, trim, sell, watch or pass | At any decision. It weighs the opinion with today's price, the size of the bet and what else the money could buy. Bullish and high can still be a hold, because the position is already big. | **Partly.** A card and a trigger change each leave an Activity line. A kept opinion leaves no mark (parked on the Task Tracker). |

**Price.** Price is never the reason to buy; the opinion is. Price does three jobs. It says how good a deal the opinion is today, so a fall with the belief intact makes a stock a better buy with no news at all. It times the buy for playbooks where timing is the edge. And it gets us out when we're wrong, which is the floor. A stock we watch is waiting for a price, for evidence or for room; one that is waiting for nothing is a buy, and no price has to be invented for it.

**News is evidence, with a first read and a ruling.** The Market Reviewer gives the first read: which way it pushes the thesis, and its weight. The weight decides how soon the stock's analyst looks, never how much the analyst may change its mind. The analyst, who knows the whole case, gives the ruling, which is the verdict.

| Weight | What it means | What it causes | From the book |
|---|---|---|---|
| **High** | It happened to this company and could change what we do today | The analyst looks that day | NVDA's CEO resigning, Nov 12 |
| **Medium** | It bears on the thesis; no decision today | It waits on the stock for its next look | IOT's insider selling |
| **Low** | Background on the company or its industry | Kept for the next full re-read and the Writer's refresh | CEG's power contracts, restated |

One note per event, however many outlets or mornings repeat it; a repeated headline is not repeated evidence. A report date is not a note. A read-across from another company is never high for the neighbour. **Built** (#1072).

### What a look reads from Activity

Activity is one list per stock: what happened, what we thought, what changed in the triggers, and what was done with money. Every agent reads the same cut of it, newest first, one sentence a line, from the last 45 days: the newest reviews, the medium and high Market Reviewer notes, your own notes, and your last decline when you wrote words on it. About ten lines at most, and no note twice. Trigger edits, fires and proposal steps with no words stay on the stock's Activity tab. A trigger you set says so on its own line: "Sell if below $804 · set by you Nov 12, was $850". One paragraph per trade: the run's note on the stock is the card's reason. **Built**, Nov 20 (#1083).

---

## 6 · The seven decisions

**There are seven decisions. Each has an owner, a moment, and a thing it leaves behind.**

| The decision | Owner | When | What it leaves | Today |
|---|---|---|---|---|
| **1 · Is it worth watching?** | Discovery, the Portfolio Manager or you, then the Writer | When you ask in chat, or the Portfolio Manager sends one | A watch, or a pass we remember | **Partly.** Discovery on a clock is built and off (Roadmap 13). |
| **2 · What do we believe?** | The Writer | When a stock is new, or its case is hit | The thesis | **Built** |
| **3 · Which triggers?** | The playbook says which, the Writer's save writes them, the analyst keeps them right, code sizes the trade | With the thesis; adjusted at every fire and review | An edit to the triggers, with its reason | **Built** |
| **4 · Carry it out** | Code fires it, the analyst takes one look, you approve | When the price arrives | One card, then a trade | **Built.** One card per stock, with no deadline (Dec 1). |
| **5 · Is it still true?** | The analyst | On its clock, around a report, on a filing, on a high note, on a big day | A note; maybe an edit, a card, or research | **Built** |
| **6 · How much of the account?** | The Portfolio Manager, and you | Thursday, and a 2% market day | Room for the next buy; a trim when one bet gets too big | **Partly.** "The book as one bet" is on the Roadmap. |
| **7 · Was it right?** | Code, plus one look by the analyst | After every sale; weekly | Watch it again or let it go; what works for each playbook | **Partly.** No agent reads the grades yet (Roadmap 12). |

A run leaves separate things: a **note** on the stock (the next run reads it first), an **edit** to its triggers, a **card** that goes to you and then becomes a trade, a card **withdrawn**, or **research** sent back to the Writer. The call (hold, buy, add, trim, sell) always comes out as one of those.

---

## 7 · What gets looked at, and when

**Look at what changed, not at everything again.**

> **Do you look at every stock every day as if it's new?** No. A trader looks at what changed since the last look, measured against what they wrote down. The case is the memory. Every look asks one question: **did anything happen that the case didn't expect?**
>
> Most stocks on most days need nothing, and for a quiet stock the right number of looks is zero. A full re-think happens only when the case is hit or its clock comes due. Code watches everything, so judgment goes only where something changed.

| What | How often | Who | Looking for | Leads to | Today |
|---|---|---|---|---|---|
| **The market** | Every market day before the open | Market Reviewer, 9:00 | The S&P against its averages, rates and volatility, which sectors lead, this week's dates, news on our names | How hard to press buys and adds. Whether a drop is the stock or the market. A high note starts a look. | **Built** |
| **The account** | Every market day after the close; its numbers on every run | Portfolio Digest, 8 PM; Portfolio Manager, Thursday 10:30; code | Too much in one bet, cash, free slots, cards waiting, who reports soon | Room for the next buy. A trim when one bet gets too big. | **Partly.** One bet: Roadmap. |
| **A holding's price** | Every 5 minutes in market hours, and the 4:20 close pass | Code | Its triggers and the rules it inherits from its analyst and the account: the floor, the trail (6% off the high since the buy, while still up 1%), any trim or add | A look by its analyst, then a card for you | **Built** |
| **A holding's case** | The account's rules today: every 30 days, within 5 days before a report, the day after it, on a material filing, a day up 8% or down 7%, a high note | Its analyst | Is the reason we bought still true? Do its triggers still fit the price? | Keep, raise the floor, redo the research, trim or sell | **Built** |
| **A watch's price** | Every 5 minutes | Code | Its triggers: the buy, and the "Stop watching if" line | A buy after one look, or the watch ends | **Built** |
| **A watch's case** | Its own review, before its report, when its catalyst lands, and the account's rules | Its analyst | Still worth waiting for? Did the window pass? | Keep, move its triggers, stop watching, or buy | **Built** |
| **New ideas** | When you ask in chat | Discovery, then the Writer | A stock that fits a style, with a setup on the chart and a catalyst with a date | A new watch with its playbook's triggers | **Partly.** Discovery's clock is built and off. |
| **Past trades** | After each sale; Sundays | Code, and one look | Did the story break or the price? What's working for each playbook? | Back on watch with new triggers, or let go | **Partly.** No agent reads the grades yet. |

---

## 8 · A stock's life

**From idea to sale: ten steps, each one a decision that's written down.**

| Step | What happens | The rule | Today |
|---|---|---|---|
| **1 · Find** | Discovery screens earnings, movers and the web for stocks that fit an analyst. Today you start it in chat; the Portfolio Manager can send a stock too. | It must fit the style and have a setup and a catalyst. A stock that fits no setup is not a trade today, however good the story. | **Partly.** The scheduled agent and its screens are built and off (Roadmap 13). |
| **2 · Research** | The Writer pulls five years of numbers, the earnings record, filings, insiders and the chart, writes the thesis and names the playbook it fits. | Name what would prove it wrong before anything else. If we can't say what the market is missing, conviction is medium at best. | **Built** |
| **3 · Triggers** | The playbook says which triggers: a way in, a review, a "Stop watching if" line. Code prices them from the chart. | Levels come from the chart, never a number typed from memory. | **Built** |
| **4 · Wait** | Code watches the level. The analyst looks on the clock and when the catalyst lands. | The "Stop watching if" line ends it when the setup fails or the window passes. The analyst can stop watching any time, saying why. Don't chase more than a few percent past the level. | **Built** |
| **5 · Buy** | The buy comes true, or was already true when it was written. A run checks the news and the room, and proposes the buy. You approve. | Only something new since the trigger was written can stop it. | **Built** |
| **6 · Hold** | Code watches the floor, the trail, the trims and the adds. The analyst re-checks on the clock and on news. | Ask "is the reason we bought still true?", never "how do I feel about the price?" The floor only ever rises. | **Built** |
| **7 · Add** | A winner moves on its own good news. The analyst presses it. | Add to a winner, never into the company's own weakness. An add risks half what a new buy would (a compounder's second half matches its first buy), and the floor comes up under the bigger position. | **Partly.** Whether an add needs the stock up from the buy is an Expert Review question. |
| **8 · Trim** | Take some off at the playbook's trim line, or when one bet gets too big for the account. | Trim where the setup says. Trim the account's biggest bet before it grows. | **Partly.** At a trim line: built. From the account view: the Portfolio Manager may propose one. |
| **9 · Sell** | The floor, the trail, or a broken case. | The trigger fires, the analyst looks once, you decide. When a sell line fires the default is to sell. Every sale says whether the story broke or only the price did. | **Waits for you.** On the live account you answer every sale. |
| **10 · Learn** | One look within two weeks. The trade is graded, and accuracy is scored weekly. | The story broke: let it go. Only the price broke and the story holds: it can be watched again, with new triggers. | **Partly.** No agent reads the grades yet (Roadmap 12). |

---

## 9 · How a fact becomes a decision

**Every fact is sorted by what it should cause, measured against the case's own words.**

Code collects the numbers: prices, chart numbers, report dates and results, filings. The model reads the news and judges one thing: does this fact touch why we own or watch the stock? Anything with the same answer every time never goes through a model.

| On a stock we… | The fact | Should cause | Today |
|---|---|---|---|
| Hold | Hits one of the things that would prove it wrong | A run on the stock that day | **Built.** A high note starts a look that day through your news rule. The Market Reviewer reads each thesis's KPIs and what would prove it wrong. |
| Watch | Its catalyst lands, or news makes the buy case now | A run on the stock that day | **Built** (as above) |
| Either | Weakens the case, or is a serious risk the case doesn't name | The next run answers it | **Built** |
| Either | Relevant, but leaves the case as it was | Read on the next look | **Built** |
| Either | Explained by the market, old news, or a report (the report rules cover it) | Nothing written | **Built** |
| Hold | A report lands | A run around it, whether it's a beat or a miss | **Built** |

**A fact still counts a month later only if it becomes part of the case.** When a fact changes the case, the stock goes back to the Writer, who keeps, crosses out or adds each KPI and says why. Nothing is lost silently. **Partly:** the Writer's refresh replaces the KPI list whole; keeping or striking each one by number is on the Task Tracker.

---

## 10 · Where it stands

**What shipped, what is being built, and what was decided against.**

The Hindsight Roadmap holds the initiatives, with the full record of what shipped. The Hindsight Task Tracker holds everything else. This is the short version.

### Shipped, October to Dec 2

- One set of portfolio numbers on every screen and for every agent; the market researched every morning; every run shows what its model was sent.
- **Plans are dead** (Nov 16): a stock has triggers and nothing else.
- **Playbooks write the triggers, and triggers work like orders** (Nov 17); every watch with a playbook rewritten under it (Nov 19).
- **The agent framework** (Nov 18 to 19): every agent is one instructions file, its context, its tools, a message and a schedule; situations became short skills; real runs replayed and graded.
- **A look no price asked for** (Nov 19 to 23): a high note and a big day start a look, and a look on a watch can end in a buy.
- **The opinion** (Nov 20): outlook, conviction and verdict.
- **The Portfolio Manager** (Nov 20 to 23): one table of every stock, a run on a 2% market day, new watches, fewer triggers.
- **The thesis rebuilt** around the opinion and its KPIs (Nov 23 to 30).
- **The agent standard**, Send to Agent means the analyst decides, **one card per stock** with no deadline, and the Activity tab (Dec 1).
- The compounder playbook through the Expert Review, and the old research summary dropped (Dec 2).

### Now

- **The Expert Review.** Each playbook, rule, skill, tool and agent's instructions checked against how traders in that style work, and scored before it merges. The compounder merged Dec 2; the pullback playbook (#1142) is scored and waits for your merge.
- **Fires and proposals, one model.** Merged Dec 1. Rule 6, the card shows the analyst's newest note, is your call.
- **The "only when" rules.** Nine left for your keep or delete (Task Tracker).

### Next

- **Discovery on a clock** (13). Built and switched off; when to launch it is your call.
- **The book as one bet.** See when several holdings are one trade, before a buy adds to it.
- **After the trade** (12). A monthly look-back, then playbook edits you approve. The nightly replay and the weekly look-back are designed on the Task Tracker.

### An idea

- The morning run becomes one run per stock. It would replace morning runs on Mon, Wed and Fri, which you settled.

### Decided against

- **A Send to Agent sale that opens its card even when the analyst holds.** Added Nov 23 (#1095), removed Dec 1 (#1124). A line that must always reach you is an Auto-sell.
- **Hard rules on the outlook and on a broken belief** (Nov 20). A buy needing a bullish outlook, a broken belief forcing a sale or low conviction: they are guidance in the instructions, not code.
- **A protective sale that goes through at the 4:20 close unless you declined it** (Nov 16). A sale waits for your answer.
- **A wait on every trigger, edited one by one** (Nov 17). Triggers work like orders instead.

---

## 11 · Settled

**Decided, and staying as it is.**

- **Code never takes a decision away from an agent.** No "only when": a hard stop is your setting or what is impossible. Decided Dec 1.
- **Buys wait for you** on the live account. A missed buy costs nothing. On paper, approval is off by default so the analysts can practise.
- **Sales wait for you too.** Nothing sells on the live account without your answer; a protective sale going through at the 4:20 close was rejected Nov 16. An Auto-sell still goes through your approval switch.
- **Send to Agent means the analyst decides.** Decided Dec 1.
- **One card per stock, with no deadline.** A new trade replaces the waiting one; every run sees it and may leave, withdraw or replace it. Decided Dec 1.
- **A sell line means the same for every analyst.** When it fires, the default is to sell. A style that needs room sets its lines wider. Decided Dec 2.
- **There is no plan and no price target of our own.** A stock has triggers, written from its playbook. "Target" means Wall Street's. Decided Nov 16.
- **The playbook decides a stock's triggers:** how it's watched, when it's looked at, when we stop watching it, and what a holding carries.
- **Only you lower a floor.** An agent that thinks the line is wrong names its level in a note.
- **No agent picks a size.** Code sizes every buy by its risk to the floor and conviction. Only your chat can name an amount.
- **A cautious market halves new buys and never refuses one.**
- **Morning runs on each analyst's run days: Mon, Wed and Fri.** Triggers, the report rules and the news rule carry the fast path.
- **No live news feed.** The Market Reviewer reads the market each morning. During the day a price move catches what matters, and the run it wakes reads the news itself.
- **A trigger works like an order.** It fires when it becomes true and again only after a close finds it false. A trade it leads to uses it up, and no trigger has a wait. Decided Nov 17.
- **A watch carries only watch triggers.** Sale, profit and days-after-the-buy triggers come with the buy. Decided Nov 17.

---

*The owner's page replaced the Trader Structure Review and the Nov 10 Market & Portfolio Intelligence design. It was the first planning page; the Roadmap and the Task Tracker grew out of it. On Dec 2 it was rewritten from those two and the code, and this document, until then the May vision, became the same text.*
