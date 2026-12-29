/**
 * One Hindsight tool result, drawn as the run page draws it (components/agent/ToolCallRow.tsx): the result's `ui` picks
 * the look, and each look is the run page's own component with this view's shell round it. Nothing here approves,
 * declines or makes a trade.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ConfigPreviewRenderer } from "@/components/agent/renderers/ConfigPreviewRenderer";
import { ThesisCards, type ThesisShell } from "@/components/agent/renderers/ThesisCards";
import { ToolRows, type ProposalShell } from "@/components/agent/renderers/ToolRows";
import { ToolErrorRow } from "@/components/agent/ToolErrorRow";
import { ToolUICallbacksProvider } from "@/components/assistant-ui/tool-uis/tool-ui-shared";
import { changedFields, splitDraft, type DraftedChange } from "@/components/analysts/builder-config";
import type { AgentConfigData } from "@/components/domain/agent-config-card";
import { ProposalRowCard } from "@/components/domain/proposal-row-card";
import { ThesisMiniCardFace } from "@/components/domain/thesis-mini-card-face";
import { WritingThesesRows } from "@/components/domain/writing-theses-rows";
import { Skeleton } from "@/components/ui/skeleton";
import type { ThesisCardData } from "@/components/agent/sheets/ThesisSheet";
import type { StockTableRow } from "@/lib/agent/stock-table";
import { normalizeToolResult, type ToolResult } from "@/lib/agent/tool-result";
import { VIEW_LOOKS, type ViewPayload } from "../contract";
import { useHost } from "./host";
import { OpenInHindsight } from "./OpenInHindsight";
import { ThesisPage } from "./ThesisPage";

type Ok = Extract<ToolResult, { ok: true }>;

export interface ViewProps {
  /** The result, once it came; null when the call sent none for the view. */
  payload: ViewPayload | null;
  /** The call's own arguments. */
  args?: Record<string, unknown>;
  state: "waiting" | "done" | "cancelled" | "failed";
  /** What went wrong, when the call itself failed. */
  error?: string;
  /** Create or Apply on an analyst, answered with what the save said. Without it there is a link to do it in Hindsight. */
  onConfirm?: (config: AgentConfigData) => Promise<ToolResult>;
}

export function View(props: ViewProps) {
  return <div className="p-4">{body(props)}</div>;
}

function body({ payload, args = {}, state, error, onConfirm }: ViewProps): ReactNode {
  if (state === "waiting") return <Skeleton className="h-6 w-48" />;
  if (state === "cancelled") return <Plain>The call was cancelled, so there is nothing to show.</Plain>;
  if (state === "failed") return <Plain>{error || "This view couldn't load."}</Plain>;
  if (!payload?.result) return <Plain>There is nothing to draw for this answer. The chat has it in words.</Plain>;

  // Read off the raw result: the run page reads a `ui` it doesn't know as an old row's name for the generic look.
  const raw = payload.result as { ok?: boolean; ui?: string };
  if (raw.ok && !(VIEW_LOOKS as readonly string[]).includes(raw.ui ?? "")) return <Plain href="/chat">This answer has no look here yet. The chat has it in words.</Plain>;
  const result = normalizeToolResult(payload.tool, payload.result);
  if (!result.ok) return <ToolErrorRow toolName={payload.tool} error={result.error} />;
  switch (result.ui) {
    case "thesis-card":
      return <Theses tool={payload.tool} args={args} result={result} />;
    case "config-preview":
      return <Config result={result} onConfirm={onConfirm} />;
    default:
      return <ToolRows toolName={payload.tool} args={args} result={result} loading={false} proposal={PROPOSAL} />;
  }
}

function Plain({ children, href }: { children: ReactNode; href?: string }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{children}</p>
      {href ? <OpenInHindsight href={href} /> : null}
    </div>
  );
}

// ── Trades ───────────────────────────────────────────────────────────────────

const PROPOSAL: ProposalShell = {
  Card: ({ expiresAt: _expiresAt, ...card }) => <ProposalRowCard {...card} actions={<OpenInHindsight href={`/stocks/${card.ticker}`} />} />,
  Answer: ({ ticker }) => <OpenInHindsight href={`/stocks/${ticker}`} />,
};

// ── Theses ───────────────────────────────────────────────────────────────────

/** The thesis on the view's one page; a row or a card opens it, and closing it brings the list back. */
const PageContext = createContext<(card: ThesisCardData | null) => void>(() => {});

/** The run page slides a sheet over the list; a chat's frame has no room for one, so the thesis takes the whole view. */
function Sheet({ open, onOpenChange, ...card }: ThesisCardData & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const show = useContext(PageContext);
  useEffect(() => {
    if (!open) return;
    show(card);
    onOpenChange(false);
  });
  return null;
}

