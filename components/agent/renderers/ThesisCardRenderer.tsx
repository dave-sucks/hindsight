"use client";

/**
 * ThesisCardRenderer — ui: "thesis-card"
 *
 * Draws the theses a message's tool calls touched, one list per kind, each
 * under its label in a ToolProgress fold like every other row on the run page:
 *
 *   the stocks read     ← get_theses: the stock table ("Given at the start ·
 *                          21 stocks", or "Reading · …"), the stocks in a
 *                          situation, and the stocks opened by name
 *   the theses written  ← dispatch_thesis_research ("Writing 3 theses")
 *   the theses saved    ← record_thesis, show_thesis and the edits ("Wrote 2
 *                          theses"), the carousel
 *
 * None is a row you act on, so each starts folded with its count in its label.
 * Each tool call's renderer instance dispatches based on its tool name.
 * Only the FIRST renderer instance for each kind actually renders;
 * subsequent calls return null because the list collected from all
 * relevant tool parts already includes them.
 *
 * No deduping across lists — a thesis the agent read AND edited
 * appears in both. The chat is a log of what happened.
 */

import { useMemo, useState, type ReactNode } from "react";
import { useMessage } from "@assistant-ui/react";
import type { ToolResult } from "@/lib/agent/tool-result";
import { ThesisCarousel } from "@/components/domain/thesis-carousel";
import { ReadThesesTable } from "@/components/domain/read-theses-table";
import { StockTable } from "@/components/domain/stock-table";
import type { StockTable as StockTableData } from "@/lib/agent/stock-table";
import { passedTable, type PassedFacts } from "@/lib/agent/passed-line";
import { ToolProgressTable } from "@/components/ai-elements/tool-progress";
import { WritingThesesTable } from "@/components/domain/writing-theses-table";
import { collectDispatched } from "@/lib/chat/dispatched-writers";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";
import {
  ToolProgress,
  ToolProgressHeader,
  ToolProgressContent,
} from "@/components/ai-elements/tool-progress";
import type { ThesisCardData } from "@/components/agent/sheets/ThesisSheet";

interface Props {
  toolName: string;
  toolCallId?: string;
  result: Extract<ToolResult, { ok: true }>;
  loading: boolean;
  /**
   * The parts to draw from, when the card isn't inside a message: a run's book
   * at the top of its page (lib/agent/book-card.ts). Inside a message, its own parts.
   */
  parts?: readonly unknown[];
  /** What the run was given at its start (its first message), not a read it made: labelled so, apart from its tool calls. */
  given?: boolean;
  /** Inside a group of calls (ToolCallGroup): the group's label is the fold, so the list draws flat. */
  inGroup?: boolean;
}

const READ_TOOLS = new Set(["get_theses"]);
/** A dispatched writer is a thesis being written — its own section. */
const DISPATCH_TOOLS = new Set(["dispatch_thesis_research"]);
/**
 * The thesis edits, one tool each since 2026-11-18 (update_thesis on older runs); each returned its card under data.card.
 * Since ER-150 they and pass_on_stock draw through the run page's one table (the stock's row, `withStockRow`,
 * lib/agent/reply-lines.ts): these are for the runs saved before.
 */
const EDIT_TOOLS = new Set(["update_thesis", "write_note", "edit_triggers", "set_conviction", "set_catalyst_date", "stop_watching", "watch_again"]);
const WRITE_TOOLS = new Set(["record_thesis", "show_thesis", "pass_on_stock", ...EDIT_TOOLS]);

export function ThesisCardRenderer(props: Props) {
  return props.parts ? <ThesisCards {...props} content={props.parts} /> : <InMessage {...props} />;
}

/** The card inside a message: it draws from the message's own parts. */
function InMessage(props: Props) {
  const content = useMessage((m) => m.content);
  return <ThesisCards {...props} content={content} />;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * One list under its label, folded by the run page's one rule (`actedOn`,
 * lib/agent/tool-result.ts): none of these is a row you act on, so each is a
 * read and starts folded, its count in its label. Inside a group of calls the
 * group's label is the fold, so the list draws flat under it.
 */
