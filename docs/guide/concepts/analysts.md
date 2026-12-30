# Analysts

**Hire an analyst for every style.** An analyst is a trading style with its own universe, sizing and sell rules.

You build one by describing it, and it works its book every weekday morning.

<!-- asset: card analysts -->

## What an analyst is

Each analyst is one way of trading, run by the agents. It has its own book of [theses](theses.md), its own watchlist and its own money rules, and every agent that works on one of its stocks reads it first. You can run several side by side: one buying post-earnings drift, one owning long-term compounders, one trading dated events.

<!-- asset: analyst-styles -->

## What makes one

- **Strategy:** its edge in your words: what it buys, what it filters out, what it never does. Every agent reads it word for word.
- **Universe:** the sectors and market-cap band it looks in, the sector read from each stock's saved GICS place (a stock not yet classified passes the sector check). Its exclusion list always wins. An agent sends it a stock it doesn't hold or watch only when it is on and the stock is inside its universe (`dispatch_thesis_research`, `newStockStop`): the refusal names the setting. Your own `/research` in chat always goes. The industries and themes it hunts are words in its strategy.
- **Playbooks:** the kinds of trade it takes, chosen from the playbook below.
- **Sizing:** its trade size (what a new buy spends) and the most it will hold in one stock, adds included. On each buy the agent picks full or half of the trade size, from its strategy's way of sizing and the playbook, and says why when it is half; code computes the dollars. An add is half the trade size, trimmed to the room left. The floor decides when we sell, never how much we buy.
- **Slots:** how many stocks it may hold at once, 5 by default. When it holds that many, a new buy is refused until one is sold. A buy waiting for your approval takes no slot, so several can wait while one slot is free, and Accept doesn't check the limit. Adding to a stock it already holds needs no slot.
- **Its rules:** its own [triggers](triggers.md), inherited by every stock it holds, like a review when a stock closes below its 200-day average.
- **Run days:** which mornings it reviews its book. Every weekday by default.
- **Its twin:** a Paper analyst you pick under Set up Twin Analyst, None by default. When the Writer creates a thesis for this analyst, or ChatGPT or Claude writes one for it ([Connected apps](connected-apps.md)), the same thesis is also written for the twin: the same words, playbook and triggers. From there the two are apart: the twin reviews, buys and sells it as its own analyst, on its own settings, and nothing you change on one analyst changes the other. Nothing is written for a twin that is paused, whose universe leaves the stock out, that already has a thesis on it, or that sold it in the last 14 days at or below the thesis's buy price; the Writer's run says which, and so does the reply to the app. Theses written before you picked it are not copied. To try the same stocks on other settings, leave the twin out of each [discovery](../agents/discovery.md) agent's analysts (its sheet on the Agents page), so discovery finds it nothing of its own.

The sizing math, the market's effect and the account-wide limits: [Sizing and limits](../deep-dives/sizing-and-limits.md).

## How it shapes the agents

Every agent that touches one of its stocks reads the same brief first: the analyst's name, its strategy word for word, its rule numbers and the playbooks it has chosen, by name; the morning run, a trigger run and discovery, which can buy a stock or bring one in, also read how many slots are free. It's written once, so no two agents can describe the same analyst differently. Where analysts are listed (the analysts tool, the Portfolio Manager and the look back, the chat across the whole account, the other analysts a run on a stock sees), each is one line from the same place: its name, on or paused, what it is for, its positions against its limit, its sizes and its playbooks. Then:

- **[Discovery](../agents/discovery.md)** searches only inside its universe and checks each stock against its playbooks.
- **[The Writer](../agents/writer.md)** researches in its strategy and names the playbook a stock fits, and the save writes that playbook's watch triggers.
- **Its sell rules** guard every stock it holds without being copied onto them, so changing its style changes every holding at once.
- **[Morning runs](../agents/morning-runs.md)** review its book on its run days.
- **[Trigger runs](../agents/trigger-runs.md)** decide in its style. A buy that fires while it's full is refused: the run's note names the holding it would replace, or says it waits for room. Replacing one is your call.
- **[Chat](../agents/chat.md)** opened on it makes every edit and trade on its book.

Every [proposal](approvals.md) names the analyst behind it, so you always know whose call it is.

