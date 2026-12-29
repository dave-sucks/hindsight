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

import { useMessage } from "@assistant-ui/react";
import { ThesisCards, type ThesisCardsProps, type ThesisShell } from "./ThesisCards";
import { ThesisMiniCard } from "@/components/domain/thesis-mini-card";
import { WritingThesesTable } from "@/components/domain/writing-theses-table";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";

const SHELL: ThesisShell = { Sheet: ThesisSheet, Card: ThesisMiniCard, Writers: WritingThesesTable };

interface Props extends ThesisCardsProps {
  /**
   * The parts to draw from, when the card isn't inside a message: a run's book
   * at the top of its page (lib/agent/book-card.ts). Inside a message, its own parts.
   */
  parts?: readonly unknown[];
}

export function ThesisCardRenderer({ parts, ...props }: Props) {
  return parts ? <ThesisCards {...props} content={parts} shell={SHELL} /> : <InMessage {...props} />;
}

/** The card inside a message: it draws from the message's own parts. */
function InMessage(props: ThesisCardsProps) {
  const content = useMessage((m) => m.content);
  return <ThesisCards {...props} content={content} shell={SHELL} />;
}
