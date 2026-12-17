/** Everything a Writer agent sends the model, its instructions, its up-front reads, then its first message, for the tests that read it. */
import { writerRequest, type WriterResearchPromptOpts } from "@/lib/agent/run-thesis-writer";

export function writerSent(opts: WriterResearchPromptOpts, first?: { dataBlock: string; chatFound?: string | null }): string {
  const r = writerRequest(opts, first);
  return `${r.instructions}\n\n${(r.calls ?? []).map((c) => `${(c.forModel as { value: string }).value}\n\n`).join("")}${r.message}`;
}
