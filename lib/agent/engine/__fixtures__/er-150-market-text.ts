/**
 * ER-150, the market (built Dec 10, 2026): each market fact once. The market
 * numbers name no stock's report (the stock table's Next report and
 * stock_data's reports do), and the funds board is the industry funds alone,
 * after the market numbers under the market's heading (the sectors are the
 * market numbers' line; a stock's industry is on its line in the stock
 * table). The two sentences that said where those facts were, each old text,
 * then the new.
 */
const REPORTS_LINE = "\n- Our stocks reporting in the next 14 days: MU (held) Tue, Nov 17 after the close.";

const MANAGER: readonly [string, string] = [
  "The sectors and industry funds against the S&P are in your first message, each with the stocks we hold or watch in it.",
  "The sector and industry funds against the S&P are in your first message, and each stock's industry is on its line in the stock table.",
];

const REVIEWER: readonly [string, string] = [
  "The Market numbers in your first message are the index, sector and earnings numbers to use: search the web for what moved them, not for the numbers.",
  "The Market and portfolio part of your first message has the index, sector and industry numbers to use, and the stock table each stock's next report: search the web for what moved them, not for the numbers.",
];

const swap = (text: string, [from, to]: readonly [string, string]) => {
  if (!text.includes(from)) throw new Error(`ER-150 text not found: ${from.slice(0, 60)}`);
  return text.replace(from, to);
};

/** The old market numbers without the book's coming reports. */
export const withoutReportsLine = (text: string) => swap(text, [REPORTS_LINE, ""]);
export const withEr150MarketManager = (text: string) => swap(text, MANAGER);
export const withEr150MarketReviewer = (text: string) => swap(text, REVIEWER);
