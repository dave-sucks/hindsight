/**
 * manager_writeup: the Portfolio Manager's last write-up in this book, with
 * the day it was written, read by the Portfolio Manager and the 8 PM digest
 * alike, as a desk reads a dated memo (expert review 2.5-11).
 */
import type { Fact } from "./fact";

/**
 * manager_writeup_today: the write-up the Portfolio Manager wrote on the run's
 * own day, for the 8 PM digest. On a day it wrote none, the digest is sent
 * nothing of it: a fact the agent would be told to ignore is left out.
 */
export const managerWriteupToday: Fact = {
  account: async (run) => {
    if (!run.subject.accountId) return null;
    const { todaysWriteup } = await import("@/lib/agent/portfolio-manager/run");
    const text = await todaysWriteup(run.subject, run.now);
    return text ? `## What the Portfolio Manager wrote today\n${text}` : null;
  },
};

export const managerWriteup: Fact = {
  account: async (run) => {
    // An account with no owner has no Portfolio Manager.
    if (!run.subject.accountId) return null;
    const { lastWriteup } = await import("@/lib/agent/portfolio-manager/run");
    return `## The Portfolio Manager's last write-up\n${await lastWriteup(run.subject, run.now)}`;
  },
};
