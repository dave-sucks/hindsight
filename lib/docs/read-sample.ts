/**
 * The Framework page's sample read: CRWD as the read section's sheet shows
 * it, as one row shaped the way get_theses saves a real one, built through
 * the one builder (lib/agent/row-for-model.ts) for each of the reads the
 * page explains. The page never hand-writes what the model reads; when the
 * builder changes, the page follows. Server-side: the page computes it in
 * buildFrameworkData and hands the strings to the demo.
 */

import { rowForModel } from "@/lib/agent/row-for-model";
import { stockTableLines, type StockTableRow } from "@/lib/agent/stock-table";
import { openPositionCells } from "@/lib/agent/position-line";
import { proposalLine } from "@/lib/agent/proposal-line";

type Row = Record<string, unknown>;

const T = (id: string, says: string, extra: Row = {}): Row => ({ id, says, setBy: "AGENT", ...extra });

/** CRWD, held, in two situations: the same facts the sheet on the page shows. */
export const CRWD_ROW: Row = {
  id: "th_8f2c",
  ticker: "CRWD",
  status: "HOLDING",
  direction: "LONG",
  setupId: "PEAD",
  conviction: "MEDIUM",
  company: "CrowdStrike sells cloud-delivered endpoint and identity security on one agent; revenue is subscription, growing about 30% a year.",
  coreBelief: "The platform keeps taking share as security budgets consolidate; what has to stay true is net new ARR above $200M a quarter.",
  kpis: [
    "Net new ARR: on track at $200M+ a quarter, broken under $180M. Read at the Q3 report on December 2.",
    "Gross margin: on track at 78%+, broken under 75%. Read at each report.",
    "Outages: broken by a second outage that customers name as a reason to leave on a call.",
  ],
  bullCase: { bullets: [{ text: "The beat and raise" }, { text: "Falcon Flex adoption" }, { text: "Module attach" }, { text: "The margin step-up" }, { text: "The buyback" }] },
  bearCase: { bullets: [{ text: "Valuation at 90× earnings" }, { text: "The July outage's legal tail" }, { text: "A slowing net new ARR cohort" }, { text: "Insider selling" }] },
  convictionRationale: "MEDIUM: the business is compounding, but the stock is extended 18% above its 50-day and estimates have not moved in a month.",
  setup: {
    id: "PEAD",
    name: "Post-earnings drift",
    lines: ["How to read it: the gap held; surprise and guidance confirmed from the release; revisions stalling is the drift failing."],
  },
  // What we paid, on a holding: the quiet line names it (the buy on a watch is its trigger's sentence).
  paid: 404.1,
  reviewDueAt: "2026-10-14T12:00:00.000Z",
  catalystDate: "2026-12-02T00:00:00.000Z",
  researchWritten: { on: "2026-10-05", price: 397.8, daysAgo: 11 },
  context: "WHAT'S BEEN SAID ON $CRWD\nToday · Trigger: Review if up 10% from what we paid\nThis week · Review: the beat held and the floor was raised to $384.",
  situations: ["ADD_FIRED", "REVIEW_DUE"],
  needsAction: { kind: "TRIGGER_FIRED", action: "REVIEW", repeatLine: "This has fired 3 days running." },
  position: { quantity: 14, avgCost: 404.1, openedAt: "2026-10-15T14:31:00.000Z", peakPrice: 420.5 },
  proposals: [{ side: "SELL", intent: "CLOSE", quantity: 14, createdAt: "2026-10-16T13:31:00.000Z", expiresAt: "2026-10-17T13:31:00.000Z", proposedPrice: 416.8, triggerIds: [], rationale: "Up 10% in a week, into more than the case can carry; take the gain and buy back under the 50-day." }],
  chart: { asOf: "2026-10-15", sma20: 402, sma50: 388, sma50Slope: "RISING", sma200: 351, rsi14: 64, low20: 371, high20: 421, high52w: 421, atr14: 9.8, rsVsSpy1M: 4, rsVsSpy3M: 9, volumeAvg20: 4_200_000, move5dPct: 3.1, move20dPct: 7.9 },
  resolved: {
    currentPrice: 418.2,
    floorRisk: { line: "At the $384 floor, 14 shares lose $281 — 0.3% of the account." },
  },
  triggers: [
    T("t_floor", "Sell if below $384 on the close", { rationale: "Under the gap day's low.", setBy: "PRINCIPAL" }),
    T("t_gain", "Review if up 10% from what we paid", { rationale: "Press or take: the setup's first checkpoint.", lastFiredAt: "2026-10-16T14:30:00.000Z" }),
    T("t_street", "Review if above the Street's average target", { rationale: "Past the Street's average the easy part is done." }),
    T("t_report", "Review if within 5 days before earnings", { setBy: "DEFAULT" }),
    T("t_clock", "Review every 30 days", { setBy: "DEFAULT" }),
  ],
  inheritedTriggers: [{ id: "a_trail", says: "Sell if below 6% from the high since we bought", level: "ACCOUNT" }],
  // Each price line today, as the trigger check prices it (lib/agent/triggers/distance.ts `lineState`).
  lines: {
    t_floor: [{ low: 384, high: 384, fires: "below", typed: true, met: false, toLinePct: -8.18, pastPct: null }],
    t_gain: [{ low: 444.51, high: 444.51, fires: "above", typed: false, met: false, toLinePct: 6.29, pastPct: null }],
    a_trail: [{ low: 395.27, high: 395.27, fires: "below", typed: false, met: false, toLinePct: -5.48, pastPct: null }],
  },
  floorId: "t_floor",
  equity: 112_000,
  history: [
    { id: "u_2", type: "TRIGGER_FIRED", summary: "Trigger: Review if up 10% from what we paid", timestamp: "2026-10-16T14:30:00.000Z" },
    { id: "u_1", type: "REVIEWED", summary: "Review: the beat held and the floor was raised to $384.", timestamp: "2026-10-13T12:05:00.000Z" },
  ],
};

