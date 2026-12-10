/**
 * manager_writeup_today: the write-up the Portfolio Manager wrote on the run's
 * own day, for the 8 PM digest. On a day it wrote none, the digest is sent
 * nothing of it: a fact the agent would be told to ignore is left out. The
 * account agents' last write-ups, whatever their day, are account_writeups
 * (./account-writeups.ts).
 */
import type { Fact } from "./fact";

export const managerWriteupToday: Fact = {
  account: async (run) => {
    if (!run.subject.accountId) return null;
    const { todaysWriteup } = await import("@/lib/agent/portfolio-manager/run");
    const text = await todaysWriteup(run.subject, run.now);
    return text ? `## What the Portfolio Manager wrote today\n${text}` : null;
  },
};
