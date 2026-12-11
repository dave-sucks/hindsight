/**
 * stock-part.ts — a stock's own part, for any stock (ER-150, final review item 3): its row as get_stocks writes it
 * (the stock table's line: the price, the day, its moves, its market cap and next report, and ours on it), then its
 * chart line (lib/agent/chart-line.ts). The stock's data (lib/agent/context/stock-data.ts) opens with it, so the
 * Writer's first look at a stock has its price as a refresh has it, and the thesis's row says neither.
 */
import { chartFacts } from "@/lib/market-data/indicator-snapshot";
import { loadMarketFacts, marketCells, type MarketFacts } from "@/lib/agent/stock-table-load";
import { oursOn, stockRowOf, type Ours } from "@/lib/agent/tools/get-stocks";
import { stockTableLines } from "@/lib/agent/stock-table";
import { chartsText, tickerChartLine } from "@/lib/agent/chart-line";

/** The part from facts already read, under its heading; a stock with nothing read says so. Pure. */
export function stockPartText(ticker: string, facts: MarketFacts | null, ours: Ours | null, now: Date): string {
  const T = ticker.toUpperCase();
  const heading = `## $${T}, its row and chart`;
  if (facts?.price == null && !facts?.snap) return `${heading}\nIts price and chart couldn't be read this run.`;
  const row = stockRowOf(T, marketCells(facts, now), { ours });
  const chart = facts.snap ? tickerChartLine(T, chartFacts(facts.snap, facts.price) as unknown as Record<string, unknown>, facts.price) : null;
  return [`${heading}\n${stockTableLines({ of: "stocks", asOf: facts.priceAt, closeOf: null, rows: [row] }).join("\n")}`, chartsText(chart ? [chart] : [])].filter(Boolean).join("\n\n");
}

/** The part, read: the stock's market facts and ours on it in the account. */
export async function loadStockPart(ticker: string, opts: { accountId: string; now: Date }): Promise<string> {
  const T = ticker.toUpperCase();
  const [market, ours] = await Promise.all([
    loadMarketFacts([T], { now: opts.now }).catch(() => new Map<string, MarketFacts>()),
    oursOn({ accountId: opts.accountId } as Parameters<typeof oursOn>[0]).catch(() => new Map<string, Ours>()),
  ]);
  return stockPartText(T, market.get(T) ?? null, ours.get(T) ?? null, opts.now);
}