/** The same stock as its line of the stock table. */
const CRWD_LINE: StockTableRow = {
  ticker: "CRWD", status: "held", analyst: null, situations: [], playbook: "PEAD", price: 418.2, dayPct: 6.8, volume: 1.8, move5dPct: 3.1,
  vsSpy1M: 4, vsSpy3M: 9, vs50dPct: 7.8, offHighPct: -0.7,
  // The position's cells: the one writer's (lib/agent/position-line.ts), off the row's facts at its read time.
  ...openPositionCells(
    { quantity: 14, avgCost: 404.1, openedAt: new Date("2026-10-15T14:31:00.000Z"), peakPrice: 420.5 },
    { price: 418.2, equity: 112_000, now: new Date("2026-10-16T15:40:00.000Z"), dayPct: 6.8 },
  ),
  since: { from: "bought", on: "2026-10-15T14:31:00.000Z", price: 404.1, pct: 3.5, days: 1, spPct: 0.4 },
  // The stock's own triggers, each its sentence and where its line is (the Triggers cell, lib/agent/stock-table-load.ts `linesNow`).
  triggers: [
    "Sell if below $384 on the close (8.2% under the price)",
    "Review if up 10% from what we paid (today $444.51, 6.3% above the price)",
    "Review if above the Street's average target",
    "Review if within 5 days before earnings",
    "Review every 30 days",
  ],
  // Each one's id, short as the row says them (lib/agent/triggers/short-id.ts).
  triggerIds: ["t_fl", "t_ga", "t_st", "t_re", "t_cl"],
  outlook: "BULLISH", conviction: "MEDIUM", nextReport: null, reportDays: null, waiting: "sell 14",
  // The trade waiting, as get_trades' line says it (lib/agent/proposal-line.ts).
  waitingLines: [
    proposalLine({
      id: "o_51c3", symbol: "CRWD", intent: "CLOSE", side: "SELL", direction: "LONG", quantity: 14, analyst: "Growth", analystId: null, moveTo: null,
      status: "AWAITING_APPROVAL", proposed: true, createdAt: "2026-10-16T13:31:00.000Z", proposedPrice: 416.8, closeBefore: null,
      now: { price: 418.2, close: null }, spSince: 0.002, rationale: null, rejectionMessage: null, withdrawnReason: null, filledPrice: null, filledAt: null,
      expiresAt: "2026-10-17T13:31:00.000Z", avgCost: 404.1, accountValue: 112_000, playbook: "Post-earnings drift",
    }),
  ],
};

/** One read as the model gets it, as text: the one line as is; a row as `key: value` lines, a list's items joined. */
function asText(read: string | Row): string {
  if (typeof read === "string") return read;
  return Object.entries(read)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" · ") : typeof v === "string" ? v : JSON.stringify(v)}`)
    .join("\n");
}

/** Each read as the model gets it, built from the one CRWD row: its line of the stock table, its row, and the row in full. The Writer's case is its own prompt block and is not built here. */
export function buildReadSamples(): { line: string; row: string; full: string } {
  return {
    // The stock's line of the stock table, under its group's name and column names.
    line: stockTableLines({ asOf: null, rows: [CRWD_LINE] }).slice(2).join("\n"),
    row: asText(rowForModel(CRWD_ROW, { depth: "row" })),
    full: asText(rowForModel(CRWD_ROW, { depth: "full" })),
  };
}
