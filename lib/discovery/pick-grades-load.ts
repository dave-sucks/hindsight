/**
 * An account's discovery picks with their grades (./pick-grades.ts), by
 * agent: each discovery agent's sheet on the Agents page. The stocks an agent
 * turned down are graded beside them, never among them. Reads `DiscoveryPick`,
 * the stored daily prices (`DailyPrice`) and each stock's saved GICS place.
 */
import { prisma } from "@/lib/prisma";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { gicsFundFor } from "@/lib/universe/gics";
import { getStockGics } from "@/lib/universe/stock-gics";
import { gradeAgainstFund, gradePick, summarize, type DayBar, type FundHorizonGrade, type Horizon, type HorizonSummary, type PickGrade } from "./pick-grades";

/** The most picks read for one account, and the most turned down: a year of a few agents' runs. */
const PICKS_READ = 1000;
/** The S&P, as its fund. */
export const BENCHMARK = "SPY";

/** Each ticker's stored daily bars from a New York date on (to one, when given), ascending. */
export async function loadDailyBars(tickers: readonly string[], from: string, to?: string): Promise<Map<string, DayBar[]>> {
  const rows = await prisma.dailyPrice.findMany({
    where: { ticker: { in: [...new Set(tickers)] }, date: { gte: from, ...(to ? { lte: to } : {}) } },
    select: { ticker: true, date: true, open: true, close: true },
    orderBy: { date: "asc" },
  });
  const byTicker = new Map<string, DayBar[]>();
  for (const r of rows) {
    const list = byTicker.get(r.ticker) ?? [];
    list.push({ date: r.date, open: r.open, close: r.close });
    byTicker.set(r.ticker, list);
  }
  return byTicker;
}

export interface GradedPick {
  id: string;
  ticker: string;
  analystId: string;
  mode: "TRIAL" | "ON";
  brief: string;
  /** When it was picked (ISO). */
  pickedAt: string;
  grade: PickGrade;
}

/** A graded stock as the sheet shows it: also against its industry fund. */
export interface SheetPick extends GradedPick {
  /** Its industry fund (`gicsFundFor`); null for a stock with no classification. */
  fund: string | null;
  vsFund: Record<Horizon, FundHorizonGrade>;
}

/** One group of an agent's stocks, with its line against the S&P and against each stock's fund. */
export interface PickGroup {
  picks: SheetPick[];
  summary: Record<Horizon, HorizonSummary>;
  fundSummary: Record<Horizon, HorizonSummary>;
}

/** An agent's picks, and apart from them the stocks it looked at and did not send. */
export interface AgentPickGrades extends PickGroup {
  turnedDown: PickGroup;
}

/** One saved row, as it is graded. */
export interface PickRow {
  id: string;
  agent: string;
  analystId: string;
  ticker: string;
  mode: "OFF" | "TRIAL" | "ON";
  brief: string;
  createdAt: Date;
  turnedDown: boolean;
}

const emptyGroup = (): PickGroup => ({ picks: [], summary: summarize([]), fundSummary: summarize([]) });

/**
 * Rows graded and grouped by agent, in the order given: each against the S&P
 * and against its own fund (`fundOf`, by ticker; a stock missing from it has
 * no classification). Pure.
 */
export function gradeRows(rows: readonly PickRow[], bars: ReadonlyMap<string, DayBar[]>, fundOf: ReadonlyMap<string, string>): Record<string, AgentPickGrades> {
  const spy = bars.get(BENCHMARK) ?? [];
  const out: Record<string, AgentPickGrades> = {};
  for (const p of rows) {
    if (p.mode === "OFF") continue;
    const grade = gradePick(p.createdAt, bars.get(p.ticker) ?? [], spy);
    const fund = fundOf.get(p.ticker) ?? null;
    const agent = (out[p.agent] ??= { ...emptyGroup(), turnedDown: emptyGroup() });
    (p.turnedDown ? agent.turnedDown : agent).picks.push({
      id: p.id,
      ticker: p.ticker,
      analystId: p.analystId,
      mode: p.mode,
      brief: p.brief,
      pickedAt: p.createdAt.toISOString(),
      grade,
      fund,
      vsFund: gradeAgainstFund(grade, fund ? (bars.get(fund) ?? []) : null),
    });
  }
  for (const a of Object.values(out)) {
    for (const g of [a, a.turnedDown]) {
      g.summary = summarize(g.picks.map((p) => p.grade));
      g.fundSummary = summarize(g.picks.map((p) => ({ horizons: p.vsFund })));
    }
  }
  return out;
}

/**
 * Each agent's picks and turned-down stocks in one account, newest first,
 * graded, keyed by the agent's id; an agent with neither is left out.
 */
export async function loadPickGrades(accountId: string): Promise<Record<string, AgentPickGrades>> {
  // Read apart, so the turned-down never crowd a pick out of the most read.
  const [sent, turned] = await Promise.all(
    [false, true].map((turnedDown) =>
      prisma.discoveryPick.findMany({
        where: { accountId, turnedDown },
        select: { id: true, agent: true, analystId: true, ticker: true, mode: true, brief: true, createdAt: true, turnedDown: true },
        orderBy: { createdAt: "desc" },
        take: PICKS_READ,
      }),
    ),
  );
  const rows = [...sent, ...turned];
  if (!rows.length) return {};
  const tickers = rows.map((p) => p.ticker);
  const fundOf = new Map<string, string>();
  for (const [ticker, gics] of await getStockGics(tickers)) {
    const fund = gicsFundFor(gics.place.subIndustry.code);
    if (fund) fundOf.set(ticker, fund.fund);
  }
  // From the oldest row's date: its buy is that session or a later one.
  const from = etDateOf(new Date(Math.min(...rows.map((p) => p.createdAt.getTime()))));
  return gradeRows(rows, await loadDailyBars([...tickers, BENCHMARK, ...fundOf.values()], from), fundOf);
}
