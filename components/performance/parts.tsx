"use client";

/** The pieces the /performance tabs are built from: a fetch with its states, figure tiles, a titled card, a plain table, a picker, a chart of groups over time. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { Bucket, Series } from "@/lib/performance/slice";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** A chart's size: ShadCN's chart container is sized by the page, not restyled. */
export const chartSize = (height: number) => ({ aspectRatio: "auto", height, width: "100%" });

export const Num = ({ children }: { children: ReactNode }) => <div className="text-right tabular-nums">{children}</div>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;

/** GET a tab's JSON, refetched when the URL changes; null while it loads. */
export function useLoad<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    setData(null);
    setError(null);
    fetch(url, { signal: ctrl.signal })
      .then(async (r) => (r.ok ? setData((await r.json()) as T) : setError((await r.json().catch(() => null))?.error ?? `The server answered ${r.status}.`)))
      .catch((e) => { if (e?.name !== "AbortError") setError("Couldn't reach the server."); });
    return () => ctrl.abort();
  }, [url, attempt]);
  return { data, error, retry: () => setAttempt((n) => n + 1) };
}

type Got<T> = { data?: T; error?: string };

/**
 * One GET per date range, kept for the page's life: two tabs on the same range
 * share one load, and going back to a range already loaded fetches nothing.
 */
export function useRanges<T>(urlOf: (days: number) => string) {
  const [got, setGot] = useState<Record<number, Got<T>>>({});
  const asked = useRef(new Set<number>());
  const ask = useCallback((days: number) => {
    if (asked.current.has(days)) return;
    asked.current.add(days);
    fetch(urlOf(days))
      .then(async (r) => (r.ok ? { data: (await r.json()) as T } : { error: ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `The server answered ${r.status}.` }))
      .catch(() => ({ error: "Couldn't reach the server." }))
      .then((g: Got<T>) => setGot((all) => ({ ...all, [days]: g })));
  // The URL is a fixed pattern per page.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const retry = useCallback((days: number) => {
    asked.current.delete(days);
    setGot((all) => ({ ...all, [days]: {} }));
    ask(days);
  }, [ask]);
  return { got, ask, retry };
}
export type Ranges<T> = ReturnType<typeof useRanges<T>>;

/** A tab's rows for its range, asked for when the tab first shows it. */
export function useRange<T>(ranges: Ranges<T>, days: number) {
  const { ask, retry, got } = ranges;
  useEffect(() => ask(days), [ask, days]);
  return { data: got[days]?.data ?? null, error: got[days]?.error ?? null, retry: () => retry(days) };
}

/** What a tab shows until its numbers arrive, or when they can't. */
export function Loading({ error, what, onRetry }: { error: string | null; what: string; onRetry: () => void }) {
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Couldn&apos;t load the {what}</AlertTitle>
        <AlertDescription>
          <p>{error}</p>
          <Button variant="outline" size="sm" onClick={onRetry}>Try again</Button>
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} style={{ height: 96 }} />)}</div>
      <Skeleton style={{ height: 256 }} />
      <Skeleton style={{ height: 384 }} />
    </div>
  );
}

export type Tile = { label: string; value: string; sub?: string; tone?: "positive" | "negative" };
const TILE_COLUMNS: Record<number, string> = { 4: "lg:grid-cols-4", 5: "lg:grid-cols-5", 6: "lg:grid-cols-6" };
export function Tiles({ tiles }: { tiles: Tile[] }) {
  const tone = { positive: "text-positive", negative: "text-negative" } as const;
  return (
    <div className={`grid grid-cols-2 gap-4 sm:grid-cols-3 ${TILE_COLUMNS[tiles.length] ?? "lg:grid-cols-6"}`}>
      {tiles.map((t) => (
        <Card key={t.label} size="sm">
          <CardHeader>
            <CardDescription>{t.label}</CardDescription>
            <CardTitle><span className={`text-2xl font-semibold tabular-nums ${t.tone ? tone[t.tone] : ""}`}>{t.value}</span></CardTitle>
            {t.sub && <CardDescription>{t.sub}</CardDescription>}
          </CardHeader>
        </Card>
      ))}
    </div>
  );
}

