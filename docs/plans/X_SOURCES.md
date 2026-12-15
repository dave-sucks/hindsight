# X accounts as a source: the research

> Written Dec 14, 2026, for the owner's question: can posts from trusted X
> accounts reach the agents, can "15 accounts on one stock this week" mean
> something, and could tracking who is right on X be a product? A decision
> document, not a build plan. No code changes. Prices were read on the vendors'
> own pages on Dec 14, 2026, unless a line says otherwise. A number we could not
> check says so.

**The short answer.** Yes, and most of it is already built. X's own API is now
pay-per-use with no subscription, about a cent for two posts, so reading 20 to
100 trusted accounts costs $10 to $150 a month. Grok is no longer the only way.
The posts reach the Market Reviewer as one more fact, like the headlines it
already reads. It writes them up in a note with links, in words. Nothing in code
counts or weighs them. Who is right on X is worth grading, but start with what we
already grade, not a new product.

## 1. What Hindsight already has

**Notes with sources.** A note is a paragraph saved to one stock, several, an
analyst or the account (`SharedNote`, `lib/agent/shared-notes.ts`). Its links
are markdown in the text. A link whose text is a site's name is drawn as the
citation pill (`lib/citations.ts`), and x.com already has its own icon
(`components/chat/SourceChip.tsx`). So a note can cite a post today. Of the 46
shared notes saved so far, none links to X.

**Activity.** Every stock has one list of what happened and who said what
(`lib/thesis/activity-feed.ts`). Every agent reads it through one filter
(`activityRead`, `lib/agent/stock-context.ts`): the last 45 days, including the
newest 3 news notes of medium or high impact. A note is one line, titled by the
app ("News by the Market Reviewer"), with the writer's paragraph under it.

**The Market Reviewer's notes.** At 9:00 ET it reads the market and writes the
digest plus one note per event on each stock it touched, often several stocks a
morning (`lib/agent/market-reviewer/run.ts`, its record in
`lib/agent/engine/agents/market-reviewer.ts`). Each note has an impact (how soon
the analyst should look) and an effect (stronger, weaker, neutral). It runs on
OpenAI's model with OpenAI's web search. That search is not an X search: it
cannot list what given accounts posted. The closest thing it already reads is
`headlines` (`lib/agent/context/headlines.ts`): each held or watched stock's news
since the last close, filed under the stock, with a count line. That loader is
the pattern for X posts.

**The `note` trigger measure.** An owner's trigger, "Review if the Market
Reviewer writes a high note on it", wakes the stock's analyst
(`lib/agent/triggers/condition/measures/news.ts`). Only a high note fires it.
The reviewer keeps high for something that happened at the company (guidance, a
deal, a filing). A broker's view is medium at most. A medium note starts nothing;
the analyst reads it at its next look.

**Discovery's paste.** The owner pastes a post into the chat. The chat sends the
stock to the Writer with `source_link`
(`lib/agent/tools/dispatch-thesis-research.ts`). The thesis is saved with source
kind `OUTSIDE_IDEA` and the line "From <link>." on its first Activity line
(`ideaSourceLine`, `lib/agent/run-thesis-writer.ts`). Four theses came this way
since Nov 17; none from an X link. The scout roster
(`docs/discovery/scout-roster.md`) lists 46 handles by theme; 42 are marked
unscored.

**The look back.** Fridays at 5 PM it reads the week and grades the hunters'
picks (`docs/guide/agents/look-back.md`). Grading is `gradePick`
(`lib/discovery/pick-grades.ts`): bought at the next open, held 5, 20 and 60
trading days, against SPY the same days, from our own `DailyPrice`. The Theses
tab grades every thesis the same way (`lib/performance/theses.ts`). `DailyPrice`
holds 5,662 tickers from Nov 10, 2025 to today.

