/**
 * run-thread.added.test.ts — messages added to a run's thread (a connected app's calls) are rows of their own, and the
 * thread read back is the saved one with them after it. The real reads and saves, on the in-memory database.
 */
import { prismaDouble, type PrismaDouble, type Row } from "@/lib/replay";

let mockDb: PrismaDouble;
jest.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, { get: (_t, model: string) => (mockDb as unknown as Record<string, unknown>)[model] }) }));

import type { UIMessage } from "ai";
import { ADDED_ROLE, addToThread, loadSavedThread, saveTurn, threadOf } from "@/lib/agent/run-thread";

const RUN = "app-2026-12-29-paper-conn_1-acct_1";
const call = (id: string) => [
  { role: "assistant", content: [{ type: "tool-call", toolCallId: id, toolName: "get_stocks", input: { tickers: ["EME"] } }] },
  { role: "tool", content: [{ type: "tool-result", toolCallId: id, toolName: "get_stocks", output: { type: "json", value: { ok: true } } }] },
];
const user = (id: string, text: string): UIMessage => ({ id, role: "user", parts: [{ type: "text", text }] });
const row = (id: string, role: string, messages: unknown[], minute: number, runId = RUN): Row => ({ id, runId, role, content: JSON.stringify(messages), createdAt: new Date(Date.UTC(2026, 11, 29, 15, minute)) });

/** The thread as "role call-id" for a call or its result, "role id" for a message. */
const said = (messages: unknown[] | null) =>
  (messages as Array<{ role: string; id?: string; content?: Array<{ toolCallId?: string }> }> | null)?.map((m) => `${m.role} ${m.id ?? m.content?.[0]?.toolCallId ?? "text"}`) ?? null;
const roles = () => mockDb.store.runMessage.map((m) => m.role);
const seed = (...runMessage: Row[]) => void (mockDb = prismaDouble({ runMessage }));

beforeEach(() => {
  seed();
  for (const level of ["log", "error"] as const) jest.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it("each save is one row, written without reading the thread, and they read back in order", async () => {
  await addToThread(RUN, call("c1"), "test");
  await addToThread(RUN, call("c2"), "test");
  expect(mockDb.calls).toEqual(["runMessage.create", "runMessage.create"]);
  expect(roles()).toEqual([ADDED_ROLE, ADDED_ROLE]);
  const thread = await loadSavedThread(RUN);
  expect(said(thread)).toEqual(["assistant c1", "tool c1", "assistant c2", "tool c2"]);
  expect(thread).toEqual(thread!.map(() => expect.objectContaining({ metadata: { createdAt: expect.any(String) } })));
});

it("a day saved as one thread row, then added to, reads as that row and then the added ones, by time and then id", async () => {
  seed(
    row("b", ADDED_ROLE, call("c4"), 7),
    row("a", ADDED_ROLE, call("c3"), 7),
    row("z", ADDED_ROLE, call("c2"), 5),
    row("t", "thread", call("c1"), 3),
    row("r", "request", [{ role: "user", content: "what the model was sent" }], 4),
    row("o", ADDED_ROLE, call("other"), 6, "another-run"),
  );
  expect(said(await loadSavedThread(RUN))).toEqual(["assistant c1", "tool c1", "assistant c2", "tool c2", "assistant c3", "tool c3", "assistant c4", "tool c4"]);
});

it("a run with nothing saved, or nothing that can be read, has no thread; one bad row costs only itself", async () => {
  expect(await loadSavedThread(RUN)).toBeNull();
  const bad = { role: ADDED_ROLE, content: "{cut off" };
  expect(threadOf([bad])).toBeNull();
  expect(said(threadOf([bad, { role: ADDED_ROLE, content: JSON.stringify(call("c1")) }]))).toEqual(["assistant c1", "tool c1"]);
});

it("a turn saved on a run with added rows takes them into its one thread row, and keeps the request", async () => {
  seed(row("r", "request", [], 1), row("t", "thread", [user("u1", "How is EME?"), ...call("c1")], 2), row("a", ADDED_ROLE, call("c2"), 3));
  await saveTurn(RUN, [user("u1", "How is EME?"), user("u2", "And NVDA?")], { messages: call("c3"), steps: [] }, "test");
  expect(roles()).toEqual(["request", "thread"]);
  expect(said(await loadSavedThread(RUN))).toEqual(["user u1", "assistant c1", "tool c1", "assistant c2", "tool c2", "user u2", "assistant c3", "tool c3"]);
});

it("calls saved at the same moment all land", async () => {
  const ids = ["c1", "c2", "c3", "c4", "c5"];
  await Promise.all(ids.map((id) => addToThread(RUN, call(id), "test")));
  const thread = said(await loadSavedThread(RUN))!;
  expect(thread).toHaveLength(10);
  expect([...thread].sort()).toEqual(ids.flatMap((id) => [`assistant ${id}`, `tool ${id}`]).sort());
});

it("a save that fails is logged, never thrown", async () => {
  (mockDb.runMessage as unknown as Record<string, unknown>).create = async () => { throw new Error("the database is away"); };
  await expect(addToThread(RUN, call("c1"), "test")).resolves.toBeUndefined();
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining(RUN), "the database is away");
});
