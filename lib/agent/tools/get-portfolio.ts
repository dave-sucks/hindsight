/**
 * get_portfolio: the account's money, the text the Market and portfolio block prints as its "Portfolio snapshot"
 * (`portfolioPieceText`, lib/portfolio/snapshot.ts), from the same read (`loadPortfolioSnapshot`). The block and the
 * tool print from one writer. Each holding and each waiting trade is said once elsewhere (`get_positions`, `get_trades`).
 *
 * The week, month and year and the beta are lines of `snapshotText`, so the tool shows what the block shows. To keep
 * them off what agents read, drop `periodsLine` and `betaLine` from `snapshotText` (the page draws them from the
 * snapshot's own fields, not from this text).
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import { loadPortfolioSnapshot } from "@/lib/portfolio/load-snapshot";
import { portfolioPieceText } from "@/lib/portfolio/snapshot";

export const getPortfolio = defineTool({
  description:
    "The account's money, the text every agent's Market and portfolio block prints as the portfolio snapshot: its value and cash; the day and since the start (on what was put in, deposits excluded); the account by sector and industry with its stocks; and what was bought or sold today. Each holding is `get_positions`; each trade waiting for the owner is `get_trades`.",
  schema: z.object({}),
  ui: "tool-ui" as const,
  groupId: "Reading",

  progressLabel: () => "Reading the account's money",

  // The model reads the snapshot as the block prints it; the page draws its lines.
  forModel: (r) => (r.ok ? r.summary : r.error),

  execute: async (_args, ctx) => {
    const now = new Date();
    const snapshot = await loadPortfolioSnapshot({ accountId: ctx.accountId, environment: ctx.runEnvironment ?? "PAPER", now }).catch((err) => {
      console.warn(`[get_portfolio] the snapshot couldn't be read: ${err instanceof Error ? err.message : err}`);
      return null;
    });
    const text = portfolioPieceText(snapshot);
    // The heading is the call's own row on the page; each line under it is a line of prose.
    const items: ToolUIItem[] = text.split("\n").slice(1).filter((line) => line.trim()).map((line) => ({ kind: "generic", text: line.replace(/^- /, "") }));
    return {
      summary: text,
      data: { items },
      sources: [
        { provider: "Alpaca", title: "The account's cash, shares and history", url: "https://docs.alpaca.markets/reference/getaccount-1" },
      ],
    };
  },
});
