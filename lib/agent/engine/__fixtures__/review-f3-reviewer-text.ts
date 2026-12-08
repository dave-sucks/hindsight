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

/**
 * Dec 8, 2026 (gap g-reviewer-premarket, Fable's read of #1352): each stock's line says how it has traded since the
 * last close; a broker's view is medium, and high when the stock is moving out of the ordinary on it; a move on its
 * group, another company's news or the whole market is never high.
 */
const PREMARKET_NOW = [
  "- A move out of the ordinary for that stock since your last digest, before the open included (each stock's line says how it has traded since the last close, and on how many shares), is something that happened, even when the company said nothing: note what it moved on (its own news, its group, another company's news, a broker's call, the whole market), or that you couldn't find why. A move on its group, another company's news or the whole market is never a high note. On a day the whole market moved, the digest says so: a stock that only moved with the market needs no note of its own.",
  "- A broker's rating change on a stock we hold or watch is news on that stock, even on a day its group or the whole market moved: note what the broker said and why, linked.",
].join("\n");
const BROKER_IMPACT = "- A broker's view, or a preview of something coming, is medium at most: nothing has happened at the company yet.";
const BROKER_IMPACT_NOW = "- A broker's view is medium, and high when the stock is moving out of the ordinary on it. A preview of something coming is medium at most: nothing has happened at the company yet.";

/** The Market Reviewer's text as it reads since the move before the open, on top of withF3ReviewerRatings. */
export const withReviewerPremarket = (text: string) => {
  if (!text.includes(MOVES_NOW) || !text.includes(BROKER_IMPACT)) throw new Error("the Market Reviewer text has no rating-change line or no broker's-view impact line");
  return text.replace(MOVES_NOW, PREMARKET_NOW).replace(BROKER_IMPACT, BROKER_IMPACT_NOW);
};
