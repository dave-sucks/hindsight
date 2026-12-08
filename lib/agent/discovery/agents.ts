/**
 * Every discovery agent (expert review 5.9-12): the record of each schedule
 * line that runs per analyst it feeds (per "feeds", lib/agent/engine/schedule.ts).
 * A new one is its record (listed in AGENTS), its .md and its schedule line;
 * the one discovery run (./run.ts) runs it, and the Agents page shows it with the owner's controls.
 * Client-safe.
 */
import type { RunnableRecord } from "@/lib/agent/engine/types";
import { AGENTS } from "@/lib/agent/engine/agents";
import { SCHEDULE } from "@/lib/agent/engine/schedule";

export const DISCOVERY_AGENTS: readonly RunnableRecord[] = SCHEDULE.filter((s) => s.per === "feeds").map((s) => {
  const record = AGENTS.find((a) => a.id === s.agent);
  if (!record?.timeoutMs) throw new Error(`The schedule runs ${s.agent} as a discovery agent, and it has no record with a time limit.`);
  return record as RunnableRecord;
});
