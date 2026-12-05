# Approvals

**Analysts propose. You approve.** Every buy, sale, add and trim an analyst wants waits in your queue with its reason.

On the live account nothing reaches the broker until you say yes, and whatever you answer, the next run reads it.

<!-- asset: card approvals -->

## Where proposals come from

No agent places a trade by itself. A trade becomes a proposal the moment an agent decides on it:

- **A [trigger run](../agents/trigger-runs.md)**, after a buy, add, trim or sale [trigger](triggers.md) fires and the run confirms it.
- **A [morning run](../agents/morning-runs.md)**, answering a stock's [situation](situations.md): a possible sell, a possible buy, a possible add.
- **An Auto trigger** (Auto-sell, Auto-trim, Auto-buy, Auto-add), with no agent deciding. The analyst writes it up right after.
- **[Chat](../agents/chat.md)**, when you ask for a trade.

One card is not a trade: **a move**. Which analyst holds a stock decides who sells it and how big it may get, so moving a holding to another analyst waits for you too. The [Portfolio Manager](../agents/portfolio-manager.md), a morning run, a trigger run or the Holding refresh (after its save, when none of its analyst's playbooks fits the stock and another analyst's does; [Writer](../agents/writer.md)) proposes it (`propose_move`), naming the analyst and, when it can, the one of that analyst's playbooks the stock fits; its note on the stock is the card's reason. The card reads "Move MU to Tech Leaders": "Proposal · Move to Tech Leaders" on the stock's card, "Move MU" over "to Tech Leaders" in the home page's Proposals list and the Trades list, "Proposal · Move" then "Move to Tech Leaders" in the home page's Activity, and "Proposal: Move to Tech Leaders" in the stock's, never shares bought or sold. A move never takes a trade's place: while a sale, trim, add or buy waits on the stock, no move is made and the agent is told what waits. A trade proposed later on the same holding replaces a waiting move, and a move never blocks another analyst's card on the stock. An analyst that already holds the stock can't receive it: an analyst holds a stock once. A playbook switch inside the same analyst is the [Writer](../agents/writer.md)'s call and needs no card.

A buy is the [analyst](analysts.md)'s trade size, full or half as the agent picks; an add is half of it; never past the most in one stock. Only chat may name dollars, at your word.

## What a proposal carries

It lands in your queue, your inbox and on your phone at the same moment, with the trade (the stock, the side, the shares and the price it expects), the analyst's note, what caused it (the trigger that fired or the run that decided it), when it was proposed and at what price ("Proposed at $220.55 on Oct 14, 2:01 PM"), how long it waits for you ("Waits for you until Tue, Dec 8, 4:00 PM ET"), and, on one a trigger made, the line it fired on, priced at the fire ("below $236, fired at $220.55"), in the email and on hover over the card's corner. One paragraph per trade: the note the run writes on the stock is the proposal's reason, on the card, in the email, on the trade page and in Activity, where the proposal and its note are one line. Until the run writes it the card says the analyst is writing it up, and the email waits for it. While it waits, each later look the analyst takes at the stock puts its note on the card in place of that one, and the card's corner reads "Updated Dec 2 at $150.53" with the move since it was proposed, both dates and prices on hover; the note it was proposed with stays on its Proposed line in Activity (`cardReview`, `lib/proposals/card-review.ts`).

A trade made by a trigger set to Auto is written up by the analyst a minute or two after it's made: the case for the trade, written as a [trade's reason](theses.md), and whether the analyst backs it. An Auto line is a decision made ahead of time, so it backs it unless something new has come up, and if not, says what is new and what it would do instead. Until the note lands the card says the analyst is writing it up, and the email waits for it. Activity calls it an Auto-sell (or Auto-buy, Auto-add, Auto-trim).

## What your answer does

