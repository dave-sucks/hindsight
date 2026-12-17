/** Everything a trigger fire sends the model: its instructions, its up-front reads (each call and its reply), then its first message, for the tests that read it. */
import { triggerRunRequest } from "@/lib/agent/system-prompts/intraday-tactical";

export type TriggerRunArgs = Parameters<typeof triggerRunRequest>[0];

export function triggerRunSent(args: TriggerRunArgs, more?: string): string {
  const r = triggerRunRequest(args, more ? { more } : undefined);
  const reads = (r.calls ?? []).map((c) => `[${c.tool}(${JSON.stringify(c.input)})]\n${String((c.forModel as { value?: unknown }).value ?? "")}`);
  return [r.instructions, ...reads, r.message].join("\n\n");
}
