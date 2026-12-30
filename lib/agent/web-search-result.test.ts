/**
 * The model's own web searches on a run's page. Both providers' replies are as the threads store them: Anthropic's is
 * the pages (the query is the call's), OpenAI's the query and the pages with an empty call. Before, every one read
 * "Complete", and a run's second OpenAI search in a row was dropped as a repeat of the first.
 */
import { callBlocks, type CallPart } from "./tool-call-blocks";
import { normalizeToolResult } from "./tool-result";

const search = (args: Record<string, unknown>, result: unknown): CallPart => ({ type: "tool-call", toolName: "web_search", args, result }) as CallPart;
const openai = (query: string, ...urls: string[]) => search({}, { action: { type: "search", query }, sources: urls.map((url) => ({ type: "url", url })) });

describe("a web search says what it looked for and links its pages", () => {
  it("Anthropic's: the call's query, each page by its title", () => {
    const r = normalizeToolResult("web_search", [{ type: "web_search_result", url: "https://www.hiive.com/securities/spacex-stock", title: "SpaceX Stock", pageAge: "421 days ago", encryptedContent: "abc" }], { query: "SpaceX IPO ticker" });
    expect(r).toMatchObject({ ok: true, progressLabel: 'Searching the web for "SpaceX IPO ticker"', data: { items: [{ kind: "generic", text: "SpaceX IPO ticker" }] } });
    expect(r.sources).toEqual([{ provider: "hiive.com", title: "SpaceX Stock", url: "https://www.hiive.com/securities/spacex-stock" }]);
  });

  it("OpenAI's: the reply's query, each page by its address; what isn't a web address is no link", () => {
    const part = openai("China chips law ASML", "https://apnews.com/article/17a5", "javascript:alert(1)");
    const r = normalizeToolResult("web_search", part.result, part.args);
    expect(r).toMatchObject({ ok: true, summary: "China chips law ASML" });
    expect(r.sources).toEqual([{ provider: "apnews.com", title: "apnews.com/article/17a5", url: "https://apnews.com/article/17a5" }]);
  });

  it("a page it opened names the site; a search that failed says so", () => {
    expect(normalizeToolResult("web_search", { action: { type: "openPage", url: "https://www.sec.gov/a" } })).toMatchObject({ ok: true, progressLabel: "Opening sec.gov", sources: [{ url: "https://www.sec.gov/a" }] });
    expect(normalizeToolResult("web_search", { type: "web_search_tool_result_error", errorCode: "max_uses_exceeded" })).toMatchObject({ ok: false, error: "The web search didn't run (max uses exceeded)." });
  });

  it("a search saved by our old tool still draws as it was", () => {
    expect(normalizeToolResult("web_search", { summary: "MU rose.", _sources: [], data: {} })).toMatchObject({ ok: true, summary: "MU rose." });
  });
});

describe("searches side by side", () => {
  it("are one group with each search in it, though every OpenAI call is empty", () => {
    const { blocks } = callBlocks([openai("MU news"), openai("GEV news"), openai("GEV news")], 0, 2, null, new Set());
    expect(blocks.map((b) => (b.kind === "group" ? [b.groupId, b.parts.length] : b.kind))).toEqual([["Searching the web", 2]]);
  });
});
