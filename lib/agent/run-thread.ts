/**
 * run-thread.ts — the one way a run saves its conversation for /runs/[id].
 *
 * A saved run replays what the screen saw, not what the model read. A tool
 * with `forModel` (define-tool.ts) hands the model a slimmer result than the
 * screen gets: get_stocks leaves out its cards. The SDK writes the model's
 * version into its messages, so saved as is, a finished run would lose the
 * cards the live chat showed. Every tool result is put back, by tool-call
 * id, from the steps' own tool results — the untouched outputs of execute().
 *
 * Every run type saves through here: the morning run, discovery, the trigger
 * run, the writer, the chat route and the podcast segment run.
 */
import type { ModelMessage, UIMessage } from "ai";
import { convertPersistedToUIMessages } from "@/lib/agent/convert-messages";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { REQUEST_ROLE } from "@/lib/agent/run-requests";
import { answersOn, unansweredAsDenied, withAnswers } from "@/lib/agent/owners-yes";

/** One step of a run: its tool results as execute() returned them, and its own messages. */
export interface RunStep {
  toolResults?: ReadonlyArray<{ toolCallId: string; output?: unknown }>;
  response?: { messages?: unknown[] };
}

function withScreenOutputs(messages: unknown[], steps: ReadonlyArray<RunStep>): unknown[] {
  const full = new Map<string, unknown>();
  for (const s of steps) for (const r of s.toolResults ?? []) if (r.output !== undefined) full.set(r.toolCallId, r.output);
  if (full.size === 0) return messages;
  return messages.map((raw) => {
    const m = raw as ModelMessage;
    if (m?.role !== "tool" || !Array.isArray(m.content)) return raw;
    let changed = false;
    const content = m.content.map((p) => {
      if (p.type !== "tool-result" || !full.has(p.toolCallId)) return p;
      changed = true;
      return { ...p, output: { type: "json" as const, value: full.get(p.toolCallId) } };
    });
    return changed ? { ...m, content } : raw;
  });
}

/** What the screen got from a finished stream: the SDK's messages (rebuilt from the steps when it handed back none), each tool result as the screen got it. */
function finished(runId: string, messages: unknown[] | null | undefined, steps: ReadonlyArray<RunStep>, label: string): unknown[] {
  let out = messages;
  if (!Array.isArray(out) || out.length === 0) {
    out = steps.flatMap((s) => (Array.isArray(s.response?.messages) ? s.response.messages : []));
    if (out.length > 0) console.warn(`[${label}] no messages from the SDK for run ${runId}; rebuilt ${out.length} from ${steps.length} steps`);
  }
  return withScreenOutputs(out, steps);
}

/**
 * Each message with the time it was said, for the page's timestamp: `metadata.createdAt`, an ISO time, on any
 * message that has none (one the person sent is stamped when the server gets it, an answer when it is saved). The
 * model never reads it: the thread becomes UIMessages before it is sent (convert-messages.ts), and their metadata
 * is dropped on the way to the model.
 */
export function stamped<T>(messages: T[], at: Date = new Date()): T[] {
  return messages.map((m) => {
    if (!m || typeof m !== "object") return m;
    const meta = (m as { metadata?: unknown }).metadata;
    const has = !!meta && typeof meta === "object" && typeof (meta as { createdAt?: unknown }).createdAt === "string";
    if (has) return m;
    return { ...m, metadata: { ...(meta && typeof meta === "object" ? meta : {}), createdAt: at.toISOString() } };
  });
}

/**
 * Save a run's thread, replacing any saved before: `opening` as given (the
 * prompt the run started from, a note), then the model's messages with each
 * tool result as the screen got it. When the SDK handed back no messages (a
 * text-only tail), they are rebuilt from the steps. A failed save is logged,
 * never thrown: the run's work is already done.
 */
