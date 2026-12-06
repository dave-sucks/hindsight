# Theses

**Every position starts with a thesis.** One analyst's view of one stock: what it believes, and the triggers that act on it.

A thesis is the record every agent reads and edits. Its life is a loop: researched, watched, bought, guarded, sold, and looked back on once.

<!-- asset: card theses -->

## A claim and its triggers

A thesis has two halves, written and kept by different hands.

- **The claim** is the research, written by [the Writer](../agents/writer.md): the company, the belief (why the business is worth owning and what has to stay true, in plain words), the opinion (the full view of the stock at today's price, with the outlook), the KPIs (two to four readings that would prove the belief right or wrong), and the case for and against. Every agent reads it as the claim of record. Only a new write-up changes the company, the belief and the KPIs; [chat](../agents/chat.md) sends the stock to the Writer when you ask for one. A [look](looks.md) rewrites the opinion when its call changed, and can change the conviction.
- **The [triggers](triggers.md):** one sentence each saying when to buy, add, trim, sell or look again. A stock has its triggers and nothing else: "the buy" and "the floor" are names for kinds of trigger, and there is no plan or price target of our own beside them ([Price targets](price-targets.md)). This is the half the agents keep up to date, one trigger at a time.

Alongside both sits what's been said: the stock's Activity, one list. A trigger firing, an analyst's note, a proposal and what you did with it, your own notes and edits are each one line in it. A declined or expired proposal shows the stock's price at that moment, as an approved one shows the fill; an order that never went through approval (approvals off, or your own click) is one line, its fill. The Activity tab shows the whole list (`lib/thesis/activity-feed.ts`). The next look at the stock reads it as one list, newest first, one sentence per line, the same for every agent (`activityRead`, `lib/agent/stock-context.ts`). The rule is a filter: the last 3 reviews (a run's line with a note; a run that saved its note twice is one review), the newest 3 of the Market Reviewer's news notes of medium or high impact, your newest 3 notes, and your last decline that carries words. Every kind has a number (`READ`), and nothing older than 45 days is read (`READ_DAYS`). Trigger edits, trigger fires, proposal steps with no words and low-impact news are left out; they stay on the Activity tab. Each sentence has the same parts: what it is, who wrote it, when, the price then, the verdict's word when it has one, and the note ("Review by its analyst, Nov 18, 8:01 AM at $39.27: weaker. …"). Your notes and declines are whole; of the runs' reviews and the news, the newest two are whole and an older one is its first sentence with its id, and a read of the stock by name asks for any line whole by that id (`get_theses`' `note_ids`; expert review 5.3-8, Dec 5: a look reads the last memo and the headlines of the file, not every past memo). The [Portfolio Manager](../agents/portfolio-manager.md)'s rows carry the same list. The Thesis tab's "Agent insights" is the newest 5 lines that carry a written paragraph (a trigger fire's figures don't count), with the first period in its heading; hovering the heading says what the agents read instead. A proposal waiting for you is pinned above the tabs as the card. The home page's Activity is the same lists across the book, cut to the trades (each proposal's steps and every fill, a sale with its gain on what the shares cost) and the changes of watch status (started watching, stopped watching with the reason written on the line, a pass, and a position opened or closed where no fill says it: a buy is one line and a sale is one line, the owner, 2026-12-04), each named by what is stored on the line, never by its words (`lib/thesis/account-activity.ts`). A row opens the stock's Thesis Sheet. A trade looks the same everywhere it shows (the stock's card and the sheet's banner, this list, the Runs page's Activity, a stock's Activity and Transactions tabs; `lib/trade-tag.ts`, the owner, 2026-12-04): one label, one dot, one sentence. The label is where it stands, then its action: "Proposal · Buy" for a trade asked of you, waiting or ended without trading; "Order · Buy" once approved and at the broker; "Trade · Buy" once filled (the actions are Buy, Add, Trim, Sell, Short, Cover, and Move for a move to another analyst). The dot says where it stands and nothing else, not the side or the result: yellow and breathing, the label shimmering, while it waits for your answer; yellow and still at the broker; solid once filled; light gray, the whole line faded, once it ended without trading (declined, expired, withdrawn, cancelled, or blocked by a rule or a broken run). The sentence is the trade: "Buy 162 shares, $6,969.24 cost", "Sell 33 shares for $4,580.73", in the past tense once filled ("Bought 35 shares, $3,714.55 cost"), with how it ended first, in one word, so a long line can't hide it ("Withdrawn — Buy 27 shares, $2,470.63 cost", "Declined — Sell 28 shares"; why it was withdrawn is not on the screens, the owner, 2026-12-04); a move is "Move to Tech Leaders". A proposal's dollars are at the price it was proposed at, a fill's at the fill. Nothing says "waiting for you": the breathing yellow does. The lists (this one and Transactions) hold the label in the plain status pill, the same pill as every other line ("Started watching", "Position closed"); the card and the banner write it beside their dot; a stock's Activity has no badge at all: its line is the label's first word and the sentence ("Proposal: Buy 162 shares, $6,969.24 cost"), and its rail dot carries the state, so the same line breathes while it waits and fades once it expires (`tradeLine`, `components/agent/sheets/thesis-timeline-utils.ts`). A card its analyst withdraws carries the note of the review that withdrew it, as one line ("Proposal: Withdrawn — Sell 33 shares for $5,656.20", "Thesis stronger" under it, then the note), the way a proposal carries the note it was proposed with (`putNotesOnRunProposals`, `lib/proposals/auto-writeup.ts`); the agents read that note as the review it is. Beside them are the trades that never became a proposal: a trigger that fired and the analyst held ("Held, not sold", "Buy passed"; a run that stopped watching the stock or passed on it instead has that line, with its reason, and no pass beside it), a trade a rule blocked or a run that broke (its trade's label, faded, with the refusal or the failure as written), and any other refusal still open on a stock still on the book ("Thesis research blocked"; nothing on a closed or passed stock can answer one). A refusal and a broken run are not Activity lines, so these are read from the runs, orders and refusals (`lib/portfolio/attempt-outcomes.ts`). The home page shows the newest of these lines (the held and blocked ones of the last 30 days); the Runs page's Activity tab shows every one, back to the book's first, a page at a time, with the same filters. On the screen each look is one item (the owner's design, 2026-12-03): the line a run ended its look with, carrying its verdict and note, holds that run's fire and trigger edits, which have no paragraph of their own (`foldLooks`, `lib/thesis/activity-feed.ts`); a fire no look followed (Flag for Review, a run that wrote no note) keeps its own line, and the agents' read is never folded. Each trade is one item too: the change of status its fill made (the position opened, the position closed) goes inside the fill's line, with the triggers it swapped ("6 triggers changed"), and a sale that kept the stock on watch says "Back to watching" under its title (`statusSaidByTrade`); a position from before the orders were kept has no fill line, so its "Position opened" says it alone. The item's title says what happened, who wrote it, and why: "Reviewed by Tech Leaders · Up 8% from yesterday's close", "Reviewed by the Portfolio Manager", "News by the Market Reviewer", "Proposal: Buy 14 shares". Who wrote it comes from one place for every surface, the run that wrote the line (an analyst's run by the analyst's name, the Writer, the Portfolio Manager) or the note's author (the Market Reviewer, you), and the agents' read names the same writer ("Review by the Portfolio Manager") (`writerOf`, `lib/thesis/writers.ts`). Why is the trigger that woke the look, in its own words: a review trigger's condition, or the plain name of its measure ("Before earnings", "After earnings", "On schedule" for the review clock, "42 trading days after the buy", "New filing", "News"); any other trigger whole ("Reviewed · Sell if below $42.70"); a look no trigger woke is "Reviewed". Under the title, quieter, the verdict, which says what it judges ("Thesis stronger"), then what the look moved, when something changed: "Thesis stronger · Outlook now Bullish · Conviction now Medium · Opinion updated · 3 triggers changed" (`verdictWord` and `movedParts`, `components/agent/sheets/thesis-timeline-utils.ts`; the owner, 2026-12-04: the verdict on the small line, across the board), so a line with no verdict and a kept opinion has none; a proposal's item starts that line with its trigger ("Buy if above the 20-day high"), and opening the item shows what fired it, with the check's figures ("Reported 2026-12-02: EPS $4.14 vs $3.47 est"), and which triggers changed. Then the note. A line keeps the rule it answered as it stood, so the title holds after the rule is edited or removed; a morning note that names no trigger is linked by the app to the one fire open on the stock, or to the review clock when the review was due, so a clock review reads "Reviewed · On schedule". A review can end with a verdict (stronger, unchanged, weaker or broken) and name the earlier note it answers: the line under its title says it of the thesis ("Reviewed · Before earnings", then "Thesis weaker"), and the agent's copy of the line carries the word and the line's id. The app gives each line it makes a title and never a paragraph: every paragraph you read is an analyst's words or yours.

A note can also be written once to several stocks: a list of them, one analyst or the whole account (`SharedNote`, `lib/agent/shared-notes.ts`). You write one from chat with `write_note`. The [Market Reviewer](../agents/market-reviewer.md) writes them every morning to the stocks its research touched, one stock or several, each with its impact and effect in its title; none of its notes is pinned, and a high one can start a look through a [trigger](triggers.md) that watches its notes. Every note is one line in the Activity of each stock it reaches: a note to stocks on the stocks it names, a note to the account on every stock on the book when it was written, a note to an analyst on that analyst's stocks. Pinned until a date (two weeks at most), your note to stocks reads above the stock's Activity for every look. A note puts no stock on a run's list. A note to the account or an analyst is read once at the top of each run until it ends, a week unless it names an end, and is not repeated on each stock.

## What you read

Every agent writes for you in plain English, in one of two styles (`lib/agent/engine/agents/rules.md`; the company line and the opinion are in `opinion-rules.md`, read only by the four agents that write them: the Writer, the Holding refresh, the morning run and the trigger run):

- **A note** (a review, a trigger run's decision) is one short paragraph, two to four sentences and about 60 to 90 words, said the way a markets podcaster would say it: short sentences, everyday words, none of the desk's ("catalyst", "thesis intact", "re-rate", "exposure"). It answers "what's going on with this stock, and what should I do?" in three parts: the first sentence says what happened and what the analyst is doing about it ("Microsoft jumped after earnings, and I'm proposing we add 4 shares"); then why and what the analyst makes of it (the company, or just its group?), with what you own and are up or down; then what would change the call. It keeps the two or three numbers that matter and drops the rest. What to find out comes from the stock's [situation](situations.md); the note is what was found. It never opens with a level or a trigger; a stop or a level appears at most once, in that last sentence. It picks up from the last note rather than repeating it.
- **A trade's reason** is the note a run writes when it proposes or places a trade; it becomes the reason on the card, for someone who may be seeing the stock for the first time. It is the case for the trade, in this order: the trade and why now; what the business is doing, with its number; why this price is the buy for its playbook, said as what the level means (a pullback to a rising 50-day average is where buyers have defended the stock, and the point where we're wrong sits close by), never only its name; and where it's wrong, in dollars on this trade. It never tells the process ("it now waits for you", which the card shows) and never gives something that didn't happen ("no fresh bad news") as a reason. Only a filled trade is one the analyst bought or sold. When a run proposes a trade the stock's opinion argues against ("not a buy", "wait"), it rewrites the opinion in the same note, so a buy card never sits under "not a buy". The case it came from, LUXE on Dec 4, 2026, read "…I proposed the buy; it now waits for you. Today's weakness looks like a market-led dip…" under an opinion that still said "not a buy right after a 23% climb". Written the new way: "Buy LuxExperience (Mytheresa, NET-A-PORTER, YOOX) at $10.46. In its September quarter all three shops grew and, together, made money for the first time: adjusted profit was 2.1% of sales against a 3.9% loss a year earlier, because costs fell while sales rose, and management raised its profit forecast for the year. After the report the stock ran 23% in a month, too far to buy. It has come back to its 50-day average, which is still rising and where buyers stepped in on each dip since summer. Buying here puts the point where we're wrong close by: a close under $9.63, 8% lower, ends the trade, about $380 on this $4,958 buy."
- **The company line and the belief** read like a company page: what the company does and how it makes money, and why we own it.
- **The opinion** is the longest thing an analyst writes and the first thing you read on the Thesis tab: two or three sentences that stand alone, then the reasoning with its numbers, written the way a buy-side analyst writes for a portfolio manager.

Before writing a decision note, an agent looks up the stock's latest news, so the note can say why it moved. If it still doesn't know, it says so. A note on a trade says what the trade tool reported: a proposal that waits for you, or an order sent to the broker; only a filled trade is one we bought or sold. None of the app's shorthand reaches you: no setup names, no "drift", no "rung".

## How a review ends

A thesis has two pieces of state, and every [look](looks.md) by its analyst ends with one note and its verdict.

**Outlook** is what we expect of the stock from here: bullish, neutral or bearish, and the opinion says why. The Writer must set it, with the opinion, on every thesis it writes. Nothing fills it in from the direction: a thesis written before outlooks existed has none, reads "Not rated", and gets one at its analyst's first look. The analyst may change it at any look, on any verdict: a rally that uses up the upside turns bullish into neutral while nothing about the company changed. No code acts on it. It shows as a pill beside Holding or Watching, and an agent reads the word on the stock's line and the opinion on its row.

**Conviction** is how confident we are in the belief as written, whichever way it points:

- **High:** the evidence clearly supports it, and nothing against it is unanswered.
- **Medium:** reasoned and plausible; untested, or the evidence is mixed.
- **Low:** thin or contested; a KPI has missed or is in doubt.

It is not how bullish we are and not whether to buy today, so high conviction in a neutral or a bearish outlook is a real view. It sizes a buy. A move in the price is not a reason for it, though what the price already reflects can be part of the belief.

**The verdict** is the last word of a look's note: what the evidence since the last look did to the belief as written, not to the stock (stronger, unchanged, weaker or broken). How a look reaches it, when it moves the conviction or the outlook, when it rewrites the opinion, and the five things the save refuses are on [How a look works](looks.md). Nothing adds verdicts up, and agents read the current outlook and conviction with their reasons, never their history. The post-trade write-up after an Auto trade is not a look: its note carries no verdict.

You change either one yourself from the chat (`set_conviction`), with no verdict.

A thesis shows in tabs under the price and the chart: Thesis, Company, Activity and Transactions, each tab the same on its sheet, on the trade page and on the stock's page (one component each), and the stock's page adds its Fundamentals and News tabs. With no live thesis, the stock's page shows the newest one as history, its pill saying how it ended (Passed, Dropped, Sold) and its notes under Agent insights; only a stock never researched reads "No research yet" (`thesisToShow`, `lib/thesis-status.ts`). **Thesis** comes first and is our view of the stock, top to bottom: the flag for today's work; then one fold, labelled with when the opinion was last written and the stock's price then ("Opinion as of Nov 30 at $701.22": the newest Activity line that changed it, else the write-up) and, at the right of that label, the outlook and the conviction (the opinion is the outlook's reason, so neither has a tooltip). The fold holds the opinion, its first paragraph large; the core belief, with the date the Writer wrote it and the stock's price that day; the KPIs that test it; and why the conviction, under "Conviction · Medium". Closed, it shows its first part over a fade; the fade or Show more opens the rest. After the fold: the triggers; the playbook they came from, with its horizon and its one sentence on how long we hold, how we buy and how we sell; and the Agent insights (the newest 5 written-up Activity lines). **Company** is the stock, whatever we think of it: who the company is, with its exchange, industry and website; where the price sits today and over the year; the bull case and the bear case, the debate the belief takes a side in; the SEC filings of the last 90 days, the one list of them (a stock with no thesis has it on its Fundamentals tab); and on the sheet the two analyst cards (the rating split, and the Street's targets on a line with the price and our entry) and the earnings record, which sit in the side column on a page. The top row of the sheet and the trade page is the nav: the status pill, then at the right edge the pin, a ··· menu (Send to agent, Trade, Close trade with its warning) and, on the sheet, an expand button to the full page on the left and the X on the right. Under it, one line: the stock's logo, ticker and name. **Activity** is the whole list. A row written before the company line shows nothing where it would be, never a placeholder. **Transactions** is every order on the stock in the account you're in, paper or live and never both, each named by the trade's label and dot as above ("Trade · Buy", "Proposal · Sell", "Order · Buy"): a fill with its price, its amount and, on a sale, its gain; a proposal or an approved order not yet filled, with the price it was proposed at and its amount; and one that never traded (declined, expired, withdrawn, cancelled), faded, with the same columns and how it ended (`fillFacts`, `lib/stocks/stock-history.ts`). Opened, a row's title is the trade's sentence. A position holds shares only from its fills: a buy waiting, declined, expired or withdrawn is never "Active position", never "Holding", never an entry price or a Bought mark on the chart; its card says how it ended ("Buy 27 shares, withdrawn"). A move to another analyst is not on Transactions: it trades nothing. The tabs read in two styles, set in one place (`READING_TEXT`, `components/domain/reading-text.ts`): one large paragraph per tab (the opinion's first on Thesis, the company on Company) and one body style for every other paragraph, bullet and Activity note.

## Where it comes from

Every thesis is researched by the Writer. A stock reaches it when [Discovery](../agents/discovery.md) finds one that fits the [analyst](analysts.md), when you ask in chat or press Send to agent on a stock's page, or when a stock you put on the watchlist comes due its first research.

The Writer reads the numbers, the filings and the web, and comes back with one of three answers:

- **Watch it, with a buy.** Its playbook's watch triggers: a buy, a "Stop watching if below", usually a review clock, each price from the chart. A watch has no floor: its "Stop watching if below $X · only on the close" trigger retires the watch on a close below, and it never sells. The thesis is **Watching**, and with a review clock the sheet calls it an **Agent Watch**: the analyst looks at it again on that schedule.
- **Watch it, with no buy yet.** Strong but not ready to price. It waits on a wake, like a price or a date, that brings it back for a fresh look.
- **Pass.** Saved as **Passed**, with what would change the verdict, so the stock isn't pitched again without a reason.

## How it gets bought

While a stock is watched, its buy trigger is checked every five minutes. When the price crosses the level, a [trigger run](../agents/trigger-runs.md) looks at that one stock within minutes, checks the playbook's confirmation and the news, and [proposes](approvals.md) the buy. On the live account, nothing fills until you approve it.

When the broker takes the buy, the thesis becomes **Holding**. At the fill, the watch triggers come off and the floor goes on: the buy, the "Stop watching if below" and the playbook's other watch triggers come off (a trigger written by hand stays), and "Sell if below" goes on at the price you approved on the proposal (the analyst's, or yours, set when you accepted the buy or on the Trade ticket). Then one run on the stock, [After the buy](../agents/after-the-buy.md), puts on the playbook's holding triggers, each fitted to the thesis with its reason. Nothing is stamped from the fill price or the horizon. From then on the sell side guards it: the floor and the trail, usually inherited from the analyst's sell rules.

