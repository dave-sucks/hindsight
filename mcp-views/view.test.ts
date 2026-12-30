/**
 * The in-chat view draws a tool's result as the run page does, from the same components, and never offers a trade's
 * answer. The resource hands the server its address, its HTML and what the host must allow.
 */
// As the bundle does: the router is the view's own (mcp-views/vite.config.ts).
jest.mock("next/navigation", () => jest.requireActual("./src/shims/next-navigation"));

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ToolResult } from "@/lib/agent/tool-result";
import { VIEW_RESOURCE_DOMAINS } from "./contract";
import { FIXTURES, type Fixture } from "./dev/fixtures";
import { hindsightOrigin, resourceOf, viewResource } from "./resource";
import { ThesisPage, thesisText } from "./src/ThesisPage";
import { View, type ViewProps } from "./src/View";

const draw = (props: Partial<ViewProps>) => renderToStaticMarkup(createElement(View, { payload: null, state: "done", ...props }));
const drawn = ({ args, ...payload }: Fixture, more: Partial<ViewProps> = {}) => draw({ payload, args, ...more });
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>.*?<\/button>/g)].map((m) => m[0]);

describe("the rows (tool-ui)", () => {
  it("a waiting trade is its card, open, with a link to it and no way to answer it", () => {
    const html = drawn(FIXTURES.proposal);
    expect(html).toContain("Proposal · Sell 12 shares");
    expect(html).toContain('href="/stocks/NVDA"');
    expect(html).toContain("Open in Hindsight");
    for (const word of ["Approve", "Accept", "Reject", "Decline"]) expect({ word, shown: html.includes(word) }).toEqual({ word, shown: false });
  });
  it("a card saved without its row is the line, with the same link", () => {
    const html = drawn(FIXTURES.proposalLine);
    expect(html).toContain("Sell 12 @ $180.00");
    expect(html).toContain('href="/stocks/NVDA"');
  });
  it("a read of text starts folded under its label; a table and a row with a link start open", () => {
    const text = drawn(FIXTURES.text);
    expect(text).toContain("Checking the filings");
    expect(text).not.toContain("BridgeBio filed an 8-K.");
    const table = drawn(FIXTURES.rows);
    expect(table).toContain("Checking the calendar · 3");
    expect(table).toContain("BridgeBio · 2026-12-14");
    expect(drawn(FIXTURES.link)).toContain('href="/runs/r1"');
  });
});

describe("the theses (thesis-card)", () => {
  it("a list is the stock table, open", () => {
    const html = drawn(FIXTURES.theses);
    expect(html).toContain("Reading the theses · 2");
    expect(html).toContain("$CRWD");
    expect(html).toContain("$NVDA");
  });
  it("a stock sent to the Writer says so, and never that it is still being written", () => {
    const html = drawn(FIXTURES.dispatch);
    expect(html).toContain("Sent to the Writer for Secular Compounder");
    expect(html).not.toContain("shimmer-text");
  });
  it("a saved thesis is under its label", () => {
    expect(drawn(FIXTURES.saved)).toContain("Wrote theses · 1");
  });
  it("a thesis the app wrote is a card under the same label, and one that wasn't saved says why", () => {
    expect(drawn(FIXTURES.submitted)).toContain("Wrote theses · 1");
    expect(drawn(FIXTURES.submitRefused)).toContain("Saving the thesis on $NVDA");
  });
  it("a call with no card to draw says its summary", () => {
    expect(drawn(FIXTURES.dispatchRefused)).toContain("Dispatch refused for $NVDA: written 3 minutes ago.");
  });
  it("the thesis page says the opinion, the triggers and the bear case off the reply, with the way back to the app", () => {
    const row = (FIXTURES.thesis.result as Extract<ToolResult, { ok: true }>).data as { stocks: { rows: Parameters<typeof ThesisPage>[0]["row"][] } };
    const html = renderToStaticMarkup(createElement(ThesisPage, { card: { thesis_id: "th_8f2c", ticker: "CRWD", direction: null }, row: row.stocks.rows[0], onBack: () => {} }));
    for (const said of ["Holding", "Neutral at $432.", "Opinion as of Oct 14 at $412.50", "Sell if below $384 on the close", "Valuation at 90× earnings", "14 shares at $404.10", 'href="/stocks/CRWD"']) expect(html).toContain(said);
  });
  it("a saved card's own words are its opinion when no thesis came with it", () => {
    expect(thesisText({ ticker: "NVDA", direction: "LONG", reasoning_summary: "The base holds." }, null)).toMatchObject({ outlookReason: "The base holds.", coreBelief: null, kpis: [] });
  });
});

