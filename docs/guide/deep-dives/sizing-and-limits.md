# Sizing and limits

**A buy spends the analyst's trade size, in full or half.** You set two numbers per analyst; the agent picks full or half on each buy and says why when it is half. The floor decides when we sell, never how much we buy.

This page covers how a buy is sized, who can change the size, and the limits around it.

## The two settings

Each analyst has two money settings, on its Settings screen:

- **Trade size:** what a new buy spends. $8,000 for a new analyst.
- **Most in one stock:** the most the analyst may hold in one stock, adds included. $16,000 for a new analyst.

Each is saved as you type it. One under $100 is refused, with the reason shown on the form; nothing raises it. The two are not tied: with most in one stock under the trade size, both stay as typed, a full buy is capped at most in one stock, and the form and every buy's reply say so.

With no analyst's trade size (a stock with no analyst, bought from the unpinned chat or by the Portfolio Manager), a buy or an add is refused: no number from code stands in. Your chat can name the dollars instead.

## Full or half

On each buy the agent picks `full` (the trade size) or `half` (half of it). Code turns that into dollars at the live price, never over the room left under most in one stock, and the dollars into the whole number of shares closest to them (an approved trade is sent as shares): LLY's $5,000 half at $1,358 is 4 shares, $5,433. Rounding up never takes it past most in one stock; an add rounds the same way inside the room left. When half fits is the analyst's to say, in its strategy's way of sizing, and the playbook's: the episodic pivot and the leader after a sector sell-off buy half while they prove themselves, a run-up into an all-or-nothing event buys half, and the compounder buys in two halves. When the agent buys half, its note on the stock says why, and that note is the proposal's reason.

An Auto buy (a trigger on Auto, no agent deciding) is a full buy.

An add is half the trade size, trimmed to the room left under most in one stock. An add that would leave no room for one share is refused, with what to do instead.

Nothing else sizes a buy: not the distance to the floor, not conviction, not the market, not the risk per trade. A trader who sizes by a dollar amount keeps the floor for what it is for, the price where the case is wrong.

## What the reply says

Every buy's reply starts with the position: "The position: 120 shares, $6,000, 5.3% of the account. Floor $45.00, 10.0% under the buy, priced by code from today's chart." A line says where the dollars came from: "A full buy: $10,000, this analyst's trade size, about 200 shares", "A half buy: $5,000, half this analyst's $10,000 trade size, about 100 shares", or "A full buy would be $10,000; capped at the most this analyst may hold in one stock, $8,000: about 21 shares." A line under it says where that stop sits: on the playbook's line, or at the analyst's widest with how far inside the line. When the agent named the floor itself the line says "set by the agent", and adds ", not the playbook" when the stock has a playbook whose floor it set aside. A stock with no playbook gets one more line: once bought it has only this floor and the account's rules, with no trim, add or time check, and the Writer can pick one first.

Every add's reply says its dollars ("Add: $5,000, half this analyst's $10,000 trade size", or "Add: $3,000, the room left under the most this analyst may hold in one stock ($20,000); half the $10,000 trade size would be $5,000") and what the whole holding becomes: its new share count and average cost at today's price, and what it would lose at its floor ("At its $92 floor the whole holding sells $1,840 under its cost, 1.6% of the account"), or that it has no working floor.

Every proposal is priced at today's price, as it shows on screen: "Proposed selling 31 MU at about $700.00, $21,700, up 1.6% from our $689.05." Our cost is only what the gain is measured from.

## Buys need a playbook

An owner's setting in Settings → Trade approvals, on by default. While it is on, a buy on a stock whose research has no playbook is refused, and the agent is told to send the stock to the Writer to pick one, then buy it. With it off, the buy goes through and the reply says what the stock goes without. A playbook is what puts the trims, adds and time check on a holding after the buy; a buy without one has only its floor.

## Use margin

An owner's setting in Settings → Trade approvals, off by default. While it is off, a buy or add is paid from the account's cash, the same for every way a buy is made (an agent, an Auto trigger, your chat, the Trade button) and again when you approve a proposal. The buys sent to Alpaca and not yet filled are counted against it first: its cash hasn't paid for them yet (three buys approved before the open all show in the cash until they fill). A proposal waiting for your approval spends nothing, since you may never approve it, and it is checked again when you do. On Dec 18 four waiting buys refused PANW's buy twice; 15 minutes later two of them were taken back, and a third expired. One bigger than what is left is refused, in numbers, with what can be done instead: "The account has $10,000.00 in cash; $7,000.00 of it is held for 2 buys sent and not yet filled, which leaves $3,000.00, and this buy is $4,000.00. … Half ($2,000.00) fits: propose it at half, or wait for cash. Or the owner turns Use margin on." A short is a sale, not a buy: it spends no cash, so the setting never checks it, and its reply says so; Alpaca sells short only on a margin account, by its own rules. On, buys can borrow, up to what Alpaca allows.

