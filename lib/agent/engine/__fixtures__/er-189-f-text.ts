/** ER-189 PR F: the research rules say the stock's data is the get_stocks read made before the first message. */
export const withEr189FResearch = (text: string) =>
  text
    .replace("The stock's data in the first message is authoritative", "The stock's data, your get_stocks read made before the first message, is authoritative")
    .replace("what the filings and that block don't say", "what the filings and that read don't say");
