/**
 * The analyst's note is the proposal's reason (one paragraph per trade,
 * 2026-10-30). A run that proposes a trade, or makes an Auto trade, writes
 * one note on the stock with update_thesis; at the end of the run that note
 * goes on the order, so the card, the approval email and the trade page show
 * the analyst's words and nothing else. Until it lands the card says the
 * analyst is writing it up and the email waits.
 *
 * The note row is stamped with the order it wrote up (`tradeId`), so the
 * stock's feed shows the proposal and its note as one line
 * (lib/thesis/activity-feed.ts). An Auto trade's order carries one plain line
 * naming the trigger until then (`autoTradeLine`, lib/agent/triggers/do-it.ts).
 * A card a later run withdrew (withdraw_trade, which names it in a run event)
 * gets that run's note the same way, so its Withdrawn line carries the review that took it down; the order's
 * own reason stays the one it was proposed with.
 */

import { prisma } from "@/lib/prisma";
import { inngest } from "@/lib/inngest/client";
import { WITHDRAWN_BY_RUN } from "@/lib/proposals/one-card";
import { ordersOfRun, ordersWithdrawnByRun } from "@/lib/proposals/run-orders";

/** Sent when a proposal's note is on its order (or its run ended without one). */
export const NOTE_WRITTEN = "app/proposal.note.written";

/** How long after the order a note still counts as coming: a morning run can take a quarter of an hour. */
const WRITEUP_WINDOW_MS = 20 * 60 * 1000;

/**
 * Puts the run's notes on the proposals it made: every order this run made
 * since it started (`ordersOfRun`, plus `alsoOrderIds`: an Auto trade the
 * runner made for it) whose stock the run wrote a note on: its latest note
 * row of this run, written before or after the order (the order they were
 * typed in means nothing, expert review 4.5-3). The note replaces whatever
 * the trade tool wrote, and the note row is stamped with the order; an order
 * another run's note is already on keeps it. `orderIds` names the orders
 * outright. Returns the orders that got their note. Safe to run twice.
 */
export async function putNotesOnRunProposals(args: { runId: string; analystId: string | null; since: Date; orderIds?: string[]; alsoOrderIds?: string[] }): Promise<string[]> {
  const mine = args.orderIds ? new Set(args.orderIds) : new Set([...(await ordersOfRun(args.runId)), ...(args.alsoOrderIds ?? [])]);
  if (mine.size === 0) {
    if (!args.orderIds) await putNotesOnRunWithdrawals(args);
    return [];
  }
  const orders = await prisma.order.findMany({
    where: { id: { in: [...mine] }, createdAt: { gte: args.since }, thesisId: { not: null } },
    select: { id: true, thesisId: true, createdAt: true, position: { select: { analystId: true } } },
  });
  const noted: string[] = [];
  for (const o of orders) {
    if (args.analystId && o.position?.analystId && o.position.analystId !== args.analystId) continue;
    const theirs = await prisma.thesisUpdate.findFirst({ where: { tradeId: o.id, runId: { not: args.runId } }, select: { id: true } });
    if (theirs) continue;
    const note = await prisma.thesisUpdate.findFirst({
      where: { runId: args.runId, thesisId: o.thesisId!, type: { in: ["UPDATED", "REVIEWED"] }, rationale: { not: null } },
      orderBy: { timestamp: "desc" },
      select: { id: true, rationale: true },
    });
    const text = note?.rationale?.trim();
    if (!note || !text) continue;
    await prisma.order.update({ where: { id: o.id }, data: { rationale: text } });
    await prisma.thesisUpdate.update({ where: { id: note.id }, data: { tradeId: o.id } });
    noted.push(o.id);
  }
  if (!args.orderIds) await putNotesOnRunWithdrawals(args);
  return noted;
}

/**
 * The run's note on a card it withdrew: an order this run's own withdraw_trade
 * named (`ordersWithdrawnByRun`), never one another run withdrew in the same
 * minutes (a trigger run's withdrawal while the Portfolio Manager, which has
 * no analyst to tell them apart, wrote on the stock). The note row is stamped
 * with the order; the order's reason is untouched. A note already on a
 * proposal of the run stays there.
 */
async function putNotesOnRunWithdrawals(args: { runId: string; since: Date }): Promise<void> {
  const withdrawn = await ordersWithdrawnByRun(args.runId);
  if (withdrawn.size === 0) return;
  const orders = await prisma.order.findMany({
    where: { id: { in: [...withdrawn] }, status: "WITHDRAWN", withdrawnReason: { in: [...WITHDRAWN_BY_RUN] }, thesisId: { not: null } },
    select: { id: true, thesisId: true },
  });
  for (const o of orders) {
    const note = await prisma.thesisUpdate.findFirst({
      where: { runId: args.runId, thesisId: o.thesisId!, type: { in: ["UPDATED", "REVIEWED"] }, timestamp: { gte: args.since }, rationale: { not: null }, tradeId: null },
      orderBy: { timestamp: "desc" },
      select: { id: true, rationale: true },
    });
    if (!note?.rationale?.trim()) continue;
    await prisma.thesisUpdate.update({ where: { id: note.id }, data: { tradeId: o.id } });
  }
}

/** Tells the approval email the note is on the order. Never throws. */
export async function sendNoteWritten(orderId: string): Promise<void> {
  try {
    await inngest.send({ name: NOTE_WRITTEN, data: { orderId } });
  } catch (err) {
    console.warn(`[note-on-proposal] could not send ${NOTE_WRITTEN} for ${orderId}:`, err instanceof Error ? err.message : err);
  }
}

/**
 * Whether the analyst is still writing up this order: no note is on it yet,
 * and a run of its analyst that started before the order is still running
 * (a trigger run on its stock, or the morning run), or a Writer still running
 * that proposed this very order (its move_proposed event names it,
 * `ordersOfRun`). The card shows that it is being written; the approval email
 * waits for it. Your chat's proposals carry your chat's words at once, and a
 * card someone else made while a Writer runs on the stock doesn't wait for it.
 */
export async function writeupComing(orderId: string, now: Date = new Date()): Promise<boolean> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { createdAt: true, position: { select: { analystId: true, symbol: true } } },
  });
  if (!order || now.getTime() - order.createdAt.getTime() > WRITEUP_WINDOW_MS) return false;
  const noted = await prisma.thesisUpdate.findFirst({ where: { tradeId: orderId }, select: { id: true } });
  if (noted) return false;
  const window = { agentConfigId: order.position.analystId, status: "RUNNING" as const, startedAt: { gte: new Date(order.createdAt.getTime() - WRITEUP_WINDOW_MS), lte: order.createdAt } };
  const run = await prisma.researchRun.findFirst({
    where: {
      ...window,
      OR: [{ mode: "MORNING_PLAN" }, { mode: "INTRADAY_TACTICAL", parameters: { path: ["ticker"], equals: order.position.symbol } }],
    },
    select: { id: true },
  });
  if (run) return true;
  // The Holding refresh proposes a move after its save; its note is the card's reason (g-writer-move). Only a card it made.
  const writers = await prisma.researchRun.findMany({ where: { ...window, mode: "THESIS_WRITER", parameters: { path: ["ticker"], equals: order.position.symbol } }, select: { id: true } });
  for (const w of writers) if ((await ordersOfRun(w.id)).has(orderId)) return true;
  return false;
}
