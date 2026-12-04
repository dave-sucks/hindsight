/**
 * A move to another analyst (g-who-moves, the owner's yes on Dec 3): the one
 * proposal that isn't a trade. Which playbook fits a stock is the Writer's
 * judgment and switches on its own; which analyst holds it decides who sells
 * it and how big it may get, which are the owner's settings, so a move waits
 * for the owner.
 *
 * An agent that reviews a stock we hold proposes it (propose_move). It is an
 * Order like every proposal (intent and side "MOVE", the holding's shares,
 * `move` naming the analyst it goes to), staged under the one-card rule
 * (one-card.ts), shown and answered where every card is, and rejected the
 * same way (rejectProposal). Approving it (approveMove, from approveProposal)
 * sends nothing to the broker. In one transaction it:
 *   - moves the position to the new analyst, so its sizing and limits count it;
 *   - makes the new analyst's Writer run and points the thesis at it, so the
 *     stock is that analyst's from now on: its Triggers-tab rules and the
 *     account's apply, and the old analyst's stop applying;
 *   - keeps every trigger on the stock as it is, the owner's stop included;
 *   - and the order itself is the stock's Activity line: "Moved MU to Tech
 *     Leaders on your approval" (proposalSteps, lib/thesis/activity-feed.ts).
 * Then the Writer (the Holding refresh) researches it for the new analyst and
 * files it under one of that analyst's playbooks, or says none fits (its save
 * switches the holding's lines, update_thesis).
 */
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getSetup, isNamedSetup } from "@/lib/agent/knowledge/setups";
import { MOVE, moveBrief, moveOf, type MoveCard } from "@/lib/proposals/move-card";
import { makeRoomFor } from "@/lib/proposals/one-card";
import { requestWriterRun, writerRunRow, type WriterRunArgs } from "@/lib/agent/thesis-writer-dispatch";
import { ProposalExecutionError } from "@/lib/proposals/execute";

export { MOVE, moveOf, moveWords, moveBrief, type MoveCard } from "@/lib/proposals/move-card";

/** Who may propose: the run's user and book, and its analyst when it has one. */
export interface MoveProposer {
  userId: string;
  accountId: string;
  analystId?: string | null;
  runEnvironment?: "PAPER" | "LIVE" | null;
}

export type StageMoveResult =
  | { kind: "created"; orderId: string; card: MoveCard; ticker: string; replaced: string[] }
  | { kind: "same"; orderId: string; analyst: string | null; ticker: string }
  | { kind: "refused"; message: string };

/**
 * Stage a move of a stock we hold to another analyst, as a card for the owner. Refused only for what is impossible:
 * a stock this analyst doesn't hold, an analyst that doesn't exist in this book, or the analyst it is already with.
 * A playbook that isn't one of the new analyst's is left off the card, and the reply says so.
 */
