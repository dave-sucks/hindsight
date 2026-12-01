# Discovery

> The one reference for the Discovery agent: how it works and why, what it is given, where its stocks come from, how they reach the Writer, what it reads from the Portfolio Manager, the insider and noteworthy-trades source, and how to turn it on. Version 1, 2026-11-25. It is built and **off for every analyst**.

## 1. In one minute

Discovery finds stocks an analyst doesn't cover yet that fit one of its playbooks **at a moment that playbook can act on**, and hands the few best to the Writer. It never writes a trigger and never buys.

Version 1 is set up for the **PEAD Specialist**:
- **It needs it most.** A post-earnings stock is only buyable for about three days. In reporting season about 20 liquid stocks a week have a real reaction day. That's a daily job nobody keeps up with by hand.
- **The data is all in the app.** The earnings calendar (Finnhub) and finished daily bars (Alpaca) are the whole signal.

The Catalyst Event PM is next: its source, the companies' own 8-Ks, is built in, and its calendar now reads its buy window (§3.3).

**When:** market days at 5:00 PM ET, after the close, once the day's reaction days have finished.
**How many:** at most three a run, and never more than the analyst's free slots.
**Cost:** about $1 for a run that sends three; $5–6 a week in season, $1–2 out of it (§9).

**How to turn it on:** the **Discovery** switch in the analyst's Settings (§7). Nothing else is needed: the schedule line is on, and every analyst's switch starts off.

**One warning about the edge.** Discovery's job is to find this analyst's best candidates. Whether post-earnings drift earns its slot is the scorecard's question.
- **The research is split.** Martineau (2022) finds the drift gone in large caps since 2006. Brandt et al. (2008) find the market's reaction predicts the drift better than the EPS surprise. So the screen ranks by the reaction.
- **The four peak weeks of the last season** (Oct 26 – Nov 23) don't show an edge either. Passes with an opening gap had a median of −2.5% ten trading days after the entry day, and 53% touched the playbook's floor, while the S&P fell 2–6% over the same stretches.

## 2. How professionals find these stocks, and what the app can do

