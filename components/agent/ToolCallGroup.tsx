"use client";

import { StockRow, StockRows } from "@/components/domain/stock-row";
import { toolIcon } from "@/components/agent/tool-icon";

/**
 * ToolCallGroup — generic collapsible group.
 *
 * Groups consecutive tool-call parts with the same groupId into one
 * ToolProgress block. Every child renders via <ToolCallRow inGroup />.
 * Solo parts (no groupId) render via <ToolCallRow /> directly.
 *
 * Zero knowledge of group type. Zero special-case blocks.
 */

import { useMessage } from "@assistant-ui/react";
import { useMemo, type ReactNode } from "react";
import { ToolCallRow, type OwnersCall } from "./ToolCallRow";
import { asksIn, type OwnersAsk } from "@/lib/agent/owners-yes";
import { actedOn, itemCount, normalizeToolResult, type ToolUIItem } from "@/lib/agent/tool-result";
import { actedOnOneStock, deriveItems } from "./renderers/ToolUIRenderer";

/** The group of calls that each acted on one stock. */
const STOCKS = "__stocks";

/** The Writer runs a message's calls started, by the run's id. */
function writerRunsIn(content: readonly unknown[]): Set<string> {
  const ids = new Set<string>();
  for (const p of content as ToolCallPartLike[]) {
    if (p?.type !== "tool-call" || p.toolName !== "dispatch_thesis_research") continue;
    const raw = p.result ?? p.output;
    if (raw == null) continue;
    const n = normalizeToolResult(p.toolName, raw);
    const id = n.ok ? (n.data as { childRunId?: unknown } | null)?.childRunId : undefined;
    if (typeof id === "string") ids.add(id);
  }
  return ids;
}

type ToolCallPartLike = { type?: string; toolName: string; result?: unknown; output?: unknown; args?: Record<string, unknown>; input?: Record<string, unknown> };

/** The stock a call acted on, by its row. */
function stockOf(part: { toolName: string; result?: unknown; output?: unknown; args?: Record<string, unknown>; input?: Record<string, unknown> }): string | undefined {
  const raw = part.result ?? part.output;
  if (raw == null) return undefined;
  const n = normalizeToolResult(part.toolName, raw);
  return n.ok ? actedOnOneStock(deriveItems(n.data as Record<string, unknown> | null, part.args ?? part.input, n.summary))?.ticker : undefined;
}
import { useToolDedupeCursor } from "./tool-dedupe-context";
import {
  ToolProgress,
  ToolProgressHeader,
  ToolProgressContent,
} from "@/components/ai-elements/tool-progress";
import {
  extractToolSources,
  dedupeSources,
  SourceChips,
} from "@/components/assistant-ui/tool-uis/tool-ui-shared";

// ── Types ─────────────────────────────────────────────────────────────────────

interface ToolCallPart {
  type: string;
  toolName: string;
  toolCallId?: string;
  args?: Record<string, unknown>;
  input?: Record<string, unknown>;
  result?: unknown;
  output?: unknown;
  state?: string;
  /** assistant-ui's mark on a call waiting for a person: the AI SDK's approval (`{ type: "human", payload: { id } }`). */
  interrupt?: { type?: string; payload?: unknown };
  isError?: boolean;
}

/**
 * A call that asked for the owner's yes (lib/agent/owners-yes.ts), by its question beside it on the message: waiting
 * on him (the SDK's approval id), or the no he gave. Any other state draws as the call's own row.
 */
function ownersOf(part: ToolCallPart, asks: Map<string, OwnersAsk>): OwnersCall | undefined {
  const ask = part.toolCallId ? asks.get(part.toolCallId) : undefined;
  if (!ask) return undefined;
  const waiting = part.interrupt?.type === "human" ? (part.interrupt.payload as { id?: unknown } | undefined)?.id : undefined;
  if (typeof waiting === "string") return { ...ask, approvalId: waiting };
  // A denial is the SDK's `{ error }` with no tool envelope (`ok`) around it.
  const raw = (part.result ?? part.output) as { ok?: unknown; error?: unknown } | null | undefined;
  if (part.isError && raw && typeof raw === "object" && raw.ok === undefined) return { ...ask, denied: typeof raw.error === "string" ? raw.error : "" };
  return undefined;
}

type Block =
  | { kind: "solo"; part: ToolCallPart; index: number }
  | { kind: "group"; groupId: string; parts: Array<{ part: ToolCallPart; index: number }> };

