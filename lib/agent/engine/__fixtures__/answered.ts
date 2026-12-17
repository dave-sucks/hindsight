/** A record's up-front calls as a replay or a test has them: each reply's text (by tool; a tool called twice has its texts in call order), no tool to run, and the record's arguments filled from the run's ids given. */
import type { Subject } from "@/lib/agent/context";
import { filled } from "../calls";
import type { AgentRecord, CallArg, MadeCall } from "../types";

export function answered(record: Pick<AgentRecord, "id" | "calls">, subject: object, texts: Readonly<Record<string, string | readonly string[]>>): MadeCall[] {
  const used: Record<string, number> = {};
  return (record.calls ?? []).map((c, i) => {
    const t = texts[c.tool];
    const text = typeof t === "string" ? t : t?.[(used[c.tool] = (used[c.tool] ?? -1) + 1)];
    if (text == null) throw new Error(`${record.id}'s replay has no reply for ${c.tool}`);
    return { toolCallId: `upfront-${i + 1}`, tool: c.tool, input: filled(c.input as CallArg, subject as Subject), output: text, forModel: { type: "text", value: text }, at: new Date().toISOString() };
  });
}

