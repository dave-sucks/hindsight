"use client";

/**
 * Reasoning: the model's thinking, folded like every tool row on the page
 * (ToolProgress): the same label, chevron and text as "Reading the theses · 4"
 * or "Reading the Compounder Accumulation playbook" (the owner, Dec 11, 2026:
 * one look for every fold). The label shimmers while the thinking streams,
 * so "the model is thinking" reads without a spinner.
 */

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  ToolProgress,
  ToolProgressHeader,
  ToolProgressContent,
  ToolProgressItem,
} from "@/components/ai-elements/tool-progress";

interface ReasoningProps {
  children: ReactNode;
  defaultOpen?: boolean;
  /** True while the reasoning part is still streaming — drives the shimmer. */
  isStreaming?: boolean;
}

export function Reasoning({ children, defaultOpen = false, isStreaming = false }: ReasoningProps) {
  return (
    <ToolProgress defaultOpen={defaultOpen}>
      <ToolProgressHeader>
        <span className={cn(isStreaming && "shimmer-text")}>Reasoning</span>
      </ToolProgressHeader>
      <ToolProgressContent>
        <ToolProgressItem>
          <span className="whitespace-pre-wrap">{children}</span>
        </ToolProgressItem>
      </ToolProgressContent>
    </ToolProgress>
  );
}
