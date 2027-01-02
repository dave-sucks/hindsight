# Compounder accumulation

**A great business held for years: high returns on its capital, steady margins, plenty of cash.** The aim is 10–15% a year for several years, so it is bought, held and sold differently from a trade. The rules below are the code's; the rest of this page is why they are what they are, the dated decisions, and what is still open.

## The rules

Built from the code (`lib/agent/knowledge/setups.ts`, `playbook-templates.ts`); don't edit it here.

Buy a great business at a fair price, in two equal halves, while it is in a long uptrend: on a quiet pullback to its rising 50-day, a deeper one to its rising 200-day, or a clean breakout. Sell under its last swing low; held for years. A business that earns high returns on its capital keeps adding to what the stock is worth, so time in it is the edge.

**What qualifies:**

- Return on capital (operating income ÷ (total assets − current liabilities)) averaged at least 20% over the last five fiscal years, with no year under 15%. Where most of that capital is goodwill and intangibles, what it paid for the companies it bought, the bar is read on tangible capital (the same without them): what the business itself earns. The return with them is what its purchases earn, and the case says whether they are earning their price
- Free cash flow at least 80% of net income over those five years
- The latest gross margin within 5 points of its five-year high, where the company reports one
- Earnings per share that can grow about 10% a year or more for the next five years, from sources the case names: prices, volumes, new products, room to reinvest, fewer shares

**How to read it:**

- The price, as what it pays a year from here: the growth in earnings per share the case can name, plus the dividend yield. Count no rise in its P/E, and take off for a fall where the P/E is well above where the stock has usually traded. About 10% a year or more is a fair price; under that it waits, and the note names the price that would pay it. A P/E on its own, or a strong few months, doesn't say a price is too high
- When a buy fires and the case hasn't changed, the pullback it waited for is the reason to buy: it needs no fresh news, and a percent or two either way is nothing on a holding of years
- The case intact: a stock at new highs on a working case is working, not extended
- A bad quarter or a marked-down stock is a question: has the business broken, or only its price? A business that still clears every line at a lower price is a better buy, once the stock is back above its rising 200-day
- Failure is the business, never the price: the named invalidation, a guidance cut, a margin break. A watch ends at a Review of the business

**Its rules:**

- Buys in two equal halves: the first buy is half the analyst's trade size, and its add on strength is the second half, once the stock is up 7% from the buy and within 10% of its 52-week high
- Adds on weakness too, lowering the average: when the fall is the market's or its group's and not the company's, every line of the case and its KPIs hold, and the stock is still above its rising 200-day average. Never while it trades under its floor
- Holds through a report, and buys before one: the half first buy is its answer to a quarter nobody can call, so a report ahead is no reason to wait. After a report, a gap down on heavy volume that closes near the day's low keeps it only if every line of the case cleared, with the floor under that day's low
- Never trims or sells because the price has gone up, and keeps its playbook's floor: it never raises the floor to lock in a gain. A give-back from the high is sold by its analyst's sale rules, not by this playbook
- In a market flush that leaves it far under its floor, it sells the first bounce, not the low: the Review that finds it there puts the sale on at once, at the broken floor or the 20-day average, whichever is nearer
- After a sale, when the case survived, it is watched again on its pullback to a rising 50-day or 200-day average

**Triggers on a watch:**

- Buy if above {pivot} and on 1.5× normal volume or more and below {pivotChase} and above the 200-day average. Above the base's high on heavy volume, at most 5% past it, in a long uptrend.
- Buy if within 2% of the 50-day average and the 50-day average is rising and above the 200-day average. A pullback to a rising 50-day average, in a long uptrend.
- Buy if within 3% of the 200-day average and the 200-day average is rising and above the 200-day average. The deeper pullback, to a rising 200-day average: a great business marked down while its long uptrend holds.
- Review every 30 days. A monthly Review of the business between reports.
- Review if below the 200-day average · only on the close. The long uptrend is in doubt: has the business broken, or only its price?

**Triggers with the buy:**

- Sell if below {sellPrice}. Under the last swing low the stock held at least the playbook's distance under the buy: a business held for years gets room past its ordinary days, and the half first buy, not a nearer floor, keeps the dollars small.

**Triggers at the fill:**

- Review every 30 days. The watch's clock, kept on the holding.
- Review if below the 200-day average · only on the close. The long uptrend is in doubt: has the business broken, or only its price? A price alone is no reason to sell.
- Add if up 7% from what we paid and within 10% of the 52-week high. The second half, once the stock proves itself near its high, never on a bounce inside a fall.

