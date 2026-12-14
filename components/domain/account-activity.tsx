'use client';

/**
 * The book's Activity list, as the homepage and the Runs page's Activity tab
 * both draw it: the filter, the lines grouped by day, one row per line. One
 * component, so the two lists can't drift apart. The lines and the filter are
 * lib/thesis/account-activity.ts. A row opens its stock's Thesis Sheet.
 */
import { useState } from 'react';
import Link from 'next/link';
import { StockLogo } from '@/components/StockLogo';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { PriceChange } from '@/components/ui/price-change';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { TradeBadge } from '@/components/domain/trade-badge';
import { ThesisSheet } from '@/components/agent/sheets/ThesisSheet';
import { TRADE_FADED, toneOf } from '@/lib/trade-tag';
import type { AccountActivityKind, AccountActivityLine, ActivityFilter } from '@/lib/thesis/account-activity';

// A dropdown filter starts on a real "All …" item, and `items` gives the
// closed trigger the label (otherwise it shows the raw value, "all").
const FILTERS: { value: ActivityFilter; label: string }[] = [
  { value: 'all', label: 'All activity' },
  { value: 'trades', label: 'Trades' },
  { value: 'proposals', label: 'Proposals' },
  { value: 'watch', label: 'Watch status' },
  { value: 'attempts', label: 'Skipped & blocked' },
];

