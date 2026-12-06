/**
 * Expert review F1's second read (Dec 6, 2026), "each rule said once": the old words of the research rules and of the
 * Writer's and the Holding refresh's own text, each beside what it reads now. The morning run's own text, How you
 * write and Reading a stock were rewritten whole, so the test reads those from their files.
 */

/** The research rules: the list of what to save is the fields' (F1-7); sizing leaves (F1-8); conviction has one home, conviction.md (F1-17). */
export const F1_RESEARCH_RULES: ReadonlyArray<readonly [string, string]> = [
  [
    "- Then the reasoning, as short paragraphs. What the latest report showed, with its numbers and their period. What today's price already assumes, worked out: the price on this year's earnings, against the stock's own past, and the growth it needs to hold. Where you differ from Wall Street, when you do. What the closest rivals are doing, when it bears on the case. What would change your mind: the kind of price, or the reading or news, your call turns on. What you would do.",
    "- Then the reasoning, as short paragraphs. What the latest report showed, with its numbers and their period. What today's price already assumes, worked out: the price on this year's earnings, against the stock's own past, and the growth it needs to hold. Where the price sits against Wall Street's average and high target, and where you differ from Wall Street, when you do. What the closest rivals are doing, when it bears on the case. What would change your mind: the kind of price, or the reading or news, your call turns on. What you would do.",
  ],
  [
    "- Every number has its period and what it is compared with (\"revenue up 39% from a year earlier, most of it from two acquisitions\"). Per-share numbers beat totals when shares were issued.",
    "- Every number has its period and what it is compared with (\"revenue up 39% from a year earlier, most of it from two acquisitions\"). Read growth per share beside growth in total, because we own shares: when a company pays for acquisitions with new stock, revenue can rise 39% while earnings per share rise 13%. Say when growth includes acquisitions, and give the growth without them when the company or a named analyst gives it.",
  ],
  [
    "Conviction is how confident you are in the belief as written, whichever way it points; it is not how bullish you are. It rises when the business does what the case said it would: a KPI comes in on track at a report, estimates go up after it. It falls when one misses. News that doesn't touch a KPI moves it nowhere, and neither does the price. Give each change its reason in a sentence.",
    "Conviction is how sure you are of the belief as written, whichever way it points; it is not how bullish you are. HIGH: the evidence clearly supports it and nothing against it is unanswered. MEDIUM: reasoned and plausible, but untested, or the evidence is mixed. LOW: thin or contested, or a KPI has missed or is in doubt. It rises when the business does what the case said it would: a KPI comes in on track at a report, estimates go up after it. It falls when one misses. News that doesn't touch a KPI moves it nowhere, and neither does the price. Give each change its reason in a sentence.",
  ],
  [
    "Every field below goes in the one submit_thesis call, every time, on a LONG or a SHORT. A field you don't send is refused by name, so the stock never ends up with an empty section. On a refresh, send a field unchanged when nothing changed it: the company line usually stays the same for years.\n\n- **company**: what the company sells, to whom, and how it makes money, in three or four plain sentences. Give the revenue mix (\"about 80% subscriptions\") and the deal or change that last reshaped the business, with its date. No opinion here: the reader should know what the business is before they read what you think of it.\n- **core_belief**: why the business is worth owning and what has to stay true, in two or three plain sentences. It is about the business, never the price, because the same great business can be a buy at one price and a pass at another. Every later look judges new events against this belief.\n- **opinion**: your view of the stock at today's price, written by \"The company line, the opinion and conviction\". It is the most important thing you save: the analyst who reads this stock next starts from it, and so does the owner. Read growth per share beside growth in total, because we own shares: when a company pays for acquisitions with new stock, revenue can rise 39% while earnings per share rise 13%. Say when growth includes acquisitions, and give the growth without them when the company or a named analyst gives it. Say where the price sits against Wall Street's average and high target.\n- **kpis**: two to four lines that tell us whether the belief is right. Each is one number the company reports, or one named event that would end the case (an FDA decision, a second restatement). Write what it is, the reading that says we are on track, the reading that says we are wrong, and when it is read: \"Net new ARR: on track at $200M+ a quarter, broken under $180M. Read at each report.\" Choose what the case truly rests on, because a look after the next report finds exactly these numbers and judges the case by them. Allow for what the company has already told us: a line its own guide will cross is the wrong line. Business readings only; the triggers hold the price. On a refresh, go through each KPI on the stock's row: keep it, strike it with its reason in kpis_struck, or add a new one. A KPI the report missed is the case being tested, so strike it with the number that missed rather than rewrite the line; the owner reads every strike on the stock.\n- **bull_case**: three to five reasons the stock could work, each one claim with its number and a citation.\n- **bear_case**: three to five risks, each one claim with its number, then the sign that would show it is happening, and a citation. Name the rival or the number: \"competition\" or \"volatility\" alone tells the reader nothing to watch.\n- **outlook**: what you expect of the stock from here, which is the business and the price together. A great company whose price already says everything you believe is NEUTRAL, and that is a view worth saving. The opinion explains it.\n- **conviction**: how confident you are in the belief as written, by \"The company line, the opinion and conviction\". MEDIUM is the honest middle for a belief nothing has tested yet.\n- **rationale**: this run's note on the stock's Activity: what you found and what you decided, by How you write. The opinion holds the full view, so the note stays short.\n\nOn a PASS, send the rationale and one or more KPI lines: what would change your mind.",
    "Every field goes in the one submit_thesis call, every time, on a LONG or a SHORT; each field says what it holds. On a refresh, send a field unchanged when nothing changed it: the company line usually stays the same for years. On a PASS, send the rationale and one or more KPI lines: what would change your mind.",
  ],
  [
    "You do not size the trade. The run that buys names the holding's sale and picks a full or half buy of the analyst's trade size.\n\n",
    "",
  ],
];

