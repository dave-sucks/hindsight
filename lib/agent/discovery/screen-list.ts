/**
 * The whole list a discovery run's screen matched, kept on the run: one
 * RunEvent a screen call, so two agents' lists for the same evening can be
 * compared after the screen table is rewritten. A record only: no agent is
 * sent it, and it changes nothing a screen answers.
 */
import { prisma } from "@/lib/prisma";
import type { ToolContext } from "@/lib/agent/tool-context";

export const SCREEN_LIST_EVENT = "discovery_screen_list";
/** The most matches one event keeps; `matched` still counts them all. */
export const SCREEN_LIST_CAP = 500;

export interface ScreenListRow {
  rank: number;
  ticker: string;
  /** The columns the call filtered or sorted on, by their names in the call. */
  values: Record<string, unknown>;
}

export interface ScreenList {
  /** The call's own arguments: its filters and sort as the agent wrote them. */
  called: Record<string, unknown>;
  /** The sort it ran with, the default filled in. */
  sortedBy: { by: string; direction: "asc" | "desc" };
  /** The close the screen table was of (YYYY-MM-DD). */
  asOf: string | null;
  total: number;
  matched: number;
  rows: ScreenListRow[];
}

/** Keeps a screen's list on its run, in a discovery run alone. The list is built only when kept; a save that fails is logged and never fails the screen. */
export async function keepScreenList(ctx: Pick<ToolContext, "runId" | "runMode">, list: () => ScreenList): Promise<void> {
  if (ctx.runMode !== "DISCOVERY" || !ctx.runId) return;
  try {
    const { rows, ...rest } = list();
    // Through JSON, so a missing value is left out rather than refused by the database.
    const payload = JSON.parse(JSON.stringify({ ...rest, rows: rows.slice(0, SCREEN_LIST_CAP) })) as object;
    await prisma.runEvent.create({ data: { runId: ctx.runId, type: SCREEN_LIST_EVENT, title: `Screen: ${rest.matched} of ${rest.total} matched`, payload } });
  } catch (err) {
    console.error(`[discovery] run ${ctx.runId}'s screen list wasn't kept:`, err instanceof Error ? err.message : err);
  }
}

/** One run's side of a comparison: the lists its screens kept, and its DiscoveryPick rows. */
export interface RunLists {
  lists: ReadonlyArray<Pick<ScreenList, "rows">>;
  picks: ReadonlyArray<{ ticker: string; turnedDown?: boolean }>;
}

export interface ListComparison {
  onlyA: string[];
  onlyB: string[];
  both: string[];
  /** Each run's picks (not the turned down), with the best rank its own lists gave it; null when it was on none of them. */
  pickedA: Array<{ ticker: string; rank: number | null }>;
  pickedB: Array<{ ticker: string; rank: number | null }>;
}

/** Each ticker's best rank over a run's lists, in the order first met. */
function ranksOf(run: RunLists): Map<string, number> {
  const ranks = new Map<string, number>();
  for (const list of run.lists) for (const r of list.rows) ranks.set(r.ticker, Math.min(ranks.get(r.ticker) ?? Infinity, r.rank));
  return ranks;
}

/** Two runs for the same evening and analyst, side by side: the stocks only one matched, the ones both did, and where each run's picks ranked. */
export function compareLists(a: RunLists, b: RunLists): ListComparison {
  const ra = ranksOf(a);
  const rb = ranksOf(b);
  const picked = (run: RunLists, ranks: Map<string, number>) => run.picks.filter((p) => !p.turnedDown).map((p) => ({ ticker: p.ticker, rank: ranks.get(p.ticker) ?? null }));
  return {
    onlyA: [...ra.keys()].filter((t) => !rb.has(t)),
    onlyB: [...rb.keys()].filter((t) => !ra.has(t)),
    both: [...ra.keys()].filter((t) => rb.has(t)),
    pickedA: picked(a, ra),
    pickedB: picked(b, rb),
  };
}
