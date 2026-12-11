/**
 * get_market_context: the market's numbers, the same text every agent's Market and portfolio block opens with
 * (`marketNumbersPiece`, lib/market-data/market-numbers.ts), from the same read (`loadMarketNumbers`). For the agents
 * whose first message has no Market and portfolio block: the analyst builder and editor.
 *
 * ER-150: it wrote the market a second way (its own SPY line and 20-day trend, the week's earnings count, JSON and a
 * ticker row for SPY). Its reply is now the block's part, and the page draws it as plain lines.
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

export const getMarketContext = defineTool({
  description:
    "The market's numbers, the text every agent's Market and portfolio block opens with: the S&P 500 and the Nasdaq 100, the market's one-word reading (the S&P against its 50- and 200-day averages), how the S&P has traded since its low, the sector funds on the day, over their 50-day and over 3 months, and VIXY's day move (a fund of VIX futures, not the VIX). No plan we hold has an economic calendar: Fed, jobs and inflation dates come from the web search.",
  schema: z.object({}),
  ui: "tool-ui" as const,
  groupId: "Researching",

  progressLabel: () => "Reading the market's numbers",

  // The model reads the part as the block prints it; the page draws its lines.
  forModel: (r) => (r.ok ? r.summary : r.error),

  execute: async (_args, ctx) => {
    const now = new Date();
    const numbers = await loadMarketNumbers({ now, creds: ctx.alpacaCreds }).catch((err) => {
      console.warn(`[get_market_context] the market numbers couldn't be read: ${err instanceof Error ? err.message : err}`);
      return null;
    });
    const text = marketNumbersPiece(numbers, now);
    // The heading is the call's own row on the page; each line under it is a line of prose.
    const items: ToolUIItem[] = text.split("\n").slice(1).map((line) => ({ kind: "generic", text: line.replace(/^- /, "") }));
    return {
      summary: text,
      data: { items },
      sources: [
        { provider: "Alpaca", title: "Index, sector fund and VIXY quotes", url: "https://docs.alpaca.markets/reference/stocksnapshots-1" },
        { provider: "Alpaca", title: "SPY and the sector funds' daily chart numbers (the regime, the low, the 50-day)", url: "https://alpaca.markets/docs/api-references/market-data-api/stock-pricing-data/historical/" },
      ],
    };
  },
});
