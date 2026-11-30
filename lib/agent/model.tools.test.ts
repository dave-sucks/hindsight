/**
 * The tools as each API gets them. Asked live on 2026-11-30 with get_sec_filings's search and
 * read fields: on OpenAI's Responses API with no `strict` on the tool, gpt-5.4 filled `read`
 * with "000000000000000000" (twice), so the tool read a filing that doesn't exist instead of
 * searching, as on all 48 trigger-run calls in 14 days; with `strict: false`, and on Chat
 * Completions, it sent only `symbol`.
 */
jest.mock("@/lib/agent/run-requests", () => ({ saveRequestRecord: jest.fn() }));
import { tool } from "ai";
import { z } from "zod";
import { openai } from "@ai-sdk/openai";
import { toolsForModel } from "./model";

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
