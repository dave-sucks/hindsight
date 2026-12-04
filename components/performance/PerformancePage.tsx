'use client';

import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TradingTab, TRADING_RANGES, type TradingRange } from '@/components/performance/TradingTab';
import { AgentWorkTab, stocksIn } from '@/components/performance/AgentWorkTab';
import { HealthTab } from '@/components/performance/HealthTab';
import { AnalystFilter, Pick, Segments, useLoad, useRanges } from '@/components/performance/parts';
import { RANGES, type RangeDays } from '@/lib/performance/agent-work-terms';
import type { AccountLoad } from '@/lib/performance/account';
import type { Facts, Trades } from '@/lib/performance/facts';

type Tab = 'trading' | 'agent-work' | 'health';
const ALL_STOCKS = 'all';
const DAYS = RANGES.map((d) => ({ value: String(d), label: `${d}D` }));

/**
 * /performance: how the closed trades did (Trading), what the agents looked at
 * and what came of it (Agent work), and whether the machinery ran (Health).
 * One row holds the tabs and every filter: the analyst for the whole page, the
 * stock on Agent work, and the date range (Agent work and Health share theirs).
 */
export default function PerformancePage({ analysts }: { analysts: Array<{ id: string; name: string }> }) {
  const [tab, setTab] = useState<Tab>('trading');
  const [analyst, setAnalyst] = useState<string | null>(null);
  const [stock, setStock] = useState<string | null>(null);
  const [days, setDays] = useState<RangeDays>(30);
  const [range, setRange] = useState<TradingRange>('90');
  // The agents' rows, loaded once per date range and shared by the tabs that read them.
  const facts = useRanges<Facts>((d) => `/api/performance/facts?days=${d}`);
  // Every closed trade, loaded once: the Trading tab's range and group-by are counted in the browser.
  const trades = useLoad<Trades>('/api/performance/trades');
  // The account's value less the money put in waits on the broker, so it is its own load.
  const account = useLoad<AccountLoad>('/api/performance/account');

  // A stock chosen under one analyst or range is dropped when the next has nothing on it.
  const stocks = stocksIn(facts.got[days]?.data, analyst);
  const chosen = stock && stocks.includes(stock) ? stock : null;
  const stockItems = [{ value: ALL_STOCKS, label: 'All stocks' }, ...stocks.map((s) => ({ value: s, label: s }))];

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
            {tab === 'agent-work' && <Pick label="Filter by stock" items={stockItems} value={chosen ?? ALL_STOCKS} onChange={(v) => setStock(v === ALL_STOCKS ? null : v)} />}
            {tab === 'trading'
              ? <Segments label="Date range" items={TRADING_RANGES} value={range} onChange={setRange} />
              : <Segments label="Date range" items={DAYS} value={String(days)} onChange={(v) => setDays(Number(v) as RangeDays)} />}
          </div>
        </div>
        <TabsContent value="trading">
          <TradingTab analyst={analyst} range={range} load={trades} account={account} />
        </TabsContent>
        <TabsContent value="agent-work">
          <AgentWorkTab analyst={analyst} stock={chosen} days={days} ranges={facts} />
        </TabsContent>
        <TabsContent value="health">
          <HealthTab analyst={analyst} days={days} ranges={facts} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
