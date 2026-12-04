/**
 * reviewer_last: the Market Reviewer's notes of the last 5 days and its last
 * digest in this book (lib/agent/market-reviewer/run.ts), read by the
 * Market Reviewer, so it writes on a story again only when something new
 * happened (expert review 2.5-11).
 */
import type { Fact } from "./fact";

export const reviewerLast: Fact = {
  account: async (run) => {
    const { reviewerLastOutput } = await import("@/lib/agent/market-reviewer/run");
    return reviewerLastOutput(run.subject, run.now);
  },
};
