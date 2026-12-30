/**
 * A sentence with a citation in it comes from Claude in pieces, one text part before the cited words, one for them and
 * one after, and the page draws every text part as its own paragraph. This puts a cut sentence back together for
 * drawing. A part that starts a paragraph of its own (OpenAI's models send each message as a part) stays apart: it has
 * no space or closing mark where the two meet.
 */
import type { UIMessage } from "ai";

const continues = (before: string, after: string) => /[\s([“‘]$/.test(before) || /^[\s,.;:!?)\]”’%]/.test(after);

/** Each message once, so one that didn't change is the same object on every render. */
const joined = new WeakMap<UIMessage, UIMessage>();

function joinOne(message: UIMessage): UIMessage {
  const parts: UIMessage["parts"] = [];
  for (const part of message.parts) {
    const last = parts.at(-1);
    if (part.type === "text" && last?.type === "text" && continues(last.text, part.text)) {
      parts[parts.length - 1] = { ...last, text: last.text + part.text, state: part.state };
    } else parts.push(part);
  }
  return parts.length === message.parts.length ? message : { ...message, parts };
}

/** The messages with each cut sentence in one part. */
export function joinCutSentences<M extends UIMessage>(messages: M[]): M[] {
  return messages.map((m) => {
    if (m.role !== "assistant") return m;
    const done = joined.get(m) ?? joinOne(m);
    joined.set(m, done);
    return done as M;
  });
}
