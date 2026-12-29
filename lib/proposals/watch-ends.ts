/**
 * A watch that ends takes its buys with it: nothing is left to buy on.
 *
 * A watch ends by five doors, each retiring the thesis: a Stop watching line
 * fires (lib/agent/triggers/stop-watching.ts), an analyst stops watching (the
 * stop_watching tool), an analyst passes on a stock it watches (record_thesis's
 * PASS), you remove the stock from the watchlist (removeWatchlistItem), or you
 * retire its analyst (retireAnalyst). Each does the same three things here:
 *
 *   - before the watch ends, a buy working at the broker (approved, not filled)
 *     is cancelled there (`cancelWorkingBuys`). A buy that filled first makes
 *     the stock a holding, so the watch stays: the order sync records the fill
 *     and moves the stock onto Holding with its floor. Until 2026-12-06 nothing
 *     cancelled it, and a fill after the watch ended left shares with no
 *     thesis and no floor (the fill moves only a stock still watched onto
 *     Holding, armHeldLadderOnFill).
 *   - in the write that ends the watch (`endTheWatchsBuys`), a buy waiting for
 *     your approval is withdrawn and its staged position cancelled, and the
 *     watch's buys are read once more: one approved or filled since the cancel
 *     rolls the write back (`WatchKept`), so no buy is ever left on an ended watch.
 *   - an approval reads the watch under the same lock (`watchEndedForBuy`): a
 *     card on a watch that has ended is withdrawn, never sent.
 *
 * A watch's buys are found the way a fill finds its watch: its analyst's
 * orders on the ticker, plus any order that names the thesis (a direction
 * flip mints a new thesis id; the orders keep the old one).
 *
 * An app the owner connected (ChatGPT, Claude) changes no trade: from one, a watch with a buy waiting or
 * working is kept, and both steps here refuse before anything is written. The buy is his to answer first. Nor may
 * one add or change the watch's Stop watching line meanwhile, or move the event date one counts from: the line
 * would end the buy when it fires (update-thesis.ts).
 *
 * Nothing here sells: a holding's shares are sold only by a sale.
 */
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { endCard } from "@/lib/proposals/card-end";
import { cancelPosition } from "@/lib/actions/closeTrade.actions";
import { writeThesisUpdate, type WriteThesisUpdateInput } from "@/lib/agent/thesis-updates";

type TransactionClient = Omit<typeof prisma, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">;

/** Why a watch's buys went, in a few words: on the cancelled position, and after "Withdrawn:" on a waiting card. */
export const ANALYST_STOPPED_WATCHING = "its analyst stopped watching the stock";
export const ANALYST_PASSED = "its analyst passed on the stock";
export const YOU_REMOVED_THE_WATCH = "you stopped watching the stock";
export const THE_ANALYST_WAS_RETIRED = "its analyst was retired";
export const THE_WATCH_ENDED = "the watch ended before it was approved";

/** The write that ends a watch found a buy approved or filled since its cancel: the write rolls back, and this says why. */
export class WatchKept extends Error {}

const KEPT_FILLED = (t: string) =>
  `${t}'s buy filled before it could be cancelled: the shares are bought, so ${t} is a holding, not a watch. The order sync records the fill within 5 minutes.`;
const KEPT_UNCONFIRMED = (t: string) =>
  `${t}'s buy is working at the broker and the cancel could not be confirmed, so the watch stays. The order sync settles it within 5 minutes.`;
const KEPT_APPROVED = (t: string) => `${t}'s buy was approved as the watch was ending, so the watch stays. Stop watching it again to cancel the buy.`;

const KEPT_WAITING_FOR_HIM = (t: string) =>
  `Nothing changed: ${t} has a buy waiting for the owner's answer, and only the owner can take it back. They approve or decline it in Hindsight; if they decline it, make this call again.`;
const KEPT_WORKING_FOR_HIM = (t: string) =>
  `Nothing changed: ${t} has a buy the owner approved that hasn't filled, and only the owner can cancel it, in Hindsight. If they do, make this call again; if it fills, ${t} is a holding.`;