**What was deleted, so we don't rebuild it.** The Signals pipeline ran a
morning sweep (Perplexity searches), monitors (on the book, on web domains, on
emails), and a router. The router gave each news item a relevance score per
analyst from ticker, sector and theme overlap, and a morning brief and
`read_signals` fed the top items to the agents (`docs/INTELLIGENCE.md`). Code
decided what each analyst saw. It was paused on Jun 1, 2026 ("kill the noise
pipeline", #361), its producers deleted in #658 and `read_signals` in #867
(`docs/plans/SIGNALS_REDESIGN.md` §0). Separately, a Grok `twitter_search` tool
was deleted on Nov 8 (#940): no key was ever set, and the xAI API it called was
retired, so every call failed. The rule from both: the agent reads facts and
judges; code never scores or routes them.

The playbook already learned one thing about X the hard way
(`docs/DISCOVERY_PLAYBOOK.md`, "Convergence is TWO metrics"). The name the most
traders agreed on in one sweep, TENX, was a $0.5B coin-flip drug readout, the
shape our rules exclude. **Many accounts on one stock measures attention, not
edge.**

## 2. Ways to read X posts

Our assumption for cost, not measured: a busy market account writes about 10
original posts a day, about 3 of them naming a stock by cashtag ($NVDA). Costs
are for a 30-day month. For Grok we also assume a call reads about 100 posts and 40,000 tokens; the model decides, so this is a guess.

| Way | Price | 20 handles daily | 100 handles daily | Speed | What you get | What you don't |
|---|---|---|---|---|---|---|
| **X API, pay-per-use** (X's own) | $0.005 a post read, $0.010 a user read; no subscription; capped at 3M post reads a month [1] | All posts: ~$30. Cashtag posts only: ~$9 | All: ~$150. Cashtag only: ~$45 | Seconds a call (not measured) | Each post: its text, time, author, link. Engagement counts on request (not re-checked today) | Nothing older than 7 days in recent search [2]; deleted posts are gone |
| **xAI Grok API, `x_search` tool** | $5 per 1,000 posts fetched, $10 per 1,000 profiles, plus the model's tokens (grok-4.7: $2 in, $6 out per million) [3] | ~$13–18 (1 call a day; 20 handles is the most per call [4]) | ~$65–90 (5 calls a day) | A model run, tens of seconds (not measured) | The model's answer with citation links (`x.com/i/status/…` in the docs' examples) [5] | No post list: no text, time or counts per post [5]. The model picks which posts to read, so its count is not a census. Rate limits not stated |
| **Third-party X APIs** (TwitterAPI.io and others) | ~$0.15 per 1,000 posts (competitors' figures; not checked on its own page) [6] | ~$1 | ~$5 | Seconds | Like X's API | Permission. We found no license from X for them; X's terms ban scraping without written consent [7]. Out |
| **Licensed enterprise data** (X Enterprise, and analytics vendors that buy from it) | Custom quote only [8] | n/a | n/a | Real time | Every public post | A public price. Built for companies, not one owner. Out |
| **Manual paste** | $0 | The owner's time | Not practical | When he pastes | Exactly the post he chose | Coverage. Works today (section 4) |
| **Scraping** | — | — | — | — | — | Out. X's terms forbid crawling or scraping without consent and name $15,000 per million posts read in a day as damages (reported by NBC and others [7]); logins and rate limits break scrapers every few weeks |

Other facts from the docs:
- X's recent search reaches 7 days back; full-archive search (back to March
  2006) is open to pay-per-use [2]. A user's timeline reaches their 3,200 most
  recent posts [9].
- X bills a post once a UTC day however many times it is read [1].
- Grok's `x_search` takes `allowed_x_handles` (up to 20), `from_date`,
  `to_date`, and image and video reading [4]. The old Grok "Live Search" is gone;
  calls to it return an error (reported by LangChain's docs and a Make forum
  thread [10]; xAI's own pages no longer mention it).

**What this means.** X's own API is the cheapest legal way, gives every post
with its exact link, and fits a loader (a fact the agent reads). Grok is better
at the open question ("who's been right on GLP-1 suppliers?"), which is
discovery work the owner already does on grok.com.

## 3. The trusted-accounts list, an owner's setting

**The smallest version.** One list on the owner's account. Each row has three
things:

| Field | What it is |
|---|---|
| Handle | `@name` on X |
| Why | One line, in his words: what they know and why he trusts them |
| Space | The analyst whose stocks they cover, or blank for the whole account |

**Where it shows.** Settings, one table he edits. Each handle's posts show in the
Market Reviewer's run Context with the handle and its "why".

**Who reads it.**
- The X posts loader (section 7, PR 2) reads posts from these handles only.
- The Market Reviewer reads those posts, each with the handle's "why", so it
  knows whose words it is reading.
- The discovery chat gets the list as context, so a pasted post from a listed
  handle reads as one, and the discovery prep skill can put the handles into the
  Grok prompts the owner runs (up to 20 per `x_search` call [4]).

**What I would not add.** No tiers, scores, weights, follower counts, win rates
or "core / watch / muted" labels. The scout roster's tiers and its "signal =
scouts × track record" formula retire when the list moves into Settings. A
handle is on the list or off it. Whether a handle earned its place is the look
back's call in words (section 6), and the owner's click.

This is a new setting, so it gets its from-scratch review before it is built
(does it matter, for what, who sets it, where it shows).

## 4. Posts as sources and Activity

**Today.** A pasted post becomes a source two ways. (1) The chat sends the stock
to the Writer with the post as `source_link`; the thesis says "From <link>." and
is graded like any thesis. (2) The owner asks the chat to write a note citing the
post; the link draws as the x.com pill. A post the Market Reviewer reads (after
PR 2) is cited the same way, as its headlines are.

**What's missing.** Little.
- The pill says "x.com", not the handle. Showing `@name` would help the owner
  see whose post it is at a glance (a small UI change, optional).
- Nothing groups results by handle (section 6, v0).

**Should a post ever be its own Activity line?** No. **Recommend: a post is only
ever a source on a note**, an agent's or the owner's.
- Activity is what happened to our case and who said what about it. A post is
  someone else's input, not ours.
- The app titles lines and never writes paragraphs. A raw post as a line would be
  a stranger's paragraph, unread by anyone.
- Fifteen posts would be fifteen lines, pushing reviews out of the 45-day read.
  That is the old Signals feed again.
- One note can cite fifteen posts. The analyst reads one paragraph that says what
  they add up to.

## 5. "15 trusted accounts posted on one stock this week"

**How the agent sees it.** The loader lists, under each held or watched stock,
the trusted posts that name it since the last close: handle, time, first line,
link. It also lists the last 5 trading days, so the reviewer sees the week. A
line like "11 posts from 7 accounts" is a fact, as the headlines' count line is;
it decides nothing. The Market Reviewer reads them against what the case rests
on and writes a note when they add something: how many accounts, which way, who
says what, and whether it is news or talk about news.

**How the owner's trigger wakes the analyst.** Only through a high note, and
high means something happened at the company. Fifteen people talking is not an
event. So the reviewer's rules make X talk medium at most, like a broker's view.
The analyst reads it at its next look (the newest 3 medium or high notes are in
every read). If a post reports a real event (a company's own statement, a filing,
an order), the reviewer checks it on the web and the event is what makes the note
high, not the number of posts.

**Why no count or weight in code.** A count that starts a run is a router: code
deciding which stock gets looked at, by a number. That is what was deleted. It
would also wake looks on the TENX kind of crowding. A desk's morning note says
"the Street is crowded into this one" in words, and the portfolio manager judges.
If the owner ever wants talk alone to wake a look, that is his setting to add,
the same for every stock (open question 4).

**The note the Market Reviewer would write** (made-up stock and posts, 69 words):

> Fifteen of our 40 trusted accounts posted on Acme Power (ACMP) this week, 12
> for it and 3 against ([x.com](https://x.com/i/status/1)) ([x.com](https://x.com/i/status/2)).
> Nine of the 12 repeat one post from Monday saying a utility doubled its turbine
> order. The company has not confirmed it. That would bear on the backlog line
> our case rests on, but nothing has happened at the company yet. The three
> against point to the 35% run since October.

Saved with impact medium and effect neutral.

## 6. The calls ledger: win rates as a product

**v0 costs nothing new.** Every thesis from a pasted post already carries its
link and is already graded at 5, 20 and 60 trading days against the S&P. A filter
on the Theses tab by the handle in that link is the first ledger. Today it has 4
rows and none from X, so the first job is pasting posts through the chat, not
building.

**v1, the smallest real version.** One table: handle, ticker, direction (long or
short), date, post link. An agent reads each listed handle's posts once a week
and writes a row only for a clear call ("buying $X", "short $Y"). The look back
grades each row with `gradePick` against our own `DailyPrice`, against the S&P
and against the stock's industry fund. A one-off test before any of that: read
one handle's last 3,200 posts (about $16 a handle at $0.005 [1][9]) and grade the
past year's calls, which `DailyPrice` covers back to Nov 2025.

**What it would show the owner.** Per handle: calls, how many beat the S&P at 20
and 60 days, by how much on average, next to the same numbers for every call on
the list, and how sure we can be. The look back says in words who to add or drop.

**What is hard.**

| Problem | Why it matters | What we'd do |
|---|---|---|
| Vague calls | "Love this setup" is not a buy. No entry, no exit | Grade from the next open, fixed days, as picks are. Skip what isn't a call |
| Deleted losers | People delete bad calls | Grade from our row, written the week it was posted. A back-test of old posts only sees survivors |
| Picking the list after the fact | We trust handles because they look right now | Grade only calls made after a handle joined the list |
| A rising market | In a bull market most longs win. Tradestie's tracked calls win 50.7% overall [11] | Grade against the S&P and the industry fund, never raw wins |
| Echoes | Ten accounts repeating one post are one call | The earliest post is the call; the rest are counted as echoes |
| Small samples | At 30 calls, a 50% win rate is ±18 points at 95% (our arithmetic) | Show the range. No verdict under ~50 calls |

**How others do it.**
- **Kakhbod, Kazempour, Livdan and Schürhoff, "Finfluencers"** (29,000 StockTwits
  accounts, 2013–2017): 28% were skilled (+2.6% a month after their calls), 16%
  unskilled, and 56% anti-skilled (−2.3% a month). The worse ones had more
  followers [12].
- **Chen, De, Hu and Hwang, "Wisdom of Crowds"** (Review of Financial Studies,
  2014; Seeking Alpha, 2005–2012): the tone of written articles and comments
  predicted returns and earnings surprises over three months [13]. Long written
  arguments carried information; that is closer to a thesis than to a post.
- **Tradestie's leaderboard** scores StockTwits and X calls at 1, 7 and 30 days;
  the top accounts show 80–90% wins on 20 to 35 calls, and all calls 50.7% [11].
  Since This Call and The Influencer Signal sell the same idea [14]. A review of
  viral X trade calls by Daytrading.com found 61% lost (method not checked) [15].

**Verdict.** Not in the core product yet, and not a side product yet. The
research says most loud accounts lose and the skilled minority is hard to spot
without years of calls. Leaderboards already exist and are crowded. What earns a
place now is v0: grade the posts we paste, by handle, with what we have. If after
three months a few handles' calls clearly beat the S&P on 50 or more calls each,
v1 and then a side product are worth a real review.

## 7. Order of work

Each PR is one layer. Each says what the next review reads to decide whether the
next one is earned.

| # | Layer | The change | What earns the next one |
|---|---|---|---|
| 1 | An owner's setting (this week) | The trusted-accounts list on Settings (handle, why, space), seeded by the owner from the scout roster; the roster's tiers and formula retire | The owner keeps 15 or more handles on it. Proof: the count on Settings |
| 2 | Context | A loader of trusted posts naming a held or watched stock (since the last close, and the last 5 trading days), from X's recent search, filed under each stock like `headlines`; ticked on the Market Reviewer's record | Two weeks of runs: posts a morning, stocks with posts, and the month's X bill (expected under $50 at 20–40 handles) |
| 3 | Training | The Market Reviewer's instructions: how a desk reads trusted accounts (attention, not edge; one post repeated is one view; talk is medium at most; check a claimed event before calling it one) | Four weeks: notes citing X, how many an analyst's next look acted on, and high notes that came from X (expected 0) |
| 4 | A tool (only if 3 earns it) | v1 of the ledger: an agent writes clear calls weekly; the look back grades them | 50+ graded calls on a few handles, against the S&P |

The handle-filter on the Theses tab (v0) needs no PR of its own: it waits until
there are pasted X theses to filter.

## 8. Open questions for the owner

1. Read X through X's own API, pay-per-use, about $10–50 a month at 20–40 handles? (Recommend yes.)
2. Keep the trusted list to handle, why, and space, with no tiers or scores? (Recommend yes.)
3. Should a post ever be its own Activity line? (Recommend no: a source on a note.)
4. Should talk on X ever wake a look by itself? (Recommend no.)
5. Spend about $160 once to back-grade 10 handles' last year of calls? (Recommend after PR 3, not before.)
6. Build the calls ledger as a product now? (Recommend no.)

## Sources

1. X API pricing, docs.x.com/x-api/getting-started/pricing (read Dec 14, 2026): "pay-per-usage pricing with no subscriptions"; Posts: Read $0.005; User: Read $0.010; 3 million post reads a month; deduplicated within a 24-hour UTC day.
2. X API search, docs.x.com/x-api/posts/search/introduction: recent search, last 7 days, "Available to all developers"; full-archive back to March 2006, "Available to pay-per-use and Enterprise customers".
3. xAI pricing, docs.grok.com/developers/pricing (docs.x.ai redirects there): X Search "$5 / 1k posts, $10 / 1k profiles", billed per item fetched; grok-4.7 $2.00 in, $6.00 out per million tokens under 200k.
4. xAI X search, docs.grok.com/developers/tools/x-search.md: tool `x_search` on the Responses API; `allowed_x_handles` (max 20), `from_date`, `to_date`, image and video understanding.
5. xAI citations, docs.grok.com/developers/tools/citations.md: citations are URLs (examples `https://x.com/i/status/…`); no per-post text, time or engagement is documented.
6. TwitterAPI.io pricing as reported by api.sorsa.io/compare/twitterapi-io-pricing and getxapi.com (competitors; not checked on its own page).
7. X terms on scraping and the $15,000-per-million-posts clause, as reported by NBC (nbcwashington.com, "Why X's new terms of service…"), Engadget and the Knight Institute; x.com/tos not read directly.
8. X Enterprise API, docs.x.com/enterprise-api/introduction: custom contracts, sales form.
9. X API timelines, docs.x.com/x-api/posts/timelines/introduction: "Up to 3,200 most recent Posts".
10. LangChain xAI reference (reference.langchain.com/javascript/langchain-xai/tools) and community.make.com ("[410] Live Search Deprecated"); exact retirement date not confirmed on xAI's pages.
11. Tradestie social leaderboard, tradestie.com/apps/social/leaderboard/ (the site's own figures).
12. Kakhbod, Kazempour, Livdan, Schürhoff, "Finfluencers", CEPR DP20204 (cepr.org/publications/DP20204) and SFI summary (sfi.ch).
13. Chen, De, Hu, Hwang, Review of Financial Studies 27(5), 2014, pp. 1367–1403 (econpapers.repec.org; summaries by Alpha Architect and CFA Institute; the paper itself not read).
14. Since This Call (producthunt.com/products/since-this-call), The Influencer Signal (buttondown.com/finsig): marketing pages only, no results found.
15. Daytrading.com, "61% of viral trading calls on X result in losses" (prweb.com release; method not checked).
