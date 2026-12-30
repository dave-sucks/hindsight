/**
 * run-thread.turn.test.ts — a chat turn reads and saves against the run's
 * saved thread, never the browser's half copy of an answer (ER-114).
 *
 * Dec 8: the owner asked the chat to send one stock to the Writer and watch
 * another, pressed Stop while it worked, and wrote again. The server had
 * finished the turn (the Writer dispatched, the watch made) and saved it; the
 * browser held only the start of that answer, still streaming. The next turn
 * was saved from the browser's copy, so the half answer overwrote the whole
 * one, and the model, sent the half answer, offered to do both again.
 *
 * Through the real turnOnThread and saveTurn, with the database stood in for.
 */
import type { UIMessage } from "ai";
import type { RunStep } from "@/lib/agent/run-thread";

const user = (id: string, text: string): UIMessage => ({ id, role: "user", parts: [{ type: "text", text }] });
const said = (id: string, text: string): UIMessage => ({ id, role: "assistant", parts: [{ type: "text", text, state: "done" }] });

// Turns 1–4 as the browser sent them and the earlier saves kept them.
const u0 = user("u0", "What's on my watchlist?");
const a1 = said("a1", "Two stocks: ICE and ANET.");
const u2 = user("u2", "How does ICE look?");
const a3 = said("a3", "Its base is intact.");
const u4 = user("u4", "Send ICE to the Writer and watch ANET.");

// Turn 5 as the server finished it: its own messages, the tool calls with their results.
const turn5 = [
  { role: "assistant", content: [{ type: "tool-call", toolCallId: "c1", toolName: "dispatch_thesis_research", input: { ticker: "ICE" } }] },
  { role: "tool", content: [{ type: "tool-result", toolCallId: "c1", toolName: "dispatch_thesis_research", output: { type: "json", value: { summary: "ICE sent to the Writer" } } }] },
  { role: "assistant", content: [{ type: "text", text: "Sent ICE to the Writer and put ANET on the watchlist." }] },
];

// The browser's copy of turn 5 after the Stop: the start of its thinking, still streaming.
const a5Half: UIMessage = { id: "a5", role: "assistant", parts: [{ type: "reasoning", text: "The owner wants", state: "streaming" }] };
const u6 = user("u6", "Did that go through?");

// Turn 6's answer, from the server's stream.
const turn6 = [{ role: "assistant", content: [{ type: "text", text: "Yes: ICE is with the Writer and ANET is watched." }] }];

const savedAfterTurn5 = [u0, a1, u2, a3, u4, ...turn5];
const sentWithStop = [u0, a1, u2, a3, u4, a5Half, u6];

async function load() {
  let mod: typeof import("@/lib/agent/run-thread") | undefined;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    mod = await import("@/lib/agent/run-thread");
  });
  return mod!;
}

/** The real saveTurn against a thread saved as `saved` when the turn ends; returns what it wrote. */
async function saveTurnOver(saved: unknown[] | null, sent: UIMessage[], answer: unknown[], steps: RunStep[] = []) {
  const created: Array<{ runId: string; role: string; content: string }> = [];
  const locked: string[] = [];
  const tx = {
    $queryRaw: async (strings: TemplateStringsArray, runId: string) => (locked.push(`${strings.join("?")}|${runId}`), []),
    runMessage: {
      findMany: async () => (saved ? [{ role: "thread", content: JSON.stringify(saved) }] : []),
      deleteMany: async () => ({ count: 1 }),
      create: async ({ data }: { data: { runId: string; role: string; content: string } }) => (created.push(data), data),
    },
  };
  let mod: typeof import("@/lib/agent/run-thread") | undefined;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: { $transaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx) } }));
    mod = await import("@/lib/agent/run-thread");
  });
  await mod!.saveTurn("run1", sent, { messages: answer, steps }, "test");
  expect(locked).toHaveLength(1);
  expect(locked[0]).toMatch(/FOR UPDATE\|run1$/);
  expect(created).toHaveLength(1);
  expect(created[0]).toMatchObject({ runId: "run1", role: "thread" });
  // What this turn adds carries the time it was said (`stamped`); a message saved before keeps what it had, and this
  // turn's may land before a later turn's. The messages are compared without the time.
  const written = JSON.parse(created[0].content) as Array<Record<string, unknown>>;
  expect(written.some((m) => typeof (m.metadata as { createdAt?: unknown } | undefined)?.createdAt === "string")).toBe(true);
  return written.map(({ metadata, ...m }) => (metadata && Object.keys(metadata as object).length > 1 ? { ...m, metadata: Object.fromEntries(Object.entries(metadata as object).filter(([k]) => k !== "createdAt")) } : m)) as unknown[];
}

const words = (ms: UIMessage[]) => ms.filter((m) => m.role === "user").map((m) => m.parts.map((p) => (p.type === "text" ? p.text : "")).join(""));
const streaming = (ms: unknown[]) => JSON.stringify(ms).includes('"streaming"');

