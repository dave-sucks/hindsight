/**
 * A saved chat thread with a call that asked for the owner's yes (lib/agent/owners-yes.ts), replayed and continued:
 * a reload still asks the same question; an answered one replays approved (its result) or denied (his reason); his
 * Approve or Deny continues the saved thread with no new message; and a question he left to write a new message
 * reads as a no, so the model is never sent a call with no answer.
 *
 * Through the real convertPersistedToUIMessages, turnOnThread and the SDK's convertToModelMessages.
 */
import { convertToModelMessages, type UIMessage } from "ai";
import { convertPersistedToUIMessages } from "./convert-messages";
import { NOT_ANSWERED } from "./owners-yes";

jest.mock("@/lib/prisma", () => ({ prisma: {} }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { turnOnThread } = require("./run-thread") as typeof import("./run-thread");

const ASK = { ask: `Take off EME's "Stop watching if below $520 · only on the close"?`, why: "No line under it until the report is out." };
const INPUT = { thesis_id: "eme", remove: [{ id: "sw", reason: "No line under it until the report is out." }] };
const owner = (id: string, text: string): UIMessage => ({ id, role: "user", parts: [{ type: "text", text }] });
const u0 = owner("u0", "Take EME's Stop watching line off.");

// Turn 1 as the server saved it: the call, its approval request with its question, and nothing after.
const asking = [
  u0,
  {
    role: "assistant",
    content: [
      { type: "text", text: "Taking it off." },
      { type: "tool-call", toolCallId: "c1", toolName: "edit_triggers", input: INPUT },
      { type: "tool-approval-request", approvalId: "a1", toolCallId: "c1", ask: ASK },
    ],
  },
];
// Turn 2 after his Approve: the SDK's run of the call, then the answer.
const approved = [
  ...asking,
  { role: "tool", content: [{ type: "tool-result", toolCallId: "c1", toolName: "edit_triggers", output: { type: "json", value: { ok: true, summary: "Removed." } } }] },
  { role: "assistant", content: [{ type: "text", text: "Done: the line is off." }] },
];
// Turn 2 after his Deny.
const denied = [
  ...asking,
  { role: "tool", content: [{ type: "tool-result", toolCallId: "c1", toolName: "edit_triggers", output: { type: "execution-denied", reason: "Keep it." } }] },
  { role: "assistant", content: [{ type: "text", text: "Left it on." }] },
];

type Part = { type: string; state?: string; approval?: { id: string; approved?: boolean; reason?: string }; output?: unknown; data?: unknown };
const partsOf = (ms: UIMessage[]) => ms.flatMap((m) => m.parts as Part[]);
const call = (ms: UIMessage[]) => partsOf(ms).find((p) => p.type === "tool-edit_triggers")!;
const ask = (ms: UIMessage[]) => partsOf(ms).find((p) => p.type === "data-owners-ask");

describe("a saved thread replays the owner's yes as it stands", () => {
  it("waiting: the call still asks, its question beside it", () => {
    const ms = convertPersistedToUIMessages(asking);
    expect(call(ms)).toMatchObject({ state: "approval-requested", approval: { id: "a1" } });
    expect(ask(ms)).toEqual({ type: "data-owners-ask", id: "c1", data: { toolCallId: "c1", ...ASK } });
  });

  it("approved: the call's result, marked approved", () => {
    const ms = convertPersistedToUIMessages(approved);
    expect(call(ms)).toMatchObject({ state: "output-available", approval: { id: "a1", approved: true }, output: { ok: true, summary: "Removed." } });
    expect(ask(ms)).toBeDefined();
  });

  it("denied: his no, with his reason", () => {
    expect(call(convertPersistedToUIMessages(denied))).toMatchObject({ state: "output-denied", approval: { id: "a1", approved: false, reason: "Keep it." } });
  });

  it("left waiting when he wrote again: a no, and the model reads a result for every call", async () => {
    const ms = convertPersistedToUIMessages([...asking, owner("u2", "Never mind, what's on my watchlist?")]);
    expect(call(ms)).toMatchObject({ state: "output-denied", approval: { id: "a1", approved: false, reason: NOT_ANSWERED } });
    const model = await convertToModelMessages(ms);
    const results = model.flatMap((m) => (m.role === "tool" ? m.content : [])).filter((p) => p.type === "tool-result");
    expect(results).toEqual([expect.objectContaining({ toolCallId: "c1", output: { type: "error-text", value: NOT_ANSWERED } })]);
  });
});

describe("his answer continues the saved thread", () => {
  // The page's copy after he pressed Approve: the same message from him, the asking message with his answer on it.
  const answered = (yes: boolean): UIMessage[] => [
    u0,
    { id: "a", role: "assistant", parts: [{ type: "tool-edit_triggers", toolCallId: "c1", input: INPUT, state: "approval-responded", approval: { id: "a1", approved: yes, ...(yes ? {} : { reason: "Keep it." }) } } as unknown as UIMessage["parts"][number]] },
  ];

  it("Approve: the model reads the saved thread with his yes on the call; nothing new to save before the answer", async () => {
    const on = turnOnThread(asking, answered(true));
    expect(on.new).toEqual([]);
    expect(call(on.history)).toMatchObject({ state: "approval-responded", approval: { id: "a1", approved: true } });
    // What the SDK reads to run the approved call before its first step.
    const model = await convertToModelMessages(on.history);
    expect(model.at(-1)).toEqual({ role: "tool", content: [expect.objectContaining({ type: "tool-approval-response", approvalId: "a1", approved: true })] });
  });

  it("Deny: the same, with his no and his reason", async () => {
    const on = turnOnThread(asking, answered(false));
    const model = await convertToModelMessages(on.history);
    expect(model.at(-1)).toEqual({ role: "tool", content: [expect.objectContaining({ type: "tool-approval-response", approvalId: "a1", approved: false, reason: "Keep it." })] });
  });

  it("a new message with the question still waiting: the saved thread, the question read as a no", () => {
    const on = turnOnThread(asking, [u0, { id: "a", role: "assistant", parts: [{ type: "text", text: "Taking it off." }] }, owner("u2", "Never mind.")]);
    expect(on.new).toEqual([owner("u2", "Never mind.")]);
    expect(call(on.history)).toMatchObject({ state: "output-denied", approval: { reason: NOT_ANSWERED } });
  });
});
