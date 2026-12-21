# Episodic pivot

**A neglected stock that gaps up 8% or more, on heavy volume, on news that changes next year's numbers, bought above the gap day's high and sold under its low.** It is a trade of weeks: a third comes off once the gap has worked for a week, and a buy that hasn't moved in five trading days has most likely failed. The rules below are the code's; the rest of this page is why they are what they are, the dated decisions, and what is still open.

## The rules

Built from the code (`lib/agent/knowledge/setups.ts`, `playbook-templates.ts`); don't edit it here.

Buy above the gap day's high, at most 5% past it, sell under its low, take a third off after a week; held for weeks. A real news gap on heavy volume starts a move of months, because big funds need weeks to buy in.

**What qualifies:**

- Not up 30% or more in the 3 months before the news
- A gap of 8% or more at the open, on at least 3× normal volume
- News that changes next year's numbers: a report with sales up 15% or more from a year earlier and guidance raised, an approval, or a contract large against sales; never an offer to buy the company

**How to read it:**

- It trades above the gap day's high within 10 trading days, without a close under the gap day's low
- A breakaway earnings gap fills within a month less than 30% of the time: the gap filling is the gap failing

**Its rules:**

- Buys half the analyst's trade size: the playbook is still proving itself here
- Adds nothing: the gap is bought once
- Its next report is a new event: it goes through only when up at least its risk; otherwise it is sold before it
- Once the third comes off, the floor moves up to the buy
- A broken floor sells at the floor, a market flush included
- After a sale, it is watched again only on a new gap of its own

**Triggers on a watch:**

- Review if gapped up 8% or more and on 3× normal volume or more. The run reads the news and writes the triggers below.
- Buy if above {gapDayHigh} and below {gapDayHighChase}. The gap day's high, and at most 5% past it.
- Review every 7 days. The first Review moves the levels to the finished gap day. Two weeks with no buy and the gap has become a base: the run writes the stock on another of the analyst's playbooks that fits, or lets it go.
- Stop watching if below {gapDayLow} · only on the close. The gap day's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The gap day's low, at least a normal day's move (1 ATR) under the buy.
- Review if below {gapDayMid} · only on the close. The gap day's middle, on the holding.

**Triggers at the fill:**

- Review 5 trading days after the buy. A gap buy not above the buy by now has failed more often than not: the run decides whether to sell before the floor.
- Trim 33% if 5 trading days after the buy and up 1% from what we paid. A third off once the gap has worked for 5 trading days; then the floor moves up to the buy.

## Why

**Who belongs.** Pradeep Bonde's episodic pivot is three things: a stock nobody was watching, a surprise that changes what the business will earn, and volume that says institutions are moving. So the playbook asks for three facts. The stock is not up 30% or more in the 3 months before the news. It gaps 8% or more at the open on at least 3× normal volume. And the news changes next year's numbers: a report with sales up 15% or more from a year earlier and guidance raised, an approval, or a contract large against sales. An offer to buy the company is never one, since that stock pins to the offer price. Of these, only the neglect line showed up in the market data: from Sep 2025 to Dec 2026, gaps that had already run 30% in 3 months lost a median 12.7% a buy, against 8.4% for the rest. The news is the agent's judgment, read on the day of the gap.

**One buy, above the gap day's high.** Kristjan Kullamägi buys the opening-range high on the gap day or the gap day's high in the days after, never a fill of the gap. The gap day's high is the market's own line: the stock clears it once the day's sellers are done. More than 5% past it, the floor under the gap day is too far away, so the buy stays quiet until the price comes back into range. On the whole market, buying a day-2 hold or the gap day's close did no better than the high, and the high kept us out of gaps that failed at once. The two gaps T3 asked about, META in 2023 and CRDO in 2025, didn't rest above the gap: both closed under the gap day's low within five days and rose later from new bases. That is the base breakout's buy, not a second gap entry.

**What it expects.** +25% from the buy within 30 trading days, wrong under the gap day's low. A real gap works early: the buys that made +25% before their floor took a median 14 trading days, and three in four took under 27. The stock's row shows it in numbers at the buy; nothing trades on it.

**Selling.** The floor is the gap day's low, at least 1 ATR under the buy, written with the buy. Five trading days in, a Review brings the run back. Buys above their buy by then reached +25% before the floor 49% of the time, and buys under it 12%, with 79% of those hitting the floor first. Above the buy, a third comes off, and the run moves the floor up to the buy. Kullamägi sells a third to half into strength on day 3 to 5 and moves the stop to break-even, because most gaps fail and this turns the failures into scratches. On the whole market, with Tech Leaders' sale behind it, that moved the median gap buy from −7% to 0% at the same average. A close under the gap day's middle on a holding sends it to the agent.

**The watch.** The first weekly Review moves the levels to the finished gap day. Two weeks with no buy and the gap has become a base with a tighter floor: the run writes the stock on another of the analyst's playbooks that fits (the base breakout or the momentum flag where the analyst has them), or lets it go. On a drift seat that has neither, a gap that has rested two weeks has spent its news: it goes, or comes back on the pullback when it returns to a rising average. The chart's gap line only reaches back 10 trading days. A close under the gap day's low ends the watch.

