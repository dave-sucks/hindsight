/**
 * How a message's tool calls are laid out on a run's page: each call its own row, calls of one kind side by side
 * folded under one label. Pure, so the page (components/agent/ToolCallGroup.tsx) and a test lay them out the same way.
 */
import { normalizeToolResult, type ToolUIItem } from "@/lib/agent/tool-result";

/** The group of calls that each acted on one stock. */
export const STOCKS = "__stocks";

type TableItem = Extract<ToolUIItem, { kind: "table" }>;

/**
 * A reply that is a sentence or two and one stock's row: the row, led by the sentence's first clause with the stock's
 * own name taken out ("Note saved on GEV." → "Note saved"); the whole reply goes in the row's hover when it says more.
 */
export function actedOnOneStock(items: readonly ToolUIItem[]): { ticker: string; lead: string; detail?: string; status?: string; price?: number; dayPct?: number } | null {
  const tables = items.filter((it): it is TableItem => it.kind === "table");
  const texts = items.filter((it) => it.kind === "generic" && !it.link && it.text);
  if (tables.length !== 1 || texts.length === 0 || tables.length + texts.length !== items.length) return null;
  const table = tables[0];
  const ticker = table.rows.length === 1 ? table.rows[0].ticker : undefined;
  if (!ticker) return null;
  const whole = texts.map((t) => (t.kind === "generic" ? t.text : "")).join(" ").trim();
  const first = whole.split(/(?<=\.)\s/)[0].replace(/\.$/, "");
  const lead = first.replace(new RegExp(`\\s+(?:on|for|to)\\s+\\$?${ticker}\\b`, "i"), "").trim();
  const rest = whole.slice(first.length).replace(/^\.\s*/, "").trim();
  const cellOf = (...names: string[]) => {
    const at = table.columns.findIndex((c) => names.includes(c));
    const cell = at >= 0 ? table.rows[0].cells[at] : undefined;
    return (typeof cell === "string" ? cell : cell?.text) || undefined;
  };
  const num = (text?: string) => {
    const n = text ? Number.parseFloat(text.replace(/[$,%+]/g, "")) : Number.NaN;
    return Number.isFinite(n) ? n : undefined;
  };
  return { ticker, lead, detail: rest || undefined, status: cellOf("Status", "Ours"), price: num(cellOf("Price")), dayPct: num(cellOf("Day")) };
}

type LegacyTicker = { ticker: string; tag?: string; summary?: string; text?: string };

export function deriveItems(
  data: Record<string, unknown> | null,
  args: Record<string, unknown> | undefined,
  summary: string,
): ToolUIItem[] {
  if (!data) return [];

  // Preferred path: tool already returns the canonical items array
  if (Array.isArray(data.items)) return data.items as ToolUIItem[];

  // Legacy replay path: { tickers: [{ticker, tag, summary}] }
  if (Array.isArray(data.tickers)) {
    const tickers = data.tickers as LegacyTicker[];
    return tickers.map((t) => ({
      kind: "ticker" as const,
      ticker: t.ticker,
      tag: t.tag,
      text: t.text ?? t.summary ?? "",
    }));
  }

  // Legacy replay path: { content: "..." } (old GenericRenderer)
  if (typeof data.content === "string" && data.content.trim()) {
    return [{ kind: "generic", text: data.content }];
  }

  // Legacy single-ticker callsites (old TickerRenderer fallback)
  if (typeof args?.ticker === "string" && summary) {
    return [
      {
        kind: "ticker" as const,
        ticker: args.ticker as string,
        text: summary,
      },
    ];
  }

  return [];
}

/** The parts of a saved or live tool call that laying it out reads. */
export interface CallPart {
  type?: string;
  toolName: string;
  args?: Record<string, unknown>;
  input?: Record<string, unknown>;
  result?: unknown;
  output?: unknown;
}

export type Block<P extends CallPart> =
  | { kind: "solo"; part: P; index: number }
  | { kind: "group"; groupId: string; parts: Array<{ part: P; index: number }> };