## When an agent looks at it

No agent reviews every thesis every day. A thesis gets attention for one of two reasons:

- **One of its triggers fires.** A buy, add, trim or sale wakes a trigger run within minutes. A review waits for the morning.
- **It's in a [situation](situations.md).** Every [morning run](../agents/morning-runs.md) reads the analyst's whole book but works only on stocks that need an answer today: a review that came due, a buy the price has moved past, a gain with no floor under it, a report coming, research past its date, a note from you. A quiet thesis is one line in the read and is left alone.

Either way the analyst gives the stock one look, which ends in one note: [How a look works](looks.md). And you can ask about any thesis in chat, any time.

## How it changes

As the price and the story move, agents keep the triggers current one at a time, by id: re-price a buy the price left behind, raise a floor under a gain, reset the levels after a fire. Each change is one line in the stock's Activity, with who made it and why. When the research gets old, the stock goes back to the Writer for a refresh.

One rule holds over all of them: no agent can lower a floor on a stock we hold. Only you move it down.

## Who writes and reads each part

Each part has its writers, and each agent gets what its job needs. An agent that covers many stocks reads the **stock table** (`lib/agent/stock-table.ts`): the morning run's cut to its analyst and the Portfolio Manager's the whole account, in two groups, Held then Watching, each with its own columns. A held line has its weight in the account, the days held, the gain since the buy, the floor in dollars and how far the price is from it, and how far it is off its high since we bought. A watch line has the nearest buy in dollars and how far the price is from it, and the move since the watch began. Both have the situation, the playbook, the price and its moves, against the S&P over one and three months, the outlook, the conviction, the next report with the days to it, and a trade waiting. A stock in a situation, or one an agent asks for by name, comes as its **row**, the same fields for every agent and every situation (`ROW_FIELDS`, `lib/agent/row-for-model.ts`): the numbers first (the price, when a watch began and the move since, the position, the floor, the triggers, a trade waiting, the playbook's checks, the chart), then the case (the belief, the opinion beside the date and price it was written at, the KPIs, the conviction's reason), the Activity and Wall Street's view. The company comes on a read by name or with the research. The bull and bear cases come when a read asks for the research. The portfolio snapshot, which most agents get, shows each holding's outlook and conviction, a word each; the opinion itself is on the stock's row.

