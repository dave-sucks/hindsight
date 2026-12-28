'use client';

/**
 * The book's Activity list, as the homepage and the Runs page's Activity tab
 * both draw it: the filter, the lines grouped by day, one row per line. One
 * component, so the two lists can't drift apart. The lines and the filter are
 * lib/thesis/account-activity.ts. A row opens its stock's Thesis Sheet.
 */
import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { PriceChange } from '@/components/ui/price-change';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { HugeiconsIcon } from '@hugeicons/react';
import { PreferenceHorizontalIcon } from '@hugeicons/core-free-icons';
import { ThesisSheet } from '@/components/agent/sheets/ThesisSheet';
import { TRADE_ACTION_WORD, TRADE_DONE_WORD, kindOf, tradeLook, type TradeTag } from '@/lib/trade-tag';
import { StockRow, StockRows } from '@/components/domain/stock-row';
import type { AccountActivityKind, AccountActivityLine, ActivityFilter, ActivityView } from '@/lib/thesis/account-activity';

// A dropdown filter starts on a real "All …" item, and `items` gives the
// closed trigger the label (otherwise it shows the raw value, "all").
const FILTERS: { value: ActivityFilter; label: string }[] = [
  { value: 'all', label: 'All activity' },
  { value: 'trades', label: 'Trades' },
  { value: 'proposals', label: 'Proposals' },
  { value: 'watch', label: 'Watch status' },
  { value: 'attempts', label: 'Skipped & blocked' },
  { value: 'reviews', label: 'Reviews' },
];

/** The kinds of line to pick from; Reviews is one of them when the list shows reviews. */
export function ActivityFilterSelect({ value, onChange, reviews }: { value: ActivityFilter; reviews: boolean; onChange: (value: ActivityFilter) => void }) {
  const filters = reviews ? FILTERS : FILTERS.filter((f) => f.value !== 'reviews');
  return (
    <Select items={filters} value={value} onValueChange={(v) => onChange(v as ActivityFilter)}>
      <SelectTrigger size="sm" aria-label="Filter activity">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {filters.map((f) => (
          <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** How Activity is drawn, behind one Display button: each proposal or order once, at where it stands now, or every step; and whether the reviews are in it. */
export function ActivityDisplay({ value, onChange, reviews, onReviewsChange }: { value: ActivityView; onChange: (value: ActivityView) => void; reviews: boolean; onReviewsChange: (on: boolean) => void }) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="outline" size="icon-sm" aria-label="Display">
            <HugeiconsIcon icon={PreferenceHorizontalIcon} />
          </Button>
        }
      />
      <PopoverContent align="end">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="activity-every-step">Show every step</Label>
          <Switch id="activity-every-step" checked={value === 'steps'} onCheckedChange={(on) => onChange(on ? 'steps' : 'latest')} />
        </div>
        <p className="text-xs text-muted-foreground">
          Off: each proposal or order is one row, showing where it stands now (waiting, bought, declined, expired). On: a row for every step it took, from proposed to answered to filled.
        </p>
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="activity-reviews">Show reviews</Label>
          <Switch id="activity-reviews" checked={reviews} onCheckedChange={onReviewsChange} />
        </div>
        <p className="text-xs text-muted-foreground">
          Off: only trades, proposals, watch changes, and skipped or blocked trades. On: also a row for each review that changed nothing.
        </p>
      </PopoverContent>
    </Popover>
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
          <StockRows>
            {group.items.map((item) => (
              <ActivityRow key={item.id} item={item} onOpen={item.thesisId ? () => setSheet({ id: item.thesisId!, ticker: item.ticker }) : undefined} />
            ))}
          </StockRows>
        </div>
      ))}
      {sheet ? <ThesisSheet open onOpenChange={(o) => { if (!o) setSheet(null); }} thesis_id={sheet.id} ticker={sheet.ticker} direction={null} /> : null}
    </>
  );
}

// One row per kind: its words and dot. A trade's line draws the trade's own label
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
  reviewed:           { label: 'Reviewed',         dotClass: 'bg-muted-foreground/40' },
};

/**
 * A trade's line in one label and its sentence, the verb said once: "Proposal · Buy 7 shares, $4,554.43 cost",
 * "Proposal — Expired · Buy 17 shares, …", "Bought · 10 shares, …", "Skipped buy · Reviewed possible Buy: up 20% in 5 days".
 */
function tradeWords(tag: TradeTag, text: string): { label: string; text: string } {
  const kind = kindOf(tag);
  if (kind === 'Skipped') return { label: `Skipped ${TRADE_ACTION_WORD[tag.action].toLowerCase()}`, text };
  // How it ended leads the sentence ("Expired — Buy 17 shares"): the label says what it was, then how it ended.
  const ended = text.match(/^(\S+) — (.*)$/);
  if (ended) return { label: `${kind} — ${ended[1]}`, text: ended[2] };
  if (kind === 'Trade') {
    const verb = TRADE_DONE_WORD[tag.action];
    if (text.startsWith(`${verb} `)) return { label: verb, text: text.slice(verb.length + 1) };
  }
  return { label: kind, text };
}

/**
 * One line as the app's one row (StockRow): the ticker with the line's dot, then what happened and the sentence, muted;
 * the gain at the end; on hover, the control that opens its note (disabled on a line with none). Words, not a badge: the dot carries the trade's state, as on the trades table.
 */
function ActivityRow({ item, onOpen }: { item: AccountActivityLine; onOpen?: () => void }) {
  const look = item.trade ? tradeLook(item.trade) : null;
  const words = item.trade ? tradeWords(item.trade, item.text) : null;
  const label = words?.label ?? item.label ?? ACTIVITY_KIND[item.kind].label;
  const dot = { className: look?.dot ?? ACTIVITY_KIND[item.kind].dotClass, label };
  const gain = item.gain;
  // A trade that happened (it filled) carries the badge, always shown: the rows that changed the book.
  const traded = item.trade != null && kindOf(item.trade) === 'Trade';
  return (
    <StockRow
      ticker={item.ticker}
      dot={dot}
      // A review's sentence starts with its label.
      text={item.kind === 'reviewed' ? item.text : `${label} · ${words?.text ?? item.text}`}
      note={item.detail}
      active={look?.shimmer}
      end={
        gain || traded ? (
          <span className="flex items-center gap-2">
            {gain ? <PriceChange dollarChange={gain.dollar} percentChange={gain.pct} size="xs" /> : null}
            {traded ? <Badge variant="fact" shape="square">Trade</Badge> : null}
          </span>
        ) : undefined
      }
      onClick={onOpen}
      // A line with no thesis (an attempt on a stock never written up) opens its run, else the stock's page.
      href={onOpen ? undefined : item.runId ? `/runs/${item.runId}` : `/stocks/${item.ticker}`}
    />
  );
}
