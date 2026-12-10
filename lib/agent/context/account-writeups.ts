/**
 * account_writeups: the account agents' last write-ups in this book
 * (docs/plans/TOOLS.md §4), the newest of each agent that keeps one (the
 * Portfolio Manager, the look back), with the day each was written. One
 * fact, read the same by every agent that ticks it: the Portfolio Manager
 * reads the look back's and its own, the look back its own and the Portfolio
 * Manager's, as a desk reads dated memos (expert review 2.5-11, T-20).
 */
import type { Fact } from "./fact";

export const accountWriteups: Fact = {
  account: async (run) => {
    // An account with no owner has no account agents.
    if (!run.subject.accountId) return null;
    const { lastWriteups } = await import("@/lib/agent/portfolio-manager/run");
    return lastWriteups(run.subject, run.now);
  },
};