| Part | Written by | When | Read by |
|---|---|---|---|
| **Company** | The Writer, the Holding refresh | Each write-up; sent again unchanged unless the business changed | Every row |
| **Belief** | The Writer, the Holding refresh | Each write-up | Every row; the trade's grade at a sale |
| **KPIs** | The Writer, the Holding refresh | Each write-up: each old KPI is kept, struck with its reason (a line on the stock's Activity) or replaced | Every row; the Market Reviewer; the trade's grade. A look starts its verdict from them |
| **Bull and bear cases** | The Writer, the Holding refresh | Each write-up, from its research | The stock's page; a read that asks for the research |
| **Opinion** | The Writer and the Holding refresh; a look; chat at your word | Each write-up; a look whose call changed (always with a broken case or a new outlook) | Every row; the first paragraph in the portfolio snapshot, on the proposals list and in the emails; the trade's grade |
| **Outlook** | The same as the opinion, always with it | The same | The stock table, every row, the pill |
| **Conviction** | The Writer and the Holding refresh; a look; chat at your word | Each write-up; a look whose evidence moved it, with its reason | The stock table, every row; it sizes a buy |
| **Verdict** | A look's note | Every look | The next look, in the stock's Activity |
| **Notes** | Every run on the stock, and you | Each run that acts on the stock | The stock's Activity, and the next run |
| **Playbook line** | Nobody at run time: one fixed sentence per playbook | | You, on the Thesis tab. No agent reads it |

Agent by agent:

- **[The Writer](../agents/writer.md)** (a new stock, or a watch's refresh) reads the stock's data, its filings and the web, and saves every part in one `submit_thesis`. A part it leaves out comes back to it by name.
- **The Holding refresh** does the same for a stock we own, when the Portfolio Manager or chat sends it back.
- **[After the buy](../agents/after-the-buy.md)** reads the stock's row, puts on the playbook's holding triggers and writes a note. It changes no part of the thesis.
- **A [morning run](../agents/morning-runs.md)** reads its analyst's stock table and the row of every stock in a situation. Each look ends with a note and its verdict, and may change the conviction, the outlook and the opinion. It sends a stock we watch to the Writer when its company, belief or KPIs need rewriting; a stock we own goes back for research only from the Portfolio Manager or chat.
- **A [trigger run](../agents/trigger-runs.md)** reads its stock's row and looks at that one stock the same way, starting from the KPIs and the opinion. It can send a stock we watch to the Writer.
- **The post-trade write-up** reads its stock's row and writes the trade's reason as its note. It gives no verdict and changes nothing else.
- **[The Portfolio Manager](../agents/portfolio-manager.md)** reads the account's stock table and the rows it asks for. It writes notes, proposes trades and sends stocks to the Writer, a stock we own included. It changes no trigger and never an analyst's conviction, outlook or opinion.
- **[The Market Reviewer](../agents/market-reviewer.md)** reads each stock held and watched with its belief's first sentence and its KPIs, and writes news notes against them. It changes no part.
- **[Chat](../agents/chat.md)** reads what you ask about. It changes the conviction, the outlook and the opinion only at your word, each with its reason, and sends a stock to the Writer for a new write-up.
- **The trade's grade** (at a sale) reads the belief, the KPIs and the last opinion, and grades the trade against them.
- **You:** any trigger on the thesis sheet, a yes or no on every proposal, and notes through chat, which the next run answers first.

How a save lands or is refused, field by field: [Saving a thesis](../deep-dives/saving-a-thesis.md).

## The read: where each line is today

A trigger is a sentence, but a trader reads it as a price: where the buy is, where the floor is, how far each is from here. So every price trigger on a row says its dollars today and the move the price needs to reach it ("Buy if within 2% of the 50-day average · today $98.82–$102.86, 8.8% under the price"), and the table's Buy and Floor columns say the same in a cell ("$102.86 · -8.8%"). One place works the line out, the one the trigger check and the edit_triggers reply read (`lib/agent/triggers/distance.ts`), so the distance an agent reads is the one the check fires on. Nothing is stored: the buy and the floor are still triggers, read fresh each time.

### Why

Read by an expert trader in review 2.1 (Dec 2): the old read gave every stock the same columns whether we owned it or not, so a watch carried a "since buy" it couldn't have and a holding carried no weight, floor or days held. Every trigger was a sentence with no dollars, so "within 2% of the 50-day" had to be worked out from the chart line by the agent, and a floor's distance was nowhere. An inherited rule that had never fired was repeated on every row; the company description, which doesn't change, was on every row of a run's list; and the floor's risk line ended in advice that belongs to the floor-to-fix skill, not in a fact.

### Decisions

Dave approved these on Dec 2 (review 2.1, Batch 1):
- Two groups, Held and Watching, each with only its own columns; a playbook column on both.
- Watches: the nearest buy in dollars and its distance; the move since the watch began and how long ago. A watch with no buy trigger says so, on its row and in the book.
- Holdings: weight in the account, days held, the floor in dollars and its distance, and how far the price is off its high since we bought.
- Against the S&P over three months as well as one; the plain one-month move is dropped. The next report shows whenever it is known, with the days to it.
- Every price trigger on a row says its dollars today and its distance. The chart line adds how far the price is from the 52-week high, the ATR as a % of the price, and whether the 50-day is rising.
- On one analyst's list, an inherited rule that hasn't fired on a stock is said once above the rows (`inherited`), and the company is left off; a read by name keeps both on the row.
- The row puts the numbers first, then the case. "Set by the agent" is dropped from triggers; yours says "set by the owner".
- The floor's risk line states its numbers; what to do about it is in the floor-to-fix skill.

### Open questions

- **The sort.** Watches by distance to the buy and holdings by weight is held: it could nudge agents toward whichever buy is nearest. The table keeps its order (held first, then by the day's move) until Dave decides.
- **The recorded cases.** The scored cases were saved without the triggers' prices, so they show no distances until `scripts/backfill-case-facts.ts` is run on them (it also refreshes each case's inherited rules to today's).
- **The 50-day's direction** comes from the 6:30 snapshot, which keeps it from the first snapshot after this change.

## How it ends

<!-- asset: thesis-lifecycle -->

- **Sold.** Every sale retires the thesis as sold, whatever fired it. The next morning run gives it one look back (Just sold): watch it again, with a buy or a review, or let it go. Code never puts a sold stock back on watch itself.
- **Proven wrong.** The belief no longer holds: the business stopped doing what it says. A holding is sold; a watch is retired.
- **Dropped or replaced.** Taken off the watchlist (by an agent, by you, or by a watch's "Stop watching if" line closing below), or replaced by a newer thesis. The history stays.

## Statuses

- **Watching:** on the watchlist. An **Agent Watch** has its own review clock; a plain watch waits for its triggers.
- **Holding:** bought, guarded by its sell side.
- **Passed:** researched and declined.
- **Retired:** sold, dropped, proven wrong or replaced.
- **Promoted:** held on paper and just moved to live money; the next run re-enters or goes back to watching.

<details>
<summary>Technical details</summary>

#### Stored as
`Thesis`: `status` WATCHING · HOLDING · PASSED · RETIRED (with `retiredReason` DROPPED · SOLD · INVALIDATED · REPLACED) · PROMOTED; `direction` LONG · SHORT, or none on a seed. Sold is RETIRED with SOLD.

The book's Activity, the home page's and the Runs page's Activity tab's, is `loadActivityPage` in `lib/thesis/account-activity.server.ts`: each source (the stocks' status lines, their orders, the trigger runs and the refusals) reads its newest rows at or before a time, and a page is every line newer than the most recent time a source read everything back to, so no line is skipped or shown twice; the next page starts there. The two lists are one component, `components/domain/account-activity.tsx`. The agents read a decline as "Declined sell 300 shares", not as the tab titles it.

A review's verdict is on its Activity line: `ThesisUpdate.verdict` (STRONGER · UNCHANGED · WEAKER · BROKEN) and `answersUpdateId`, written by `write_note`. `activityRead` in `lib/agent/stock-context.ts` builds the one list every agent reads (`READ`), and `ownerSets` there reads off the same lines when you last changed a trigger and what it was.

#### The parts
`company`, `coreBelief`, the opinion (stored in `outlookReason`), `outlook`, `kpis`, `bullCase`, `bearCase`, `conviction`, `setupId`, `triggers`

#### Written by
The Writer: `submit_thesis`, then code runs the save (`record_thesis` for a new thesis, `update_thesis` for a rewrite; neither is on any agent's list), which writes its playbook's watch triggers; then the Writer tailors them with `edit_triggers`. A seed is minted by the app or the analyst builder, never by an agent. Send to agent on a stock's page is `sendToThesisWriter` in `lib/actions/watchlist.actions.ts`.

#### Agent Watch
`isAgentWatched` in `lib/agent/triggers/agent-watch.ts`: a watch with a review schedule of its own.

#### Edited by
`edit_triggers`: `add`, `edit` by id, `remove` by id. Each agent's thesis tools and their fields are pinned by `thesis-doors.test.ts`: a run's note, its trigger edits, its catalyst date and the two watch tools; a trigger run gets the note and the trigger edits only, and the Writer its own save, `update_thesis`.

#### Status changes
The buy turns WATCHING into HOLDING as soon as the broker accepts it (on approval, or inline when approval is off): `armHeldLadderOnFill` in `lib/proposals/thesis-flips.ts` removes the buy and the Stop watching triggers and every trigger marked `playbook: "WATCH"`, writes the order's own sell price ("Sell if below" at its `floor`, with the analyst's `floorReason` as its note, or yours from the ticket or Edit & Approve), applies stop when buying (`lib/trading/auto-stop.ts`) when it is on, and leaves the sell rules inherited. The playbook's other holding triggers are put on by the run after the fill (`lib/proposals/after-buy.ts`), through `edit_triggers`, so the save's rules hold for them: yours win, and only you lower a floor. Nothing comes from the horizon. A watch's Stop watching trigger firing retires it as DROPPED (`stopWatching`, `lib/agent/triggers/stop-watching.ts`). A sale retires it as SOLD (`closeThesisForPosition`), and the Just sold look (`lib/agent/sold-review.ts`) decides whether `watch_again` puts it back on watch.

#### Floors
`protectiveRatchetViolations` in `lib/agent/triggers/ratchet.ts` refuses any agent edit that lowers or loosens a protective level on a stock we hold, and `watchLineViolations` one that loosens a watch's Stop watching line or takes it off while the watch keeps a buy, while `Account.agentsOnlyRaiseStops` is on (Settings → Triggers, "Agents can only tighten a stop or a Stop watching line", on by default).

#### Levels
The buy, floor and upside levels are triggers, edited by id; there are no level fields on any save and no level columns on the stock. Every surface shows the triggers themselves, as their sentences; the stock table's Buy and Floor cells and a row's trigger lines price them today where the check and the edit_triggers reply price them (`lineState` on `lineToday`, `lib/agent/triggers/distance.ts`, with the words), and nothing stores the result. What we paid is the position's `avgCost`.

#### Reference
`docs/THESIS_ARCHITECTURE.md` · `lib/agent/triggers/ops.ts`
</details>