/** The Writer runs a message's calls started, by the run's id. */
export function writerRunsIn(content: readonly unknown[]): Set<string> {
  const ids = new Set<string>();
  for (const p of content as CallPart[]) {
    if (p?.type !== "tool-call" || p.toolName !== "dispatch_thesis_research") continue;
    const raw = p.result ?? p.output;
    if (raw == null) continue;
    const n = normalizeToolResult(p.toolName, raw);
    const id = n.ok ? (n.data as { childRunId?: unknown } | null)?.childRunId : undefined;
    if (typeof id === "string") ids.add(id);
  }
  return ids;
}

/**
 * The message's calls from `startIndex` to `endIndex` as the page draws them, and the last call's key for the next
 * message's dedupe. A call the one before it repeated is skipped. Calls side by side that each did one thing to one
 * stock are one group; any other group is the same tool called again, never two tools that share a group id: a group's
 * label is its first call's, so a second tool folded under it would have no row of its own.
 */
export function callBlocks<P extends CallPart>(
  content: readonly unknown[],
  startIndex: number,
  endIndex: number,
  lastKey: string | null,
  sentToWriter: ReadonlySet<string>,
): { blocks: Block<P>[]; lastKey: string | null } {
  const blocks: Block<P>[] = [];
  let groupBuffer: Array<{ part: P; index: number }> | null = null;
  let activeGroupId: string | null = null;
  let activeKey: string | null = null;

  const flushGroup = () => {
    if (groupBuffer && groupBuffer.length > 0) {
      blocks.push({ kind: "group", groupId: activeGroupId!, parts: groupBuffer });
    }
    groupBuffer = null;
    activeGroupId = null;
    activeKey = null;
  };

  // OpenAI's web search says what it looked for in its reply and sends the call empty, so the reply's words are part of
  // the key: without them every search after the first reads as a repeat.
  const stableArgKey = (part: P, did: string): string => {
    const args = part.args ?? part.input ?? {};
    try {
      return `${part.toolName}::${JSON.stringify(args)}${did}`;
    } catch {
      return part.toolName;
    }
  };

  // The dedupe key persists across non-call parts: `call X → text → call X` still skips the second. Only the grouping
  // breaks on them.
  let prevArgKey = lastKey;

  for (let i = startIndex; i <= endIndex; i++) {
    const part = content[i] as P | undefined;
    if (!part || part.type !== "tool-call") {
      flushGroup();
      continue;
    }

    const waitedOn = (part.args ?? part.input)?.child_run_id;
    if (part.toolName === "wait_for_thesis_refresh" && typeof waitedOn === "string" && sentToWriter.has(waitedOn)) continue;

    const rawResult = part.result ?? part.output;
    const normalized = rawResult != null ? normalizeToolResult(part.toolName, rawResult, part.args ?? part.input) : null;

    const argKey = stableArgKey(part, part.toolName === "web_search" && normalized?.ok ? `::${normalized.summary}` : "");
    if (argKey === prevArgKey) continue;
    prevArgKey = argKey;

    // Calls side by side that each did one thing to one stock (notes, a conviction set) are one step: one parent, a
    // stock row each (the owner, Dec 13, 2026).
    const onOneStock =
      normalized?.ok && actedOnOneStock(deriveItems(normalized.data as Record<string, unknown> | null, part.args ?? part.input, normalized.summary)) != null;
    // A stock read and a stock sent to the Writer draw their own list under their own label (ThesisCardRenderer), never folded under another call's.
    const partGroupId = onOneStock ? STOCKS : normalized?.ok && normalized.ui !== "thesis-card" ? normalized.groupId ?? null : null;

    if (partGroupId) {
      const key = partGroupId === STOCKS ? STOCKS : `${partGroupId}::${part.toolName}`;
      if (groupBuffer && key === activeKey) {
        groupBuffer.push({ part, index: i });
      } else {
        flushGroup();
        activeGroupId = partGroupId;
        activeKey = key;
        groupBuffer = [{ part, index: i }];
      }
    } else {
      flushGroup();
      blocks.push({ kind: "solo", part, index: i });
    }
  }

  flushGroup();
  return { blocks, lastKey: prevArgKey };
}