export async function saveRunThread(
  runId: string,
  thread: { opening: unknown[]; messages: unknown[] | null | undefined; steps: ReadonlyArray<RunStep> },
  label: string,
): Promise<void> {
  try {
    const all = stamped([...thread.opening, ...finished(runId, thread.messages, thread.steps, label)]);
    if (all.length === 0) {
      console.warn(`[${label}] nothing to save for run ${runId}`);
      return;
    }
    const content = JSON.stringify(all);
    await prisma.$transaction([
      // Not the run's record of what it sent the model (run-requests.ts).
      prisma.runMessage.deleteMany({ where: { runId, role: { not: REQUEST_ROLE } } }),
      prisma.runMessage.create({ data: { runId, role: "thread", content } }),
    ]);
    console.log(`[${label}] saved ${all.length} messages (${(content.length / 1024).toFixed(0)}KB) for run ${runId}`);
  } catch (err) {
    console.error(`[${label}] failed to save the thread for run ${runId}:`, err instanceof Error ? err.message : err);
  }
}

// ── A turn on a run's page (the chat, a follow-up on a run) ─────────────────
//
// The saved thread is the record of the turns before (ER-114). The browser's
// copy of them can be cut short: a Stop, or a dropped connection, leaves it a
// half-streamed answer while the server finishes the turn, its tool calls
// included, and saves it. On Dec 8 the next message rebuilt the thread from
// the browser's copy, so the half answer overwrote the whole one (ICE sent to
// the Writer, ANET watched), and the model, sent the half answer, offered to
// do both again. So a turn reads the saved thread and adds only what the
// browser has that the thread doesn't (its new message), and its save appends
// to the thread as it is when the turn ends.

/** A message's own words: the text a person typed, to line the browser's messages up with the saved ones. */
function wordsOf(raw: unknown): string {
  const m = raw as { parts?: unknown; content?: unknown };
  const parts = Array.isArray(m.parts) ? m.parts : Array.isArray(m.content) ? m.content : null;
  if (!parts) return typeof m.content === "string" ? m.content : "";
  return (parts as Array<{ type?: string; text?: unknown }>).filter((p) => p?.type === "text" && typeof p.text === "string").map((p) => p.text).join("\n");
}

const isUser = (raw: unknown) => (raw as { role?: unknown })?.role === "user";

/** An answer the browser holds only part of: a part still streaming, or a tool call with no result. */
function isHalfStreamed(m: UIMessage): boolean {
  return m.role === "assistant" && m.parts.some((p) => {
    const state = (p as { state?: unknown }).state;
    return state === "streaming" || state === "input-streaming" || (p.type.startsWith("tool-") && state === "input-available");
  });
}

/**
 * This turn against the saved thread. When the browser's earlier messages from the person are the saved thread's
 * (the same words, in order), the thread is the record: `new` is what the browser has after them (the person's new
 * message), with any answer it holds only part of left out, and the model reads the thread, then that. Otherwise (an
 * edited message, a reload of the last answer, no thread yet) the browser's messages are the conversation, as sent,
 * and the save replaces the thread with them.
 *
 * The owner's answer to a call that asked for his yes (lib/agent/owners-yes.ts) adds no message: the browser sends
 * the same messages from him, its last one carrying his Approve or Deny. The thread is the record then too: the model
 * reads it with his answer on the call, the SDK runs the call he approved, and `new` is empty. An approval he left
 * waiting to write a new message reads as a no. Pure.
 */
