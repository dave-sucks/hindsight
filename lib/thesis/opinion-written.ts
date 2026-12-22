/**
 * When each stock's opinion was last written, and the price then: the newest
 * Activity line that changed it (a review, the Writer's refresh, a hand edit).
 * A stock with no such line has the opinion its write-up came with. The stock's
 * page and every agent's row (row-for-model.ts) read it here.
 */
import { prisma } from "@/lib/prisma";

export interface OpinionWritten {
  at: Date;
  price: number | null;
  /** The run that wrote it; null when a person did. */
  runId: string | null;
}

export async function opinionsWritten(thesisIds: string[]): Promise<Map<string, OpinionWritten>> {
  if (thesisIds.length === 0) return new Map();
  const lines = await prisma.thesisUpdate.findMany({
    where: { thesisId: { in: thesisIds }, fieldChanges: { path: ["outlookReason", "to"], string_contains: "" } },
    orderBy: { timestamp: "desc" },
    distinct: ["thesisId"],
    select: { thesisId: true, timestamp: true, priceAtTime: true, runId: true },
  });
  return new Map(lines.map((l) => [l.thesisId, { at: l.timestamp, price: l.priceAtTime, runId: l.runId }]));
}
