/**
 * The run page's table of what a run was given in its first message: an
 * analyst's book (lib/agent/context/the-book.ts), or a trigger run's one
 * stock (./context/the-stock.ts). The read is saved on the run as one event
 * when the run starts, and the run page draws it at the top of the thread
 * with ThesisCardRenderer, live and on replay (components/agent/AgentChat.tsx).
 * Display only: the model reads the book as text, and no tool call is made
 * or recorded for it (expert review 5.3-7).
 */
import type { UIMessage, UIMessageChunk } from "ai";

/** The event's type on the run (RunEvent.type). */
export const SHOWN_EVENT = "book_shown";

/** The stream's data part that carries the same read to a live page (`data-book`). */
export const SHOWN_PART = "book";

/** The read as the screen gets it, saved on the run. A save that fails costs the page its table, never the run. */
export async function saveShown(runId: string | null | undefined, onScreen: unknown): Promise<void> {
  if (!runId || onScreen == null) return;
  try {
    const { prisma } = await import("@/lib/prisma");
    await prisma.runEvent.create({ data: { runId, type: SHOWN_EVENT, title: "What the run was given", payload: onScreen as object } });
  } catch (err) {
    console.warn(`[book-card] could not save run ${runId}'s table:`, err instanceof Error ? err.message : err);
  }
}

/** The read a run's page draws at its top: the latest saved; null for a run that has none. */
export async function shownOn(runId: string): Promise<unknown> {
  const { prisma } = await import("@/lib/prisma");
  const event = await prisma.runEvent.findFirst({ where: { runId, type: SHOWN_EVENT }, orderBy: { createdAt: "desc" }, select: { payload: true } });
  return event?.payload ?? null;
}

/** A live run's stream with the read first, as a data part the page keeps beside the thread: not a message part, not a step. */
export function withShownFirst(stream: ReadableStream<UIMessageChunk>, onScreen: unknown): ReadableStream<UIMessageChunk> {
  if (onScreen == null) return stream;
  return stream.pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      start(c) {
        c.enqueue({ type: `data-${SHOWN_PART}`, data: onScreen, transient: true } as UIMessageChunk);
      },
    }),
  );
}

/**
 * Runs saved before Dec 5 drew the book as a get_theses card in the thread
 * itself, under this call id. Those threads still replay as saved.
 */
export const BOOK_CALL_ID = "read-the-book";

/** The earlier turns without an old run's card: a follow-up's first message carries the book. */
export function withoutBookCard<M extends Pick<UIMessage, "parts">>(messages: M[]): M[] {
  return messages.flatMap((m) => {
    const parts = m.parts.filter((p) => (p as { toolCallId?: unknown }).toolCallId !== BOOK_CALL_ID);
    if (parts.length === m.parts.length) return [m];
    return parts.length ? [{ ...m, parts }] : [];
  });
}
