/**
 * The run page's table of what a live morning run was given: its book, its
 * up-front get_stocks reads (app/api/agent/[mode]/route.ts). Its live thread
 * has no up-front calls, so the read is saved on the run as one event when the
 * run starts, and the run page draws it at the top of the thread with
 * ThesisCardRenderer, live and on replay (components/agent/AgentChat.tsx). A
 * server-side run's thread opens with its up-front calls as tool rows
 * (lib/agent/engine/calls.ts, callsThread), and saves no table: a stock is
 * drawn once. Display only: the model reads the same read as its up-front call.
 */
import type { UIMessage, UIMessageChunk } from "ai";

/** The event's type on the run (RunEvent.type). */
export const SHOWN_EVENT = "book_shown";

/** The stream's data part that carries the same read to a live page (`data-book`). */
export const SHOWN_PART = "book";

/** The lists of a read saved before Dec 14, whose rows are kept by name and situations only: the Agent work tab counts them (lib/performance/agent-work.ts). A read now keeps each stock's codes on its table row. */
const LISTS = ["theses", "quiet_theses", "sold_to_review"] as const;
/** The read's envelope, kept whole (lib/agent/tool-result.ts). */
const ENVELOPE = ["ok", "ui", "summary", "at", "sources"] as const;
/** What a row of those lists keeps. */
const ROW_KEYS = ["id", "thesis_id", "ticker", "status", "situations"] as const;

/**
 * The read cut to what the page draws (the stock table and the cards of the
 * stocks in a situation, ThesisCardRenderer) and what the Agent work tab
 * counts (each listed stock's situations). The full rows are the model's.
 */
export function shownPayload(onScreen: unknown): unknown {
  if (onScreen == null || typeof onScreen !== "object") return onScreen;
  const read = onScreen as Record<string, unknown> & { data?: Record<string, unknown> };
  const data = read.data ?? {};
  const rows = (list: unknown) =>
    Array.isArray(list)
      ? list.map((r) => Object.fromEntries(ROW_KEYS.filter((k) => (r as Record<string, unknown>)?.[k] !== undefined).map((k) => [k, (r as Record<string, unknown>)[k]])))
      : undefined;
  const kept: Record<string, unknown> = {};
  for (const k of ["stocks", "detail", "cards", "count", "active", "watching"]) if (data[k] !== undefined) kept[k] = data[k];
  // The page draws each stock from its table line; the thesis beside it at row or full is the model's.
  const table = kept.stocks as { rows?: unknown } | undefined;
  if (table && Array.isArray(table.rows)) kept.stocks = { ...table, rows: (table.rows as Array<Record<string, unknown>>).map(({ thesis: _thesis, ...r }) => r) };
  for (const k of LISTS) if (data[k] !== undefined) kept[k] = rows(data[k]);
  const envelope = Object.fromEntries(ENVELOPE.filter((k) => read[k] !== undefined).map((k) => [k, read[k]]));
  return { ...envelope, data: kept };
}

export type OnScreen = { data?: { count?: number; stocks?: { rows?: Array<Record<string, unknown> & { id?: unknown }> } } & Record<string, unknown> } & Record<string, unknown>;

/** The book as the screen draws it from two reads: its lines, then its stocks in a situation; either alone when the other is missing. */
export function shownBook(lines: OnScreen | null, work: OnScreen | null): unknown {
  if (!lines) return work ?? null;
  const rows = lines.data?.stocks?.rows;
  const more = (work?.data?.stocks?.rows ?? []).filter((r) => !rows?.some((x) => x.id === r.id));
  if (!rows || more.length === 0) return lines;
  const all = [...rows, ...more.map(({ thesis: _thesis, ...r }) => r)];
  return { ...lines, data: { ...lines.data, count: all.length, stocks: { ...lines.data!.stocks, rows: all } } };
}

/**
 * The read as the screen gets it (`shownPayload`), saved on the run once: a
 * retry or a reload of the page keeps the first. A save that fails costs the
 * page its table, never the run.
 */
export async function saveShown(runId: string | null | undefined, onScreen: unknown): Promise<void> {
  if (!runId || onScreen == null) return;
  try {
    const { prisma } = await import("@/lib/prisma");
    if (await prisma.runEvent.findFirst({ where: { runId, type: SHOWN_EVENT }, select: { id: true } })) return;
    await prisma.runEvent.create({ data: { runId, type: SHOWN_EVENT, title: "What the run was given", payload: shownPayload(onScreen) as object } });
  } catch (err) {
    console.warn(`[book-card] could not save run ${runId}'s table:`, err instanceof Error ? err.message : err);
  }
}

/** The read a run's page draws at its top; null for a run that has none. */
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
        c.enqueue({ type: `data-${SHOWN_PART}`, data: shownPayload(onScreen), transient: true } as UIMessageChunk);
      },
    }),
  );
}

/**
 * Runs saved before Dec 5 drew the book as a get_stocks card in the thread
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
