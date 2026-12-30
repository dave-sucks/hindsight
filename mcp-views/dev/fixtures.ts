/** Real reply shapes for the view's tests and its local harness, built by the code that writes them in the app. */
import type { AgentConfigData } from "@/components/domain/agent-config-card";
import { proposalsTable, type ProposalFacts } from "@/lib/agent/proposal-line";
import type { ToolResult } from "@/lib/agent/tool-result";
import { CRWD_LINE, CRWD_ROW } from "@/lib/docs/read-sample-crwd";
import type { ViewPayload } from "../contract";

export interface Fixture extends ViewPayload {
  args?: Record<string, unknown>;
}

const ok = (ui: "tool-ui" | "thesis-card" | "config-preview", summary: string, data: unknown, more: object = {}) =>
  ({ ok: true, ui, summary, data, sources: [], ...more }) as ToolResult;

/** A sale that waits for the owner, as its order reads (lib/agent/reply-lines.test.ts). */
const SALE: ProposalFacts = {
  id: "o1", symbol: "NVDA", intent: "CLOSE", side: "SELL", direction: "LONG", quantity: 12, analyst: "Tech Leaders", analystId: "a1", moveTo: null,
  status: "AWAITING_APPROVAL", proposed: true, createdAt: "2026-12-11T15:00:00.000Z", proposedAt: "2026-12-11T15:00:00.000Z", answeredAt: null,
  proposedPrice: 180, closeBefore: null, now: { price: 184.2, close: null }, spSince: 0, rationale: null, rejectionMessage: null, withdrawnReason: null,
  filledPrice: null, filledAt: null, expiresAt: "2026-12-15T21:00:00.000Z", avgCost: 150, playbook: "Pullback",
};
const PROPOSAL = {
  kind: "proposal", orderId: "o1", ticker: "NVDA", direction: "LONG", action: "SELL", shares: 12, estimatedPrice: 180, expiresAt: SALE.expiresAt,
  rationale: "The close broke the 50-day on heavy volume and the drift the buy was made for is over; the gain is worth keeping.",
};

const NVDA_LINE = { ...CRWD_LINE, id: "th_nvda", ticker: "NVDA", status: "watch", playbook: "PULLBACK", price: 180, dayPct: -1.2, shares: null, cost: null, gainPct: null, position: null, since: null, waiting: null, triggers: ["Buy if above $190 on the close (5.6% above the price)"] };
const CRWD_FULL = { ...CRWD_LINE, id: "th_8f2c", thesis: { ...CRWD_ROW, outlook: "NEUTRAL", outlookReason: "Neutral at $432. A strong quarter, but at about 90 times this year's earnings the price already assumes years of 30% growth; I'd hold what we own and not add here.\n\nNet new ARR beat and margins held. What would change my mind is a quarter above $220M.", opinionWritten: { on: "2026-10-14", price: 412.5, daysAgo: 2 } } };

const STRATEGY = `The edge: a clean beat-and-raise keeps drifting for weeks, because large holders take that long to build a position.

What counts: revenue and earnings both ahead, guidance raised, and a gap that holds its first week.

What it skips: a beat on a one-off, and a stock already far above its base before the report.

When it's done: the drift fades, or the next report is near. It never holds through one.`;

const DRIFT_HUNTER: AgentConfigData = {
  name: "Drift Hunter", description: "Buys the drift after a strong report.", analystPrompt: "Post-earnings drift.",
  directionBias: "LONG", setupIds: ["PEAD", "MA_PULLBACK"], sectors: ["Information Technology"], tradeSize: 8000, maxOpenPositions: 5,
  watchlist: [{ symbol: "CRWD", reason: "The gap held after the report." }], exclusionList: [],
};

const CHANGE_TO = "A change to Drift Hunter, which trades the Live account.";
/** The analyst a change is drafted beside. */
const NOW = { currentConfig: { ...DRIFT_HUNTER, watchlist: ["CRWD"] } as Record<string, unknown>, heldOrWatched: ["CRWD"] };

