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
 * last close; a broker's call the stock is moving out of the ordinary on is high, any other broker's view medium at
 * most; a move on its group, another company's news or the whole market, or one with no reason found, is never high.
 */
const PREMARKET_NOW = [
  "- A move out of the ordinary for that stock since your last digest, before the open included (each stock's line says how it has traded since the last close, and on how many shares), is something that happened, even when the company said nothing: note what it moved on (its own news, its group, another company's news, a broker's call, the whole market), or that you couldn't find why. A move on its group, another company's news or the whole market, or one you couldn't find a reason for, is never a high note. On a day the whole market moved, the digest says so: a stock that only moved with the market needs no note of its own.",
  "- A broker's rating change on a stock we hold or watch is news on that stock, even on a day its group or the whole market moved: note what the broker said and why, linked.",
].join("\n");
const BROKER_IMPACT = "- A broker's view, or a preview of something coming, is medium at most: nothing has happened at the company yet.";
const BROKER_IMPACT_NOW = "- Any other broker's view, and a preview of something coming, is medium at most: nothing has happened at the company yet.";
const HIGH = "- high: something happened at the company since your last digest that could change what we do with the stock today: new guidance, a deal, a leadership change, a regulator's or a court's action, a filing.";
const HIGH_NOW = "- high: something happened at the company since your last digest that could change what we do with the stock today: new guidance, a deal, a leadership change, a regulator's or a court's action, a filing; or a broker's call the stock is moving out of the ordinary on.";

/** The Market Reviewer's text as it reads since the move before the open, on top of withF3ReviewerRatings. */
export const withReviewerPremarket = (text: string) => {
  if (!text.includes(MOVES_NOW) || !text.includes(BROKER_IMPACT) || !text.includes(HIGH)) throw new Error("the Market Reviewer text has no rating-change line, broker's-view line or high line");
  return text.replace(MOVES_NOW, PREMARKET_NOW).replace(BROKER_IMPACT, BROKER_IMPACT_NOW).replace(HIGH, HIGH_NOW);
};

/**
 * Dec 9, 2026 (ER-108): it reads our stocks' headlines first, the biggest positions first, opens one that says the
 * company did or said something new or that a broker took a new view on a line a case rests on, and notes it when it
 * bears on the case; a broker's new view on a case's line is news like a rating change.
 */
const HEADLINES = "News on our stocks is already in your first message: which reported and filed this week, and each one's headlines since the last close. Spend no search looking for it. A headline that could change what we do with a stock today is worth one search, to read what was said and link it in the note.";
const HEADLINES_NOW = "News on our stocks is already read for you, above your first message: each one's headlines since the last close, the material and serious filings of the last 7 days and the stocks that reported in the last 5 sessions, with how far their numbers came in from the estimates. Spend no search looking for more. Read those headlines first, our biggest positions first, against what each case rests on. A headline is only a title. When one says the company did or said something new (a buyback, guidance, a deal, its outlook), or a broker took a new view on a line the case rests on, spend one search on it: read what was said, and note it, linked, when it bears on the case.";
const SEARCH = "Web search. Spend it on the whole market:";
const SEARCH_NOW = "Web search. Spend most of it on the whole market:";
const RATING = "- A broker's rating change on a stock we hold or watch is news on that stock, even on a day its group or the whole market moved: note what the broker said and why, linked.";
const RATING_NOW = "- A broker's rating change on a stock we hold or watch, or a broker's new view on a line its case rests on, is news on that stock, even on a day its group or the whole market moved: note what the broker said and why, linked.";

/** The Market Reviewer's text as it reads since ER-108, on top of withReviewerPremarket. */
export const withReviewerHeadlines = (text: string) => {
  if (!text.includes(SEARCH) || !text.includes(HEADLINES) || !text.includes(RATING)) throw new Error("the Market Reviewer text has no search line, no line on our stocks' headlines or no rating-change line");
  return text.replace(SEARCH, SEARCH_NOW).replace(HEADLINES, HEADLINES_NOW).replace(RATING, RATING_NOW);
};

/**
 * Dec 10, 2026 (Hindsight Issues ER-138): it reads the stock table, a line a stock, and opens the stocks a headline
 * or a move touches with get_theses, together, at a row's depth; the move since the close is the table's Since close.
 */
const TOOL = "## Your tool\nWeb search.";
const TOOL_NOW = '## Your tools\nget_theses opens the stocks in the stock table: their belief and their KPIs, the lines that would prove each case right or wrong. When a headline or a move touches a stock we hold or watch, read that stock with get_theses before you judge it: the stocks a morning\'s news touches by name, together, in one call, at detail "row".\n\nWeb search.';
const READ_FIRST = "Read those headlines first, our biggest positions first, against what each case rests on.";
const READ_FIRST_NOW = "Read those headlines first, our biggest positions first, against what each case rests on, from the stocks you opened.";
const KPIS = "Each stock's KPIs, what would prove its thesis right or wrong, are in your first message: read the news against those lines.";
const KPIS_NOW = "Read the news against the stock's KPIs, what would prove its thesis right or wrong, from its get_theses read.";
const SINCE = "(each stock's line says how it has traded since the last close, and on how many shares)";
const SINCE_NOW = "(the stock table's Since close says how each stock has traded since the last close, and on how many shares)";

/** The Market Reviewer's text as it reads since ER-138, on top of withReviewerHeadlines. */
export const withReviewerStockTable = (text: string) => {
  if (![TOOL, READ_FIRST, KPIS, SINCE].every((x) => text.includes(x))) throw new Error("the Market Reviewer text has no tool line, no headlines-first line, no KPI line or no since-close line");
  return text.replace(TOOL, TOOL_NOW).replace(READ_FIRST, READ_FIRST_NOW).replace(KPIS, KPIS_NOW).replace(SINCE, SINCE_NOW);
};
