/**
 * An analyst's slots in one book (paper or live): its open positions and its
 * buys awaiting approval there, the count its position limit is held to. The
 * one count: place_trade refuses a buy on it, and the room every prompt shows
 * is read from it (lib/agent/analyst-scope.ts, lib/agent/stock-facts.ts). A
 * live analyst's positions in the paper book, from before it moved to real
 * money, take no live slot.
 */
import { prisma } from "@/lib/prisma";
import type { AnalystCapacity } from "@/lib/agent/capacity";

export type Book = "PAPER" | "LIVE";

export interface SlotRow {
  analystId: string;
  symbol: string;
  status: string;
}

/** The rows that take a slot: the analysts' open positions and buys awaiting approval, in this book. */
export function slotsWhere(analystIds: string[], environment: Book) {
  return { analystId: { in: analystIds }, environment, status: { in: ["OPEN", "PENDING_APPROVAL"] } };
}

/** The analysts' slot rows in this book. */
export async function slotRows(analystIds: string[], environment: Book): Promise<SlotRow[]> {
  if (analystIds.length === 0) return [];
  return prisma.position.findMany({ where: slotsWhere(analystIds, environment), select: { analystId: true, symbol: true, status: true } });
}

/** How many slots one analyst has taken in this book: the count place_trade refuses a buy on. */
export async function slotCount(analystId: string, environment: Book): Promise<number> {
  return prisma.position.count({ where: slotsWhere([analystId], environment) });
}

/** One analyst's room from its slot rows: the count, its limit, what it holds and what waits. */
export function capacityFrom(rows: SlotRow[], a: { id: string; maxOpenPositions: number | null }): AnalystCapacity {
  const mine = rows.filter((r) => r.analystId === a.id);
  const held = mine.filter((r) => r.status === "OPEN").map((r) => r.symbol);
  return { open: mine.length, max: a.maxOpenPositions, held, awaitingApproval: mine.length - held.length };
}

/** One analyst's slots in this book. */
export async function analystSlots(a: { id: string; maxOpenPositions: number | null }, environment: Book): Promise<AnalystCapacity> {
  return capacityFrom(await slotRows([a.id], environment), a);
}
