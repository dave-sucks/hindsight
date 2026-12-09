# Drift after earnings

**A report the market took hard and higher, on heavy volume, bought in the days after when the stock trades above the report day's high.** It is a trade of about 60 trading days, to the next report, with the floor at the report day's low. The rules below are the code's; the rest of this page is why they are what they are, the dated decisions, and what is still open.

## The rules

Built from the code (`lib/agent/knowledge/setups.ts`, `playbook-templates.ts`); don't edit it here.

Buy when the stock trades above the high of a strong report day, in the 3 trading days after it, sell under that day's low, and hold to the next report with no trim; held for weeks. The market takes weeks to price a big surprise, so a report it bought hard on heavy volume keeps drifting, and the bigger that day's move, the further it drifts.

**What qualifies:**

- Reported 1 to 3 trading days ago: the buy is made in those days, and past them the playbook no longer applies
- An EPS surprise of 5% or more and a revenue beat; guidance raised
- The report day (the first session that traded the news) closed above the close before the report, beat the S&P that day, and traded at least 2× the 20-day average volume. Judge it only once that day has closed
- Not already 10% or more past the report day's middle
- Never a beat the market sold: a beat that gaps down is a fade signal, not a buy

**How to read it:**

- The surprise and the guidance confirmed from the release or the transcript
- A 20% report day is the best of it, not too late
- A buy more than 10% past the report day's middle is a chase
- A beat with flat or vague guidance is a weak drift
- Estimates revised up in the last four weeks, with Wall Street's average target well above the price, back a bullish outlook
- Estimates not revised up in the 1–10 days after the report is a drift that isn't coming

**Its rules:**

- Sized at the analyst's trade size, full or half, the analyst's call on each buy
- Adds nothing: the drift is bought once and held to the next report
- Goes through the next report only when up at least its risk; otherwise it is sold before it
- After a report, a gap down on heavy volume that closes near the day's low sells, beat or miss: that is how a drift reverses
- The floor stays at the report day's low until new structure forms above it
- A broken floor sells at the floor, a market flush included
- After a sale, it is let go until its next report

**Triggers on a watch:**

- Buy if above {reportDayHigh} and within 3 trading days after the report's first trading day. The report kept going: above the report day's high.
- Review every 7 days. The first one after day 3 re-writes the stock on the pullback playbook or lets it go.
- Stop watching if below {reportDayLow} · only on the close. The report day's low.

**Triggers with the buy:**

- Sell if below {sellPrice}. The report day's low, at least a normal day's move (1 ATR) under the buy.

**Triggers at the fill:**

- Review every 7 days. The watch's clock, kept on the holding.

## Why

**What the drift is now.** Bernard and Thomas found stocks keep moving the way a surprise pushed them for about 60 trading days, up to the next report. Chan, Jegadeesh and Lakonishok found the surprise, the price's reaction and estimate revisions each predict the next six to twelve months. Since about 2005 the drift from the surprise alone has faded in large stocks (Martineau 2022); what is left follows the price's reaction (Brandt and others 2008). So the playbook's edge is the size of the market's reaction on heavy volume, and the beat is a test, not the ranking.

**The whole market, 2023 to Dec 3, 2026.** 22,356 report days on US stocks over $2B that trade $20M a day; 4,420 passed the test (a 5%+ beat, a report day that closed up, beat the S&P and traded 2× its volume), and 3,905 were bought above the report day's middle on days 1–3. Today's listings only, so stocks that later delisted are missing.

| What | Result |
|---|---|
| Best move in 60 trading days | median +12.4% (a quarter under +5.6%, a quarter over +23.1%) |
| Before the floor, in 60 days | +10%: 39% · twice the risk: 34% · the floor first: 58% |
| Held 60 days or to the day before the next report | +2.1% a buy on average, +0.27 times the risk |
| By the report day's move | up 0–5%: +0.18 · 5–10%: +0.19 · 10–20%: +0.36 · 20%+: +0.55 times the risk |
| A beat the market sold (closed down on 2× volume) | +0.16 times the risk |
| Price test passed, beat under 5% | +0.14 times the risk |
| By year | 2023 +0.51 · 2024 +0.39 · 2025 +0.22 · 2026 −0.09 times the risk |

