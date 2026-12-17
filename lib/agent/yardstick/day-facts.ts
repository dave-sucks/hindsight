/**
 * day-facts.ts — a scored case's request with the reads its run was sent on
 * its own day (scripts/hero-case.ts).
 *
 * A replay builds a case's request with today's code from the inputs the
 * case saved when it was cut: its instructions and its message. Each up-front
 * call's reply is the run's own, word for word, as its request record kept
 * the part that call replaces (factsSentFirst, lib/agent/run-requests.ts), so
 * a case cut days after its run still reads its run's day.
 */
import { composeAgentRequest, openingOf } from "@/lib/agent/engine/engine";
import type { AgentRecord, BuiltRequest, MadeCall } from "@/lib/agent/engine/types";

/** The parts a run was sent in its first message, by the id it kept each under (a run before ER-189 kept its facts this way). */
export type DayFacts = Partial<Record<string, string>>;

/** A call's reply on the day, from the parts its run was sent before the read was a call: null when it was sent none. The book was the first get_stocks read (`first`). */
export function dayReply(c: Pick<MadeCall, "tool" | "input">, day: DayFacts, first = false): string | null {
  const input = (c.input ?? {}) as { agent?: string; detail?: string };
  if (c.tool === "get_market_context") return day.market_numbers == null ? null : [day.market_numbers, input.detail === "full" ? day.industries : null].filter(Boolean).join("\n\n");
  if (c.tool === "get_analysts") return day.the_analyst ?? null;
  if (c.tool === "get_positions") return day.portfolio ?? null;
  if (c.tool === "get_news") return day.headlines ?? null;
  if (c.tool === "get_sec_filings") return day.this_week ?? null;
  if (c.tool === "get_stocks") return first ? (day.the_book ?? null) : null;
  if (c.tool !== "get_writeups") return null;
  const kept: Record<string, string | undefined> = { market_reviewer: day.market_digest ?? day.reviewer_writeup, portfolio_manager: day.manager_writeup, look_back: day.look_back_writeup };
  return kept[input.agent ?? ""] ?? null;
}

/** Each of a record's calls' reply on the day, in its order. */
export function dayReplies(calls: readonly Pick<MadeCall, "tool" | "input">[], day: DayFacts): (string | null)[] {
  const book = calls.findIndex((c) => c.tool === "get_stocks");
  return calls.map((c, i) => dayReply(c, day, i === book));
}

export interface WithDayFacts {
  request: BuiltRequest;
  /** The calls whose reply was taken from the day. */
  day: string[];
  /** The calls the day's run had no part for: their reply is today's. */
  today: string[];
}

/**
 * Today's request with its up-front calls' replies as the run was sent them:
 * its instructions and its message as today's code wrote them, and each call
 * the day had a part for answered with it; a call the day had none for keeps
 * today's reply. `input` is the one today's request was built with.
 */
export function withDayFacts(built: BuiltRequest, record: AgentRecord, input: { now: Date; environment: "PAPER" | "LIVE" }, sent: DayFacts): WithDayFacts {
  const said = dayReplies(built.calls ?? [], sent);
  const day: string[] = [];
  const today: string[] = [];
  const calls = built.calls?.map((c, i) => {
    const text = said[i];
    (text == null ? today : day).push(c.tool);
    return text == null ? c : { ...c, output: text, forModel: { type: "text" as const, value: text } };
  });
  const re = composeAgentRequest(record, { now: input.now, environment: input.environment, message: openingOf(built) }, { calls });
  return {
    request: { ...built, message: re.message, calls, parts: [...built.parts.filter((p) => p.where === "instructions"), ...re.parts.filter((p) => p.where === "message")] },
    day,
    today,
  };
}
