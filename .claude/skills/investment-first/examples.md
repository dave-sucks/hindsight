# Try Investment First

These are fictional examples. All times, prices, rules and company names are illustrative. They are neither Hindsight run records nor trading recommendations.

## Installation check

In Claude Code, type `/investment-first` followed by this question.

> Our earnings analyst keeps finding companies we never buy. Should we build a new financials API? Give me your first move in two sentences.

A good answer might be

> I’d trace one recent candidate from the release through the analyst’s actual inputs, entry rule and approval window to see whether the pass was justified. If a fact was missing, I’d supply just that fact in a replay at the original price and see whether it changes the decision before spending money on an API.

If you give Claude a case, it should analyze that case directly. It should never claim to have inspected a run it cannot see.

## Reopen a drifting plan

Halfway through a discussion of a new screening service, enter `/investment-first` by itself. Claude should identify the original decision, preserve constraints, and explain what part of the build survives. It should avoid restarting the conversation or assuming the latest architecture is the goal.

### Simulation A · The information was already there

At 8:10 a.m. ET, fictional Alder releases results and cuts full-year guidance. The release with the cut reaches Hindsight at 8:12. At 9:40, the earnings analyst sees the quarterly beat and a price of $48. Its input omits the guidance paragraph. It proposes entry. The example mandate requires guidance to hold or improve.

**Recommendation.** Test routing the existing paragraph into the analyst’s Look. Defer buying another data feed.

| Same 9:40 decision | Original input | With the existing paragraph |
| --- | --- | --- |
| Alder at $48 | Propose entry on the beat | Pass because the cut breaks the mandate |
| Control, fictional Birch at $48 with unchanged guidance and all other criteria met | Propose entry | Still propose entry |

The desired change is fewer unsupported proposals. Keep price, review time and playbook fixed. If the analyst sees the cut and still proposes entry, inspect how it applies the mandate. If the original source consistently lacks timely guidance, investigate coverage. Neither outcome by itself establishes improved portfolio returns.

### Simulation B · The analyst was right to wait

Fictional Cedar raises guidance. At 10 a.m. ET, the analyst sees both the release and the $82 quote. For this exercise the existing playbook requires a price at or below $75 and intact guidance. The analyst chooses Watch. A week later the stock briefly trades at $74 with guidance intact. The next scheduled Look occurs after it recovers to $81.

**Recommendation.** Keep the original Watch. Check whether the existing price trigger was armed, delivered and reviewed in time. If the trigger was missing, replay with it enabled. At $74, the expected change is a timely reassessment of eligibility and competing uses of capital. A fill remains uncertain.

**Control.** If the same stock stays at $82 with no new information, the analyst should keep waiting. If the trigger did fire and clearance consumed the entire window, analyze feasible timing instead of loosening entry criteria.

**What would justify engineering?** If a correctly configured trigger repeatedly arrives after the viable review window, measure that delay and test a smaller scheduling fix. Compare decision timing first, then evaluate returns with the same clearance delays and execution assumptions.