**The whole market, Sep 2, 2025 to Dec 1, 2026** (S&P +14.6%, `docs/plans/market-replay/2025-09-02_2026-12-01_EPISODIC_PIVOT.md`). On its own triggers the playbook bought 591 times: 465 sold at the floor (−13.1% on average), 126 still held (+31.3%), and all picks averaged −3.6% with a median of −9.3%. As the account and Tech Leaders run it, 724 buys averaged −0.5%. No buy, floor, sale or filter we tested beat zero by more than noise. The checkable rules carry no edge by themselves; any edge is the agent's reading of the news.

**A crash day and a rally day.** On Nov 5, 2026 (S&P −4.4%), of 32 gap buys held, the floor sold 5, the trim fired on 1 and the 5-day Review on 2. Of 23 gap watches, 10 stopped watching and none was bought. On Nov 23 (S&P +4.7%), of 18 held the floor sold 1, and of 2 watches 1 was bought.

## Decisions

- **Dec 21, 2026 (Expert Review ER-243, the owner's yes, training).** The buy carries its own limit, "and below 5% past it", as the breakout's and the flag's do. The words called a buy past 5% a chase and the trigger still fired there: ORCL's fired on Dec 17 at $120.01, 8.8% past its $110.29. The sentence left the words, since the trigger says it. An agent may still propose a buy past the limit by its own call.
- **Dec 9, 2026 (the playbook reviews, the owner's yes: words and triggers say the same thing).** "Buys half until 20 of our own gap buys beat the market" is now "Buys half: the playbook is still proving itself here". No agent is sent a count of our own gap buys, so the words promised a check nothing could make; when it is full size again is your call.
- **Dec 9, 2026 (expert review 1.16, your yes: the playbooks' words).** Every playbook's "What it is" opens with its plan, how it is bought, how it is sold and how long it is held, then one sentence on why it works; its rules keep only size, adds, reports, how the floor moves and after a sale. Where a buy after a report sits is now the first words of Post-earnings drift and Episodic pivot. The sentence on a % move from yesterday's close left their rules: the trigger tool's reply still gives such a buy its line today and tomorrow.
- **Dec 4, 2026 (g-sizing-ways, the owner's yes).** A buy is the analyst's trade size, full or half, no longer sized by risk. The half for a playbook still proving itself is now this playbook's first rule, "Buys half until 20 of our own gap buys beat the market", which the run reads and follows, in place of the code's × 0.5 on the risk.
- **Dec 3, 2026 (expert review 1.7).**
  - **What a buy expects:** +25% from the buy in about 30 trading days, wrong under the gap day's low. A playbook's expectation can now be a gain from the buy in percent as well as a chart level.
  - **The buy:** one buy, above the gap day's high. The day-2 clause left its reason.
  - **Taking profit:** a third comes off, sent to the agent, once the stock is up 1% or more on the buy five trading days in. Its reason says the floor moves up to the buy. The 1% is the smallest move the % measure takes, the same gate as the account's give-back.
  - **The 5-day review:** it now says what it is for: a gap with no follow-through has failed.
  - **The weekly review:** it says that two weeks with no buy means a base. It is on the watch only; a holding has nothing to re-price.
  - **The middle of the gap day:** the watch's look at a close under it is gone. It is a failure sign the run weighs at its reviews, and the holding keeps its own look at the middle.
  - **Who belongs:** three lines replace five. "Ideally 10× volume" made no difference, and the universe already handles liquidity.
  - **Half the risk (the owner's call).** A gap buy risks half the usual amount, the way a bet into an all-or-nothing event does, until 20 of our own gap buys show they beat the market. Then the owner restores it or deletes the playbook. A desk sizes a setup with no measured edge as a starter, and on the whole market this one's checkable rules made nothing. The buy's sizing line says "× 0.5 for a gap buy, until 20 of our own beat the market".
  - **Confirmation and failure:** the words now match the triggers. "Volume fades on day 2" went because day-2 volume is always lower than the gap day's.
  - **The weekly review's way out (gap g-ep-two-week-look):** it names no playbook. It says "another of the analyst's playbooks that fits, or let it go", since PEAD Specialist has neither the base breakout nor the momentum flag.

## Open questions

- **The edge is the news** (gap g-ep-edge). The rules alone lost on the whole market. Whether the agent's reading of the news adds the edge is what our own gap buys, scored against the case set, will show; after 20 of them, the owner decides on full size or no playbook.
- **PEAD Specialist's sale** (gap g-pead-giveback). It has no sale rules of its own, so its gap buys inherit the account's 6% give-back. That fired on days 1 to 3 on CELH, FSLR 2022, SMCI and HIMS, the playbook's best cases.
- **No add** (gap g-leader-add). A gap that works has no add of its own yet.