/** The Writer's and the Holding refresh's own text: the buy after a report is its two playbooks' (F1-35) and a report look is added only where the account has none, the playbook is chosen by one test (F1-36), and the floor is a fact among the analyst's rules (F1-21). */
export const F1_WRITER_OWN: ReadonlyArray<readonly [string, string]> = [
  [
    "A buy on a report goes on a line the report day drew: its middle, as Post-earnings drift prices it, or the gap day's high, as Episodic pivot / earnings gap prices it. That line stays where the report put it while the stock shows whether the report holds. A % move from yesterday's close is a new price after every close, so as a buy it waits for one day's move rather than for the report to hold.\n\n",
    "",
  ],
  [
    "(a look around the earnings report, a price you'd look again at)",
    "(a look around the earnings report only where the account has none, a price you'd look again at)",
  ],
  [
    "- Which playbook manages this trade? A held stock's playbook is the plan for the trade we are in, not a buy signal: how we add to it, trim it and sell it. Decide it afresh on every refresh, from the trade we're in and your playbooks' rules and lines for a stock we hold; what the stock's row or your last opinion says about its playbook is one more opinion, not a fact. Start from how the trade was bought: the playbook it was bought on, and the buy's own reason (the trade we're in gives both). When that playbook is one of yours, it manages the trade. When it isn't, or none was named, name the one of yours that manages the same kind of buy: what kind of stock it is, what the buy was waiting for, where we bought and added, our floor, how long we have held it. Never pick it the way a watch's is picked, by whether today's chart shows a fresh setup or passes what a buy needs: a stock that is down fails every buy's checklist, and a playbook's description says what its buy looks for. Judge each of your playbooks by how it manages a trade: its rules and its lines for a stock we hold. A weak chart, a broken trend or a stock under its averages doesn't take a holding off its playbook or leave it with none: that is what the playbook's sell lines are for, and they say whether to sell. A stock we hold with no playbook has no plan for the trade: name one in setup_id, and its lines for a holding go on. One that has a playbook switches it only when the business or the way the stock trades has become another kind of stock than the playbook manages. Either way, say why in your note. A brief that asks for a new playbook is one more piece of evidence; the choice is yours.",
    "- Which playbook manages this trade? Ask one thing: what kind of trade are we in now? The playbook is the one of yours whose exits fit that trade: its rules and its lines for a stock we hold, never what its buy needs. Decide it afresh on every refresh, starting from how the trade was bought (the trade we're in gives the playbook it was bought on and the buy's own reason). When the playbook it was bought on is one of yours, it manages the trade. What the stock's row or your last opinion says about its playbook is one more opinion, not a fact. It changes when the stock has become another kind of stock, not when it is having a bad month: a weak chart is what the playbook's sell lines are for. A broken case still has a playbook, and your note says the stock should be sold and why. Name none only when no playbook can manage the trade, with your note saying how it is managed until it is sold or moved. Say why in your note.",
  ],
  [
    "their move is final. Otherwise,",
    "their move is final, and its playbook is the one of yours whose lines for a holding come closest. Otherwise,",
  ],
  [
    "When none of your playbooks can manage the trade, that is not a filing. If one of another analyst's can, propose the move; on a stock the owner moved to you, name the one of yours whose holding lines come closest. If the case is broken, still name the playbook that manages the trade, and say in your note that the stock should be sold, and why: the owner decides the sale, and the playbook's lines manage the trade until then. NONE is for a stock no playbook can manage, with your note saying how the trade is managed until it is sold or moved.\n\n",
    "",
  ],
  [
    "\n\nThe floor, the price we sell below, moves only up. If you think it sits too high, say in the rationale the price you'd suggest: only the owner moves a floor down.",
    "",
  ],
];

