/**
 * run-thread.page.test.ts — an app's day read a page at a time: its latest calls first, the saved thread row only once
 * the calls saved as rows run out, and every call once. The real reads, on the in-memory database.
 */
import { prismaDouble, type PrismaDouble, type Row } from "@/lib/replay";

let mockDb: PrismaDouble;
let mockUser: string | null = "user_1";
jest.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, { get: (_t, model: string) => (mockDb as unknown as Record<string, unknown>)[model] }) }));
jest.mock("@/lib/auth/session", () => ({ getSessionUser: async () => (mockUser ? { id: mockUser } : null) }));

import { getEarlierCalls } from "@/lib/actions/earlier-calls.actions";
import { ADDED_ROLE, CALLS_A_PAGE, loadSavedThread, loadThreadPage, type ThreadCursor } from "@/lib/agent/run-thread";

const RUN = "app-2026-12-29-paper-conn_1-acct_1";
const call = (id: string) => [
  { role: "assistant", content: [{ type: "tool-call", toolCallId: id, toolName: "get_stocks", input: { tickers: ["EME"] } }] },
  { role: "tool", content: [{ type: "tool-result", toolCallId: id, toolName: "get_stocks", output: { type: "json", value: { ok: true } } }] },
];
const row = (id: string, role: string, messages: unknown[], minute: number, runId = RUN): Row => ({ id, runId, role, content: JSON.stringify(messages), createdAt: new Date(Date.UTC(2026, 11, 29, 15, minute)) });
/** Calls c<from>…c<to>, a row each, two to a minute so that some share a time. */
const added = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => row(`row-${String(from + i).padStart(3, "0")}`, ADDED_ROLE, call(`c${from + i}`), Math.floor((from + i) / 2)));
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `c${from + i}`);

/** The calls a page holds, each by its id once both its call and its reply are there. */
const callsOf = (messages: unknown[]) => {
  const all = messages as Array<{ role: string; content: Array<{ toolCallId: string }> }>;
  return all.filter((m) => m.role === "assistant").map((m, i) => (all[i * 2 + 1]?.role === "tool" && all[i * 2 + 1].content[0].toolCallId === m.content[0].toolCallId ? m.content[0].toolCallId : `cut ${m.content[0].toolCallId}`));
};
/** Every page from the latest back, as the calls each holds. */
async function pages(size: number): Promise<string[][]> {
  const out: string[][] = [];
  let before: ThreadCursor | null = null;
  do {
    const page: Awaited<ReturnType<typeof loadThreadPage>> = await loadThreadPage(RUN, before, size);
    out.push(callsOf(page.messages));
    before = page.earlier;
  } while (before && out.length < 50);
  return out;
}
const seed = (...runMessage: Row[]) => void (mockDb = prismaDouble({ runMessage, researchRun: [{ id: RUN, userId: "user_1" }, { id: "chat_1", userId: "user_1" }] }));

beforeEach(() => void (mockUser = "user_1"));

it("the first page is the latest calls in order, and reads no more rows than it needs", async () => {
  seed(...added(1, 40), row("other", ADDED_ROLE, call("x"), 59, "app-other"), row("req", "request", [], 58));
  const page = await loadThreadPage(RUN);
  expect(callsOf(page.messages)).toEqual(range(41 - CALLS_A_PAGE, 40));
  expect(page.earlier).toEqual({ id: "row-026", at: expect.any(Date) });
  expect(mockDb.calls).toEqual(["runMessage.findMany"]);
});

it("each page holds the calls before the last one's, calls saved at the same moment included, until none are left", async () => {
  seed(...added(1, 10));
  expect(await pages(3)).toEqual([range(8, 10), range(5, 7), range(2, 4), ["c1"]]);
  expect(await pages(5)).toEqual([range(6, 10), range(1, 5)]);
});

it("the saved thread row comes once the added rows run out, paged by call", async () => {
  seed(row("t", "thread", [1, 2, 3, 4, 5].flatMap((n) => call(`c${n}`)), 0), ...added(6, 9));
  expect(await pages(2)).toEqual([["c8", "c9"], ["c6", "c7"], ["c4", "c5"], ["c2", "c3"], ["c1"]]);
  expect(await pages(3)).toEqual([["c7", "c8", "c9"], ["c6"], ["c3", "c4", "c5"], ["c1", "c2"]]);
});

it("a day that is one thread row is paged in memory, and the pages together are the whole thread", async () => {
  seed(row("t", "thread", range(1, 7).flatMap(call), 0));
  expect(await pages(3)).toEqual([["c5", "c6", "c7"], ["c2", "c3", "c4"], ["c1"]]);
  expect((await pages(3)).reverse().flat()).toEqual(callsOf((await loadSavedThread(RUN))!));
});

it("a day with nothing saved is an empty page with none before it", async () => {
  seed();
  expect(await loadThreadPage(RUN)).toEqual({ messages: [], earlier: null });
});

it("the page's button gets the calls before a cursor, for the run's own user and an app's day alone", async () => {
  seed(...added(1, 20));
  const first = await loadThreadPage(RUN);
  const page = await getEarlierCalls(RUN, first.earlier!);
  expect(page.messages.map((m) => (m.parts[0] as { toolCallId?: string }).toolCallId)).toEqual(range(1, 5));
  expect(page.earlier).toBeNull();
  await expect(getEarlierCalls("chat_1", first.earlier!)).rejects.toThrow("No such run.");
  mockUser = "user_2";
  await expect(getEarlierCalls(RUN, first.earlier!)).rejects.toThrow("No such run.");
  mockUser = null;
  await expect(getEarlierCalls(RUN, first.earlier!)).rejects.toThrow("Sign in");
});
