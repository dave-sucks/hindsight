/**
 * list_analysts: every analyst on the account, a line each.
 *
 * The line is the analyst's one line (analystsTable, lib/agent/analyst-brief.ts), the same row the account's
 * runs read up front and the other analysts in a book are written in: the model reads its text, the page draws
 * its table (ER-150; it was a stats sentence on the page and the rows' JSON for the model). Its room is counted
 * as place_trade counts it, in its own book.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import { analystsTable, analystsTableItem, type LineAnalyst } from "@/lib/agent/analyst-brief";
import { capacityFrom, slotRows, type Book, type SlotRow } from "@/lib/agent/slots";

export const listAnalysts = defineTool({
  description:
    "Lists every analyst on the account, a line each: its name and id, whether it is on and its book (paper or live), what it is for, its positions against its limit, its trade size, the most it holds in one stock, and its playbooks. Call it before you talk about one analyst: names and ids come from here. Its stocks are get_theses's; its strategy and rules in full, read_analyst_config's.",
  schema: z.object({
    enabled_only: z
      .boolean()
      .optional()
      .describe("true: only the analysts that are on."),
  }),
  ui: "tool-ui" as const,
  groupId: "Reading",

  progressLabel: () => "Reading your analysts",

  forModel: (result) => (result.ok ? (result.data as { text: string }).text : result.error),

  execute: async (args, ctx) => {
    const analysts = await prisma.agentConfig.findMany({
      where: {
        accountId: ctx.accountId,
        ...(args.enabled_only ? { enabled: true } : {}),
      },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        description: true,
        enabled: true,
        tradingEnvironment: true,
        tradeSize: true,
        maxPositionTotal: true,
        maxOpenPositions: true,
        setupIds: true,
      },
    });

    // Each analyst's slots in its own book: the count place_trade refuses a buy on.
    const bookOf = (a: { tradingEnvironment: string | null }): Book => (a.tradingEnvironment === "LIVE" ? "LIVE" : "PAPER");
    const slots = new Map<Book, SlotRow[]>();
    for (const book of ["PAPER", "LIVE"] as const) {
      const ids = analysts.filter((a) => bookOf(a) === book).map((a) => a.id);
      if (ids.length) slots.set(book, await slotRows(ids, book));
    }
    const lines: LineAnalyst[] = analysts.map((a) => ({ ...a, tradingEnvironment: bookOf(a), room: capacityFrom(slots.get(bookOf(a)) ?? [], a) }));

    return {
      summary: `${lines.length} analyst${lines.length === 1 ? "" : "s"}`,
      data: { items: lines.length ? [analystsTableItem(lines)] : [], text: lines.length ? analystsTable(lines) : "No analysts on this account." },
      sources: [],
    };
  },
});
