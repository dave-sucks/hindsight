'use client';

import { useState, type ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ActivityFilterSelect } from '@/components/domain/account-activity';
import { ActivityHistory } from '@/components/runs/ActivityHistory';
import type { ActivityFilter } from '@/lib/thesis/account-activity';

export type RunsTab = 'runs' | 'activity';

/**
 * /runs: the runs (Runs) and the book's whole Activity (Activity). Each tab
 * keeps its own filters beside the tab list. The tab is in the address
 * (?tab=activity), written without a server round trip.
 */
export function RunsTabs({ initialTab, runsFilters, runs }: { initialTab: RunsTab; runsFilters: ReactNode; runs: ReactNode }) {
  const [tab, setTab] = useState<RunsTab>(initialTab);
  const [filter, setFilter] = useState<ActivityFilter>('all');

  const show = (value: RunsTab) => {
    setTab(value);
    const url = new URL(window.location.href);
    if (value === 'activity') url.searchParams.set('tab', 'activity');
    else url.searchParams.delete('tab');
    window.history.replaceState(null, '', url);
  };

  return (
    <Tabs value={tab} onValueChange={(v) => show(v as RunsTab)}>
      <div className="flex items-center justify-between gap-4">
        <TabsList>
          <TabsTrigger value="runs">Runs</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>
        {tab === 'runs' ? runsFilters : <ActivityFilterSelect value={filter} onChange={setFilter} />}
      </div>
      <TabsContent value="runs">{runs}</TabsContent>
      <TabsContent value="activity">
        <ActivityHistory key={filter} filter={filter} />
      </TabsContent>
    </Tabs>
  );
}
