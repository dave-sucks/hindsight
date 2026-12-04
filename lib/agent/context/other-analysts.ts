/**
 * other_analysts: the other analysts trading the run's book (paper or live),
 * each with its strategy in its own words and its playbooks (what each is and
 * what it needs). A run on a stock we hold reads them to say which analyst the
 * stock belongs with when none of its own analyst's playbooks fits it
 * (g-writer-move); the move itself is a card the owner approves (propose_move,
 * lib/proposals/move.ts, which moves a holding only within its own book).
 *
 * The text is one pure function of the rows, so a replay or a test that has
 * them in hand writes it the same way (run-thesis-writer.ts `writerTexts`).
 */
import { playbookChecks } from "@/lib/agent/analyst-brief";
import { getSetup, isNamedSetup, type Setup } from "@/lib/agent/knowledge/setups";
import type { SetupOverrides } from "@/lib/agent/knowledge/setup-overrides";
import type { Fact } from "./fact";

/** Another analyst, as this fact reads it. */
export interface OtherAnalyst {
  name: string;
  /** False when the owner has paused it. */
  enabled?: boolean | null;
  analystPrompt?: string | null;
  setupIds?: readonly string[] | null;
  /** The account's playbook numbers over the catalog (loadSetupOverrides). */
  setupOverrides?: SetupOverrides | null;
  /** It already holds the run's stock (an open position of its own). */
  holds?: boolean;
}

/**
 * The other analysts, a block each: its name, whether it already holds the
 * stock, its strategy word for word, and each playbook it trades that the
 * run's own analyst doesn't, with what it needs. A playbook both trade is
 * named only: it is never a reason to move the stock. Null when there are none.
 */
export function otherAnalystsText(analysts: readonly OtherAnalyst[], own: { ticker?: string; setupIds?: readonly string[] | null } = {}): string | null {
  if (!analysts.length) return null;
  const ours = new Set(own.setupIds ?? []);
  const block = (a: OtherAnalyst) => {
    const ids = (a.setupIds ?? []).filter(isNamedSetup);
    const setups = ids
      .filter((id) => !ours.has(id))
      .map((id) => getSetup(id, a.setupOverrides ?? undefined))
      .filter((s): s is Setup => s != null);
    const shared = ids.filter((id) => ours.has(id));
    const playbooks = setups.map((s) => {
      const [about, needs] = playbookChecks(s, "about");
      return `- ${about}\n  ${needs}`;
    });
    if (shared.length) playbooks.push(`- Also yours: ${shared.join(", ")}`);
    return [
      `### ${a.name}${a.enabled === false ? " (paused)" : ""}${a.holds ? ` · already holds ${own.ticker ?? "this stock"}` : ""}`,
      ...(a.analystPrompt?.trim() ? [a.analystPrompt.trim()] : []),
      playbooks.length ? ["Playbooks:", ...playbooks].join("\n") : "Playbooks: none chosen",
    ].join("\n\n");
  };
  return ["## The other analysts in this book", ...analysts.map(block)].join("\n\n");
}

export const otherAnalysts: Fact = {
  thesis: async (run) => {
    const { prisma } = await import("@/lib/prisma");
    const { loadSetupOverrides } = await import("@/lib/agent/knowledge/load-setup-overrides");
    const { accountId, environment, analystId, ticker } = run.subject;
    // No line is better than no run: a failed read leaves the section out.
    const [rows, setupOverrides, holders] = await Promise.all([
      prisma.agentConfig
        .findMany({
          where: { accountId, tradingEnvironment: environment },
          orderBy: { createdAt: "asc" },
          select: { id: true, name: true, enabled: true, analystPrompt: true, setupIds: true },
        })
        .catch((err: unknown) => {
          console.warn(`[context] the other analysts of ${analystId} couldn't be read:`, err instanceof Error ? err.message : err);
          return null;
        }),
      loadSetupOverrides(accountId),
      ticker
        ? prisma.position.findMany({ where: { accountId, environment, symbol: ticker, status: "OPEN" }, select: { analystId: true } }).catch(() => [])
        : Promise.resolve([] as Array<{ analystId: string }>),
    ]);
    if (!rows) return null;
    const holding = new Set(holders.map((p) => p.analystId));
    const own = rows.find((r) => r.id === analystId);
    const others = rows.filter((r) => r.id !== analystId).map(({ id, ...r }) => ({ ...r, setupOverrides, holds: holding.has(id) }));
    return otherAnalystsText(others, { ticker, setupIds: own?.setupIds ?? [] });
  },
};
