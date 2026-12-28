/**
 * The account's stocks in one book (paper or live): one read for every reader
 * of the whole book (get_news on our stocks, the Portfolio Manager's filings
 * coverage), so they never disagree on what it holds and watches. The
 * database is imported when it is read, so its callers load with no database.
 */
export interface AccountStocks {
  /** Its open positions' stocks, upper-case, sorted. */
  held: string[];
  /** Its HOLDING and WATCHING theses' stocks, upper-case, sorted. */
  theses: string[];
  /** Every stock it holds and watches: the two together. */
  tickers: string[];
  /** The analysts with an open position or a HOLDING or WATCHING thesis in this book, on or paused. */
  analystIds: string[];
}

export async function accountStocks(book: { accountId: string; environment: "PAPER" | "LIVE" }): Promise<AccountStocks> {
  const { prisma } = await import("@/lib/prisma");
  const [theses, open] = await Promise.all([
    prisma.thesis.findMany({
      where: { status: { in: ["HOLDING", "WATCHING"] }, researchRun: { agentConfig: { accountId: book.accountId, tradingEnvironment: book.environment } } },
      select: { ticker: true, researchRun: { select: { agentConfigId: true } } },
    }),
    prisma.position.findMany({ where: { accountId: book.accountId, environment: book.environment, status: "OPEN" }, select: { symbol: true, analystId: true } }),
  ]);
  const up = (xs: string[]) => [...new Set(xs.map((t) => t.toUpperCase()))].sort();
  const held = up(open.map((p) => p.symbol));
  const thesisTickers = up(theses.map((t) => t.ticker));
  return {
    held,
    theses: thesisTickers,
    tickers: up([...held, ...thesisTickers]),
    analystIds: [...new Set([...open.map((p) => p.analystId), ...theses.map((t) => t.researchRun?.agentConfigId).filter((id): id is string => !!id)])],
  };
}

/** A thesis `where` that keeps one book's (paper or live): its analyst trades it. A read with no book keeps every one. */
export const inBook = (environment?: "PAPER" | "LIVE") => (environment ? { researchRun: { agentConfig: { tradingEnvironment: environment } } } : {});