function Card({ thesis }: { thesis: ThesisCardData }) {
  const show = useContext(PageContext);
  return <ThesisMiniCardFace thesis={thesis} state={null} quote={null} line={null} loading={false} onOpen={() => show(thesis)} />;
}

const SHELL: ThesisShell = { Sheet, Card, Writers: ({ writers }) => <WritingThesesRows writers={writers} runs={null} /> };

function Theses({ tool, args, result }: { tool: string; args: Record<string, unknown>; result: Ok }) {
  const host = useHost();
  const [page, setPage] = useState<ThesisCardData | null>(null);
  const parts = useMemo(() => [{ type: "tool-call", toolName: tool, toolCallId: "call", args, result }], [tool, args, result]);
  const show = (card: ThesisCardData | null) => {
    setPage(card);
    if (host.fullscreen !== "none") host.setFullscreen(card !== null);
  };
  // Leaving full screen by the host's own control closes the thesis too.
  const [wasFull, setWasFull] = useState(false);
  const isFull = host.fullscreen === "on";
  if (isFull !== wasFull) {
    setWasFull(isFull);
    if (!isFull) setPage(null);
  }

  const rows = ((result.data as { stocks?: { rows?: StockTableRow[] } } | null)?.stocks?.rows ?? []) as StockTableRow[];
  const row = page ? (rows.find((r) => (page.thesis_id ? r.id === page.thesis_id : r.ticker === page.ticker)) ?? null) : null;
  return (
    <PageContext.Provider value={show}>
      {page ? <ThesisPage key={page.thesis_id ?? page.ticker} card={page} row={row} onBack={() => show(null)} /> : null}
      {/* Kept while a thesis is open, so the list comes back as it was; a call that drew no card (a refusal) says its summary. */}
      <div hidden={page !== null}>
        <div className="peer">
          <ThesisCards toolName={tool} toolCallId="call" result={result} loading={false} content={parts} shell={SHELL} />
        </div>
        {result.summary ? <p className="hidden text-sm text-muted-foreground peer-empty:block">{result.summary}</p> : null}
      </div>
    </PageContext.Provider>
  );
}

// ── An analyst ───────────────────────────────────────────────────────────────

function Config({ result, onConfirm }: { result: Ok; onConfirm: ViewProps["onConfirm"] }) {
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState<ToolResult | null>(null);
  const { config: drafted, currentConfig, heldOrWatched } = splitDraft((result.data ?? {}) as DraftedChange);
  const label = currentConfig ? "Apply changes" : "Create analyst";
  const changes = currentConfig ? changedFields(currentConfig, drafted, heldOrWatched) : null;
  // The panel cuts a long strategy short; in the app the form beside it has the whole text, and here nothing else does.
  const strategy = drafted.analystPrompt ?? "";
  const cut = strategy.length > 140 && (!changes || changes.includes("analystPrompt"));
  const confirm = async (config: AgentConfigData) => {
    setSaving(true);
    setSaid(await onConfirm!(config).catch(() => NOT_SAVED));
    setSaving(false);
  };
  if (!result.data) return <Plain>There is no analyst in this answer.</Plain>;
  return (
    <ToolUICallbacksProvider
      value={{
        onConfirmConfig: onConfirm ? confirm : undefined,
        // The card disables its button while it saves, and once it has.
        isCreating: saving || said?.ok,
        confirmLabel: label,
        confirmingLabel: said?.ok ? "Saved" : "Saving…",
      }}
    >
      <ConfigPreviewRenderer result={result} loading={false} />
      {said?.ok ? (
        <Plain href={`/analysts/${(said.data as { analyst_id: string }).analyst_id}`}>{said.summary}</Plain>
      ) : said ? (
        <p className="text-sm text-negative">{said.error}</p>
      ) : onConfirm || changes?.length === 0 ? null : (
        <Plain href={currentConfig ? "/analysts" : "/analysts/new"}>Nothing is saved from this chat. You can do it in Hindsight.</Plain>
      )}
      {cut ? (
        <div className="mt-4 space-y-1">
          <h4 className="text-sm font-medium">The strategy in full</h4>
          <p className="text-sm text-muted-foreground whitespace-pre-line">{strategy}</p>
        </div>
      ) : null}
    </ToolUICallbacksProvider>
  );
}

const NOT_SAVED: ToolResult = { ok: false, error: "The chat couldn't reach Hindsight, so this may not have saved. Check your analysts there before trying again.", retryable: true, sources: [] };