**Paused.** You pause and resume an analyst from its menu, on its card or its own page (an owner or an editor; a view-only member can't). Its card then reads Paused where the position count was. A paused analyst runs nothing: no morning runs, no trigger runs, no After the buy, no discovery, no buys or adds, and no stock moves to it. A stock it still holds keeps its sale triggers, its own and the ones it inherits, and each one that fires comes to you as a sale instead of waking the analyst. An Auto-sell goes through your approval switch as usual; any other sale always waits for your approval.

**Retired.** Retire takes an analyst out for good and keeps its history (from its menu, on its card or its own page; an owner or an editor). It is switched off, as paused is, so it runs nothing and no other agent or job picks it up; its watches end as stopped watching, with "The analyst was retired" as the reason, and their buys go with them; its own Paper shares are sold, as your click. Nothing is deleted: its runs, theses, trades, decisions and Activity stay on every screen and in every report. An analyst holding Live shares can't be retired until they are sold from their trades. A watch or a sale that can't be finished at once (a buy that filled as the watch was ending, a sale the broker turned away) is named in words; the analyst is already switched off, and retiring it again finishes the rest. A retired analyst shows as paused, and switching it back on starts it again with an empty book. Until Dec 10, 2026 this was Delete, which erased the analyst and its history (ER-134).

## The playbook

Every analyst trades from the same eight playbooks. A playbook is two parts: its words (its name, what it is, what qualifies, how to read it, its rules, its size first) and its triggers, the ones it writes on a stock, its own buy and its floor among them, each with its numbers in it (Settings → Playbook). Nothing else: how often its research is looked at again is its "Review every N days" trigger, a chase limit is in its buy trigger or its words, and the floor's chart line and closest distance are on the floor trigger. The playbook shape was set on Dec 8, 2026 (expert review 1.16). No playbook is only a screen: the insider-buying playbook, the last one with no buy of its own, was deleted on Dec 3, 2026 (expert review 1.9b); insider buying stays in each stock's research, and any trigger can watch it. A new analyst starts with the ones its strategy's playbook lists, signature first (`lib/agent/knowledge/strategy-archetypes.ts`), and you can change them in Settings. The playbooks are defined in `lib/agent/knowledge/setups.ts`.

<!-- asset: playbook -->

A run reads a playbook once, in its one text (`playbookText`): what it is, what qualifies, how to read it, its rules and its triggers, the same wherever it is read. The brief names the playbooks; the run that chooses among them gets each in full, read up front by `get_playbooks`, which also gives one by name, an analyst's, a stock's, or every playbook as a line (its name and what it is). A stock, a trade or an analyst with no playbook says "none", the one word everywhere (`playbookName`, `lib/agent/knowledge/setups.ts`): it was "Unlabelled", "No setup fits", "no playbook" and "no playbook fits" until Dec 10, 2026 (ER-150).

Every playbook's rules in full: [Playbooks](../reference/setups.md).

## Built by conversation

Describe the style and the builder interviews you one question at a time, checks the idea against today's market, and proposes the whole analyst side by side for you to accept. The editor on an analyst's page changes one the same way. How it works: [the analyst builder](../agents/analyst-builder.md). [ChatGPT or Claude](connected-apps.md) can draft either one too, and it is saved on your click there.

```chat
caption: Building a new analyst.
user: I want an analyst that buys biotech run-ups into FDA decisions.
tools: Pulling FDA decisions in the next 70 days, firm-wide
- 23 dated decisions · 9 above a $1B market cap · 4 already run 30%+
text: Enough supply to work with. How close to the decision should it sell: the day before, a week before, or hold through it?
```

<details>
<summary>Technical details</summary>

#### Stored as
`AgentConfig`: `analystPrompt`, the universe fields, `exclusionList`, `tradeSize` / `maxPositionTotal`, `autoStopPct` (the widest stop), `maxOpenPositions`, `setupIds`, `runDaysOfWeek`, `triggers`, `twinAnalystId` (read only by `writeForTwin`, `lib/agent/run-thesis-writer.ts`, which the Writer's run and `submit_thesis` call; cleared when the twin is promoted to Live), `enabled` (off = paused or retired; `setAnalystPaused` and `retireAnalyst` in `lib/actions/analyst.actions.ts`; a retired analyst's watches end through `endWatch`, `lib/proposals/watch-ends.ts`, and its Paper shares sell through `closeOpenPosition`, `lib/actions/closeTrade.actions.ts`). Every scheduled, trigger and event run reads `enabled`: the schedule's targets (`targetsFor`, `lib/inngest/functions/agent-scheduler.ts`), the morning job, the trigger check and the trigger run (`lib/agent/triggers/paused.ts`), After the buy (`runAfterBuy`), a stock sent new (`newStockStop`) and a move (`stageMove`, `approveMove`, `lib/proposals/move.ts`). Sizing math: `sizeBuy` and `sizeAdd` in `lib/agent/position-sizing.ts`.

#### The brief and the line
`analystBrief` in `lib/agent/analyst-brief.ts`: what `get_analysts` answers with at `full` (with its room, and the rules on its Triggers tab, `analystFull`), the one read of an analyst every agent gets, up front or by calling it. An analyst in a list is its line, from the same file (`analystsTable`, ER-150): its name and id, on or paused and its book, what it is for (`description`), the stocks it may cover (its sectors, market-cap band and exclusions, `fenceLines`, or any stock), its positions against its limit (`roomCell`, the same words as the room a run reads, `lib/agent/capacity.ts`), its trade size, the most in one stock and its playbooks by name. `get_analysts` writes it, for the account's runs and the chat at the portfolio level (`bookAnalysts`, `lib/agent/analyst-scope.ts`) as for any agent that lists the analysts; the page draws the same columns as a table.

#### Sizing
`sizeBuy` and `sizeAdd` in `lib/agent/position-sizing.ts`, shared by the trade tools and the Settings screen.

#### Playbooks
`lib/agent/knowledge/setups.ts`

#### Sell rules
Resolved thesis → analyst → account; the most specific wins. Inherited, never copied onto a thesis.

#### Builder
`builder` and `editor` modes, `gpt-4o`, with `ask_question` and `suggest_config`.
</details>
