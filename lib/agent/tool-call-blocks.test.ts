/**
 * The Market Reviewer's Dec 18 9:00 run made six reads before it started, and the run's page drew five: its screen of
 * our stocks that reported in the last 5 sessions sat right after the SEC filings read, the two share a group id, and
 * the page folded it under the filings' label. The PEAD morning run lost the same one (nine reads, eight rows).
 * These are the two runs' saved calls, as the page gets them.
 */
import { callBlocks, deriveItems, type Block, type CallPart } from "./tool-call-blocks";
import { normalizeToolResult } from "./tool-result";

type Reply = { ui: "tool-ui" | "thesis-card"; groupId?: string; progressLabel: string; summary: string; data?: unknown };

/** A saved call: the tool, its arguments, and the reply as the thread stores it. */
function call(id: string, toolName: string, args: Record<string, unknown>, reply: Reply): CallPart {
  return { type: "tool-call", toolName, args, result: { ok: true, sources: [], at: "2026-12-18T14:00:23.591Z", ...reply }, toolCallId: id } as CallPart;
}

const SCREEN_ROW = {
  ticker: "FEIM",
  cells: ["watch", "$95.67", { text: "+8.2%", tone: "pos" }, "Mar 9 · 81d", "4", "+73.5%"],
};

const FILINGS = call("upfront-5", "get_sec_filings", { scope: "coverage", tier: "MATERIAL", days: 7 }, {
  ui: "tool-ui",
  groupId: "Researching",
  progressLabel: "Reading your book's SEC filings",
  summary: "2 material or serious filings on your 43 holdings and watches in the last 7 days.",
  data: {
    items: [
      { kind: "generic", text: "2 material or serious filings on your 43 holdings and watches in the last 7 days." },
      { kind: "ticker", ticker: "NDAQ", tag: "2026-12-11", text: "8-K/A — officer or director leaving or joining (5.02) · material — NASDAQ, INC." },
      { kind: "ticker", ticker: "CEG", tag: "2026-12-11", text: "8-K/A — officer or director leaving or joining (5.02) · material — Constellation Energy Corp" },
    ],
    count: 2,
  },
});

const SCREEN = call("upfront-6", "get_stocks", { ours: "only", filters: [{ column: "sessions_since_report", max: 4 }], sort_by: "eps_surprise" }, {
  ui: "tool-ui",
  groupId: "Researching",
  progressLabel: "Screening the market",
  summary: "5 of 45 in the Dec 16 close's table match (sessions_since_report ≤ 4; ours).",
  data: {
    text: "5 of 45 in the Dec 16 close's table match (sessions_since_report ≤ 4; ours).",
    items: [{ kind: "table", columns: ["Ours", "Price", "Day", "Next report", "Sessions since report", "EPS surprise"], align: [1, 2, 3, 4, 5], rows: [SCREEN_ROW] }],
  },
});

const reply = (ui: Reply["ui"], groupId: string | undefined, progressLabel: string): Reply => ({ ui, groupId, progressLabel, summary: progressLabel, data: { items: [{ kind: "generic", text: progressLabel }] } });

const MARKET_REVIEWER: CallPart[] = [
  call("upfront-1", "get_market_context", { detail: "full" }, reply("tool-ui", "Researching", "Reading the market's numbers")),
  call("upfront-2", "get_writeups", { agent: "market_reviewer" }, reply("tool-ui", "Reading", "Reading market_reviewer's write-ups")),
  call("upfront-3", "get_stocks", { detail: "line" }, reply("thesis-card", "Researching", "Reading the theses")),
  call("upfront-4", "get_news", { ours: true }, reply("tool-ui", "Reading", "Reading the news on our stocks")),
  FILINGS,
  SCREEN,
];

const PEAD: CallPart[] = [
  call("upfront-1", "get_analysts", { analyst: "a1" }, reply("tool-ui", "Reading", "Reading the analyst")),
  call("upfront-2", "get_playbooks", { analyst: "a1" }, reply("tool-ui", "Knowledge", "Reading a1's playbooks")),
  call("upfront-3", "get_market_context", {}, reply("tool-ui", "Researching", "Reading the market's numbers")),
  call("upfront-4", "get_writeups", { agent: "market_reviewer" }, reply("tool-ui", "Reading", "Reading market_reviewer's write-ups")),
  call("upfront-5", "get_stocks", { analyst: "a1", detail: "line" }, reply("thesis-card", "Researching", "Reading the theses")),
  call("upfront-6", "get_stocks", { analyst: "a1", situation: ["promoted to live"] }, reply("thesis-card", "Researching", "Reading the theses")),
  call("upfront-7", "get_trades", { analyst: "a1", detail: "full" }, reply("tool-ui", "Reading", "Reading the trades waiting for you")),
  FILINGS,
  SCREEN,
];

/** The label each block draws under: a solo call's own, a group's first call's. */
function labels(blocks: Block<CallPart>[]): string[] {
  return blocks.map((b) => {
    const first = b.kind === "solo" ? b.part : b.parts[0].part;
    const n = normalizeToolResult(first.toolName, first.result);
    return n.ok ? n.progressLabel ?? "" : "";
  });
}

const lay = (parts: CallPart[]) => callBlocks<CallPart>(parts, 0, parts.length - 1, null, new Set<string>()).blocks;

describe("a run's up-front reads on its page", () => {
  it("the Market Reviewer's six reads each have a row, in order", () => {
    expect(labels(lay(MARKET_REVIEWER))).toEqual([
      "Reading the market's numbers",
      "Reading market_reviewer's write-ups",
      "Reading the theses",
      "Reading the news on our stocks",
      "Reading your book's SEC filings",
      "Screening the market",
    ]);
  });

  it("the PEAD morning run's nine reads each have a row", () => {
    const blocks = lay(PEAD);
    expect(blocks).toHaveLength(9);
    expect(labels(blocks)[8]).toBe("Screening the market");
  });

  it("the screen's reply is a table of its stocks, drawn by the existing row kind", () => {
    const n = normalizeToolResult("get_stocks", SCREEN.result);
    const items = n.ok ? deriveItems(n.data as Record<string, unknown>, SCREEN.args, n.summary) : [];
    expect(items.map((it) => it.kind)).toEqual(["table"]);
  });

  it("the same read made twice side by side is still one group under its label", () => {
    const again = call("call-2", "get_sec_filings", { scope: "coverage", tier: "SERIOUS", days: 7 }, {
      ui: "tool-ui",
      groupId: "Researching",
      progressLabel: "Reading your book's SEC filings",
      summary: "none",
      data: { items: [{ kind: "generic", text: "none" }] },
    });
    const blocks = lay([FILINGS, again]);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].kind).toBe("group");
  });

  it("a call the one before it repeated is drawn once", () => {
    expect(lay([SCREEN, { ...SCREEN }])).toHaveLength(1);
  });
});
