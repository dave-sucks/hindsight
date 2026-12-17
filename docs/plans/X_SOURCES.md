# X as a source: how a trader uses it, and how it fits

> Written Dec 14, 2026, for the owner's question: how would a trader use X to
> form a view on a stock, find new ones, or know what not to buy, and how would
> that fit Hindsight? A fresh look, trader first. A decision document, not a
> build plan. Prices were read on the vendors' own pages on Dec 14, 2026. A
> number we could not check says so.

**The short answer.** A good trader uses X for five jobs: finding out fast why a
stock moved, hearing from people who know an industry, finding the bear case,
spotting when a stock is too crowded to buy, and finding new names to research.
The research backs the bear-case and crowding jobs best: **X is most useful for
knowing what not to buy, and when not to chase.** It is weakest as a buy signal,
because the loudest accounts are mostly wrong. In Hindsight it is one tool that
searches X, given to the agents that research, plus a few sentences on how a
trader reads X. The owner keeps two settings: whose posts he trusts, and a
monthly spending cap. X's own API makes this cheap: about $0.005 a post, so tens
of dollars a month.

## 1. How a trader uses X

| Job | What the trader does | Example |
|---|---|---|
| **Why did it move?** | A stock jumps or drops. Before any article, X has the reason, or the rumor: a reporter's scoop, a company post, a leaked memo, a big seller | "$XYZ −8% premarket, what's going on?" X shows a short seller's report went up 40 minutes ago |
| **Ask the experts** | Follows people who know one field better than any analyst: doctors on trial data, chip supply-chain people, power engineers, accountants who read footnotes. Reads them on the one point the case depends on | A clinician explains why a drug's side-effect data is worse than the headline says |
| **Find the bear case** | Before buying, searches for the best argument against. Short-seller reports, accounting threads, dilution and insider-selling posts all show up on X first | A thread shows the company's "backlog" counts orders that can be cancelled free |
| **Check the crowd** | Before buying, asks: is everyone already in? A stock the whole feed loves, after a big run, is one to wait on, not chase | Mentions are 5 times normal and every post is a screenshot of gains: wait for the pullback |
| **Find new names** | Watches a few skilled traders and specialists for names and themes the market hasn't caught yet. Puts them on a watchlist to research, never buys on the post | Three supply-chain accounts start talking about the same cooling-parts maker |
| **Read the market's mood** | At the extremes (panic or euphoria across the whole feed) leans the other way | After a 3-day selloff, the feed is all "crash coming": often near a low |

What a good trader does **not** do with X: buy because many people mention a
stock, follow someone because they have many followers, copy someone's entry, or
trade a rumor before it is confirmed.

## 2. What the evidence says

| Finding | Source | What it means for a trader |
|---|---|---|
| Stocks Robinhood users bought most each day did 4.7% worse than the market over the next 20 days | Barber, Huang, Odean, Schwarz, Journal of Finance 2022 [1] | When attention piles into a stock, don't chase it |
| Across StockTwits, Twitter and Seeking Alpha (2012–2021), more **attention** on a stock predicts a **lower** return the next day; more **positive tone** predicts a **higher** one | Cookson, Lu, Mullins, Niessner, "The Social Signal", Journal of Financial Economics 2024 [2] | How much people talk is a warning; what informed people say can help. They are different things |
| Market-wide social mood follows recent moves and then reverses, mostly after sharp drops | Same authors, "Market Signals from Social Media", working paper 2025 [2] | Panic across the feed is a contrarian hint for the whole market |
| Of 29,000 StockTwits accounts, 28% gave advice worth +2.6% a month; 56% were anti-skilled (−2.3% a month). The worse ones had **more** followers | Kakhbod, Kazempour, Livdan, Schürhoff, "Finfluencers" [3] | Follower count points the wrong way. A small, checked list beats the popular accounts |
| Written arguments on Seeking Alpha (articles and comments) predicted returns and earnings surprises over three months | Chen, De, Hu, Hwang, Review of Financial Studies 2014 [4] | A reasoned post from someone who did the work carries information; a cashtag doesn't |
| Activist short-seller reports: targets fell about 11% over three days and about 14.5% after two months (market-adjusted) | HEC Paris study of Citron, Muddy Waters, Glaucus and others [5] | A short report on a stock we own or watch is real news, and it usually lands on X first |
| Companies may announce material news on social media if investors are told where to look | SEC report, Apr 2, 2013 [6] | Some company news is an X post before it is a press release |
| Across tracked X and StockTwits calls, about 50.7% of bullish calls won; viral X trade calls lost 61% of the time (methods not checked) | Tradestie [7]; Daytrading.com [8] | A random tip is a coin flip, at best |

