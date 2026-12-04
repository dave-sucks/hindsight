# Sizing and limits

**A trade is sized by what it can lose.** The size comes from the distance to the floor, not from a number an agent likes, so a tight, honest floor earns a bigger position.

This page covers how a buy is sized, who can change the size, and the limits around it.

## The formula

Each buy risks a share of the account. By default that is 1% of equity, set per analyst. Three things scale it:

- **Conviction:** low 0.5, medium 0.75, high 1, strong 1.25.
- **An all-or-nothing event:** half, for a bet into a dated event like a trial readout.
- **A playbook still proving itself:** half, for a gap buy on the episodic pivot, until 20 of our own gap buys show they beat the market (the owner's call, Dec 3, 2026). The buy's sizing line says so. It never stacks with the event cut: the smaller one applies.
- **A cautious or risk-off market:** half. See below.

The shares are that risk divided by the distance from the entry to the floor. With $100,000, 1%, high conviction, a $50 entry and a $45 floor, the buy risks $1,000 over $5 a share: 200 shares, $10,000.

With [stop when buying](../concepts/triggers.md) on, the distance is the wider of the stock's floor and the setting's line, because the sale floor will sit on that line. A 4% plan floor with an 8% setting is sized like an 8% stop, and the agent is told so (`sizingStop` in `lib/agent/position-sizing.ts`, for buys and adds).

Then the analyst's dollar limits clamp it from above: never over its largest trade, and never over its most in one stock, so a first buy always leaves the room the rule-sized adds need. The agent is told when a limit cut it and what the risk alone had asked for. The smallest trade does not raise it: a buy whose floor is far away stays at the size its risk allows, and the reply says it is under the smallest trade. Raising it would risk more than the risk per trade, on the very buys whose floors are widest. A trader keeps the risk and takes the smaller position. Every buy has a floor (named by the analyst, or priced by code: the playbook's chart line when it is closer than the analyst's widest stop, else the widest), and none an agent names is wider than the analyst's widest stop; with no equity reading, the buy is sized from the analyst's band by conviction (the largest trade for strong or high, the smallest otherwise), and the agent is told why. That is the one place the smallest trade still sizes a buy: when the risk rule can't run. An add risks half the shares a new buy would get, measured to the holding's own floor; a holding with no floor, or one whose floor the price has passed, is sized from the band, halved, and the agent is told which. A playbook that buys in two equal halves (Compounder accumulation) sizes its first add from the filled first buy: the same dollars, halved in a cautious or risk-off market or into an all-or-nothing event, never over the largest trade. Any later add takes the half-risk size.

## What the reply says

Every buy's reply starts with the position: "The position: 120 shares, $6,000, 5.3% of the account. Floor $45.00, 10.0% under the buy, priced by code from today's chart." A line under it says where that stop sits: on the playbook's line, or at the analyst's widest with how far inside the line. When the agent named the floor itself the line says "set by the agent", and adds ", not the playbook" when the stock has a playbook whose floor it set aside. A stock with no playbook gets one more line: once bought it has only this floor and the account's rules, with no trim, add or time check, and the Writer can pick one first.

Every add's reply also says what the whole holding becomes: its new share count and average cost at today's price, and what it would lose at its floor ("At its $92 floor the whole holding sells $1,840 under its cost, 1.6% of the account"), or that it has no working floor.

Every proposal is priced at today's price, as its card is: "Proposed selling 31 MU at about $700.00, $21,700, up 1.6% from our $689.05." Our cost is only what the gain is measured from.

## Buys need a playbook

An owner's setting in Settings → Trade approvals, on by default. While it is on, a buy on a stock whose research has no playbook is refused, and the agent is told to send the stock to the Writer to pick one, then buy it. With it off, the buy goes through and the reply says what the stock goes without. A playbook is what puts the trims, adds and time check on a holding after the buy; a buy without one has only its floor.

## Who picks the size

No agent. Inside a run, `place_trade` and `add` have no size field at all, so there is nothing to fill in wrongly. Only your own chat may name a dollar amount. It is honored as given, with a line when it sits outside the analyst's band: "Sized by you: $12,000 — above the analyst's largest trade ($10,000)."

The one limit that still binds you is the most in one stock. An add that would take a position past it is refused, whoever asks. A rule-sized add is trimmed to the room left.

## The market

We read the market from SPY's last close against its 50-day and 200-day averages, with a 1% buffer so a close that barely crosses a line doesn't flip the reading.

- **Cautious:** SPY is more than 1% under its 50-day. New buys and adds are half size.
- **Risk-off:** SPY is more than 1% under its 200-day. New buys and adds are half size, as in a cautious market: a market under its 200-day is the weaker of the two, and a trader who halves in the first does not go back to full size in the second.
- **Risk-on:** otherwise.

The market is an input, never a gate. Every buy tells the agent the reading in numbers (how far SPY is from each average) and what it does to the buy's size; which setups fit which market is in the agent's instructions and playbooks, not in the reading. Nothing refuses a buy because of it.

## Slots

Each analyst holds at most a set number of stocks, 5 by default. A buy awaiting your approval already holds its slot, so counting only open positions would say there is room when the tool would refuse the buy. When an analyst is full, `place_trade` refuses a new buy until one closes. The refusal writes a line in Activity and tells the agent what to do instead: name, in its note on the stock, the holding it would replace and why this is the better use of the money, or say it waits for room. Replacing a holding is your decision.

## Account-wide lines

Two facts about the whole account come with every buy. Open risk is what the account would lose if every floor hit at once: "If every floor hit after this buy, the account would lose 6.5% ($6,478). Biggest: ASML $1,429, NVDA $1,268." And the other stocks we hold in the buy's industry, with their share of the account: "Our third Semiconductors stock, with MU and NVDA: together with this buy, 25.6% of the account." Three stocks in one industry are one bet. Neither refuses anything, and neither names a limit, because nothing applies one: a number called a limit that stops nothing teaches an agent that limits can be ignored. Whether either becomes your setting is a later decision.

A holding's floor is its own: the tightest sale on its triggers that protects it, read the same way the stock's page reads it. A holding with no floor, or one the price has already passed, has no working floor. It is not counted as $0 at risk; it is named, with what we hold: "No working floor: MU, about $21,700 held, its $804.00 floor passed; nothing sells it." See [Approvals](../concepts/approvals.md).

<details>
<summary>Technical details</summary>

#### Sizing
`sizeByRisk` in `lib/agent/position-sizing.ts`: `DEFAULT_RISK_PCT` 1, `CONVICTION_RISK_MULTIPLIER`, `BINARY_RISK_MULTIPLIER` 0.5 (`lib/agent/knowledge/setups.ts`) and a playbook's `riskMultiplier` with its `riskWhy` (`buyRiskCut`, the one cut for what a buy is, read by the entry, the add and the second half), `WEAK_MARKET_SIZE_MULTIPLIER` 0.5 (`regimeSizeMultiplier`: cautious or risk-off), `ADD_RISK_FRACTION` 0.5, and `secondHalfSize` for a playbook with `addSize: "SAME_AS_FIRST"` (`lib/agent/knowledge/setups.ts`). Limits come from `positionBand` (its ceiling is the lower of the largest trade and most in one stock) and `positionTotalCap` (`maxPositionTotal`, 0 means twice the largest trade). `RiskSizing.clampedBy` is `LARGEST_TRADE` or null; `underSmallest` marks a buy the risk rule sized under the smallest trade.

#### Callers
`place-trade.ts` and `add.ts` build their schema with `schemaFor`, which drops `notional` unless the run mode is `PRINCIPAL_CHAT` (an add is sized by `changePosition` in `manage-position.ts`). `sizedByPrincipalLine` words the out-of-band note. `positionLine` and `noPlaybookLine` (`place-trade.ts`) are the buy's first lines; `addWholeLine` (`lib/agent/tools/add-sizing.ts`) is the add's. `proposedLine` (`lib/proposals/maybe-await-approval.ts`) words every proposal at today's price.

#### Buys need a playbook
`Account.buysNeedPlaybook` (default true), read by `place_trade` from the account; the toggle is in `components/settings/ApprovalTogglesForm.tsx`, saved by `lib/actions/account-settings.actions.ts`.

#### Regime
`computeRegime` in `lib/agent/regime.ts`, from the daily `TickerIndicators` snapshot; `REGIME_BUFFER_PCT` is 1.

#### Slots
`maxOpenPositions` on `AgentConfig` (default 5). `place_trade` counts `OPEN` and `PENDING_APPROVAL` positions. `lib/agent/capacity.ts` holds `isFull` and `buyBlockedByFull`; `recordBuyBlockedByFull` writes the Activity line; a buy into a full analyst is refused by the buy tool, which says to name in the note the holding it would replace, or that it waits for room.

#### Account lines
`openRisk`, `heatLine`, `noFloorLine` and `industryLine` in `lib/agent/portfolio-risk.ts`. `loadAccountRisk` (`lib/agent/load-account-risk.ts`) reads each holding's floor from its HOLDING thesis's triggers with `computeLadderHealth`, never `Position.stopLoss`, a copy saved at the buy that drifts. `place_trade` adds them to its sizing notes: the reply's `sizing` and the `trade_placed` run event, never the proposal's reason. So does the buy-trigger line (`buyTriggersLine`, `lib/agent/triggers/true-now.ts`): how far the nearest of the stock's buy triggers is when none is true now, a fact and never a refusal.
</details>
