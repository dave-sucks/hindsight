/**
 * One trade per stock waits for the owner (the owner's rule, 2026-12-01).
 *
 * Every path that stages a proposal calls `makeRoomFor` inside the
 * transaction that creates it, whoever is proposing: a run's sale, trim, add
 * or buy, an Auto trigger's trade, the Portfolio Manager's. A waiting
 * proposal of the same kind (a sale while a sale waits) stays, and the
 * caller makes no second one. A waiting proposal of another kind is
 * withdrawn, and its reason names what replaced it ("replaced by a trim of
 * 10 shares"), so the stock's Activity shows the old card coming down next
 * to the new one.
 *
 * Before it, each kind had its own answer: a second sale was refused, a
 * second buy was refused, a trim or an add could wait beside a sale, and an
 * accepted sale swept the rest away afterwards.
 */
import type { prisma } from "@/lib/prisma";
import { notExpired } from "@/lib/proposals/position-lock";

type TransactionClient = Omit<typeof prisma, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">;

/** The words a card's Activity shows after "Withdrawn" when its analyst withdrew it (withdraw_trade). */
export const WITHDRAWN_BY_ANALYST = "its analyst withdrew it";

/** The kind of trade an order is: a buy, an add, a trim or a sale. */
export type TradeKind = "OPEN" | "ADD" | "PARTIAL_CLOSE" | "CLOSE";

const NOUN: Readonly<Record<TradeKind, string>> = { OPEN: "buy", ADD: "add", PARTIAL_CLOSE: "trim", CLOSE: "sale" };

/** The trade in words: "a sale of 31 shares", "an add of 1 share". */
export function tradeWords(intent: string | null | undefined, quantity: number): string {
  const noun = NOUN[(intent ?? "OPEN") as TradeKind] ?? "trade";
  const shares = `${quantity} share${quantity === 1 ? "" : "s"}`;
  return `${noun === "add" ? "an" : "a"} ${noun} of ${shares}`;
}

/** An order that waits for the owner on the stock. */
export interface WaitingOrder {
  id: string;
  intent: string | null;
  quantity: number;
  positionId: string;
  createdAt: Date;
  expiresAt: Date | null;
  rationale: string | null;
  idempotencyKey: string | null;
  /** The triggers whose fire made it; empty when nothing fired. */
  triggerIds: string[];
}

/**
 * Make room for a new proposal on a stock: the one of the same kind that
 * already waits (the caller keeps it and makes none), and the others
 * withdrawn as replaced by the new trade. Call it inside the transaction
 * that creates the new order, after the position row is locked where there
 * is one. `exceptOrderId` is the new order when it was created first.
 */
export async function makeRoomFor(
  tx: TransactionClient,
  args: {
    thesisId: string | null;
    positionId: string | null;
    intent: TradeKind;
    /** What replaces the others, in words (`tradeWords`). */
    replacement: string;
    /** The triggers the new trade answers: a card of the same kind that stays takes them on, and waits while any of them holds. */
    triggerIds?: readonly string[];
    exceptOrderId?: string;
    now?: Date;
  },
): Promise<{ same: WaitingOrder | null; replaced: WaitingOrder[] }> {
  const now = args.now ?? new Date();
  const onStock = [
    ...(args.thesisId ? [{ thesisId: args.thesisId }] : []),
    ...(args.positionId ? [{ positionId: args.positionId }] : []),
  ];
  if (onStock.length === 0) return { same: null, replaced: [] };
  const waiting: WaitingOrder[] = await tx.order.findMany({
    where: {
      status: "AWAITING_APPROVAL",
      OR: onStock,
      AND: [notExpired(now)],
      ...(args.exceptOrderId ? { id: { not: args.exceptOrderId } } : {}),
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, intent: true, quantity: true, positionId: true, createdAt: true, expiresAt: true, rationale: true, idempotencyKey: true, triggerIds: true },
  });
  const found = waiting.find((o) => (o.intent ?? "OPEN") === args.intent) ?? null;
  // The card that stays answers the new trade's triggers too (PLTR 2026-10-28: the trail fired beside the floor's card),
  // so it stays open while any of them holds (trigger-proposals.ts), with no clock.
  const adds = (args.triggerIds ?? []).filter((id) => !(found?.triggerIds ?? []).includes(id));
  if (found && adds.length) {
    await tx.order.update({ where: { id: found.id }, data: { triggerIds: [...(found.triggerIds ?? []), ...adds], expiresAt: null } });
  }
  const same: WaitingOrder | null = found ? { ...found, ...(adds.length ? { triggerIds: [...(found.triggerIds ?? []), ...adds], expiresAt: null } : {}) } : null;
  const replaced = waiting.filter((o) => o !== found);
  for (const o of replaced) {
    const { count } = await tx.order.updateMany({
      where: { id: o.id, status: "AWAITING_APPROVAL" },
      data: { status: "WITHDRAWN", withdrawnReason: `replaced by ${args.replacement}` },
    });
    // A proposed buy staged a position that was never held; it goes with its card.
    if (count > 0 && (o.intent ?? "OPEN") === "OPEN") {
      await tx.position.updateMany({ where: { id: o.positionId, status: "PENDING_APPROVAL" }, data: { status: "CANCELLED", closedAt: now, closeReason: "MANUAL" } });
    }
  }
  return { same, replaced };
}

/**
 * A trade tool's answer when the same kind of trade already waits: no card was made, so nothing
 * says "proposed" (NVDA, 2026-12-02: a trigger run's sale read "Close proposed" beside the card
 * that had waited since Nov 13). The run's event keeps its type, so it still credits the run's
 * action (lib/agent/summary-action-check.ts); its title says the card waits.
 */
export function alreadyWaits(intent: TradeKind, quantity: number, ticker: string) {
  const noun = NOUN[intent];
  const a = noun === "add" ? "an" : "a";
  const message = `${capital(tradeWords(intent, quantity))} of $${ticker} already waits for the owner. It stays as it is: no second card is made.`;
  return {
    title: `${capital(a)} ${noun} of ${ticker} already waits`,
    summary: `$${ticker}: ${a} ${noun} already waits for the owner`,
    message,
    tickers: [{ ticker, tag: "Waiting", summary: message, actionIcon: "hold" as const }],
  };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
