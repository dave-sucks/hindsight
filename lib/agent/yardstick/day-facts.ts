/**
 * day-facts.ts — a scored case's request with the facts its run was sent on
 * its own day (scripts/hero-case.ts).
 *
 * A replay builds a case's request with today's code from the inputs the
 * case saved when it was cut: its instructions (the analyst, the playbook,
 * the situations' guidance) and its message. The facts in its first message
 * (the stock's row, the market, the account, the book, the week) are the
 * run's own, word for word, as its request record kept them
 * (factsSentFirst, lib/agent/run-requests.ts), so a case cut days after its
 * run still reads its run's day.
 */
import { composeAgentRequest, openingOf, PIECE_OF } from "@/lib/agent/engine/engine";
import { isFile, type AgentRecord, type BuiltRequest, type ContextId, type MadeCall } from "@/lib/agent/engine/types";
import type { PortfolioPiece } from "@/lib/agent/portfolio-block";
import { factsInMessage } from "@/lib/agent/run-requests";

/** The parts a run was sent that are up-front calls today, under the names the run kept them by. */
export const CALLED_TODAY = ["market_numbers", "market_digest", "industries", "manager_writeup", "look_back_writeup", "reviewer_writeup"] as const;

/** The facts a run was sent in its first message, by id, as `factsSentFirst` reads them. */
export type DayFacts = Partial<Record<ContextId | (typeof CALLED_TODAY)[number], string>>;

/** A call's reply on the day, from the parts its run was sent before the read was a call: null when it was sent none. */
export function dayReply(c: Pick<MadeCall, "tool" | "input">, day: DayFacts): string | null {
  const input = (c.input ?? {}) as { agent?: string; detail?: string };
  if (c.tool === "get_market_context") return day.market_numbers == null ? null : [day.market_numbers, input.detail === "full" ? day.industries : null].filter(Boolean).join("\n\n");
  if (c.tool !== "get_writeups") return null;
  const kept: Record<string, string | undefined> = { market_reviewer: day.market_digest ?? day.reviewer_writeup, portfolio_manager: day.manager_writeup, look_back: day.look_back_writeup };
  return kept[input.agent ?? ""] ?? null;
}

/** Sent in a first message but training, not a fact of the day: the playbooks are written by today's code. */
const TRAINING: ReadonlySet<ContextId> = new Set(["playbooks"]);

export interface WithDayFacts {
  request: BuiltRequest;
  /** The facts taken from the day. */
  day: ContextId[];
  /** Facts the agent reads today that the day's run wasn't sent: written by today's code from the case's inputs. */
  today: ContextId[];
}

/**
 * Today's request with its first message's facts as the run was sent them:
 * its instructions and its message as today's code wrote them, each fact the
 * agent reads from the day, and a fact the run wasn't sent (one added to the
 * agent since, or one with nothing to say that day) as today's code wrote
 * it; an up-front call's reply from the day too, when the run was sent it as
 * a part. `input` is the one today's request was built with.
 */
export function withDayFacts(built: BuiltRequest, record: AgentRecord, input: { now: Date; environment: "PAPER" | "LIVE" }, sent: DayFacts): WithDayFacts {
  const written = factsInMessage(built.parts, built.message) ?? {};
  const pieces: PortfolioPiece[] = [];
  const context: Partial<Record<ContextId, string | null>> = {};
  const day: ContextId[] = [];
  const today: ContextId[] = [];
  for (const e of [...record.instructions, ...record.context]) {
    if (e === "message" || isFile(e)) continue;
    const id = e as ContextId;
    const fromDay = !TRAINING.has(id) && sent[id] != null;
    const text = fromDay ? sent[id]! : (written[id] ?? null);
    if (fromDay) day.push(id);
    else if (text != null && !TRAINING.has(id) && built.parts.some((p) => p.id === id && p.where === "message")) today.push(id);
    const piece = PIECE_OF[id];
    if (piece) {
      if (text != null) pieces.push({ id: piece, text });
    } else context[id] = text;
  }
  const calls = built.calls?.map((c) => {
    const text = dayReply(c, sent);
    return text == null ? c : { ...c, output: text, forModel: { type: "text" as const, value: text } };
  });
  const re = composeAgentRequest(record, { now: input.now, environment: input.environment, message: openingOf(built) }, { pieces, context, calls });
  return {
    request: { ...built, message: re.message, calls, parts: [...built.parts.filter((p) => p.where === "instructions"), ...re.parts.filter((p) => p.where === "message")] },
    day,
    today,
  };
}
