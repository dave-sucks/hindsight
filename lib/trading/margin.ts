/**
 * Use margin — the owner's account setting (`Account.useMargin`, Settings →
 * Approvals and safety), off by default. Off, every buy and add is paid from
 * the account's cash: one bigger than Alpaca's `cash` (not `buying_power`,
 * which counts margin) is refused, with the cash left in the reply. The same
 * check for every way a buy is made: an agent's place_trade and add, the
 * owner's chat, an Auto trigger, the Trade button, and the approval that
 * sends a waiting proposal (lib/proposals/execute.ts), since cash can be spent
 * while a proposal waits. The buys Alpaca's cash hasn't paid for yet (waiting
 * for approval on other stocks, or sent and not filled) are counted against
 * the cash first: each passed alone, and together they can't all be paid. The
 * refusal says what can be done instead. A short is a sale, not a buy: it is
 * never checked here. On, nothing here checks; the broker's buying power
 * decides.
 */

import { prisma } from "@/lib/prisma";
import { getAccount, type AlpacaCredentials } from "@/lib/alpaca";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** The owner's setting. A read that fails is off: a buy is held to cash rather than borrowing. */
export async function loadUseMargin(accountId: string): Promise<boolean> {
  try {
    const a = await prisma.account.findUnique({ where: { id: accountId }, select: { useMargin: true } });
    return a?.useMargin === true;
  } catch {
    return false;
  }
}

/** Alpaca's `cash` for this book, or null when it can't be read. */
export async function readCash(p: { userId: string; environment: "PAPER" | "LIVE"; creds?: AlpacaCredentials }): Promise<number | null> {
  try {
    const creds = p.creds ?? (await resolveAlpacaCredentials(p.userId, p.environment)) ?? undefined;
    const cash = Number((await getAccount(creds)).cash);
    return Number.isFinite(cash) ? cash : null;
  } catch {
    return null;
  }
}

/** The buys not yet paid for: their count and cost. */
export type Waiting = { count: number; cost: number };

/**
 * The buys and adds Alpaca's `cash` hasn't paid for yet, in this book: those waiting for approval on other stocks,
 * and those sent and not yet filled (PENDING) on any stock, the part not filled. A waiting buy on the stock being
 * bought is left out: one trade per stock waits (lib/proposals/one-card.ts), and at approval the waiting one is the
 * buy being checked. Each costs its shares × the price proposed, or the position's cost. A sell (a short) spends no
 * cash and isn't counted.
 */
export async function waitingBuys(p: { userId: string; environment: "PAPER" | "LIVE"; symbol: string }): Promise<Waiting> {
  const rows = await prisma.order.findMany({
    where: {
      userId: p.userId,
      environment: p.environment,
      side: "BUY",
      intent: { in: ["OPEN", "ADD"] },
      OR: [{ status: "AWAITING_APPROVAL", NOT: { symbol: p.symbol.toUpperCase() } }, { status: "PENDING" }],
    },
    select: { quantity: true, filledQty: true, proposedPrice: true, position: { select: { avgCost: true } } },
  });
  const cost = rows.reduce((sum, r) => sum + Math.max(0, r.quantity - (r.filledQty ?? 0)) * (r.proposedPrice ?? Number(r.position?.avgCost ?? 0)), 0);
  return { count: rows.length, cost: Math.round(cost * 100) / 100 };
}

/**
 * Why a buy costing `cost` can't be paid from `cash`, less the buys not yet paid for, in numbers, with what can be
 * done instead, or null. `canHalve`: the buy was full size and may be proposed at half. Pure.
 */
export function overCash(cost: number, cash: number | null, waiting: Waiting = { count: 0, cost: 0 }, opts: { canHalve?: boolean } = {}): string | null {
  if (cash == null) return "Couldn't read the account's cash, and Use margin is off (the owner's setting), so the buy isn't sent. Try again.";
  const left = cash - waiting.cost;
  if (cost <= left) return null;
  const held =
    waiting.count > 0
      ? `; ${usd(waiting.cost)} of it is held for ${waiting.count === 1 ? "a buy" : `${waiting.count} buys`} waiting for approval or not yet filled, which leaves ${usd(left)},`
      : "";
  const next =
    opts.canHalve && cost / 2 <= left
      ? `Half (${usd(cost / 2)}) fits: propose it at half, or wait for cash.`
      : "Wait for cash: a sale, or a waiting buy withdrawn or declined.";
  return `The account has ${usd(cash)} in cash${held} and this buy is ${usd(cost)}. Use margin is off (the owner's setting), so a buy is paid from cash only. ${next} Or the owner turns Use margin on (Settings → Trade approvals).`;
}

/**
 * The check every buy and add runs: null when margin is on, when the order is a sell (a short spends no cash; Alpaca
 * sells short only on a margin account, by its own rules), or when the cash, less the buys not yet paid for, covers it.
 */
export async function cashProblem(p: {
  accountId: string;
  userId: string;
  environment: "PAPER" | "LIVE";
  creds?: AlpacaCredentials;
  symbol: string;
  side: "BUY" | "SELL";
  cost: number;
  canHalve?: boolean;
}): Promise<string | null> {
  if (p.side === "SELL") return null;
  if (await loadUseMargin(p.accountId)) return null;
  const [cash, waiting] = await Promise.all([readCash(p), waitingBuys(p)]);
  return overCash(p.cost, cash, waiting, { canHalve: p.canHalve });
}

/** What a short's reply says about cash: a fact, since Use margin checks buys only. */
export const SHORT_CASH_LINE = "A short is a sale, not a buy: it spends no cash, so Use margin (the owner's setting) doesn't check it. Alpaca sells short only on a margin account, by its own rules.";