export function turnOnThread(saved: unknown[] | null, sent: UIMessage[]): { history: UIMessage[]; new: UIMessage[] | null } {
  const savedWords = (saved ?? []).filter(isUser).map(wordsOf);
  const sentUsers = sent.flatMap((m, i) => (m.role === "user" ? [i] : []));
  const sameWords = savedWords.length > 0 && savedWords.every((w, k) => sentUsers[k] !== undefined && wordsOf(sent[sentUsers[k]]) === w);
  if (saved && sameWords && sentUsers.length === savedWords.length) {
    const answered = withAnswers(convertPersistedToUIMessages(saved), answersOn(sent.at(-1)));
    if (answered) return { history: answered, new: [] };
  }
  const continues = sameWords && sentUsers.length > savedWords.length;
  if (!saved || !continues) return { history: unansweredAsDenied(sent), new: null };
  const added = sent.slice(sentUsers[savedWords.length]).filter((m) => !isHalfStreamed(m));
  return { history: unansweredAsDenied([...convertPersistedToUIMessages(saved), ...added]), new: added };
}

/**
 * The thread once this turn's answer is in it. A continuation goes at the end: the thread as it is now, this turn's
 * new messages, its answer. A turn that ends after a later one was saved (a Stop, then a quick new message that
 * finished first) has its words already in the thread: its answer goes after its own message, before the next one.
 * Anything else (an edit, a reload of the last answer, no thread yet) is the browser's messages, then the answer, as
 * every save did before. Pure.
 */
export function threadAfterTurn(saved: unknown[] | null, sent: UIMessage[], answer: unknown[]): unknown[] {
  const on = turnOnThread(saved, sent);
  if (on.new) return [...saved!, ...on.new, ...answer];
  const savedUsers = (saved ?? []).flatMap((m, i) => (isUser(m) ? [i] : []));
  const sentWords = sent.filter(isUser).map(wordsOf);
  const overtaken =
    sentWords.length > 0 &&
    savedUsers.length > sentWords.length &&
    sentWords.every((w, k) => wordsOf(saved![savedUsers[k]]) === w);
  if (!overtaken) return [...sent, ...answer];
  const at = savedUsers[sentWords.length];
  return [...saved!.slice(0, at), ...answer, ...saved!.slice(at)];
}

// ── The saved thread, read ──────────────────────────────────────────────────

/** A row of messages added after a run's thread was saved: one connected app's call (lib/mcp/day-run.ts). */
export const ADDED_ROLE = "thread-added";

/** The rows a run's thread is read from, for a query on RunMessage or on a run's `messages`; `threadOf` puts them together. */
export const THREAD_ROWS = {
  where: { role: { in: ["thread", ADDED_ROLE] } },
  orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  select: { role: true, content: true, createdAt: true },
} satisfies Prisma.RunMessageFindManyArgs;

