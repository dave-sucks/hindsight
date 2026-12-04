/**
 * Use margin — the owner's account setting (`Account.useMargin`, Settings →
 * Approvals and safety), off by default. Off, every buy and add is paid from
 * the account's cash: one bigger than Alpaca's `cash` (not `buying_power`,
 * which counts margin) is refused, with the cash left in the reply. The same
 * check for every way a buy is made: an agent's place_trade and add, the
 * owner's chat, an Auto trigger, the Trade button, and the approval that
 * sends a waiting proposal (lib/proposals/execute.ts), since cash can be spent
 * while a proposal waits. On, nothing here checks; the broker's buying power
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

/** Why a buy costing `cost` can't be paid from `cash`, in numbers, or null. Pure. */
export function overCash(cost: number, cash: number | null): string | null {
  if (cash == null) return "Couldn't read the account's cash, and Use margin is off (the owner's setting), so the buy isn't sent. Try again.";
  if (cost <= cash) return null;
  return `The account has ${usd(cash)} in cash and this buy is ${usd(cost)}. Use margin is off (the owner's setting), so a buy is paid from cash only.`;
}

/** The check every buy and add runs: null when margin is on or the cash covers it. */
export async function cashProblem(p: { accountId: string; userId: string; environment: "PAPER" | "LIVE"; creds?: AlpacaCredentials; cost: number }): Promise<string | null> {
  if (await loadUseMargin(p.accountId)) return null;
  return overCash(p.cost, await readCash(p));
}