export function ActivityFilterSelect({ value, onChange }: { value: ActivityFilter; onChange: (value: ActivityFilter) => void }) {
  return (
    <Select items={FILTERS} value={value} onValueChange={(v) => onChange(v as ActivityFilter)}>
      <SelectTrigger size="sm" aria-label="Filter activity">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {FILTERS.map((f) => (
          <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** No lines at all, or none this filter shows. */
export function ActivityEmpty({ filtered }: { filtered: boolean }) {
  return filtered ? (
    <Card className="shadow-none">
      <CardContent className="py-8 flex justify-center">
        <p className="text-sm text-muted-foreground">No activity matches this filter.</p>
      </CardContent>
    </Card>
  ) : (
    <Card className="shadow-none">
      <CardContent className="py-8 flex flex-col items-center gap-1">
        <p className="text-sm text-muted-foreground">No activity yet</p>
        <p className="text-xs text-muted-foreground/60">Trades and position changes appear here as analysts run.</p>
      </CardContent>
    </Card>
  );
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86_400_000).toDateString();
  if (d.toDateString() === today) return 'Today';
  if (d.toDateString() === yesterday) return 'Yesterday';
  // A day from another year names its year.
  const year = d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric';
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year });
}

function groupByDay(items: AccountActivityLine[]) {
  const groups: { label: string; items: AccountActivityLine[] }[] = [];
  for (const item of items) {
    const lbl = dayLabel(item.timestamp);
    const last = groups[groups.length - 1];
    if (last && last.label === lbl) { last.items.push(item); }
    else { groups.push({ label: lbl, items: [item] }); }
  }
  return groups;
}

/** The lines, newest first, under a label for each day. A row opens its stock's Thesis Sheet. */
export function ActivityDays({ items }: { items: AccountActivityLine[] }) {
  const [sheet, setSheet] = useState<{ id: string; ticker: string } | null>(null);
  return (
    <>
      {groupByDay(items).map((group) => (
        <div key={group.label}>
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground/60 px-1 pb-1.5">{group.label}</p>
          <Card className="p-1 gap-1">
            {group.items.map((item) => (
              <ActivityRow key={item.id} item={item} onOpen={item.thesisId ? () => setSheet({ id: item.thesisId!, ticker: item.ticker }) : undefined} />
            ))}
          </Card>
        </div>
      ))}
      {sheet ? <ThesisSheet open onOpenChange={(o) => { if (!o) setSheet(null); }} thesis_id={sheet.id} ticker={sheet.ticker} direction={null} /> : null}
    </>
  );
}

// One row per kind: its badge. A trade's line draws the trade's own label
// and dot (lib/trade-tag.ts); any other line, its kind's. The server names
// each line by its stored fields (lib/thesis/account-activity.ts); an old
// proposal carries its own label ("Trade withdrawn"), an attempt its trade's
// ("Skipped · Sell"), and these are the fallback.
const ACTIVITY_KIND: Record<AccountActivityKind, { label: string; dotClass: string }> = {
  proposed:           { label: 'Proposal',         dotClass: 'bg-muted-foreground/40' },
  declined:           { label: 'Declined',         dotClass: 'bg-muted-foreground/40' },
  expired:            { label: 'Expired',          dotClass: 'bg-muted-foreground/40' },
  withdrawn:          { label: 'Withdrawn',        dotClass: 'bg-muted-foreground/40' },
  approved:           { label: 'Approved',         dotClass: 'bg-muted-foreground/60' },
  bought:             { label: 'Bought',           dotClass: 'bg-positive' },
  added:              { label: 'Added',            dotClass: 'bg-positive' },
  sold:               { label: 'Sold',             dotClass: 'bg-muted-foreground/60' },
  trimmed:            { label: 'Trimmed',          dotClass: 'bg-muted-foreground/60' },
  watching:           { label: 'Started watching', dotClass: 'bg-brand-blue' },
  'stopped-watching': { label: 'Stopped watching', dotClass: 'bg-muted-foreground/60' },
  holding:            { label: 'Position opened',  dotClass: 'bg-positive' },
  closed:             { label: 'Position closed',  dotClass: 'bg-muted-foreground/60' },
  passed:             { label: 'Passed',           dotClass: 'bg-muted-foreground/40' },
  held:               { label: 'Skipped',          dotClass: 'bg-muted-foreground/40' },
  blocked:            { label: 'Blocked',          dotClass: 'bg-negative' },
  failed:             { label: 'Failed',           dotClass: 'bg-negative' },
};

/**
 * The row's columns: ticker, label, sentence, gain, fixed so every row lines
 * up. On a phone the label column sizes to its badge. The chat's thesis rows
 * (ToolProgressStockRow, components/ai-elements/tool-progress.tsx) use the same columns.
 */
export const ACTIVITY_ROW = 'grid w-full text-left grid-cols-[4.75rem_auto_minmax(0,1fr)_auto] sm:grid-cols-[5.5rem_9.5rem_minmax(0,1fr)_auto] items-center gap-2 rounded-md p-2 hover:bg-muted/70 transition-colors';

function ActivityRow({ item, onOpen }: { item: AccountActivityLine; onOpen?: () => void }) {
  const kind = { ...ACTIVITY_KIND[item.kind], label: item.label ?? ACTIVITY_KIND[item.kind].label };
  const gain = item.gain;
  // A trade that never traded is faded, its badge and its sentence alike.
  const faded = item.trade != null && toneOf(item.trade) === 'ended';
  const badge = item.trade ? (
    <TradeBadge tag={item.trade} />
  ) : (
    <Badge variant="status">
      <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', kind.dotClass)} />
      {kind.label}
    </Badge>
  );
  const row = ACTIVITY_ROW;

  // The row opens its stock's Thesis Sheet; a line with no thesis (an attempt on a stock never written up) opens the stock's page.
  // prefetch={false}: Next fetches every link as it scrolls into view (2026-09-29), and the early fetch saved nothing on the click.
  return (
    <HoverCard>
      <HoverCardTrigger
        render={onOpen ? <button type="button" onClick={onOpen} className={row} /> : <Link prefetch={false} href={item.runId ? `/runs/${item.runId}` : `/stocks/${item.ticker}`} className={row} />}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <StockLogo ticker={item.ticker} size="sm" />
          <span className="text-sm font-semibold font-brand truncate">{item.ticker}</span>
        </span>
        <span className={cn('min-w-0 overflow-hidden', faded && TRADE_FADED)}>{badge}</span>
        <span className={cn('min-w-0 text-xs text-muted-foreground tabular-nums truncate', faded && TRADE_FADED)}>
          {item.text}
        </span>
        {/* The gain at the row's own text size: a fact on the line, not a headline. */}
        <span className="justify-self-end">
          {gain && <PriceChange dollarChange={gain.dollar} percentChange={gain.pct} size="xs" />}
        </span>
      </HoverCardTrigger>
      <HoverCardContent side="top" align="start" className="w-72">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <StockLogo ticker={item.ticker} size="md" />
            <span className="text-base font-semibold font-brand">{item.ticker}</span>
          </div>
          <div className="flex items-center gap-2">
            {badge}
            {gain && <PriceChange dollarChange={gain.dollar} percentChange={gain.pct} size="sm" />}
          </div>
          <p className="text-sm text-muted-foreground line-clamp-6">{item.detail ?? item.text}</p>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
