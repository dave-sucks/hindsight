/**
 * A chat reopened from the database with the model's own web search in it.
 *
 * The search is run by the model's provider, so its result is saved inside
 * the assistant message, beside its call, not in a tool message. Reopened,
 * the call must come back answered and marked as the provider's, or the next
 * message fails with "Tool result is missing for tool call srvtoolu_…".
 */

import { convertToModelMessages } from "ai";
import { convertPersistedToUIMessages } from "./convert-messages";

const SEARCH_ID = "srvtoolu_01K4hxvqReSJ2EA6h8CYpjME";
const RESULTS = [{ url: "https://example.com/micron", title: "Micron earnings due Dec. 17", pageAge: "2 days ago", encryptedContent: "abc" }];

const STORED_THREAD: unknown[] = [
  { id: "u1", role: "user", parts: [{ type: "text", text: "What about MU?" }] },
  {
    role: "assistant",
    content: [
      { type: "text", text: "Looking at what's expected." },
      { type: "tool-call", toolCallId: SEARCH_ID, toolName: "web_search", input: { query: "Micron earnings expectations" }, providerExecuted: true },
      { type: "tool-result", toolCallId: SEARCH_ID, toolName: "web_search", output: { type: "json", value: RESULTS } },
      { type: "text", text: "Expectations are high." },
    ],
  },
];

describe("the model's own web search in a reopened chat", () => {
  const messages = convertPersistedToUIMessages(STORED_THREAD);
  const search = messages
    .flatMap((m) => m.parts as unknown as Record<string, unknown>[])
    .find((p) => p.toolCallId === SEARCH_ID);

  it("comes back answered, with its results", () => {
    expect(search).toMatchObject({ type: "tool-web_search", state: "output-available", output: RESULTS, providerExecuted: true });
  });

  it("goes back to the model as a call with its result", async () => {
    const model = await convertToModelMessages(messages);
    const parts = model.flatMap((m) => (Array.isArray(m.content) ? (m.content as Record<string, unknown>[]) : []));
    expect(parts.filter((p) => p.toolCallId === SEARCH_ID).map((p) => p.type)).toEqual(["tool-call", "tool-result"]);
  });

  it("keeps the flag when the reopened chat is saved and reopened again", () => {
    const again = convertPersistedToUIMessages(messages as unknown[]);
    const part = again.flatMap((m) => m.parts as unknown as Record<string, unknown>[]).find((p) => p.toolCallId === SEARCH_ID);
    expect(part).toMatchObject({ state: "output-available", providerExecuted: true });
  });
});

describe("a search beside a call to one of our tools", () => {
  it("is answered in the next assistant message, and the call still gets its pages", () => {
    const messages = convertPersistedToUIMessages([
      { role: "assistant", content: [
        { type: "tool-call", toolCallId: SEARCH_ID, toolName: "web_search", input: { query: "Micron earnings expectations" }, providerExecuted: true },
        { type: "tool-call", toolCallId: "toolu_1", toolName: "get_stocks", input: {} },
      ] },
      { role: "tool", content: [{ type: "tool-result", toolCallId: "toolu_1", toolName: "get_stocks", output: { type: "json", value: { ok: true } } }] },
      { role: "assistant", content: [
        { type: "tool-result", toolCallId: SEARCH_ID, toolName: "web_search", output: { type: "json", value: RESULTS } },
        { type: "text", text: "Expectations are high." },
      ] },
    ]);
    expect(messages[0].parts[0]).toMatchObject({ type: "tool-web_search", state: "output-available", output: RESULTS });
  });
});

describe("the model's own web search in a chat's later turn", () => {
  it("goes back to Anthropic with its result when the chat hides its old lookups", async () => {
    const { hideOldLookups } = await import("./old-lookups");
    const hidden = hideOldLookups(convertPersistedToUIMessages(STORED_THREAD), new Date("2030-01-01T00:00:00Z"));
    const model = await convertToModelMessages(hidden);
    const result = model
      .flatMap((m) => (Array.isArray(m.content) ? (m.content as Array<{ type: string; toolCallId?: string; output?: { type: string; value: unknown } }>) : []))
      .find((p) => p.type === "tool-result" && p.toolCallId === SEARCH_ID);
    // Anthropic's provider drops a search result that isn't its own JSON, and the API then refuses the call left without one.
    expect(result?.output).toEqual({ type: "json", value: RESULTS });
  });
});
