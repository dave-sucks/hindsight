/**
 * theses-text.ts — a get_stocks read as the model reads it, in text: the one writer (ER-150, final review item 7).
 * The tool sends it (lib/agent/tools/our-stocks.ts), and the book and the stock up front print it as the tool gives
 * it (the agents' up-front calls). Pure, and no database.
 */

import { situationSaid, type SituationCode } from "@/lib/agent/situations";

const linesOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : []);

/** A stock sold in the last two weeks that waits for a review, in a line: a read saved before Dec 14 (a read now has them in its list). */
function soldLine(x: Record<string, unknown>): string {
  const days = typeof x.days_ago === "number" ? `, ${x.days_ago} day${x.days_ago === 1 ? "" : "s"} ago` : "";
  const situations = linesOf(x.situations);
  return [`${String(x.ticker)} · sold ${String(x.sold_on ?? "")}${days}`, ...(situations.length ? [situations.join(", ")] : []), ...(typeof x.ask === "string" && x.ask ? [x.ask] : [])].join(" · ") + (x.thesis_id ? ` [id ${String(x.thesis_id)}]` : "");
}

/**
 * A get_stocks read as the model reads it, in text: the one writer, which the book and the stock up front print as
 * the tool gives it. The summary and the notes every run reads once. At line, the stock table. At row and full, what
 * the columns mean, the rules every stock inherits and what each situation asks, once each, then a block a stock.
 * The stocks sold that wait for a review and what the read left out sit between the two.
 */
export function thesesText(summary: string | null | undefined, data: Record<string, unknown>): string {
  const asks = data.guidance && typeof data.guidance === "object" ? Object.entries(data.guidance as Record<string, unknown>).filter(([, t]) => typeof t === "string" && t) : [];
  const sold = Array.isArray(data.sold_to_review) ? (data.sold_to_review as Array<Record<string, unknown>>) : [];
  const notes = linesOf(data.notes);
  const stocks = linesOf(data.stocks);
  const blocks = data.detail === "row" || data.detail === "full";
  return [
    summary ?? "",
    notes.length ? ["Notes to the account:", ...notes].join("\n") : "",
    typeof data.about === "string" ? data.about : "",
    blocks ? "" : stocks.join("\n"),
    linesOf(data.inherited).join("\n"),
    asks.length ? ["What each situation asks:", ...asks.map(([name, text]) => `${name}: ${text}`)].join("\n\n") : "",
    sold.length ? ["Sold, and waiting for a review:", ...sold.map(soldLine)].join("\n") : "",
    typeof data.left_out === "string" ? data.left_out : "",
    ...(blocks ? stocks : []),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** One stock's read as the tool's text gives it, from a replay's row text and its situations' asks by code. */
export function stockReadText(row: string, guidance?: Partial<Record<SituationCode, string>> | null): string {
  const asks = Object.entries(guidance ?? {}).map(([code, text]) => [situationSaid(code as SituationCode), text]);
  return thesesText(null, { detail: "full", ...(asks.length ? { guidance: Object.fromEntries(asks) } : {}), stocks: [row] });
}

/** A get_stocks read a recorded run kept: its text, or its summary and data, written by the one writer. */
export const recordedReadText = (read: string | { summary?: string; data?: unknown }): string =>
  typeof read === "string" ? read : thesesText(read.summary, (read.data && typeof read.data === "object" ? read.data : {}) as Record<string, unknown>);
