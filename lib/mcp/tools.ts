/**
 * The tools Hindsight offers to an outside app (ChatGPT, Claude) over MCP, each with the title the app shows. A name
 * added here is offered: its description, fields, code and reply are the tool's own (lib/agent/tools/), and whether it
 * only reads is `writes` (lib/agent/tool-writes.ts).
 * No tool that makes, changes or answers a trade is ever added: those stay in Hindsight, the owner's decision.
 */
import type { createResearchTools } from "@/lib/agent/tools";

type ToolName = keyof ReturnType<typeof createResearchTools>;

export const MCP_TOOLS = {
  get_analysts: "Read the analysts",
  get_positions: "Read the account and its positions",
  get_stocks: "Read or screen stocks",
  get_trades: "Read the trades and what waits",
  get_playbooks: "Read the playbooks",
  get_market_context: "Read the market",
  get_writeups: "Read the write-ups",
  get_sec_filings: "Read SEC filings",
  get_news: "Read the news",
  get_settings: "Read the settings",
  get_discovery: "Read what discovery found",
  read_knowledge_library: "Read the trading library",
} as const satisfies Partial<Record<Exclude<ToolName, "place_trade" | "sell" | "add" | "withdraw_trade" | "propose_move">, string>>;

export type McpToolName = keyof typeof MCP_TOOLS;
