/**
 * Dec 9, 2026 (docs/plans/MISSING_PLAYBOOKS_2026-12-09.md): the Review trigger for a setup you are waiting to see is
 * every run's line, not the Writer's alone. It leaves writer.md for the shared rules, worded for any run. Each old
 * text, then the new.
 */
const REVIEW_LINE = " When you don't know yet which buy the stock will give, a Review trigger is the right line: its reason says what you are waiting to see.";
const GIVE_BACK = "a give-back protects a gain the stock already made.";

/** The Writer's own text since the move: the sentence is the rules'. */
export const withFitsNowWriter = (text: string) => text.split(REVIEW_LINE).join("");

/** The shared rules since the move: a stock may carry several triggers, and a Review is the line for a setup still to come. */
export const withFitsNowRules = (text: string) =>
  text
    .split(GIVE_BACK)
    .join(`${GIVE_BACK} A stock may carry several buys, sales and Reviews at once. When you are waiting to see a setup the stock may give, a Review trigger is the right line, and its reason says what you are waiting to see.`);
