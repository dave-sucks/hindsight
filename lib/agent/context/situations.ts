/**
 * situations: the situations the stock is in and what each asks (its skill,
 * lib/agent/situation-skills.ts), from the run's own read of the stock (its
 * up-front get_stocks call). They end the instructions of the agent that
 * answers them.
 */
import { situationSaid, type SituationCode } from "@/lib/agent/situations";
import { stockFromRead } from "@/lib/agent/system-prompts/intraday-tactical";
import { readOf } from "@/lib/agent/engine/calls";
import type { Fact } from "./fact";

/** The stock's situations under their heading, in rank order. Null when it is in none a run answers. */
export function situationsText(ticker: string, s: { codes: SituationCode[]; guidance: Partial<Record<SituationCode, string>> } | null | undefined): string | null {
  const guidance = Object.entries(s?.guidance ?? {}) as Array<[SituationCode, string]>;
  return guidance.length
    ? `## Its situations\nThe situations $${ticker} is in, and what each asks:\n\n` + guidance.map(([code, text]) => `${situationSaid(code)}\n${text}`).join("\n\n")
    : null;
}

export const situations: Fact = {
  thesis: async (run) => {
    const { ticker, thesisId } = run.subject;
    const read = readOf(run.calls, "get_stocks");
    return thesisId && read ? situationsText(ticker, stockFromRead(read, thesisId)?.situations) : null;
  },
};
