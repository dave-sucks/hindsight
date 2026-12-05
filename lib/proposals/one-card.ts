/**
 * One trade per stock waits for the owner (the owner's rule, 2026-12-01). A move to
 * another analyst is a card too (g-who-moves), and the rule is the same for it.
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
 * The stock is the ticker on the book (LIVE or PAPER), whichever analyst's
 * watch or holding a card belongs to: two analysts may watch one stock, and
 * one card waits for it (CRWD, 2026-12-03: Secular Compounder's buy and PEAD
 * Specialist's buy both waited, because each looked only at its own watch).
 * A caller passes `stock`. When another analyst's card waits on it, that card
 * stays and this trade makes none, whatever its kind: one analyst's trade
 * never takes down another's card. The card names its analyst, so the
 * second one's tool reply says whose trade already waits (`alreadyWaits`).
 *
 * A move (lib/proposals/move.ts) never replaces a trade: it is staged only when no card
 * waits on the stock. A trade on the same holding replaces a waiting move, like any newer
 * card; a move on another holding blocks no other card.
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
/** The same when the Portfolio Manager, which looks across every analyst's stocks, withdrew it (change 5.7-7). */
export const WITHDRAWN_BY_MANAGER = "the Portfolio Manager withdrew it";
/** Every reason withdraw_trade writes: who took the card back. */
export const WITHDRAWN_BY_RUN: readonly string[] = [WITHDRAWN_BY_ANALYST, WITHDRAWN_BY_MANAGER];

/** The kind of card an order is: a buy, an add, a trim, a sale, or a move to another analyst (lib/proposals/move.ts). */
export type TradeKind = "OPEN" | "ADD" | "PARTIAL_CLOSE" | "CLOSE" | "MOVE";

const NOUN: Readonly<Record<TradeKind, string>> = { OPEN: "buy", ADD: "add", PARTIAL_CLOSE: "trim", CLOSE: "sale", MOVE: "move" };

/** The card in words: "a sale of 31 shares", "an add of 1 share", "a move of 22 shares". */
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
  /** The analyst whose card it is, when known. */
  analyst?: string | null;
}

/** A stock on the book: the ticker, its owner and LIVE or PAPER. */
export interface StockOnBook {
  symbol: string;
  userId: string;
  environment: string;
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
    /** The stock itself, so another analyst's card on it is found too. */
    stock?: StockOnBook | null;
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
    ...(args.stock?.symbol ? [{ symbol: args.stock.symbol, userId: args.stock.userId, environment: args.stock.environment }] : []),
  ];
  if (onStock.length === 0) return { same: null, replaced: [] };
  const rows = await tx.order.findMany({
    where: {
      status: "AWAITING_APPROVAL",
      OR: onStock,
      AND: [notExpired(now)],
      ...(args.exceptOrderId ? { id: { not: args.exceptOrderId } } : {}),
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, intent: true, quantity: true, positionId: true, thesisId: true, createdAt: true, expiresAt: true, rationale: true, idempotencyKey: true, triggerIds: true, position: { select: { analyst: { select: { name: true } } } } },
  });
  const all = rows.map(({ position, thesisId, ...o }) => ({ order: { ...o, analyst: position?.analyst?.name ?? null } as WaitingOrder, thesisId }));
  // A card found only by the stock is on another watch or holding: another analyst's.
  const elsewhere = (r: (typeof all)[number]) =>
    !!args.stock && r.thesisId !== undefined && r.thesisId !== args.thesisId && r.order.positionId !== args.positionId;
  // Another analyst's card on the stock waits: it stays as it is and this trade makes none,
  // whatever its kind. A card is never taken down by another analyst's trade. A move on
  // another holding blocks nothing (it isn't a trade on this one) and is left as it is.
  const other = all.find((r) => elsewhere(r) && r.order.intent !== "MOVE");
  if (other) return { same: other.order, replaced: [] };
  const waiting: WaitingOrder[] = all.filter((r) => !elsewhere(r)).map((r) => r.order);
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
 * that had waited since Nov 13). The run's event keeps its type; its title says the card waits. It names the analyst
 * whose card it is, which may be another analyst watching the same stock.
 */
export function alreadyWaits(intent: string | null | undefined, quantity: number, ticker: string, analyst?: string | null) {
  const noun = NOUN[(intent ?? "OPEN") as TradeKind] ?? "trade";
  const a = noun === "add" ? "an" : "a";
  const whose = analyst ? `, ${analyst}'s card,` : "";
  const message = `${capital(tradeWords(intent, quantity))} of $${ticker}${whose} already waits for the owner. It stays as it is: no second card is made.`;
  return {
    title: `${capital(a)} ${noun} of ${ticker} already waits`,
    summary: `$${ticker}: ${a} ${noun} already waits for the owner`,
    message,
    tickers: [{ ticker, tag: "Waiting", summary: message, actionIcon: "hold" as const }],
  };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