| Style | Where the names come from | Cadence, in → out | What makes the timing right | The app today |
|---|---|---|---|---|
| **Post-earnings drift** | The earnings calendar and the market's answer. Desks run an after-the-close scan of the day's reporters (Kullamägi's episodic pivot; O'Neil and Minervini's "power earnings gap"); quant shops rank by surprise (SUE) and by the 3-day reaction (EAR). They read the release for the guidance and look for one-time items. | Daily in season: hundreds of reporters, a few dozen pass the numbers, 1–3 traded a week | The first full trading day after the report closes up, in the top half of its range, on heavy volume. Entry on days 2–3. A second chance 1–6 weeks later, at the first pullback to a rising average | **Can:** calendar, bars, the release through web search. **Cannot:** estimate revisions, transcripts, options-implied moves |
| **Dated catalysts** | Sponsors' 8-Ks announcing PDUFA dates; the FDA's advisory-committee calendar; trackers (BioPharmCatalyst, RTTNews); ClinicalTrials.gov dates | Weekly: a rolling 90-day calendar of 30–60 events, a handful traded a quarter | The run-up: buy 6–8 weeks before, sell 1–2 weeks before. Small single-asset names: label expansions only | **Can:** PDUFA dates from the 8-Ks (`get_catalyst_calendar`). **Nearly:** advisory committees and readouts. **Cannot:** approval odds |
| **Long-term compounders** | Quality screens (ROIC, margins, cash conversion), lists of leaders (relative strength near the 52-week high), what patient investors own (13F) | Monthly: a bench of a few hundred, 1–3 new a quarter | A leader resting on its 50-day in a market dip; a breakout after a good report | **Nearly:** quality numbers one stock at a time. **Cannot:** a ranked quality list (a data job not built), notable investors (§6) |

**Why the PEAD Specialist, and not the other two:**
- **Catalyst Event PM:** its source is primary and short. 46 companies announced PDUFA dates on EDGAR in 12 weeks, and most of its watches already came from that list. A weekly look covers it.
- **Secular Compounder:** it needs one or two names a month, and the source that would make its Discovery good, a ranked quality list, doesn't exist yet.

## 3. The agent as built

### 3.1 Its five parts

| Part | What | Where |
|---|---|---|
| Instructions | The analyst (strategy, rules, free slots); Discovery's own text (§3.2); the analyst's playbooks in full: each one's window and what confirms it, as the Writer reads them | `lib/agent/engine/agents/discovery.ts`, `discovery.md` |
| Context | Its book (the `get_theses` read); the market numbers; **What the account needs** from the Portfolio Manager's newest write-up in the analyst's book, of the last 7 days, dated (§5) | `lib/agent/context/` (`the_book`, `market_numbers`, `manager_writeup`) |
| Tools | `run_screen` (its lists); `get_catalyst_calendar` (dated FDA decisions; refused for an analyst with no pre-catalyst playbook); `get_stock_data` (the stock in full, our history with it, whether it's in the fence); `get_earnings_data` (beat history, next report); `web_search` (the company's release); `dispatch_thesis_research` (the send) | `lib/agent/tools/` |
| Message | The schedule's kickoff: "Find this analyst's next stocks." | `lib/agent/engine/schedule.ts` |
| When | Market days, 5:00 PM ET (`0 17 * * 1-5`), one run per analyst **whose Discovery switch is on** | `SCHEDULE`; the switch is `AgentConfig.discoveryEnabled`, read by `targetsFor` in `lib/inngest/functions/agent-scheduler.ts` |

**Limits, all as tool refusals:**
- At most 3 sends a run (`SENDS_A_RUN`), and never more than the analyst's free slots (`withSendLimit`, `lib/agent/discovery/run.ts`). On the drift playbook a sent stock's buy is true the evening it is written, so each send becomes a buy proposal at the next open.
- At most 30 steps, and 770 seconds.

**Removed:**
- **The movers:** in the May runs, they led every analyst to the same few AI stocks.
- **The raw earnings calendar fact:** about 1,500 rows a week in season, and the screen reads it anyway.

**Why 5:00 PM.** A reaction can only be judged from a finished trading day.
- **The 18 Nov dry run** ran mid-day on TGT's report day. Its screen saw no reaction at all.
- **A 9:00 AM Tuesday/Thursday run** sees Thursday and Friday reactions 4–5 days late, outside the window.

At 5 PM the reaction day is done. The Writer works in the evening, and the playbook's buy fires at the next morning's first check: day 2, the entry the analyst's own text asks for. That timing also keeps it clear of the 9:00 AM Market Reviewer and the 10:00 AM morning runs.

### 3.2 Its instructions (`discovery.md`, in full)

```markdown
## Your job
You find the analyst's next stocks: ones it doesn't hold or watch, that fit one of its playbooks now, at a moment that playbook can act on. You hand the few best to the Writer, who researches each one, names its playbook and writes its triggers. You don't write triggers and you don't buy. Sending nothing is a normal day.

## Where stocks come from
A good desk works from its own lists, not from what everyone is talking about. The analyst's playbooks say what kind of moment it trades, and each kind of moment shows up first in one place: a company's report and the market's answer to it, a date a company has announced, a leader resting on its average. Start from the lists built for this analyst's playbooks. A list tells you where to look; it is never the reason to buy.

Timing is most of the job. Each playbook has a window, and a stock outside it is not this analyst's trade today, however good the business. Judge the market's answer from a finished trading day, never from the middle of one: a move at ten in the morning can be gone by the close.

## Choosing the few
Most names on a list don't deserve the Writer's time. For each one you might send, look at it the way the Writer will: the business and its numbers, the chart, the news, and our own history with it. Ask what buyers did (did they hold the move, on heavy volume?), whether the numbers are what they look like (a one-time gain, a tax benefit, an estimate so small that any result is a beat), and whether the stock fits the analyst's size and sectors. Spend your searches on the names you are about to send, reading the company's own release: the guidance is often the whole case, and the data doesn't carry it.

Send the strongest, not the most. Rank by how clearly the stock shows its playbook's signal today, then by how much of its window is left. A stock this analyst passed on or let go needs something new since then, such as a new report or a different chart; say what changed. When the Portfolio Manager says the account has too much of one industry, a name from it has to be clearly better than the best one from elsewhere, and a kind of stock it says the account lacks is worth a closer look when one fits a playbook.

## The brief
The Writer starts from your brief, so give it what you found and what you couldn't settle:
- the playbook the stock fits, and where it is in its window;
- the line of numbers that put it in front of you;
- what the company's release said, with the link: the results, the guidance, anything that looks one-time;
- what you could not confirm, so the Writer checks it first;
- that the idea came from your lists, not from the owner.

## Your write-up
End with a short write-up and no tool call: each stock you sent, its playbook and why, a line each; the best you didn't send and why; and what you needed that the lists couldn't show you.

You run unattended; no one will answer.
```

**Against the 30-line draft it replaced:**
- **Kept:** the job; "a list is never the reason to buy"; skip what's covered; a sold stock can come back with what's different; the brief's playbook, numbers and source; never loosen a rule to fill a slot; none is a normal result; the write-up.
- **Cut:** the numbered steps and every tool name and number. Those are the tools' descriptions and refusals now.
- **Added:**
  - **Judge from a finished trading day:** the TGT dry run, and Everpure, which the Writer passed for "0.48× volume" measured at 10 AM on a day that finished at 2.8×.
  - **Check whether the numbers are what they look like:** TGT's tariff refund, a +1,213% surprise on a preferred share.
  - **Rank, and use the account's needs as a tiebreak.**
  - **Say what you couldn't confirm.**
  - **"Not from the owner":** the dry run wrote "author: the owner", and the Writer weighs the owner's ideas differently.

### 3.3 Its lists

**`run_screen` PEAD**, rebuilt (`lib/discovery/screens.ts`, `screenPead`):
- **The pool:** the calendar's real beats only, before any bar is fetched: EPS ≥ 5% over an estimate of at least $0.02, revenue not missed. Biggest companies first (expected revenue is the calendar's only size), one row a company, common stock only.
- **The reaction:** read from the **finished reaction day**: up 3% or more on 2× the 20-day volume, closing in the top half of its range, and still above that day's middle. A report before the open is answered that day; one after the close, the next session. A report whose reaction day hasn't finished is listed with "look again after the close", not passed.
- **The window:** the drift entry is days 1–3 after the reaction, counted in trading sessions; at most 10% past the reaction day's high.
- **Tradeable:** a price of $5 or more and $5M a day traded.
- **The fence:** the analyst's sectors and size, checked on the survivors with one company profile each. A ticker with no company profile (a preferred share, a fund) is out.
- **On each row:** our history with the stock.
- **Ranked by** the reaction against the S&P that day, times the volume (the EAR idea), not by surprise.

