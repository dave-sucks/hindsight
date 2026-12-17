# After the buy

**Right after buying, a trader writes the plan for the holding: where we're wrong, when we lose patience, where we take some off, what lets the rest run, and where we'd add.** After the buy does that on every buy and add, minutes after it fills.

It reads the stock's playbook's holding triggers and puts them on the stock, each fitted to the thesis with its reason. It writes the trade's note when nobody has, as a [trade's reason](../concepts/theses.md), or a note to you when the holding needs you. It can't trade.

```facts
Model: gpt-5.4
Starts: Minutes after a buy or an add fills
Steps: Up to 15
Tools: 4
Saves: the holding's triggers, and the trade's note when it has none, or a note to you
```

## What it does

At the fill, code takes the buy and the Stop watching line off and puts the floor on: the "Sell if below" the buy came with ([From proposal to fill](../deep-dives/proposal-to-fill.md#what-it-does-to-the-thesis)). Every Review stays, the watch's included; this run removes one, with its reason, when it no longer fits the holding. Nothing else is stamped. The rest of a holding's triggers, the ones its [playbook](../reference/setups.md) lists for a holding (a review clock, a business checkpoint, an add once it works, a Trim at the prior high), are this run's to put on.

Why a run and not a stamp? A playbook's line is a template. This stock has its own thesis, its own report date and its own chart, so the run reads them and fits each line to the stock, or leaves one off and says why.

## When it runs

Once for every buy or add that fills, whatever brought it:
- a proposal you approved;
- a buy with approval off;
- an Auto buy or an Auto add;
- a buy from the Trade ticket.

A fill on a stock whose analyst is paused or retired starts no run: that analyst runs nothing, so the holding keeps the floor its buy put on. A fill reported twice (by the trade tool, and by the job that matches orders to the broker) runs it once. A run that fails is tried again five minutes later, up to three tries, then you get one email naming the stock. A run that put triggers on before it failed counts as done.

## What it reads

<!-- asset: context after_buy -->

Its message is the trade, from the fill:
- what filled, at what price, and the shares;
- the floor and its reason, and where it sits against the price just paid: how far under it in %, and in normal days' moves (the 14-day average true range). When the price is already past the floor, the message says so: the stock has no working floor;
- the trigger that led to it;
- the lines the fill took off the stock, each in its sentence: at a buy, its buys and its Stop watching lines; at an add, the add it used. A second buy that came off was often where the trader would have added, so the run knows it is gone (the Dec 9 playbook review, F11);
- the trade's note, if anyone wrote one;
- after an add, the holding now.

Its context is the stock in full (what `get_theses` gives at `detail: "full"`, with the floor just written and each trigger's id), the stock's data and chart, and the stock's playbook, in its one text (what it is, what qualifies a buy, how to read it, its rules, its lines for a watch, then its holding lines by reference, H1, H2…, each with its reason, marked on the stock (the stock's own line is said only where it reads differently from the playbook's, a priced key) or not, and where each chart key's number comes from). The floor that came with the buy shows as on the stock. After it come its analyst's playbooks in full, the stock's own named and not repeated, as the trigger run gets them: what the run reads to say which playbook the buy that filled was made on. When it names another playbook, the trigger tool's reply gives that playbook whole, its lines for a holding each marked on the stock or not, so the triggers it fits next are fitted to the playbook it switched to. The market numbers are not sent up front (expert review F1, Dec 6). The other playbooks were a buy line each from that review until 1.16-6 (Dec 9).

## What it decides

It plans each exit once, at the buy, so none is decided in the heat of a move: the floor (where we're wrong: the stop came with the buy, and it changes only for something the buy didn't know, like a fill well above the planned price), a time check (a review when the stock has done nothing for as long as the playbook gives it), a partial sale into strength, what lets the rest run (the playbook's give-back, or else your analyst's or account's, which already applies on its own), and an add only where the playbook adds, on the terms its rules set: on strength, on weakness, or both. It reads each playbook's rules with its Needs. Each line does one job no other line does, and each line's reason says what that line does.

- **File it under the playbook the buy was:** a buy can fill on a different setup from the one the stock was watched on (a breakout bought on a stock filed as a gap). When the buy that filled was another of its analyst's playbooks, it names that playbook first (`edit_triggers` with `setup_id` alone): the old playbook's lines for a holding come off, the new one's go on, priced from the chart and the buy, the floor stays, and the stock's Activity says so in one line. Then it fits those lines as below.
- **Put on the holding's triggers:** one `edit_triggers`, each by its reference (`H2`). Code prices it from the chart and the buy, from the setup the buy was made on (a gap key reads the gap the stock's own lines were priced from, not a newer gap on the chart), so no price is typed from memory. Where it fits one to the stock it gives its own reason.
- **Add its own where the thesis needs one:** an earnings review, a level to look again at. It prices from the chart, as the Writer does: a price is a chart key (`{swingLow}`, `{priorHigh}`) or a line (the 50-day average), never a typed number; its `edit_triggers` takes no other. A number that isn't a price (a %, days) stays a number.
- **Leave one off, with a reason:** its closing line names any holding trigger it didn't put on, and why.
- **On an add:** the stock already has its holding's triggers; it changes only what the add changes.
- **A trade now is said:** a buy or add it writes that is already true at today's price is saved, and the reply warns that it fires at the next check and proposes the trade (expert review 4.2-9). Its instructions say to fix any it didn't mean as a trade now (an add on a break above uses "above").
- **The floor:** it leaves it as it is, by its instructions. It can raise it, as any agent can. While your setting **Agents can only tighten a stop** is on (the default), only you lower or remove a floor, the same rule for every agent and every trigger.
- **The note:** an Auto buy or add sent at once has none yet: it writes it, and that note is the trade's reason. A proposal you approved already carries the analyst's note, so it writes a note only when the holding needs you: always when the price is already past the floor, saying where it would put the floor and why, since lowering it is yours.

## What happens next

The holding is guarded by its triggers from here: the trigger check reads them every five minutes, and the [morning runs](morning-runs.md) keep them current. If the run fails, the floor still stands, the run is tried again, and the stock's row says plainly when a holding has no trigger besides its floor, so the next run sees it.

## Why

**The plan is written once, at the buy.** A trader decides every exit before the first day is out, with the research fresh, so no exit is decided in the heat of a move. A floor is where the buy said we were wrong at that price: the stock doesn't know the story. A time check stops dead money. A partial sale into strength banks some of a gain. A give-back sale lets the rest run. One line, one job: a review set below the floor never comes before the sale.

**The floor's distance is a fact in the message.** On Nov 25 MU's add filled at $566.75 under an $804 floor; the run was told only "Its floor: Sell if below $804", called it the buy's and left it, and the stock had no working floor. Now the message says how far the floor is from the price paid, and that the price is past it.

**The playbook the buy was.** CSCO was bought on Dec 3, 2026 on a breakout, but stayed filed as a gap, so it was held with the gap playbook's lines: a failure look 12% under the buy. A trader files a holding under the trade they made. The run now reads its analyst's playbooks and names the one that manages the trade: the one whose exits fit how the stock will be held, starting from the buy it was, which usually means the playbook whose buy it was, and that playbook's lines go on (g-csco-wrong-playbook). Since Dec 9 it asks the same question in the same words as the Holding refresh, so the two don't file one holding two ways and flip its sale lines back and forth (the Dec 9 playbook review, F9).

**No block of its own.** The old block refused any change to the floor by this one agent. The rule every agent has already stops what must never happen (only you lower or remove a floor); raising one is allowed to every agent, so it is to this one. Its instructions say to leave the floor, the yardstick counts any change, and a floor already passed goes to you in a note.

## Decisions

- **Dec 11, 2026 (the positions design, PR 9, context).** After the buy no longer reads the analyst's room (its open slots): it runs on a stock we now hold, where the room says nothing.
- **Dec 11, 2026 (ER-150, final review item 7, context).** The stock up front is `get_theses`' own text, as the tool sends it to any agent: the stock's line of the stock table, its chart line, then its row, each field a line (`rowText`, `lib/agent/row-for-model.ts`), where the row was pretty-printed JSON. The book and every `get_theses` reply are the same text (`thesesText`, `lib/agent/theses-text.ts`); no loader writes a row of its own. The depths stay line, row and full.
- **Dec 11, 2026 (ER-150, final review item 3, context).** The price, the day and the chart are said once (ER-150, final review item 3): the stock opens with its line of the stock table (the price, the day, its moves, against the S&P, its market cap and next report) and its chart in one line (the averages and which way the 50- and 200-day head, RSI, the ATR, the 20-day and 52-week ranges), the same for any stock; the stock's data (the run's pull) keeps its dated levels (swings, the base, gaps, the report day) and says no price, average, range or ATR of its own; and the thesis's row says neither.
- **Dec 10, 2026 (ER-150).** `get_stock_data` is `get_stocks`: the same stock read in full, by name, and any other stock a row each.
- **Dec 10, 2026 (the tools plan, `docs/plans/TOOLS.md` PR 5).** Its list is the four it uses: `get_stock_data`, `web_search`, `edit_triggers` and `write_note`. The filings, the catalyst calendar, `get_theses` and the playbook library left it: its stock's row and its analyst's playbooks are in its request in full.
- **Dec 9, 2026 (the playbook reviews' smaller fixes).** It names the playbook that manages the holding by how it will be held, starting from its buy, in the Holding refresh's words: before, it named the playbook of the buy it was.
- **Dec 9, 2026 (which playbook fits now).** It reads its analyst's playbooks in full, as the trigger run gets them, in place of the index: the analyst block already names them.
- **Dec 9, 2026 (expert review 1.16-6).** It reads its analyst's other playbooks as an index (each by its name and what it is), any one in full through `read_knowledge_library`, in place of a line each of what its buy looks like (expert review F1-29's cut). One text a playbook: what the run files a holding by is the same text the buy was made from.
- **Dec 3, 2026 (expert review unit 5.6).** You said yes to all eight changes: the floor's own block is gone (the general rule stays); the message says where the floor sits against the price paid; `write_note` is on every run, for a note to you when the holding needs you; the instructions name the plan for a holding and say each line does one job; the Auto write-up backs an Auto line unless something new, in plain words; its message names the Auto trade by its label.

## Tools

`get_stocks` (a stock at a row's depth to decide, in full to research, its reports included), `web_search`, `edit_triggers` and `write_note`. No trade tools.

<details>
<summary>Technical details</summary>

#### Wake
`lib/proposals/after-buy.ts` sends `app/buy.filled` once a buy or an add fills: `place_trade` and `add` on an immediate fill, `reconcile-orders.ts` on a later one. `lib/inngest/functions/after-buy-run.ts` runs the agent unless a run on the order finished or wrote on the stock (`runAfterBuy`, `afterBuyDoneBy`). A run that ends failed fails the function; its `onFailure` is `retryThenTell` (`lib/inngest/retry-then-tell.ts`) with `buyLeft` and `tellBuy`, which emails through `lib/emails/run-lost.ts`.

#### Run
Through the agent runner (`runAgentAsRun`, `lib/agent/engine/run.ts`), as a run of mode `AFTER_BUY`, on the trigger run's model and steps (`tactical` in `lib/agent/modes.ts`). Its page is read-only. Above the conversation it draws the stock's row the run's first message carried, labelled "Given at the start", saved on the run as one event when the run starts (`book_shown`, `saveShown` in `lib/agent/book-card.ts`); it is not a tool call. A note it writes on a trade with no note goes on the order (`putNotesOnRunProposals` with the order's id, `lib/proposals/auto-writeup.ts`); a note to you on a trade that had one stays on the stock.

#### Prompt
Its record, `AFTER_BUY` (`lib/agent/engine/agents/after-buy.ts`), whose run is about the thesis. Its instructions are one document, `after-buy.md`, which imports the rules (`@rules.md`); the analyst is sent before it. Its context: the stock's row, its data block (`pullThesisData`), the stock's playbook (`the_playbook`, `lib/agent/context/playbooks.ts`, each line matched to the stock's triggers by `triggerSlot`), and its analyst's playbooks in full (`playbooks`, `analystPlaybooksText`), each in its one text, the same in every run (`playbookText`, `lib/agent/knowledge/playbooks.ts`), to file the holding under the one the buy was. Its `edit_triggers` takes `setup_id` (`stockRunSchema`, `lib/agent/tools/edit-triggers.ts`, as every run on one stock gets it); the save switches the holding's lines (`switchesHolding` in `update_thesis`: `holdingLinesOff` off as an agent edit, so the ratchet keeps a protective line, then `holdingLineOps` on, `lib/agent/knowledge/playbooks.ts`). Its message is `afterBuyMessage` (`lib/proposals/after-buy.ts`), the fill's facts and nothing after them; what the fill took off is read from the fill's own Activity row (`linesTakenOff`: the row that moved the stock onto Holding, `armHeldLadderOnFill`, or an add's `CAME_OFF_AT_FILL` row, `takeOffFilled` in `lib/agent/triggers/filled.ts`); the floor's distance is `floorDistance`, with the ATR from `loadIndicatorSnapshots` (`TickerIndicators`).

#### The floor
`edit_triggers` has no block of its own for this run: the ratchet (`lib/agent/triggers/ratchet.ts`, run in `applyTriggerOps` for every agent) refuses lowering or removing a floor on a stock we hold while `Account.agentsOnlyRaiseStops` is on. The yardstick (`lib/agent/yardstick/after-buy.ts`) counts each edit, removal or add on the floor, and wants a note when the floor is already passed.

#### The note, once
An Auto buy or add sent at once is written up here, not by the post-trade write-up: `tactical-run.ts` marks that trigger run `writtenUpAfterFill`. An Auto proposal keeps its write-up, which writes the note you read before approving.

#### The row
A holding with no trigger of its own besides the floor says so on its row (`beyondTheFloor`, `get-theses.ts`; the line in `row-for-model.ts`).
</details>