export const FIXTURES = {
  proposal: { tool: "place_trade", result: ok("tool-ui", "Close proposed: $NVDA", { orderId: "o1", items: [{ ...PROPOSAL, ...proposalsTable([SALE]) }] }) },
  /** A card saved before it carried its row: one line. */
  proposalLine: { tool: "place_trade", result: ok("tool-ui", "Close proposed: $NVDA", { orderId: "o1", items: [PROPOSAL] }) },
  rows: {
    tool: "get_catalysts",
    result: ok(
      "tool-ui",
      "2 dated FDA decisions",
      {
        items: [
          { kind: "generic", text: "2 dated FDA decisions (whole market)." },
          { kind: "ticker", ticker: "BBIO", tag: "PDUFA", text: "BridgeBio · 2026-12-14" },
          { kind: "table", columns: ["Day", "EPS"], align: [1], rows: [{ ticker: "MU", cells: ["Dec 17", { text: "+$1.20", tone: "pos" }] }, { ticker: "NVDA", cells: ["Nov 19", { text: "-$0.10", tone: "neg" }] }] },
        ],
      },
      { progressLabel: "Checking the calendar", sources: [{ provider: "sec", title: "BridgeBio 8-K", url: "https://www.sec.gov/" }] },
    ),
  },
  text: { tool: "get_sec_filings", result: ok("tool-ui", "1 filing", { items: [{ kind: "generic", text: "BridgeBio filed an 8-K." }] }, { progressLabel: "Checking the filings" }) },
  /** A suggested chat: a row with a link starts open. */
  link: { tool: "suggest_chat", result: ok("tool-ui", "A chat to open", { items: [{ kind: "generic", text: "Look back at the last ten sales with the analyst.", link: { href: "/runs/r1", label: "Open the run" } }] }) },
  theses: { tool: "get_stocks", args: {}, result: ok("thesis-card", "2 theses", { detail: "line", stocks: { asOf: "2026-10-16T15:40:00.000Z", rows: [{ ...CRWD_LINE, id: "th_8f2c" }, NVDA_LINE] } }) },
  thesis: { tool: "get_stocks", args: { tickers: ["CRWD"], detail: "full" }, result: ok("thesis-card", "CRWD", { detail: "full", stocks: { asOf: "2026-10-16T15:40:00.000Z", rows: [CRWD_FULL] } }) },
  dispatch: { tool: "dispatch_thesis_research", args: { ticker: "ETN" }, result: ok("thesis-card", "Dispatched thesis-writer for $ETN (refresh)", { childRunId: "r_etn", ticker: "ETN", mode: "refresh", analystName: "Secular Compounder" }) },
  /** A dispatch that was refused has no run, so the look draws nothing and the summary stands in. */
  dispatchRefused: { tool: "dispatch_thesis_research", args: { ticker: "NVDA" }, result: ok("thesis-card", "Dispatch refused for $NVDA: written 3 minutes ago.", { childRunId: null, status: "FAILED" }) },
  saved: {
    tool: "record_thesis",
    result: ok("thesis-card", "Saved", { card: { thesis_id: "t1", ticker: "NVDA", company_name: "NVIDIA", direction: "LONG", status: "WATCHING", reasoning_summary: "Data center demand is still ahead of supply, and the base under $190 is the entry.", triggers: ["Buy if above $190 on the close", "Review every 30 days"] } }),
  },
  /** A thesis the app wrote itself: a new one's card is what was saved (lib/agent/tools/submit-thesis.ts). */
  submitted: {
    tool: "submit_thesis",
    args: { ticker: "NVDA", analyst_id: "a1" },
    result: ok("thesis-card", "$NVDA's thesis is saved for Tech Leaders.", { status: "WATCHING", ticker: "NVDA", thesis_id: "th_nvda", card: { thesis_id: "th_nvda", ticker: "NVDA", direction: "LONG", status: "WATCHING", reasoning_summary: "Data center demand is still ahead of supply, and the base under $190 is the entry." } }),
  },
  submitRefused: {
    tool: "submit_thesis",
    args: { ticker: "NVDA", analyst_id: "a1" },
    result: ok("tool-ui", "$NVDA's thesis was not saved.", { status: "FAILED", ticker: "NVDA", items: [{ kind: "generic", text: "setup_id: not one of this analyst's playbooks." }] }, { progressLabel: "Saving the thesis on $NVDA" }),
  },
  newAnalyst: { tool: "suggest_new_analyst", result: ok("config-preview", "Drift Hunter", DRIFT_HUNTER), sealed: "sealed-new" },
  changedAnalyst: {
    tool: "suggest_analyst_change",
    result: ok("config-preview", CHANGE_TO, { ...DRIFT_HUNTER, analystPrompt: STRATEGY, setupIds: ["PEAD", "MA_PULLBACK", "BASE_BREAKOUT"], tradeSize: 10000, sectors: ["Information Technology", "Health Care"], watchlist: ["CRWD", "VRT"], ...NOW }),
    sealed: "sealed-change",
  },
  /** Only the strategy changes, and only past the part the row used to compare. */
  changedStrategy: {
    tool: "suggest_analyst_change",
    result: ok("config-preview", CHANGE_TO, { ...DRIFT_HUNTER, analystPrompt: STRATEGY.replace("It never holds through one.", "It may hold a third through one."), ...NOW, currentConfig: { ...NOW.currentConfig, analystPrompt: STRATEGY } }),
    sealed: "sealed-change",
  },
  /** A draft that changes nothing. */
  unchanged: { tool: "suggest_analyst_change", result: ok("config-preview", CHANGE_TO, { ...DRIFT_HUNTER, ...NOW }) },
  /** A click that Hindsight refused. */
  usedDraft: { tool: "suggest_new_analyst", result: ok("config-preview", "Drift Hunter", DRIFT_HUNTER), sealed: "sealed-used" },
  /** A draft that can't be saved from the chat. */
  unsavable: { tool: "suggest_new_analyst", result: ok("config-preview", "Drift Hunter", DRIFT_HUNTER) },
  failed: { tool: "edit_triggers", result: { ok: false, error: "No trigger with that id on NVDA.", retryable: false, sources: [] } },
} satisfies Record<string, Fixture>;