/** A row's messages; null when they can't be read. */
function messagesIn(row: { content: string }): unknown[] | null {
  try {
    const parsed = JSON.parse(row.content) as unknown;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** A run's thread from its rows (`THREAD_ROWS`): its newest saved thread, then every message added to it, in order. Null when it has none or none can be read. */
export function threadOf(rows: ReadonlyArray<{ role: string; content: string }>): unknown[] | null {
  // Every added row counts, whatever its time: a save of the whole thread deletes the ones it took in.
  const kept = [...rows.filter((r) => r.role === "thread").slice(-1), ...rows.filter((r) => r.role === ADDED_ROLE)];
  const read = kept.map(messagesIn).filter((m) => m !== null);
  return read.length > 0 ? read.flat() : null;
}

const readThread = async (db: Pick<Prisma.TransactionClient, "runMessage">, runId: string) =>
  threadOf(await db.runMessage.findMany({ ...THREAD_ROWS, where: { runId, ...THREAD_ROWS.where } }));

/** Where a page of a thread began: the added row it went back to, or how many messages of the saved thread come before it. */
export type ThreadCursor = { at: Date; id: string } | { messages: number };

/** How many calls a page holds: a call's reply averages about 40 KB, so a page is about 0.6 MB. */
export const CALLS_A_PAGE = 15;

/**
 * A page of the thread of a run whose calls are rows of their own: its latest calls, or the ones before `before`, in
 * order, and where the page before it starts (null when there is none). The saved thread row, which can only be read
 * whole, is read once the added rows run out, and paged by message.
 */
export async function loadThreadPage(runId: string, before: ThreadCursor | null = null, calls = CALLS_A_PAGE): Promise<{ messages: unknown[]; earlier: ThreadCursor | null }> {
  if (!before || "at" in before) {
    const rows = await prisma.runMessage.findMany({
      where: { runId, role: ADDED_ROLE, ...(before ? { OR: [{ createdAt: { lt: before.at } }, { createdAt: before.at, id: { lt: before.id } }] } : {}) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: calls + 1,
      select: { ...THREAD_ROWS.select, id: true },
    });
    const page = rows.slice(0, calls).reverse();
    if (page.length > 0) {
      const more = rows.length > calls || (await prisma.runMessage.count({ where: { runId, role: "thread" } })) > 0;
      return { messages: threadOf(page) ?? [], earlier: more ? { at: page[0].createdAt, id: page[0].id } : null };
    }
  }
  const saved = threadOf(await prisma.runMessage.findMany({ ...THREAD_ROWS, where: { runId, role: "thread" } })) ?? [];
  const end = before && "messages" in before ? before.messages : saved.length;
  // A call and its reply are two messages: a page starts at a call, never at a reply.
  const starts = saved.slice(0, end).flatMap((m, i) => ((m as { role?: unknown }).role === "tool" ? [] : [i]));
  const from = starts.at(-calls) ?? 0;
  return { messages: saved.slice(from, end), earlier: from > 0 ? { messages: from } : null };
}

/** The run's saved thread; null when it has none or it can't be read. */
export async function loadSavedThread(runId: string): Promise<unknown[] | null> {
  return readThread(prisma, runId).catch(() => null);
}

/**
 * The run's thread rewritten from what it holds now, as one row. The run's row is locked while it is read and written,
 * so two saves at once both land, and a message added meanwhile waits: its row names the run, which the lock holds.
 * Returns how many messages it holds after.
 */
async function rewriteThread(runId: string, next: (saved: unknown[] | null) => unknown[]): Promise<number> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "ResearchRun" WHERE id = ${runId} FOR UPDATE`;
    const all = next(await readThread(tx, runId));
    if (all.length === 0) return 0;
    // Not the run's record of what it sent the model (run-requests.ts).
    await tx.runMessage.deleteMany({ where: { runId, role: { not: REQUEST_ROLE } } });
    await tx.runMessage.create({ data: { runId, role: "thread", content: JSON.stringify(all) } });
    return all.length;
  }, { maxWait: 10_000, timeout: 30_000 });
}

/** Messages added at the end of a run's thread as a row of their own, so the save costs the same however long the thread is. Logged, never thrown. */
export async function addToThread(runId: string, messages: unknown[], label: string): Promise<void> {
  try {
    await prisma.runMessage.create({ data: { runId, role: ADDED_ROLE, content: JSON.stringify(stamped(messages)) } });
  } catch (err) {
    console.error(`[${label}] failed to add to the thread of run ${runId}:`, err instanceof Error ? err.message : err);
  }
}

/**
 * Save a turn on a run's page: the thread as it is now (another turn may have finished since this one began), what
 * this turn added to it (`threadAfterTurn`), then this turn's answer from the server's own finished stream. When the
 * browser's messages aren't a continuation of the thread, they replace it, as every save did before. Logged, never thrown.
 */
export async function saveTurn(runId: string, sent: UIMessage[], turn: { messages: unknown[] | null | undefined; steps: ReadonlyArray<RunStep> }, label: string): Promise<void> {
  try {
    const answer = stamped(finished(runId, turn.messages, turn.steps, label));
    const count = await rewriteThread(runId, (saved) => threadAfterTurn(saved, stamped(sent), answer));
    console.log(`[${label}] saved ${count} messages for run ${runId}`);
  } catch (err) {
    console.error(`[${label}] failed to save the turn for run ${runId}:`, err instanceof Error ? err.message : err);
  }
}
