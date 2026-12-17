/** ER-189 PR F: the research rules say the stock's data is the get_stocks read made before the first message. */
export const withEr189FResearch = (text: string) =>
  text
    .replace("The stock's data in the first message is authoritative", "The stock's data, your get_stocks read made before the first message, is authoritative")
    .replace("what the filings and that block don't say", "what the filings and that read don't say");

/** ER-189 PR F: the Market Reviewer's stock table is read before its first message. */
export const withEr189FReviewer = (text: string) => text.replace("and the stock table each stock's next report: search the web", "and the stock table, read before it, each stock's next report: search the web");

/** ER-189 PR F: the Portfolio Manager's stock table is read before its first message. */
export const withEr189FManager = (text: string) => text.replace("The stock table in your first message lists every stock", "The stock table, read before your first message, lists every stock");
