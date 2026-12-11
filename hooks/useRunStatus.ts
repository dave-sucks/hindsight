"use client";

/**
 * Is a dispatched run still going?
 *
 * The chat's dispatch row is written once, when the worker is spawned, and the
 * writer takes three or four minutes. This polls those runs so each row can say
 * "Writing" while it is, and become the finished thesis when it lands.
 *
 * Polling, not Realtime: `ResearchRun` is not in the Supabase realtime
 * publication, and adding it is a change to the production database. Polling
 * costs one small query every few seconds while the run writes and stops dead
 * on the first terminal status — no subscription to leak, nothing to set up.
 */

import { useEffect, useState } from "react";
import type { RunStatusResponse } from "@/app/api/runs/[id]/status/route";

const POLL_MS = 5_000;
/**
 * A Writer writes in three or four minutes, but five write at a time (lib/inngest/functions/thesis-writer.ts), so one
 * can wait in line for most of an hour: the poll lasts that long, so its row turns Written when it lands.
 */
const GIVE_UP_MS = 60 * 60_000;

export type RunState = RunStatusResponse;

/** Poll one run until it ends or the give-up window closes; `report` gets each change. Returns its stop. */
function watchRun(runId: string, report: (update: (prev: RunState | null) => RunState | null) => void): () => void {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const startedAt = Date.now();

  async function tick() {
    try {
      const res = await fetch(`/api/runs/${runId}/status`);
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as RunStatusResponse;
      if (cancelled) return;
      const expired = Date.now() - startedAt > GIVE_UP_MS;
      report(() => json);
      if (!json.done && !expired) timer = setTimeout(tick, POLL_MS);
    } catch {
      // A failed poll says nothing about the run — keep the last known
      // state and try again, until the give-up window closes.
      if (cancelled) return;
      if (Date.now() - startedAt <= GIVE_UP_MS) timer = setTimeout(tick, POLL_MS);
    }
  }

  tick();
  return () => {
    cancelled = true;
    if (timer) clearTimeout(timer);
  };
}

/** Each run's state by its id, polled side by side: the rows of one table (the theses being written). None until its first poll lands. */
export function useRunStatuses(runIds: readonly string[]): Record<string, RunState> {
  const [states, setStates] = useState<Record<string, RunState>>({});
  const key = runIds.join(",");

  useEffect(() => {
    const stops = key
      .split(",")
      .filter(Boolean)
      .map((id) =>
        watchRun(id, (update) =>
          setStates((all) => {
            const next = update(all[id] ?? null);
            return next ? { ...all, [id]: next } : all;
          }),
        ),
      );
    return () => stops.forEach((stop) => stop());
  }, [key]);

  return states;
}
