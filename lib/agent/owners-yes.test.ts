/**
 * owners-yes.test.ts — the owner's yes in his chat, carried by the AI SDK's own tool approval: how a call knows he
 * approved it, how its question reaches the page and the saved thread, and how his answer is read on the next request.
 */
import type { ModelMessage, UIMessage, UIMessageChunk } from "ai";
import { NOT_ANSWERED, answersOn, askPart, asksIn, asksSaved, ownerIsThere, unansweredAsDenied, withAnswers, withAsks, yesGiven } from "./owners-yes";

const ASK = { ask: `Take off EME's "Stop watching if below $520"?`, why: "No line under it until the report is out." };
const askOf = (id: string) => (id === "c1" ? ASK : undefined);

const asked = (approved: boolean | null): ModelMessage[] => [
  { role: "user", content: "Take EME's line off." },
  { role: "assistant", content: [{ type: "tool-call", toolCallId: "c1", toolName: "edit_triggers", input: {} }, { type: "tool-approval-request", approvalId: "a1", toolCallId: "c1" }] },
  ...(approved === null ? [] : [{ role: "tool", content: [{ type: "tool-approval-response", approvalId: "a1", approved }] } as ModelMessage]),
];

describe("yesGiven: the SDK's own record of his Approve on this call", () => {
  it("true only for an approved response to this call's request", () => {
    expect(yesGiven(asked(true), "c1")).toBe(true);
    expect(yesGiven(asked(false), "c1")).toBe(false);
    expect(yesGiven(asked(null), "c1")).toBe(false);
    expect(yesGiven(asked(true), "c2")).toBe(false);
    expect(yesGiven(undefined, "c1")).toBe(false);
    expect(yesGiven(asked(true), undefined)).toBe(false);
  });
});

it("only his chat asks", () => {
  expect(ownerIsThere({ runMode: "PRINCIPAL_CHAT" })).toBe(true);
  for (const runMode of ["MORNING_PLAN", "INTRADAY_TACTICAL", "RESEARCH_RUN", undefined]) expect(ownerIsThere({ runMode })).toBe(false);
});

describe("the question beside the call", () => {
  it("the stream puts it right after the approval request, keyed by the call's id", async () => {
    const chunks: UIMessageChunk[] = [
      { type: "tool-input-available", toolCallId: "c1", toolName: "edit_triggers", input: {} },
      { type: "tool-approval-request", approvalId: "a1", toolCallId: "c1" },
      { type: "tool-approval-request", approvalId: "a2", toolCallId: "c9" },
    ];
    const out: UIMessageChunk[] = [];
    const reader = withAsks(new ReadableStream<UIMessageChunk>({ start: (c) => (chunks.forEach((x) => c.enqueue(x)), c.close()) }), askOf).getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) out.push(r.value);
    expect(out).toEqual([chunks[0], chunks[1], askPart("c1", ASK), chunks[2]]);
  });

  it("the saved thread keeps it on the approval request", () => {
    const saved = asksSaved(asked(null), askOf) as Array<{ content: unknown }>;
    expect(saved[1].content).toEqual([expect.objectContaining({ type: "tool-call" }), { type: "tool-approval-request", approvalId: "a1", toolCallId: "c1", ask: ASK }]);
    expect(saved[0]).toEqual(asked(null)[0]);
  });

  it("the page reads it back from assistant-ui's data parts", () => {
    const content = [{ type: "tool-call", toolCallId: "c1" }, { type: "data", name: "owners-ask", data: { toolCallId: "c1", ...ASK } }, { type: "data", name: "book", data: {} }];
    expect(asksIn(content)).toEqual(new Map([["c1", ASK]]));
  });
});

const tool = (state: string, approval?: object) => ({ type: "tool-edit_triggers", toolCallId: "c1", input: {}, state, ...(approval ? { approval } : {}) });
const msg = (role: "user" | "assistant", ...parts: object[]): UIMessage => ({ id: `${role}-${parts.length}`, role, parts: parts as UIMessage["parts"] });

describe("his answer on the next request", () => {
  it("answersOn reads each Approve or Deny on the page's last message", () => {
    const last = msg("assistant", tool("approval-responded", { id: "a1", approved: false, reason: "Keep it." }));
    expect(answersOn(last)).toEqual(new Map([["a1", { approved: false, reason: "Keep it." }]]));
    expect(answersOn(msg("user", { type: "text", text: "hi" }))).toEqual(new Map());
  });

  it("withAnswers puts them on the thread's waiting calls; null when none waits on them", () => {
    const thread = [msg("user", { type: "text", text: "Take it off." }), msg("assistant", tool("approval-requested", { id: "a1" }))];
    const answered = withAnswers(thread, new Map([["a1", { approved: true }]]));
    expect(answered![1].parts[0]).toEqual(tool("approval-responded", { id: "a1", approved: true }));
    expect(withAnswers(thread, new Map([["zz", { approved: true }]]))).toBeNull();
    expect(withAnswers(thread, new Map())).toBeNull();
  });

  it("a call he left waiting to write a new message reads as a no", () => {
    const thread = [msg("user", { type: "text", text: "Take it off." }), msg("assistant", tool("approval-requested", { id: "a1" })), msg("user", { type: "text", text: "Never mind." })];
    expect(unansweredAsDenied(thread)[1].parts[0]).toEqual(tool("output-denied", { id: "a1", approved: false, reason: NOT_ANSWERED }));
    // Still waiting on him, with nothing written after it: it stays a question.
    expect(unansweredAsDenied(thread.slice(0, 2))[1].parts[0]).toEqual(tool("approval-requested", { id: "a1" }));
  });
});
