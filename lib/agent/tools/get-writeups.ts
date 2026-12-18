/**
 * get_writeups — the write-ups the account's agents keep (lib/agent/writeups.ts,
 * the one read): whose, since when and how many, newest first, each with the
 * day it was written. An agent whose record reads one on every run calls it
 * before its first step (its record's up-front calls); it reads older ones,
 * or another agent's, the same way. It reads the run's own book, and only reads.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import { newestWriteups, writeupForAgent, writtenDay } from "@/lib/agent/writeups";
import { runModeOf } from "@/lib/runs/agent-runs";
import { etInstant } from "@/lib/market-data/intraday-window";
import { said } from "@/lib/agent/tools/get-trades";

const schema = z.object({
  agent: z
    .string()
    .describe("Whose, by the agent's name or id: the Market Reviewer (its morning market digest), the Portfolio digest (the evening summary), the Portfolio Manager, the look back or the desk review."),
  since: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "a New York date, YYYY-MM-DD")
    .optional()
    .describe("Written on or after this New York date, YYYY-MM-DD."),
  limit: z.number().int().min(1).max(10).optional().describe("How many, newest first, 1 to 10: by default 1, or with since every one since then, up to 10."),
});

export const getWriteups = defineTool({
  description:
    "The write-ups the account's agents keep at the end of their runs: one agent's, newest first, each with the day it was written. " +
    "The newest of the ones you read on every run is read for you before your first step; this reads older ones, or another agent's. It reads the run's own book (PAPER unless the run is LIVE), and only reads.",
  schema,
  ui: "tool-ui" as const,
  groupId: "Reading",
  progressLabel: (args) => `Reading ${args.agent}'s write-ups`,

  // The model reads the write-ups; the screen keeps a row each, with its run.
  forModel: (result) => (result.ok ? result.summary : result),

  execute: async (args, ctx) => {
    if (!ctx.accountId) return said("No account in scope.");
    const { AGENTS } = await import("@/lib/agent/engine/agents");
    const writers = AGENTS.filter((r) => r.writeup);
    const want = args.agent.trim().toLowerCase().replace(/^the /, "");
    const record = writers.find((r) => r.id === want || r.name.toLowerCase() === want);
    if (!record) return said(`No agent keeps a write-up by the name "${args.agent}". Those that do: ${writers.map((r) => `${r.name} (${r.id})`).join(", ")}.`);
    const book = { accountId: ctx.accountId, environment: ctx.runEnvironment ?? "PAPER" };
    const written = await newestWriteups(book, [runModeOf(record.id)], { since: args.since ? etInstant(args.since, 0) : undefined, limit: args.limit ?? (args.since ? 10 : 1) });
    if (!written.length) return said(`${record.name} has no write-up in this book${args.since ? ` since ${args.since}` : ""}.`);
    const items: ToolUIItem[] = written.map((w) => ({
      kind: "generic",
      text: `${record.name}'s write-up, ${writtenDay(w.createdAt)}`,
      link: { href: `/runs/${w.runId}`, label: "Open the run" },
    }));
    return { summary: written.map((w) => writeupForAgent(record.name, w)).join("\n\n"), data: { items }, sources: [] };
  },
});
