"use client";

import { useState, type ReactNode } from "react";
import { ChipTabs } from "@/components/ui/chip-tabs";
import { ActivityFilterSelect, ActivityViewTabs } from "@/components/domain/account-activity";
import { ActivityHistory } from "@/components/runs/ActivityHistory";
import type { ActivityFilter, ActivityView } from "@/lib/thesis/account-activity";

export type AgentsTab = "runs" | "agents" | "activity";

const TABS = [
  { value: "runs", label: "Runs" },
  { value: "agents", label: "Agents" },
  { value: "activity", label: "Activity" },
] as const;

/**
 * /agents: the runs (Runs), every agent (Agents) and the book's whole
 * Activity (Activity), picked with the homepage's chips (the owner,
 * 2026-12-09: the page's top-level nav in that style). Each tab keeps its own
 * filters at the right of the chips, and the page's title under them (the
 * owner, 2026-12-10: the chips are the page's top nav). The tab is in the address (?tab=),
 * written without a server round trip; the page keys this component on the
 * address, so a link into a tab lands on it.
 */
export function AgentsTabs({ initialTab, header, runsFilters, runs, agents }: { initialTab: AgentsTab; /** The page's title row, under the chips. */ header: ReactNode; runsFilters: ReactNode; runs: ReactNode; agents: ReactNode }) {
  const [tab, setTab] = useState<AgentsTab>(initialTab);
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [view, setView] = useState<ActivityView>("trades");

  const show = (value: AgentsTab) => {
    setTab(value);
    const url = new URL(window.location.href);
    if (value === "runs") url.searchParams.delete("tab");
    else url.searchParams.set("tab", value);
    window.history.replaceState(null, "", url);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <ChipTabs<AgentsTab> clearable={false} options={TABS} value={tab} onChange={(v) => v && show(v)} />
        {tab === "runs" ? runsFilters : tab === "activity" ? (
          <div className="flex items-center gap-2">
            <ActivityViewTabs value={view} onChange={setView} />
            <ActivityFilterSelect value={filter} onChange={setFilter} />
          </div>
        ) : null}
      </div>
      {header}
      {tab === "runs" ? runs : tab === "agents" ? agents : <ActivityHistory key={filter} filter={filter} view={view} />}
    </div>
  );
}
