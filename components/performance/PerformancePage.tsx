'use client';

import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TradingTab } from '@/components/performance/TradingTab';
import { AgentWorkTab } from '@/components/performance/AgentWorkTab';
import { HealthTab } from '@/components/performance/HealthTab';
import { AnalystFilter, useLoad, useRanges } from '@/components/performance/parts';
import type { AccountLoad } from '@/lib/performance/account';
import type { Facts, Trades } from '@/lib/performance/facts';

/**
 * /performance: how the closed trades did (Trading), what the agents looked at
 * and what came of it (Agent work), and whether the machinery ran (Health).
 * One analyst filter for the whole page; each tab keeps its own date range.
 */
export default function PerformancePage({ analysts }: { analysts: Array<{ id: string; name: string }> }) {
  const [analyst, setAnalyst] = useState<string | null>(null);
  // The agents' rows, loaded once per date range and shared by the tabs that read them.
  const facts = useRanges<Facts>((days) => `/api/performance/facts?days=${days}`);
  // Every closed trade, loaded once: the Trading tab's range and group-by are counted in the browser.
  const trades = useLoad<Trades>('/api/performance/trades');
  // The account's value less the money put in waits on the broker, so it is its own load.
  const account = useLoad<AccountLoad>('/api/performance/account');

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
          <TradingTab analyst={analyst} load={trades} account={account} />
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