/** The watch's buys, as a fill finds its watch (by analyst and ticker), and any order naming the thesis. */
async function itsBuys(db: TransactionClient, thesisId: string) {
  const w = await db.thesis.findUnique({ where: { id: thesisId }, select: { ticker: true, researchRun: { select: { agentConfigId: true } } } });
  const analystId = w?.researchRun?.agentConfigId ?? null;
  const mine = [{ thesisId }, ...(w && analystId ? [{ symbol: w.ticker, position: { analystId } }] : [])];
  return { ticker: w?.ticker ?? "The stock", where: { intent: "OPEN", OR: mine } };
}

/** Why an app can't end this watch now, in words: a buy on it waits for the owner, or he approved one that hasn't filled. Null when none does. */
export async function whyAnAppWaits(ticker: string, buys: Prisma.OrderWhereInput): Promise<string | null> {
  const his = await prisma.order.findFirst({
    where: { AND: [buys, { OR: [{ status: "AWAITING_APPROVAL" }, { status: "PENDING", position: { status: "OPEN" } }] }] },
    select: { status: true },
  });
  return !his ? null : his.status === "PENDING" ? KEPT_WORKING_FOR_HIM(ticker) : KEPT_WAITING_FOR_HIM(ticker);
}

/** The same, for a watch by its thesis. */
export async function whyAnAppWaitsOn(thesisId: string): Promise<string | null> {
  const { ticker, where } = await itsBuys(prisma, thesisId);
  return whyAnAppWaits(ticker, where);
}

/**
 * Cancel at the broker every buy this watch has working. Comes back `refused`, in words,
 * when the watch must stay: a buy filled before the cancel landed, the broker could not
 * confirm the cancel (nothing is guessed; the order sync settles it), or an app is asking
 * and a buy is waiting or working (`fromApp`).
 */
export async function cancelWorkingBuys(thesisId: string, why: string, fromApp: boolean): Promise<{ cancelled: number } | { refused: string }> {
  const { where } = await itsBuys(prisma, thesisId);
  const kept = fromApp ? await whyAnAppWaitsOn(thesisId) : null;
  if (kept) return { refused: kept };
  const working = await prisma.order.findMany({
    where: { ...where, status: "PENDING", position: { status: "OPEN" } },
    select: { positionId: true, symbol: true },
  });
  const positions = [...new Map(working.map((o) => [o.positionId, o.symbol])).entries()];
  let cancelled = 0;
  for (const [positionId, symbol] of positions) {
    try {
      // Nothing left waiting means the order sync settled it a moment ago: the write that ends the watch reads it again.
      const out = await cancelPosition(positionId, { source: "watch-ended", words: `The buy was cancelled: ${why}.` });
      if (!(out && "refused" in out)) cancelled++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[watch-ends] ${symbol}'s working buy could not be cancelled; the watch stays: ${msg}`);
      return { refused: /raced an Alpaca fill/.test(msg) ? KEPT_FILLED(symbol) : KEPT_UNCONFIRMED(symbol) };
    }
  }
  return { cancelled };
}

/**
 * In the write that ends the watch, after the thesis row is written (which holds its lock):
 * each buy waiting for approval withdrawn with its staged position, then one more read of the
 * watch's buys. One approved since the cancel (PENDING), or filled onto a position still open,
 * throws `WatchKept`, so the caller's transaction rolls back and the watch stays.
 */
