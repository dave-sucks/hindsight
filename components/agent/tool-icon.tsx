"use client";

/**
 * Two icons, and only on a line that opens nothing (the owner, Dec 13, 2026): the web on a search, the scan on a read
 * that is one line to its page. A fold, a table, a stock's line and a card carry none.
 */
import type { ComponentType } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { AiScanTextIcon } from "@hugeicons/core-free-icons";
import { GlobeIcon } from "lucide-react";

type Icon = ComponentType<{ className?: string }>;

const ReadIcon: Icon = ({ className }) => <HugeiconsIcon icon={AiScanTextIcon} className={className} />;

/** The calls that change something; every other call reads. */
const WRITES = new Set([
  "place_trade",
  "add",
  "sell",
  "withdraw_trade",
  "propose_move",
  "edit_triggers",
  "write_note",
  "set_conviction",
  "set_catalyst_date",
  "stop_watching",
  "watch_again",
  "watch_stock",
  "pass_on_stock",
  "record_thesis",
  "update_thesis",
  "dispatch_thesis_research",
  "suggest_chat",
  "write_segment_transcript",
]);

export const writes = (toolName: string) => WRITES.has(toolName);

export const ReadLineIcon = ReadIcon;

/** The fold's icon: the web on a search, none on anything else. */
export function toolIcon(toolName: string): Icon | undefined {
  return toolName === "web_search" ? GlobeIcon : undefined;
}
