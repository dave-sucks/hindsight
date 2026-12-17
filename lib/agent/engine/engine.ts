/**
 * The agent engine: one way to build an agent's model request from its
 * record (docs/plans/AGENT_ENGINE.md). An agent is its instructions, its
 * up-front calls and its tools.
 *
 * - The instructions: its instruction file (lib/agent/engine/agents/*.md),
 *   its imports inlined.
 * - The up-front calls: reads the record lists, made before the model starts
 *   (./calls.ts) and sent as earlier calls and their replies, before the
 *   first message.
 * - The first message: the date line, then the message (the run's task as
 *   whoever started it wrote it). In a conversation the date line and the
 *   up-front calls ride on each new message.
 *
 * Each part is put in a blank line after the one before, and the request
 * says which part is which, so the run can keep that with what it sent and
 * the Context panel can name each part. The engine writes one text of its
 * own, the date line; every other text comes from the code that writes it.
 */
import { instructionSections } from "./instructions";
import type { AgentInput, AgentRecord, BuiltNewest, BuiltRequest, MadeCall, PartKind, SentPartManifest, Where } from "./types";

/** The record's up-front calls, already made for the run (./calls.ts, makeCalls). */
export interface Loaded {
  calls?: MadeCall[];
}

/** Between two parts: a blank line. */
export const SEP = "\n\n";

/** The line every first message opens with: what it holds, and where its text comes from. */
export const DATE_LINE = {
  title: "The date and account",
  about: "The date and time in New York, and whether the account is paper or live. Every first message opens with it.",
  source: "lib/agent/engine/engine.ts (dateLine)",
} as const;

/** The line every first message opens with: the date and time in New York, and the account. */
export function dateLine(now: Date, environment: "PAPER" | "LIVE"): string {
  const day = now.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
  const time = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
  return `${day}, ${time} ET, the ${environment} account.`;
}

/** Build the request from its up-front calls already made: the instruction file, then the first message. */
export function composeAgentRequest(record: AgentRecord, input: AgentInput, loaded: Loaded): BuiltRequest {
  const instructions = new Printer("instructions");
  for (const e of record.instructions) {
    // Its one document, its imports inlined, and where each starts.
    const sections = instructionSections(e);
    instructions.push(
      { id: e, title: `Its instructions (${e})`, kind: "own", source: `lib/agent/engine/agents/${e}`, ...(sections.length > 1 ? { sections: sections.map((x) => ({ label: x.label, chars: x.text.length })) } : {}) },
      sections.map((x) => x.text).join(""),
    );
  }
  if (record.conversation) return { agent: record.id, instructions: instructions.text, message: "", parts: instructions.parts, tools: record.tools };
  const calls = callsOf(record, loaded);
  const message = new Printer("message");
  printFirst(record, input, (m, text) => message.push(m, text));
  return { agent: record.id, instructions: instructions.text, message: message.text, parts: [...instructions.parts, ...message.parts], tools: record.tools, ...(calls ? { calls } : {}) };
}

/** The record's up-front calls as made for the run; none when it lists none. A record that lists calls is never sent without them. */
function callsOf(record: AgentRecord, loaded: Loaded): MadeCall[] | null {
  if (!record.calls?.length) return null;
  if (!loaded.calls) throw new Error(`${record.id} makes up-front calls but they weren't made`);
  return loaded.calls;
}

/** What rides on a conversation's newest message: the date line, and the record's up-front calls made for it, sent before it. */
export function composeNewest(record: AgentRecord, input: AgentInput, loaded: Loaded): BuiltNewest {
  if (!record.conversation) throw new Error(`${record.id} is not a conversation`);
  const texts: string[] = [];
  const parts: SentPartManifest[] = [];
  printFirst(record, input, (m, text) => {
    parts.push({ ...m, where: "newest", sep: parts.length ? SEP : "", chars: text.length });
    texts.push(text);
  });
  const calls = callsOf(record, loaded);
  return { agent: record.id, texts, parts, ...(calls ? { calls } : {}) };
}

/**
 * What the run page shows as the run's opening: the message, the run's task
 * as whoever started it wrote it. Never the reads: they are its up-front calls.
 */
export function openingOf(built: BuiltRequest): string {
  let at = 0;
  for (const p of built.parts.filter((x) => x.where === "message")) {
    at += (p.sep ?? "").length;
    if (p.kind === "message") return built.message.slice(at, at + p.chars);
    at += p.chars;
  }
  return "";
}

type PartHead = { id: string; title: string; kind: PartKind; source: string };

/** The date line, then the message. */
function printFirst(record: AgentRecord, input: AgentInput, put: (m: PartHead, text: string) => void): void {
  put({ id: "line", title: DATE_LINE.title, kind: "line", source: DATE_LINE.source }, dateLine(input.now, input.environment));
  if (!record.conversation && input.message?.trim()) put({ id: "message", title: "The message", kind: "message", source: record.messageFrom }, input.message.trim());
}

/** Parts joined by a blank line, each one named. */
class Printer {
  text = "";
  parts: SentPartManifest[] = [];
  constructor(private where: Where) {}
  push(m: PartHead, text: string) {
    const sep = this.parts.length ? SEP : "";
    this.parts.push({ ...m, where: this.where, sep, chars: text.length });
    this.text += sep + text;
  }
}
