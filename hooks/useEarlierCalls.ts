"use client";

import { useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { useAuiState } from "@assistant-ui/react";
import { useAddEarlier } from "@/components/chat/chat-runtime";
import { getEarlierCalls } from "@/lib/actions/earlier-calls.actions";
import type { ThreadCursor } from "@/lib/agent/run-thread";

/**
 * An app's day opens on its latest calls (loadThreadPage, lib/agent/run-thread.ts). This adds the page before them
 * above, until there are none, and leaves the reader where they were. Called from the component that draws the
 * thread, so each press draws it again and its repeat check starts clean (components/agent/tool-dedupe-context.tsx).
 */
export function useEarlierCalls(runId: string | undefined, first: ThreadCursor | null) {
  const addEarlier = useAddEarlier();
  const [before, setBefore] = useState(first);
  const [status, setStatus] = useState<"ready" | "loading" | "error">("ready");

  // How far the reader was from the end when the calls went in, which adding above them doesn't change.
  const place = useRef<{ viewport: Element; fromEnd: number } | null>(null);
  const oldest = useAuiState((s) => s.thread.messages[0]?.id);
  useLayoutEffect(() => {
    if (!place.current) return;
    const { viewport, fromEnd } = place.current;
    place.current = null;
    viewport.scrollTo({ top: viewport.scrollHeight - fromEnd, behavior: "instant" });
  }, [oldest]);

  const load = async (e: MouseEvent) => {
    const viewport = e.currentTarget.closest(".aui-thread-viewport");
    if (!runId || !before) return;
    setStatus("loading");
    try {
      const page = await getEarlierCalls(runId, before);
      if (viewport) place.current = { viewport, fromEnd: viewport.scrollHeight - viewport.scrollTop };
      addEarlier?.(page.messages);
      setBefore(page.earlier);
      setStatus("ready");
    } catch (err) {
      console.warn("[earlier-calls] failed to load:", err);
      setStatus("error");
    }
  };

  return { more: before != null, status, load };
}
