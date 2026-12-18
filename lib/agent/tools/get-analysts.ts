/**
 * get_analysts: the analysts on the account, a line each, or one in full.
 *
 * One writer (lib/agent/analyst-brief.ts) for every analyst text: the analysts table, a line each, or one analyst's
 * brief with its Triggers tab. It reads AgentConfig and counts the room as place_trade counts it; nothing new is stored.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import { analystFull, analystsTable, analystsTableItem, type LineAnalyst } from "@/lib/agent/analyst-brief";
import { capacityFrom, slotRows, type Book, type SlotRow } from "@/lib/agent/slots";
import { parseTriggersResilient } from "@/lib/agent/triggers/schema";

export const getAnalysts = defineTool({
  description:
    "The analysts on the account. With no analyst: a line each, its name and id, on or paused and its book, what it is for, the stocks it may cover (its sectors, market-cap band and exclusions), its positions against its limit (its room), its trade size, the most in one stock and its playbooks by name. " +
    "With analyst (its name or id): that one in full, its strategy, its rules (direction, sizes, limit, who may move a floor, the stocks it may cover), its room and the rules on its Triggers tab. " +
    "Names and ids come from here. Its stocks are get_stocks'.",
  schema: z.object({
    analyst: z.string().optional().describe("One analyst, by its name (any case) or id, in full. Omitted: every analyst, a line each."),
    environment: z.enum(["PAPER", "LIVE"]).optional().describe("Only the analysts trading this account (paper or live). Omitted: both."),
  }),
  ui: "tool-ui" as const,
  groupId: "Reading",

  // The row under the label names the analyst; the argument may be its id.
  progressLabel: (args) => (args.analyst ? "Reading the analyst" : "Reading your analysts"),

  forModel: (result) => (result.ok ? (result.data as { text: string }).text : result.error),

  execute: async (args, ctx) => {
    const every = await prisma.agentConfig.findMany({ where: { accountId: ctx.accountId }, orderBy: { createdAt: "asc" } });
    const all = args.environment ? every.filter((a) => (a.tradingEnvironment === "LIVE" ? "LIVE" : "PAPER") === args.environment) : every;
    const q = args.analyst?.trim().toLowerCase();
    const analysts = q ? all.filter((a) => a.id.toLowerCase() === q || a.name.toLowerCase() === q) : all;
    if (q && !analysts.length) {
      throw new Error(`No analyst "${args.analyst}" on this account. Call get_analysts with no analyst for the names and ids.`);
    }

    // Each analyst's slots in its own book: the count place_trade refuses a buy on.
    const bookOf = (a: { tradingEnvironment: string | null }): Book => (a.tradingEnvironment === "LIVE" ? "LIVE" : "PAPER");
    const slots = new Map<Book, SlotRow[]>();
    for (const book of ["PAPER", "LIVE"] as const) {
      const ids = analysts.filter((a) => bookOf(a) === book).map((a) => a.id);
      if (ids.length) slots.set(book, await slotRows(ids, book));
    }
    const roomOf = (a: (typeof analysts)[number]) => capacityFrom(slots.get(bookOf(a)) ?? [], a);
    const lines: LineAnalyst[] = analysts.map((a) => ({ ...a, tradingEnvironment: bookOf(a), room: roomOf(a) }));

    const summary = `${lines.length} analyst${lines.length === 1 ? "" : "s"}`;
    if (!lines.length) return { summary, data: { items: [], text: "No analysts on this account." }, sources: [] };
    const items = [analystsTableItem(lines)];
    if (!q) return { summary, data: { items, text: analystsTable(lines) }, sources: [] };

    // Who may move a floor is the account's setting.
    const account = await prisma.account.findUnique({ where: { id: ctx.accountId }, select: { agentsOnlyRaiseStops: true } });
    const text = analysts
      .map((a) =>
        analystFull(
          { ...a, tradingEnvironment: bookOf(a), agentsOnlyRaiseStops: account?.agentsOnlyRaiseStops ?? true },
          roomOf(a),
          parseTriggersResilient(a.triggers).triggers,
        ),
      )
      .join("\n\n---\n\n");
    return { summary, data: { items, text }, sources: [] };
  },
});
