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
}

/** The other analysts, a block each: its name, its strategy word for word, and each playbook it trades with what it needs. Null when there are none. */
export function otherAnalystsText(analysts: readonly OtherAnalyst[]): string | null {
  if (!analysts.length) return null;
  const block = (a: OtherAnalyst) => {
    const setups = (a.setupIds ?? [])
      .filter(isNamedSetup)
      .map((id) => getSetup(id, a.setupOverrides ?? undefined))
      .filter((s): s is Setup => s != null);
    const playbooks = setups.map((s) => {
      const [about, needs] = playbookChecks(s, "about");
      return `- ${about}\n  ${needs}`;
    });
    return [
      `### ${a.name}${a.enabled === false ? " (paused)" : ""}`,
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
    const { accountId, environment, analystId } = run.subject;
    // No line is better than no run: a failed read leaves the section out.
    const [rows, setupOverrides] = await Promise.all([
      prisma.agentConfig
        .findMany({
          where: { accountId, tradingEnvironment: environment, id: { not: analystId } },
          orderBy: { createdAt: "asc" },
          select: { name: true, enabled: true, analystPrompt: true, setupIds: true },
        })
        .catch((err: unknown) => {
          console.warn(`[context] the other analysts of ${analystId} couldn't be read:`, err instanceof Error ? err.message : err);
          return null;
        }),
      loadSetupOverrides(accountId),
    ]);
    return rows ? otherAnalystsText(rows.map((r) => ({ ...r, setupOverrides }))) : null;
  },
};