- **Approve:** Accept opens the order first: its shares and, on a buy, its "Sell if below", which you can change. Its Accept sends the order to the broker with what you changed, or as proposed if you changed nothing. Once the broker takes a buy, the [thesis](theses.md) turns from Watching to Holding, its floor goes on, and [After the buy](../agents/after-the-buy.md) puts on its holding triggers; once it takes a sale, the thesis is retired as sold, and the next morning run looks at it once more.
- **Approve at a different size:** your size is used, and the next run reads it as caution or conviction. If the position or the analyst's room has shrunk since, the order is cut to what's left.
- **Approve a move:** nothing is bought or sold. The holding becomes the new analyst's: its sizing and limits count it, and its sale rules and the account's apply, the old analyst's no longer. Every trigger on the stock stays as it was, the floor included. The new analyst's Writer then researches the stock and files it under one of its playbooks, or says none fits; that save switches the holding's lines and keeps the floor. If the new analyst watched the stock, that watch ends, replaced by the holding, and its waiting buy comes down with it. Activity reads "Moved MU to Tech Leaders on your approval". Accept is refused while research on the stock is under way (try again in a few minutes), and if the new analyst has come to hold the stock since. A move whose holding is sold goes with it.
- **Decline:** recorded on the stock and read by every run after it. A declined buy or add isn't proposed again unless something you named has changed. A declined sale is different: while the price stays past the line its trigger asks the analyst again every day, because [floors only go up](triggers.md), and the analyst proposes the sale again or says why it holds. A sale you want proposed every day, whatever the analyst thinks, is an Auto-sell.
- **Leave it:** every card, a buy, add, trim, sale or move, whoever made it, waits for you the trading days you set (**How long a trade card waits for you**, in Settings → Trade approvals; 3 by default), to that day's close: made Thursday at 3:50 PM, it waits through Tuesday's 4:00 PM bell; a half day's bell is 1:00 PM. Until then it ends only on your answer, or when its analyst or the [Portfolio Manager](../agents/portfolio-manager.md) takes it back or proposes the trade it wants instead (one card per stock: the new one replaces it), or when it can no longer be done. Its trigger turning false doesn't end it: a card isn't a resting order, and you may still want the trade. When its days run out unanswered nothing is traded, it reads "Expired", and you get an email saying so. A lapse means "not now", never a decline. The wait is how long you have to answer, not how long an approved order works at the broker. One card waits per stock on the account, whichever analyst's: two analysts may watch the same stock, but while one's card waits, the other's trade on that stock makes no card, and its analyst is told whose trade already waits. One analyst's trade never takes down another's card; every run on the stock sees it, with its reason and the price it was proposed at, and a run for another analyst sees it on the stock's row too: whose it is, its size against the account, the price it was proposed at, the move since and a buy's floor. A waiting trade says the dollars the move since has made on its shares, and a waiting sale also says when the first sale was proposed on the holding since its last buy or add, at what price, and how many have been proposed since. A card waiting when this rule came in (Dec 5, 2026) with no end got the full wait from then.
- **Withdrawn:** its analyst or the Portfolio Manager took it back ("Proposal: Withdrawn — Sell 38 shares", faded), with why on the order (`withdrawnReason`). The close never takes a card down.

## Live and paper

Approval is a setting on each account, for buys and sales separately:

- **Live account:** on by default. Every trade waits for you.
- **Paper account:** off by default, so paper trades go straight to the broker and analysts can practise freely. Turn it on to review paper trades too.

The switches cover every trade the app makes for you, a trigger's automatic sale included. Only your own buy and sell buttons skip them: the click is the approval, and it takes an owner or an editor, signed in. A view-only member can't trade.

Each account has its own switches and its own broker keys, and neither stands in for the other. A paper order goes out only on your paper keys, to the paper broker; a live order only on your live keys. If an account's keys can't be read the order is refused: it is never sent on other keys. A new buy always lands in its analyst's own account: if you promote or demote an analyst, a buy from a run opened before that, or a proposal made before it, is refused, and a new run proposes it in the right one. Turning a live switch off asks you to confirm first.

The same section holds one more switch, **Buys need a playbook**, on by default. While it's on, an agent's buy on a stock whose research has no playbook is refused, and the agent is told to have the Writer pick one first. A playbook is what puts trims, adds and a time check on a holding after the buy; without one a stock has only its floor and the account's rules. Turn it off and such a buy goes through, with the reply saying what the stock goes without. See [Sizing and limits](../deep-dives/sizing-and-limits.md).

And **Use margin**, off by default. While it's off, every buy and add is paid from the account's cash, whoever places it: an agent, an Auto trigger, your chat or the Trade button. The buys the cash hasn't paid for yet are counted against it first: those waiting for your approval on other stocks, and those sent and not filled. A buy bigger than what is left is refused; the reply says how much cash there is, how much those buys hold, and what can be done instead (half, if half fits; waiting; or turning this on). A short is a sale, not a buy, so this never checks it; Alpaca sells short only on a margin account. It is checked again when you approve a proposal, since cash can be spent while it waits. Turn it on and buys can borrow, up to what Alpaca allows.

Until it's approved, a proposal isn't a holding, and it isn't counted in your positions or your P&L.

A trade's whole path, from the agent's call through the gate, the broker and the fill: [From proposal to fill](../deep-dives/proposal-to-fill.md).

<details>
<summary>Technical details</summary>

#### The gate
`approvalRequired` in `lib/proposals/maybe-await-approval.ts` reads the account's four settings for every trade path. Buys and adds are staged by `maybeAwaitApproval` (`place_trade`, `add`); a sale is staged by `closeOpenPosition` (`lib/actions/closeTrade.actions.ts`) under the position lock. A close you make by hand skips the gate.

