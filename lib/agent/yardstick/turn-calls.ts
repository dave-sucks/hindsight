/**
 * A turn's calls as the grades read them: the ones that fit, and as `invalid` each call its schema refused and each
 * trigger edit_triggers refused inside a call (lib/agent/triggers/each.ts). Pure.
 */
import { splitRefused } from "@/lib/agent/triggers/each";
import type { Call } from "./action";

export type InvalidCall = { tool: string; error: string };

export function turnCalls(sent: ReadonlyArray<{ toolName: string; input: unknown; invalid?: boolean; error?: unknown }>): { calls: Call[]; invalid: InvalidCall[] } {
  const calls: Call[] = [];
  const invalid: InvalidCall[] = [];
  for (const { toolName, input, ...t } of sent) {
    if (t.invalid) {
      invalid.push({ tool: toolName, error: String((t.error as Error)?.message ?? t.error).slice(-600) });
      continue;
    }
    if (toolName !== "edit_triggers") {
      calls.push({ toolName, input });
      continue;
    }
    const { refused, ...fits } = splitRefused((input ?? {}) as Parameters<typeof splitRefused>[0]);
    invalid.push(...refused.map((r) => ({ tool: toolName, error: `${r.text} — ${r.reason}` })));
    calls.push({ toolName, input: refused.length ? { ...(input as object), ...fits } : input });
  }
  return { calls, invalid };
}
