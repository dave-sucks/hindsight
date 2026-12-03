# Sizing and limits

**A trade is sized by what it can lose.** The size comes from the distance to the floor, not from a number an agent likes, so a tight, honest floor earns a bigger position.

This page covers how a buy is sized, who can change the size, and the limits around it.

## The formula

Each buy risks a share of the account. By default that is 1% of equity, set per analyst. Three things scale it:

- **Conviction:** low 0.5, medium 0.75, high 1, strong 1.25.
- **An all-or-nothing event:** half, for a bet into a dated event like a trial readout.
- **A cautious market:** half. See below.

The shares are that risk divided by the distance from the entry to the floor. With $100,000, 1%, high conviction, a $50 entry and a $45 floor, the buy risks $1,000 over $5 a share: 200 shares, $10,000.

With [stop when buying](../concepts/triggers.md) on, the distance is the wider of the stock's floor and the setting's line, because the sale floor will sit on that line. A 4% plan floor with an 8% setting is sized like an 8% stop, and the agent is told so (`sizingStop` in `lib/agent/position-sizing.ts`, for buys and adds).

Then the analyst's dollar limits clamp it: never under its smallest trade, never over its largest, and never over its most in one stock, so a first buy always leaves the room the rule-sized adds need. The agent is told which limit moved it and what the risk alone had asked for. Every buy has a floor (named by the analyst, or the playbook's priced from the chart, or the buy is refused); with no equity reading, the buy is sized from the analyst's band by conviction (the largest trade for strong or high, the smallest otherwise), and the agent is told why. An add risks half the shares a new buy would get. A playbook that buys in two equal halves (Compounder accumulation) sizes its first add from the filled first buy: the same dollars, halved in a cautious market or into an all-or-nothing event, never over the largest trade. Any later add takes the half-risk size.

## Who picks the size

No agent. Inside a run, `place_trade` and `add` have no size field at all, so there is nothing to fill in wrongly. Only your own chat may name a dollar amount. It is honored as given, with a line when it sits outside the analyst's band: "Sized by you: $12,000 — above the analyst's largest trade ($10,000)."

The one limit that still binds you is the most in one stock. An add that would take a position past it is refused, whoever asks. A rule-sized add is trimmed to the room left.

## The market

We read the market from SPY's last close against its 50-day and 200-day averages, with a 1% buffer so a close that barely crosses a line doesn't flip the reading.

- **Cautious:** SPY is more than 1% under its 50-day. New buys are half size.
- **Risk-off:** SPY is more than 1% under its 200-day. Sizing does not change.
- **Risk-on:** otherwise.

The market is an input, never a gate. Every buy tells the agent the reading in numbers (how far SPY is from each average) and what it does to the buy's size; which setups fit which market is in the agent's instructions and playbooks, not in the reading. Nothing refuses a buy because of it.

## Slots

Each analyst holds at most a set number of stocks, 5 by default. A buy awaiting your approval already holds its slot, so counting only open positions would say there is room when the tool would refuse the buy. When an analyst is full, `place_trade` refuses a new buy until one closes. The refusal writes a line in Activity and tells the agent what to do instead: name, in its note on the stock, the holding it would replace and why this is the better use of the money, or say it waits for room. Replacing a holding is your decision.

## Account-wide lines

Two numbers watch the whole account. Open risk is what we'd lose if every floor hit at once, capped at 6% of equity. An industry holds at most two names, because three semiconductor stocks are one bet. Neither refuses anything. Each buy tells the agent where the account would stand, such as "over the 6% limit". Stocks with no floor aren't counted, and are named. See [Approvals](../concepts/approvals.md).

<details>
<summary>Technical details</summary>

#### Sizing
`sizeByRisk` in `lib/agent/position-sizing.ts`: `DEFAULT_RISK_PCT` 1, `CONVICTION_RISK_MULTIPLIER`, `BINARY_RISK_MULTIPLIER` 0.5 (`lib/agent/knowledge/setups.ts`), `CAUTION_SIZE_MULTIPLIER` 0.5, `ADD_RISK_FRACTION` 0.5, and `secondHalfSize` for a playbook with `addSize: "SAME_AS_FIRST"` (`lib/agent/knowledge/setups.ts`). Limits come from `positionBand` (its ceiling is the lower of the largest trade and most in one stock) and `positionTotalCap` (`maxPositionTotal`, 0 means twice the largest trade).

#### Callers
`place-trade.ts` and `add.ts` build their schema with `schemaFor`, which drops `notional` unless the run mode is `PRINCIPAL_CHAT` (an add is sized by `changePosition` in `manage-position.ts`). `sizedByPrincipalLine` words the out-of-band note.

#### Regime
`computeRegime` in `lib/agent/regime.ts`, from the daily `TickerIndicators` snapshot; `REGIME_BUFFER_PCT` is 1.

#### Slots
`maxOpenPositions` on `AgentConfig` (default 5). `place_trade` counts `OPEN` and `PENDING_APPROVAL` positions. `lib/agent/capacity.ts` holds `isFull` and `buyBlockedByFull`; `recordBuyBlockedByFull` writes the Activity line; a buy into a full analyst is refused by the buy tool, which says to name in the note the holding it would replace, or that it waits for room.

#### Account lines
`openRisk`, `heatLine` and `industryLine` in `lib/agent/portfolio-risk.ts`, with `PORTFOLIO_HEAT_PCT` and `MAX_NAMES_PER_INDUSTRY`. `place_trade` adds them to its sizing notes: the reply's `sizing` and the `trade_placed` run event, never the proposal's reason. So does the buy-trigger line (`buyTriggersLine`, `lib/agent/triggers/true-now.ts`): how far the nearest of the stock's buy triggers is when none is true now, a fact and never a refusal.
</details>
