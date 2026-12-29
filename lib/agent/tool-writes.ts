/** The calls that change something; every other call reads. The run page's rows and the MCP server's read-only marks both read it. */
const WRITES = new Set([
  "place_trade",
  "add",
  "sell",
  "withdraw_trade",
  "propose_move",
  "edit_triggers",
  "write_note",
  "set_conviction",
  "set_catalyst_date",
  "stop_watching",
  "watch_again",
  "watch_stock",
  "pass_on_stock",
  "record_thesis",
  "update_thesis",
  "submit_thesis",
  "dispatch_thesis_research",
  "write_segment_transcript",
  "save_analyst",
]);

export const writes = (toolName: string) => WRITES.has(toolName);
