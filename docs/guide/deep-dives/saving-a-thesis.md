# Saving a thesis

**A save is a patch.** Every agent write to a [thesis](../concepts/theses.md) goes through one save (`saveThesis`), whichever tool asks for it (`write_note`, `edit_triggers`, `set_conviction`, `set_catalyst_date`, `stop_watching`, `watch_again`, and the Writer's `update_thesis`), and it changes only what is different from what is stored.

This page covers how a save lands, what each agent is allowed to change, and what happens when part of a save is refused.

## What a save does

When an agent saves, the first thing the tool does is throw away every value that equals what is already stored. An agent that reads a stock and sends the whole form back changes nothing, and the Activity line records only what moved.

**A level is a trigger.** A save has no price fields: the buy, the floor and any upside level are triggers, changed, added and removed by `edit_triggers` (`edit` by id, `add`, `remove` by id).

A field that can't be applied comes back by name in `refused_fields`, with the one thing to change. The rest of the call lands. A save is refused whole only when nothing in it can land:

- The thesis doesn't exist, or isn't yours.
- The thesis is finished (passed or retired). A sold stock is the exception: it may go back on watch or get a note.
- A stock with no view yet is saved without a `direction`. Code sends it to the [Writer](../agents/writer.md) instead, when its review clock or one of its triggers comes due.
- A stock with no view yet is committed without its triggers, or with triggers that don't check out.

A save with nothing left to change still counts as a review: it writes one "reviewed" line and moves the review clock.

## Your edit wins

If you set a field by hand after a run started, the run can't change it. The field comes back refused: "You set this by hand at 9:41 ET; not changed." A trigger you set is yours whenever you set it: an agent may only tighten your stop, and it stays yours; anything else comes back refused with "say it in your note" ([triggers](../concepts/triggers.md)). Your chat is exempt, because it is you.

## Each agent gets its own tools

Every job is its own tool, and an agent is given only the ones it may use, each with only the fields its job needs. A field that is offered gets filled, so a field an agent may not change is never offered.

| Who | Its thesis tools |
|---|---|
| The Writer, the Holding refresh | `submit_thesis`, which code saves as `record_thesis` or `update_thesis` (on no agent's list), then `edit_triggers` |
| Chat | `write_note`, `edit_triggers`, `set_conviction` (the conviction, the outlook and the opinion, at your word), `set_catalyst_date`, `stop_watching`, `watch_again`, `watch_stock`, `pass_on_stock` |
| Morning run | `write_note` (with the verdict, and any new conviction, outlook or opinion), `edit_triggers`, `set_catalyst_date`, `stop_watching`, `watch_again` |
| Trigger run | `write_note` (the same), `edit_triggers` and `stop_watching`, on its own stock |
| Portfolio Manager | `write_note` with no verdict: no trigger, no status, no conviction |

In a run, `write_note` names its stock by ticker and code finds the thesis (`thesisOfTicker`): the run's analyst's open thesis on it, or, for the Portfolio Manager, the account's open thesis on it, with the analyst's name (`analyst`) when two analysts have the stock. The lookup is the run's account's only. A trigger run's stock is code's. A ticker with no open thesis, or another analyst's, is refused with what to do instead. The morning book gives an id only for a stock in a situation, so a note sent to an id from memory was lost (ACN, Dec 7, 2026).

The company, the belief, the KPIs and the bull and bear cases are the Writer's and the Holding refresh's alone. A review's note ends with its verdict (stronger, unchanged, weaker or broken) and names the earlier line it answers; a wrong verdict word or line id comes back by name and the rest of the save lands. The note may also change the conviction, the outlook and the opinion. A review's opinion is edits to the stored one, each quoting the text it replaces, found there once; what no edit quotes stays, a quote found nowhere or twice comes back with the stored opinion, and the reply gives the opinion as saved. The save takes any opinion a review sends: a review sends one when its call changed, which is the analyst's judgment ([How a review works](../concepts/reviews.md)). A test pins each caller's tools and fields, so a new field has to be placed on purpose.

## Triggers, one at a time

A trigger list is never replaced whole. An agent sends `edit_triggers` with `add`, `edit` (by id) or `remove` (by id); each op is an object carrying its reason (a trigger's or an edit's `rationale`, a removal's `reason`, kept on its Activity record). An add may name one of the stock's playbook triggers by its reference (W1, H2), and a price in an agent's own trigger may be a chart key (`{swingLow}`): code writes today's number from the chart before the save, and one it can't write comes back with why. That is the only way a trigger changes, besides the playbook's watch triggers the Writer's save writes. Each op is one line in Activity. A refused op comes back by id and the rest land; an add or edit that lands comes back as the trigger now reads, its sentence beside its reason (`saved`), so the agent sees "Add if below $406.88" next to its own "back through its old high". An edit keeps the trigger's id; one that changes its condition or action starts it fresh, so a true one fires at the next check. An agent's level change must carry a reason, so the sentence moves with the number. See [Triggers](../concepts/triggers.md).

## Floors only go up

On a stock we hold, no agent can lower or widen a protective level, remove it, or switch a floor from selling straight away to asking an agent first. An agent once lowered a floor it had raised hours earlier, with sale proposals still waiting. Chat is bound too. Only your edits on the thesis sheet skip the rule.

A stock we hold carries a sale while your **A holding must carry a sale** is on (Settings → Triggers, on by default): a save that would leave it no sell trigger, its own or one it inherits, is refused with the fix, yours included. Off, the save goes through and its answer says the holding has no sale ("0 sell triggers … nothing sells the position").

## When a save is refused

Every refusal is recorded. The agent reads it once, as the tool's answer with what to do instead; no later run is reminded of it. The homepage Activity shows refused trades for 30 days and the Runs page's Activity tab all of them, and both show other refusals still open for 14 days, until the same tool lands on the same stock, or the stock is closed or passed and nothing there can answer it. A refusal of a single field isn't shown, since the rest of that call landed. A passed stock, or one no longer watched, takes no notes or edits, and its refusal says nothing more is owed, so it is never listed as open (`NO_LONGER_OWED`, `lib/agent/refusals.ts`). A sold stock still takes its one review: its refusal names the note that lets it go and `watch_again`.

An agent that sends the same refused call a third time is stopped, and the run closes as failed with the reason named; nothing more is said to it before then. Morning runs, [trigger](../agents/trigger-runs.md) runs and the other scheduled agents have this guard; the chat does not.

Status changes follow one table. An agent can drop a stock it watches (`stop_watching`, retired as dropped) or put a sold one back on watch (`watch_again`). It can't mark a stock held or sold: those follow the order. Stopping a watch closes the stock, so its reason is the stock's closing note, written in full: no note follows it (NTNX and CRM each lost a fuller note written after, expert review 4.3). Watching a sold stock again takes off every line that needs a position: a sale, a trim, an add, and a line counted from our buy or our cost, each a line in Activity, the same lines `edit_triggers` refuses on a watch.

## What the agent reads back

The chat's screen draws the stock card; the agent's copy of the answer has none. A save that leaves a live stock ends with its triggers against today's price, the list `edit_triggers` gives: each line's distance, which already hold, and "No buy" or "No working floor" when that is so. A note's answer says what was saved: "Note saved on NVDA: verdict WEAKER; conviction stays medium; outlook bullish to neutral" (it read "Reviewed NVDA thesis: no changes" before, expert review 4.3). Setting an event date answers with each line that counts from it and the day it can first fire, and on a watch the playbook's lines the stock lacks. An event date is a day the company or a regulator set (an FDA decision, a vote, a readout), never the next earnings report, which the report lines read from the calendar. A note's "answers this line" takes an Activity line's id, never a trigger's.

<details>
<summary>Technical details</summary>

#### Patch
`dropUnchanged` in `saveThesis` (`lib/agent/tools/update-thesis.ts`) runs first; `refuseField` collects `refused_fields`. A seed's commitment is checked as sent. The schema has no level fields, so nothing but a `remove` in `edit_triggers` removes a trigger. The trigger run calls OpenAI's Responses API, which fills every field of a tool that sends no `strict`; the morning run calls Chat Completions, which doesn't.

#### Hand edits
`handEditsSince` reads `ThesisUpdate` rows since the run's start that `isYourEdit` marks. Skipped for `PRINCIPAL_CHAT`.

#### Doors
`schemaFor` in `lib/agent/define-tool.ts` builds each caller's schema. Each caller's tools and fields are pinned in `lib/agent/tools/thesis-doors.test.ts`.

#### A review's note
`reviewProblem` in `lib/agent/thesis-review.ts` refuses a note that doesn't end its review, and `write_note` (`lib/agent/tools/write-note.ts`) runs it before the save. Replayed on MU's Dec 1 note in `lib/agent/tools/write-note.opinion.replay.test.ts`: an unchanged look that moved the call from hold to sell saves its opinion. The opinion's edits are `applyOpinionEdits` (`lib/agent/opinion-edits.ts`), run before `reviewProblem`.

#### Trigger ops
`applyTriggerOps` in `lib/agent/triggers/ops.ts`, shared with the thesis sheet and the buy's fill. Then one check of the result, `checkLadder`.

#### Ratchet
`protectiveRatchetViolations` in `lib/agent/triggers/ratchet.ts`, run by `ops.ts` when the actor is an agent and the status is `HOLDING`; on any other status, `watchLineViolations`: an agent's op that loosens a Stop watching line, or removes it while the stock keeps a buy, is refused. An agent's save always sends `actor: "AGENT"`; the sheet sends `PRINCIPAL`. The Writer's save sends the old playbook's watch triggers in `playbook_off_ids`, which come off as `SYSTEM`.

#### Refusals
`GateRejection` in `prisma/schema.prisma`, written by `recordGateRejection` and closed by `resolveGateRejections` (`lib/agent/gate-rejections.ts`). Shown by `loadAttempts` in `lib/thesis/account-activity.server.ts`; recorded on the run by `recordOpenRefusalsEvent` (an `action_blocked` event no screen shows yet); a closed stock's refusal is `terminal_status` in `lib/agent/thesis-transitions.ts`. The repeat guard is `lib/agent/repeat-refusal.ts` (stop at 3), wired into `morning-research.ts`, `tactical-run.ts` and the agent runner (`lib/agent/engine/run.ts`).

#### Replies
`withoutCard` and `withTriggersNow` in `lib/agent/tools/thesis-reply.ts` (the list is `triggersNow`, `lib/agent/triggers/true-now.ts`); the note's line is `noteSavedLine` in `update-thesis.ts`; the event date's lines are `eventDateLines` in `lib/agent/tools/set-catalyst-date.ts`, over `firstFireDate` (`lib/agent/triggers/fire-date.ts`) and `missingPlaybookTriggers` (`lib/agent/knowledge/playbooks.ts`). `record_thesis` (behind `pass_on_stock` and the Writer's save) no longer refuses a stock whose quote wasn't pulled earlier in the run: it reads its own quote.

#### Status table
`lib/agent/thesis-transitions.ts`: `checkStatusTransition`, `checkTerminateWithoutClose`, `checkWatchingOptOut`.
</details>
