/**
 * ask_question — structured-interview primitive used by the Analyst
 * Builder, Editor, Podcast Builder/Editor, etc.
 *
 * Two modes, dispatched by which arg the agent provides:
 *
 * 1. **Single question** (`question` + `options`) — a standalone
 *    quick-reply card. No "Step N" label, no progress bar.
 *
 * 2. **Multi-step flow** (`steps[]`) — bundles 2-N related questions
 *    into a SINGLE rendered card with "Step N of M" + progress bar.
 *    The user answers them in sequence inside the same card; on
 *    Complete, all answers come back at once. This is the "real"
 *    QuestionFlow — use it for any session where you need ≥2
 *    pieces of information up front (tone + sources + cadence,
 *    direction + hold duration + sectors, etc.).
 *
 * The server-side execute is a no-op echo — the actual "answer"
 * arrives as the next user message, appended by the client when the
 * user submits. This lets us use Vercel AI SDK streamText out of the
 * box without plumbing addToolResult callbacks.
 *
 * The emitted `data` payload conforms to the Tool-UI Question Flow
 * library's `SerializableProgressiveMode` (single) or
 * `SerializableUpfrontMode` (multi-step) schema:
 *   https://www.tool-ui.com/docs/question-flow
 *
 * Design rules:
 *   - 2-5 options per question. Fewer than 2 is not multiple-choice;
 *     more than 5 overwhelms.
 *   - question / step.title must be a complete, stand-alone sentence
 *     ending in "?".
 *   - Multi-step flows: 2-5 steps. More than 5 is a survey, not a
 *     question flow.
 *   - Only call when the answers would materially change what you
 *     propose. Don't quiz the user for fun.
 *   - The agent's turn TERMINATES on this tool call (route-side stop
 *     condition). Do not narrate after — the user answers via the UI
 *     and the agent picks up from there.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { itemsText } from "@/lib/agent/reply-lines";

/** Slugify an option label into a stable id (a–z, 0–9, dashes). */
function toOptionId(label: string, i: number): string {
  const slug = label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug : `opt-${i + 1}`;
}

const optionSchema = z.object({
  label: z
    .string()
    .describe("The answer's label, 40 characters at most. Your recommended answer's ends in \"(Recommended)\"."),
  description: z
    .string()
    .optional()
    .describe("One line under the label: on your recommended answer, why; on each other, what it costs or gains, in numbers where there are numbers."),
});

const stepSchema = z.object({
  title: z
    .string()
    .describe(
      "The step's question: a complete sentence ending in '?' that stands alone.",
    ),
  description: z
    .string()
    .optional()
    .describe("A line of help under the question."),
  options: z
    .array(optionSchema)
    .min(2)
    .max(5)
    .describe("The step's 2 to 5 answers."),
  selectionMode: z
    .enum(["single", "multi"])
    .optional()
    .describe(
      "'single' (the default) picks one answer; 'multi' picks several.",
    ),
});

export const askQuestion = defineTool({
  description:
    "Asks the owner a question with quick-reply options to tap, when their answer changes what you do; never list options in prose. " +
    "Your advice comes first, in your message before this call: what you would do and why. Your recommended answer is the first option (on a multi-select, each one you recommend), and each other option is a real alternative: a question with no recommended answer is one the owner can't use. No option changes one of the owner's settings to fit one trade. " +
    "One question is `question` and `options`. Two to five related questions are `steps`: asked together, answered in order, and all the answers come back at once. " +
    "Your turn ends with this call: write nothing after it. The owner taps an answer and you go on from there.",
  schema: z
    .object({
      // Mode 1 fields (single question)
      question: z
        .string()
        .optional()
        .describe(
          "The one question: a complete sentence ending in '?'. With `steps`, it is ignored.",
        ),
      description: z
        .string()
        .optional()
        .describe("A line of help under the one question."),
      options: z
        .array(optionSchema)
        .min(2)
        .max(5)
        .optional()
        .describe(
          "The one question's 2 to 5 answers.",
        ),
      selectionMode: z
        .enum(["single", "multi"])
        .optional()
        .describe(
          "For the one question: 'single' (the default) picks one answer; 'multi' picks several.",
        ),
      // Mode 2 field (multi-step flow)
      steps: z
        .array(stepSchema)
        .min(2)
        .max(5)
        .optional()
        .describe(
          "2 to 5 related questions asked together.",
        ),
      purpose: z
        .string()
        .optional()
        .describe(
          "A short tag for our logs, e.g. 'direction_bias'. The owner doesn't see it.",
        ),
    })
    .refine(
      (v) =>
        Array.isArray(v.steps) ||
        (typeof v.question === "string" && Array.isArray(v.options)),
      {
        message:
          "Provide either `steps[]` for a multi-step flow OR `question` + `options` for a single question.",
      },
    ),
  ui: "ask-question" as const,
  // The model reads the reply's rows or its sentence, never the raw data (lib/agent/reply-lines.ts).
  forModel: itemsText,

  // NOTE: intentionally no groupId and no progressLabel.
  // Questions render as a standalone QuestionFlow panel — no progress row,
  // no ToolProgress wrapper, no group header. The question itself is the UI.

  execute: async (args, ctx) => {
    const baseId = `ask-${ctx.runId}-${Date.now()}`;

    // ── Multi-step (Upfront) mode ────────────────────────────────────────
    if (Array.isArray(args.steps)) {
      const steps = args.steps.map((s, sIdx) => ({
        id: `step-${sIdx + 1}`,
        title: s.title,
        ...(s.description ? { description: s.description } : {}),
        options: s.options.map((opt, oIdx) => ({
          id: toOptionId(opt.label, oIdx),
          label: opt.label,
          ...(opt.description ? { description: opt.description } : {}),
        })),
        selectionMode: s.selectionMode ?? ("single" as const),
      }));
      const summary =
        steps.length === 1
          ? steps[0].title
          : `${steps.length}-step flow: ${steps.map((s) => s.title).join(" → ")}`;
      return {
        summary,
        data: {
          // Question Flow Upfront serializable schema
          id: baseId,
          steps,
          // Internal metadata
          purpose: args.purpose ?? null,
        },
        sources: [],
      };
    }

    // ── Single-question (Progressive) mode ───────────────────────────────
    const options = (args.options ?? []).map((opt, i) => ({
      id: toOptionId(opt.label, i),
      label: opt.label,
      ...(opt.description ? { description: opt.description } : {}),
    }));

    return {
      summary: args.question ?? "",
      data: {
        // Question Flow Progressive serializable schema
        id: baseId,
        step: 1,
        title: args.question ?? "",
        ...(args.description ? { description: args.description } : {}),
        options,
        selectionMode: args.selectionMode ?? "single",
        // Internal metadata
        purpose: args.purpose ?? null,
      },
      sources: [],
    };
  },
});
