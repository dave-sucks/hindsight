/**
 * manager_writeup: the Portfolio Manager's write-up in this book.
 * - The account (the evening summary): the write-up from this day. Nothing on
 *   a day it didn't run: an older write-up is not today's.
 * - An analyst (Discovery): What the account needs, from its newest write-up
 *   of the last 7 days, dated. It runs twice a week and Discovery every
 *   market day, so "today's only" would leave Discovery without it three
 *   days in five; what the account lacks changes over weeks, not hours.
 */
import type { Fact } from "./fact";

/** How old a write-up Discovery still reads. */
export const NEEDS_MAX_AGE_DAYS = 7;

/** The "What the account needs" section of a write-up, without its heading. Null when it has none. */
export function accountNeeds(writeup: string): string | null {
  const m = /^#{0,6}\s*\**What the account needs\**:?\s*$/im.exec(writeup);
  if (!m) return null;
  const rest = writeup.slice(m.index + m[0].length);
  const next = /^#{1,6}\s/m.exec(rest);
  const text = (next ? rest.slice(0, next.index) : rest).trim();
  return text || null;
}

export const managerWriteup: Fact = {
  account: async (run) => {
    // An account with no owner has no Portfolio Manager.
    if (!run.subject.accountId) return null;
    const { writeupOn } = await import("@/lib/agent/portfolio-manager/run");
    const text = await writeupOn(run.subject, run.now);
    return text ? `## The Portfolio Manager's write-up today\n${text}` : null;
  },
  analyst: async (run) => {
    const { latestWriteup } = await import("@/lib/agent/portfolio-manager/run");
    const last = await latestWriteup(run.subject);
    if (!last || run.now.getTime() - last.at.getTime() > NEEDS_MAX_AGE_DAYS * 86_400_000 || last.at > run.now) return null;
    const needs = accountNeeds(last.text);
    return needs ? `## What the account needs (the Portfolio Manager, ${last.writtenOn})\n${needs}` : null;
  },
};
