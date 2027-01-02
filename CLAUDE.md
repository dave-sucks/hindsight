## NEVER add custom classes to ShadCN components. Use them as-is with only variants and sizes. Do not override styling with className overrides.

# CLAUDE.md — Hindsight Trading Platform

## What This App Is
An agent trader. Analyst agents research stocks, write and keep a thesis on
each, and decide when to buy, add, trim and sell, through Alpaca, paper and
live. Built for one owner now, marketed later.

## How every decision is made (read first, before any change)
Hindsight trades well because of its **training** (each agent's instructions,
the playbooks, the skills: how an expert trader researches and decides) and its
**context** (the facts in front of it). Not because of rules in code. It is
built the way a good agent framework is built, and Claude Code is the model:

| A good agent framework | Hindsight |
|---|---|
| A few general tools, each clearly described | buy, sell, trim, add, edit a trigger, write a note, the research tools |
| Instructions that teach how to work | each agent's `.md`, the playbooks, the skills |
| Context | prices, the position, the thesis, its Activity, the playbook, the book |
| Permissions the user sets, the same for every tool | the owner's settings: the approval switch, each trigger's On fire, an analyst's sizing and universe |
| Evals over many runs | the scored cases (`docs/PRINCIPLES.md` §7) |

**When an agent gets something wrong, in this order:**
1. What would an expert trader in that style have done, and why?
2. Did the agent have what that trader has: the facts (context) and the way of thinking (instructions, playbook, skill)?
3. Fix the one that was missing, and score it across cases, not only the one that failed. Scoring is the normal cost of this work, never a reason to fix it in code instead.
4. A reasonable call the owner disagrees with is not a bug: it is in the stock's Activity, for the owner and the look-back.
5. Something that must never happen is a setting the owner owns, applied to every action and every trigger the same way.