export async function stageMove(p: MoveProposer, args: { ticker: string; toAnalyst: string; setupId?: string | null; reason?: string | null }): Promise<StageMoveResult & { note?: string }> {
  const T = args.ticker.toUpperCase().trim();
  const environment = p.runEnvironment ?? "PAPER";
  const held = await prisma.position.findMany({
    where: { userId: p.userId, accountId: p.accountId, symbol: T, status: "OPEN", environment, ...(p.analystId ? { analystId: p.analystId } : {}) },
    select: { id: true, quantity: true, analystId: true, environment: true, userId: true, analyst: { select: { name: true } } },
  });
  if (held.length === 0) {
    return { kind: "refused", message: `$${T} isn't a stock ${p.analystId ? "this analyst holds" : "we hold"}: only a holding moves by a card. For a watch, say in your note which analyst it belongs with.` };
  }
  if (held.length > 1) {
    return { kind: "refused", message: `$${T} is held by ${held.map((h) => h.analyst?.name ?? h.analystId).join(" and ")}: propose the move from the run of the one whose holding it is.` };
  }
  const position = held[0];
  const thesis = await prisma.thesis.findFirst({
    where: { ticker: T, status: "HOLDING", accountId: p.accountId, researchRun: { agentConfigId: position.analystId } },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (!thesis) return { kind: "refused", message: `$${T} has no thesis we hold under ${position.analyst?.name ?? "its analyst"}, so there is nothing to move.` };

  const analysts = await prisma.agentConfig.findMany({
    where: { accountId: p.accountId, tradingEnvironment: position.environment },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, setupIds: true },
  });
  const asked = args.toAnalyst.trim().toLowerCase();
  const to = analysts.find((a) => a.id.toLowerCase() === asked || a.name.toLowerCase() === asked);
  const others = analysts.filter((a) => a.id !== position.analystId);
  if (!to || to.id === position.analystId) {
    const why = to ? `$${T} is already with ${to.name}.` : `No analyst named "${args.toAnalyst}" trades this book.`;
    return { kind: "refused", message: `${why} The analysts it can move to: ${others.map((a) => a.name).join(", ") || "none"}.` };
  }

  // The playbook is a suggestion for the new analyst's Writer, which picks among its own.
  const theirs = to.setupIds.filter(isNamedSetup);
  const named = isNamedSetup(args.setupId) ? args.setupId : null;
  const setupId = named && theirs.includes(named) ? named : null;
  const note =
    named && !setupId
      ? `${getSetup(named)?.name ?? named} isn't a playbook ${to.name} trades (it trades ${theirs.map((id) => getSetup(id)?.name ?? id).join(", ") || "none"}), so the card names none, and the Writer picks one for ${to.name}.`
      : undefined;
  const card: MoveCard = { toAnalystId: to.id, toAnalyst: to.name, fromAnalyst: position.analyst?.name ?? null, setupId };
  const now = new Date();

  const staged = await prisma.$transaction(async (tx) => {
    const room = await makeRoomFor(tx, {
      thesisId: thesis.id,
      positionId: position.id,
      stock: { symbol: T, userId: position.userId, environment: position.environment },
      intent: MOVE,
      replacement: `a move to ${to.name}`,
      now,
    });
    if (room.same) return { kind: "same" as const, orderId: room.same.id, analyst: room.same.analyst ?? null, replaced: [] as string[] };
    const order = await tx.order.create({
      data: {
        positionId: position.id,
        userId: p.userId,
        environment: position.environment,
        symbol: T,
        side: MOVE,
        orderType: "MARKET",
        quantity: position.quantity,
        status: "AWAITING_APPROVAL",
        proposedAt: now,
        rationale: args.reason?.trim() || null,
        idempotencyKey: randomUUID(),
        intent: MOVE,
        thesisId: thesis.id,
        move: card as unknown as object,
        createdAt: now,
      },
      select: { id: true },
    });
    return { kind: "created" as const, orderId: order.id, analyst: null, replaced: room.replaced.map((o) => o.id) };
  });
  if (staged.kind === "same") return { kind: "same", orderId: staged.orderId, analyst: staged.analyst, ticker: T, note };
  return { kind: "created", orderId: staged.orderId, card, ticker: T, replaced: staged.replaced, note };
}

export interface MoveApprovalResult {
  ok: true;
  orderId: string;
  positionId: string;
  intent: typeof MOVE;
  toAnalyst: string;
  /** The new analyst's Writer run; null when it couldn't be sent (the move stands, and the stock's Activity says so). */
  writerRunId: string | null;
}

/**
 * Approve a move: the holding becomes the new analyst's, its triggers as they were, and the new analyst's Writer is
 * sent to file it under one of its playbooks. Refused when the holding is gone or the analyst no longer trades this book.
 */
export async function approveMove(orderId: string, actorUserId: string): Promise<MoveApprovalResult> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, status: true, intent: true, symbol: true, move: true, rationale: true, thesisId: true, positionId: true, position: { select: { id: true, status: true, accountId: true, userId: true, analystId: true, environment: true } } },
  });
  if (!order) throw new ProposalExecutionError("NOT_FOUND", `Order ${orderId} not found`);
  if (order.status !== "AWAITING_APPROVAL") throw new ProposalExecutionError("NOT_AWAITING", `Order ${orderId} is ${order.status}, not AWAITING_APPROVAL`);
  const card = moveOf(order.move);
  if (order.intent !== MOVE || !card) throw new ProposalExecutionError("UNKNOWN_INTENT", `Order ${orderId} is not a move`);
  if (order.position.status !== "OPEN") throw new ProposalExecutionError("POSITION_CLOSED", `${order.symbol} is no longer held, so there is nothing to move.`);
  const to = await prisma.agentConfig.findFirst({ where: { id: card.toAnalystId, accountId: order.position.accountId }, select: { id: true, name: true, tradingEnvironment: true } });
  if (!to || to.tradingEnvironment !== order.position.environment) {
    throw new ProposalExecutionError("WRONG_BOOK", `${card.toAnalyst} no longer trades the ${order.position.environment === "LIVE" ? "live" : "paper"} book, so ${order.symbol} can't move there.`);
  }
  const thesis = order.thesisId ? await prisma.thesis.findUnique({ where: { id: order.thesisId }, select: { id: true, status: true } }) : null;
  if (!thesis || thesis.status !== "HOLDING") throw new ProposalExecutionError("POSITION_CLOSED", `${order.symbol}'s thesis is no longer a holding, so there is nothing to move.`);

  const writer: WriterRunArgs = {
    userId: order.position.userId,
    accountId: order.position.accountId,
    analystId: to.id,
    environment: order.position.environment === "LIVE" ? "LIVE" : "PAPER",
    ticker: order.symbol,
    mode: "refresh",
    existingThesisId: thesis.id,
    reviewCadenceDays: null,
    reason: moveBrief(card, order.symbol, order.rationale),
    source: "USER",
    dispatchedBy: "move-approved",
  };
  const now = new Date();
  const run = await prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({ where: { id: order.id, status: "AWAITING_APPROVAL" }, data: { status: "APPROVED", alpacaConfirmedAt: now } });
    if (count === 0) throw new ProposalExecutionError("NOT_AWAITING", `Order ${orderId} was answered already`);
    await tx.position.update({ where: { id: order.position.id }, data: { analystId: to.id } });
    const made = await tx.researchRun.create({ data: writerRunRow(writer), select: { id: true } });
    // The thesis is the analyst's whose run it hangs from: from now on, the new analyst's.
    await tx.thesis.update({ where: { id: thesis.id }, data: { researchRunId: made.id } });
    await tx.positionEvent.create({ data: { positionId: order.position.id, eventType: "PRICE_CHECK", description: `Moved to ${to.name} on approval by user ${actorUserId}.`, priceAt: null } });
    return made;
  });

  let writerRunId: string | null = run.id;
  try {
    await requestWriterRun(run.id, writer);
  } catch (err) {
    writerRunId = null;
    console.error(`[approveMove] ${order.symbol}: the Writer didn't start:`, err instanceof Error ? err.message : err);
    await prisma.researchRun.update({ where: { id: run.id }, data: { status: "FAILED" } }).catch(() => null);
    await prisma.thesisUpdate.create({ data: { thesisId: thesis.id, type: "ACTED", summary: `${to.name}'s research on ${order.symbol} didn't start; send it from the stock` } }).catch(() => null);
  }
  return { ok: true, orderId: order.id, positionId: order.position.id, intent: MOVE, toAnalyst: to.name, writerRunId };
}
