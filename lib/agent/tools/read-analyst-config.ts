/**
 * read_analyst_config — Principal-chat read tool.
 *
 * Returns the full configuration for one analyst (universe, prompt,
 * watchlist, sizing rules, monitors). The principal
 * agent uses this when the user references an analyst by name and the
 * conversation needs more than the stats row from list_analysts.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";

export const readAnalystConfig = defineTool({
  description:
    "Reads one analyst's settings in full: its strategy, its universe (sectors and market cap), the stocks it watches, the stocks it won't trade, and its trade size and the most it holds in one stock. By its id, or by its name. Use it when the owner asks what an analyst does, or before you suggest a change to one.",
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
    `Reading ${args.analyst_name ?? args.analyst_id ?? "analyst"} config`,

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
      include: {
        _count: {
          select: {
            positions: { where: { status: "OPEN" } },
          },
        },
      },
    });

    if (!analyst) {
      throw new Error(
        `Analyst not found (id=${args.analyst_id ?? "—"}, name=${args.analyst_name ?? "—"})`,
      );
    }

    // Watchlist = WATCHING theses (post-collapse). Replaces both
    // `analyst.watchlist` (dropped column) and `_count.watchlistItems`.
    const watchingTheses = await prisma.thesis.findMany({
      where: {
        status: "WATCHING",
        researchRun: { agentConfigId: analyst.id },
      },
      select: { ticker: true },
      orderBy: { createdAt: "desc" },
    });
    const watchlist = Array.from(new Set(watchingTheses.map((t) => t.ticker)));

    const items = [
      {
        kind: "generic" as const,
        text: `${analyst.name} — ${analyst.enabled ? "enabled" : "disabled"} · ${analyst.directionBias} · holds ${analyst.holdDurations.join(", ") || "—"}`,
      },
      {
        kind: "generic" as const,
        text: `Universe: ${analyst.sectors.length ? analyst.sectors.join(", ") : "every sector"} · market cap ${analyst.marketCapMin != null || analyst.marketCapMax != null ? `${analyst.marketCapMin?.toString() ?? "any"}–${analyst.marketCapMax?.toString() ?? "any"}` : "any"}`,
      },
      {
        kind: "generic" as const,
        text: `Sizing: trade size $${analyst.tradeSize.toLocaleString()} · most in one stock $${analyst.maxPositionTotal.toLocaleString()} · maxOpenPositions ${analyst.maxOpenPositions}`,
      },
      {
        kind: "generic" as const,
        text: `Watchlist: ${watchlist.length} tickers · Exclusion: ${analyst.exclusionList.length}`,
      },
    ];

    return {
      summary: `${analyst.name}: ${analyst.enabled ? "enabled" : "disabled"}, ${analyst._count.positions} open positions`,
      data: {
        items,
        analyst: {
          id: analyst.id,
          name: analyst.name,
          description: analyst.description,
          enabled: analyst.enabled,
          analystPrompt: analyst.analystPrompt,
          directionBias: analyst.directionBias,
          holdDurations: analyst.holdDurations,
          sectors: analyst.sectors,
          marketCapMin: analyst.marketCapMin?.toString() ?? null,
          marketCapMax: analyst.marketCapMax?.toString() ?? null,
          watchlist,
          exclusionList: analyst.exclusionList,
          tradeSize: analyst.tradeSize,
          maxPositionTotal: analyst.maxPositionTotal,
          maxOpenPositions: analyst.maxOpenPositions,
          openPositions: analyst._count.positions,
          watchlistItemCount: watchlist.length,
          createdAt: analyst.createdAt,
        },
      },
      sources: [],
    };
  },
});
