"use client";

import { StockRow, StockRows } from "@/components/domain/stock-row";
import { useRouter } from "next/navigation";
import type { RunState } from "@/hooks/useRunStatus";
import type { DispatchedWriter } from "@/lib/chat/dispatched-writers";

/** The rows, from each run's state by its id; `null` where nothing follows the runs, and a row then says only that it was sent. */
export function WritingThesesRows({ writers, runs }: { writers: DispatchedWriter[]; runs: Record<string, RunState> | null }) {
  const router = useRouter();
  if (writers.length === 0) return null;

  return (
    <StockRows>
      {writers.map((w) => {
        // The run's own status says where the writing stands: a Writer still in line or running, or not polled yet, is
        // writing. Never the poll's own state: a Writer can wait in line past any window the poll keeps.
        const status = runs?.[w.childRunId]?.status;
        // A refresh rewrites a thesis we have; a mint writes the first.
        const refresh = w.mode !== "mint";
        const [action, tone] =
          runs === null
            ? ["Sent to the Writer", undefined]
            : status === "COMPLETE"
            ? [refresh ? "Thesis refreshed" : "Thesis written", undefined]
            : status === "FAILED"
              ? [refresh ? "Refresh failed" : "Thesis failed", "neg" as const]
              : [refresh ? "Refreshing the thesis" : "Writing the thesis", undefined];
        return (
          <StockRow
            key={w.childRunId}
            ticker={w.ticker}
            // An action's row, as the others: what it did, no status dot (the owner, Dec 18, 2026).
            dot={null}
            text={w.analystName ? `${action} for ${w.analystName}` : action}
            tone={tone}
            active={runs !== null && status !== "COMPLETE" && status !== "FAILED"}
            onClick={() => router.push(runs?.[w.childRunId]?.thesisId ? `/stocks/${w.ticker}` : `/runs/${w.childRunId}`)}
          />
        );
      })}
    </StockRows>
  );
}
