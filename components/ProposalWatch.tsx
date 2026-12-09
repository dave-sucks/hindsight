"use client";

/**
 * Tells you about a new proposal without a refresh, on every page of the app.
 *
 * Prices re-pull only while the market is open and the tab is in front
 * (`useLiveRefresh`), but a proposal can land at any hour and while the tab
 * is behind another. So this asks GET /api/proposals once a minute, all the
 * time, plus when the tab comes back. A new one gets a toast and, if turned
 * on in Settings, a Chrome notification. Any change to the list is announced
 * as `PROPOSALS_CHANGED`, and the pages that keep themselves current
 * (`useLiveRefresh`) re-render on it; a run or chat page is left alone.
 */

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { OpenProposal } from "@/lib/proposals/open-list";
import { showDesktopAlert } from "@/lib/notify/desktop-alerts";

const CHECK_MS = 60_000;

/** The window event fired when the open proposals change. */
export const PROPOSALS_CHANGED = "hindsight:proposals-changed";

export function ProposalWatch() {
  const router = useRouter();
  const known = useRef<{ environment: string; ids: Set<string> } | null>(null);

  useEffect(() => {
    let alive = true;
    let busy = false;

    const announce = (p: OpenProposal) => {
      const title = `${p.label} ${p.symbol}`;
      const open = () => router.push(`/trades/${p.positionId}`);
      toast(title, {
        description: "Waiting for your answer.",
        action: { label: "Open", onClick: open },
        duration: 15_000,
      });
      if (document.visibilityState === "hidden" || !document.hasFocus()) {
        showDesktopAlert(title, "Waiting for your answer in Hindsight.", p.id, open);
      }
    };

    const check = async () => {
      if (busy) return;
      busy = true;
      try {
        const res = await fetch("/api/proposals", { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as { environment: string; proposals: OpenProposal[] };
        if (!alive || !Array.isArray(body.proposals)) return;
        const ids = new Set(body.proposals.map((p) => p.id));
        const before = known.current;
        known.current = { environment: body.environment, ids };
        // The first answer, and the first after a paper/live switch, is the baseline.
        if (!before || before.environment !== body.environment) return;
        const fresh = body.proposals.filter((p) => !before.ids.has(p.id));
        const gone = [...before.ids].some((id) => !ids.has(id));
        if (fresh.length === 0 && !gone) return;
        window.dispatchEvent(new Event(PROPOSALS_CHANGED));
        fresh.forEach(announce);
      } catch {
        // Offline or a deploy in flight: the next check tries again.
      } finally {
        busy = false;
      }
    };

    check();
    const timer = setInterval(check, CHECK_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);

  return null;
}
