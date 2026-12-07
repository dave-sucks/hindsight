# Market Reviewer

**The market, researched fresh every morning.** At 9:00 every weekday, after most pre-market earnings reports and before the open, one call to the model researches the market on the web and writes the market digest, plus a note on each held or watched stock its research touched.

It never trades and never changes a stock's triggers. You read the digest, and every agent that decides on stocks is given the same text, in its [Market and portfolio block](portfolio-digest.md#the-portfolio-snapshot), stamped with when it was written. Its notes go on the stocks they name, where you and their analysts read them.

```facts
Model: gpt-5.4
Starts: Weekdays · 9:00 AM ET
Steps: 1 call
Tools: OpenAI's web search
Saves: the market digest, and notes on stocks
```

## What it's given

<!-- asset: context market_reviewer -->

One request, with three things in it:
- its instructions;
- one first message: the date line, then its context: the [market numbers](#the-market-numbers) and the portfolio snapshot, the one set of numbers about the account every reader gets (its value, cash, day and since the start, each holding with its price, value, share of the account and moves, the day's fills and the proposals waiting, `lib/portfolio/snapshot.ts`), under "Market and portfolio"; the book, and what each case rests on: every stock held, then every stock watched, once each, with its analyst, its belief's first sentence and its KPIs (a holding's whole; a watch's without a closing sentence that says only when it is read), so it reads news against what a case hinges on and not one sentence of it; a watch's row says how it moved on its price's last session ("PANW · +10.1% on Mon, Nov 30"; a flat one "0.0%"), from the same live quote the portfolio's holdings are priced from (`lib/market-data/live-quote.ts`, Alpaca only): at 9:00 that is the last close against the one before, so a move before the open is not in it, and a watch with no price from the last session says none (`the_cases`, `lib/agent/book.ts`; no buy prices: those are the traders' business); your stocks this week, for the whole account: each held or watched stock that reported in the last 5 days with its numbers, and each serious or material filing on them in the last 7 days (`this_week`, `lib/agent/context/this-week.ts`, the list each analyst's morning run gets for its own stocks); the headlines on our stocks since the last close: each held or watched stock's company headlines since the prior session's close (1:00 PM on a half day), up to 3 each, newest first, with the outlet and the time; one line counts the stocks with none, and one names those whose news couldn't be read (an error, a reply that isn't a list, or no reply within 30 seconds for the whole read), so a failed read never looks like a quiet night (`headlines`, `lib/agent/context/headlines.ts`, from Finnhub's company news, never cached across runs, about 40 calls a morning on the plan we hold). On Dec 4, 2026, 28 of 40 stocks had news, about 7,500 characters, most of it articles that only mention the stock: it picks which to search; the sectors and industries against the S&P, the funds board (`industries`, `lib/agent/context/industries.ts`, from `lib/market-data/funds-board.ts`, expert review 1.14-10): each sector's SPDR fund and each industry fund in the [GICS table](../architecture.md), 31 funds, ranked by its 3-month return minus the S&P's from the 6:30 chart snapshot, each named by its GICS sector or industry and followed by the stocks we hold or watch in it (a stock under its sector's fund and its industry's); a stock not classified yet is named apart (review 1.9d measured group strength: the strongest fifth beat the average stock over 1 to 3 months, and reversed at sharp turns). About 2,000 characters; and its own last notes and digest (`reviewer_last`): its notes of the last 5 days (each in a line: the day, the stocks, the impact and effect, the first sentence) and its own last digest, so it says what changed and doesn't repeat itself. A note has no book, so a paper and a live book of the same owner are shown the same notes;
- OpenAI's own web search. The model searches as many times as it needs inside that one call, the way ChatGPT does; the app runs no tools and makes no second call. Its instructions spend its searches on the whole market: the story traders are talking about, world news that moves markets (rates and the Fed, trade, a war, an election), a move across an industry, a stock that just became interesting, anything that could turn the whole market up or down. The market numbers are the index, sector and earnings numbers to use, so it searches for what moved them, not for the numbers. The news on our stocks is already in its first message (the week's reports and filings, each stock's headlines since the last close), so it spends no search looking for it; a headline that could change what we do with a stock today is worth one search, to read what was said and link it in the note.

## The market numbers

The market's numbers, written by code, with no view: the same text opens every agent's Market and portfolio block, and `get_market_context` reports the same numbers, from the same function. With made-up prices, it reads:

```
- S&P 500 (SPY) $600.00 −0.50% · Nasdaq 100 (QQQ) $500.00 −0.99%, at Wednesday's close, Nov 11.
- Market risk-on: SPY $603.00 is 2.2% over its 50-day ($590.00) and 7.7% over its 200-day ($560.00), as of Tuesday's close, Nov 10. That word says where the S&P sits against its 50-day and 200-day averages, and it changes weeks after the market turns: whether the market has turned is in the lines below.
- The S&P since its low: …
- Sectors on the day, best to worst: XLU Utilities +1.20%, XLE Energy +0.80%, … XLK Information Technology −1.40%.
- Sector funds above their 50-day average: …
- VIXY, a fund of VIX futures (not the VIX itself): +3.09% on the day.
- Our stocks reporting in the next 14 days: MU (held) Tue, Nov 17 after the close.
```

On a real day, Tuesday Dec 1, the regime and the two lines on the market's turn read:

```
- Market cautious: SPY $739.05 is 2.2% under its 50-day ($755.94) and 0.7% over its 200-day ($733.89), as of Tuesday's close, Dec 1. That word says where the S&P sits against its 50-day and 200-day averages, and it changes weeks after the market turns: whether the market has turned is in the lines below.
- The S&P since its low: its lowest close in 20 sessions was $689.81 on Fri, Nov 20, and it is up 7.1% in 6 sessions since. Best day since: +4.7% on Mon, Nov 23, on 1.5× its 20-day average volume. Tue, Dec 1 was its first close above its 20-day average ($736.48) since Wed, Oct 28. It is 5.4% under its 52-week high ($781.62).
- Sector funds above their 50-day average: 9 of 11 (Energy and Information Technology under), as of Tuesday's close, Dec 1.
```

- **Prices:** the app's one price: live in the session, the close outside it, and how old a price is when it isn't current.
- **The regime:** SPY against its 50- and 200-day averages, from the 6:30 snapshot, so as of the last close. The line says how far SPY is from each average, and in plain words what the word measures and that it turns weeks after the market does, so every agent reads that once on the line and no agent's instructions restate it (`REGIME_WORDS`, `lib/market-data/market-numbers.ts`, expert review 5.8). It sizes nothing: whether a weak market makes a buy half is the run's call (g-sizing-ways). It gives no advice: which setups work in which market is in each agent's instructions and playbooks.
- **The S&P since its low:** from SPY's last 60 dated closes in the 6:30 snapshot. When the last close is the lowest of the last 20 sessions, the day's move and volume against its 20-day average. Otherwise how far it is up since that low and in how many sessions, its best day since and that day's volume, then whether it is over or under its 20-day average and since when. Then how far it is from its 52-week high.
- **The sectors' names** are GICS's, from the one table (`lib/universe/gics.ts`), the same words as the funds board and each stock's own place.
- **Breadth:** how many of the 11 sector funds closed over their 50-day average, from their own 6:30 snapshots, naming the fewer side. The book's own stocks are not counted: what we hold is not the market.
- **Sectors over 3 months:** the 11 sector funds ranked by their 3-month return against the S&P's, in points, from the same snapshots. O'Neil and Minervini buy the leader of a leading group; this is the cheap fact for which groups lead. It is a fact to weigh, never a rule: over 1 to 3 months the strongest fifth of groups has beaten the average stock, and at a turn it reverses (expert review 1.9d). A stock's own data measures it against its own group's fund, named with its group (SMH for a chip maker, IGV for software, KRE for a regional bank; its sector's fund where no finer one tracks it, `gicsFundFor`), and says that fund's 3-month number beside it (expert review 1.14-9).
- **VIXY** is a fund of VIX futures, reported by its day's move. No plan we hold serves the VIX index.
- **Reports:** the held and watched stocks on the earnings calendar's next 14 days, the same call the trigger check makes. A calendar that can't be read says so, never "none".
- About 1,300 characters on the live book; the report line grows with the stocks reporting. Anything that can't be read is named in its line, never left out.

The market digest every other agent reads is the digest as it wrote it without its links: each `[words](link)` reads as the words. The links stay on the saved digest and on the home page's card.

## What it writes

Its reply is one JSON object with two parts: the digest and its notes (OpenAI's Structured Outputs, in the same call as the searches).

The digest is saved as it wrote it: about 2,000 characters, the links not counted, in three sections. First **the market**, most of the digest: what moved it, what changed since its last digest, and what traders are watching today. Then **our stocks**: the news that matters to the stocks we hold and watch, or to their industries, or a sentence saying nothing did. Then **upcoming events**, a short list of dates. Nothing in code checks the length; the prompt sets it.

- Every number comes from the portfolio it was given or a page it found in this run.
- Facts come first, then what it makes of them, so a reader can tell the two apart.
- It reads the market from the numbers it is given: how far the S&P has come off its low and on what volume, whether it has closed back over its 20-day average, how many sector funds are over their 50-day, and which sectors and industries lead over 3 months.
- Each fact's link sits right after that fact and goes to the page it came from: never a paragraph's links gathered at its end, never one page for several stories.
- Upcoming events is a short list: the economic calendar's dates for the next two weeks (Fed decisions, CPI, PPI, PCE, the jobs report), one line each with its link. It carries over the dates in its last digest that are still ahead and searches the calendar only past its last one, so its searches go to the market.
- When nothing important changed, it says so instead of forcing a call.
- A proposal waiting for your approval is your call: it says nothing for or against one, its timing or its size, in the digest or a note. News on that stock is still news.

A reply cut off at its limit, a reply that isn't the digest and its notes, or a call that fails saves nothing; the run is marked failed and says why.

## Its notes

A note is evidence for the stock's analyst: the Market Reviewer gives the first read, and the analyst, who knows the whole thesis, decides what it means. A note is written when something happened to a company we hold or watch; most days have few or none, and nothing caps how many. It is one note per event, however many outlets carry it. A story it noted in the last 5 days gets a new note only when something new happened, and the note opens with what. A date that is coming is not a note. One note names several stocks only when the event happened to each. Nothing in code stops a repeat: it is shown what it wrote, and decides. Each note carries:
- the stocks it names, only from the ones it was given;
- its text: what happened and when, with its source, and which line of the thesis it bears on;
- its **impact**, which says how soon the analyst should look and never how far it should change its mind. High is kept for something new, because a high note can bring the analyst to the stock that morning: something happened at the company since the last digest that could change what we do today (new guidance, a deal, a leadership change, a regulator's or a court's action, a filing). A broker's view or a preview of something coming is medium at most: nothing has happened at the company yet. Medium when it bears on the thesis and changes no decision today; low for background on the company or its industry. A report's results are medium at most, because the stock's report trigger already brings its analyst that day;
- its **effect**: its first read of which way the news pushes the thesis, stronger, weaker or neutral. The analyst may rule otherwise.

Each note is saved once, as a shared note to the stocks it names (`SharedNote`, see [Theses](../concepts/theses.md)), with its run and its two fields:
- **High** starts a look only through a trigger: "Review if the Market Reviewer writes a high note on it". You save it for every stock (Settings → Triggers, the News tab), with On fire set to Send to Agent, and an analyst can put the same trigger on one of its stocks. With one in place, the trigger check runs as soon as the notes are saved, and each stock a high note names gets one [trigger run](trigger-runs.md) with the news [skill](../concepts/situations.md), handed the note as what woke it. Without one, a high note starts no run. No note is pinned.
- **Every note,** high, medium or low, is a line in each stock's Activity, and the newest 3 of medium or high impact are in the list every look at the stock reads; a low note is on the Activity tab only. A medium or low note starts nothing.

In each stock's Activity the note is one line, "News by the Market Reviewer", with the conviction chip's flame only on a high-impact note, and its effect said on the thesis on the line under it: "Thesis stronger", "Thesis weaker", or "Thesis unchanged" for a neutral note (`verdictWord`, `components/agent/sheets/thesis-timeline-utils.ts`). A run reads the same line with the words ("· high impact · weaker"). The line carries that stock's price when the note was saved (kept per stock in `SharedNote.prices`; at 9:00 that is the last close). The paragraph under it is the model's own text, its sources drawn as the citation pill. A note that fails to save never costs the digest.

## When it runs

At 9:00 AM ET every weekday the market trades, once for each book being traded: an account and environment (paper or live) with an enabled analyst trading in it or a stock held in it. Each is listed in Runs as **Market Reviewer**.

The digest is on the home page, on the digest card's **Market** tab (the card opens on whichever digest was written last), and its run is in Runs. The notes its run wrote are listed under it, on the card and under **Agent notes** in its dialog: one row per note, its stocks' chips (each opens the stock) and its signal, high first.

Its run page is read only: your first message, then one line with the searches it made and the tokens the call used (in and out), then the digest, then each note under a title ("Note on NVDA, AMD · high · weaker · flagged for review"). **Context** shows the request exactly as it was sent: the instructions, the first message (the market numbers its own section), and its one tool; the reply's shape is in the raw request.

## Why

**The market line is a fact, not advice.** The line used to end in advice: "breakouts fail most here" when cautious, "new buys only for event trades and mean-reversion" when risk-off. In the 42 morning runs from Nov 16 to Dec 2, every run quoted the market word in its own words and none quoted a point from the digest: the one line is what the agents act on. Advice in a fact reads as a rule, and the agents repeated it as one ("the rules explicitly say breakouts usually fail here"). An expert reads the numbers and decides, so the line gives the numbers (how far SPY is from each average), and the judgment stays in each agent's instructions and playbooks.

**Two lines for the turn.** A trader looking for the bottom of a fall reads how the index has traded since its low (how far it has come back, on what volume, whether it has got back over its 20-day average) and how broad the move is. On Nov 20 three of the 11 sector funds were over their 50-day average; on Dec 1 nine were, while the regime still said cautious. The regime word alone can't show that. Breadth counts the sector funds, not the book's own stocks: a book that is half one bet says how the book is doing, not the market.

**The whole market first; our news from the wire.** Each of our stocks has an analyst who follows it; what no analyst reads is the market they all trade in, and that is what a trader needs from the morning note (the owner, Dec 4: a market-level summary, as a real trader needs each day). The news on our stocks used to be found by luck: 3 to 5 searches a morning for about 40 stocks, most of them spent on yesterday's recap and the Fed calendar. Of 54 big stock days in the book from Nov 12 to Dec 3, 8 got a note: HPE fell 16% on Nov 24 after its report, ADI 17% the same morning, and ZS rose 18% on a deal on Nov 23, with nothing written on any of them. A desk's morning note starts from the overnight wire filtered to the book (who reported, who filed, the headlines) and then explains it; nobody finds earnings by chance. So it is given the week's reports and filings and the night's headlines, and its searches go to the market.

**High means something happened.** Since Nov 24 all six high notes were on NVDA, and three were not new events: a repeat, a broker's view before a hearing, and the hearing's date. Each woke NVDA's look through the high-note trigger, and none changed anything. A news desk flags a must-read only for a new fact; previews and opinions are background. Fewer empty wakes keep the owner's trigger worth having.

**The market read from the turn.** From Nov 24 to Dec 1 it called the rally a relief rally five mornings running, leaning on the one-word market line, while the S&P was up 7.1% off its Nov 20 low, closed back over its 20-day on Dec 1, and 9 of 11 sectors were over their 50-day. O'Neil and Minervini read a turn from the index and how many groups join it, never from a 50-day test alone.

**The digest without its links.** Links were 31% of the digest's characters and no agent can open one. The saved digest keeps them for you.

**The morning run without the 8 PM digest.** The morning run already gets the portfolio snapshot, written fresh for its request, and the digest it was sent was the evening's view of the same account, a day old. The chat still gets it.

## Decisions

- **Dec 6, 2026 (expert review F1-37).** Its instructions open with its job, the desk's morning read, and lose the frame: "the Market Intelligence Analyst for an autonomous stock trading system", "Do not make trades" (it has no trade tool) and the fixed "My interpretation is" that every digest carried five times into every run that read it. Its notes land on a stock's Activity, so it now reads how a note is written (`how-you-write.md`), and none of the rules for a run that decides.

- **Dec 4, 2026 (change 5.8-5, the owner's call).** The digest covers the whole market first: its searches go to the market (big news traders are talking about, world news, industry moves, a stock that just became interesting), and the news on our stocks comes from the headlines it is given. Three sections, about 2,000 characters: the market, then news that matters to our stocks, then the dates coming up (it was six sections, 3,200 to 3,900 characters a day). How it marks a note high or medium is unchanged.

- **Dec 4, 2026 (gap g-industry-leaders, with the Portfolio Manager's review 5.7).** It reads the industries leading the market, the 10 strongest by 3-month move against the S&P with our stocks in each, the same fact the Portfolio Manager reads.
- **Dec 5, 2026 (expert review 1.14-10).** You said yes: Nasdaq's industry ranking (121 groups, some of 6 stocks, its own old names) is replaced by the funds board, the 11 sector SPDRs and the industry funds over 3 months against the S&P with our stocks under each, named in GICS's words. The market numbers call the sectors by their GICS names.

- **Dec 4, 2026 (expert review 5.8).** It is told which of our stocks reported or filed this week, for the whole account, and sees each stock's headlines since the last close; its searches went to our stocks first (reversed the same day by change 5.8-5) and the coming dates carry over from its last digest; a high note means something new happened at the company; and it reads the market from the numbers it is given, not the one-word market line. Not built: a second read of the news at midday (gap g-news-midday) waits until a month on these facts shows news the price rules didn't catch.

- **Dec 6, 2026 (expert review F1-32).** It reads each holding's KPIs whole and each watch's without the closing sentence on when it is read ("Read at each quarterly report."): the week's reports are their own fact, and a strategist knows the positions cold and the watchlist in brief. Code takes off only a last sentence that opens with "Read" and says nothing but the timing. One that carries a reading, a reason or a date (a semicolon or brackets, "since", "judged", "so", "expected", a month, a year) is sent as written: "Read on March 15, 2027.", "Read at each report, judged from the first quarter of 2027, since …". So is a KPI that says when it is read another way. On the Dec 6 book that is 2,828 characters of 41,582 for 34 watches (82 of 123 KPI lines cut); a deeper cut needs KPIs written shorter, which is the Writer's, not this list's.
- **Dec 4, 2026 (expert review 2.5).** It reads one list of the book, the cases: each stock held then watched, once, with its analyst, its belief's first sentence and its KPIs, with no buy lines. The separate book list is gone.
- **Dec 3, 2026 (gap g-group-strength).** The market numbers rank the 11 sector funds over 3 months against the S&P as well as on the day, and a stock's chart data adds its sector fund's 3-month strength against the S&P. No industry rank across the market: that comes only if scoring shows agents use these.
- **Dec 3, 2026 (expert review 2.3).** You said yes to all five changes: the market line states the numbers and the size, with no advice; the S&P since its low; the sector funds over their 50-day average (SPY's volume and the 11 sector funds join the 6:30 snapshot for them); the market digest without its links, for every agent that reads it; and the morning run no longer reads the 8 PM portfolio digest. You also said yes to a risk-off market halving a buy as a cautious one does (expert review 4.1, built in its own change); the market line's size sentence came from the same function. Since Dec 4 (g-sizing-ways) the market sizes nothing in code and the line carries no size: whether a weak market makes a buy half is the run's call.

## Technical details

`lib/inngest/functions/market-reviewer.ts` (the 9:00 job and the books it runs for), `lib/agent/market-reviewer/run.ts` (its run's arguments, `reviewerArgs`: the account as its subject and the stocks its notes may name, `reviewTickers`; its last notes and digest, `reviewerLastOutput`; the reply's shape; how its reply reads on the run page, `reviewThread`; its own save, `keepReview`: the `MarketDigest` row, one per book per day, then each note through `writeSharedNote`; and `REVIEWER_RUN`, how the agent runner runs it: OpenAI's Responses API with its `web_search` tool and the reply's JSON schema, a 20,000-token budget, 600 seconds), its record `MARKET_REVIEWER` in `lib/agent/engine/agents/market-reviewer.ts` (its model, its context list and the reply's schema; `DIGEST_CHARS` is the digest's length) and its instructions, one document, `market-reviewer.md`, the same on every run. Its context is read for the account by one loader per fact (`lib/agent/context/`: the market numbers, the portfolio, the cases, the week's reports and filings on the whole account, `this-week.ts`, the headlines since the last close, `headlines.ts`, and its last notes and digest; the account's stocks are `accountTickersOf`, `rows.ts`), and the agent engine (`buildAgentRequest`, `lib/agent/engine/build.ts`) builds its request and names each part for the run's Context panel, `lib/agent/shared-notes.ts` (how a note reads on a stock). The market numbers: `lib/market-data/load-market-numbers.ts` (one quotes call, the 6:30 snapshot rows of SPY and the 11 sector funds, the earnings calendar against the book) and `lib/market-data/market-numbers.ts` (the numbers and their text; `sinceLowOf` and `breadthOf` for the two lines on the market's turn), `lib/agent/regime.ts` (the regime and its line), and `withoutLinks` in `lib/agent/portfolio-block.ts` (the digest as other agents read it). The agent runner (`runAgentAsRun`, `lib/agent/engine/run.ts`) opens the run, makes the call through the AI SDK, and keeps the request (`lib/agent/run-requests.ts`), the thread, the token use and the status.