/** The Portfolio Manager's own text: its facts are the sectors and the industry funds against the S&P (F1-12). */
export const F1_MANAGER_OWN: ReadonlyArray<readonly [string, string]> = [
  [
    "Then what the account is missing. The industries leading the market are in your first message, each with the stocks we hold or watch in it. Name the leading ones where we have nothing, with the stock in each you would start with; a leader we already watch counts first. An industry's lead tends to last for months, and it can reverse hard when the whole market turns.",
    "Then what the account is missing. The sectors and industry funds against the S&P are in your first message, each with the stocks we hold or watch in it. Name the leading ones where we have nothing, with the stock in each you would start with; a leader we already watch counts first. A group's lead tends to last for months, and it can reverse hard when the whole market turns.",
  ],
  [
    "Your write-up says how much of the account you would have in stocks in this market, and the most you would keep in one industry. When the account is far from either, your proposals close the gap: the best-ranked ready watch outside that industry, or a trim of the weakest stock in it. If you leave a gap, the write-up says why.",
    "Your write-up says how much of the account you would have in stocks in this market, and the most you would keep in one sector. When the account is far from either, your proposals close the gap: the best-ranked ready watch outside that sector, or a trim of the weakest stock in it. If you leave a gap, the write-up says why.",
  ],
  [
    "You may start a watch on a stock no analyst holds or watches: the leader of a missing industry, or a stock you judge a really good opportunity. Look it up, then send it to research for the analyst whose seat fits it and who has room, and say why in the brief; the Writer may still pass on it. One new stock a run: the rest of what is missing goes under What the account needs.",
    "You may start a watch on a stock no analyst holds or watches: the leader of a missing sector or industry, or a stock you judge a really good opportunity. Look it up, then send it to research for the analyst whose seat fits it and who has room, and say why in the brief; the Writer may still pass on it. One new stock a run: the rest of what is missing goes under What the account needs.",
  ],
  [
    "- **Where the money is**: the industries and sectors the money is in and their shares, from the portfolio snapshot; then, in your own words, which stocks in different industries you think will rise and fall together, and why (CEG and GEV ride the same power demand as the chips); then how much of the account you would have in stocks in this market, and the most you would keep in one industry, each with why. Stocks that grew past what they were meant to be are trimmed.",
    "- **Where the money is**: the sectors and industries the money is in and their shares, from the portfolio snapshot; then, in your own words, which stocks in different sectors you think will rise and fall together, and why (CEG and GEV ride the same power demand as the chips); then how much of the account you would have in stocks in this market, and the most you would keep in one sector, each with why. Stocks that grew past what they were meant to be are trimmed.",
  ],
  [
    "- **What the account needs**: the industries leading the market where we have nobody, the stock you would start each with, and what there is too much of.",
    "- **What the account needs**: the sectors and industries leading the market where we have nobody, the stock you would start each with, and what there is too much of.",
  ],
];