export async function endTheWatchsBuys(tx: TransactionClient, thesisId: string, why: string, now: Date, fromApp: boolean): Promise<number> {
  const { ticker, where } = await itsBuys(tx, thesisId);
  const waiting = await tx.order.findMany({ where: { ...where, status: "AWAITING_APPROVAL" }, select: { id: true, positionId: true, intent: true } });
  // One proposed since the check above.
  if (fromApp && waiting.length) throw new WatchKept(KEPT_WAITING_FOR_HIM(ticker));
  let withdrawn = 0;
  for (const o of waiting) {
    if ((await endCard(tx, o, { status: "WITHDRAWN", withdrawnReason: why }, now)).ended) withdrawn++;
  }
  const live = await tx.order.findFirst({
    where: { AND: [where, { status: { in: ["PENDING", "FILLED"] }, position: { status: "OPEN" } }] },
    select: { status: true },
  });
  if (live) throw new WatchKept(live.status === "FILLED" ? KEPT_FILLED(ticker) : KEPT_APPROVED(ticker));
  return withdrawn;
}

/**
 * For an approval of a buy, inside its transaction: lock the watch's row (the write that ends a
 * watch takes the same lock) and say whether the watch has ended. True means the card is withdrawn,
 * never sent: there is nothing left to buy on.
 */
export async function watchEndedForBuy(tx: TransactionClient, thesisId: string): Promise<boolean> {
  await tx.$queryRaw`SELECT 1 FROM "Thesis" WHERE id = ${thesisId} FOR UPDATE`;
  const w = await tx.thesis.findUnique({ where: { id: thesisId }, select: { status: true } });
  return w?.status === "RETIRED" || w?.status === "PASSED";
}

/**
 * End a watch: the one write a fired Stop watching line and your Stop watching both make (expert review 5.10-2).
 * Its working buys are cancelled at the broker first, then in one transaction the thesis retires as stopped
 * watching (RETIRED, DROPPED) with the reason saved on it and its waiting buys withdrawn, then one line goes on
 * the stock's Activity. Anything not WATCHING is left alone (`ended: false`); a buy that filled or was approved
 * first keeps the watch, and `refused` says why in words.
 */
export async function endWatch(args: {
  thesisId: string;
  /** Saved on the thesis as why it ended: the reason, or the trigger's sentence. */
  reason: string | null;
  /** Why its buys go, in a few words, on a cancelled or withdrawn buy. */
  buysWhy: string;
  /** An app the owner connected is asking (`ToolContext.fromApp`): a buy waiting or working keeps the watch. */
  fromApp: boolean;
  /** The stock's Activity line, beside the status change this adds. */
  line: Omit<WriteThesisUpdateInput, "thesisId" | "fieldChanges"> & { fieldChanges?: WriteThesisUpdateInput["fieldChanges"] };
  /** The rest of the caller's save on the stock (an agent's research save), in the same transaction. */
  alsoSave?: (tx: TransactionClient) => Promise<void>;
}): Promise<{ ended: boolean; refused?: string }> {
  const thesis = await prisma.thesis.findUnique({ where: { id: args.thesisId }, select: { status: true } });
  if (thesis?.status !== "WATCHING") return { ended: false };
  const working = await cancelWorkingBuys(args.thesisId, args.buysWhy, args.fromApp);
  if ("refused" in working) return { ended: false, refused: working.refused };
  const now = new Date();
  let count: number;
  try {
    count = await prisma.$transaction(async (tx) => {
      const { count: n } = await tx.thesis.updateMany({
        where: { id: args.thesisId, status: "WATCHING" },
        data: { status: "RETIRED", retiredReason: "DROPPED", closedAt: now, closeReason: args.reason?.slice(0, 500) ?? null },
      });
      if (n > 0 && args.alsoSave) await args.alsoSave(tx);
      // Its waiting buys withdrawn; one approved or filled since the cancel rolls this back.
      if (n > 0) await endTheWatchsBuys(tx, args.thesisId, args.buysWhy, now, args.fromApp);
      return n;
    });
  } catch (err) {
    if (err instanceof WatchKept) return { ended: false, refused: err.message };
    throw err;
  }
  if (count === 0) return { ended: false };
  await writeThesisUpdate({
    ...args.line,
    thesisId: args.thesisId,
    fieldChanges: { ...args.line.fieldChanges, status: { from: "WATCHING", to: "RETIRED" }, retiredReason: { from: null, to: "DROPPED" } },
  });
  return { ended: true };
}
