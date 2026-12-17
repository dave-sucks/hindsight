/**
 * other_analysts: the other analysts trading the run's book (paper or live),
 * each as its line (analystsTable, lib/agent/analyst-brief.ts: what it is for,
 * its room, its sizes, its playbooks), who already holds the run's stock, and
 * the line of each playbook they trade that the run's own analyst doesn't.
 * A run that sees a stock reads them to say which analyst the stock belongs
 * with when none of its own analyst's playbooks fits it and one of another's
 * does (g-writer-move; hub row 1.16-8, PANW's Dec 3 gap, a Tech Leaders
 * trade on a PEAD Specialist watch). A holding moves by a card the owner
 * approves (propose_move, lib/proposals/move.ts, within its own book); a
 * watch is handed over by sending it to that analyst's Writer and stopping
 * the watch (dispatch_thesis_research, stop_watching).
 *
 * The text is one pure function of the rows, so a replay or a test that has
 * them in hand writes it the same way (run-thesis-writer.ts `writerTexts`).
 */
import { analystsTable, type LineAnalyst } from "@/lib/agent/analyst-brief";
import { playbookLine } from "@/lib/agent/knowledge/playbooks";
import { setupsForAnalyst } from "@/lib/agent/knowledge/setups";
import type { SetupOverrides } from "@/lib/agent/knowledge/setup-overrides";
import type { Fact } from "./fact";

/** Another analyst, as this fact reads it: its line, and whether it holds the run's stock. */
export interface OtherAnalyst extends LineAnalyst {
  /** The account's playbook numbers over the catalog (loadSetupOverrides). */
  setupOverrides?: SetupOverrides | null;
  /** It already holds the run's stock (an open position of its own). */
  holds?: boolean;
}

/**
 * The other analysts, a line each (a paused one says so in its Status), then
 * which of them already holds the stock, then each playbook the ones that are
 * on trade and the run's own analyst doesn't, in its one line. A playbook both
 * trade is in the run's own playbooks: it is never a reason to move the stock.
 * Null when there are none.
 *
 * Before expert review F1 each carried its whole strategy and every playbook's
 * Needs, 7,569 characters on every refresh of every holding. Until ER-150 each
 * was a block of its own (its strategy's What counts paragraph and its
 * playbooks), a fourth way of writing an analyst.
 */
export function otherAnalystsText(analysts: readonly OtherAnalyst[], own: { ticker?: string; setupIds?: readonly string[] | null } = {}): string | null {
  if (!analysts.length) return null;
  // The playbooks each trades (`setupsForAnalyst`): with none chosen, the eight such an analyst trades.
  const ours = new Set(setupsForAnalyst(own.setupIds).map((s) => s.id));
  const holders = analysts.filter((a) => a.holds).map((a) => a.name);
  const listed = new Set<string>();
  const theirs = analysts
    .filter((a) => a.enabled !== false)
    .flatMap((a) => setupsForAnalyst(a.setupIds, a.setupOverrides ?? undefined).filter((s) => !ours.has(s.id) && !listed.has(s.id) && listed.add(s.id)));
  return [
    "## The other analysts in this book",
    analystsTable(analysts),
    ...(holders.length ? [`Already holds ${own.ticker ? `$${own.ticker}` : "this stock"}: ${holders.join(", ")}.`] : []),
    ...(theirs.length ? [["Their playbooks you don't trade:", ...theirs.map((s) => `- ${playbookLine(s)}`)].join("\n")] : []),
  ].join("\n\n");
}

/** The book's analysts, their slots, and when the run has a stock, which of them hold it. Null when they can't be read. */
async function readOthers(b: { accountId: string; environment: "PAPER" | "LIVE"; analystId: string; ticker?: string | null }): Promise<string | null> {
  const { prisma } = await import("@/lib/prisma");
  const { loadSetupOverrides } = await import("@/lib/agent/knowledge/load-setup-overrides");
  const { capacityFrom, slotRows } = await import("@/lib/agent/slots");
  const { accountId, environment, analystId, ticker } = b;
  // No line is better than no run: a failed read leaves the section out.
  const [rows, setupOverrides] = await Promise.all([
    prisma.agentConfig
      .findMany({
        where: { accountId, tradingEnvironment: environment },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, enabled: true, description: true, tradeSize: true, maxPositionTotal: true, maxOpenPositions: true, setupIds: true },
      })
      .catch((err: unknown) => {
        console.warn(`[context] the other analysts of ${analystId} couldn't be read:`, err instanceof Error ? err.message : err);
        return null;
      }),
    loadSetupOverrides(accountId),
  ]);
  if (!rows) return null;
  const own = rows.find((r) => r.id === analystId);
  const others = rows.filter((r) => r.id !== analystId);
  const slots = await slotRows(others.map((r) => r.id), environment).catch(() => null);
  const T = ticker?.toUpperCase();
  const lines: OtherAnalyst[] = others.map((r) => ({
    ...r,
    tradingEnvironment: environment,
    setupOverrides,
    room: slots ? capacityFrom(slots, r) : null,
    holds: !!T && !!slots?.some((s) => s.analystId === r.id && s.status === "OPEN" && s.symbol.toUpperCase() === T),
  }));
  return otherAnalystsText(lines, { ticker: T, setupIds: own?.setupIds ?? [] });
}

/**
 * A run on one stock (the Holding refresh, the trigger run) reads them with
 * who already holds its stock; an analyst's run (the morning run) reads them
 * for its whole book. The text is the same function's either way.
 */
export const otherAnalysts: Fact = {
  thesis: async (run) => readOthers(run.subject),
  analyst: async (run) => readOthers(run.subject),
};
