'use client';

import { useState } from 'react';
import { RANGES, type Range } from '@/components/performance/ChartCard';
import { AnalystFilter, Loading, Segments, useLoad } from '@/components/performance/parts';
import { AgentWorkTab, HealthTab, TradingTab } from '@/components/performance/tabs';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { Health, Trades, Work } from '@/lib/performance/facts';

export type Tab = 'trading' | 'agent-work' | 'health';

/**
 * /performance: how the closed trades did (Trading), what the agents decided
 * and how it turned out (Agent work), and whether the machinery ran (Health),
 * on the book the app is set to. The analyst and the date range are the whole
 * page's; everything else is on the chart it changes. A link opens a tab:
 * /performance?tab=agent-work.
 */
export default function PerformancePage({ analysts, initialTab = 'trading' }: { analysts: Array<{ id: string; name: string }>; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [analyst, setAnalyst] = useState<string | null>(null);
  const [range, setRange] = useState<Range>('all');
  // A tab's rows load the first time it opens, then stay: the analyst, the range and every chart setting are counted in the browser.
  const [opened, setOpened] = useState<readonly Tab[]>([initialTab]);
  if (!opened.includes(tab)) setOpened([...opened, tab]);
  const urlOf = (t: Tab, url: string) => (opened.includes(t) ? url : null);
  const trades = useLoad<Trades>(urlOf('trading', '/api/performance/trades'));
  const work = useLoad<Work>(urlOf('agent-work', '/api/performance/work'));
  const health = useLoad<Health>(urlOf('health', '/api/performance/health'));
  return (
    <div className="px-4 sm:px-6 py-6 max-w-7xl mx-auto space-y-6">
      <h1 className="text-2xl font-semibold text-foreground">Performance</h1>
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <TabsList>
            <TabsTrigger value="trading">Trading</TabsTrigger>
            <TabsTrigger value="agent-work">Agent work</TabsTrigger>
            <TabsTrigger value="health">Health</TabsTrigger>
          </TabsList>
          <div className="flex flex-wrap items-center gap-2">
            <AnalystFilter analysts={analysts} value={analyst} onChange={setAnalyst} />
            <Segments label="Date range" items={RANGES} value={range} onChange={setRange} />
          </div>
        </div>
        <TabsContent value="trading">
          {trades.data ? <TradingTab data={trades.data} page={{ analyst, range, asOf: trades.data.asOf }} /> : <Loading error={trades.error} what="trades" onRetry={trades.retry} />}
        </TabsContent>
        <TabsContent value="agent-work">
          {work.data ? <AgentWorkTab data={work.data} page={{ analyst, range, asOf: work.data.asOf }} /> : <Loading error={work.error} what="agents' work" onRetry={work.retry} />}
        </TabsContent>
        <TabsContent value="health">
          {health.data ? <HealthTab data={health.data} page={{ analyst, range, asOf: health.data.asOf }} /> : <Loading error={health.error} what="health numbers" onRetry={health.retry} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}
