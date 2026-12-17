/**
 * The Agents tab's data, built on the server: every agent as the engine runs
 * it, read from its record (lib/agent/engine/agents): its instructions (its
 * one document, imports inlined, as the engine sends it), the reads it gets
 * before it starts (its up-front calls), the tools it may call out of all there are, when it runs, who writes its
 * message, and its runs in this account. The instruction files are read
 * here, so the table and the sheet get plain data (./types.ts).
 */
import { importsOf, instructionText } from "@/lib/agent/engine/instructions";
import { cronInWords, SCHEDULE } from "@/lib/agent/engine/schedule";
import { callInWords, ownFile, providerToolNames, type AgentRecord } from "@/lib/agent/engine/types";
import { TOOL_DOCS } from "@/lib/docs/tools";
import { runModeOf, type RunStats } from "@/lib/runs/agent-runs";
import type { AgentView, CatalogRow } from "./types";

/** A tool as the tool set builds it: what the model reads. */
export type BuiltTool = { description?: string };

/** The first sentence of a tool's own description, for a tool the docs don't describe. */
const firstSentence = (s: string) => s.split(/(?<=\.)\s/)[0];

/** The catalog the sheet ticks an agent's tools in: every tool an agent can be given. */
export function catalogs(agents: readonly AgentRecord[], tools: Readonly<Record<string, BuiltTool>>): { tools: CatalogRow[] } {
  // Every tool an agent can be given: the tool set, and a record's own (the Writer's submit_thesis). In the tool catalog's order (by kind), the rest after it.
  const all = new Set([...Object.keys(tools), ...agents.flatMap((a) => [...a.tools])]);
  const names = [...Object.keys(TOOL_DOCS).filter((name) => all.has(name)), ...[...all].filter((name) => !TOOL_DOCS[name]).sort()];
  const toolRows: CatalogRow[] = names.map((name) => ({
    id: name,
    title: TOOL_DOCS[name]?.name ?? name,
    about: TOOL_DOCS[name]?.summary ?? firstSentence(tools[name]?.description ?? ""),
  }));
  return { tools: toolRows };
}

export function viewOf(record: AgentRecord, stats: Record<string, RunStats>): AgentView {
  const file = ownFile(record);
  let instructions: AgentView["instructions"] = null;
  if (file) {
    try {
      instructions = { file: `lib/agent/engine/agents/${file}`, imports: importsOf(file), text: instructionText(file) };
    } catch (e) {
      instructions = { file: `lib/agent/engine/agents/${file}`, imports: [], error: e instanceof Error ? e.message : String(e) };
    }
  }
  const line = SCHEDULE.find((s) => s.agent === record.id);
  const runMode = runModeOf(record.id);
  return {
    id: record.id,
    name: record.name,
    does: record.does,
    model: record.model,
    instructions,
    context: (record.calls ?? []).map((c, i) => ({ id: `${c.tool}-${i}`, title: TOOL_DOCS[c.tool]?.name ?? c.tool, about: callInWords(c.tool, c.input) })),
    tools: [...record.tools],
    providerTools: providerToolNames(record),
    schedule: line ? { cron: line.cron, when: cronInWords(line.cron), per: line.per, marketDaysOnly: line.marketDaysOnly, on: line.on } : null,
    runsWhen: record.runsWhen ?? null,
    messageFrom: record.messageFrom,
    runMode,
    runs: stats[runMode] ?? null,
  };
}