function Fold({ label, inGroup, children }: { label: string; inGroup?: boolean; children?: ReactNode }) {
  if (inGroup) return <>{children}</>;
  return (
    <ToolProgress>
      <ToolProgressHeader>{label}</ToolProgressHeader>
      {children ? <ToolProgressContent>{children}</ToolProgressContent> : null}
    </ToolProgress>
  );
}

function ThesisCards({ toolName, toolCallId, loading, content, given, inGroup }: Props & { content: readonly unknown[] }) {
  const [openThesis, setOpenThesis] = useState<ThesisCardData | null>(null);

  // Split tool-call parts in this message into Read / Write buckets.
  const { readParts, writeParts, dispatchParts } = useMemo(() => {
    const all = (content as unknown[])
      .map((p) => p as Record<string, unknown>)
      .filter((p) => p?.type === "tool-call");
    return {
      readParts: all.filter((p) => READ_TOOLS.has(p.toolName as string)),
      writeParts: all.filter((p) => WRITE_TOOLS.has(p.toolName as string)),
      dispatchParts: all.filter((p) => DISPATCH_TOOLS.has(p.toolName as string)),
    };
  }, [content]);

  const isRead = READ_TOOLS.has(toolName);
  const isWrite = WRITE_TOOLS.has(toolName);
  const isDispatch = DISPATCH_TOOLS.has(toolName);

  // Each call instance renders only when it's the first call of its kind
  // in the message. Subsequent calls of the same kind collapse into the
  // already-rendered surface (table for reads, carousel for writes).
  const myParts = isRead ? readParts : isDispatch ? dispatchParts : writeParts;
  const myIndex = myParts.findIndex((p) => p.toolCallId === toolCallId);
  if (myIndex > 0) return null;

  // While the first call of its kind runs and none has a result, its label
  // stands alone, folded, as any other running call's does.
  const readyCount = myParts.filter(
    (p) => (p.result ?? p.output) !== undefined,
  ).length;
  const allLoading = readyCount === 0 && loading;

  if (isRead) {
    if (allLoading) return <Fold label="Reading theses" inGroup={inGroup} />;
    // Each read shows as what it was. A read of the whole list carries the stock table (the rows the agent was
    // given, column for column) and the stocks in a situation; a read by ticker is the stocks the run opened.
    const stocks = collectStockTable(readParts);
    const listed = collectReadTheses(readParts.filter(carriesTable));
    const opened = collectReadTheses(readParts.filter((p) => !carriesTable(p)));
    const passed = collectPassed(readParts);
    if (listed.length === 0 && opened.length === 0 && !stocks && passed.length === 0) return null;
    const list = (label: string, theses: ThesisCardData[]) =>
      theses.length > 0 ? (
        <Fold label={label} inGroup={inGroup}>
          <ReadThesesTable theses={theses} onRowClick={setOpenThesis} />
        </Fold>
      ) : null;
    return (
      <>
        {stocks ? (
          <Fold label={`${given ? "Given at the start" : "Reading"} · ${count(stocks.rows.length, "stock", "stocks")}`} inGroup={inGroup}>
            <StockTable table={stocks} />
          </Fold>
        ) : null}
        {list(`${count(listed.length, "stock", "stocks")} in a situation`, listed)}
        {passed.length > 0 ? (
          <Fold label={`Passed on or dropped · ${count(passed.length, "stock", "stocks")}`} inGroup={inGroup}>
            <ToolProgressTable {...passedTable(passed)} />
          </Fold>
        ) : null}
        {list(stocks || listed.length ? `Opened ${count(opened.length, "stock", "stocks")}` : given ? `Given at the start · ${count(opened.length, "stock", "stocks")}` : `Reading ${count(opened.length, "thesis", "theses")}`, opened)}
        {openThesis ? (
          <ThesisSheet
            open={openThesis !== null}
            onOpenChange={(o) => {
              if (!o) setOpenThesis(null);
            }}
            {...openThesis}
          />
        ) : null}
      </>
    );
  }

  // Every writer this message dispatched, in one table — three tickers sent
  // off together are one thing happening, not three paragraphs.
  if (isDispatch) {
    const writers = collectDispatched(dispatchParts);
    if (writers.length === 0) return null;
    return (
      <Fold label={`Writing ${count(writers.length, "thesis", "theses")}`} inGroup={inGroup}>
        <WritingThesesTable writers={writers} />
      </Fold>
    );
  }

  if (allLoading) {
    return <Fold label={myParts.length > 1 ? `Writing ${myParts.length} theses` : "Writing the thesis"} inGroup={inGroup} />;
  }

  const theses = collectWriteTheses(writeParts);
  if (theses.length === 0) return null;
  const heading = isWrite ? buildWriteHeading(writeParts, theses.length) : `${count(theses.length, "thesis", "theses")}`;

  return (
    <Fold label={heading} inGroup={inGroup}>
      <ThesisCarousel theses={theses} />
    </Fold>
  );
}

