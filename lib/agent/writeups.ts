/**
 * The write-ups (Hindsight Issues T-21): one table, one writer, one reader.
 * A write-up is a run's final answer, kept on its run as a RunEvent: who wrote
 * it (the run's agent, and its analyst when it is for one), the run, when, a
 * title and the text. The runner keeps it for every agent whose record names
 * its write-up (`AgentRecord.writeup`, lib/agent/engine/run.ts), so no agent
 * has a save of its own to forget: the Portfolio Manager's, the look back's,
 * the Market Reviewer's digest and the evening summary. Every reader, an
 * agent's fact or the home page, reads them here.
 */
import { prisma } from "@/lib/prisma";

/** The RunEvent type a write-up is kept as. */
export const WRITEUP_EVENT = "writeup";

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
 * The newest write-up of each of `modes` in the book, written by `now` (and
 * from `since`, when given), newest first. The dates and modes are read
 * first, then only the texts kept.
 */
export async function newestWriteups(book: WriteupBook, modes: readonly string[], opts: { now?: Date; since?: Date } = {}): Promise<Writeup[]> {
  const createdAt = { lte: opts.now ?? new Date(), ...(opts.since ? { gte: opts.since } : {}) };
  const where = { type: WRITEUP_EVENT, createdAt, run: { accountId: book.accountId, environment: book.environment, mode: { in: [...modes] } } };
  const all = await prisma.runEvent.findMany({ where, orderBy: { createdAt: "desc" }, select: { id: true, run: { select: { mode: true } } } });
  const newest = new Map<string, string>();
  for (const e of all) if (!newest.has(e.run.mode)) newest.set(e.run.mode, e.id);
  if (!newest.size) return [];
  const kept = await prisma.runEvent.findMany({
    where: { id: { in: [...newest.values()] } },
    orderBy: { createdAt: "desc" },
    select: { runId: true, title: true, message: true, createdAt: true, run: { select: { mode: true } } },
  });
  return kept.flatMap((e) => (e.message ? [{ runId: e.runId, mode: e.run.mode, title: e.title, text: e.message, createdAt: e.createdAt }] : []));
}

/** The newest write-up of one agent in the book, or null. */
export async function newestWriteup(book: WriteupBook, mode: string, opts: { now?: Date; since?: Date } = {}): Promise<Writeup | null> {
  return (await newestWriteups(book, [mode], opts))[0] ?? null;
}
