/**
 * theses-text.ts — a get_theses read as the model reads it, in text: the one writer (ER-150, final review item 7).
 * The tool sends it (lib/agent/tools/get-theses.ts), and the book and the stock up front print it as the tool gives
 * it (lib/agent/context/the-book.ts, the-stock.ts). Pure, and no database: the context imports it.
 */
import { chartsText } from "@/lib/agent/chart-line";
import { rowText } from "@/lib/agent/row-for-model";

const linesOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : []);

/** A stock sold in the last two weeks that waits for a review, in a line. */
function soldLine(x: Record<string, unknown>): string {
  const days = typeof x.days_ago === "number" ? `, ${x.days_ago} day${x.days_ago === 1 ? "" : "s"} ago` : "";
  const situations = linesOf(x.situations);
  return [`${String(x.ticker)} · sold ${String(x.sold_on ?? "")}${days}`, ...(situations.length ? [situations.join(", ")] : []), ...(typeof x.ask === "string" && x.ask ? [x.ask] : [])].join(" · ") + (x.thesis_id ? ` [id ${String(x.thesis_id)}]` : "");
}

/**
 * A get_theses read as the model reads it, in text: the one writer (ER-150, final review item 7), which the book
 * and the stock up front print as the tool gives it. The summary; the notes every run reads once; the stock table's
 * lines and each row's chart line; the rules every stock inherits and what each situation asks, once; the stocks
 * sold that wait for a review; the stocks passed on and what the read left out; then each row (rowText).
 */
export function thesesText(summary: string | null | undefined, data: Record<string, unknown>): string {
  const asks = data.guidance && typeof data.guidance === "object" ? Object.entries(data.guidance as Record<string, unknown>).filter(([, t]) => typeof t === "string" && t) : [];
  const sold = Array.isArray(data.sold_to_review) ? (data.sold_to_review as Array<Record<string, unknown>>) : [];
  const notes = linesOf(data.notes);
  const rows = Array.isArray(data.theses) ? (data.theses as Array<Record<string, unknown>>) : [];
  return [
    summary ?? "",
    notes.length ? ["Notes to the account:", ...notes].join("\n") : "",
    linesOf(data.stocks).join("\n"),
    // Each row's chart, its one line: the stock's, as its table line says its price (ER-150 item 3).
    chartsText(linesOf(data.charts)),
    linesOf(data.inherited).join("\n"),
    asks.length ? ["What each situation asks:", ...asks.map(([name, text]) => `${name}: ${text}`)].join("\n\n") : "",
    sold.length ? ["Sold, and waiting for a review:", ...sold.map(soldLine)].join("\n") : "",
    linesOf(data.passed).join("\n"),
    typeof data.left_out === "string" ? data.left_out : "",
    ...rows.map(rowText),
  ]
    .filter(Boolean)
    .join("\n\n");
}
