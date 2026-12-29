"use client";

/**
 * WritingThesesTable — the stocks this message sent to the Writer, each the run
 * page's stock row (StockRow): logo and ticker, and at the right where
 * the writing stands and the analyst it is for.
 *
 * It replaced two lines of plain text per ticker:
 *
 *   $IBRX (mint dispatched) — Worker spawned for Catalyst Event PM · child run cmuhp0lu…
 *   Watch progress at /runs/cmuhp0lum000204kx7g01962d. ETA ~3-4 min. Result
 *   lands as a Thesis with researchData + researchSections populated.
 *
 * — a raw run id you had to select and paste, an ETA, and two internal field
 * names. It also never changed: the writer takes three or four minutes and the
 * row said the same thing whether it was reading filings, finished, or dead.
 *
 * Each row's state is its run's status, polled: "Written" (a refresh's
 * "Refreshed") once it completes, "Failed" if it fails, "Writing" otherwise
 * (waiting in line or running). A
 * row opens the Writer's run while it writes, the stock once there is a
 * thesis.
 */

import { WritingThesesRows } from "@/components/domain/writing-theses-rows";
import { useRunStatuses } from "@/hooks/useRunStatus";
import type { DispatchedWriter } from "@/lib/chat/dispatched-writers";

export function WritingThesesTable({ writers }: { writers: DispatchedWriter[] }) {
  const runs = useRunStatuses(writers.map((w) => w.childRunId));
  return <WritingThesesRows writers={writers} runs={runs} />;
}