**`run_screen` MA_PULLBACK, scope "reported"** (`screenSecondChance`), the second chance: a stock whose reaction passed 1–6 weeks ago, now back within 3% of a rising 20- or 50-day on light volume, still above the reaction day's low and beating the S&P over 3 months.

**`run_screen` EPISODIC_PIVOT** keeps its opening-gap definition (≥ 8% on ≥ 3×). It now also has the $5 and $5M floors and the fence.

**`get_catalyst_calendar`**, for the Catalyst analyst (roadmap 13.2):
- For names it doesn't cover, the default is now the **buy window, 21–70 days before the event**, where the pre-catalyst buy can fire. Inside 21 days the watch would end the day it was written.
- Events are kept inside the analyst's size band and sectors; those outside are named.
- An analyst with no pre-catalyst playbook is refused with where its stocks come from. AGIO, a label expansion, was sent to the drift analyst on Nov 16 and landed with no playbook.
- Its own stocks still read 0–70 days.

### 3.4 One agent, every analyst

Discovery is one agent with one text (`discovery.md`). What differs between analysts comes from the analyst, not from a copy of Discovery:
- **One run is about one analyst.** At 5:00 PM the scheduler starts one run for each analyst whose Discovery switch is on.
- **Its instructions open with the analyst's strategy text** (the Brief tab, which every agent working for that analyst reads first), then Discovery's text, then the analyst's playbooks in full: which moments to look for and how long each window lasts.
- **Its tools act for that analyst:** its sectors and size band, skipping what it already holds or watches, never more sends than its free slots. The catalyst list refuses an analyst with no pre-catalyst playbook.

**How to make one analyst search differently:** add a paragraph to its strategy text, "How I find my stocks: …". No strategy text has one today; Discovery infers the method from the playbooks, which works but is less precise. It costs no code and is edited on the Brief tab.