## Who picks the size

You set the trade size and most in one stock. Inside a run the agent picks full or half, and `place_trade` and `add` have no dollar field, so there is no amount to fill in wrongly. Only your own chat may name a dollar amount. It is honored as given, with a line when it is above the trade size: "Sized by you: $12,000, above the analyst's trade size ($10,000)."

The one limit that still binds you is the most in one stock. An add that would take a position past it is refused, whoever asks. An add the tool sizes is trimmed to the room left.

## The market

We read the market from SPY's last close against its 50-day and 200-day averages, with a 1% buffer so a close that barely crosses a line doesn't flip the reading.

- **Cautious:** SPY is more than 1% under its 50-day.
- **Risk-off:** SPY is more than 1% under its 200-day.
- **Risk-on:** otherwise.

The market is an input, never a gate, and it sizes nothing. Every buy tells the agent the reading in numbers (how far SPY is from each average); which setups fit which market is in each playbook's Needs and rules, and whether a weak market makes a buy half is the agent's call from its strategy. Nothing refuses or halves a buy because of it.

## Slots

Each analyst holds at most a set number of stocks, 5 by default, saved as you type it with no top (a number under 1, or not whole, is refused with its reason on the form, never moved to fit; expert review 1.10-8). A buy awaiting your approval already holds its slot, so counting only open positions would say there is room when the tool would refuse the buy. Slots are counted in the book the analyst trades (paper or live): a live analyst's paper positions take none of its live slots. When an analyst is full, `place_trade` refuses a new buy until one closes. The refusal writes a line in Activity and tells the agent what to do instead: name, in its note on the stock, the holding it would replace and why this is the better use of the money, or say it waits for room. Replacing a holding is your decision.

## Account-wide lines

Two facts about the whole account come with every buy. Open risk is what the account would lose if every floor hit at once: "If every floor hit after this buy, the account would lose 6.5% ($6,478). Biggest: ASML $1,429, NVDA $1,268." And the stock's industry and sector, each one's share of the account after the trade with the other stocks we hold in it, from the stock's saved GICS place: "Semiconductors & Semiconductor Equipment, with NVDA: 24.0% of the account with this add; Information Technology, with NVDA, PLTR and IOT: 49.0%." A stock not classified yet says so (expert review 1.14-4). The portfolio snapshot (`get_positions`) lists the same shares for the whole account, each sector's industries under its total.

Which stocks in different industries rise and fall together (CEG and GEV ride the same power demand as the chips) is the agents' judgment, said in their own words when it matters, never a saved label: the "bet" label the Writer wrote from Dec 4 was deleted on Dec 5 (expert review 1.14-1), because a label each agent words its own way can't be added up honestly.

None of these is a limit (expert review 1.10-4, your call, Dec 4): not open risk, not an industry, not a sector. What stops a buy is your settings on each analyst (trade size, most in one stock, stocks held at once) and the account's cash, the one limit across analysts. The industry and sector shares are facts the agents weigh. A number called a limit that stops nothing teaches an agent that limits can be ignored.

A holding's floor is its own: the tightest sale on its triggers that protects it, read the same way the stock's page reads it. A holding with no floor, or one the price has already passed, has no working floor. It is not counted as $0 at risk; it is named, with what we hold: "No working floor: MU, about $21,700 held, its $804.00 floor passed; nothing sells it." See [Approvals](../concepts/approvals.md).

<details>
<summary>Technical details</summary>

