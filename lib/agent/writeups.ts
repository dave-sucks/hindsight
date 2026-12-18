/**
 * The write-ups (Hindsight Issues T-21): one table, one writer, one reader.
 * A write-up is a run's final answer, kept on its run as a RunEvent: who wrote
 * it (the run's agent, and its analyst when it is for one), the run, when, a
 * title and the text. The runner keeps it for every agent whose record names
 * its write-up (`AgentRecord.writeup`, lib/agent/engine/run.ts), so no agent
 * has a save of its own to forget: the Portfolio Manager's, the look back's,
 * the Market Reviewer's digest and the evening summary. Every reader, an
 * agent's fact, get_writeups or the home page, reads them here.
 */
import { prisma } from "@/lib/prisma";

/** The RunEvent type a write-up is kept as. */
export const WRITEUP_EVENT = "writeup";
/** A change an agent suggested to the owner (suggest_change), kept on its run beside its write-up. */
export const SUGGESTION_EVENT = "suggestion";

/** A suggestion as it is kept: what it changes, from what to what, why, and where its button opens. */
export interface Suggestion {
  what: string;
  now: string;
  to: string;
  why: string;
  link: { href: string; label: string };
}

/** A kept suggestion's payload, or null for one in another shape. */
export function suggestionOf(payload: unknown): Suggestion | null {
  const s = payload as Partial<Suggestion> | null;
  return s && typeof s.what === "string" && typeof s.now === "string" && typeof s.to === "string" && typeof s.why === "string" && typeof s.link?.href === "string" && typeof s.link?.label === "string" ? (s as Suggestion) : null;
}

export interface Writeup {
  runId: string;
  /** The run's mode: whose write-up it is. */
  mode: string;
  title: string;
  text: string;
  createdAt: Date;
}

/** The book a write-up is for: its run's account and environment. */
export interface WriteupBook {
  accountId: string;
  environment: string;
}

/** The write-up as its record says it: the reply itself, or the reply's field when the reply is data. Null when there is none. */
export function writeupText(writeup: { field?: string }, done: { text?: string | null; output?: unknown }): string | null {
  const said = writeup.field ? (done.output as Record<string, unknown> | null | undefined)?.[writeup.field] : done.text;
  return typeof said === "string" && said.trim() ? said.trim() : null;
}

/** Keeps a run's write-up. */
export async function saveWriteup(runId: string, title: string, text: string): Promise<void> {
  await prisma.runEvent.create({ data: { runId, type: WRITEUP_EVENT, title, message: text } });
}

/**
 * The newest `limit` write-ups (1 by default) of each of `modes` in the book,
 * written by `now` (and from `since`, when given), newest first. The dates and
 * modes are read first, then only the texts kept.
 */
export async function newestWriteups(book: WriteupBook, modes: readonly string[], opts: { now?: Date; since?: Date; limit?: number } = {}): Promise<Writeup[]> {
  const createdAt = { lte: opts.now ?? new Date(), ...(opts.since ? { gte: opts.since } : {}) };
  const where = { type: WRITEUP_EVENT, createdAt, run: { accountId: book.accountId, environment: book.environment, mode: { in: [...modes] } } };
  const all = await prisma.runEvent.findMany({ where, orderBy: { createdAt: "desc" }, select: { id: true, run: { select: { mode: true } } } });
  const limit = Math.max(1, opts.limit ?? 1);
  const taken = new Map<string, number>();
  const ids: string[] = [];
  for (const e of all) {
    const n = taken.get(e.run.mode) ?? 0;
    if (n < limit) {
      taken.set(e.run.mode, n + 1);
      ids.push(e.id);
    }
  }
  if (!ids.length) return [];
  const kept = await prisma.runEvent.findMany({
    where: { id: { in: ids } },
    orderBy: { createdAt: "desc" },
    select: { runId: true, title: true, message: true, createdAt: true, run: { select: { mode: true } } },
  });
  return kept.flatMap((e) => (e.message ? [{ runId: e.runId, mode: e.run.mode, title: e.title, text: e.message, createdAt: e.createdAt }] : []));
}

/** The day a write-up was written, in New York: "Thu, Dec 10". */
export const writtenDay = (d: Date) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/New_York" });

/**
 * One write-up as an agent reads it, at the start of its run or from
 * get_writeups: whose it is (`who`, as a sentence names it: "the Portfolio
 * Manager"), the day it was written, and its text.
 */
export function writeupForAgent(who: string, w: Pick<Writeup, "text" | "createdAt">): string {
  return `## ${who.charAt(0).toUpperCase()}${who.slice(1)}'s write-up\nWritten ${writtenDay(w.createdAt)}:\n\n${w.text}`;
}

/** The newest write-up of one agent in the book, or null. */
export async function newestWriteup(book: WriteupBook, mode: string, opts: { now?: Date; since?: Date } = {}): Promise<Writeup | null> {
  return (await newestWriteups(book, [mode], opts))[0] ?? null;
}
