/**
 * The Framework page's sample read: CRWD as the read section's sheet shows
 * it, as one row shaped the way get_stocks saves a real one, built through
 * the one builder (lib/agent/row-for-model.ts) for each of the reads the
 * page explains. The page never hand-writes what the model reads; when the
 * builder changes, the page follows. Server-side: the page computes it in
 * buildFrameworkData and hands the strings to the demo.
 */

import { rowForModel } from "@/lib/agent/row-for-model";
import { stockTableLines } from "@/lib/agent/stock-table";
import { CRWD_LINE, CRWD_ROW } from "./read-sample-crwd";

type Row = Record<string, unknown>;

export { CRWD_ROW };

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
