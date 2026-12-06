/**
 * The rows a run's facts are read from, once per run: the analyst, and on a
 * thesis the thesis itself. The database is imported when a fact is read,
 * so a fact's text can be written in tests with no database.
 */
import { once, type ContextRun } from "./fact";

/** The analyst the run works for, with the account's playbook numbers over the catalog. Null when it can't be read. */
export function analystOf(run: ContextRun, analystId: string) {
  return once(run, `analyst:${analystId}`, async () => {
    const { prisma } = await import("@/lib/prisma");
    const { loadSetupOverrides } = await import("@/lib/agent/knowledge/load-setup-overrides");
    const ac = await prisma.agentConfig.findUnique({ where: { id: analystId } }).catch(() => null);
    if (!ac) return null;
    return { ...ac, setupOverrides: await loadSetupOverrides(ac.accountId), agentsOnlyRaiseStops: await floorSettingOf(run, ac.accountId) };
  });
}

/** The owner's "Agents can only tighten a stop or a Stop watching line", for the Floors line (analyst-brief.ts). A read that fails leaves it on, as the trigger tool does. */
export function floorSettingOf(run: ContextRun, accountId: string): Promise<boolean> {
  return once(run, `floors:${accountId}`, async () => {
    try {
      const { prisma } = await import("@/lib/prisma");
      const account = await prisma.account.findUnique({ where: { id: accountId }, select: { agentsOnlyRaiseStops: true } });
      return account?.agentsOnlyRaiseStops ?? true;
    } catch {
      return true;
    }
  });
}

/** An analyst's room: its slots, counted as place_trade counts them. Null when they can't be counted: no line is better than no run. */
export async function roomOf(a: { id: string; maxOpenPositions: number | null; tradingEnvironment: string }) {
  const { analystRoom } = await import("@/lib/agent/analyst-scope");
  return analystRoom(a).catch((err) => {
    console.warn(`[context] the room of analyst ${a.id} couldn't be counted:`, err instanceof Error ? err.message : err);
    return null;
  });
}

/** The thesis a run is about: its playbook and status. Null when it has none yet or it can't be read. */
export function thesisOf(run: ContextRun, thesisId: string | null) {
  if (!thesisId) return Promise.resolve(null);
  return once(run, `thesis:${thesisId}`, async () => {
    const { prisma } = await import("@/lib/prisma");
    return prisma.thesis.findUnique({ where: { id: thesisId }, select: { id: true, ticker: true, status: true, setupId: true, direction: true, triggers: true } }).catch(() => null);
  });
}

/** The stocks an analyst holds and watches, upper-case: the earnings and filings on its book are read for these. */
export function bookTickersOf(run: ContextRun, analystId: string) {
  return once(run, `book-tickers:${analystId}`, async () => {
    const { prisma } = await import("@/lib/prisma");
    const [theses, open] = await Promise.all([
      prisma.thesis.findMany({ where: { status: { in: ["HOLDING", "WATCHING"] }, researchRun: { agentConfigId: analystId } }, select: { ticker: true } }),
      prisma.position.findMany({ where: { analystId, status: "OPEN" }, select: { symbol: true } }),
    ]);
    return [...new Set([...open.map((p) => p.symbol.toUpperCase()), ...theses.map((t) => t.ticker.toUpperCase())])];
  });
}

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

/**
 * The account's stocks in one book (paper or live): one read for every
 * reader of the whole book (the account's context facts, the Portfolio
 * Manager's filings coverage), so they never disagree on what it holds and
 * watches.
 */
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

/** The account's stocks in this book, read once per run. */
export function accountStocksOf(run: ContextRun, book: { accountId: string; environment: "PAPER" | "LIVE" }) {
  return once(run, `account-stocks:${book.accountId}:${book.environment}`, () => accountStocks(book));
}

/** Every stock the account holds and watches in this book, upper-case: the reports, filings, headlines and industries on the whole book are read for these. */
export async function accountTickersOf(run: ContextRun, book: { accountId: string; environment: "PAPER" | "LIVE" }) {
  return (await accountStocksOf(run, book)).tickers;
}
