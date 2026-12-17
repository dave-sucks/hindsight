/** Everything a Writer agent sends the model, its instructions, its up-front calls' replies, then its first message, for the tests that read it. */
import { writerRequest, type WriterResearchPromptOpts } from "@/lib/agent/run-thesis-writer";

export function writerSent(opts: WriterResearchPromptOpts, first?: { dataBlock: string; chatFound?: string | null }): string {
  const r = writerRequest(opts, first);
  return [r.instructions, ...(r.calls ?? []).map((c) => String(c.output)), r.message].join("\n\n");
}
