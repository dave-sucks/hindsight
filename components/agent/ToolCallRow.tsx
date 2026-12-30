"use client";

/**
 * ToolCallRow — generic row. Reads result.ui, dispatches to the correct renderer.
 *
 * When inGroup=true, renderers omit their outer ToolProgress wrapper and render
 * flat content only — the group's ToolProgress is the container.
 *
 * Renderer surface is intentionally minimal (see CLAUDE.md):
 *   "tool-ui"        → ToolUIRenderer (the ONE generic renderer)
 *   "thesis-card"    → ThesisCardRenderer
 *   "config-preview" → ConfigPreviewRenderer
 *   "ask-question"   → AskQuestionRenderer
 *
 * Do NOT add a new renderer for a list-shaped tool. Return `ui: "tool-ui"`
 * and `data.items: ToolUIItem[]` from the tool and let ToolUIRenderer handle it.
 *
 * One state any tool's call can be in draws before the renderer: a call that
 * waits for the owner's yes (lib/agent/owners-yes.ts). It is a card with his
 * stock, his question, the agent's reason, and Deny and Approve; a call he said no to
 * keeps the card with his answer. A call he approved draws its result.
 */

import type { ToolUI } from "@/lib/agent/tool-result";
import { normalizeToolResult } from "@/lib/agent/tool-result";
import type { ToolResult } from "@/lib/agent/tool-result";
import { ToolUIRenderer } from "./renderers/ToolUIRenderer";
import { ThesisCardRenderer } from "./renderers/ThesisCardRenderer";
import { ConfigPreviewRenderer } from "./renderers/ConfigPreviewRenderer";
import { AskQuestionRenderer } from "./renderers/AskQuestionRenderer";
import { PodcastConfigPreviewRenderer } from "./renderers/PodcastConfigPreviewRenderer";
import { TranscriptCardRenderer } from "./renderers/TranscriptCardRenderer";
import { ToolErrorRow } from "./ToolErrorRow";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StockLogo } from "@/components/StockLogo";
import { useOwnersAnswer } from "@/components/chat/chat-runtime";
import { NOT_ANSWERED, SAID_NO, type OwnersAsk } from "@/lib/agent/owners-yes";

/** A call that asked for the owner's yes: its question, and the approval it waits on, or the no he gave. */
export interface OwnersCall extends OwnersAsk {
  /** The SDK's approval id while the call waits for him. */
  approvalId?: string;
  /** His no: the reason the denial carries, "" for none. */
  denied?: string;
}

interface Props {
  toolName: string;
  toolCallId?: string;
  args: Record<string, unknown>;
  rawResult: unknown;
  /** True while the tool is still executing (no result yet) */
  loading: boolean;
  /** True when rendered inside a group's ToolProgressContent */
  inGroup?: boolean;
  /** The call waits for the owner's yes, or he said no to it (ToolCallGroup's `ownersOf`). */
  owners?: OwnersCall;
}

export function ToolCallRow({ toolName, toolCallId, args, rawResult, loading, inGroup, owners }: Props) {
  if (owners) return <OwnersYesCard owners={owners} ticker={typeof args.ticker === "string" ? args.ticker : undefined} />;
  const result: ToolResult = rawResult != null
    ? normalizeToolResult(toolName, rawResult, args)
    : { ok: true, ui: inferLoadingUI(toolName), summary: "", data: null, sources: [] };

  if (!result.ok) {
    return <ToolErrorRow toolName={toolName} error={result.error} />;
  }

  // The tool's own `ui` picks the renderer, never its name. A replayed chat
  // renders the result that was STORED, `ui` included, so a run saved before
  // a tool changed how it renders keeps its old look.
  switch (result.ui) {
    case "thesis-card":
      return <ThesisCardRenderer toolName={toolName} toolCallId={toolCallId} result={result} loading={loading} inGroup={inGroup} />;
    case "config-preview":
      return <ConfigPreviewRenderer result={result} loading={loading} />;
    case "ask-question":
      return <AskQuestionRenderer toolName={toolName} result={result} loading={loading} />;
    case "podcast-config-preview":
      return <PodcastConfigPreviewRenderer result={result} loading={loading} />;
    case "transcript-card":
      return <TranscriptCardRenderer toolName={toolName} toolCallId={toolCallId} result={result} loading={loading} />;
    case "tool-ui":
    default:
      return <ToolUIRenderer toolName={toolName} args={args} result={result} loading={loading} inGroup={inGroup} />;
  }
}

/** What the card says under a no: his reason, or that he wrote a new message instead of answering. */
function deniedLine(reason: string): string {
  if (reason === NOT_ANSWERED || reason === "User cancelled tool call by sending a new message.") return "Not answered: you wrote a new message instead.";
  return !reason || reason === SAID_NO || reason === "Tool approval denied" ? "You said no. Nothing was changed." : `You said no: ${reason}`;
}

/** The owner's question: the stock, what the call does, the agent's reason, and Deny and Approve while it waits for him. */
function OwnersYesCard({ owners, ticker }: { owners: OwnersCall; ticker?: string }) {
  const answer = useOwnersAnswer();
  // Answered here, before the page's copy of the call moves on: no second click.
  const [answered, setAnswered] = useState(false);
  const reply = (approved: boolean) => {
    if (!owners.approvalId || !answer || answered) return;
    setAnswered(true);
    answer({ id: owners.approvalId, approved, ...(approved ? {} : { reason: SAID_NO }) });
  };
  return (
    <div className="not-prose my-3 max-w-xl">
      <Card size="sm" variant="outline">
        <CardContent>
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              {ticker && <StockLogo ticker={ticker} size="xs" />}
              {ticker && <span className="text-sm font-medium">${ticker}</span>}
              <span className="ml-auto text-xs text-muted-foreground">
                {owners.denied !== undefined ? "Answered" : "Waiting for your OK"}
              </span>
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium leading-snug">{owners.ask}</p>
              {owners.why && <p className="text-sm font-light text-muted-foreground">{owners.why}</p>}
            </div>
            {owners.denied !== undefined ? (
              <p className="text-xs text-muted-foreground">{deniedLine(owners.denied)}</p>
            ) : (
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" disabled={!answer || answered} onClick={() => reply(false)}>
                  Deny
                </Button>
                <Button size="sm" disabled={!answer || answered} onClick={() => reply(true)}>
                  Approve
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function inferLoadingUI(toolName: string): ToolUI {
  if (toolName === "record_thesis" || toolName === "show_thesis") return "thesis-card";
  if (toolName === "suggest_config") return "config-preview";
  if (toolName === "suggest_podcast_config") return "podcast-config-preview";
  if (toolName === "write_segment_transcript") return "transcript-card";
  if (toolName === "ask_question") return "ask-question";
  return "tool-ui";
}