interface ToolGroupProps {
  startIndex: number;
  endIndex: number;
  children?: ReactNode;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function ToolCallGroup({ startIndex, endIndex }: ToolGroupProps) {
  const content = useMessage((m) => m.content);
  // The questions this message's calls asked the owner, by call id.
  const asks = useMemo(() => asksIn(content as readonly unknown[]), [content]);
  // The Writer runs this message started: waiting on one is the same step as sending it, drawn by the send's row.
  const sentToWriter = useMemo(() => writerRunsIn(content as readonly unknown[]), [content]);
  // Cross-message dedup cursor. Each ToolCallGroup renders for ONE
  // message only, so within-message dedup can't catch the same tool
  // call repeated across adjacent messages. The cursor here is a
  // shared ref updated as each ToolCallGroup renders — React renders
  // messages top-down, so by the time this instance runs, the cursor
  // holds the previous message's last key.
  const dedupeCursor = useToolDedupeCursor();

  const blocks = useMemo<Block[]>(() => {
    const result: Block[] = [];
    let groupBuffer: Array<{ part: ToolCallPart; index: number }> | null = null;
    let activeGroupId: string | null = null;

    const flushGroup = () => {
      if (groupBuffer && groupBuffer.length > 0) {
        result.push({ kind: "group", groupId: activeGroupId!, parts: groupBuffer });
        groupBuffer = null;
        activeGroupId = null;
      }
    };

    const stableArgKey = (part: ToolCallPart): string => {
      const args = part.args ?? part.input ?? {};
      try {
        return `${part.toolName}::${JSON.stringify(args)}`;
      } catch {
        return part.toolName;
      }
    };

    // Seed local cursor from the cross-message cursor. This way dedup
    // catches BOTH (a) duplicates inside this message's parts and (b)
    // a duplicate at the top of this message that matches the last
    // call of the PREVIOUS message.
    //
    // IMPORTANT: prevArgKey persists across non-tool-call parts. If the
    // model emits `tool-call X → reasoning/text → tool-call X`, we
    // still want to skip the second. Only the *grouping* breaks on
    // non-tool-call boundaries (via flushGroup), NOT the dedup key.
    let prevArgKey: string | null = dedupeCursor.current.lastKey;

    for (let i = startIndex; i <= endIndex; i++) {
      const part = (content as unknown[])[i] as ToolCallPart | undefined;
      if (!part || part.type !== "tool-call") {
        flushGroup();
        continue;
      }

      const waitedOn = (part.args ?? part.input)?.child_run_id;
      if (part.toolName === "wait_for_thesis_refresh" && typeof waitedOn === "string" && sentToWriter.has(waitedOn)) continue;

      const argKey = stableArgKey(part);
      if (argKey === prevArgKey) {
        // Skip duplicate consecutive tool call with identical args.
        continue;
      }
      prevArgKey = argKey;

      const rawResult = part.result ?? part.output;
      const normalized = rawResult != null
        ? normalizeToolResult(part.toolName, rawResult)
        : null;

      // Calls side by side that each did one thing to one stock (notes, a conviction set) are one step: one parent, a
      // stock row each (the owner, Dec 13, 2026).
      const onOneStock =
        normalized?.ok && actedOnOneStock(deriveItems(normalized.data as Record<string, unknown> | null, part.args ?? part.input, normalized.summary)) != null;
      // A stock read and a stock sent to the Writer draw their own list under their own label (ThesisCardRenderer), never folded under another call's.
      const partGroupId = onOneStock ? STOCKS : normalized?.ok && normalized.ui !== "thesis-card" ? normalized.groupId ?? null : null;

      if (partGroupId) {
        if (partGroupId === activeGroupId) {
          groupBuffer!.push({ part, index: i });
        } else {
          flushGroup();
          activeGroupId = partGroupId;
          groupBuffer = [{ part, index: i }];
        }
      } else {
        flushGroup();
        result.push({ kind: "solo", part, index: i });
      }
    }

    flushGroup();

    // Publish this message's last key back to the cross-message cursor
    // so the NEXT message's ToolCallGroup sees it. Done in the render
    // pass, not a useEffect, so the next message renders with correct
    // state on this same pass.
    dedupeCursor.current.lastKey = prevArgKey;

    return result;
  }, [content, startIndex, endIndex, dedupeCursor, sentToWriter]);

  if (blocks.length === 0) return null;

  return (
    <>
      {blocks.map((block, idx) => {
        // Single-element group? Render as solo — otherwise the group
        // wrapper's header and the child's own header are identical,
        // and the user sees the same label stacked twice (e.g.
        // "Reading the Catalyst Event playbook" nested inside
        // "Reading the Catalyst Event playbook"). The group wrapper
        // only earns its keep when it's collapsing ≥2 sibling calls
        // under one label.
        if (block.kind === "solo" || (block.kind === "group" && block.parts.length === 1)) {
          const { part, index } = block.kind === "solo"
            ? block
            : { part: block.parts[0].part, index: block.parts[0].index };
          const rawResult = part.result ?? part.output;
          const args = part.args ?? part.input ?? {};
          const isLoading = rawResult === undefined && part.state !== "output-available";
          return (
            <ToolCallRow
              key={`solo-${index}`}
              toolName={part.toolName}
              toolCallId={part.toolCallId}
              args={args as Record<string, unknown>}
              rawResult={rawResult}
              loading={isLoading}
              owners={ownersOf(part, asks)}
            />
          );
        }

        // Generic group — ONE ToolProgress, all children via ToolCallRow
        const loadingAny = block.parts.some(
          (p) => (p.part.result ?? p.part.output) === undefined,
        );
        // Each call's rows, as its own row draws them.
        const partItems = block.parts.map(({ part }): ToolUIItem[] => {
          const raw = part.result ?? part.output;
          if (raw == null) return [];
          const normalized = normalizeToolResult(part.toolName, raw);
          if (!normalized.ok) return [];
          const data = normalized.data as Record<string, unknown> | null;
          return deriveItems(data, part.args ?? part.input, normalized.summary);
        });
        // Open when a call in it holds something you act on (a trade card, a
        // suggested chat); a group of reads folds, like a single read.
        const groupActedOn = partItems.some((items) => actedOn(items));
        // A table, a trade card or a stock's row is shown, never behind the fold (the owner, Dec 13, 2026).
        const groupShown = groupActedOn || partItems.some((items) => items.some((it) => it.kind === "table" || it.kind === "proposal"));
        // A folded group's label counts what a single read's does: the stocks or trades its calls list.
        const groupCount = partItems.reduce((n, items) => n + itemCount(items), 0);

        // Derive a Chain-of-Thought-style header: the first part's
        // progressLabel as the narrative lead, with the group's count when it
        // folds, the way a single read's label carries its own. Falls back to
        // the groupId (a short noun) when no part has a label yet.
        const progressLabels = block.parts
          .map(({ part }) => {
            const rawResult = part.result ?? part.output;
            if (rawResult == null) return null;
            const normalized = normalizeToolResult(part.toolName, rawResult);
            return normalized.ok ? normalized.progressLabel ?? null : null;
          })
          .filter((l): l is string => typeof l === "string" && l.length > 0);

        let header: string;
        if (progressLabels.length > 0) {
          header = progressLabels[0];
        } else {
          const tickers = [
            ...new Set(
              block.parts
                .map(({ part }) => {
                  const args = (part.args ?? part.input ?? {}) as Record<string, unknown>;
                  return args.ticker as string | undefined;
                })
                .filter(Boolean) as string[],
            ),
          ];
          header = tickers.length > 0 ? `${block.groupId} ${tickers.join(", ")}` : block.groupId;
        }
        if (block.groupId === STOCKS) {
          // One kind of call says its own label; a mix says the stocks it worked on, each once.
          const kinds = new Set(progressLabels);
          const stocks = [...new Set(block.parts.map(({ part }) => stockOf(part)).filter((t): t is string => !!t))];
          header =
            kinds.size <= 1 && progressLabels.length > 0
              ? `${progressLabels[0]} · ${block.parts.length}`
              : stocks.length === 1
                ? `Working on $${stocks[0]}`
                : `Working on ${stocks.length || block.parts.length} stocks`;
        } else if (!groupActedOn && !loadingAny && groupCount > 1) header = `${header} · ${groupCount}`;

        // Every source the group's calls cited, de-duplicated by url and shown
        // ONCE at the end. Seven sibling calls to Finnhub used to print seven
        // identical chip rows, one under each line.
        const groupSources = dedupeSources(
          block.parts.flatMap(({ part }) => {
            const raw = (part.result ?? part.output) as Record<string, unknown> | undefined;
            return raw ? extractToolSources({ ...raw, _sources: raw.sources }) : [];
          }),
        );
        const calls = block.parts.map(({ part, index }) => {
                const rawResult = part.result ?? part.output;
                const args = part.args ?? part.input ?? {};
                const isLoading = rawResult === undefined && part.state !== "output-available";
                return (
                  <ToolCallRow
                    key={index}
                    toolName={part.toolName}
                    toolCallId={part.toolCallId}
                    args={args as Record<string, unknown>}
                    rawResult={rawResult}
                    loading={isLoading}
                    inGroup
                    owners={ownersOf(part, asks)}
                  />
                );
              });
        return (
          <ToolProgress key={`group-${idx}`} defaultOpen={groupShown}>
            <ToolProgressHeader
              loading={loadingAny}
              icon={block.parts.every(({ part }) => part.toolName === "web_search") ? toolIcon("web_search") : undefined}
            >
              {header}
            </ToolProgressHeader>
            <ToolProgressContent>
              {/* The stock rows of a group of actions sit tight, as one list; other calls keep their spacing. */}
              {block.groupId === STOCKS ? <StockRows>{calls}</StockRows> : <div className="space-y-3">{calls}</div>}
              <SourceChips sources={groupSources} />
            </ToolProgressContent>
          </ToolProgress>
        );
      })}
    </>
  );
}
