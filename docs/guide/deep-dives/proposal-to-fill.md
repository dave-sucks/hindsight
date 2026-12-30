# From proposal to fill

**A trade is written down before it is sent.** Every buy starts as rows in our own record, waits for you if the account asks, and reaches the broker with a key that lets us find it again.

This page follows one buy from the agent's call to the fill.

## The call

An agent buys with `place_trade`. Before anything is written it checks:

1. The stock isn't on the analyst's exclusion list.
2. The stock has research: a view, long or short.
3. The analyst has a free slot: it holds fewer stocks than its Max positions. A buy waiting for your approval takes no slot.
4. The analyst holds none of the stock and has no buy waiting on it.
5. The buy has a floor: the sale it names (`sell_if_below`, with its reason) or, when it names none, its playbook's, priced by code from the chart. With neither, the floor is the analyst's widest stop under the buy. A short must name its own. The floor sits on the far side of the buy price and the live price (below for a long), and meets the playbook's sale rules.

Nothing here asks that a buy trigger has gone off: a buy on the analyst's own judgment stays allowed. The reply says, in numbers, how far the stock is from its nearest buy trigger when none is true at today's price ("None of KEYS's buy triggers is true at today's price; the nearest, Buy if above $284.99, is at $284.99, $16.64 (6.2%) above the price."), and the agent decides.

The agent picks full or half of the analyst's trade size. Code turns it into shares at the live price, never past the most in one stock. One transaction then writes the position and an `Order` with a fresh idempotency key. The key is the broker's client order ID, so a lost reply can't lose the order.

## The gate

Next the order meets the [approval](../concepts/approvals.md) setting for its account: one switch for buys and one for sales, set separately for live and paper. Live is on by default, paper off. With the switch off, the order goes straight to the broker.

If it's on, the order becomes `AWAITING_APPROVAL` (`proposedAt` marks it a proposal) and waits the trading days you set (3 by default, to that day's close; `expiresAt`), the new position is held as pending, and you get a phone push at once and an email. The reason on it is the analyst's note. For an Auto trade the analyst writes that note a minute or two after the trade is made: until it lands the proposal says the analyst is writing it up and reads it again every few seconds, and the email waits for it (up to 15 minutes). On the stock's sheet the proposal shows the note, three lines with a click for the rest. A live trade whose account can't be read is refused. A sale is staged the same way, already waiting. Only a close you make by hand skips the gate.

## Approving

Approving checks the order is still waiting and unexpired, then locks the position and re-measures, because the proposal may be hours old:

- **Every trade** is sent on the ticket's terms: its order type, limit or stop price and time in force, as filled in (a buy or an add a Day limit at the price it fired at plus your chase, 3% by default; a sale or a trim Market, Day) or as you changed them. Terms the broker can't take are refused before anything is sent, with what to do instead.
- **A buy or an add** can be approved at your quantity.
- **An add** is cut to the room left under the analyst's most-in-one-stock limit, and cancelled if the position has closed or there's no room.
- **A sale** sells the shares still held, is cancelled if none are left, and is refused if another sale of the position is under way.
- **A move** to another analyst sends nothing to the broker. It is refused if the stock is no longer held, the analyst no longer trades that book or already holds the stock, or research on the stock is under way; otherwise the new analyst's watch on the stock, if any, ends, the holding becomes the new analyst's, its triggers stay as they were (the floor included), and the new analyst's Writer is sent to file it under one of its playbooks ([Approvals](../concepts/approvals.md)).

Only one click can win. The order goes to the broker with the same key. A definite no (a 4xx) marks it rejected and cancels a pending buy. Anything unclear, like a timeout, leaves it `PENDING` for the next step.

## Matching to the broker

`reconcile-orders` runs every five minutes, 4 AM to 8 PM ET on weekdays. It finds each pending order by broker ID, or by the key if the ID was never saved. A fill sets the real price and share count. A key the broker has never seen is marked rejected.

A proposal waits the trading days you set (**How long a proposed trade waits for you**, 3 by default), to that day's close (`cardEndsAt`, `lib/proposals/card-life.ts`). Until then it ends only when you answer it, its analyst withdraws it or proposes the trade it wants instead, which replaces it, or it can no longer be done. The 4:20 PM close takes none down, and its trigger turning false doesn't end it. `proposal-expiry` runs every thirty minutes: it lapses a proposal past its end and emails you that it ran out (`lib/emails/card-ended.ts`), and lapses a manual order whose send never finished. A lapse isn't a decline. A declined sale carries your note and the next run must answer it; a lapsed one is "not now".

## What it does to the thesis

The thesis moves at the fill, never when the broker accepts the order (expert review 1.13-5): a limit or an order Good till cancelled may work for hours or days, and one that never fills leaves the stock as it was. A fill seen in the first few seconds moves it at once; a later one moves it when the reconcile job sees the fill, as it does for a sale sent while the market is shut, or a buy whose send came back uncertain but landed. A Day order that hasn't filled by the close is cancelled by the broker, and the reconcile job cancels its new position.

