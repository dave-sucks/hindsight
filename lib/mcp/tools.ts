/**
 * The tools Hindsight offers to an outside app (ChatGPT, Claude) over MCP, each with the title the app shows. A name
 * added here is offered: its description, fields, code and reply are the tool's own (lib/agent/tools/), and whether it
 * only reads is `writes` (lib/agent/tool-writes.ts). One that writes is offered only while the connection's Read only is off.
 * No tool that makes, changes or answers a trade is ever added: those stay in Hindsight, the owner's decision.
 */
import type { createResearchTools } from "@/lib/agent/tools";
import { writes } from "@/lib/agent/tool-writes";
import { SAVE_ANALYST } from "@/mcp-views/contract";
import type { analystTools } from "./analysts";

// The chat's tools, and the ones toolsetFor adds (./context.ts).
type ToolName = keyof ReturnType<typeof createResearchTools> | "submit_thesis" | keyof ReturnType<typeof analystTools>;

/** What an app is told about a tool that the tool doesn't say itself. */
export interface OfferedTool {
  title: string;
  /** It can take off or write over something the owner would have to put back. Without it, a tool that writes only adds. */
  destructive?: true;
  /** It is of use only with this one, so it is offered only beside it. */
  with?: ToolName | typeof SAVE_ANALYST;
}

export const MCP_TOOLS = {
  get_analysts: { title: "Read the analysts" },
  get_positions: { title: "Read the account and its positions" },
  get_stocks: { title: "Read or screen stocks" },
  get_trades: { title: "Read the trades and what waits" },
  get_playbooks: { title: "Read the playbooks" },
  get_market_context: { title: "Read the market" },
  get_writeups: { title: "Read the write-ups" },
  get_sec_filings: { title: "Read SEC filings" },
  get_news: { title: "Read the news" },
  get_settings: { title: "Read the settings" },
  get_discovery: { title: "Read what discovery found" },
  read_knowledge_library: { title: "Read the trading library" },
  write_note: { title: "Write a note on a stock" },
  edit_triggers: { title: "Edit a stock's triggers", destructive: true },
  set_conviction: { title: "Set a stock's conviction or outlook", destructive: true },
  set_catalyst_date: { title: "Set a stock's event date", destructive: true },
  watch_stock: { title: "Watch a stock" },
  pass_on_stock: { title: "Pass on a stock", destructive: true },
  stop_watching: { title: "Stop watching a stock", destructive: true },
  watch_again: { title: "Watch a stock again", destructive: true },
  submit_thesis: { title: "Write a stock's thesis", destructive: true },
  dispatch_thesis_research: { title: "Send a stock to the Writer" },
  wait_for_thesis_refresh: { title: "Wait for the Writer", with: "dispatch_thesis_research" },
  suggest_new_analyst: { title: "Draft a new analyst", with: SAVE_ANALYST },
  suggest_analyst_change: { title: "Draft a change to an analyst", with: SAVE_ANALYST },
} as const satisfies Partial<Record<Exclude<ToolName, "place_trade" | "sell" | "add" | "withdraw_trade" | "propose_move">, OfferedTool>>;

export type McpToolName = keyof typeof MCP_TOOLS;

/** What the list says about one tool. */
export const offeredTool = (name: McpToolName): OfferedTool => MCP_TOOLS[name];

/** The one tool that is no agent's: it draws a read on the owner's screen (./server.ts). */
export const SHOW = "show";

/** Whether a tool's own reply is drawn: it changes something, or it is of use only with a tool that does (an analyst's draft, the wait for the Writer). A read answers in words, and SHOW draws it. */
export const drawsItself = (name: McpToolName): boolean => writes(name) || offeredTool(name).with !== undefined;
