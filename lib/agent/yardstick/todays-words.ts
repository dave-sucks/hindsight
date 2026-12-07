/**
 * A saved case's recorded conversation, in the words today's tools write
 * (expert review F3, gap g-case-recorded-turns). The cases replay a run's
 * turns as they were recorded, and the oldest were recorded before two changes
 * that no replay path rewrites:
 *
 * - update_thesis left every agent on 2026-11-18. A recorded call to it, on
 *   another stock earlier in the run, reads as the note it carried
 *   (write_note with its rationale), and its recorded result stays as it was:
 *   that result's line says what changed. Its old trigger shapes go with it,
 *   since the note is the only part a run of today writes in words.
 * - A situation the catalog no longer has (PLAN_PROBLEM, retired) can't be
 *   named; a recorded row's list keeps the ones today's catalog has, and the
 *   row builder names them as it names a live row's.
 *
 * Nothing the case scores moves: the decision is the model's next turn, and
 * every call it makes is graded in the old shape as before (./old-shape.ts).
 * Pure.
 */
import type { ModelMessage } from "ai";
import { SITUATIONS } from "@/lib/agent/situations";

type Part = { type: string; toolName?: string; input?: unknown; output?: unknown } & Record<string, unknown>;
type Row = Record<string, unknown>;

const isToday = (code: unknown) => typeof code === "string" && code in SITUATIONS;

/** A recorded get_theses result with each row's retired situations left out. */
function readInTodaysWords(output: unknown): unknown {
  const o = output as { type?: string; value?: { data?: Record<string, unknown> } } | undefined;
  const data = o?.value?.data;
  if (!data) return output;
  const keep = (rows: unknown) =>
    Array.isArray(rows) ? (rows as Row[]).map((r) => (Array.isArray(r.situations) ? { ...r, situations: (r.situations as unknown[]).filter(isToday) } : r)) : rows;
  const lists = ["theses", "quiet_theses", "sold_to_review"].filter((k) => Array.isArray(data[k]));
  if (lists.length === 0) return output;
  return { ...o, value: { ...o!.value, data: { ...data, ...Object.fromEntries(lists.map((k) => [k, keep(data[k])])) } } };
}

/** One recorded part in today's words. */
function partInTodaysWords(p: Part): Part {
  if (p.type === "tool-call" && p.toolName === "update_thesis") {
    const a = (p.input ?? {}) as Row;
    return { ...p, toolName: "write_note", input: { thesis_id: a.thesis_id, note: typeof a.rationale === "string" ? a.rationale : "" } };
  }
  if (p.type === "tool-result" && p.toolName === "update_thesis") return { ...p, toolName: "write_note" };
  if (p.type === "tool-result" && p.toolName === "get_theses") return { ...p, output: readInTodaysWords(p.output) };
  return p;
}

/** The recorded conversation in today's words; a message with nothing to change is returned as it was. */
export function inTodaysWords(messages: ModelMessage[]): ModelMessage[] {
  return messages.map((m) => {
    if ((m.role !== "assistant" && m.role !== "tool") || !Array.isArray(m.content)) return m;
    return { ...m, content: (m.content as Part[]).map(partInTodaysWords) } as ModelMessage;
  });
}
