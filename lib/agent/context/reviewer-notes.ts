/**
 * reviewer_notes: the Market Reviewer's notes of the last 5 days in this book
 * (lib/agent/market-reviewer/run.ts), read by the Market Reviewer, so it
 * writes on a story again only when something new happened. Its last digest
 * is its up-front get_writeups call.
 */
import type { Fact } from "./fact";

export const reviewerNotes: Fact = {
  account: async (run) => {
    const { reviewerNotes } = await import("@/lib/agent/market-reviewer/run");
    return reviewerNotes(run.subject, run.now);
  },
};
