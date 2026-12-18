"use client";

/**
 * ThesisCardRenderer — ui: "thesis-card"
 *
 * Draws the theses a message's tool calls touched, one list per kind, each
 * under its label in a ToolProgress fold like every other row on the run page:
 *
 *   the stocks read     ← get_theses: a line read of many stocks is the stock
 *                          table ("Reading the theses · 21", or "Held and
 *                          watched · 21"); a row or full read, or one stock, is
 *                          the stock row each ("Reading theses in full · 3",
 *                          "Reading GEV")
 *   the theses written  ← dispatch_thesis_research ("Writing theses · 3")
 *   the theses saved    ← record_thesis, show_thesis and the edits ("Wrote
 *                          theses · 2"), the carousel
 *
 * None is a row you act on, so each starts folded. Every label is one kind of
 * sentence, as every tool row's is: what the call read or did, then its count
 * after a dot (the owner, Dec 11, 2026).
 * Each tool call's renderer instance dispatches based on its tool name.
 * Only the FIRST renderer instance for each kind actually renders;
 * subsequent calls return null because the list collected from all
 * relevant tool parts already includes them.
 *
 * No deduping across lists — a thesis the agent read AND edited
 * appears in both. The chat is a log of what happened.
 */

import { StockRow, StockRows } from "@/components/domain/stock-row";
import { formatCurrency } from "@/lib/format";
import { useMemo, useState, type ReactNode } from "react";
import { useMessage } from "@assistant-ui/react";
import type { ToolResult } from "@/lib/agent/tool-result";
import { ThesisCarousel } from "@/components/domain/thesis-carousel";
import { StockTable } from "@/components/domain/stock-table";
import type { StockTable as StockTableData } from "@/lib/agent/stock-table";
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

const READ_TOOLS = new Set(["get_stocks", "get_theses"]);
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

/** A fold's label: what was read or done, then the list's count after a dot, as every tool row's label counts. */
const counted = (label: string, n: number) => `${label} · ${n}`;

/**
 * One list under its label, folded by the run page's one rule (`actedOn`,
 * lib/agent/tool-result.ts): none of these is a row you act on, so each is a
 * read and starts folded, its count in its label. Inside a group of calls the
 * group's label is the fold, so the list draws flat under it.
 */
// A read of theses carries its table, shown and never behind the fold (the owner, Dec 13, 2026). A fold of one
// stock's line is that line alone.
function Fold({ label, inGroup, children, open = false, bare = false }: { label: string; inGroup?: boolean; children?: ReactNode; open?: boolean; bare?: boolean }) {
  if (inGroup) return <>{children}</>;
  if (bare && children) return <div className="not-prose my-1">{children}</div>;
  return (
    <ToolProgress defaultOpen={open}>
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
    // A line read of many stocks is the stock table; everything else a read returns (a row or full read, one stock)
    // is the stock row, the fold's label saying how much was read (the owner, Dec 14, 2026).
    const reads = readParts.map(readOf).filter((r): r is StockRead => r !== null);
    const tableRead = reads.find((r) => r.depth === "line" && r.table && r.table.rows.length > 1) ?? null;
    const rowReads = reads.filter((r) => r !== tableRead);
    const rows = uniqueRows(rowReads.flatMap((r) => r.rows));
    if (!tableRead && rows.length === 0) return null;
    const deepest = rowReads.some((r) => r.depth === "full") ? " in full" : rowReads.some((r) => r.depth === "row") ? " in detail" : "";
    const rowsLabel = rows.length === 1 ? `Reading ${rows[0].ticker}${deepest}` : counted(`Reading theses${deepest}`, rows.length);
    return (
      <>
        {tableRead?.table ? (
          <Fold label={counted(given ? "Held and watched" : "Reading the theses", tableRead.table.rows.length)} inGroup={inGroup} open>
            <StockTable table={tableRead.table} />
          </Fold>
        ) : null}
        {rows.length > 0 ? (
          <Fold label={rowsLabel} inGroup={inGroup} open>
            <StockRows>
              {rows.map((r) => (
                <StockRow
                  key={r.id ?? r.ticker}
                  ticker={r.ticker}
                  status={r.status}
                  waiting={r.waiting}
                  text={r.text}
                  price={r.price}
                  hoverPrice
                  dayPct={r.dayPct}
                  onClick={() => setOpenThesis({ thesis_id: r.id, ticker: r.ticker, direction: null } as ThesisCardData)}
                />
              ))}
            </StockRows>
          </Fold>
        ) : null}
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
      <Fold label={writers.length === 1 ? `Sending $${writers[0].ticker} to the Writer` : counted("Sending to the Writer", writers.length)} inGroup={inGroup} open bare={writers.length === 1}>
        <WritingThesesTable writers={writers} />
      </Fold>
    );
  }

  if (allLoading) {
    return <Fold label={counted("Writing theses", myParts.length)} inGroup={inGroup} />;
  }

  const theses = collectWriteTheses(writeParts);
  if (theses.length === 0) return null;
  const heading = isWrite ? buildWriteHeading(writeParts, theses.length) : counted("Theses", theses.length);

  return (
    <Fold label={heading} inGroup={inGroup}>
      <ThesisCarousel theses={theses} />
    </Fold>
  );
}

