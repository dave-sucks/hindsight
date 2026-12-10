/**
 * The Writer gets what the chat found (2026-11-13): the chat's web searches
 * on the stock, each result's title and link (the model's own search since
 * ER-132, Dec 10). Nothing the Writer's own pull fetches (the
 * news, filings, the calendars, the quote, our trades on the stock).
 *
 * Two real chats, each as the dispatch tool received it: the saved thread up
 * to the dispatch, converted the way the chat route converts it
 * (convertToModelMessages with the chat's tools).
 * - PRAX, 2026-11-13 (cmwehwgvo000008jqgsmkskq9): read the catalyst
 *   calendar, 13D filings, the movers and nine stocks' data, and ran no web
 *   search. Cut to those calls (chat-found-prax-2026-11-13.json).
 * - AAOI, 2026-11-08 (cmw70zke9000208l0f6xs8mvd): one web search on AAOI,
 *   on our Perplexity tool, deleted Dec 10 (ER-132): its results are not the
 *   model's own search's list, so they are not carried
 *   (chat-found-aaoi-2026-11-08.json).
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import type { ModelMessage } from "ai";
import prax from "@/lib/agent/__fixtures__/chat-found-prax-2026-11-13.json";
import aaoi from "@/lib/agent/__fixtures__/chat-found-aaoi-2026-11-08.json";
import { chatFindings, CHAT_FOUND_MAX } from "@/lib/agent/thesis-research/chat-findings";
import { defineTool } from "@/lib/agent/define-tool";
import { z } from "zod";

const praxChat = (prax as unknown as { messages: ModelMessage[] }).messages;
const aaoiChat = (aaoi as unknown as { messages: ModelMessage[] }).messages;
const call = (id: string, toolName: string, input: unknown): ModelMessage => ({ role: "assistant", content: [{ type: "tool-call", toolCallId: id, toolName, input }] });
const result = (id: string, toolName: string, data: unknown): ModelMessage => ({ role: "tool", content: [{ type: "tool-result", toolCallId: id, toolName, output: { type: "json", value: { summary: "", data } as never } }] });
// The model's own search's result, as Anthropic hands it back: a list of pages, each its title and link.
const page = (title: string, url = `https://example.com/${title.length}`) => ({ type: "web_search_result", title, url, encryptedContent: "…" });
const search = (id: string, query: string, results: unknown[]): ModelMessage[] => [
  call(id, "web_search", { query }),
  { role: "tool", content: [{ type: "tool-result", toolCallId: id, toolName: "web_search", output: { type: "json", value: results as never } }] },
];

describe("two real chats, as the Writer gets them", () => {
  it("PRAX: the chat read the news, the PDUFA row, filings and movers, all of which the Writer pulls itself, so nothing is carried", () => {
    expect(chatFindings("PRAX", praxChat)).toBeNull();
  });

  it("AAOI: the chat's one search was our deleted Perplexity tool's, not the model's own list, so nothing is carried", () => {
    expect(chatFindings("AAOI", aaoiChat)).toBeNull();
  });

  it("the model's own search on the stock: each result's title and link", () => {
    const m = search("a", "AAOI Q3 2026 guidance", [page("AAOI Q3 earnings call highlights", "https://finance.yahoo.com/aaoi-q3"), page("Optical stocks rally", "https://example.com/optical")]);
    expect(chatFindings("AAOI", m)).toBe('### web_search "AAOI Q3 2026 guidance"\n- AAOI Q3 earnings call highlights · https://finance.yahoo.com/aaoi-q3\n- Optical stocks rally · https://example.com/optical');
  });
});

describe("the rules", () => {
  it("a ticker that is also a word is matched as written, never upper-cased", () => {
    const m = search("a", "software stocks to watch now", [page("Stocks rise now on rate hopes", "https://e.com/1"), page("$NOW beats on subscriptions", "https://e.com/2")]);
    expect(chatFindings("NOW", m)).toBe('### web_search "software stocks to watch now"\n- $NOW beats on subscriptions · https://e.com/2');
    expect(chatFindings("ON", m)).toBeNull();
    expect(chatFindings("NOW", search("b", "NOW guidance raise", [page("Guidance raised", "https://e.com/3")]))).toBe('### web_search "NOW guidance raise"\n- Guidance raised · https://e.com/3');
  });

  it("the pull's own tools are never carried, our trade results included (the Writer's data block has them)", () => {
    const m = [
      call("t", "read_trade_results", { ticker: "AAOI" }),
      result("t", "read_trade_results", { items: [{ kind: "ticker", ticker: "AAOI", text: "Sold 2026-10-02 at the stop, −8.1%" }, { kind: "ticker", ticker: "MU", text: "won" }] }),
      call("n", "get_stock_data", { ticker: "AAOI" }),
      result("n", "get_stock_data", { news: [{ headline: "AAOI news" }] }),
      call("c", "get_catalyst_calendar", {}),
      result("c", "get_catalyst_calendar", { events: [{ ticker: "AAOI", kind: "EARNINGS", eventDate: "2027-02-25" }] }),
    ];
    expect(chatFindings("AAOI", m)).toBeNull();
  });

  it("nothing on the stock is no section; a long one is cut at the cap, newest kept", () => {
    expect(chatFindings("ZZZ", aaoiChat)).toBeNull();
    const big = Array.from({ length: 40 }, (_, i) => search(`c${i}`, `AAOI item ${i}`, [page(`item ${i} `.padEnd(400, "x"))])).flat();
    const out = chatFindings("AAOI", big)!;
    expect(out.length).toBeLessThanOrEqual(CHAT_FOUND_MAX);
    expect(out.startsWith('### web_search "AAOI item 39"')).toBe(true);
  });

  it("a tool gets the conversation it was called in, as the AI SDK hands it over", async () => {
    let seen: unknown;
    const t = defineTool({ description: "probe", schema: z.object({}), ui: "tool-ui", execute: async (_args, _ctx, c) => ((seen = c?.messages), { summary: "", data: {} }) });
    const instance = t({ runId: "r", groupId: (g: string) => g } as never) as unknown as { execute: (a: unknown, o: unknown) => Promise<unknown> };
    await instance.execute({}, { toolCallId: "x", messages: aaoiChat });
    expect(seen).toBe(aaoiChat);
  });
});
