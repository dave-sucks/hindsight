/**
 * The request when a trigger fires (the 5-min check in trigger-evaluator.ts,
 * run by tactical-run.ts): one stock, one trigger. A trigger set to Send to
 * Agent wakes the trigger run, which decides (lib/agent/engine/agents/trigger-run.ts);
 * one set to Auto has made its trade, and the post-trade write-up writes the
 * note on it (lib/agent/engine/agents/post-trade-writeup.ts). Both read the
 * same stock the same way (lib/agent/context/, for the thesis); this file
 * writes the message from the trigger check, the fire.
 */

import { thesesIn } from "@/lib/agent/stock-table";
import type { Trigger } from "@/lib/agent/triggers/types";
import { capacityLine, type AnalystCapacity } from "@/lib/agent/capacity";
import { analystBrief, type BriefAnalyst } from "@/lib/agent/analyst-brief";
import { isGroup, sentenceOf, shapeOf } from "@/lib/agent/triggers/condition";
import { fireModeLabel } from "@/lib/agent/triggers/fire-mode";
import { guidanceCodes, type SituationCode } from "@/lib/agent/situations";
import { guidanceFor } from "@/lib/agent/situation-skills";
import { situationsText } from "@/lib/agent/context/situations";
import { rowForModel, rowTriggerId, stripSourceTags, rowText } from "@/lib/agent/row-for-model";
import { writtenNote } from "@/lib/agent/triggers/note";
import type { PortfolioPiece } from "@/lib/agent/portfolio-block";
import { composeAgentRequest } from "@/lib/agent/engine/engine";
import { answered, recordedReply } from "@/lib/agent/engine/calls";
import { TRIGGER_RUN } from "@/lib/agent/engine/agents/trigger-run";
import { POST_TRADE_WRITEUP } from "@/lib/agent/engine/agents/post-trade-writeup";
import type { AgentRecord, BuiltRequest } from "@/lib/agent/engine/types";

interface TacticalPromptArgs {
  /** The analyst's row and the account's setup numbers (lib/agent/analyst-brief.ts). */
  analyst: BriefAnalyst;
  /**
   * The stock as every door reads it: get_theses's short row for it with the
   * setup's lines (stockFromRead, lib/agent/row-for-model.ts), and the two
   * facts this prompt's own lines use. Null when the read failed.
   */
  stock: { ticker: string; direction: string | null; row: Record<string, unknown> | null };
  trigger: Trigger;
  position: {
    /**
     * Position.peakPrice — the five-minute check's watermark (high for
     * LONG, low for SHORT) covering the position's whole life. DAV-186:
     * surfaced so trail-fire validation checks arithmetic against THIS
     * number instead of re-deriving a "peak" from a short chart window.
     * Null on legacy callers / rows the check hasn't stamped yet.
     */
    peakPrice?: number | null;
  } | null;
  /**
   * The fire itself: the price it fired at (the price you act on when your
   * own quote fails — DAV-265). A trigger that fired with it on the same
   * pass (one run decides both — DAV-254) is in the run's kickoff line and
   * marked fired on the row's triggers lines.
   */
  fired?: { price: number | null } | null;
  /** How full the analyst is, on a buy fire (DAV-292); the brief states it. Null = not a buy, or no limit. */
  capacity?: AnalystCapacity | null;
  /**
   * The situations the stock is in and what each asks (lib/agent/situations.ts),
   * from the same functions as the morning read: the codes, and their
   * guidance in rank order.
   */
  situations?: { codes: SituationCode[]; guidance: Partial<Record<SituationCode, string>> } | null;
  /** The trigger was set to Auto and the trade is made: what it was, in one sentence. The post-trade write-up writes it up. */
  autoTrade?: { line: string } | null;
  /** The Market and portfolio block's parts (lib/agent/portfolio-block.ts); a recorded run's market numbers are its get_market_context call's reply. Null: none. */
  portfolioPieces?: PortfolioPiece[] | null;
  /** The stock's playbook, as its loader writes it (lib/agent/context/playbooks.ts, thePlaybookText). Null: none. */
  playbooks?: string | null;
  /** The analyst's playbooks in full, the stock's own named (lib/agent/context/playbooks.ts, analystPlaybooksText). Null: none. */
  analystPlaybooks?: string | null;
  /** The stock's data and chart, as the runner's pull writes it (lib/agent/context/stock-data.ts). Null: none (a recorded case saved none). */
  stockData?: string | null;
  /** The other analysts in the book, as their loader writes them (lib/agent/context/other-analysts.ts, otherAnalystsText). Null: none (a recorded case saved none). */
  otherAnalysts?: string | null;
  /** The analyst's account: paper or live. */
  environment?: "PAPER" | "LIVE";
}

