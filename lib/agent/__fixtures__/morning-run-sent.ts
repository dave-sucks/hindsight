/** Everything a morning run sends the model, its instructions, its up-front reads, then its first message, for the tests that read it. */
import { dailyRunRequest } from "@/lib/agent/system-prompt";

export function morningRunSent(...args: Parameters<typeof dailyRunRequest>): string {
  const r = dailyRunRequest(...args);
  return `${r.instructions}\n\n${(r.calls ?? []).map((c) => `${(c.forModel as { value: string }).value}\n\n`).join("")}${r.message}`;
}
