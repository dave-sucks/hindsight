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

export const ReadLineIcon = ReadIcon;

/** The fold's icon: the web on a search, none on anything else. */
export function toolIcon(toolName: string): Icon | undefined {
  return toolName === "web_search" ? GlobeIcon : undefined;
}