#### Stored as
`Order` with status `AWAITING_APPROVAL`, the price the run read (`proposedPrice`), when it was staged (`proposedAt`) and its end (`expiresAt`, `cardEndsAt` in `lib/proposals/card-life.ts`: the account's `cardWaitDays` trading days after the day it was staged, at that day's bell, from `lib/market-hours.ts`'s calendar), through `staged` (`lib/proposals/staged.ts`). A proposal a trigger's fire made carries the triggers it answers (`triggerIds`) and the line it fired on (`firedLine`: the trigger's sentence, the price at the fire and the line's dollars, priced by `firedLineOf` in `lib/agent/triggers/distance.ts` in the trigger check and carried on the fire event to the trade tools through `ctx.firedTrigger`). `proposal-expiry.ts` (every thirty minutes) marks a card past its end `EXPIRED` and emails the account's TRADE_PROPOSALS recipients (`lib/emails/card-ended.ts`); it first gives a waiting card with no end the full wait from that sweep. A kept card that takes on another trigger keeps its end (`lib/proposals/one-card.ts`). Nothing in the trigger check withdraws a card.

#### Declines and lapses
`lib/agent/declined-sale.ts` counts a decline (REJECTED) and a lapse (EXPIRED) apart; the row's `heldThroughFloor` carries both.

#### On approval
`lib/proposals/execute.ts` flips the thesis as soon as the broker accepts the order, through `lib/proposals/thesis-flips.ts`: `promoteThesisOnApproval` turns WATCHING into HOLDING: the buy comes off and the stock keeps its other triggers; `closeThesisOnApproval` retires it as SOLD. `reconcile-orders` later stamps the real fill price. A move (`intent` and `side` `MOVE`, the analyst on `Order.move`) never reaches the broker: `approveProposal` hands it to `approveMove` (`lib/proposals/move.ts`), which in one transaction marks the order `APPROVED`, sets `Position.analystId`, makes the new analyst's Writer run (a refresh) and points the thesis at it, then sends that run (`requestWriterRun`, `lib/agent/thesis-writer-dispatch.ts`). `stageMove` stages it only when no card waits on the stock (it withdraws nothing); `makeRoomFor` (`lib/proposals/one-card.ts`) lets a newer trade on the same holding replace it and never lets it block another holding's card. `approveMove` refuses `ALREADY_HELD` and `RESEARCH_RUNNING` (`findInFlightWriter`), retires the new analyst's watch (`RETIRED`, `REPLACED`) with its waiting card, and logs a `MOVED` position event. `cancelOrphanedSellProposals` (`lib/proposals/position-lock.ts`) cancels a waiting move when its holding closes.

#### Alerts
An email (`lib/emails/proposal-pending.ts`) and a phone push through ntfy (`lib/notify/proposal-push.ts`).

#### Settings
`requireApprovalBuysLive` and `requireApprovalSellsLive` default on; the paper pair defaults off. `buysNeedPlaybook` defaults on and covers both books. `useMargin` defaults off: `cashProblem` in `lib/trading/margin.ts` holds a buy or add to Alpaca's `cash` (never `buying_power`), run by `place_trade`, `add` (`lib/trading/change-position.ts`), the Trade button (`planManualOrder`, `lib/trading/manual-order-rules.ts`) and `approveProposal` (`NOT_ENOUGH_CASH`). The save takes only those six names (`setAccountApprovalToggle`). `cardWaitDays` (default 3, a whole number from 1 to 90) is saved by `setTradeCardSetting` (`lib/actions/account-settings.actions.ts`), owner only, from `components/settings/TradeCardSettingsForm.tsx`.

#### Paper and Live
A trade's book (the position's `environment`, or the run's for a new buy) picks both its switch and its keys. Every function that sends, closes or cancels an order takes that book, and `orderKeys` in `lib/alpaca.ts` refuses it unless the keys are that book's own, on that book's address; an order never falls back to the env keys. A saved key's address is always its slot's (`lib/actions/api-keys.actions.ts`). `place_trade` refuses a buy whose run's book is not its analyst's `tradingEnvironment`, or whose analyst is on another account, and `approveProposal` refuses a new buy whose position's book is not its analyst's (`WRONG_BOOK`).

#### Your own clicks
Close and Cancel (`lib/actions/trade.actions.ts`), the Trade button, the chat, promote, demote, delete and the reconcile actions need a signed-in owner or editor on their own account (`lib/auth/editor.ts`; the chat and a run page in `app/api/agent/[mode]/route.ts`, which also takes only this account's runs and analysts). An analyst holding live positions can't be deleted until they are closed; deleting one sells its own paper shares, never another analyst's. Cancel takes a position's unfilled orders off and never cancels a holding: a filled holding with nothing waiting is refused, and a part-filled order is kept as a fill (`cancelPosition`). A manual start of the morning run (`/api/research/trigger`) runs only the caller's account's analysts.

#### Keys never leave the server
`resolveAlpacaCredentials` returns decrypted keys, so its file (`lib/actions/api-keys.actions.ts`) is not a server-action file, and neither is the sale code (`lib/actions/closeTrade.actions.ts`). The few key actions a browser calls are wrappers in `lib/actions/keys.actions.ts`. `lib/actions/server-actions.guard.test.ts` fails if a server action takes a user id, an account id or keys from its caller.

#### Agents
Approve and reject are never an agent's tools. A run can read the queue (`list_proposals`) but only you can answer it.
</details>
