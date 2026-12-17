/**
 * ER-189 (2026-12-16): the blocks no decision used left the first message, and the sentences that named them say where
 * the fact is now: the other analysts are list_analysts', the Market Reviewer's own notes are in each stock's Activity.
 */
const OTHERS_WAS = "(the other analysts are listed, each with what it owns and its playbooks)";
const OTHERS_IS = "(list_analysts gives the other analysts and their playbooks)";
const NOTES_WAS = "Your notes of the last 5 days are in your first message: a story you already noted";
const NOTES_IS = "Your notes on a stock are in its Activity, in its get_theses read: a story you already noted";

/** The Holding refresh's own text; the Writer's has no such sentence. */
export const withEr189Own = (text: string): string => text.replace(OTHERS_WAS, OTHERS_IS);

export const withEr189Reviewer = (text: string): string => {
  if (!text.includes(NOTES_WAS)) throw new Error(`er-189-text: not found: ${NOTES_WAS.slice(0, 60)}`);
  return text.replace(NOTES_WAS, NOTES_IS);
};