**Why not a Discovery per analyst.** Instruction text chosen per analyst, or a shared rule copied into one agent, drifts: a fix to "judge from a finished day" would reach one copy and not the others (`docs/PRINCIPLES.md`). With the method in one file and the strategy on the analyst, a fix reaches every analyst at once.

**The limit:** every analyst gets the same tool list. The catalyst list's refusal for an analyst without the playbook is a patch for that, not a real per-analyst choice.

**A custom agent** (your own instructions, an optional analyst, the tools you pick) would be a separate product feature. It is worth building for agents that aren't Discovery-shaped, such as a weekly insider-buying scan or one sector's watch, not for Discovery itself.

## 4. The handoff to the Writer

The brief is one text field, so what it must carry is in Discovery's text (§3.2) and the dispatch field's description. The Writer names the playbook; its save writes the playbook's watch triggers, priced by code from the chart.

**Two real stocks through the handoff.**
- **KEYS** (written for the drift analyst on Nov 19 at 9:17 PM ET, before any trading day had answered):
  - The reaction day, Nov 20, opened +0.2% and closed −7.1% on 2.3× volume, which is a beat the market sold.
  - It rose 10.8% the next session and was bought.
  - The playbook's buy is "above the gap day's middle", and there was no 3% opening gap, so the buy was never priced from the report.
  - The new screen lists it as not finished on the evening of Nov 19 and rejects it on Nov 20. On Finnhub's estimate ($3.44) the beat was 4.99%, under the bar anyway.
- **AAON** (sent 8 days after its report): the Writer named the episodic pivot, a buy above $86, though the stock sat on its rising 50-day at $78. The Writer's own rule calls that a pullback. The brief must name the playbook and where the stock is in its window. The second-chance screen sends exactly this kind of stock, on MA_PULLBACK.

