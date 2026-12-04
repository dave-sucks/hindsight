/**
 * Use margin — the owner's account setting (`Account.useMargin`, Settings →
 * Approvals and safety), off by default. Off, every buy and add is paid from
 * the account's cash: one bigger than Alpaca's `cash` (not `buying_power`,
 * which counts margin) is refused, with the cash left in the reply. The same
 * check for every way a buy is made: an agent's place_trade and add, the
 * owner's chat, an Auto trigger, the Trade button, and the approval that
 * sends a waiting proposal (lib/proposals/execute.ts), since cash can be spent
 * while a proposal waits. The buys waiting for the owner's approval on other
 * stocks are counted against the cash first: each passed when it was proposed,
 * and together they can't all be paid. On, nothing here checks; the broker's
 * buying power decides.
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

/** The buys waiting for the owner, on stocks other than `symbol`: their count and cost (shares × the price proposed, or the position's cost). */
export type Waiting = { count: number; cost: number };

/**
 * The buys and adds waiting for approval in this book, on other stocks. The stock being bought is left out: one
 * trade per stock waits (lib/proposals/one-card.ts), and at approval the waiting one is the buy being checked.
 */
export async function waitingBuys(p: { userId: string; environment: "PAPER" | "LIVE"; symbol: string }): Promise<Waiting> {
  const rows = await prisma.order.findMany({
    where: { userId: p.userId, environment: p.environment, status: "AWAITING_APPROVAL", intent: { in: ["OPEN", "ADD"] }, NOT: { symbol: p.symbol.toUpperCase() } },
    select: { quantity: true, proposedPrice: true, position: { select: { avgCost: true } } },
  });
  const cost = rows.reduce((sum, r) => sum + r.quantity * (r.proposedPrice ?? Number(r.position.avgCost)), 0);
  return { count: rows.length, cost: Math.round(cost * 100) / 100 };
}

/** Why a buy costing `cost` can't be paid from `cash`, less the buys waiting for approval, in numbers, or null. Pure. */
export function overCash(cost: number, cash: number | null, waiting: Waiting = { count: 0, cost: 0 }): string | null {
  if (cash == null) return "Couldn't read the account's cash, and Use margin is off (the owner's setting), so the buy isn't sent. Try again.";
  if (cost <= cash - waiting.cost) return null;
  const held =
    waiting.count > 0
      ? `, ${usd(waiting.cost)} of it for the ${waiting.count === 1 ? "buy" : `${waiting.count} buys`} waiting for approval (${usd(cash - waiting.cost)} left),`
      : "";
  return `The account has ${usd(cash)} in cash${held} and this buy is ${usd(cost)}. Use margin is off (the owner's setting), so a buy is paid from cash only.`;
}

/** The check every buy and add runs: null when margin is on or the cash, less the buys waiting on other stocks, covers it. */
export async function cashProblem(p: { accountId: string; userId: string; environment: "PAPER" | "LIVE"; creds?: AlpacaCredentials; symbol: string; cost: number }): Promise<string | null> {
  if (await loadUseMargin(p.accountId)) return null;
  const [cash, waiting] = await Promise.all([readCash(p), waitingBuys(p)]);
  return overCash(p.cost, cash, waiting);
}
