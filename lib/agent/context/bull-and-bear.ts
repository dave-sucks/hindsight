/**
 * bull_and_bear: a stock's bull and bear cases as saved, with their sources,
 * for the Writer and the Holding refresh on a refresh. The save replaces both
 * lists whole, and the row every run reads leaves them off (they come with a
 * research read), so a refresh that couldn't see them wrote them again from
 * nothing. With them it keeps the lines that still hold and their sources.
 * A stock written for the first time has none.
 */
import { getSectionBullets } from "@/lib/agent/thesis-narrative";
import type { Fact } from "./fact";

/** The two lists as the Writer reads them, each line as stored (its [WEB:…] or [STRUCTURED:…] source kept); null when neither has a line. */
export function bullAndBearText(t: { bullCase?: unknown; bearCase?: unknown } | null): string | null {
  const bull = getSectionBullets(t?.bullCase);
  const bear = getSectionBullets(t?.bearCase);
  if (!bull.length && !bear.length) return null;
  const list = (lines: string[]) => (lines.length ? lines.map((l) => `- ${l}`).join("\n") : "- none saved");
  return `## The bull and bear cases, as saved\nBull case:\n${list(bull)}\n\nBear case:\n${list(bear)}`;
}

export const bullAndBear: Fact = {
  thesis: async (run) => {
    if (!run.subject.thesisId) return null;
    const { prisma } = await import("@/lib/prisma");
    const t = await prisma.thesis.findUnique({ where: { id: run.subject.thesisId }, select: { bullCase: true, bearCase: true } });
    return bullAndBearText(t);
  },
};