The pattern across all of it: **talk volume is a warning, informed argument is
evidence, and no single post is a trade.**

## 3. What a trader would want from Hindsight

Put the jobs next to what our agents already do:

| Trader's job | Who in Hindsight does that work today | What it's missing |
|---|---|---|
| Why did it move? | The Market Reviewer at 9:00 (it notes big moves and says why, or that it couldn't find why); a trigger run when a stock crosses a line | X. Its web search can't list posts. Today it says "couldn't find why" when X would have the answer |
| Ask the experts | The analyst's look and the Writer, on the line the case rests on | A way to read what informed people say on that line, and whose word to trust |
| Find the bear case | The Writer (bull and bear case), the analyst's look before a buy | Short reports and red-flag threads, which surface on X before the web |
| Check the crowd | The analyst deciding whether to buy at the trigger | How much a stock is being talked about against its usual. No agent can see it today |
| Find new names | Discovery (the owner's pastes and the hunters) | A search over the accounts the owner trusts, instead of a paste |
| Market mood | The Market Reviewer's digest | The feed's mood at extremes |

Every gap is the same missing thing: **an agent can't read X.** Give it that,
teach it how a trader reads X, and let the owner say whose posts count.

## 4. How it fits: one tool, two settings, a few sentences

This fits the way Hindsight is built (a tool, context, training, owner's
settings) with nothing new in between.

**A tool: `search_x`.** One job: search X's last 7 days.
- Asks for: a search (a cashtag, words, or both), and optionally "only the
  owner's trusted accounts".
- Returns: the posts as rows (who, when, the post, its likes and reposts, its
  link), newest first, up to a page; and how many posts mentioned the stock each
  day this week against its daily usual. The usual is a fact with a number, the
  way the stock table shows volume against its average. The agent judges what it
  means.
- Built on X's own recent search and post counts, read through our server, so
  every link is exact and an agent's note can cite it as the source pill.
- Refuses only what the owner's spending cap forbids, and says so.

**Who gets it.**

| Agent | What it uses it for |
|---|---|
| The Market Reviewer | Why a stock in the book moved; short reports and company posts overnight; the market's mood |
| An analyst's look (morning and trigger runs) | Before a buy: the bear case and the crowd check. On a holding: what informed people say about the line the case rests on |
| The Writer | The bear case when writing a thesis |
| The chat and the discovery hunters | New names from the trusted accounts; checking a pasted post |
| The look back | Which trusted accounts' ideas worked, said in words |

**Two owner's settings.**
- **Trusted accounts:** handle, one line on why, and optionally which analyst's
  space. No tiers, scores or weights: on the list or off it.
- **Monthly X spend cap:** a dollar figure. The tool stops at it and tells the
  agent. A hard stop the owner owns, like every other.

**Training: how a trader reads X.** A few sentences in the shared research rules
(the same for every agent that searches), not rules in code:
- Talk is a warning, not a reason. A stock talked about far more than usual,
  after a run, is one to wait on.
- Look for the argument, not the count. One post from someone who knows the
  field outweighs fifty cashtags.
- One post repeated by ten accounts is one view.
- A rumor is not news until a primary source confirms it. Check the company, the
  filing or a reporter before calling it an event.
- A short seller's report on a stock we own or watch is news: read it against the
  case.
- Before a buy, search for the best case against it.

When a crowd check matters more to one style than another (a pullback buyer
cares more than a long-term holder), that sentence goes in that playbook's own
words, written by the owner's playbook work, not in the shared text.

**What stays out.** No "X score", no buzz ranking, no situation raised by a post
count, no code that wakes a run because many accounts posted. Those are code
making a trader's call. If the owner later wants a trigger like "Review if talk
about it is 5 times normal", that is a trigger measure he chooses to save, the
same for every stock (open question 5).

**What it would look like.** Two made-up examples of notes the agents would
write.

The analyst at its buy line, deciding not to chase (67 words):

> Acme Power hit our buy line at $84, but I'm not buying today. Talk about it on
> X is five times its usual this week ([x.com](https://x.com/i/status/1)), and
> most posts are people who bought after the 35% run since October. Crowded
> stocks usually lag for a few weeks. The business case holds: its order book grew
> 40% last quarter. I'm moving the buy to the 50-day average, near $76.

The Market Reviewer, before the open (67 words):

> A short seller, Example Research, posted a report on Acme Power at 7:10 this
> morning ([x.com](https://x.com/i/status/2)). It says the order book counts
> orders customers can cancel for free, which would make its growth smaller than
> it looks. That is the line our case rests on. The
> company has not answered yet. The stock is down 9% before the open, on more
> than three times its usual early volume.

## 5. How to read X: the options

Our assumption, not measured: a busy market account writes about 10 posts a day,
3 of them naming a stock. A search page holds up to 100 posts.

| Way | Price | Rough month | What you get | Verdict |
|---|---|---|---|---|
| **X API, pay-per-use** (X's own) | $0.005 a post read; post counts $0.005 a request; no subscription; up to 3M reads a month [9] | 20 searches a day of ~50 posts: ~$150. Trusted accounts only, 20 handles: ~$10–30 | Every post with text, time, author, link; counts by day; last 7 days [10] | **Use this.** Cheapest legal way, exact links, the agent reads the posts itself |
| **xAI Grok API, `x_search`** | $5 per 1,000 posts fetched, plus tokens (grok-4.7: $2 in, $6 out per million) [11] | Similar per post, plus a model run per search | A Grok model's answer with links; up to 20 handles per search; no post list [12] | Good for open questions ("who's right about GLP-1 suppliers?"), which the owner does on grok.com. Our agents run on other models, so it would be an agent inside an agent |
| **Third-party X APIs** | ~$0.15 per 1,000 posts (competitors' figures) [13] | A few dollars | Like X's API | Out: we found no license from X, and X's terms ban scraping without consent [14] |
| **Scraping** | — | — | — | Out: against X's terms, which name $15,000 per million posts a day as damages [14]; breaks every few weeks |
| **Manual paste** | $0 | His time | The post he chose | Keep it. A pasted post's link already becomes the thesis's source ("From <link>") |

## 6. Tracking who is right on X

The product idea: follow 100 accounts, log every call, compute win rates, find
the skilled few. The research says the skilled few exist (28% in the Finfluencers
study [3]) but are hard to find, and that follower counts point the wrong way.

**Inside Hindsight, the useful version is small.** Every stock that reached the
watchlist from a post carries the post's link, and every thesis is already graded
5, 20 and 60 trading days later against the S&P. The look back reads that by
account and says in words which trusted accounts' ideas worked. The owner drops
the ones that didn't. That is a grade on the trusted list, using what we have.

**As a product of its own, not yet.** What makes it hard:

| Problem | Why |
|---|---|
| Vague calls | "Love this setup" has no entry or exit |
| Deleted losers | People delete bad calls; a look back at old posts sees only survivors |
| A rising market | Most longs win in a bull market; a call must beat the S&P to count |
| Echoes | Ten accounts repeating one post are one call |
| Small samples | At 30 calls a 50% win rate is uncertain by ±18 points (our arithmetic) |
| A crowded field | Tradestie, Since This Call and The Influencer Signal already sell this [7][15] |

A cheap test if he wants one later: one account's last 3,200 posts cost about $16
to read [9][16], and our daily prices go back to Nov 2025, so a year of its calls
can be graded once before anything is built.

## 7. Order of work

Each PR is one layer, and each says what earns the next.

| # | Layer | Change | What earns the next |
|---|---|---|---|
| 1 | Owner's settings (this week) | Trusted accounts (handle, why, space) and the monthly X spend cap, on Settings | He fills 15+ accounts and sets a cap |
| 2 | A tool | `search_x` on X's recent search and counts, given to the Market Reviewer and the chat | Two weeks: searches a day, the bill, and how often the reviewer's "couldn't find why" turned into a reason |
| 3 | Training | How a trader reads X, in the shared research rules; a short seller's report counts as news in the Market Reviewer's instructions | Four weeks: notes citing X, and how often an analyst's look changed its call on what it read |
| 4 | A tool's reach | `search_x` for the analysts' looks, the Writer, the hunters and the look back | Buys waited on for crowding, graded 20 days later against buying at the line |

## 8. Questions for the owner

1. Is "X is best for what not to buy and when not to chase" the use you want first? (Recommend yes.)
2. Read X through X's own API, with a monthly cap you set? (Recommend yes, start at $50.)
3. One `search_x` tool for every agent that researches, starting with the Market Reviewer and the chat? (Recommend yes.)
4. Keep the trusted list to handle, why and space, with no scores? (Recommend yes.)
5. Want a trigger you can save, "Review if talk about it is 5 times normal"? (Recommend not yet: see what the agents do with the counts first.)
6. Build the who-is-right-on-X tracker as its own product now? (Recommend no.)

## Sources

1. Barber, Huang, Odean, Schwarz, "Attention-Induced Trading and Returns: Evidence from Robinhood Users", Journal of Finance 77(6), 2022 (econpapers.repec.org RePEc:bla:jfinan:v:77:y:2022:i:6:p:3141-3190).
2. Cookson, Lu, Mullins, Niessner, "The Social Signal", Journal of Financial Economics 158, 2024 (ideas.repec.org/a/eee/jfinec/v158y2024ics0304405x2400093x.html); "Market Signals from Social Media", working paper (cfet.frankfurt-school.de).
3. Kakhbod, Kazempour, Livdan, Schürhoff, "Finfluencers", CEPR DP20204 (cepr.org/publications/DP20204); SFI summary (sfi.ch).
4. Chen, De, Hu, Hwang, "Wisdom of Crowds", Review of Financial Studies 27(5), 2014 (econpapers.repec.org; summaries by Alpha Architect and CFA Institute; paper not read in full).
5. HEC Paris, "How activist short sellers move stock" (hec.edu/en/dare/economics-finance/how-activist-short-sellers-move-stock); London Business School study of 351 reports (london.edu).
6. SEC press release 2013-51 and report 34-69279 (sec.gov/litigation/investreport/34-69279.htm).
7. Tradestie social leaderboard (tradestie.com/apps/social/leaderboard/), the site's own figures.
8. Daytrading.com, "61% of viral trading calls on X result in losses" (prweb.com release); method not checked.
9. X API pricing (docs.x.com/x-api/getting-started/pricing, read Dec 14, 2026): pay-per-usage, no subscriptions; Posts: Read $0.005; Counts: Recent $0.005 a request; 3 million post reads a month; a post is billed once a UTC day.
10. X API search (docs.x.com/x-api/posts/search/introduction): recent search, last 7 days, available to all developers; 10 to 100 posts a request.
11. xAI pricing (docs.grok.com/developers/pricing): X Search "$5 / 1k posts, $10 / 1k profiles"; grok-4.7 $2.00 in, $6.00 out per million tokens.
12. xAI X search and citations (docs.grok.com/developers/tools/x-search.md, citations.md): `allowed_x_handles` up to 20; answers carry link citations; no per-post fields documented.
13. TwitterAPI.io's price as reported by api.sorsa.io and getxapi.com (competitors; not checked on its own page).
14. X's terms on scraping and the $15,000-per-million-posts clause, as reported by NBC, Engadget and the Knight Institute; x.com/tos not read directly.
15. Since This Call (producthunt.com), The Influencer Signal (buttondown.com/finsig): marketing pages only.
16. X API timelines (docs.x.com/x-api/posts/timelines/introduction): "Up to 3,200 most recent Posts".