// ── Card collection ──────────────────────────────────────────────────────────

/**
 * get_theses returns `data.theses` (raw enriched rows) and `data.cards`
 * (ThesisCardData[] in render shape). Use cards when present, fall back
 * to a minimal mapping from theses for older results.
 */
/** Whether a read's result carries the stock table: a read of the whole list, not of stocks by name. */
function carriesTable(p: Record<string, unknown>): boolean {
  const r = (p.result ?? p.output) as Record<string, unknown> | undefined;
  const data = (r?.ok === true && r.data ? r.data : r) as { stocks?: StockTableData } | undefined;
  return Array.isArray(data?.stocks?.rows);
}

/** The stocks passed on or dropped that this message's reads listed, each once: the same facts as the agent's lines. */
function collectPassed(parts: Record<string, unknown>[]): PassedFacts[] {
  const seen = new Set<string>();
  const out: PassedFacts[] = [];
  for (const p of parts) {
    const r = (p.result ?? p.output) as Record<string, unknown> | undefined;
    const data = (r?.ok === true && r.data ? r.data : r) as { passed?: unknown } | undefined;
    if (!Array.isArray(data?.passed)) continue;
    for (const x of data.passed as PassedFacts[]) {
      if (typeof x !== "object" || x === null || !x.thesisId || seen.has(x.thesisId)) continue;
      seen.add(x.thesisId);
      out.push(x);
    }
  }
  return out;
}

/** The stock table of the first read of the whole list in this message, when one carries it. */
function collectStockTable(parts: Record<string, unknown>[]): StockTableData | null {
  for (const p of parts) {
    const r = (p.result ?? p.output) as Record<string, unknown> | undefined;
    const data = (r?.ok === true && r.data ? r.data : r) as { stocks?: StockTableData } | undefined;
    if (data?.stocks && Array.isArray(data.stocks.rows)) return data.stocks;
  }
  return null;
}

function collectReadTheses(
  parts: Record<string, unknown>[],
): ThesisCardData[] {
  const out: ThesisCardData[] = [];
  for (const p of parts) {
    const r = (p.result ?? p.output) as Record<string, unknown> | undefined;
    if (!r) continue;
    const data = (r.ok === true && r.data ? r.data : r) as Record<
      string,
      unknown
    >;
    const cards = (data.cards as ThesisCardData[] | undefined) ?? [];
    for (const c of cards) {
      // P1-24: a card's `direction` can legitimately be null now — an
      // unresearched WATCHING seed, or a PASSED row (a pass stores
      // direction=null; its meaning is on status). Gate on ticker only;
      // dropping null-direction cards would hide passed/seed rows.
      if (c?.ticker) out.push(c);
    }
  }
  return out;
}

