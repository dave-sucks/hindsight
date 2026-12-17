/**
 * waiting_trades: every trade waiting for the owner on the account, a line each with its reason, in the words
 * `get_trades` gives (`proposalLine`, lib/agent/proposal-line.ts, from `proposalFactsOf`). Up front for the account
 * agents that work the queue without `get_trades` (the Portfolio Manager, the Portfolio Digest): the portfolio snapshot
 * no longer lists it (ER-150, PR 5), and the stock table's "Waiting for you" cell names only the trade.
 */
import type { Fact } from "./fact";

export const waitingTrades: Fact = {
  account: async (run) => {
    const { userId, accountId, environment } = run.subject;
    try {
      const [{ prisma }, { ORDER_WITH_ANALYST, proposalFactsOf }, { proposalsText }] = await Promise.all([
        import("@/lib/prisma"),
        import("@/lib/agent/proposal-facts-load"),
        import("@/lib/agent/proposal-line"),
      ]);
      const { waitingNow } = await import("@/lib/proposals/position-lock");
      const orders = await prisma.order.findMany({
        where: { AND: waitingNow(run.now), environment, position: { accountId }, OR: [{ intent: null }, { intent: { not: "CANCEL" } }] },
        include: ORDER_WITH_ANALYST,
        orderBy: { createdAt: "desc" },
      });
      const proposals = await proposalFactsOf(orders, { userId, runEnvironment: environment }, run.now);
      return `## Waiting for the owner\n${proposalsText({ proposals, status: "AWAITING_APPROVAL", more: 0 }, "full")}`;
    } catch (err) {
      console.warn(`[waiting_trades] the waiting trades couldn't be read: ${err instanceof Error ? err.message : err}`);
      return "## Waiting for the owner\nThe waiting trades couldn't be read this run.";
    }
  },
};
