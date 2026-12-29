/**
 * What the MCP server and the in-chat view agree on. The server puts the payload in a tool result's `_meta` under
 * RESULT_KEY, which only the view reads; the model reads the result's text.
 */
import type { ToolResult } from "@/lib/agent/tool-result";

export const RESULT_KEY = "hindsight/result";

/** The looks the view draws (`ToolUI`, lib/agent/tool-result.ts); any other `ui` draws a plain line with a link. */
export const VIEW_LOOKS = ["tool-ui", "thesis-card", "config-preview"] as const;

/** The only outside things the view loads, all images: the stocks' logos (components/StockLogo.tsx) and the source chips' site icons, which Google redirects to gstatic. */
export const VIEW_RESOURCE_DOMAINS: string[] = ["https://assets.parqet.com", "https://www.google.com", "https://*.gstatic.com"];

export interface ViewPayload {
  /** The tool's name, as the run page's row is given it. */
  tool: string;
  result: ToolResult;
  /** A change to an analyst: its settings now, so the card draws the change side by side. Absent on a new analyst. */
  currentConfig?: Record<string, unknown>;
  /** With `currentConfig`: what the analyst holds or watches, so the watchlist row says only what it adds. */
  heldOrWatched?: string[];
}