/**
 * Write-side parts: record_thesis (+show_thesis alias) carry their card
 * data on the input args. update_thesis returns it under data.card. Both
 * shapes flow through a single mapper.
 *
 * 2026-05-13 — suppress failed-attempt cards. A failed record_thesis call
 * (Zod rejection at the AI SDK layer, or a gate-rejection inside execute()
 * returning status: "FAILED" / "USE_UPDATE_THESIS" / "CROSS_ANALYST_OVERLAP")
 * previously rendered as a full thesis card alongside the successful retry —
 * which is how the 2026-05-13 INTC run showed "Wrote 2 theses" for what
 * was actually 1 success + 1 pe_ratio-null rejection. The DB only ever has
 * the one row; the second card is a UI lie.
 */
function collectWriteTheses(
  parts: Record<string, unknown>[],
): ThesisCardData[] {
  const out: ThesisCardData[] = [];
  for (const p of parts) {
    const r = (p.result ?? p.output) as Record<string, unknown> | undefined;
    if (!r) continue;

    // AI SDK error envelope — Zod input validation failures land here with
    // `type: "error-text"` and no `data` payload. Skip without rendering.
    if (r.type === "error-text") continue;

    // Explicit failure envelope from defineTool — `ok === false` means
    // execute() threw and the error was caught upstream.
    if (r.ok === false) continue;

    const data = (r.ok === true && r.data ? r.data : r) as Record<
      string,
      unknown
    >;

    // Tool-internal rejection envelopes return a normal-shaped result with
    // status set to one of these non-success values + thesis_id: null. We
    // do NOT want to render a thesis card for any of them — the rejection
    // narration in the chat already tells the user what happened.
    const status = data.status as string | undefined;
    const isRejection =
      status === "FAILED" ||
      status === "USE_UPDATE_THESIS" ||
      status === "CROSS_ANALYST_OVERLAP";
    if (isRejection) continue;

    // update_thesis: data.card holds the post-update snapshot.
    if (data.card && (data.card as ThesisCardData).ticker) {
      out.push(data.card as ThesisCardData);
      continue;
    }

    // record_thesis / show_thesis: read input args + result envelope, same
    // as the original renderer. Keeps backward compat with persisted
    // RunMessages that pre-date the data.card shape.
    const inputArgs = (p.args ?? p.input ?? {}) as Record<string, unknown>;
    const display =
      inputArgs.ticker && inputArgs.direction ? inputArgs : data;
    if (!display.ticker || !display.direction) continue;

    // Belt + suspenders: if we reached here without a thesis_id AND we
    // don't have an existing_thesis_id (which the USE_UPDATE_THESIS branch
    // already skipped), the call didn't actually persist a row — don't
    // render the card.
    const persistedId =
      (data.thesis_id as string | undefined) ??
      (data.existing_thesis_id as string | undefined);
    if (!persistedId && status !== undefined) continue;

    out.push({
      thesis_id: persistedId,
      ticker: display.ticker as string,
      // P1-24: the agent still SENDS direction:"PASS" as an input alias; a
      // pass renders as direction=null (its meaning lives on status=PASSED).
      direction:
        display.direction === "LONG" || display.direction === "SHORT"
          ? (display.direction as "LONG" | "SHORT")
          : null,
      reasoning_summary: display.reasoning_summary as string | undefined,
      triggers: Array.isArray(data.triggers) ? (data.triggers as string[]) : undefined,
      paid: typeof data.paid === "number" ? data.paid : null,
      signal_types: (display.signal_types as string[]) ?? [],
      company_name: display.company_name as string | null | undefined,
      status: (data.status as ThesisCardData["status"]) ?? "WATCHING",
    });
  }
  return out;
}

// ── Heading text ─────────────────────────────────────────────────────────────

function buildWriteHeading(
  parts: Record<string, unknown>[],
  count: number,
): string {
  const recordCount = parts.filter(
    (p) => p.toolName === "record_thesis" || p.toolName === "show_thesis",
  ).length;
  const updateCount = parts.filter((p) => EDIT_TOOLS.has(p.toolName as string)).length;
  const noun = count === 1 ? "thesis" : "theses";
  if (recordCount > 0 && updateCount === 0) return `Wrote ${count} ${noun}`;
  if (updateCount > 0 && recordCount === 0) return `Edited ${count} ${noun}`;
  return `Wrote / edited ${count} ${noun}`;
}