// ── Card collection ──────────────────────────────────────────────────────────

type StockRead = { depth: "line" | "row" | "full"; table: StockTableData | null; rows: ReadRow[] };
type ReadRow = { id?: string; ticker: string; status: string | null; price: number | null; dayPct?: number | null; waiting?: string | null; text?: string | null };

/**
 * What a read row says after its status: the facts it carries, in a set order, the empty ones left out: the
 * position, the outlook and conviction, the opinion's first sentence (a read at row or full depth carries it).
 */
function readText(row: StockTableData["rows"][number]): string | null {
  const pct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
  const position = row.shares && row.cost != null ? `${row.shares} shares at ${formatCurrency(row.cost)}${row.gainPct != null ? `, ${pct(row.gainPct)}` : ""}` : null;
  const view = [row.outlook ? row.outlook[0].toUpperCase() + row.outlook.slice(1).toLowerCase() : null, row.conviction ? `${row.conviction.toLowerCase()} conviction` : null].filter(Boolean).join(", ");
  const opinion = typeof row.thesis?.outlookReason === "string" ? row.thesis.outlookReason.split(/(?<=[.!?])\s/)[0] : null;
  return [position, view || null, opinion].filter(Boolean).join(" · ") || null;
}

const CARD_STATUS: Record<string, string> = { HOLDING: "held", WATCHING: "watch", PROMOTED: "promoted", PASSED: "passed" };

/**
 * One get_theses call as the page draws it: its depth (the reply's, else the call's, else the default a reply saved
 * before Dec 14 was read at: full for stocks by name, line for a list) and its stocks. A reply's stock table gives the rows; a reply saved before it
 * carried one gives them from its cards.
 */
function readOf(p: Record<string, unknown>): StockRead | null {
  const r = (p.result ?? p.output) as Record<string, unknown> | undefined;
  if (!r || r.ok === false) return null;
  const data = (r.ok === true && r.data ? r.data : r) as Record<string, unknown>;
  const args = (p.args ?? p.input ?? {}) as Record<string, unknown>;
  const named = (Array.isArray(args.tickers) && args.tickers.length > 0) || (Array.isArray(args.ids) && args.ids.length > 0);
  const asked = data.detail ?? args.detail;
  const depth = asked === "line" || asked === "row" || asked === "full" ? asked : named ? "full" : "line";
  const stocks = data.stocks as StockTableData | undefined;
  if (stocks && Array.isArray(stocks.rows)) {
    return {
      depth,
      table: stocks,
      rows: stocks.rows.map((row) => ({ id: row.id, ticker: row.ticker, status: row.status || null, price: row.price, dayPct: row.dayPct, waiting: row.waiting, text: readText(row) })),
    };
  }
  const cards = (data.cards as ThesisCardData[] | undefined) ?? [];
  const rows = cards
    .filter((c) => c?.ticker)
    .map((c) => ({
      id: c.thesis_id,
      ticker: c.ticker,
      status: c.status === "RETIRED" ? (c.retired_reason ?? "retired").toLowerCase() : c.status ? CARD_STATUS[c.status] ?? null : null,
      price: null,
    }));
  return rows.length ? { depth, table: null, rows } : null;
}

/** Each stock once, the first read of it kept. */
function uniqueRows(rows: ReadRow[]): ReadRow[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const key = r.id ?? r.ticker;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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
  if (recordCount > 0 && updateCount === 0) return counted("Wrote theses", count);
  if (updateCount > 0 && recordCount === 0) return counted("Edited theses", count);
  return counted("Wrote and edited theses", count);
}
