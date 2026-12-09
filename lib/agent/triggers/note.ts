/**
 * A trigger's note. Code writes notes too: a template's, or the trigger in
 * words when the owner set one without typing anything. Those say nothing
 * about why, so a run is shown a trigger's note only when a person or an
 * analyst wrote it, and this file is the one place that decides. Pure.
 */

import { sentenceOf, type When } from "./condition";
import type { TriggerAction } from "./types";
import { templateNotes } from "./defaults";
import { levelNotes } from "./price-levels";

/**
 * Every note the deleted seat rules wrote on an analyst's Triggers tab (seeded from its first playbook until
 * 2026-12-09), now and in their earlier words. The analysts' rows still carry them; they read as code's. The
 * compounder's give-back is the owner's words on his analyst's row, so it is not here.
 */
const SEAT_RULE_NOTES: readonly string[] = [
  "Up 10% from our buy: look again, move the stop up under the gain, and set the next level to watch.",
  "Down 12% from our buy: decide on purpose whether to hold or sell, before the stop decides for us.",
  "10 days before the company's event: the size into the decision. Held through, a 60% fall on a no may cost at most 0.5% of the account; the run-up's own sale comes a week before.",
  "30 days after the company's event: if we still own it, sell, or say why we're keeping it.",
  "The company filed an 'other events' report, which is where FDA decisions and trial results show up. Read it before the market finishes reacting.",
  "The company filed a press release, which is where FDA decisions and trial results show up. Read it before the market finishes reacting.",
  "10 days before the company's event: if we own it for the run-up, this is when to sell, one to two weeks before the decision; if we're holding through it, check the position could take a 50% drop on bad news.",
  "Up 10% from entry — re-underwrite: raise the floor under real structure and arm the next milestone.",
  "Down 12% from entry — decide hold-vs-cut deliberately, before the floor decides for us.",
  "10 days before the event date on the thesis: decide the size into the event — hold, trim, or step aside (DAV-279 ruling).",
  "30 days after the event date on the thesis: the catalyst has played; is there a reason to still own it? (DAV-279 ruling)",
  "An 'other events' or press-release filing — where FDA outcomes and trial readouts land. Read it before the market finishes pricing it.",
  "Gave back 15% from the high. This is a question, not a sale: is the reason we bought still true? If yes, hold and raise the floor under real structure (the 20-day low, the breakout level). If partly, trim. Sell only if you can name what broke in the business.",
  "Below the 200-day — the long trend is in question. Review the business, not the chart.",
  "Up 15% from entry — re-underwrite at the new price and raise the floor under real structure (DAV-279 ruling).",
  "Down 15% from entry — decide hold-vs-cut deliberately, before the stop decides (DAV-279 ruling).",
  "Down 15% from its high. A question, not a sale: is the reason we bought still true? If it is, hold, and move the stop up under the gain.",
  "Below its 200-day average: the long-term trend is in doubt. Look at the business, not just the chart.",
  "Up 15% from our buy: is the business doing what we bought it for? If so, it may be time to buy the second half, with the stop moved up under the gain.",
  "Down 15% from our buy: is the reason we bought still true? For a long-term holding, a drop like this means a closer look, never an automatic sale.",
];

const YOU_SET_THIS = ". You set this.";
/** How the account rules' old default ended ("below 6% from the high since we bought — standing rule set by the principal."). */
const STANDING_RULE = " — standing rule set by the principal.";

/** The note on a trigger the owner set without one: the trigger in words. */
export function defaultNote(action: TriggerAction, predicate: When): string {
  return `${sentenceOf({ action, predicate })}${YOU_SET_THIS}`;
}

/**
 * The notes the deleted horizon templates and plan levels wrote (until
 * 2026-11-16). Rows still carry them; they read as code's, never an analyst's.
 */
const RETIRED_CODE_NOTES = [
  "Hard stop at $1. If we hit it the thesis is broken; close and write up the lessons.",
  "8% drop from entry — something material happened. Re-evaluate before deciding to ride it out or trim.",
  "Hard stop at $1.",
  "Target $1 hit. Decide: close at target or trail higher with confidence intact.",
  "Tight stop at $1. Trade-horizon — get out fast on invalidation.",
  "Target $1 hit. Trade plan executed; close.",
  "Entry trigger — price broke above $1. Validate setup and consider INITIATE.",
  "Short entry trigger — price broke below $1. Validate setup and consider INITIATE short.",
  "Price hit the entry level we dismissed. Re-evaluate the PASS — was the rejection wrong?",
  "Floor $1 — below this the setup is wrong, so the plan comes off rather than waiting to be bought.",
  "Target $1 reached before we bought — the move happened without us, so the entry is stale.",
  "Below $1 the setup is wrong, so the plan comes down instead of waiting to buy.",
  "Above $1 the setup is wrong, so the plan comes down instead of waiting to short.",
  "Target $1: when it gets there, I take it, trim, or raise the target.",
  // The buy slot's notes (until 2026-12-09, when buys at prices began to stack).
  "I buy when it breaks above $1.",
  "I buy when it comes back down to $1.",
  "I short when it breaks below $1.",
  "I short when it rallies to $1.",
];

/** A note's words with its numbers taken out, so a template matches at whatever level it was written. */
const words = (note: string) => note.replace(/\d+(?:[.,]\d+)*/g, "#");

let templates: Set<string> | null = null;

/** The trigger's note when a person or an analyst wrote it; null when code did (a template, a default) or there is none. */
export function writtenNote(t: { rationale?: string | null; source?: string | null }): string | null {
  const note = t.rationale?.trim();
  if (!note || t.source === "DEFAULT") return null;
  if (note.endsWith(YOU_SET_THIS) || note.endsWith(STANDING_RULE)) return null;
  templates ??= new Set([...templateNotes(), ...levelNotes(), ...RETIRED_CODE_NOTES, ...SEAT_RULE_NOTES].map(words));
  return templates.has(words(note)) ? null : note;
}
