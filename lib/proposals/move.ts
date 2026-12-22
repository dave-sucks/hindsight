/**
 * A move to another analyst (g-who-moves, the owner's yes on Dec 3): the one
 * proposal that isn't a trade. Which playbook fits a stock is the Writer's
 * judgment and switches on its own; which analyst holds it decides who sells
 * it and how big it may get, which are the owner's settings, so a move waits
 * for the owner.
 *
 * An agent that reviews a stock we hold proposes it (propose_move). It is an
 * Order like every proposal (intent and side "MOVE", the holding's shares,
 * `move` naming the analyst it goes to), shown and answered where every card
 * is, and rejected the same way (rejectProposal). One card waits per stock,
 * and a move never takes a trade's place: while a sale, a trim, an add or a
 * buy waits on the stock, no move is staged and the reply says what waits
 * (review of #1246: a move had withdrawn MU's waiting sale). A trade proposed
 * later on the same holding replaces a waiting move, as any newer card does
 * (one-card.ts); a move never blocks another holding's or watch's card.
 *
 * Approving it (approveMove, from approveProposal) sends nothing to the
 * broker. In one transaction it:
 *   - moves the position to the new analyst, so its sizing and limits count it;
 *   - retires the new analyst's watch on the stock, if it had one, as replaced
 *     by the holding, and withdraws that watch's waiting card;
 *   - makes the new analyst's Writer run and points the thesis at it, so the
 *     stock is that analyst's from now on: its Triggers-tab rules and the
 *     account's apply, and the old analyst's stop applying;
 *   - keeps every trigger on the stock as it is, the owner's stop included;
 *   - and the order itself is the stock's Activity line: "Moved MU to Tech
 *     Leaders on your approval" (proposalSteps, lib/thesis/activity-feed.ts).
 * Then the Writer (the Holding refresh) researches it for the new analyst and
 * files it under one of that analyst's playbooks, or says none fits (its save
 * switches the holding's lines, update_thesis).
 *
 * Refused, at staging and again at approval, for what is impossible: a stock
 * no longer held, an analyst not on the book, the analyst it is already with,
 * or one that already holds the stock (an analyst holds a stock once); and for
 * an analyst the owner has switched off (paused or retired): it runs nothing,
 * so it takes no new stock (newStockStop, dispatch-thesis-research.ts). The
 * approval also waits while a research run on the stock is under way, so the
 * old analyst's run can't save after the move.
 */
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getSetup, isNamedSetup } from "@/lib/agent/knowledge/setups";
import { MOVE, moveBrief, moveOf, type MoveCard } from "@/lib/proposals/move-card";
import { tradeWords } from "@/lib/proposals/one-card";
import { notExpired } from "@/lib/proposals/position-lock";
import { cardEndsAt } from "@/lib/proposals/card-life";
import { cardWaitDays } from "@/lib/proposals/maybe-await-approval";
import { findInFlightWriter, requestWriterRun, writerRunRow, type WriterRunArgs } from "@/lib/agent/thesis-writer-dispatch";
import { ProposalExecutionError } from "@/lib/proposals/execute";
import { writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { endCard } from "@/lib/proposals/card-end";

export { MOVE, moveOf, moveWords, moveBrief, type MoveCard } from "@/lib/proposals/move-card";

/** Who may propose: the run's user and book, and its analyst when it has one. */
export interface MoveProposer {
  userId: string;
  accountId: string;
  analystId?: string | null;
  /** The run's book. A run that names none looks in both. */
  runEnvironment?: "PAPER" | "LIVE" | null;
  runId?: string | null;
}

export type StageMoveResult =
  | { kind: "created"; orderId: string; card: MoveCard; ticker: string }
  | { kind: "same"; orderId: string; analyst: string | null; ticker: string }
  | { kind: "refused"; message: string };

type Db = Pick<typeof prisma, "position" | "thesis">;

/** What the analyst a stock would move to already has of it: a holding (the move is impossible) or a watch (it is retired on approval). */
async function stakeOf(db: Db, a: { accountId: string; analystId: string; ticker: string; environment: string }): Promise<{ holds: boolean; watchId: string | null }> {
  const [position, theses] = await Promise.all([
    db.position.findFirst({ where: { analystId: a.analystId, symbol: a.ticker, environment: a.environment, status: { in: ["OPEN", "PENDING_APPROVAL"] } }, select: { id: true } }),
    db.thesis.findMany({ where: { accountId: a.accountId, ticker: a.ticker, status: { in: ["HOLDING", "WATCHING"] }, researchRun: { agentConfigId: a.analystId } }, select: { id: true, status: true } }),
  ]);
  return { holds: !!position || theses.some((t) => t.status === "HOLDING"), watchId: theses.find((t) => t.status === "WATCHING")?.id ?? null };
}

const switchedOffWords = (analyst: string) => `${analyst} is switched off by the owner, so it takes no new stock.`;

const heldThereWords = (ticker: string, analyst: string) =>
  `${analyst} already holds $${ticker}, and an analyst holds a stock once, so this holding can't move there. Say in your note which of the two should keep it.`;

/**
 * Stage a move of a stock we hold to another analyst, as a card for the owner. Refused only for what is impossible
 * (see the file's header) and while another card waits on the stock, which the reply names. A playbook that isn't one
 * of the new analyst's is left off the card, and the reply says so.
 */
export async function stageMove(p: MoveProposer, args: { ticker: string; toAnalyst: string; setupId?: string | null; reason?: string | null }): Promise<StageMoveResult & { note?: string }> {
  const T = args.ticker.toUpperCase().trim();
  const held = await prisma.position.findMany({
    where: { userId: p.userId, accountId: p.accountId, symbol: T, status: "OPEN", ...(p.runEnvironment ? { environment: p.runEnvironment } : {}), ...(p.analystId ? { analystId: p.analystId } : {}) },
    select: { id: true, quantity: true, analystId: true, environment: true, userId: true, analyst: { select: { name: true } } },
  });
  if (held.length === 0) {
    return { kind: "refused", message: `$${T} isn't a stock ${p.analystId ? "this analyst holds" : "we hold"}: only a holding can be proposed for a move. A watch is handed over: send it to that analyst's Writer by its name (dispatch_thesis_research), then stop watching it (stop_watching), saying whose trade it is.` };
  }
  if (held.length > 1) {
    return { kind: "refused", message: `$${T} is held by ${held.map((h) => `${h.analyst?.name ?? h.analystId} (${h.environment === "LIVE" ? "live" : "paper"})`).join(" and ")}: propose the move from the run of the one whose holding it is.` };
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
    select: { id: true, name: true, setupIds: true, enabled: true },
  });
  const asked = args.toAnalyst.trim().toLowerCase();
  const to = analysts.find((a) => a.id.toLowerCase() === asked || a.name.toLowerCase() === asked);
  const others = analysts.filter((a) => a.id !== position.analystId && a.enabled);
  if (!to || to.id === position.analystId || !to.enabled) {
    const why = !to ? `No analyst named "${args.toAnalyst}" trades this book.` : to.id === position.analystId ? `$${T} is already with ${to.name}.` : switchedOffWords(to.name);
    return { kind: "refused", message: `${why} The analysts it can move to: ${others.map((a) => a.name).join(", ") || "none"}.` };
  }
  const stake = await stakeOf(prisma, { accountId: p.accountId, analystId: to.id, ticker: T, environment: position.environment });
  if (stake.holds) return { kind: "refused", message: heldThereWords(T, to.name) };

  // The playbook is a suggestion for the new analyst's Writer, which picks among its own.
  const theirs = to.setupIds.filter(isNamedSetup);
  const named = isNamedSetup(args.setupId) ? args.setupId : null;
  const setupId = named && theirs.includes(named) ? named : null;
  const notes = [
    named && !setupId
      ? `${getSetup(named)?.words.name ?? named} isn't a playbook ${to.name} trades (it trades ${theirs.map((id) => getSetup(id)?.words.name ?? id).join(", ") || "none"}), so the proposal names none, and the Writer picks one for ${to.name}.`
      : null,
    stake.watchId ? `${to.name} watches $${T}: once the move is approved, that watch is retired, replaced by the holding.` : null,
  ].filter(Boolean);
  const note = notes.length ? notes.join(" ") : undefined;
  const card: MoveCard = { toAnalystId: to.id, toAnalyst: to.name, fromAnalyst: position.analyst?.name ?? null, setupId };
  const now = new Date();
  const endsAt = cardEndsAt(now, await cardWaitDays(p.accountId));

  const staged = await prisma.$transaction(async (tx) => {
    // One proposal waits per stock, and a move never takes a trade's place.
    const waiting = await tx.order.findMany({
      where: {
        status: "AWAITING_APPROVAL",
        OR: [{ thesisId: thesis.id }, { positionId: position.id }, { symbol: T, userId: position.userId, environment: position.environment }],
        AND: [notExpired(now)],
      },
      orderBy: { createdAt: "asc" },
      select: { id: true, intent: true, quantity: true, position: { select: { analyst: { select: { name: true } } } } },
    });
    const move = waiting.find((o) => o.intent === MOVE);
    if (move) return { kind: "same" as const, orderId: move.id, analyst: move.position?.analyst?.name ?? null };
    const trade = waiting[0];
    if (trade) {
      const whose = trade.position?.analyst?.name ? `, ${trade.position.analyst.name}'s proposal,` : "";
      const words = tradeWords(trade.intent, trade.quantity);
      return {
        kind: "refused" as const,
        message: `${words.charAt(0).toUpperCase()}${words.slice(1)} of $${T}${whose} waits for the owner, and a move doesn't take a trade's place. No move proposed: once that trade is answered or withdrawn, propose the move again.`,
      };
    }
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
        // A move waits like any card: the owner's number of trading days (card-life.ts).
        expiresAt: endsAt,
        rationale: args.reason?.trim() || null,
        idempotencyKey: randomUUID(),
        intent: MOVE,
        thesisId: thesis.id,
        runId: p.runId ?? null,
        move: card as unknown as object,
        createdAt: now,
      },
      select: { id: true },
    });
    return { kind: "created" as const, orderId: order.id };
  });
  if (staged.kind === "refused") return staged;
  if (staged.kind === "same") return { kind: "same", orderId: staged.orderId, analyst: staged.analyst, ticker: T, note };
  return { kind: "created", orderId: staged.orderId, card, ticker: T, note };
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
 * sent to file it under one of its playbooks. Refused for what is impossible (see the file's header), and while a
 * research run on the stock is under way.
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
  const to = await prisma.agentConfig.findFirst({ where: { id: card.toAnalystId, accountId: order.position.accountId }, select: { id: true, name: true, tradingEnvironment: true, enabled: true } });
  if (!to || to.tradingEnvironment !== order.position.environment) {
    throw new ProposalExecutionError("WRONG_BOOK", `${card.toAnalyst} no longer trades the ${order.position.environment === "LIVE" ? "live" : "paper"} book, so ${order.symbol} can't move there.`);
  }
  if (!to.enabled) throw new ProposalExecutionError("ANALYST_OFF", `${switchedOffWords(to.name)} ${order.symbol} stays where it is.`);
  const thesis = order.thesisId ? await prisma.thesis.findUnique({ where: { id: order.thesisId }, select: { id: true, status: true } }) : null;
  if (!thesis || thesis.status !== "HOLDING") throw new ProposalExecutionError("POSITION_CLOSED", `${order.symbol}'s thesis is no longer a holding, so there is nothing to move.`);
  const stake = await stakeOf(prisma, { accountId: order.position.accountId, analystId: to.id, ticker: order.symbol, environment: order.position.environment });
  if (stake.holds) throw new ProposalExecutionError("ALREADY_HELD", heldThereWords(order.symbol, to.name));
  // A research run on the stock that saves after the move would write the old analyst's view on the new analyst's holding.
  const writing = await findInFlightWriter(order.position.accountId, order.symbol);
  if (writing) throw new ProposalExecutionError("RESEARCH_RUNNING", `Research on ${order.symbol} is under way. Accept the move once it finishes, in a few minutes.`, true);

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
    const answered = await endCard(tx, { id: order.id, positionId: order.position.id, intent: order.intent }, { status: "APPROVED" }, now);
    if (!answered.ended) throw new ProposalExecutionError("NOT_AWAITING", `Order ${orderId} was answered already`);
    await tx.position.update({ where: { id: order.position.id }, data: { analystId: to.id } });
    if (stake.watchId) await retireWatch(tx, stake.watchId, { ticker: order.symbol, from: card.fromAnalyst, now });
    const made = await tx.researchRun.create({ data: writerRunRow(writer), select: { id: true } });
    // The thesis is the analyst's whose run it hangs from: from now on, the new analyst's.
    await tx.thesis.update({ where: { id: thesis.id }, data: { researchRunId: made.id } });
    await tx.positionEvent.create({ data: { positionId: order.position.id, eventType: "MOVED", description: `Moved to ${to.name} on approval by user ${actorUserId}.`, priceAt: null } });
    return made;
  });

  let writerRunId: string | null = run.id;
  try {
    await requestWriterRun(run.id, writer);
  } catch (err) {
    writerRunId = null;
    console.error(`[approveMove] ${order.symbol}: the Writer didn't start:`, err instanceof Error ? err.message : err);
    await prisma.researchRun.update({ where: { id: run.id }, data: { status: "FAILED" } }).catch(() => null);
    await writeThesisUpdate({ thesisId: thesis.id, type: "ACTED", summary: `${to.name}'s research on ${order.symbol} didn't start; send it from the stock`, positionAtTime: null }, prisma).catch(() => null);
  }
  return { ok: true, orderId: order.id, positionId: order.position.id, intent: MOVE, toAnalyst: to.name, writerRunId };
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * The new analyst's watch on a stock moved to it: retired, replaced by the holding, so no watch can propose a buy
 * beside it. Its waiting card is withdrawn with it, and a staged buy's position goes with its card.
 */
async function retireWatch(tx: Tx, watchId: string, w: { ticker: string; from: string | null; now: Date }): Promise<void> {
  const cards = await tx.order.findMany({ where: { thesisId: watchId, status: "AWAITING_APPROVAL" }, select: { id: true, positionId: true, intent: true } });
  for (const c of cards) {
    await endCard(tx, c, { status: "WITHDRAWN", withdrawnReason: `the stock moved here from ${w.from ?? "another analyst"}` }, w.now);
  }
  await tx.thesis.update({ where: { id: watchId }, data: { status: "RETIRED", retiredReason: "REPLACED" } });
  await writeThesisUpdate(
    {
      thesisId: watchId,
      type: "SUPERSEDED",
      summary: `Watch ended: ${w.ticker} moved here from ${w.from ?? "another analyst"} as a holding`,
      fieldChanges: { status: { from: "WATCHING", to: "RETIRED" }, retiredReason: { from: null, to: "REPLACED" } },
      positionAtTime: null,
    },
    tx,
  );
}