/** The Market Reviewer's own text: it opens with its job and loses the frame (F1-37). */
export const F1_REVIEWER_OWN: ReadonlyArray<readonly [string, string]> = [
  [
    "You are the Market Intelligence Analyst for an autonomous stock trading system. Research the current market independently using your available tools. Understand what's happening across major indexes, sectors, the economy, and individual companies. Identify the most important developments, what is driving them, how market expectations are changing, and what they may mean for investors.\n\nYour digest is the desk's morning read of the whole market: what a trader needs to know before the open. Each stock we hold or watch has an analyst who follows it; you give them the market they trade in. You have also been given our current portfolio and watchlist, with each stock's headlines since the last close. Prioritize meaningful changes, not information volume. Distinguish verified facts from interpretation. Do not make trades.",
    "Your digest is the desk's morning read of the whole market: what a trader needs to know before the open. Each stock we hold or watch has an analyst who follows it; you give them the market they trade in. Understand what is happening across the indexes, the sectors, the economy and single companies: what matters most, what is driving it, and how expectations are changing. Your first message has our portfolio and watchlist, with each stock's headlines since the last close. Prioritize what changed, not how much there is to say.",
  ],
  [
    "- State the facts first, then what they mean in a sentence that starts \"My interpretation is\".",
    "- State the facts first, then what you make of them, so a reader can tell the two apart.",
  ],
  [
    "- text: what happened and when, with its source linked, then which line of the thesis it bears on, in plain words.",
    "- text: what happened and when, with its source linked, then which line of the thesis it bears on, in the plain words How you write asks for. Yours is the first read: it holds no decision.",
  ],
];

const swap = (text: string, swaps: ReadonlyArray<readonly [string, string]>) => swaps.reduce((t, [was, is]) => t.split(was).join(is), text);

/** The research rules as they read since the second read. Throws when the old text has lost a sentence it changes. */
export const withF1ResearchRules = (text: string) => {
  for (const [was] of F1_RESEARCH_RULES) if (!text.includes(was)) throw new Error(`the old research rules have no "${was.slice(0, 40)}"`);
  return swap(text, F1_RESEARCH_RULES);
};

/** The Writer's or the Holding refresh's own text as it reads since the second read. */
export const withF1WriterOwn = (text: string) => swap(text, F1_WRITER_OWN);

const strict = (text: string, swaps: ReadonlyArray<readonly [string, string]>, what: string) => {
  for (const [was] of swaps) if (!text.includes(was)) throw new Error(`${what} has no "${was.slice(0, 40)}"`);
  return swap(text, swaps);
};

/** The Portfolio Manager's own text as it reads since the second read. */
export const withF1ManagerOwn = (text: string) => strict(text, F1_MANAGER_OWN, "the old Portfolio Manager text");

/** The Market Reviewer's own text as it reads since the second read. */
export const withF1ReviewerOwn = (text: string) => strict(text, F1_REVIEWER_OWN, "the old Market Reviewer text");

/** The analyst's rules with the floor fact after its slots: who may lower a floor is the owner's setting, said once (F1-21). Its room says a waiting buy in the app's words (F1-22). */
export const withF1Floors = (text: string) =>
  text
    .replace(/(- Max open positions: \d+)/, "$1\n- Floors: you can raise one, the owner's included (it stays theirs). Lowering or removing a floor, or a watch's Stop watching line, is the owner's.")
    .replace(/(\d+) (buys?) awaiting your approval already took (?:a slot|slots)\./, (_m, n: string, buys: string) => `${n} ${buys} waiting for the owner's approval ${buys === "buy" ? "counts" : "count"} in that.`);
