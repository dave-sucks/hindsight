/**
 * the_bets: the bets the account's stocks ride (expert review 1.10-2), each
 * with the stocks held and watched in it, from their research. The Writer
 * names a stock's bet from these when one fits, so the snapshot's sums add
 * up one bet under one name.
 */
import type { Fact } from "./fact";

export interface BetRow {
  ticker: string;
  status: string;
  bet: string | null;
}

/** Each bet with its stocks, held first; the line that says none is named yet. */
export function betsText(rows: BetRow[]): string {
  const bets = new Map<string, { held: Set<string>; watched: Set<string> }>();
  for (const r of rows) {
    const name = r.bet?.trim();
    if (!name) continue;
    const b = bets.get(name) ?? { held: new Set(), watched: new Set() };
    (r.status === "HOLDING" ? b.held : b.watched).add(r.ticker.toUpperCase());
    bets.set(name, b);
  }
  const lines = [...bets.entries()]
    .sort((a, b) => b[1].held.size - a[1].held.size || b[1].watched.size - a[1].watched.size || a[0].localeCompare(b[0]))
    .map(([name, b]) => `- ${name}: ${[b.held.size ? `held ${[...b.held].join(", ")}` : null, b.watched.size ? `watched ${[...b.watched].join(", ")}` : null].filter(Boolean).join("; ")}`);
  return `## The account's bets\n${lines.length ? lines.join("\n") : "No stock's bet is named yet."}`;
}

export const theBets: Fact = {
  thesis: async (run) => {
    try {
      const { prisma } = await import("@/lib/prisma");
      const rows = await prisma.thesis.findMany({
        where: { status: { in: ["HOLDING", "WATCHING"] }, bet: { not: null }, researchRun: { agentConfig: { accountId: run.subject.accountId, tradingEnvironment: run.subject.environment } } },
        select: { ticker: true, status: true, bet: true },
      });
      return betsText(rows ?? []);
    } catch (e) {
      // The research never waits on these: the stock's bet is named without the list.
      return `## The account's bets\nThe account's bets couldn't be read (${e instanceof Error ? e.message : String(e)}).`;
    }
  },
};
