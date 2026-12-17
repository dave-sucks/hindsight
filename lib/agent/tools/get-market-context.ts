/**
 * get_market_context: the market's numbers (`marketNumbersPiece`, lib/market-data/market-numbers.ts), from their one
 * read (`loadMarketNumbers`); in full, the industry funds against the S&P after them (lib/market-data/funds-board.ts).
 * The agents that trade or review the market read it before their first step, as an up-front call on their record.
 *
 * No plan we pay for serves the VIX index (DAV-339, probe 2026-09-29): VIXY is reported as what it is, a fund of VIX
 * futures, by its day's move. The regime is the playbook's (SPY against its 50- and 200-day averages,
 * lib/agent/regime.ts), the one sizing uses.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import { loadMarketNumbers } from "@/lib/market-data/load-market-numbers";
import { marketNumbersPiece } from "@/lib/market-data/market-numbers";

/** The industry funds against the S&P, from the 06:30 chart snapshot. Fail-soft: a read that fails is said, never left out. */
async function industriesText(now: Date): Promise<string> {
  const { loadFundsBoard, fundsBoardText, FUNDS_BOARD_HEADING } = await import("@/lib/market-data/funds-board");
  const board = await loadFundsBoard(now).catch((err: unknown) => (err instanceof Error ? err.message : String(err)));
  if (typeof board === "string") return `${FUNDS_BOARD_HEADING}\nThe funds couldn't be read this run: ${board}.`;
  if (!board) return `${FUNDS_BOARD_HEADING}\nThe funds couldn't be read this run: none is in the morning chart snapshot.`;
  return fundsBoardText(board);
}

export const getMarketContext = defineTool({
  description:
    "The market's numbers: the S&P 500 and the Nasdaq 100, the market's one-word reading (the S&P against its 50- and 200-day averages), how the S&P has traded since its low, the sector funds on the day, over their 50-day and over 3 months, and VIXY's day move (a fund of VIX futures, not the VIX). detail \"full\" adds each industry fund by its 3-month return against the S&P's, best to worst. No plan we hold has an economic calendar: Fed, jobs and inflation dates come from the web search.",
  schema: z.object({
    detail: z.enum(["line", "full"]).optional().describe('"line" (the default): the market\'s numbers. "full": then each industry fund against the S&P.'),
  }),
  ui: "tool-ui" as const,
  groupId: "Researching",

  progressLabel: () => "Reading the market's numbers",

  // The model reads the text; the page draws its lines.
  forModel: (r) => (r.ok ? r.summary : r.error),

  execute: async (args, ctx) => {
    const now = new Date();
    const [numbers, industries] = await Promise.all([
      loadMarketNumbers({ now, creds: ctx.alpacaCreds }).catch((err) => {
        console.warn(`[get_market_context] the market numbers couldn't be read: ${err instanceof Error ? err.message : err}`);
        return null;
      }),
      args.detail === "full" ? industriesText(now) : null,
    ]);
    const text = [marketNumbersPiece(numbers, now), industries].filter(Boolean).join("\n\n");
    // Each heading is a part of the call's own row on the page; each line under it is a line of prose.
    const items: ToolUIItem[] = text
      .split("\n")
      .filter((line) => line.trim() && !line.startsWith("### "))
      .map((line) => ({ kind: "generic", text: line.replace(/^- /, "") }));
    return {
      summary: text,
      data: { items },
      sources: [
        { provider: "Alpaca", title: "Index, sector fund and VIXY quotes", url: "https://docs.alpaca.markets/reference/stocksnapshots-1" },
        { provider: "Alpaca", title: "SPY, the sector and industry funds' daily chart numbers (the regime, the low, the 50-day, 3 months)", url: "https://alpaca.markets/docs/api-references/market-data-api/stock-pricing-data/historical/" },
      ],
    };
  },
});