**Code never takes a decision away from an agent or overrules one, and never
makes one action, trigger, moment or stock behave differently from its general
rule (an "only when").** The hard stops are the owner's settings and what is
impossible (no shares to sell, no cash, an id that doesn't exist). On a
judgment call (where a floor goes, whether now is the time) a tool states the
consequence in its reply, in numbers, and the agent decides. An "only when"
rule found in the code is the owner's to keep or delete: a task on Hindsight
Issues, never a quiet fix.

**Every PR's first line says which layer it changes:** training, context, a
tool, or an owner's setting. A PR that adds an "only when" or a code condition
on what an agent may decide is not built without the owner's yes.

## Standing instructions for product work
For Hindsight product work, always ask: If this ships, which analyst will make what better investment decision, on which stock, at what moment, and why? Aim to beat SPY total return after costs and realistic delays. More trades are not the goal.

Start with one actual decision or a labeled simulation. Trace the mandate, evidence available then, what the analyst saw, its belief and confidence, valuation at that price, playbook, trigger and resulting action. Identify the first broken step. Try existing instructions, data routing, review timing, playbooks and triggers first. Require a demonstrated gap before adding tools, data or architecture.

Keep the same case through planning, implementation, reviews and handoffs. Replay before and after with identical information. Show a second case where the action should stay unchanged. Research, Watch, Pass, wait, buy, add, hold, trim and sell can all be correct. Separate analyst advice, owner overrides, clearance and fills. Preserve live approvals. State what changed, what remains unproven and how paper results will be compared. If only plumbing shipped, say so and keep the investment outcome open.

When recommending a strategy, name the opportunity, why it may exist, who owns it, the evidence that changes the opinion, the price or conditions that justify acting, and the evidence that would reverse it. Distinguish confidence in a business from attractiveness at a given price. Walk through entry, ongoing review, additions, trims and exit where relevant. A correct decision to do nothing is a valid outcome.

When proposing infrastructure, show a reproducible failure with today's system and the smallest missing capability. If it can be tested by manually supplying one fact or replaying a saved case, do that first. A measured correctness, reliability or cost problem can justify its own fix. Label it accurately. Keep a working paper example in scope for strategy changes. Do not build a new tracking system just to enforce these instructions.

At a handoff, leave one line in the existing task or PR: “When [event] happens, [analyst] currently [behavior]. With [change], it should [decision] because [evidence]. Verify with [case and control]. Remaining blocker [if any].” Reopen settled priorities only when new evidence changes the decision.

## Agents: how they're built (read before touching any agent)
An agent is five things, each with one home. If a change doesn't fit one of them, the design is wrong.
- **Instructions:** one file, `lib/agent/engine/agents/<agent>.md`, the same on every run. Shared text comes in only by import (`@rules.md`, `@research-rules.md`). No code writes instruction text.
- **Context:** reads the engine makes as tool calls before the model starts, listed on the agent's record (`calls`, `lib/agent/engine/agents/<agent>.ts`; `lib/agent/engine/calls.ts`): each runs through the tool's own code and goes in as an earlier call and its reply, so the agent sees the call that made it. Data, never rules. Bulky or optional data is a tool the agent calls itself.
- **Tools:** one job each, with only the fields the action needs; code fills what it knows. A tool refuses only what is impossible or what an owner's setting forbids, and says what to do instead.
- **Message:** written by whoever starts the run (you, another agent's brief, a trigger fire, a fill, the schedule).
- **When it runs:** `SCHEDULE` (`lib/agent/engine/schedule.ts`) or an event.

**Never:**
- patch one failure at the spot it happened, with a sentence, a refusal or a condition: find what the agent was missing (above), fix that, and score it;
- choose instruction text in code by a stock's state, the day or a setting (situations are the one case: a short skill file attached from the stock's facts, the part for a holding or for a watch; add nothing to them without the owner);
- put fields, variables or calculations in an agent's text;
- build agent-specific plumbing (a special loader path, a prompt builder, a flag one run reads);
- copy a shared rule into one agent;
- merge a change to what an agent is sent before it is scored: once per set of agent work, `--inputs-only` first, rescore only the cases whose request changed, 2 runs each (`docs/PRINCIPLES.md` §7).

More context for an agent = a tool call on its record. A new action = a tool. A new agent = a record, an `.md`, its up-front calls and a `SCHEDULE` line or event. Full version: `docs/PRINCIPLES.md`, the standard (both perspectives, where each sentence goes and how it is written), and the guide's "How an agent is built". The work is tracked on the Expert Review tracker.

## Triggers, situations and Activity (the map)
Read `docs/TRIGGERS.md` and the guide's concepts (`docs/guide/concepts/`: triggers, situations, theses, approvals) before touching any of these; `docs/guide/deep-dives/` walks a fire to a run and a proposal to a fill. What a change must not break:
- **For its levels, a stock has triggers and nothing else.** No plan, no price target of our own ("target" is Wall Street's number, `StreetConsensus`), no level columns, no code that stamps a buy, floor, target or review clock. "The buy" and "the floor" are names for kinds of trigger. What a buy expects (its playbook's `expectation`, priced by code at the buy and kept on its `Order`, `lib/agent/expectation.ts`) is a fact the row says, not a level: nothing trades on it. A trigger is a condition and an action (ENTER, ADD, TRIM, EXIT, REVIEW, STOP_WATCHING), and it means what it says whatever the stock's state: "Sell if" only on a stock we hold, "Stop watching" only on a watch; the other is refused with the fix, never converted (`actionProblem`, `lib/agent/triggers/condition/actions.ts`).
- **One condition shape:** `{ watch, is?, value?, variable?, settings? }`, or `{ match: "all", conditions }` ("and" only, one level deep; "either one" is two triggers). Each measure is one catalog entry in `lib/agent/triggers/condition/measures/`; nothing switches on a kind. A trigger reads as one sentence everywhere, from `condition/describe.ts`.
- **One write path:** `applyTriggerOps` (`lib/agent/triggers/ops.ts`), behind `edit_triggers` (add, edit by id, remove by id, each with a reason) and the UI alike. A price is a chart key (`{swingLow}`) or a live line, priced by code from the chart (`pricedTemplate`, `lib/agent/knowledge/playbooks.ts`), never a number typed from memory. Playbooks are the templates: the Writer's save writes a watch's playbook triggers; the floor comes with the buy (`place_trade`'s `sell_if_below`, or the playbook's floor priced by code) and is written at the fill (`armHeldLadderOnFill`, `lib/proposals/thesis-flips.ts`); After the buy puts on the holding's playbook triggers after every buy and add fill (`lib/proposals/after-buy.ts`).
- **Inherited rules:** a holding inherits its sell rules from its analyst (its Triggers tab) and the account (Settings → Triggers). Nothing stamps them onto the thesis, and the stock's own trigger beats every rule above it. The account's two market triggers (the S&P down or up 2% on the day runs the Portfolio Manager, `lib/agent/triggers/market.ts`) are inherited by no stock.
- **Triggers work like orders:** one fires when it becomes true, then not again until a 16:20 ET close pass finds it false (`shouldFire`, `lib/agent/triggers/evaluate.ts`). A buy or add never fires on a stale quote. The check runs every 5 minutes in market hours, plus the close pass. A filled trim or add uses up the stock's own trim or add triggers behind it (`lib/agent/triggers/filled.ts`).
- **On fire** (`lib/agent/triggers/fire-mode.ts`): Auto (`DO_IT`: the trade with no agent deciding; an agent then writes its reason, `lib/proposals/auto-writeup.ts`), Send to Agent (`ASK_NOW`: a trigger run now) or Flag for Review (`NEXT_MORNING`: a review's only; a trade says who decides, a review says when). Auto on a buy, add or trim is the owner's alone, on one stock. Every trade a fire leads to goes through the approval switch; every proposal waits the owner's `cardWaitDays` trading days (default 3) to that day's bell, and ends only on his answer, its analyst's take-back or its time; the close pass withdraws none (`lib/proposals/card-life.ts`). One trade per stock waits for the owner (`lib/proposals/one-card.ts`).
- **Situations** are why a stock is in front of its analyst now: `computeNeedsAction` (`lib/agent/needs-action.ts`) → `situationsFor` (`lib/agent/situations.ts`) → one short skill file each in `lib/agent/engine/skills/`, a paragraph for a holding and one for a watch. Derived at read time, never stored. A rule for a stock in a situation goes in its skill file, never in a prompt, and code writes none of its words.
- **Activity** is one list per stock (`lib/thesis/activity-feed.ts`); a proposal's steps come from its `Order`, which is the truth. Every agent reads it through `activityRead` (`lib/agent/stock-context.ts`), a filter over the last 45 days. The app gives each line it makes a title, never a paragraph (the scan in `lib/agent/voice.test.ts`). One paragraph per trade: inside a run the trade tools have no reason field, and the run's note on the stock becomes the proposal's reason (`putNotesOnRunProposals`, `lib/proposals/auto-writeup.ts`).
- **One place for each thing** (a stock's facts, `loadStockFacts`; the live price; sizing; the approval gate; the floor rule…): the list is in `docs/guide/architecture.md`. A second copy anywhere else is a bug.

## Where to put what (doc navigation)
| You want to... | File |
|---|---|
| **Learn what Hindsight is and how its parts fit (start here)** | **`docs/guide/README.md`**, one doc per agent and concept |
| **Build or change an agent (its instructions, context, tools, schedule)** | **"Agents: how they're built" above, then `docs/PRINCIPLES.md`** |
| **Review a playbook, rule, context item, skill, tool or agent in the details (the expert review)** | **`docs/PRINCIPLES.md` §8, then the Expert Review tracker (https://claude.ai/artifact/DCARFDptxkCwyBhwDLhNbm), in the task-tracker format: each review, change, gap and investigation is one issue with short notes and links out; "needs the owner's yes" is assignee dave; he answers by status (Agent working = yes, Cancelled = no) or in the notes. The old hub's collections in the same database are a read-only archive. Start the lead with `/expert-review`; it runs each review (`/expert-review-unit`) in its own session** |
| Change what the /docs pages say | `docs/guide/` (`agents/`, `concepts/`, `deep-dives/`, `reference/`); the pages draw those files (pictures are `<!-- asset: name -->` lines). The reference docs (Situations library, Trigger measures, Playbooks) are generated: `UPDATE_GUIDE=1 npx jest lib/docs/guide` |
| **Change what an agent is told when a stock is in a situation (a flag)** | **Its skill file in `lib/agent/engine/skills/` (named in `SITUATIONS`, `lib/agent/situations.ts`); never a prompt** |
| The Agent Rebuild (steps 6–11) and its numbers; the product north star | `docs/plans/AGENT_ARCHITECTURE.md` §11; `docs/VISION.md` |
| Read the thesis-system reference (statuses, lifecycle) | `docs/THESIS_ARCHITECTURE.md`; the parts of a thesis and who writes and reads each are in `docs/guide/concepts/theses.md` |
| Understand triggers (predicates, which fires on which path, fire modes) | `docs/TRIGGERS.md` |
| The trigger conceptual model, its authority and visibility contract, and why the ladder exists | `docs/plans/TRIGGER_MODEL.md`, `docs/plans/TRIGGER_LIFECYCLE.md`, `docs/plans/THESIS_GAME_PLAN.md` |
| Change how agents write what the user reads (notes, proposal reasons, Activity lines, a run's closing lines) | `lib/agent/engine/agents/rules.md` ("## How you write") and the field description that points at them |
| Track open work | **The Expert Review tracker** (https://claude.ai/artifact/DCARFDptxkCwyBhwDLhNbm): one task list for everything open, the reviews and their findings, projects as milestones, small bugs and enhancements, checks. Read and write it with the `task-tracker` skill. Hindsight Issues (T-n, https://claude.ai/artifact/D6GcoSUNpKJT7WQVkxFV2S) is a read-only record; the old Hindsight Roadmap and Task Tracker are retired; Linear is no longer used |
| Note a code smell outside the rework | `docs/TECH_DEBT.md` |
| Spec a big multi-PR plan | `docs/plans/<NAME>.md` |
| **Review how well we are investing (the daily check, and each day's deep review of one area: trigger runs, morning runs, the Writer, the managers, trades, the playbooks; the decisions first, upkeep last)** | **`docs/prompts/EXPERT_REVIEW_ROUTINE.md`, started with `/review <area>`; reports and findings go on the Expert Review tracker** |
| **Start a discovery session (find buyable stocks, review what lands)** | **`docs/prompts/DISCOVERY_SESSION.md`**; reviews in `docs/discovery-reviews/<YYYY-MM-DD>-<TICKER>.md` |
| Kick off a code session | `docs/prompts/SESSION_BOOTSTRAP.md` |
| **Start the QB (review + product) session** | **`docs/prompts/QB_SESSION.md`** |
| The two build lanes (Signals + Agents); start one | `docs/plans/LANES.md`; `docs/prompts/AGENTS_SESSION.md` / `docs/prompts/SIGNALS_SESSION.md` |
| **Find discovery query templates per analyst (Grok / Perplexity / Reddit)** | **`docs/DISCOVERY_PLAYBOOK.md`** |
| Reference why the analyst lineup looks like it does | `docs/plans/ANALYST_LINEUP.md` |

**Keep the guide true.** `docs/guide/` is what humans and agents read to learn the system, and `/docs` draws it. When a change alters behaviour a guide doc describes (a schedule, a rule, a default, who may change what, a tool an agent has), update that doc in the same PR, with the code as the source of truth. Each doc's Technical details names the files behind it, so a change to those files is the cue. Agent facts (model, steps, tools) and the reference docs are tested against the code: `npx jest lib/docs` fails when they drift, and `UPDATE_GUIDE=1 npx jest lib/docs/guide` regenerates the references.

Written output (run reviews, audits, discovery prep) goes in the folders above; prune anything older than about a month unless it's marked a reference.

## Stack — DO NOT DEVIATE
- Next.js App Router, TypeScript
- ShadCN + Tailwind CSS only for UI
- Supabase (Postgres + Auth + Realtime)
- Prisma ORM (v7 with adapter-pg)
- Inngest for background jobs and crons
- Vercel (Next.js only — no Railway). **Functions run in `pdx1`
  (Portland)** — `vercel.json` `regions`. That is AWS us-west-2, where the
  database, its pooler and Supabase auth live; in `iad1` every query crossed
  the country. Don't move functions away from the database.
  **Migrations auto-apply on production deploys** — `build` starts with
  `scripts/deploy-migrate.mjs` (`prisma migrate deploy`, production only,
  using `DIRECT_URL`). Merging a migration is enough; don't apply it by
  hand. Preview deploys skip it. See `docs/plans/PROD_DEPLOYMENT_PLAN.md` →
  "Deploying schema changes". One-off data heals live in
  `prisma/manual-sql/` and are run by hand.
- Vercel AI SDK v6 + AssistantUI (@assistant-ui/react)
- Recharts for every chart, price charts included (`components/stocks/StockPriceChart.tsx`)

## How it runs
- **The clock** (Eastern, trading days): vendor probe 6:25, the chart numbers every trigger reads (`TickerIndicators`) 6:30, the Market Reviewer 9:00, morning runs 10:00 on each analyst's run days, the trigger check every 5 minutes in market hours plus the 16:20 close pass, the whole market's prices, reports, SEC figures and screen table (`DailyPrice`, `ReportResult`, `CompanyPeriod`, `ScreenRow`) 17:30. The full clock is in `docs/guide/architecture.md`, "Everything runs on a clock". Jobs are in `lib/inngest/functions/`; scheduled agents in `SCHEDULE`, `lib/agent/engine/schedule.ts`.
- **The news:** the Market Reviewer reads the market on the web (its model's own search) at 9:00 and saves the market digest and a note on each stock its research touched. A high-impact note starts a look on a stock only through a trigger the owner saved on the `note` measure. The old Signals pipeline (sweep, monitors, router) is deleted; its tables are kept and shown read-only on `/intelligence`.
- **Models:** `lib/agent/modes.ts` is the truth; each agent's guide page opens with its model, steps and tools, tested against the code.
- **The Run button:** POST `/api/research/agent-run` creates the `ResearchRun` → `/runs/[id]` → `AgentChat` → `/api/agent/research-run`; the 10 AM cron (`morning-research.ts`) runs the same agent server-side. `/runs/[id]` renders `AgentChat` for live and finished runs (a finished one replays its thread through `convertPersistedToUIMessages`), with `autoStart` off for server-side modes (trigger runs, the Writer, chat) so the page can't start a second agent on the same run.

## Data and prices
- **The live price** comes from one place, `lib/market-data/live-quote.ts`: Alpaca's snapshot off the consolidated tape, Finnhub `/quote` behind it. Between 9:30 and the bell it is the latest trade with its own timestamp; outside the session, the last close. The feed is named once, `MARKET_DATA_FEED` in `lib/alpaca.ts`. Never read `/trades/latest`: extended-hours test prints land on the tape. How old a price is, is decided in `lib/market-data/quote-age.ts`; the trigger check has first claim on the quote budget (`lib/market-data/quote-budget.ts`).
- **Everything else:** Finnhub (earnings, company metrics, statements via `/stock/financials-reported`, news, insiders), Alpaca bars and its movers screener, SentiSense's free API for Wall Street's targets, with Finnhub's ratings, and Alpha Vantage's free API for the average EPS estimates (`lib/market-data/street-consensus.ts`), SEC EDGAR for filings and, through its XBRL frames, every company's reported quarters for the screen table (`lib/market-data/sec-frames.ts`), the web through the model's own search, OpenAI's or Anthropic's: every agent that lists `web_search` gets it (`toolsByName`, `lib/agent/model.ts`; our Perplexity tool was deleted Dec 10, ER-132). Forward revenue estimates, how many analysts raised or cut an estimate, an economic calendar and options chains are on no plan we hold: tools say they're absent and never guess.
- **A new vendor is probed with a mid-cap (SMMT), never a mega-cap:** free tiers cover the mega-caps. FMP was removed when its tier turned out to refuse 26 of the book's 28 names while reporting "ok".

## Analysts, theses and sizing
- **Data model:** `prisma/schema.prisma`. An analyst is an `AgentConfig`; its watchlist is its WATCHING theses. A new analyst's defaults are `NEW_ANALYST_DEFAULTS` and every save goes through `normalizeAnalystPatch` (`lib/analyst-settings.ts`).
- **Thesis status:** WATCHING | HOLDING | PASSED | RETIRED (with `retiredReason`) | PROMOTED; `direction` LONG | SHORT | null (`docs/THESIS_ARCHITECTURE.md`). An agent changes it one tool at a time (`pass_on_stock`, `stop_watching`, `watch_again`, a sale). `record_thesis` and `update_thesis` are on no agent's list: code runs them as the Writer's save (`lib/agent/run-thesis-writer.ts`).
- **Where a company sits:** GICS (2023), one table in code, `lib/universe/gics.ts`: 11 sectors, 25 industry groups, 74 industries, 163 sub-industries, each level's fund. A stock stores only its sub-industry code and who set it (`StockInfo.gicsSubIndustry`, `gicsSetBy`: an agent or the owner, whose pick nothing overwrites), read by `getStockGics` (`lib/universe/stock-gics.ts`). Never a vendor's sector word.
- **The universe** (`checkUniverse`, `lib/agent/universe.ts`): `sectors` (against the stock's saved GICS sector), `marketCapMin` / `marketCapMax`, `exclusionList`. Empty = no filter; AND across dimensions, OR within; the exclusion list wins; held and watched stocks bypass the rest. The industries and themes an analyst hunts are words in its strategy text, not fields.
- **Sizing** is two settings (`tradeSize`, `maxPositionTotal`: most in one stock, adds included) and one helper file, `lib/agent/position-sizing.ts`, which the trade tools and the Settings screen both call. Inside a run the trade tools have no dollar field (`schemaFor` on `defineTool`): a buy is `full` or `half` of the trade size, the agent's pick (`sizeBuy`), an add is half (`sizeAdd`); the floor sizes nothing; only the owner's chat names a dollar amount. When half fits lives in each analyst's strategy and its playbooks' rules. Detail: `docs/guide/deep-dives/sizing-and-limits.md`.

## Adding a tool
1. `lib/agent/tools/my-tool.ts` with `defineTool()` (`lib/agent/define-tool.ts`): `description`, a zod `schema` (and `schemaFor` when a caller gets a different one), `ui`, optional `groupId`, and `execute(args, ctx)` returning `{ summary, data, sources }`. The factory adds timing, logging and the `ToolResult` envelope (`lib/agent/tool-result.ts`).
2. Export and register it in `lib/agent/tools/index.ts` (`createResearchTools()`).
3. Give it to the agents that get it: its name in the agent's record (`lib/agent/engine/agents/<agent>.ts`); the morning run, the trigger run and chat take theirs from the allowlists in `lib/agent/modes.ts`.
4. Most tools use `ui: "tool-ui"` and return `data.items` (below). Update the agent's guide page; `npx jest lib/docs` checks it.

## Never invent per-tool renderers
`components/agent/ToolCallRow.tsx` dispatches on `result.ui`, and the set in `components/agent/renderers/` is closed: `ToolUIRenderer` (the generic one), three specialty renderers (`ThesisCardRenderer`, `ConfigPreviewRenderer`, `AskQuestionRenderer`) and the podcast feature's two (`PodcastConfigPreviewRenderer`, `TranscriptCardRenderer`).
- **Tools return items, the renderer iterates.** A list-shaped tool sets `ui: "tool-ui"` and returns `data.items: ToolUIItem[]`, each one `ticker` (logo, chip, text), `generic` (dot, text), `table` (columns declared once, flat rows) or `proposal` (a trade or move to approve or reject). `ToolUIRenderer` wraps them in `ToolProgress` (`components/ai-elements/tool-progress.tsx`). If your content doesn't show, the fix is the right row kind, never a new renderer; six past attempts were thin wrappers and are deleted.
- **Never put non-ticker content in a ticker row.** Narrative prose (market context, a run's wrap-up, a status line, an "and N more" line) is a `generic` row. A fake `$MARKET` ticker is a bug.

## Design Rules — READ BEFORE ANY UI WORK
- ONLY use ShadCN components from /components/ui
- NEVER create a new component if an existing one can be extended
- ALL cards: use Card from shadcn, padding p-6, same border
- ALL numbers: use tabular-nums class always
- Positive P&L: text-positive ONLY (the `--positive` token, app/globals.css)
- Negative P&L: text-negative ONLY (the `--negative` token)
- The app's blue: brand-blue (the `--brand-blue` token)
- Never hardcode hex colors, use CSS variables only
- Page titles: text-2xl font-semibold
- Section headers: text-lg font-medium
- Body text: text-sm text-muted-foreground
- Labels: text-xs font-medium uppercase tracking-wide
- Empty/loading/error states on every page and data fetch
- **Switch controls — one job each, never hand-rolled:** `Tabs` for sections
  of a page, sheet or panel; `TabsList size="sm"` for view settings over the
  same data (date ranges, % / $, Lifetime / 1D, Shares / Dollars); `ChipTabs`
  for which slice of a list you see (Trades / Sold / Watching / Passed, All /
  Open / Closed). A filter with many options, or several filters together, is
  a `Select` (`SelectTrigger size="sm"`) that starts on a real "All …" item and
  passes `items` so the closed trigger shows the label, never the raw value.
- A section folder with more than one page (`app/(root)/<section>/`) has a
  `loading.tsx` (`components/PageLoading.tsx` unless it has its own); so do
  `app/(root)/` and `app/(settings)/settings/`. Without one, a click between
  two pages there shows nothing until the server finishes.

## RECURRING BUGS — READ BEFORE TOUCHING THESE FILES

**NEVER put a live quote in the Next.js Data Cache** (`lib/alpaca.ts` → `marketDataGet`, `lib/actions/finnhub.actions.ts` → `getStockQuote`, `lib/agent/research-helpers.ts` → `finnhub()`)
- **The rule:** any fetch whose value is "the price right now" uses `cache: 'no-store'`. Never `next: { revalidate: N }`, never `force-cache`, no matter how small N is. Slow-moving endpoints (metrics, financials, daily candles) keep the normal cache. A per-instance in-memory map with a TTL of seconds (`getStockQuote`'s) is fine: it can't survive to the next morning.
- **Why `revalidate: 30` does not bound staleness to 30s:** the Data Cache is stale-while-revalidate and persists across invocations and deploys on Vercel, so a page loaded once a morning is served the prior session's close (SNOW, 2026-08-14: +1.54% on the sheet while it traded −2.36%; self-consistent, so it never looked corrupt).
- **The tell:** polling masks it, single-fetch surfaces expose it. If a chart and a price label disagree, suspect cache staleness on the single-fetch side, not the vendor.
- **Confirm before rewriting anything:** ask the vendor directly — `curl -H "APCA-API-KEY-ID: $ALPACA_API_KEY" -H "APCA-API-SECRET-KEY: $ALPACA_API_SECRET" "https://data.alpaca.markets/v2/stocks/snapshots?symbols=SNOW&feed=sip"`. If the vendor is right and the app is wrong, it's caching.
- **Blast radius:** `getLiveQuotes` feeds the trigger check, so a stale quote scores stops and trails against yesterday's price. Every quote carries `t`; a buy or add never fires on a stale one, while a sale or review still does (skipping a stop is the worse failure).

**Portfolio P&L is net of deposits — never measured against a fixed baseline** (`lib/portfolio/contributions.ts`, `lib/actions/portfolio.actions.ts`, `components/dashboard/DashboardClient.tsx`, `lib/alpaca.ts`)
- **The model:** gain = `equity − net contributed capital` (Σ deposits − Σ withdrawals: Alpaca's `CSD` and `CSW` activities, `getFundingActivities()`). Not `equity − $100k`, not `last equity point − first`: a deposit raises equity without being a gain (funding the live account once showed as a +1016% gain). Pure, tested math in `lib/portfolio/contributions.ts`. LIVE only; paper uses the `STARTING_CAPITAL` seed, which matches Alpaca's paper seed, which is how the bug hid.
- **The header:** "Balance" is the portfolio snapshot's value (`lib/portfolio/load-snapshot.ts`); 1D is the snapshot's day, All-Time its value − net contributed, 1W/1M/1Y the deposit-adjusted curve's delta, from `periodChange` (`lib/portfolio/periods.ts`), which the snapshot calls too, so every agent reads the same week, month and year. Never a delta off the raw equity curve. Still deposit-naive: the chart's Unrealized-Only and vs-S&P toggles; sub-period % is not time-weighted.

## Key Technical Notes
- AI SDK v6: useChat sends UIMessage[] (parts array), streamText needs ModelMessage[] — ALWAYS convert with convertToModelMessages()
- Tool parts in v6: part.type === "tool-{toolName}", part.input for args, part.state === "output-available" when done
- DefaultChatTransport({ api, body }) is the transport for useChat
- Prisma Json fields are typed as unknown — always cast with a type guard
- async params in Next.js App Router: params: Promise<{ id: string }>
- A comment says why, in one line, only where the code doesn't make it obvious, and never which review, issue or PR it came from. The history is in git.
- `gh auth switch --user dave-sucks` before pushing

## Repo
https://github.com/dave-sucks/hindsight
