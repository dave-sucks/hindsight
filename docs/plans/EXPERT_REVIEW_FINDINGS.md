# What the reviews show

Each review builds only the fixes inside its own part (`docs/PRINCIPLES.md` §8). Anything bigger it finds goes here: an architecture change, a playbook to create, merge or delete, an analyst to create or change, a new agent or strategy, or a rule outside its part. Nothing is left out for being out of scope or too big.

Each entry says what was found, the evidence, what it would take, who found it, and its status. The lead brings each open entry to the owner, who decides: build it, put it on the Roadmap, or no. A unit adds its entries in its own PR, under the kind that fits.

Status: **Open** (the owner hasn't decided), **Yes** (with where it is built), **Roadmap**, **No**, **Done**.

## Architecture

- **A playbook's horizons reach no agent.** The Writer picks a playbook by its words (`writer.md` lines 19–20 send "buy the pullback" here); the horizons a playbook lists are read by code alone. Would take: a decision on whether horizons mean anything to an agent, then the words or the field. Found by 1.4. **Open.**
- **A buy with no playbook.** 9 of the 17 positions opened in 12 weeks had none, and 23 live stocks have none; they get their sell rules only from the analyst and the account. Should `place_trade` refuse one, the chat included, with "send it to the Writer to name one, then buy"? Would take: the owner's answer, since it changes what his chat can do, then unit 4.1 builds the refusal. Found by unit 0 and 1.1. **Open.**
- **A playbook's widest sale applied only on some holding periods** (`maxPctOn`). Found by 1.4 and 1.5. **Done:** #1091 applies it on every horizon.
- **The bookkeeping tools had no unit** (`complete_run`, `submit_thesis`, `record_run_summary`, `dispatch_thesis_research`, `wait_for_thesis_refresh`). Found by unit 0. **Yes:** unit 4.5 (the owner, Nov 19).
- **Sale proposals mostly expired:** 80 of 91 in 30 days. The approval switch and the owner's attention, not an agent's text. Found by unit 0. **Done:** since #1136 a proposal has no deadline.

## Playbooks: create, merge, delete or rethink

- **Does breaking the setup end the watch?** Every playbook unit asks it on its page, as its own question, never inferred. Found by the lead. **Open, per playbook.**
- **A playbook carries no base rates.** A trader knows a setup's typical hold, how often it works, and its usual win against its usual loss. None is on a playbook. The nightly replay can measure them; whether a playbook shows them is a question for after it runs. Found by the lead, Dec 2. **Open.**
- **Six playbooks had no pick, stock or position in 12 weeks** (momentum flag, insider cluster, estimate revision, sector rotation, near the 52-week high, oversold bounce), and four are on no live analyst. Why: badly written, no analyst that trades them, or no edge? Would take: units 1.9a–1.9f, each with what it would have found on the whole market. Found by unit 0. **Yes:** each is its own unit (the owner, Dec 2).

## Analysts: create or change

- **No seat owns emerging tech leaders.** MU, NVDA, CEG, GEV and PLTR are the book's largest bets. MU is held on the compounder playbook, which it fails; NVDA is held under PEAD Specialist with no playbook. The owner: this trade has to be part of what the firm does. Would take: unit 1.0i (the MU test), with the market replay. Found by 1.0a and the owner, Dec 2. **Yes:** 1.0i, first in the run order.
- **The analysts' strategy texts carry trading mechanics their playbooks own, and some contradict them.** The Secular Compounder's "scale in over 3–6 months" and "I add on weakness" against one add on strength; the Catalyst Event PM's "exit 30 days past the catalyst" against a sale 7 days before the event. The texts run from 768 to 5,188 characters. Would take: units 1.0a–1.0h, against PRINCIPLES §4. Found by 1.5's session and the lead, Dec 2. **Yes:** units 1.0a–1.0h.
- **The account's 6% trail against the Secular Compounder's "down 15% from its high: a question, not a sale".** Found by 1.1. **Done:** the owner's Nov 23 rules put the compounder's 15% trail in the account trail's slot.

## Agents, jobs and strategies to build

- The learning loop (the nightly replay, the weekly look-back, the evening run review, the weekly model check) is on the Task Tracker, Expert Review group. Each review's findings here are what the loop checks later.

## Instructions and rules outside a unit

(None yet.)
