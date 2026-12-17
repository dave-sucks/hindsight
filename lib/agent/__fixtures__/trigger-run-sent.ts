/** Everything a trigger fire sends the model, its instructions, its up-front calls' replies, then its first message, for the tests that read it. */
import { triggerRunRequest } from "@/lib/agent/system-prompts/intraday-tactical";

export type TriggerRunArgs = Parameters<typeof triggerRunRequest>[0];

export function triggerRunSent(args: TriggerRunArgs, more?: string): string {
  const r = triggerRunRequest(args, more ? { more } : undefined);
  return [r.instructions, ...(r.calls ?? []).map((c) => String(c.output)), r.message].join("\n\n");
}
