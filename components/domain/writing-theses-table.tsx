"use client";

/**
 * WritingThesesTable — the stocks this message sent to the Writer, each the run
 * page's stock row (ToolProgressStockRow): logo and ticker, and at the right where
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
 * Each row's state is its run's status, polled: "Written" once it completes,
 * "Failed" if it fails, "Writing" otherwise (waiting in line or running). A
 * row opens the Writer's run while it writes, the stock once there is a
 * thesis.
 */

import { useRouter } from "next/navigation";
import { ToolProgressStockRow, ToolProgressStockRows } from "@/components/ai-elements/tool-progress";
import { useRunStatuses } from "@/hooks/useRunStatus";
import type { DispatchedWriter } from "@/lib/chat/dispatched-writers";

export function WritingThesesTable({ writers }: { writers: DispatchedWriter[] }) {
  const router = useRouter();
  const runs = useRunStatuses(writers.map((w) => w.childRunId));
  if (writers.length === 0) return null;

  return (
    <ToolProgressStockRows>
      {writers.map((w) => {
        // The run's own status says where the writing stands: a Writer still in line or running, or not polled yet, is
        // writing. Never the poll's own state: a Writer can wait in line past any window the poll keeps.
        const status = runs[w.childRunId]?.status;
        const [action, tone] = status === "COMPLETE" ? ["Thesis written", "pos" as const] : status === "FAILED" ? ["Thesis failed", "neg" as const] : ["Writing the thesis", undefined];
        return (
          <ToolProgressStockRow
            key={w.childRunId}
            ticker={w.ticker}
            text={w.analystName ? `${action} for ${w.analystName}` : action}
            tone={tone}
            active={status !== "COMPLETE" && status !== "FAILED"}
            onClick={() => router.push(runs[w.childRunId]?.thesisId ? `/stocks/${w.ticker}` : `/runs/${w.childRunId}`)}
          />
        );
      })}
    </ToolProgressStockRows>
  );
}