**Who belongs.** The test is the market's verdict on the report: the report day (the first session that traded it: the report's date when it came before the open, the next session when it came after the close) closed up, beat the S&P and traded twice its volume, judged once it has closed. The bigger that day's move, the stronger the drift: a 20% day is the best of the setup, not too late. Seven stocks were put on the drift in the fall of 2026; four failed its own test (FIVE, report day −1.3%; KEYS, −7.1% against the S&P's −3.6%; AIR; JBL), all named drift before their report day closed. FIVE was bought at $248.05 and sold at $219.94. Each stock's row now says its last report and how its report day traded.

**Buying.** Above the report day's high, on days 1–3, not more than 10% past the report day's middle. The numbers are the report day's, gap or no gap: a third of the stocks that pass opened up less than 3%, and a later market-wide jump is not the report (on Nov 23, 2026 the S&P opened +5% and KEYS +8.6%). Waiting 1, 3 or 5 days, or chasing less, made no difference on the whole market.

**The high or the middle (1.16-2, Dec 9, 2026).** The replay engine on the whole market, Sep 1 to Dec 7, 2026: every listed stock over $300M with a report on Nasdaq's calendar, a 5%+ EPS beat and a report day that passed the test, the playbook's own floor, run alone.

| Buy | Trades | Win rate | Average | Worst |
|---|---|---|---|---|
| Above the report day's middle (before) | 304 | 36% | −0.04% | −20.7% |
| Above the report day's high (now) | 202 | 40% | −0.05% | −23.4% |

The high works as a filter: the 98 buys the middle made and the high never did averaged −3.6% and won 16%. But on the 206 stocks both bought, the high paid a median 1.2% more and made −0.25% a buy against +1.65%. The two cancel: the same result per buy on a third fewer buys. As PEAD Specialist runs it (its 20% give-back, its 8% widest stop) the same: 304 buys at −0.12% before, 202 at −0.15% now. In this fall the drift itself made nothing either way, as 2026's −0.09 times the risk above already said.

**The floor and the size.** The report day's low, or 8% under the buy when that is higher, at least one day's range under the buy (Kullamägi and Bonde stop at the low of the earnings day; O'Neil's 7–8%). It decides when we sell; the buy is the analyst's trade size, full or half (Dec 4, g-sizing-ways). The report day's low alone did about as well (+0.27 against +0.30 times the risk); the 8% cap keeps the biggest reactions, whose low sits a median 10.5% under the buy, at a size worth holding.

**What a buy expects.** Twice its risk above the buy in about 60 trading days, wrong under the floor. The drift scales with the report day's move (best move in 60 days: a median 11%, 14% and 22% for report days up 0–10%, 10–20% and 20%+), and so does the floor's distance, so twice the risk is reached about as often whatever the size (35–40%), where a flat +10% is reached 33% to 57%.