/**
 * A run's stock, from its get_theses read (step 10): the row at the read's
 * depth (lib/agent/row-for-model.ts; in full when unsaid), and the
 * situations it lists with the guidance the trigger run can answer. Read at a
 * row's depth, the rest is one get_theses call by name away. Null when the
 * read did not return the stock.
 */
export function stockFromRead(
  read: { ok?: boolean; data?: unknown } | null | undefined,
  thesisId: string,
  depth: "row" | "full" = "full",
): { row: Record<string, unknown>; situations: NonNullable<TacticalPromptArgs["situations"]> } | null {
  // The read's one list: each stock's table line with its thesis beside it (a read saved before it: its rows).
  const inTable = read?.ok ? thesesIn(read.data) : [];
  const rows = inTable.length ? inTable : read?.ok ? ((read.data as { theses?: Array<Record<string, unknown>> } | undefined)?.theses ?? []) : [];
  const row = rows.find((r) => r.id === thesisId);
  if (!row) return null;
  const status = String(row.status);
  const codes = Array.isArray(row.situations) ? (row.situations as SituationCode[]) : [];
  // The notes every run reads once at the top (the account's and the
  // analyst's, lib/agent/shared-notes.ts) ride on the one row this run prints.
  const notes = (read?.data as { notes?: string[] } | undefined)?.notes;
  const short = rowForModel(row, { depth });
  return {
    row: notes?.length ? { ...short, notes_to_the_account: notes } : short,
    // The list names every situation; the guidance leaves out the ones only the morning run can answer.
    situations: { codes: guidanceCodes(status, codes), guidance: guidanceFor(guidanceCodes(status, codes, "INTRADAY_TACTICAL").map((code) => ({ code, held: status === "HOLDING" }))) },
  };
}

/** What the fire's message says: the stock, the trigger and its price, the position's tracked high, an Auto trade. */
type FireArgs = Pick<TacticalPromptArgs, "stock" | "trigger" | "position" | "fired" | "autoTrade">;

/**
 * On a give-back off the high since we bought, the tracked high and the line,
 * as facts: part of the fire's message. That a high read off a chart is no
 * reason to call the fire false is the sale skill's to say (unit 5.4).
 */
function trailingPeakText(args: FireArgs): string {
  const { stock, trigger, position } = args;
  const auto = args.autoTrade ?? null;
  // A give-back off the high since we bought. An Auto trade is made: there is no fire to check.
  if (auto) return "";
  const w = shapeOf(trigger.predicate);
  if (!w || isGroup(w) || w.variable !== "peak" || w.value == null) return "";
  const pct = w.value;
  const isShort = stock.direction === "SHORT";
  const peak = position?.peakPrice ?? null;
  const move = isShort ? "The rise" : "The drop";
  const extreme = isShort ? "lowest price since we sold short" : "highest price since we bought";
  const watched = "checked every five minutes over the whole time we've held it";
  if (peak == null) return `${move} is measured from the ${extreme}, ${watched}.`;
  const line = peak * (isShort ? 1 + pct / 100 : 1 - pct / 100);
  return `${move} is measured from $${peak.toFixed(2)}, the ${extreme}, ${watched}. The sale line is $${line.toFixed(2)}, ${pct}% ${isShort ? "over" : "under"} it.`;
}

/** The stock's get_theses read as the tool sent it (its text), under its heading: "the_stock", for every agent given the stock. */
export function stockReadText(ticker: string, text: string | null): string {
  const T = ticker.toUpperCase();
  return `## $${T}, the stock and its thesis\n${text ?? `(not read on this pass: get_theses(tickers: ["${T}"]))`}`;
}

/** The stock's row as a replay or a test has it in hand, written as a read writes it (rowText), under the same heading. */
export function stockRowText(stock: Pick<TacticalPromptArgs["stock"], "ticker" | "row">): string {
  return stockReadText(stock.ticker, stock.row ? rowText(stock.row) : null);
}

/**
 * What the trigger check knows about the fire beyond the trigger and its
 * price, written by tactical-run.ts: a report's numbers, a pre-catalyst
 * buy's window, what fired with it, a refused call on the stock. Each starts
 * with a space; "" when there is nothing more.
 */
