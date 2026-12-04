'use client';

/**
 * The book's Activity list, as the homepage and the Runs page's Activity tab
 * both draw it: the filter, the lines grouped by day, one row per line. One
 * component, so the two lists can't drift apart. The lines and the filter are
 * lib/thesis/account-activity.ts.
 */
import Link from 'next/link';
import { StockLogo } from '@/components/StockLogo';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { PriceChange } from '@/components/ui/price-change';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { AccountActivityKind, AccountActivityLine, ActivityFilter } from '@/lib/thesis/account-activity';

// A dropdown filter starts on a real "All …" item, and `items` gives the
// closed trigger the label (otherwise it shows the raw value, "all").
const FILTERS: { value: ActivityFilter; label: string }[] = [
  { value: 'all', label: 'All activity' },
  { value: 'trades', label: 'Trades' },
  { value: 'proposals', label: 'Proposals' },
  { value: 'watch', label: 'Watch status' },
  { value: 'attempts', label: 'Held & blocked' },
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

/** The lines, newest first, under a label for each day. */
export function ActivityDays({ items }: { items: AccountActivityLine[] }) {
  return (
    <>
      {groupByDay(items).map((group) => (
        <div key={group.label}>
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground/60 px-1 pb-1.5">{group.label}</p>
          <Card className="p-1 gap-1">
            {group.items.map((item) => <ActivityRow key={item.id} item={item} />)}
          </Card>
        </div>
      ))}
    </>
  );
}

// One row per kind: its badge. The server names each line by its stored
// fields (lib/thesis/account-activity.ts); a proposal and an attempt carry
// their own label ("Proposed selling", "Held, not sold"), and these are the fallback.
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
  held:               { label: 'Passed',           dotClass: 'bg-muted-foreground/40' },
  blocked:            { label: 'Blocked',          dotClass: 'bg-negative' },
  failed:             { label: 'Failed',           dotClass: 'bg-negative' },
};

function ActivityRow({ item }: { item: AccountActivityLine }) {
  const kind = { ...ACTIVITY_KIND[item.kind], label: item.label ?? ACTIVITY_KIND[item.kind].label };
  // Only a proposal still waiting for you is amber; it's decided on the trade page the row opens.
  const status = item.waiting ? { ...kind, dotClass: 'bg-amber-500' } : kind;
  const gain = item.gain;

  // prefetch={false}: Next fetches every link as it scrolls into view, so the
  // feed asked the server for each row's page before anything was clicked
  // (2026-09-29). Those pages have no loading file, so the early fetch saved
  // nothing on the click.
  return (
    <HoverCard>
      <HoverCardTrigger
        render={
          <Link
            prefetch={false}
            href={item.positionId ? `/trades/${item.positionId}` : item.runId ? `/runs/${item.runId}` : `/stocks/${item.ticker}`}
            // Fixed columns so every row lines up: ticker, status, sentence,
            // gain. On a phone the status column sizes to its badge.
            className="grid grid-cols-[4.75rem_auto_minmax(0,1fr)_auto] sm:grid-cols-[5.5rem_9.5rem_minmax(0,1fr)_auto] items-center gap-2 rounded-md p-2 hover:bg-muted/70 transition-colors"
          />
        }
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <StockLogo ticker={item.ticker} size="sm" />
          <span className="text-sm font-semibold font-brand truncate">{item.ticker}</span>
        </span>
        <span className="min-w-0 overflow-hidden">
          <Badge variant="secondary" className="gap-1.5 font-normal shrink-0">
            <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', status.dotClass)} />
            {status.label}
          </Badge>
        </span>
        <span className="min-w-0 text-xs text-muted-foreground tabular-nums truncate">
          {item.text}
        </span>
        <span className="justify-self-end">
          {gain && <PriceChange dollarChange={gain.dollar} percentChange={gain.pct} size="sm" />}
        </span>
      </HoverCardTrigger>
      <HoverCardContent side="top" align="start" className="w-72">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <StockLogo ticker={item.ticker} size="md" />
            <span className="text-base font-semibold font-brand">{item.ticker}</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="gap-1.5 font-normal">
              <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', status.dotClass)} />
              {status.label}
            </Badge>
            {gain && <PriceChange dollarChange={gain.dollar} percentChange={gain.pct} size="sm" />}
          </div>
          <p className="text-sm text-muted-foreground line-clamp-6">{item.detail ?? item.text}</p>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