**What Discovery needs from the playbook fix (not this work's).** The PEAD playbook prices its buy and its Stop watching from the newest 3%+ opening gap on the chart (`{gapDayMid}`, `{gapDayLow}`, `lib/agent/knowledge/playbooks.ts`):
- **No opening gap, no buy.** 18 of the 84 strong reaction days in the four peak weeks had no 3% opening gap (TGT, BLDR, LHX, ELAN, ZETA…). On those the watch lands with no buy and no Stop watching: a watch that sits until its weekly review.
- **A later gap replaces the report's.** A market-wide gap after the report (ZTS, Nov 5–6) prices from the wrong day.

What Discovery needs is those keys priced from **the reaction day of the latest report**: its middle for the buy, its low for Stop watching. Another session owns the playbooks' buy rules.

If Discovery is switched on before that lands, it still works for the ~79% of reactions that gapped 3%+ at the open. The other ~21% arrive as watches with no buy until the Writer or a later run prices them, which costs a Writer run and the trade.

## 5. What the Portfolio Manager wants (roadmap 13.3)

- **The read.** Discovery is given `manager_writeup`: the same fact the evening summary reads, with a loader for an analyst. It is the **What the account needs** section of the Portfolio Manager's newest write-up in the analyst's book, of the last 7 days, under a heading with its date.
- **Why not "today's only".** The Portfolio Manager runs Tuesday and Thursday and Discovery every market day. "Today's only" would leave Discovery without it three days in five, and what an account lacks changes over weeks.
- **The write-up's edit.** One sentence in `portfolio-manager.md`: the section is now "the kind of stock to look for and why (a sector the account lacks, a kind of business, something you saw today), and what there is too much of. Name kinds of stock, not a list to buy; … a stock you would have sent to research yourself goes here by name, with why."
- **How Discovery weighs it.** Its text treats it as a tiebreak and a reason to look closer, never a buy list. A stock it says there is too much of has to beat the best from elsewhere.

## 6. Insider and noteworthy trades (document only; not built)

From the 2026-11-24 research.

### 6.1 Seeing them

| Kind | What is filed, how late | Source | Cost | In the app |
|---|---|---|---|---|
| **Company insiders** (Form 4) | Officer, director or 10% owner of that company: role, code, shares, price, date; 2 business days | Finnhub `/stock/insider-transactions` (held; works on mid-caps), EDGAR Form 4 XML for the role and the 10b5-1 box (free) | $0 | Yes |
| **Activists** (13D) | Crossing 5% with intent, the purpose in Item 4; 5 business days | EDGAR (free) | $0 | Later |
| **Members of Congress** (STOCK Act) | A value range, not an amount; 30–45 days late | Quiver (~$208–250/month commercial), Unusual Whales (~$150–375/month); prices from their marketing pages, licence terms unread | **unverified** | Only with a vendor |
| **Famous fund managers** (13F) | Quarter-end holdings, 45 days late; no shorts, no timing | A vendor; Finnhub's 13F endpoints refuse our plan | — | Not worth it |
| **A private person or celebrity** | **Nothing is filed**, unless they are an insider of that company or cross 5% | — | — | **Cannot be shown** |

**Recommendation, the cheapest honest first version:** an **Insiders** section on the stock page.
- It lists open-market purchases (code P) by officers and directors in the last 90 days, with role, dollars, date and whether it was a planned (10b5-1) trade.
- Grants, option exercises, tax withholding and gifts are left out, and so are 10% owners that are funds.
- A line on top says whether the stock passes the test in §6.2.
- Data: Finnhub plus EDGAR, both already used, no new cost.
- Congress and famous names wait until you want to pay for a vendor. Even then, they'd show as "disclosed 30–45 days later", never as news.

### 6.2 Using them

**The test, in one sentence:** a stock is flagged when, within 30 days, three or more of its officers or directors buy shares on the open market for $1M or more together, or its CEO or CFO buys $1M or more and adds at least 10% to their stake. 10% owners, planned trades and stocks under $5 don't count.

Market-wide this flagged 32 stocks in 90 days (2.5 a week, 24 of them over $2B). On the book, it flagged 2 (MP, ACN).

**Where a flagged stock enters:**
1. **A Discovery candidate:** a list `run_screen` could return for the analysts whose playbooks use it (Insider Cluster, Compounder accumulation), with the one sentence of who, role, dollars and date. It is a reason to research, never a buy.
2. **A held or watched stock:** a one-line fact on the stock that agents already read. Not a situation and not a run.
3. **The `insiders` trigger measure:** keep it, and have it read the same test (role and dollars). Today it counts any purchaser in the window, funds included, so "Review if insiders buy" would mean the same as the flag.

**A Congress or famous-name trade** can be at most evidence on a stock already being researched: dated, its delay stated. It is never a reason to buy, and never a trigger. The evidence after a 45-day delay shows no average edge.

**For the bug tracker:** the chat's `get_insider_activity` counts every "acquired" Form 4 row as buying (`lib/agent/tools/get-insider-activity.ts`, the `A` code read as `BUY`). Grants and option exercises read as insider buying. Not fixed here.

## 7. Turning it on: the checklist

**Before:**
1. Merge, in order:
   - the screen and the switch;
   - the agent;
   - the Portfolio Manager's write-up edit.

   The migration (one column, `AgentConfig.discoveryEnabled`, default off) applies on the production deploy.
2. Decide on the playbook fix (§4). Recommended first; see question 1.
3. Keep approval on: for PEAD, every send becomes a buy proposal at the next open.

**Turning it on:** Analysts → PEAD Specialist → Settings → **Discovery** → on. The next market day at 5:00 PM ET it runs. Turning the switch off stops it from the next day.

**What to read in each of the first three runs** (Runs → the DISCOVERY run, and the Writer runs it started):
- **The lists:** pool size, passes and rejections. Did a plainly good stock get rejected, or junk pass?
- **Each brief:** the playbook and where it is in the window, the numbers, the release and its link, what's unconfirmed, and that the idea is from the lists.
- **Each Writer result:** the playbook named, whether a buy was written, the floor, and whether it passed for a reason the screen row already showed (a wasted run).
- **The next morning:** whether the buy fired at the first check, and whether the proposal reached you.
- **The cost:** on the run page.

**Switch it off if:**
- the Writer passes on more than half the sends in two runs, for reasons the row already showed;
- a send lands with no buy written (the §4 gap);
- a send falls outside the analyst's size or sectors;
- the analyst's watch count passes 25;
- a run costs more than $3.

**The second analyst (Catalyst Event PM):** add a sentence on how it finds stocks to its strategy text if you like, then turn its switch on. Same schedule, same text. Expect a send on about 1 run in 5. Read its first runs for single-asset first approvals and falling charts.

## 8. What it depends on that isn't Discovery's

- **The PEAD playbook's buy pricing** from the reaction day (§4). Owned by the playbook session.
- **Finnhub's earnings calendar.** It answers only about four weeks back (measured), which is enough for the screens. A company profile per survivor uses the shared Finnhub key, after the close.
- **Alpaca daily bars (SIP):** one call per name, up to 80 a screen.
- **The Writer, After the buy, the trigger check and the approval switch**, as they are.
- **The Portfolio Manager's runs (Tue/Thu)**, for What the account needs. Without one in 7 days, Discovery runs without it.

## 9. Open questions for you

1. **Fix the playbook's buy first?** Recommendation: yes. A fifth of real reactions otherwise land with no buy.
2. **Approval on for discovered stocks' buys?** Recommendation: keep it on through the January season.
3. **The PEAD Specialist's strategy text says skip stocks that "already gapped 10%+"**, but its episodic-pivot playbook wants 8%+ gaps, and the strongest names last season gapped more (VRT +16.5%, NET +17.4%, APP +28.7%). Recommendation: change that sentence to "already run 10% past the reaction day's high", which is what the screen measures.
4. **Stop hand-adding watches before a report** (NTNX, ADI, WDAY…) once Discovery runs? Recommendation: yes. It finds the same stocks the evening after they report, with the market's answer in hand.
5. **The insider list for Discovery (§6.2) and the stock page's Insiders section:** build next? Recommendation: the stock page section first (free data, you see it), then the Discovery list.
6. **A "How I find my stocks" paragraph in each analyst's strategy text (§3.4)?** Recommendation: yes, for the PEAD Specialist before its switch goes on; for the others when theirs does.

## 10. Measurements

**What was measured:**
- Finnhub's earnings calendar, Oct 26 – Nov 23 (4,351 rows; the endpoint serves nothing earlier).
- Alpaca SIP daily bars for the 3,169 reporting stocks.
- EDGAR full-text search for PDUFA dates, Aug 31 – Nov 23.
- The database (read-only): every thesis and Writer run for the three live analysts, both Nov 18 Discovery dry runs, and token counts by run type over 14 days.

**What wasn't:**
- Outcomes beyond 10 sessions.
- The compounder and pre-report sources.
- Sonnet's price, assumed at list.

### Sources, per week

| Source | Measured yield | Five real names | False positives |
|---|---|---|---|
| Reaction day after a beat (PEAD) | 84 liquid strong reaction days in 4 peak weeks (~21 a week); 66 had a 3%+ opening gap, 18 didn't; the tail week of Nov 16: 1 | VRT, NET, ABNB, REGN, BLDR | One-time items (TGT's tariff refund), a reaction that fades on day 2 (Everpure), a tiny estimate, an up day for the whole market |
| Second chance (MA_PULLBACK after a report) | 2, 26, 10 a week over the three weeks after the peak (inflated by the mid-November market dip) | FTV, GEHC, PNR, REGN, AAON | A broken stock drifting to a flat average; a market-wide dip |
| Episodic pivot on a report | 25 of the 63 liquid gap passes in 4 weeks | APP, ABNB, CROX, VRT, AAON | Already extended |
| PDUFA dates (8-K) | 46 companies in 12 weeks; 26 filings in the week of Nov 2 alone (earnings releases restate them) | CORT, PRAX, MLTX, APMD, CGEM | Single-asset first approvals; falling charts (MLYS) |
| Watching into a report | not measured | — | Watches with no buy |
| News gaps outside earnings | not measured | — | Every analyst chasing the same names |
| Estimate revisions | no data on any plan we hold | — | — |
| Insider buying (§6) | 32 stocks in 90 days market-wide by the test | MP, ACN, INTC, TSN, CGON | Fund buys, planned trades, insiders buying before further falls |

### Cost

| Run | Model | Tokens (measured) | Cost |
|---|---|---|---|
| Discovery | GPT-5.4 | 97–134k in (65–100k cached), 1.5k out (the Nov 18 dry runs) | $0.10–0.20 |
| Writer | Sonnet 4.6 | 108k in (48k cached), 5k out (average of 58 runs) | ~$0.27 |
| A buy's trigger run | GPT-5.4 | 91k in (69k cached), 0.5k out | ~$0.08 |

A run that sends three costs about $1.05. A peak week is 5 runs, $5–6; an off-season week $1–2.

### The dry runs of v1

See §11.
