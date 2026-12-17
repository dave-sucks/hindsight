/** The sentences that said the market and the write-ups were in the first message, now that they are read before it (up-front calls). */
const swap = (pairs: ReadonlyArray<readonly [string, string]>) => (t: string) => pairs.reduce((out, [was, is]) => out.replace(was, is), t);

export const withMarketCallsManager = swap([
  ["Judge how much to own from the market lines in your first message:", "Judge how much to own from the market's numbers, read for you before your first message:"],
  ["The sector and industry funds against the S&P are in your first message, and each stock's industry", "The sector and industry funds against the S&P are in the market's numbers, and each stock's industry"],
  ["The look back's last write-up names what the desk missed", "The look back's last write-up (`get_writeups`) names what the desk missed"],
  ["its notes are in the Market digest and on each stock", "its notes are in the Market Reviewer's digest and on each stock"],
  ["your next run and the Friday look back read it.", "your next run reads it, and the Friday look back can."],
]);

export const withMarketCallsReviewer = swap([
  [
    "The Market and portfolio part of your first message has the index, sector and industry numbers to use, and the stock table each stock's next report",
    "The market's numbers, read for you before your first message, have the index, sector and industry numbers to use, and the stock table each stock's next report",
  ],
  ["- Every number comes from your first message or a page you found in this run.", "- Every number comes from your first message, the reads made for you before it, or a page you found in this run."],
  ["- Read the market from the numbers in your first message:", "- Read the market from the market's numbers:"],
  ["- Your last digest is in your first message.", "- Your last digest is read for you before your first message."],
]);
