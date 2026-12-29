# The analyst builder

**Describe a style, get an analyst.** The builder interviews you, checks the idea against today's market, and proposes a whole analyst for you to accept.

It sets up the analysts the other agents work for. It never researches a stock in depth, never writes a thesis and never trades.

```facts
Model: gpt-4o
Starts: When you build or edit one
Steps: Up to 25
Tools: 9
Saves: A whole analyst, on your yes
```

```chat
caption: Building a new analyst.
user: I want an analyst that buys biotech run-ups into FDA decisions.
tools: Pulling FDA decisions in the next 70 days, firm-wide
- 23 dated decisions · 9 above a $1B market cap · 4 already run 30%+
text: Enough supply to work with. How close to the decision should it sell: the day before, a week before, or hold through it?
```

## What it does

The builder turns a trading idea into an [analyst](../concepts/analysts.md): a strategy in your words, a universe, playbooks, sizing and a starting watchlist. The editor (**Edit with Agent** on an analyst's page) changes one the same way.

An analyst is a long-lived choice: every morning run, trigger run and Writer run reads it. So the builder grounds the idea in today's market before it proposes anything, and nothing is saved until you accept the whole proposal.

It runs on GPT-4o rather than the reasoning models the trading agents use, because you're waiting on every reply.

## When it runs

When you start one. The builder runs at **New analyst**; the editor runs from **Edit with Agent** on an analyst's page. Each reply is one step of a conversation, not a scheduled run.

> I want an analyst that buys biotech run-ups into FDA decisions.
>
> Tighten this one's universe to mid-caps.
>
> Make it sell earlier on a failed breakout.

## What it reads

- **Your answers.** `ask_question` asks one question at a time, with two to five choices, so you pick rather than type.
- **The playbook.** `read_knowledge_library` gives the strategy archetypes: each one's strategy and what it comes with, its [playbooks](../reference/setups.md), slots and any market-cap band its edge needs.
- **Today's market.** `get_market_context` first, then real candidates from `get_stocks` (the last session's movers, or who reports soon), each row with its industry and market cap, or the FDA decisions dated in the companies' filings (`events_within_days`). `get_sec_filings` and `web_search` fill in the rest.
- **Your other analysts.** `get_analysts`, so the builder can say how the new one differs from each analyst you already have.
- **The analyst itself,** for the editor: its whole current configuration comes with every request.

## What it decides

One proposal, through `suggest_config`, shown beside the chat as a side-by-side change you can read before accepting. The builder names a playbook and writes the words; the style comes with the playbook, so the model types no numbers:

- **The strategy:** seven short parts: the edge, what counts, what it skips, when it buys, when it's done, how it sizes in words, and what it never does. Every agent reads it word for word. It names no number a setting, playbook or account rule owns (no stop or take-profit percent, confidence, slot count or trade size), because a number written into the strategy goes stale the day one of them changes.
- **From the playbook:** the playbooks it writes triggers on, signature first; how many stocks it holds at once; and a market-cap band only where its edge needs one. The three live analysts were built on three of the playbooks, and each playbook gives its analyst's style exactly; the sectors an analyst covers are the owner's choice on the panel. (Until Dec 9, 2026 a playbook also set a hold duration, Day, Swing or Position, sent to every run as a "Hold style" line that no instruction explained; it is gone. Each playbook's own words say how long its trade is held.)
- **The universe:** the playbook's market-cap band where its edge needs one, the sectors you choose on the panel, and an exclusion list. The industries and themes it hunts are words in its strategy.
- **The money and the direction** aren't in the proposal: a new analyst starts long-only, with an $8,000 trade size and $16,000 in one stock.
- **A starting watchlist:** names it checked against the universe, never tickers recalled from memory.

You change any of it on the panel before you accept.

If you ask for changes, it proposes again. The editor first sorts each request into one of four kinds (a question, a change to the numbers, a change to the universe, a new strategy) and grounds the bigger two in real names before proposing anything.

## What happens next

When you accept, the analyst is created in one step:

- Its watchlist lands as **seeds**: stocks with no view yet, each with a weekly review. Each trading morning, before the analysts run, the morning job sends up to three of the account's seeds to [the Writer](writer.md), oldest first.
- Its Triggers tab starts empty: its stocks run on the account's rules and their own triggers until you add a rule there. (Until Dec 9, 2026 a hidden table, keyed by its first playbook, wrote reviews or a sale there; it is gone, and the rules it wrote on the existing analysts stay as you see them.)

The editor's proposal saves the same fields, with no direction and the money only when you name an amount; it can remove a market-cap bound. A field it leaves out keeps its value, and changing the playbooks later leaves the Triggers tab as it is. Its watchlist only adds: each new name lands as a seed, a stock the analyst already holds or watches gets nothing beside it, and a stock left out stays watched. Its change list shows only the names Apply adds, and no row for a field it leaves out. A watch is dropped from its own page, or by a run.

Only an owner or an editor can save; a view-only member can't create or change an analyst. Every save goes through one check, whether it comes from Create, the editor or Settings. A trade size or most in one stock under $100 is refused with its reason; each is saved as typed, and most in one stock under the trade size caps a full buy at it. A $0 market cap means no bound. Tickers are cleaned and saved once. An empty strategy keeps the one you have.

From then on the analyst runs on its run days like any other.

## Tools

Everything the builder and the editor can call, read from `lib/agent/modes.ts`.

<!-- asset: tools builder -->

<details>
<summary>Technical details</summary>

#### Modes
`builder` and `editor` in `lib/agent/modes.ts`: `gpt-4o`, up to 25 and 20 steps. Both add `suggest_config`. Only the builder has `get_analysts`; the editor has no `get_sec_filings`.

#### Prompts
`BUILDER_SYSTEM_PROMPT` and `buildEditorSystemPrompt` in `lib/agent/modes.ts`. Both print one shared block, `ANALYST_CHAT_RULES`: how to ask, how to pick a playbook, the fence, the watchlist, the seven-part strategy and the formatting. Each adds only its own steps.

#### Saving
`createAnalyst` in `lib/analyst-save.ts`, called by `createAnalystFromBuilder` (`lib/actions/analyst.actions.ts`) and by a click in ChatGPT or Claude (`lib/mcp/analysts.ts`): the `AgentConfig` and one seed thesis per watchlist ticker (`direction: null`, `status: WATCHING`, `source: BUILDER`) in one transaction; its Triggers tab starts empty. The editor saves through `changeAnalyst` there, called by `updateAnalystFromBuilder` and the same click; Settings through `updateAnalystField`. All three go through `normalizeAnalystPatch`, and a new analyst starts from `NEW_ANALYST_DEFAULTS` (both in `lib/analyst-settings.ts`). Create and Apply take the panel's values through `components/analysts/builder-config.ts`, so a field the panel shows is a field that saves.

#### Pages
`/analysts/new` and the editor at `/analysts/[id]/edit`, both through `/api/agent/[mode]` with mode `builder` or `editor`. The proposal's fields are the `suggest_config` schema in `lib/agent/tools/suggest-config.ts`, one per mode (`suggestConfigFor`): the builder's names a `playbook` and carries the words and the watchlist, and its result fills in the playbook's style (`playbookFields` in `lib/agent/knowledge/strategy-archetypes.ts`); and the editor's has the money as optional and a market-cap bound that `null` removes. Each field has a row in `lib/agent/tools/field-contract.ts`.
</details>
