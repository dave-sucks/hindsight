/**
 * The tools as each API gets them. Asked live on 2026-11-30 with get_sec_filings's search and
 * read fields: on OpenAI's Responses API with no `strict` on the tool, gpt-5.4 filled `read`
 * with "000000000000000000" (twice), so the tool read a filing that doesn't exist instead of
 * searching, as on all 48 trigger-run calls in 14 days; with `strict: false`, and on Chat
 * Completions, it sent only `symbol`.
 */
jest.mock("@/lib/agent/run-requests", () => ({ saveRequestRecord: jest.fn() }));
import { generateText, tool } from "ai";
import { z } from "zod";
import { createAnthropic } from "@ai-sdk/anthropic";
import { openai } from "@ai-sdk/openai";
import { anthropicThinking, toolsForModel } from "./model";
import { MODES } from "./modes";

const search = tool({ description: "Search a company's SEC filings, or read one.", inputSchema: z.object({ symbol: z.string().optional(), read: z.string().min(18).optional() }) });
const webSearch = openai.tools.webSearch({});

describe("toolsForModel", () => {
  it("on OpenAI's Responses API each function tool says strict: false, and the provider's own tools are left as they are", () => {
    const out = toolsForModel("gpt-5.4", undefined, { get_sec_filings: search, web_search: webSearch });
    expect(out.get_sec_filings).toMatchObject({ strict: false, description: search.description });
    expect(out.web_search).toBe(webSearch);
  });

  it("Chat Completions and Anthropic get the tools unchanged", () => {
    const tools = { get_sec_filings: search };
    expect(toolsForModel("gpt-5.4", "chat", tools)).toBe(tools);
    expect(toolsForModel("claude-sonnet-4-6", undefined, tools)).toBe(tools);
  });
});

describe("the chat's request to Claude", () => {
  it("Sonnet 5.5 gets adaptive thinking at the chat's effort, never a token budget (it answers one with a 400), and its full output room", async () => {
    let body: Record<string, unknown> = {};
    const provider = createAnthropic({
      apiKey: "test",
      fetch: async (_url, init) => {
        body = JSON.parse(String(init?.body));
        const reply = { id: "msg_1", type: "message", role: "assistant", model: MODES.principal.model, content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } };
        return new Response(JSON.stringify(reply), { status: 200, headers: { "content-type": "application/json" } });
      },
    });
    await generateText({ model: provider(MODES.principal.model), prompt: "Hello.", tools: { get_sec_filings: search }, providerOptions: anthropicThinking(MODES.principal.effort!) });
    expect(body).toMatchObject({
      model: "claude-sonnet-5-5",
      max_tokens: 128_000,
      thinking: { type: "adaptive", display: "summarized", block_binding: { prefix_mismatch_behavior: "drop_block" } },
      output_config: { effort: "medium" },
    });
  });
});