describe("an analyst (config-preview)", () => {
  const button = (html: string, label: string) => buttons(html).find((b) => b.includes(label));
  const onConfirm = async () => ({ ok: false as const, error: "", retryable: false, sources: [] });
  it("a new analyst is its card, with Create where the click can save", () => {
    const html = drawn(FIXTURES.newAnalyst, { onConfirm });
    expect(html).toContain("Drift Hunter");
    expect(button(html, "Create analyst")).not.toMatch(/ disabled=""/);
  });
  it("its playbooks are listed by name, on a new analyst and in a change", () => {
    const fresh = drawn(FIXTURES.newAnalyst);
    expect(fresh).toContain("Post-earnings drift, Pullback to a rising moving average");
    const change = drawn(FIXTURES.changedAnalyst);
    expect(change).toContain("Post-earnings drift, Pullback to a rising moving average, Base breakout");
    for (const id of ["PEAD", "MA_PULLBACK", "BASE_BREAKOUT"]) expect({ id, shown: fresh.includes(id) || change.includes(id) }).toEqual({ id, shown: false });
  });
  it("where the click can't save there is no button, and a link to do it in Hindsight", () => {
    for (const [fixture, label, href] of [[FIXTURES.newAnalyst, "Create analyst", "/analysts/new"], [FIXTURES.changedAnalyst, "Apply changes", "/analysts"]] as const) {
      const html = drawn(fixture);
      expect(button(html, label)).toBeUndefined();
      expect(html).toContain(`href="${href}"`);
      expect(html).toContain("Nothing is saved from this chat.");
    }
  });
  it("a change is side by side, only what changes", () => {
    const html = drawn(FIXTURES.changedAnalyst, { onConfirm });
    expect(button(html, "Apply changes")).not.toMatch(/ disabled=""/);
    for (const said of ["Proposed Changes", "$8,000", "$10,000"]) expect(html).toContain(said);
    expect(html).not.toContain("Max Positions");
    // The panel cuts the new strategy short, so it is there to read before the click.
    expect(html).toContain("It never holds through one.");
    expect(drawn(FIXTURES.newAnalyst, { onConfirm })).not.toContain("The strategy in full");
    expect(html).toContain("A change to Drift Hunter, which trades the Live account.");
  });
  it("a strategy that differs only far in has its row, at the passage that differs, and its text in full", () => {
    const html = drawn(FIXTURES.changedStrategy, { onConfirm });
    expect(button(html, "Apply changes")).toBeDefined();
    expect(html).toContain("1 of 1 selected");
    for (const said of ["It never holds through one.", "It may hold a third through one.", "The strategy in full"]) expect(html).toContain(said);
  });
  it("a draft that changes nothing says only that", () => {
    const html = drawn(FIXTURES.unchanged);
    expect(html).toContain("No changes detected.");
    expect(html).not.toContain("Nothing is saved from this chat.");
  });
});

describe("the plain states", () => {
  it("each says what happened", () => {
    expect(draw({ state: "waiting" })).toContain("skeleton");
    expect(draw({ state: "cancelled" })).toContain("The call was cancelled");
    expect(draw({ state: "failed", error: "Not signed in." })).toContain("Not signed in.");
    expect(draw({})).toContain("There is nothing to draw for this answer.");
    expect(drawn(FIXTURES.failed)).toContain("No trigger with that id on NVDA.");
    expect(drawn({ tool: "ask_question", result: { ok: true, ui: "ask-question", summary: "", data: null, sources: [] } })).toContain("This answer has no look here yet.");
  });
});

describe("the resource the server hands out", () => {
  it("is null, and says so in the log, where the view isn't built", () => {
    jest.spyOn(process, "cwd").mockReturnValue("/nowhere");
    const log = jest.spyOn(console, "error").mockImplementation(() => {});
    expect(viewResource()).toBeNull();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("npm run build:views"));
    jest.restoreAllMocks();
  });
  const built = '<meta name="hindsight-origin" content="__HINDSIGHT_ORIGIN__" />';
  it("has a new address for a new build, the app's address inside, and only images from outside", () => {
    const view = resourceOf(built, "https://example.com");
    expect(view.uri).toMatch(/^ui:\/\/hindsight\/view-[0-9a-f]{12}\.html$/);
    expect(view.uri).not.toBe(resourceOf(`${built} `, "https://example.com").uri);
    expect(view.html).toContain('content="https://example.com"');
    expect(view.mimeType).toBe("text/html;profile=mcp-app");
    expect(view._meta.ui.csp).toEqual({ connectDomains: [], resourceDomains: VIEW_RESOURCE_DOMAINS, frameDomains: [] });
  });
  it("takes the app's address from the deploy", () => {
    expect(hindsightOrigin({ NEXT_PUBLIC_APP_URL: "https://a.example/" })).toBe("https://a.example");
    expect(hindsightOrigin({ VERCEL_PROJECT_PRODUCTION_URL: "b.example" })).toBe("https://b.example");
  });
});