export interface FireFacts {
  more: string;
}

/** Whether the row's line for a trigger quotes its note (row-for-model.ts writes it so in full). */
function rowSaysNote(row: Record<string, unknown> | null | undefined, id: string, note: string): boolean {
  const lines = Array.isArray(row?.triggers) ? (row.triggers as unknown[]) : [];
  return lines.some((l) => typeof l === "string" && l.endsWith(`[id ${id}]`) && l.includes(`"${stripSourceTags(note)}"`));
}

/**
 * The message from the trigger check: the fire, said once. The trigger's
 * sentence (a trim's names its size), its price and its id; its note is said
 * here unless the stock's row already says it beside its id (a row read in
 * full does; one at a row's depth leaves every reason out). It ends when the facts end: what to do with them is each
 * agent's instructions, the same on every run (expert review F1-31). The post-trade write-up's head names the
 * Auto trade by its label ("Your Auto-sell on $MU fired: …", unit 5.6).
 */
export function fireMessage(args: FireArgs, facts: FireFacts): string {
  const { stock, trigger } = args;
  const price = args.fired?.price ?? null;
  // Its id as the stock's row shows it (triggers/short-id.ts).
  const id = rowTriggerId(stock.row, trigger.id);
  const written = writtenNote(trigger);
  const onRow = written != null && rowSaysNote(stock.row, id, written);
  const note = written && !onRow ? ` Its note: "${written}"` : "";
  const auto = args.autoTrade ?? null;
  let head: string;
  if (auto) {
    // Unit 5.6: the fire in plain words, as the trigger run's (5.4): its Auto label, no code word for the action.
    const by = trigger.source === "PRINCIPAL" ? ", which the owner wrote" : "";
    const label = fireModeLabel("DO_IT", trigger.action);
    head = `Your ${label} on $${stock.ticker} fired: "${sentenceOf(trigger)}"${price != null ? ` at $${price.toFixed(2)}` : ""} (trigger ${id}${by}).${note} It made its trade with no analyst deciding. ${auto.line}${facts.more}`;
  } else {
    const by = trigger.source === "PRINCIPAL" ? ", which the owner wrote" : "";
    head = `A trigger fired on $${stock.ticker}: "${sentenceOf(trigger)}"${price != null ? ` at $${price.toFixed(2)}` : ""} (trigger ${id}${by}).${note}${facts.more}`;
  }
  const peak = trailingPeakText(args).trim();
  return [head, ...(peak ? [peak] : [])].join("\n\n");
}

/**
 * The request when a trigger fires, from what a replay or a test has in
 * hand, written as the loaders write it (lib/agent/context/; a live fire's
 * are read for its thesis in tactical-run.ts): the trigger run's record, or
 * on an Auto trade the post-trade write-up's. Its context is the stock and its
 * playbook, its up-front call the market numbers; its message the fire.
 */
export function triggerRunRequest(args: TacticalPromptArgs, facts: FireFacts = { more: "" }, now: Date = new Date()): BuiltRequest {
  const record = recordFor(args);
  return composeAgentRequest(record, { now, environment: args.environment ?? "PAPER", message: fireMessage(args, facts) }, {
    pieces: args.portfolioPieces ?? null,
    calls: answered(record, {}, { get_market_context: recordedReply(args.portfolioPieces, "market_numbers") }),
    context: {
      the_analyst: analystBrief(args.analyst),
      analyst_room: capacityLine(args.capacity),
      the_playbook: args.playbooks || null,
      playbooks: args.analystPlaybooks || null,
      stock_data: args.stockData || null,
      situations: situationsText(args.stock.ticker, args.situations),
      the_stock: stockRowText(args.stock),
      the_stock_row: stockRowText(args.stock),
      other_analysts: args.otherAnalysts ?? null,
    },
  });
}

/** The depth an agent reads its stock at: a row's when its record ticks the_stock_row, else in full (lib/agent/context/the-stock.ts). */
export function stockDepth(record: AgentRecord): "row" | "full" {
  return record.context.includes("the_stock_row") ? "row" : "full";
}

/** The agent a fire wakes: the post-trade write-up when an Auto trigger made its trade, else the trigger run. */
export function recordFor(args: { autoTrade?: { line: string } | null }): AgentRecord {
  return args.autoTrade ? POST_TRADE_WRITEUP : TRIGGER_RUN;
}