**Selling.** No trim: the drift pays through its few big winners while most buys end at the floor. Holding returned +0.27 times the risk; trimming half at the prior high or twice the risk, +0.18; the account's 6% give-back, +0.01; a 20% one, +0.23. So PEAD Specialist's Triggers tab has its own give-back, sent to the analyst: "Sell if down 20% from the high since we bought and up 1% from what we paid". It shares the account's 6% give-back's slot, so it replaces that line on this analyst's stocks, as Tech Leaders' 20% does; it fires only while the stock is still up on the buy, and the sale goes through your approval switch like any other. The drift runs to the next report, a median 61 trading days after the buy, and the account's Review before a report is the moment. A holding up at least its risk may be held through it, since part of the drift comes at the next reports (Bernard and Thomas 1990): holding through beat selling before in every band (up one to three times the risk: +2.6 against +2.0). One that isn't is sold before: 17% of next reports opened under the floor, and without a cushion the worst cost four times the risk (O'Neil holds through a report only with a cushion).

**Adding.** None of its own. A second strong report is a new drift, decided at the review after it.

## Decisions

- **Dec 9, 2026 (expert review 1.16-2).** The buy is above the report day's high, not its middle: "Buy if above {reportDayHigh} and within 3 trading days after the report's first trading day". The chase limit and who belongs still read the middle. Replayed Sep 1 to Dec 7, 2026 on the whole market: 202 buys at −0.05% against 304 at −0.04% (the table under Buying). A watch written before this keeps its buy above the middle until its next Review.
- **Dec 9, 2026 (the playbook reviews, the owner's yes: words and triggers say the same thing).** The buy is the report holding in the 3 trading days after the report day, as its words already said: "Buy if above {reportDayMid} and within 3 trading days after the report's first trading day". Before, the buy had no end, and PANW, KEYS, DOCU and IOT carried live buys past day 3. A watch written before this keeps its old buy until its next Review moves the stock or lets it go.
- **Dec 9, 2026 (expert review 1.16, your yes: the playbooks' words).** Every playbook's "What it is" opens with its plan, how it is bought, how it is sold and how long it is held, then one sentence on why it works; its rules keep only size, adds, reports, how the floor moves and after a sale. Where a buy after a report sits is now the first words of Post-earnings drift and Episodic pivot. The sentence on a % move from yesterday's close left their rules: the trigger tool's reply still gives such a buy its line today and tomorrow.
- **Dec 3, 2026 (expert review 1.9c, the owner's yes).** The estimate-revision playbook is deleted. It was a screen that handed its buy to this playbook or the pullback, and no stock was ever saved on it. Earnings traders read rising estimates as a qualifier on a stock that still needs its own buy, and the research measures them across many stocks over months. Each followed stock's row keeps its revisions (up and down in 4 weeks).
- **Dec 3, 2026 (expert review 1.6).** The keys are the report day's, not the newest 3% gap. The buy expects twice its risk in about 60 trading days. No trim; no 60-day look of its own (it came at about 42 trading days); the drift runs to the next report, held through it only with a cushion of the risk. The playbook says its edge is the size of the reaction. Each stock's row and the Writer's chart say the report day. PEAD Specialist's text loses the lines the playbook owns or contradicts (with 1.7: "already gapped 10%+", "don't chase day-of gap ups", "don't hold into the next print", "exit on a reversal candle", "revisions up within 72 hours"); its sizing paragraph waits for its own review (1.0c). Replayed on the Nov 20 fall (S&P −3.6%) and the Nov 23 bounce (+4.7%): PANW's numbers are the same either way (low $350.52, middle $360.26; its buy line crossed Nov 20 and the close under its low ended the watch); KEYS had no numbers until the Nov 23 market gap gave it that day's, and now has its report day's (low $260.41, middle $272.98), which failed the test; AS's numbers stay its Nov 17 report's instead of moving to its Nov 23 open. No drift holding was on the book, so the trim and the review change fired nothing either way.
- **Dec 3, 2026 (expert review 1.6-7, your yes: "Yes, 20%").** PEAD Specialist's Triggers tab gets a 20% give-back from the high, sent to the analyst, never Auto, the same rule as Tech Leaders'; the account's 6% no longer reaches its stocks. Written with the text edit by `scripts/expert-review-1-6-pead-specialist-text.ts` after the merge.
- **Dec 3, 2026 (expert review 1.0c).** PEAD Specialist's strategy is rewritten in the seven parts around the market's reaction to the report: which of its three playbooks it reaches for when, the larger size for a big, clean reaction, and never a buy before a report. Its paragraph telling it to skip a buy smaller than full size is gone: the app sizes every buy, and a gap buy is half size on purpose. The analyst builder's drift template matches.
- **Dec 3, 2026 (expert review 1.12-1, 1.12-6).** The playbook names its chart line and no % of its own. A buy's stop sits on that line when it is closer than the analyst's widest stop (its Stop when buying %); with no line on the chart, at the widest; with a deeper line, at the widest, and the buy's reply says how far inside the line it sits. A closer line is never widened. PEAD Specialist's widest is 8% (expert review 1.12-9).

## Open questions

- **Is the edge still there?** Held 60 days, 2026's drift buys made −0.09 times the risk; the drift's next 60 days (+5.0%) did no better than any reporting stock bought a month later (+6.2%). Report days up 10% or more still did better. The case set's nine drift cases now carry their report days and run through this playbook's test (gap g-case-events, Dec 7): the five buys pass, the two beats the market sold (FIVE, KEYS) fail on the report day, and PANW's buy-back on Nov 25 falls on the fifth session, outside the 1–3. Scoring the edge needs every stock's report dates, which the whole-market replay doesn't have; if 2026 holds, the drift narrows to report days up 10% or more.
- **The wake.** For a report after the close, the report triggers count from the announcement, so no trigger wakes an agent when the report day closes. PEAD Specialist runs Monday, Wednesday and Friday.
- **Revisions.** "Revisions don't follow" is a failure sign no agent can check: no agent has estimate revisions.
- **Does breaking the setup end the watch?** Yes: a close under the report day's low is the market's verdict on the report. PANW closed under it on the Nov 20 fall and is up 32% since; that is the cost of the rule in a market-wide fall.
