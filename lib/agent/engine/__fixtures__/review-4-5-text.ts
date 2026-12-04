/**
 * Expert review 4.5, the bookkeeping tools (built Dec 4, 2026). The run
 * summary form is deleted (4.5-5): the morning run calls complete_run, its
 * check that every stock on the work list was answered, and ends with a few
 * plain lines on what it did; the writing rules no longer name the
 * summary's lines. Each old text, then the new.
 */

export const REVIEW_45_RULES: ReadonlyArray<readonly [string, string]> = [
  ["each trigger's note, the run-summary lines and your narration", "each trigger's note, a run's closing lines and your narration"],
  ["A one-line field (a run-summary line, a trigger's note) keeps the same order in one sentence.", "A one-line field (a trigger's note) keeps the same order in one sentence."],
  // The Portfolio Manager's own text: its note is the reason whichever came first (4.5-3).
  ["Right after each, write your note on that stock with write_note:", "With each, write your note on that stock with write_note:"],
];

export const REVIEW_45_MORNING: ReadonlyArray<readonly [string, string]> = [
  [
    "Every assistant turn must include at least one tool call. Text-only turns end the run as FAILED. End with complete_run.",
    "Every assistant turn must include at least one tool call until complete_run passes: a text-only turn before it ends the run as FAILED.",
  ],
  [
    "3. `record_run_summary` describing what you DID — theses you touched and what action, trades placed, watchlist edits. Don't enumerate every thesis you read; the conversation IS the audit log. Then `complete_run`.",
    "3. Call `complete_run`: it checks that every stock on your work list got its note or its trade, and names any that didn't. Once it passes, end with a few plain lines on what you did: the trades you proposed, the triggers you moved, what you left and why. That is the last thing the owner reads on the run's page; your notes and trades are the record.",
  ],
  ["act on it, or write one sentence in the run summary saying why not.", "act on it, or say in one sentence in your closing lines why not."],
  [
    "Every turn must call a tool; text-only turns terminate the run as FAILED. End with complete_run.",
    "Every turn must call a tool until complete_run passes; then end with a few plain lines on what you did.",
  ],
];

const apply = (pairs: ReadonlyArray<readonly [string, string]>) => (text: string) => pairs.reduce((t, [was, is]) => t.split(was).join(is), text);

/** The house rules and how you write, and the Portfolio Manager's note line, as they read since 4.5. */
export const withReview45Rules = apply(REVIEW_45_RULES);
/** The morning run's own text and its kickoff as they read since 4.5. */
export const withReview45Morning = apply(REVIEW_45_MORNING);