- **A buy** turns Watching into Holding. At the fill, the buy and the "Stop watching if below" come off and the floor goes on. Every Review stays, the playbook's watch Reviews included, until After the buy removes one that no longer fits the holding. "Sell if below" goes on at the approved price, written as whoever chose it: the analyst's with its reason, or yours. The Trade ticket names no upside price: an upside line is a trigger you or the analyst add. Nothing else is stamped, from the playbook, the fill price or the horizon: the playbook's other holding triggers are put on by [the run after the fill](#the-run-after-the-fill). With [stop when buying](../concepts/triggers.md) on, the floor is set to Auto-sell. A floor wider than that percent, or none, is moved up to that percent under the price when you approve; a tighter one, the analyst's or yours, stays where it is. The reconcile job then stamps the buy price with what was paid, and moves that sale floor to the same percent under it.
- **A sale** retires the thesis as sold, whatever fired it, with its triggers as they were. The next morning run's Just sold look decides whether it is watched again (`watch_again` takes off every line that needs a position: a sale, a trim, an add, a line counted from our buy or our cost) or let go; code never puts it back on watch itself.

A sale's label is what fired it: stop or target when a protective trigger woke the run that sold, else manual.

## The run after the fill

Every buy or add that fills gets one run on that stock, [After the buy](../agents/after-the-buy.md): it files the holding under the playbook that manages the trade, by how it will be held, starting from the buy it was (when that is another of its analyst's playbooks, the old playbook's holding lines come off, the new one's go on, and the floor stays), puts the playbook's holding triggers on by reference, each fitted to the thesis with its reason and priced from the setup the buy was made on (a gap key reads the gap the stock's own lines were priced from, not a newer gap on the chart; on a buy out of a flag, the flag's high is the one it broke out over), and writes the trade's note when nobody has. It can't trade. If it fails, the floor still stands.

## Meanwhile

A sale waiting for you is yours to answer, so no agent proposes it again or argues it. The stock's other situations still reach the agents (a note, a review that's due, an add), and they answer those with a note or an edit.

<details>
<summary>Technical details</summary>

#### Checks
`lib/agent/tools/place-trade.ts`: `isExcluded`, the committed-direction guard, the `maxOpenPositions` count over `OPEN` and `PENDING_APPROVAL`, the duplicate-position check and the live-price guard. Sized by `sizeBuy` in `lib/agent/position-sizing.ts` (the analyst's trade size, full or half). The `Order` carries `idempotencyKey` (a UUID) and `intent: "OPEN"`.

#### Gate
`maybeAwaitApproval` and `approvalRequired` in `lib/proposals/maybe-await-approval.ts`; `ApprovalGateAccountUnresolvedError` on live. Switches: `requireApprovalBuysLive`, `requireApprovalSellsLive` (default true), `requireApprovalBuysPaper`, `requireApprovalSellsPaper` (default false) in `prisma/schema.prisma`. A proposal ends at `cardEndsAt` (`lib/proposals/card-life.ts`). `PROPOSAL_TTL_MS`, 24 hours, is only the lapse of a Trade-button order whose send never finished. Alerts: `lib/emails/proposal-pending.ts` (skipped when the analyst's `emailAlerts` is off) and `lib/notify/proposal-push.ts` (needs `NTFY_TOPIC`). An Auto trade's write-up: `lib/proposals/auto-writeup.ts` (the note onto the order, and whether one is still coming) and the agent that writes it, `POST_TRADE_WRITEUP` in `lib/agent/engine/agents/post-trade-writeup.ts`; the email waits in `proposal-pending-email` (`lib/inngest/functions/proposal-pending-email.ts`). Sales are staged in `closeOpenPosition` (`lib/actions/closeTrade.actions.ts`), where `source: "user"` skips the gate.

#### Approval
`approveProposal` in `lib/proposals/execute.ts`; locks from `lib/proposals/position-lock.ts` (`lockPositionSales`, `lockPositionBuys`, `cancelOrphanedSellProposals`). Errors are `ProposalExecutionError` codes such as `ALPACA_REJECTED`, `ALPACA_UNCERTAIN`, `SALE_UNDER_WAY`, `NO_ROOM_IN_POSITION`.

#### Reconcile and expiry
`lib/inngest/functions/reconcile-orders.ts` (`applyFillByIntent`, `moveStopWhenBuyingToFill`, `moveStockOntoHolding`, `moveStockOffHolding`) and `lib/inngest/functions/proposal-expiry.ts`. Decline versus lapse: `lib/agent/declined-sale.ts` (`REJECTED` versus `EXPIRED`, seven-day window, protective sales only).

#### Thesis flips
`lib/proposals/thesis-flips.ts`: `promoteThesisOnApproval` and `armHeldLadderOnFill` for buys (the watch triggers off, the floor and stop when buying on), `closeThesisOnApproval` and `closeThesisForPosition` for sales. On paper with approval off, `place_trade` calls `armHeldLadderOnFill` after the fill.

#### After the buy
`lib/proposals/after-buy.ts` sends `app/buy.filled` from every buy and add fill; [After the buy](../agents/after-the-buy.md) has the rest.

#### Labels
A sale's label is what fired: the protective trigger's STOP or TARGET, else MANUAL (`lib/agent/tools/sell.ts`).

#### Work list
`hasPendingSaleProposal` in `lib/agent/needs-action.ts`.
</details>
