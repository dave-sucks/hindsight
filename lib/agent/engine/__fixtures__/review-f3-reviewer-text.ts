/**
 * Expert review F3 (Dec 7, 2026): the Market Reviewer notes a move out of the ordinary for a stock, with what it
 * moved on, and the old line on a stock moving with another company's news is folded into it.
 */
const OLD =
  "- One note names several stocks only when the event happened to each of them. A stock that only moves with another company's news gets its own note, and never a high one.";
const NEW = [
  "- A move out of the ordinary for that stock since your last digest is something that happened, even when the company said nothing: note what it moved on (its own news, its group, another company's news, a broker's call), or that you couldn't find why. A move on anything but its own news is never a high note.",
  "- One note names several stocks only when the event happened to each of them.",
].join("\n");

/** The Market Reviewer's text as it reads since F3. */
export const withF3ReviewerMoves = (text: string) => {
  if (!text.includes(OLD)) throw new Error("the Market Reviewer text has no old line on a stock moving with another company's news");
  return text.replace(OLD, NEW);
};

/** Dec 7, 2026 (tracker reviewer-missed-mu-downgrade, Fable's read of #1337): the move's list names the whole market, which the digest covers; a broker's rating change on one of our stocks is a note, medium at most. */
const MOVES = NEW.split("\n")[0];
const MOVES_NOW = [
  "- A move out of the ordinary for that stock since your last digest is something that happened, even when the company said nothing: note what it moved on (its own news, its group, another company's news, a broker's call, the whole market), or that you couldn't find why. A move on anything but its own news is never a high note. On a day the whole market moved, the digest says so: a stock that only moved with the market needs no note of its own.",
  "- A broker's rating change on a stock we hold or watch is news on that stock, even on a day its group or the whole market moved: note what the broker said and why, linked. It is a broker's view, so medium at most.",
].join("\n");

/** The Market Reviewer's text as it reads since the rating-change line, on top of withF3ReviewerMoves. */
export const withF3ReviewerRatings = (text: string) => {
  if (!text.includes(MOVES)) throw new Error("the Market Reviewer text has no F3 line on a move out of the ordinary");
  return text.replace(MOVES, MOVES_NOW);
};
