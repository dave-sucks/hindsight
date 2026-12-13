"use client";

/**
 * The icon at the start of every tool line: three, and no more (the owner, Dec 13, 2026). The web for a search that
 * left the system; a pen for a call that changes something (a trade, a trigger, a note, a watch, a thesis, a hand-off
 * to another agent); the scan for every read. A tool that asks the owner something draws as its own card, with no line.
 */
import type { ComponentType } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { AiScanTextIcon, QuillWrite01Icon } from "@hugeicons/core-free-icons";
import { GlobeIcon } from "lucide-react";

type Icon = ComponentType<{ className?: string }>;

const ReadIcon: Icon = ({ className }) => <HugeiconsIcon icon={AiScanTextIcon} className={className} />;
const WriteIcon: Icon = ({ className }) => <HugeiconsIcon icon={QuillWrite01Icon} className={className} />;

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

export function toolIcon(toolName: string): Icon {
  if (toolName === "web_search") return GlobeIcon;
  return writes(toolName) ? WriteIcon : ReadIcon;
}
