/**
 * An account's discovery picks with their grades (./pick-grades.ts), by
 * agent: each discovery agent's sheet on the Agents page. Reads
 * `DiscoveryPick` and the stored daily prices (`DailyPrice`), nothing else.
 */
import { prisma } from "@/lib/prisma";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { gradePick, summarize, type DayBar, type Horizon, type HorizonSummary, type PickGrade } from "./pick-grades";

/** The most picks read for one account: a year of a few agents' runs. */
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

export interface AgentPickGrades {
  picks: GradedPick[];
  summary: Record<Horizon, HorizonSummary>;
}

/**
 * Each agent's picks in one account, newest first, graded, keyed by the
 * agent's id; an agent with none is left out.
 */
export async function loadPickGrades(accountId: string): Promise<Record<string, AgentPickGrades>> {
  const picks = await prisma.discoveryPick.findMany({
    where: { accountId, turnedDown: false },
    select: { id: true, agent: true, analystId: true, ticker: true, mode: true, brief: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: PICKS_READ,
  });
  if (!picks.length) return {};
  const from = etDateOf(picks[picks.length - 1].createdAt);
  // From the oldest pick's date: its buy is that session or a later one.
  const byTicker = await loadDailyBars([...picks.map((p) => p.ticker), BENCHMARK], from);
  const spy = byTicker.get(BENCHMARK) ?? [];
  const out: Record<string, AgentPickGrades> = {};
  for (const p of picks) {
    if (p.mode === "OFF") continue;
    const graded: GradedPick = {
      id: p.id,
      ticker: p.ticker,
      analystId: p.analystId,
      mode: p.mode,
      brief: p.brief,
      pickedAt: p.createdAt.toISOString(),
      grade: gradePick(p.createdAt, byTicker.get(p.ticker) ?? [], spy),
    };
    (out[p.agent] ??= { picks: [], summary: summarize([]) }).picks.push(graded);
  }
  for (const a of Object.values(out)) a.summary = summarize(a.picks.map((p) => p.grade));
  return out;
}