describe("a turn after a Stop (Dec 8)", () => {
  it("the model reads the server's whole turn 5, not the browser's half copy", async () => {
    const { turnOnThread } = await load();
    const on = turnOnThread(savedAfterTurn5, sentWithStop);
    expect(on.new).toEqual([u6]);
    expect(words(on.history)).toEqual([u0, u2, u4, u6].map((m) => (m.parts[0] as { text: string }).text));
    const dispatch = on.history.flatMap((m) => m.parts).find((p) => p.type === "tool-dispatch_thesis_research") as { state?: string; output?: unknown } | undefined;
    expect(dispatch).toMatchObject({ state: "output-available", output: { summary: "ICE sent to the Writer" } });
    expect(streaming(on.history)).toBe(false);
  });

  it("saves the thread, the new message, then this turn: turn 5 kept whole", async () => {
    const thread = await saveTurnOver(savedAfterTurn5, sentWithStop, turn6);
    expect(thread).toEqual([...savedAfterTurn5, u6, ...turn6]);
    expect(streaming(thread)).toBe(false);
  });

  it("a message sent before turn 5 was saved: the model reads it without the half copy, and the save lands after turn 5 with no copy of it", async () => {
    const { turnOnThread } = await load();
    const savedBefore = [u0, a1, u2, a3];
    const on = turnOnThread(savedBefore, sentWithStop);
    expect(on.new).toEqual([u4, u6]);
    expect(streaming(on.history)).toBe(false);
    // By the end of turn 6, turn 5 has saved; this turn goes after it.
    const thread = await saveTurnOver(savedAfterTurn5, sentWithStop, turn6);
    expect(thread).toEqual([...savedAfterTurn5, u6, ...turn6]);
    expect(thread.filter((m) => m === u4 || (m as UIMessage).id === "u4")).toHaveLength(1);
  });

  it("a thread saved by a server run (its opening a plain user message) is continued the same way", async () => {
    const { turnOnThread } = await load();
    const saved = [{ role: "user", content: u0.parts.map((p) => (p as { text: string }).text).join("") }, ...turn5];
    const on = turnOnThread(saved, [u0, a5Half, u2]);
    expect(on.new).toEqual([u2]);
    expect(streaming(on.history)).toBe(false);
  });
});

describe("a turn that ends after a later one was saved", () => {
  it("Stop on turn 5, turn 6 sent and finished first: turn 5's answer goes after its own message, and turn 6 is kept", async () => {
    // Turn 6 read [u0..a3], then u4 and u6 (the half copy left out), and saved first.
    const savedByTurn6 = [u0, a1, u2, a3, u4, u6, ...turn6];
    const thread = await saveTurnOver(savedByTurn6, [u0, a1, u2, a3, u4], turn5);
    expect(thread).toEqual([u0, a1, u2, a3, u4, ...turn5, u6, ...turn6]);
  });
});

describe("when the browser's messages are the conversation", () => {
  it("no thread yet: the browser's messages, saved with this turn after them", async () => {
    const { turnOnThread } = await load();
    expect(turnOnThread(null, [u0])).toEqual({ history: [u0], new: null });
    expect(await saveTurnOver(null, [u0], turn6)).toEqual([u0, ...turn6]);
  });

  it("an edited earlier message: the browser's branch replaces the thread", async () => {
    const { turnOnThread } = await load();
    const edited = [u0, a1, user("u2b", "How does ANET look?")];
    expect(turnOnThread(savedAfterTurn5, edited)).toEqual({ history: edited, new: null });
    expect(await saveTurnOver(savedAfterTurn5, edited, turn6)).toEqual([...edited, ...turn6]);
  });

  it("a reload of the last answer (no new message): the browser's messages, as before", async () => {
    const { turnOnThread } = await load();
    const reload = [u0, a1, u2, a3, u4];
    expect(turnOnThread(savedAfterTurn5, reload)).toEqual({ history: reload, new: null });
  });
});

describe("the route", () => {
  it("reads the saved thread for the model and saves the turn through saveTurn", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const src = require("fs").readFileSync(require("path").join(process.cwd(), "app/api/agent/[mode]/route.ts"), "utf8") as string;
    expect(src).toMatch(/turnOnThread\(await loadSavedThread\(runId!\), sent\)/);
    expect(src).toMatch(/historyForModel\(hideOldLookups\(history, askedAt\)/);
    expect(src).toMatch(/historyForModel\(history, tools/);
    expect(src).toMatch(/saveTurn\(runId!, sent, \{ messages: response\?\.messages \? asksSaved\(response\.messages, askOf\) : response\?\.messages, steps: \[\.\.\.steps, \{ toolResults: ran \}\] \}/);
    expect(src).not.toMatch(/saveRunThread/);
  });
});