## Why

**Who belongs.** Two quality investors set the bar. Buffett's [1987 letter](https://www.berkshirehathaway.com/letters/1987.html) counted the few large companies that averaged over 20% on their capital for ten years with no year under 15%. Terry Smith's [Fundsmith](https://www.fundsmith.eu/factsheet/) reports return on capital employed and how much of its profit a business turns into free cash. The playbook asks the same three things of the last five filed fiscal years: return on capital (operating income ÷ (total assets − current liabilities)) averaging at least 20% with no year under 15%, free cash flow at least 80% of net income, and a gross margin within 5 points of its five-year high. Free cash flow margin was dropped as a test because it fails Costco (about 2.5%), which passes all three. The Writer reads the numbers as a fact, worked out from the filed statements by code (`quality`, `lib/market-data/business-quality.ts`), and picks the playbook. No tool refuses on them. Where a company files no operating income line (LLY, ETN, GE, PH, ADP, ZTS, TJX, SHW and NKE among them), return on capital is worked from income before tax plus interest expense, the usual stand-in, or from income before tax alone where no interest expense is filed on its own line (the return then reads a little low), and the numbers say which. Where a number still isn't filed, they name it: an insurer such as TRV or PGR files no current liabilities, so its return on capital can't be worked out.

**A business that grew by buying others.** Its capital is mostly goodwill and intangibles, what it paid for the companies it bought over their assets, so its return on capital is the return on its purchases' prices, not on the business. Buffett's [1983 letter](https://www.berkshirehathaway.com/letters/1983.html) (its appendix on goodwill) reads a business's quality on its net tangible assets and an acquisition's on what was paid, goodwill included; Greenblatt's return on capital leaves goodwill and intangibles out the same way. So the numbers give return on tangible capital (operating income ÷ (total assets − current liabilities − goodwill − intangibles)) beside return on capital, with goodwill and intangibles as a share of that capital, for every business that files them, and the test says that where they are most of the capital the bar is read on tangible capital, and the case says whether the purchases earn their price. ICE, from its filings to 2025: 8.4% average on capital, lowest 7.2%; 84% on tangible capital, lowest 33.2%; goodwill and intangibles 87% of its capital (NYSE, Ellie Mae, Black Knight). Its members' margin is filed as a current liability, so it was never in the capital: the goodwill was. A bank or an insurer files no current liabilities, so neither figure can be worked out for it yet.

**The ten stocks on the playbook on Nov 23, 2026,** from their filed statements:

| Stock | Return, 5-yr average | Worst year | Free cash ÷ net income | Margin under its high | Test |
|---|---|---|---|---|---|
| ACN | 26.9% | 22.7% | 132% | 0.7 | Meets |
| V | 31.1% | 23.5% | 110% | none filed | Meets |
| WST | 21.5% | 16.2% | 68% | 5.6 | Misses: cash, margin |
| ETN | 12.8% | 10.2% | 86% | 0.6 | Misses: returns |
| BWXT | 15.1% | 11.2% | 63% | 3.0 | Misses: returns, cash |
| CRWD | −3.9% | −6.5% | net losses | 0.6 | Misses: returns, cash |
| CEG | 5.2%, 4 years | 1.3% | negative | none filed | Misses: returns, cash |
| GEV | 4.4%, 2 years | 2.4% | 84% | 0.0 | Misses: returns, history |
| MU | 6.9% | −9.7% | 7% | 5.4 | Misses: all three |
| PLTR | 1.2% | −15.9% | 317% | 0.0 | Misses: returns |

A stock on the playbook that misses moves to the playbook that fits at its next rewrite. Nothing is moved in bulk, and for a stock we hold this is only which playbook fits, never whether to sell.

**The price.** Owning a great business isn't enough: what it pays from here depends on the price. Terry Smith's three steps are buy good companies, don't overpay, do nothing; Polen Capital expects a stock to follow its earnings per share over the years as long as it didn't overpay. So the playbook judges a price by what it pays a year: the growth in earnings per share the case can name, plus the dividend yield, no rise in the P/E counted. About 10% a year, the low end of this playbook's aim, is a fair price. In December 2026 the analyst passed on V at "roughly 28 times this year's earnings" and NDAQ at "27 times earnings", a P/E with nothing to hold it against. AAPL is the case that stays a pass: about 36 times this year's earnings, with this year's estimate 5% over last year's.

**Buying.** Every buy waits for the stock above its 200-day average: Weinstein buys a base's breakout only above a rising 30-week average, and Minervini's trend template asks the same. Then a breakout on heavy volume, at most 5% over the base's high (O'Neil wants volume well over normal on the day, and never pays more than 5% past the buy point), or a pullback to the 50-day while the 50-day itself is rising (higher than a month ago by more than half a percent), or a deeper one to within 3% of a rising 200-day. The deeper one is where a great business is marked down with its long uptrend still standing: Chuck Akre treats a disappointing quarter as a chance to buy, Nick Sleep bought more of what had fallen, and Weinstein's investor buys near a rising 30-week average and never under a falling one. A compounder buys a great business on a quiet pullback or a clean breakout, never a gap: a gap is the event analysts' trade. The buy comes in two equal halves, as a quality investor builds a planned position; a trader pyramids smaller. The second half waits for the stock to be up 7% on the first and within 10% of its 52-week high: O'Neil and Minervini add to a winner as it proves itself near its highs, never on a bounce inside a fall.

**Selling.** The floor sits under the last low the stock held, Weinstein's investor stop, at least the playbook's closest distance under the buy (Settings → Playbook, "Closest to the buy": 2 normal days' moves on the owner's account) and no deeper than the analyst's widest stop (the Secular Compounder's 10%); a deeper low puts the stop at the widest. A nearer low is inside the stock's ordinary days: the dollars at risk are kept small by the half-size first buy, not by a tighter floor. On a winner, a 15% give-back from the high sells. Over five years to Nov 2026, ten well-known quality businesses fell 6% from a high about twice a year and 15% about once a year or less, so the account's 6% trail would sell them on ordinary dips. A close under the 200-day came 2–5 times a year, which is why it is a Review, on a watch and a holding alike, and never the end of a watch or a sale: Terry Smith doesn't drop a business for its price, and Weinstein keeps watching a stock he won't buy.

