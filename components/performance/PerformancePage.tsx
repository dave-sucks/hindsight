'use client';

import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TradingTab } from '@/components/performance/TradingTab';
import { AgentWorkTab } from '@/components/performance/AgentWorkTab';
import { HealthTab } from '@/components/performance/HealthTab';
import { AnalystFilter, useRanges } from '@/components/performance/parts';
import type { Facts } from '@/lib/performance/facts';

/**
 * /performance: how the closed trades did (Trading), what the agents looked at
 * and what came of it (Agent work), and whether the machinery ran (Health).
 * One analyst filter for the whole page; each tab keeps its own date range.
 */
export default function PerformancePage({ analysts }: { analysts: Array<{ id: string; name: string }> }) {
  const [analyst, setAnalyst] = useState<string | null>(null);
  // The agents' rows, loaded once per date range and shared by the tabs that read them.
  const facts = useRanges<Facts>((days) => `/api/performance/facts?days=${days}`);

  return (
    <div className="px-4 sm:px-6 py-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-foreground">Performance</h1>
        <AnalystFilter analysts={analysts} value={analyst} onChange={setAnalyst} />
      </div>
      <Tabs defaultValue="trading">
        <TabsList>
          <TabsTrigger value="trading">Trading</TabsTrigger>
          <TabsTrigger value="agent-work">Agent work</TabsTrigger>
          <TabsTrigger value="health">Health</TabsTrigger>
        </TabsList>
        <TabsContent value="trading">
          <TradingTab analyst={analyst} />
        </TabsContent>
        <TabsContent value="agent-work">
          <AgentWorkTab analyst={analyst} ranges={facts} />
        </TabsContent>
        <TabsContent value="health">
          <HealthTab analyst={analyst} ranges={facts} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
