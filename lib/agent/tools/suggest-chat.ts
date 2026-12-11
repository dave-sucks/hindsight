/**
 * suggest_chat — the look back's suggested change (expert review 12.1): the
 * message the owner would send the chat to change how the desk works, and why.
 *
 * It saves nothing of its own: the call is kept with the run's messages like
 * every tool call, and the run page draws it as one row with a button that
 * opens the chat with the message in its box (app/(root)/chat, ?message=).
 * The owner sends it, edits it, or leaves it.
 */
import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import { itemsText } from "@/lib/agent/reply-lines";

/** The chat, opened with a message in its box, not sent. */
export const chatWith = (message: string) => `/chat?message=${encodeURIComponent(message)}`;

export const suggestChat = defineTool({
  description:
    "Suggests a change to how the desk works, as a message the owner can send the chat with one click: an analyst's universe, its strategy, its sizing, or the playbooks it trades. It changes nothing itself.",
  schema: z.object({
    message: z.string().min(10).describe("The message the owner would send the chat, in their voice: one or two sentences naming the analyst and the change."),
    why: z.string().min(10).describe("One sentence of why, with the evidence: the stocks, the dates and the numbers."),
  }),
  ui: "tool-ui" as const,
  // The model reads the reply's rows or its sentence, never the raw data (lib/agent/reply-lines.ts).
  forModel: itemsText,
  progressLabel: () => "Suggesting a chat",

  execute: async (args) => {
    const message = args.message.trim();
    const why = args.why.trim();
    const items: ToolUIItem[] = [{ kind: "generic", text: `${message} Why: ${why}`, link: { href: chatWith(message), label: "Open in chat" } }];
    return { summary: `Suggested: ${message}`, data: { items, message, why }, sources: [] };
  },
});