## Decisions

- **Jan 1, 2027 (the head trader's review).** The words gain how to judge a price, that a buy whose case hasn't changed needs no fresh news, and that a report ahead is no reason to wait; what qualifies names the growth in earnings per share it needs. A buy near a rising 200-day goes on, and a Review on a close under the 200-day, on a watch and a holding. The 42-day Review comes off: the monthly Review and the looks around each report already cover it, and no investor in this style looks on a day count from the buy. Replayed on 89 large quality businesses, 2022 to 2026, with today's sale rules, the triggers alone changed little: 8.0% a year on the money in use before, 8.3% after, against 10.0% for the S&P on the same days. The list was picked from today's good businesses, so read the two against each other, not as a return to expect.
- **Dec 18, 2026 (ER-222, the owner's yes).** The return test reads a business whose capital is mostly goodwill and intangibles on its tangible capital, the business's own return, and the return with them says what its purchases earn. The quality numbers gain return on tangible capital and goodwill and intangibles' share of capital, for every business that files them (`goodwill`, `intangibles` on the filed balance sheet, `lib/market-data/finnhub-financials.ts`). On Dec 17 a trigger run sent ICE to the Writer for a playbook and the refresh could only say no: 8.4% on capital, while the business earns 84% on its tangible capital. The market replay's who-belongs check reads the same line: the bar on capital as filed, or on tangible capital where goodwill and intangibles are over half of it.
- **Dec 18, 2026 (ER-226, the owner's yes).** A buy's floor goes at least the playbook's distance under the buy, under the next low past it when the nearest low is closer, and half size keeps the dollars small; a closer floor stays the analyst's call when its note says why in numbers. The words changed (When the stop doesn't fit the buy, buying.md, and this playbook's floor line), not the code: ABBV on Dec 16 kept a floor 0.6 of a normal day under its buy, and LLY on Dec 14 one 0.43 under, to keep the dollars small, after the reply to the buy said the playbook's 2.
- **Dec 9, 2026 (the playbook reviews, the owner's yes: words and triggers say the same thing).** The 15% give-back from the high is not one of this playbook's triggers: it is the Secular Compounder's own sale rule, on its Triggers tab. What it is no longer promises that sale, and its rule says a give-back is its analyst's sale rules' to sell.
- **Dec 4, 2026 (g-sizing-ways, the owner's yes).** A buy is the analyst's trade size, full or half, no longer sized by risk. The two halves are now this playbook's first rule: the first buy is half, and the add on strength (every add is half the trade size) is the second; code's "second half the same dollars as the first" is gone.
- **Nov 20, 2026.** The watch has no price end: a business leaves the list when it breaks, at a look. Every buy also needs the stock above its 200-day average, read during the day. The floor is at most 15% under the buy, on a floor the run names too; when a stock's minimum distance is already past that, the buy is refused once. The second half is the filled first buy's dollars, halved in a cautious market or into a binary event, never over the largest trade.
- **Nov 23, 2026.** The Secular Compounder's sale is "Sell if below 15% from the high since we bought and above 1% from our entry", sent to the analyst. It shares the account trail's slot, so it replaces the 6% trail on this analyst's stocks. A replay of the real trigger check on Nov 20 and Nov 23 showed the old line dropping five or six watches at each close and the new playbook dropping none; the 200-day condition blocked no buy on either day.
- **Dec 2, 2026.** The three-number test above goes in the playbook's "Needs", and the Writer reads its numbers. A playbook's widest sale binds on every stock on that playbook, whatever its horizon.
- **Dec 3, 2026 (expert review 3.5).** A compounder's floor is held to its own 15% room: it is flagged as a floor to fix once up 15% with its floor giving back more than 15%, not at up 8% with a floor 6 points under.
- **Dec 3, 2026 (expert review 1.0a).** The Secular Compounder runs this playbook alone: the breakout and the pullback came off it, because a fast-growing leader bought for its run is Tech Leaders' seat. Its strategy is rewritten in the seven parts: what it owns and why, done when the business breaks or a sell line it set fires, and nothing on how to sell, so it no longer argues with its own give-back or adds on weakness. The playbook's failure signs now say why a watch has no price end: the Writer kept writing one (CRWD, ACN, EME and LLY keep theirs until its next look at each). The analyst builder's secular template matches.
- **Dec 3, 2026 (expert review 1.12-1, 1.12-6).** The playbook names its chart line and no % of its own. A buy's stop sits on that line when it is closer than the analyst's widest stop (its Stop when buying %); with no line on the chart, at the widest; with a deeper line, at the widest, and the buy's reply says how far inside the line it sits. A closer line is never widened. The Secular Compounder's widest is 10% (expert review 1.12-9).

- **Dec 3, 2026 (expert review 1.0a-8).** The quality numbers no longer tell the Writer a filing is missing when the company files full statements: where there is no operating income line they use income before tax plus interest expense, and where a number is missing they name it. LLY, on this playbook since Dec 1, now gets its test (23.1% average return, 17.9% lowest, from income before tax alone).
- **Dec 3, 2026 (expert review 1.0a-4, 1.0a-5, g-pullback-rising).** The "back above the 50-day" buy comes off: it was true at once on any stock already above both averages, so it bought the day a watch was written and on gaps (CRWD at the open of a +12% day after its report, Dec 3). The breakout buy pays at most 5% over the base. The pullback buy needs the 50-day rising, read by a new measure (an average's direction, the snapshot's slope over 20 sessions): on 99 quality names from September to December the old line fired about 7 times a stock as prices wobbled across it, and CRWD's 50-day was falling. The add needs the stock within 10% of its 52-week high, so it can never be true on the same day as the 15% give-back from the high (MU, Dec 1: the sale fired at 9:30 and the add at 3:35). A stock keeps its old lines until the Writer's next look at it.
- **Dec 7, 2026 (expert review F3).** Two rules say what to do in the app's words. An add on weakness never comes while the stock trades under its floor (it said "the analyst's stop", which reads as the width setting). A flush that breaks the floor puts a Sell if above at the broken floor or the 20-day average on the stock at the look that finds it far under its floor, instead of holding with no price (a floor that only just broke still sells, as a sale that fired does). MU on Nov 24, 19% under its floor after a market-wide flush: one replay held with only a note, the other proposed buying half.

## Open questions

- **The floor following the lows.** A floor moves up only when an analyst raises it at a Review. A live "last swing low" line would move it with no run. Unit 1.2.
- **The 15% give-back sale.** The analyst's and the account's rule, the owner's setting. In the same replay it made most of the difference: 8.3% a year with it, 28.8% without (16.4% leaving out the five best stocks, against 14.8% for the S&P on the same days). A wider one, 25% or 35%, landed between.
- **A Review at 20% under the 52-week high.** No trigger can say it yet, so the 200-day stands in.
- **WST** misses only on cash and margin, while its capital spending ran high. Look again after its fiscal 2026 report in February.
