/** Everything a morning run sends the model, its instructions, its up-front calls' replies, then its first message, for the tests that read it. */
import { dailyRunRequest } from "@/lib/agent/system-prompt";

export function morningRunSent(...args: Parameters<typeof dailyRunRequest>): string {
  const r = dailyRunRequest(...args);
  return [r.instructions, ...(r.calls ?? []).map((c) => String(c.output)), r.message].join("\n\n");
}
