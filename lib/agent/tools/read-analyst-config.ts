/**
 * read_analyst_config: one analyst in full.
 *
 * The model reads the analyst's brief (analystBrief, lib/agent/analyst-brief.ts), the same text the analyst's own
 * runs read up front, with its room; the page draws its line (ER-150: it was four lines on the page and the
 * row's JSON, its whole strategy inside it, for the model).
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import { analystBrief, analystsTableItem } from "@/lib/agent/analyst-brief";
import { analystSlots } from "@/lib/agent/slots";

export const readAnalystConfig = defineTool({
  description:
    "Reads one analyst in full, as its own runs read it: its strategy, its rules (direction, trade size, the most in one stock, its position limit and room, who may move a floor, the stocks it may cover and won't trade) and its playbooks. By its id, or by its name. Use it when the owner asks what an analyst does, or before you suggest a change to one. Its stocks are get_theses's.",
  schema: z.object({
    analyst_id: z.string().optional().describe("The analyst's id (list_analysts)."),
    analyst_name: z
      .string()
      .optional()
      .describe("Its name, in any case, when you don't have the id."),
  }),
  ui: "tool-ui" as const,
  groupId: "Reading",

  progressLabel: (args) =>
    `Reading ${args.analyst_name ?? args.analyst_id ?? "the analyst"}'s settings`,

  forModel: (result) => (result.ok ? (result.data as { text: string }).text : result.error),

  execute: async (args, ctx) => {
    if (!args.analyst_id && !args.analyst_name) {
      throw new Error("Pass analyst_id or analyst_name.");
    }

    const analyst = await prisma.agentConfig.findFirst({
      where: {
        accountId: ctx.accountId,
        ...(args.analyst_id
          ? { id: args.analyst_id }
          : { name: { equals: args.analyst_name, mode: "insensitive" } }),
      },
    });

    if (!analyst) {
      throw new Error(
        `Analyst not found (id=${args.analyst_id ?? "—"}, name=${args.analyst_name ?? "—"})`,
      );
    }

    // Its slots in its own book, as place_trade counts them; who may move a floor is the account's setting.
    const book = analyst.tradingEnvironment === "LIVE" ? "LIVE" : "PAPER";
    const [room, account] = await Promise.all([
      analystSlots(analyst, book),
      prisma.account.findUnique({ where: { id: ctx.accountId }, select: { agentsOnlyRaiseStops: true } }),
    ]);

    return {
      summary: `${analyst.name}${analyst.enabled ? "" : " (paused)"}`,
      data: {
        items: [analystsTableItem([{ ...analyst, tradingEnvironment: book, room }])],
        text: analystBrief({ ...analyst, agentsOnlyRaiseStops: account?.agentsOnlyRaiseStops ?? true }, room),
      },
      sources: [],
    };
  },
});
