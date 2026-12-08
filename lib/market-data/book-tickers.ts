/**
 * The stocks on the book, the set the trigger check walks: every HOLDING /
 * WATCHING / PROMOTED thesis under an enabled analyst, every HOLDING one under
 * a paused analyst (its sales are still checked), and a stock sold in the last
 * two weeks (its look back reads the closes since). Read by the 6:30 AM chart
 * numbers (indicator-snapshot) and the evening price fill (market-prices), so
 * both cover the same stocks.
 */

import { prisma } from "@/lib/prisma";
import { RECENTLY_SOLD_WINDOW_DAYS } from "@/lib/agent/sold-review";

/** Upper-cased, sorted, each once. */
export async function bookTickers(now: Date = new Date()): Promise<string[]> {
  const rows = await prisma.thesis.findMany({
    where: {
      OR: [
        {
          status: { in: ["HOLDING", "WATCHING", "PROMOTED"] },
          // A paused analyst's held stocks too: their sales are still checked.
          OR: [{ researchRun: { agentConfig: { enabled: true } } }, { status: "HOLDING" }],
        },
        // A stock sold in the last two weeks: its look back reads what it has done since the sale (expert review 3.5-7).
        { status: "RETIRED", retiredReason: "SOLD", closedAt: { gte: new Date(now.getTime() - RECENTLY_SOLD_WINDOW_DAYS * 86_400_000) } },
      ],
    },
    select: { ticker: true },
    distinct: ["ticker"],
  });
  return Array.from(new Set(rows.map((r) => r.ticker.toUpperCase()))).sort();
}
