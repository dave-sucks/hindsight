/**
 * Expert review 5.3-5, the run's end (built Dec 4, 2026). The morning run's
 * finish tool, complete_run, is deleted: its runner checks the work list when
 * the model stops (lib/agent/work-list-check.ts), so the run's text and its
 * kickoff no longer name it. Each old text, then the new.
 */

export const REVIEW_53_MORNING: ReadonlyArray<readonly [string, string]> = [
  [
    "Every assistant turn must include at least one tool call until complete_run passes: a text-only turn before it ends the run as FAILED.",
    "A turn with no tool call ends your run, so end only when every stock on your work list has its note or its trade.",
  ],
  [
    "3. Call `complete_run`: it checks that every stock on your work list got its note or its trade, and names any that didn't. Once it passes, end with a few plain lines on what you did:",
    "3. When every stock on your work list has its note or its trade, end with a few plain lines on what you did:",
  ],
  [" Every turn must call a tool until complete_run passes; then end with a few plain lines on what you did.", ""],
];

const apply = (pairs: ReadonlyArray<readonly [string, string]>) => (text: string) => pairs.reduce((t, [was, is]) => t.split(was).join(is), text);

/** The morning run's own text and its kickoff as they read since 5.3-5. */
export const withReview53Morning = apply(REVIEW_53_MORNING);
