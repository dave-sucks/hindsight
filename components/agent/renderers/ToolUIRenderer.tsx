"use client";

/**
 * ToolUIRenderer — ui: "tool-ui"
 *
 * The ONE generic renderer. Every list-shaped tool (morning brief, signals,
 * stock data, earnings, options flow, SEC filings, market context, artifact
 * reads, web search, trades, watchlist edits, knowledge library, inbox stats,
 * run completion, etc.) routes here.
 *
 * Contract: tool returns `data.items: ToolUIItem[]`. This renderer wraps
 * them in a collapsible ToolProgress, mapping each item to either
 * ToolProgressTickerItem or ToolProgressItem based on its kind. Tool
 * sources (favicon chips) render below.
 *
 * Legacy-compat: for tool results that predate this consolidation, falls
 * back to deriving items from `data.tickers[]` (old ticker-row shape) or
 * rendering `data.content` as a single generic item. Do NOT lean on this
 * fallback for new tools — set `data.items` explicitly.
 */

import { ToolRows, type ProposalShell, type ToolRowsProps } from "./ToolRows";
import { ProposalCard } from "@/components/domain/proposal-card";
import { ProposalActions } from "@/components/proposals/ProposalActions";

const PROPOSAL: ProposalShell = { Card: ProposalCard, Answer: ProposalActions };

export function ToolUIRenderer(props: ToolRowsProps) {
  return <ToolRows {...props} proposal={PROPOSAL} />;
}
