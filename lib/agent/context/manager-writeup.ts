/**
 * manager_writeup: the Portfolio Manager's last write-up in this book, with
 * the day it was written, read by the Portfolio Manager and the 8 PM digest
 * alike, as a desk reads a dated memo (expert review 2.5-11).
 */
import type { Fact } from "./fact";

export const managerWriteup: Fact = {
  account: async (run) => {
    // An account with no owner has no Portfolio Manager.
    if (!run.subject.accountId) return null;
    const { lastWriteup } = await import("@/lib/agent/portfolio-manager/run");
    return `## The Portfolio Manager's last write-up\n${await lastWriteup(run.subject, run.now)}`;
  },
};