#### Sizing
`lib/agent/position-sizing.ts`: `sizeBuy` (`BUY_SIZES`, full or half of `tradeSizeOf`, capped by `mostInOneStock`, its shares from `sharesFor`, the one rounding rule, which an add's `addShareCount` calls too) and `sizeAdd` (half the trade size, trimmed to the room left; it refuses when no share fits). `tradeSizeOf` and `mostInOneStock` return the setting or null: no fallback number. With no trade size `sizeBuy` and `sizeAdd` refuse with `NO_TRADE_SIZE`; with no most in one stock, code caps nothing of its own. Every run and the chat pass the analyst's settings (`analystToolSettings`, `lib/agent/tool-context.ts`). New analysts start at `NEW_ANALYST_NUMBERS` and `NEW_ANALYST_DEFAULTS` (`lib/analyst-settings.ts`); every save goes through `moneyFields` in `normalizeAnalystPatch`, which refuses a value `moneyProblem` names (under `MIN_TRADE_SIZE`, $100) and writes the rest as typed; the Settings form shows the same reason.

Risk per trade (`AgentConfig.riskPct`) is gone (expert review F4, Dec 7). A holding can sit over its analyst's most in one stock (its price rose, it was bought before the setting, or you bought it). Nothing trims it: the setting limits new buys and adds, not a holding's size. Its Position in the stock table states its share of the account and how far it is over, in those words (`openPositionWords`, `lib/agent/position-line.ts`).

#### Callers
`place-trade.ts` takes `size` (`full` | `half`): required in a run, optional in the chat, where it defaults to full and `notional` may name dollars (`schemaFor`). An Auto buy (`doItCall`) passes no size, so it is a full buy. The add is sized by `changePosition` in `lib/trading/change-position.ts`, which re-checks most in one stock for any amount, the owner's included. `sizedByOwnerLine` words the chat's amount. `positionLine` and `noPlaybookLine` (`place-trade.ts`) are the buy's first lines; `addWholeLine` (`lib/agent/tools/add-sizing.ts`) is the add's. `proposedLine` (`lib/proposals/maybe-await-approval.ts`) words every proposal at today's price. The approval path re-checks most in one stock at the fill (`lib/proposals/execute.ts`, `lib/trading/manual-order.ts`).

#### Buys need a playbook
`Account.buysNeedPlaybook` (default true), read by `place_trade` from the account; the toggle is in `components/settings/ApprovalTogglesForm.tsx`, saved by `lib/actions/account-settings.actions.ts`.

#### Use margin
`Account.useMargin` (default false). `cashProblem` in `lib/trading/margin.ts` reads it, Alpaca's `cash` (never `buying_power`) and the buys sent and not yet paid for (`waitingBuys`: BUY-side OPEN and ADD orders in the book, PENDING on any stock, the part not filled; a proposal AWAITING_APPROVAL isn't counted; shares × the proposed price, or the position's cost); a SELL (a short) returns null, and its reply carries `SHORT_CASH_LINE`; `place_trade`, `add`, the Trade button (`planManualOrder`, `MarketNow.useMargin` and `MarketNow.waiting`) and `approveProposal` (`NOT_ENOUGH_CASH`) each ask it. A cash read that fails, with the setting off, refuses the buy.

#### Regime
`computeRegime` in `lib/agent/regime.ts`, from the daily `TickerIndicators` snapshot; `REGIME_BUFFER_PCT` is 1. Its line is the reading only, with no size.

#### Slots
`maxOpenPositions` on `AgentConfig` (default 5), saved as given, a whole number 1 or more (`slotsProblem`, `MIN_OPEN_POSITIONS`, `lib/analyst-settings.ts`). `place_trade` counts `OPEN` and `PENDING_APPROVAL` positions in the run's book (`slotCount`, `lib/agent/slots.ts`, the one count the trade tools, the analyst brief, the room lines and the Activity line read). `lib/agent/capacity.ts` holds `isFull` and `buyBlockedByFull`; `recordBuyBlockedByFull` writes the Activity line; a buy into a full analyst is refused by the buy tool, which says to name in the note the holding it would replace, or that it waits for room.

#### Account lines
`openRisk`, `heatLine`, `noFloorLine` and `industryShareLine` in `lib/agent/portfolio-risk.ts`. `loadAccountRisk` (`lib/agent/load-account-risk.ts`) reads each holding's floor from its HOLDING thesis's triggers with `holdingFloor` (`lib/trading/holding-floor.ts`), the one reader of a holding's floor, and its GICS place with `getStockGics` (`lib/universe/stock-gics.ts`); the snapshot's sector and industry lines are `industryLines` (`lib/portfolio/snapshot.ts`). `place_trade` and `add` add them to their sizing notes: the reply's `sizing` and the `trade_placed` run event, never the proposal's reason. So does the buy-trigger line (`buyTriggersLine`, `lib/agent/triggers/true-now.ts`): how far the nearest of the stock's buy triggers is when none is true now, a fact and never a refusal.
</details>
