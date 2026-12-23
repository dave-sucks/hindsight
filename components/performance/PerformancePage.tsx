'use client';

import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TradingTab, TRADING_RANGES, type TradingRange } from '@/components/performance/TradingTab';
import { AgentWorkTab, stocksIn } from '@/components/performance/AgentWorkTab';
import { DecisionsTab } from '@/components/performance/DecisionsTab';
import { HealthTab } from '@/components/performance/HealthTab';
import { ThesesTab } from '@/components/performance/ThesesTab';
import { ALL_AGENTS, ANSWERS, NO_AGENT, type AnswerFilter, type StatusSlice } from '@/lib/performance/theses-terms';
import { AnalystFilter, Pick, Segments, useLoad, useRanges } from '@/components/performance/parts';
import { RANGES, type RangeDays } from '@/lib/performance/agent-work-terms';
import type { AccountLoad } from '@/lib/performance/account';
import type { Facts, Trades } from '@/lib/performance/facts';
import type { Decisions } from '@/lib/performance/decisions';
import type { Theses } from '@/lib/performance/theses';

export type Tab = 'trading' | 'agent-work' | 'health' | 'theses' | 'decisions';
const ALL_STOCKS = 'all';
const DAYS = RANGES.map((d) => ({ value: String(d), label: `${d}D` }));

/**
 * /performance: how the closed trades did (Trading), what the agents looked at
 * and what came of it (Agent work), whether the machinery ran (Health), and
 * what the research answered and how those stocks did (Theses), and how each
 * kind of decision did against the S&P (Decisions). One row holds
 * the tabs and every filter: the analyst for the whole page, the stock on Agent
 * work, the discovery agent and the first answer on Theses, and the date range
 * (Agent work and Health share theirs, Trading and Theses theirs; Decisions
 * keeps its own, since a decision takes 42 trading days to score). A link opens
 * a tab and the Theses list's slice: /performance?tab=theses&status=passed.
 */
export default function PerformancePage({ analysts, initialTab = 'trading', initialStatus = 'all' }: {
  analysts: Array<{ id: string; name: string }>; initialTab?: Tab; initialStatus?: StatusSlice;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [analyst, setAnalyst] = useState<string | null>(null);
  const [stock, setStock] = useState<string | null>(null);
  const [days, setDays] = useState<RangeDays>(30);
  // A link to the research opens on all of it.
  const [range, setRange] = useState<TradingRange>(initialTab === 'theses' ? 'all' : '90');
  const [decisionRange, setDecisionRange] = useState<TradingRange>('all');
  const [discovery, setDiscovery] = useState<string>(ALL_AGENTS);
  const [answer, setAnswer] = useState<AnswerFilter>('all');
  const [status, setStatus] = useState<StatusSlice>(initialStatus);
  // The research loads the first time its tab opens, then stays.
  const [thesesAsked, setThesesAsked] = useState(initialTab === 'theses');
  if (tab === 'theses' && !thesesAsked) setThesesAsked(true);
  // So do the decisions.
  const [decisionsAsked, setDecisionsAsked] = useState(initialTab === 'decisions');
  if (tab === 'decisions' && !decisionsAsked) setDecisionsAsked(true);
  // The agents' rows, loaded once per date range and shared by the tabs that read them.
  const facts = useRanges<Facts>((d) => `/api/performance/facts?days=${d}`);
  // Every closed trade, loaded once: the Trading tab's range and group-by are counted in the browser.
  const trades = useLoad<Trades>('/api/performance/trades');
  // The account's value less the money put in waits on the broker, so it is its own load.
  const account = useLoad<AccountLoad>('/api/performance/account');
  const theses = useLoad<Theses>(thesesAsked ? '/api/performance/theses' : null);
  const decisions = useLoad<Decisions>(decisionsAsked ? '/api/performance/decisions' : null);

  // A stock chosen under one analyst or range is dropped when the next has nothing on it.
  const stocks = stocksIn(facts.got[days]?.data, analyst);
  const chosen = stock && stocks.includes(stock) ? stock : null;
  const stockItems = [{ value: ALL_STOCKS, label: 'All stocks' }, ...stocks.map((s) => ({ value: s, label: s }))];
  const agentItems = [
    { value: ALL_AGENTS, label: 'All discovery agents' }, { value: NO_AGENT, label: 'No discovery agent' },
    // Every agent there is, and any agent the rows name that is since gone.
    ...[...new Set([...(theses.data?.discoveryAgents ?? []), ...(theses.data?.theses ?? []).flatMap((r) => (r.discoveryAgent ? [r.discoveryAgent] : []))])]
      .map((a) => ({ value: a, label: a })),
  ];

  return (
    <div className="px-4 sm:px-6 py-6 max-w-7xl mx-auto space-y-6">
      <h1 className="text-2xl font-semibold text-foreground">Performance</h1>
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <TabsList>
            <TabsTrigger value="trading">Trading</TabsTrigger>
            <TabsTrigger value="agent-work">Agent work</TabsTrigger>
            <TabsTrigger value="health">Health</TabsTrigger>
            <TabsTrigger value="theses">Theses</TabsTrigger>
            <TabsTrigger value="decisions">Decisions</TabsTrigger>
          </TabsList>
          <div className="flex flex-wrap items-center gap-2">
            <AnalystFilter analysts={analysts} value={analyst} onChange={setAnalyst} />
            {tab === 'agent-work' && <Pick label="Filter by stock" items={stockItems} value={chosen ?? ALL_STOCKS} onChange={(v) => setStock(v === ALL_STOCKS ? null : v)} />}
            {tab === 'theses' && <>
              <Pick label="Filter by discovery agent" items={agentItems} value={agentItems.some((i) => i.value === discovery) ? discovery : ALL_AGENTS} onChange={setDiscovery} />
              <Pick label="Filter by first answer" items={ANSWERS} value={answer} onChange={setAnswer} />
            </>}
            {tab === 'trading' || tab === 'theses'
              ? <Segments label="Date range" items={TRADING_RANGES} value={range} onChange={setRange} />
              : tab === 'decisions'
                ? <Segments label="Date range" items={TRADING_RANGES} value={decisionRange} onChange={setDecisionRange} />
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
        <TabsContent value="theses">
          <ThesesTab analyst={analyst} discovery={discovery} answer={answer} range={range} status={status} setStatus={setStatus} load={theses} />
        </TabsContent>
        <TabsContent value="decisions">
          <DecisionsTab analyst={analyst} range={decisionRange} load={decisions} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
