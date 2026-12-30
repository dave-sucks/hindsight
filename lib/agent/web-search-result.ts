/**
 * The model's own web search, as the result a page draws. Our tools reply with a summary; the providers' searches
 * reply with the pages alone (Anthropic, the query is the call's) or the query and the pages (OpenAI, the call is
 * empty), and a page they opened or searched within is a step of its own.
 */
import type { ToolResult, ToolSource } from "@/lib/agent/tool-result";

type Page = { url?: unknown; title?: unknown };

/** A page as a source: its site, its title or else its address, and its link. Null for anything that is not a web address. */
function sourceOf(page: Page): ToolSource | null {
  if (typeof page?.url !== "string" || !URL.canParse(page.url)) return null;
  const url = new URL(page.url);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const site = url.hostname.replace(/^www\./, "");
  const title = typeof page.title === "string" && page.title.trim() ? page.title.trim() : `${site}${url.pathname}`.replace(/\/$/, "");
  return { provider: site, title, url: page.url };
}

/** What a saved web search looked for and the pages it read; null when it is not a provider's search. */
export function webSearchResult(raw: unknown, args?: Record<string, unknown>): ToolResult | null {
  if (raw == null || typeof raw !== "object" || "ok" in raw) return null;
  const { action, sources, errorCode } = raw as { action?: { type?: string; query?: unknown; url?: unknown }; sources?: unknown; errorCode?: unknown };
  if (typeof errorCode === "string") return { ok: false, error: `The web search didn't run (${errorCode.replace(/_/g, " ")}).`, retryable: true, sources: [] };
  if (!Array.isArray(raw) && !action) return null;
  const opened = action?.url != null;
  const pages = (Array.isArray(raw) ? raw : opened ? [{ url: action?.url }] : Array.isArray(sources) ? sources : []) as Page[];
  const read = pages.map(sourceOf).filter((s): s is ToolSource => s != null);
  const query = [args?.query, action?.query].find((q): q is string => typeof q === "string" && !!q.trim())?.trim();
  const did = opened ? `Opening ${read[0]?.provider ?? "a page"}` : query ?? "Searching the web";
  return {
    ok: true,
    ui: "tool-ui",
    groupId: "Searching the web",
    progressLabel: !opened && query ? `Searching the web for "${query}"` : did,
    summary: did,
    data: { items: [{ kind: "generic", text: did }] },
    sources: read,
  };
}