/** A titled card. `actions` are the view's own controls (what it counts, how it is grouped), at the top right. */
export function Section({ title, description, actions, children }: { title: string; description?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {actions && <CardAction><div className="flex flex-wrap items-center justify-end gap-3">{actions}</div></CardAction>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** One labelled picker for a view setting: what a chart counts, what it is grouped by. */
export function Choose<T extends string>({ label, items, value, onChange }: { label: string; items: ReadonlyArray<{ value: T; label: string }>; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      <Select items={items} value={value} onValueChange={(v) => v && onChange(v as T)}>
        <SelectTrigger size="sm" aria-label={label}><SelectValue /></SelectTrigger>
        <SelectContent>{items.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}

/** A group's colour beside its name, so a table row reads against the chart above it. */
export function Swatch({ color, children }: { color?: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      {color && <span aria-hidden className="size-2 shrink-0 rounded-[2px]" style={{ background: color }} />}
      <span>{children}</span>
    </span>
  );
}

/** A day as a person reads it ("Dec 4"), from its date. */
export const dayLabel = (ymd: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

/**
 * Groups over time as stacked bars: one bar per day or week, one segment per
 * group, in the colours given. `format` writes a figure in the tooltip and on
 * the axis (a count by default).
 */
export function StackedBars({ series, colors, by, height = 260, empty, format }: {
  series: Series; colors: Record<string, string>; by: Bucket; height?: number; empty: string; format?: (n: number) => string;
}) {
  if (!series.keys.length || !series.data.length) return <Empty>{empty}</Empty>;
  // A group's name can hold spaces, so each gets a plain id for the chart's own variables.
  const ids = series.keys.map((_, i) => `g${i}`);
  const config = Object.fromEntries(series.keys.map((k, i) => [ids[i], { label: k, color: colors[k] ?? "var(--muted-foreground)" }])) satisfies ChartConfig;
  // A group with nothing that day is left out of the bar and its tooltip.
  const data = series.data.map((row) => ({ bucket: row.bucket, ...Object.fromEntries(series.keys.map((k, i) => [ids[i], row[k] || null])) }));
  return (
    <ChartContainer config={config} style={chartSize(height)}>
      <BarChart data={data} margin={{ left: 0, right: 8, top: 8 }} barCategoryGap="20%">
        <CartesianGrid vertical={false} />
        <XAxis dataKey="bucket" axisLine={false} tickLine={false} tickMargin={8} minTickGap={24} tickFormatter={(d: string) => dayLabel(d, { month: "short", day: "numeric" })} />
        <YAxis axisLine={false} tickLine={false} allowDecimals={false} width={format ? 48 : 32} tickFormatter={format ? (n: number) => format(n) : undefined} />
        <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent indicator="dot"
          labelFormatter={(d) => (by === "week" ? `Week of ${dayLabel(String(d), { month: "short", day: "numeric" })}` : dayLabel(String(d), { weekday: "short", month: "short", day: "numeric" }))}
          formatter={format ? (value, _name, item) => (
            <div className="flex w-full items-center gap-2">
              <span aria-hidden className="size-2.5 shrink-0 rounded-[2px]" style={{ background: item.color }} />
              <span className="flex-1 text-muted-foreground">{config[String(item.dataKey)]?.label}</span>
              <span className="font-medium tabular-nums text-foreground">{format(Number(value))}</span>
            </div>
          ) : undefined}
          />} />
        {series.keys.length > 1 && <ChartLegend content={<ChartLegendContent />} />}
        {ids.map((id) => <Bar key={id} dataKey={id} stackId="s" fill={`var(--color-${id})`} stroke="var(--card)" strokeWidth={1} radius={2} maxBarSize={36} isAnimationActive={false} />)}
      </BarChart>
    </ChartContainer>
  );
}

/** A table of plain cells. A column whose head is given as [label, "num"] is right-aligned in tabular figures. */
export function SimpleTable({ head, rows, empty }: { head: Array<string | [string, "num"]>; rows: ReactNode[][]; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  const num = head.map((h) => typeof h !== "string");
  return (
    <Table>
      <TableHeader>
        <TableRow>{head.map((h) => (typeof h === "string" ? <TableHead key={h}>{h}</TableHead> : <TableHead key={h[0]}><Num>{h[0]}</Num></TableHead>))}</TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((cells, i) => <TableRow key={i}>{cells.map((c, j) => <TableCell key={j}>{num[j] ? <Num>{c}</Num> : c}</TableCell>)}</TableRow>)}
      </TableBody>
    </Table>
  );
}

/** A long list cut to its first rows, with the button that opens the rest. */
export function useShort<T>(rows: T[], short = 10): { rows: T[]; more: ReactNode } {
  const [whole, setWhole] = useState(false);
  return {
    rows: whole ? rows : rows.slice(0, short),
    more: rows.length > short && (
      <div className="flex justify-center">
        <Button variant="ghost" size="sm" onClick={() => setWhole((w) => !w)}>{whole ? `Show the first ${short}` : `Show all ${rows.length}`}</Button>
      </div>
    ),
  };
}

const ALL = "all";
/**
 * The analyst picker, starting on "All analysts". Its list is kept while the
 * next numbers load: a picker whose items lose the chosen analyst drops back to All.
 */
export function AnalystFilter({ analysts, value, onChange }: { analysts?: Array<{ id: string; name: string }>; value: string | null; onChange: (id: string | null) => void }) {
  const [kept, setKept] = useState<Array<{ id: string; name: string }>>([]);
  if (analysts && analysts !== kept) setKept(analysts);
  const items = [{ value: ALL, label: "All analysts" }, ...(analysts ?? kept).map((a) => ({ value: a.id, label: a.name }))];
  return (
    <Select items={items} value={value ?? ALL} onValueChange={(v) => onChange(!v || v === ALL ? null : v)}>
      <SelectTrigger size="sm" aria-label="Filter by analyst"><SelectValue /></SelectTrigger>
      <SelectContent>{items.map((a) => <SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>)}</SelectContent>
    </Select>
  );
}
