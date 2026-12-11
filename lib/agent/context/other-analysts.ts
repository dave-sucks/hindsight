/**
 * other_analysts: the other analysts trading the run's book (paper or live),
 * each with what it owns in its own words and its playbooks in a line each.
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
import { playbookLine } from "@/lib/agent/knowledge/playbooks";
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
 * What an analyst owns, in its own words: its strategy's "What counts" paragraph (the second of the seven parts
 * every strategy is written in, lib/agent/modes.ts), else its first paragraph. A part starts after a blank line or
 * at a bold heading on its own line: Tech Leaders' strategy has its parts one line break apart, and read whole.
 */
export function whatItOwns(strategy: string | null | undefined): string | null {
  const paragraphs = (strategy ?? "").split(/\n\s*\n|\n(?=\*\*[A-Z])/).map((p) => p.trim()).filter(Boolean);
  return paragraphs.find((p) => /^\*\*What counts\.?\*\*/.test(p)) ?? paragraphs[0] ?? null;
}

/**
 * The other analysts that are on, a short block each: its name, whether it
 * already holds the stock, what it owns (`whatItOwns`), and each playbook it
 * trades that the run's own analyst doesn't, in its one line. A playbook both
 * trade is named only: it is never a reason to move the stock. A paused one is
 * named in a closing line. Null when there are none.
 *
 * Before expert review F1 each carried its whole strategy and every playbook's
 * Needs, 7,569 characters on every refresh of every holding, one of the three
 * paused: "does this belong with another analyst" is a real question and a
 * rare one, and what each owns and trades is enough to raise it.
 */
export function otherAnalystsText(analysts: readonly OtherAnalyst[], own: { ticker?: string; setupIds?: readonly string[] | null } = {}): string | null {
  if (!analysts.length) return null;
  const ours = new Set(own.setupIds ?? []);
  const holds = (a: OtherAnalyst) => (a.holds ? ` · already holds ${own.ticker ?? "this stock"}` : "");
  const block = (a: OtherAnalyst) => {
    const ids = (a.setupIds ?? []).filter(isNamedSetup);
    const setups = ids
      .filter((id) => !ours.has(id))
      .map((id) => getSetup(id, a.setupOverrides ?? undefined))
      .filter((s): s is Setup => s != null);
    const shared = ids.filter((id) => ours.has(id)).map((id) => getSetup(id)?.words.name ?? id);
    const playbooks = setups.map((s) => `- ${playbookLine(s)}`);
    if (shared.length) playbooks.push(`- Also yours: ${shared.join(", ")}`);
    const owns = whatItOwns(a.analystPrompt);
    return [`### ${a.name}${holds(a)}`, ...(owns ? [owns] : []), playbooks.length ? ["Playbooks:", ...playbooks].join("\n") : "Playbooks: none chosen"].join("\n");
  };
  const on = analysts.filter((a) => a.enabled !== false);
  const paused = analysts.filter((a) => a.enabled === false);
  return [
    "## The other analysts in this book",
    ...on.map(block),
    ...(paused.length ? [`Paused by the owner: ${paused.map((a) => `${a.name}${holds(a)}`).join("; ")}.`] : []),
  ].join("\n\n");
}

/** The book's analysts and, when the run has a stock, which of them hold it. Null when they can't be read. */
async function readOthers(b: { accountId: string; environment: "PAPER" | "LIVE"; analystId: string; ticker?: string | null }): Promise<string | null> {
  const { prisma } = await import("@/lib/prisma");
  const { loadSetupOverrides } = await import("@/lib/agent/knowledge/load-setup-overrides");
  const { accountId, environment, analystId, ticker } = b;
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
  return otherAnalystsText(others, { ticker: ticker ?? undefined, setupIds: own?.setupIds ?? [] });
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
