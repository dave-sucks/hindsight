/**
 * The order an agent's or a trigger's trade starts as (expert review 1.13-5): a buy or an add is a Day limit at
 * `price` plus the owner's chase (`Account.buyChasePct`), a sale or a trim a market order for the day
 * (lib/trading/order-terms.ts). `price` is the one it fired at, or the live price code read; never an agent's number.
 * `place_trade` and `add` write it on the order and send it as is, or keep it on the card for the owner's ticket.
 */

import { prisma } from "@/lib/prisma";
import { BUY_CHASE_PCT_DEFAULT, fillInTerms, type OrderTerms } from "@/lib/trading/order-terms";

export async function fillInFor(accountId: string, o: { side: string; intent: string; price: number | null | undefined }): Promise<OrderTerms> {
  const account = await prisma.account.findUnique({ where: { id: accountId }, select: { buyChasePct: true } });
  return fillInTerms({ ...o, chasePct: typeof account?.buyChasePct === "number" ? account.buyChasePct : BUY_CHASE_PCT_DEFAULT });
}
