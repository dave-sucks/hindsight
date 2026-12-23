"use client";

/** The pieces the /performance tabs are built from: a fetch with its states, a strip of figures, a titled card, a plain table, a picker, a legend, a chart of groups over time. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Info, SlidersHorizontal } from "lucide-react";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { Bucket, Series } from "@/lib/performance/slice";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { FilterMenu, Picks } from "@/lib/performance/slice";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** A chart's size: ShadCN's chart container is sized by the page, not restyled. */
export const chartSize = (height: number) => ({ aspectRatio: "auto", height, width: "100%" });

export const Num = ({ children }: { children: ReactNode }) => <div className="text-right tabular-nums">{children}</div>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;

/** GET a tab's JSON, refetched when the URL changes; null while it loads. A null URL waits (a tab not opened yet). */
export function useLoad<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!url) return;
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
      <Skeleton style={{ height: 88 }} />
      <Skeleton style={{ height: 320 }} />
      <Skeleton style={{ height: 384 }} />
    </div>
  );
}

/** What a longer explanation hides behind: a small mark beside a title or a figure's name. */
export function Hint({ text }: { text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<button type="button" aria-label="What this is" className="text-muted-foreground/70 hover:text-foreground" />}>
        <Info className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  );
}

/** One figure: its name, the number, and a few words beside it. `hint` is the longer explanation. */
export type Stat = { label: string; value: string; note?: string; tone?: "positive" | "negative"; hint?: string };
const STAT_COLUMNS: Record<number, string> = { 4: "lg:grid-cols-4", 5: "lg:grid-cols-5", 6: "lg:grid-cols-6" };
const TONE = { positive: "text-positive", negative: "text-negative" } as const;

const tenth = (x: number) => Math.round(x * 10) / 10 || 0;
/** A figure's tone, from a percent; none for one that shows as 0.0. */
export const toneOf = (x: number | null) => (x == null || tenth(x) === 0 ? undefined : x > 0 ? "positive" as const : "negative" as const);
/** A fraction (0.05) as a signed percent ("+5.0%"). */
export const pctOf = (x: number) => `${tenth(100 * x) > 0 ? "+" : ""}${tenth(100 * x).toFixed(1)}%`;
/** The same, in its tone; "—" with none. */
export const signed = (x: number | null) => {
  if (x == null) return "—";
  const tone = toneOf(100 * x);
  return <span className={`tabular-nums ${tone === "positive" ? "text-positive" : tone === "negative" ? "text-negative" : ""}`}>{pctOf(x)}</span>;
};

/** A tab's headline figures in one strip. */
export function Stats({ stats }: { stats: Stat[] }) {
  return (
    <Card>
      <CardContent>
        <dl className={`grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3 ${STAT_COLUMNS[stats.length] ?? "lg:grid-cols-6"}`}>
          {stats.map((s) => (
            <div key={s.label} className="min-w-0 space-y-1">
              <dt className="flex items-center gap-1.5 text-sm text-muted-foreground">{s.label}{s.hint && <Hint text={s.hint} />}</dt>
              <dd className={`text-2xl font-semibold tabular-nums ${s.tone ? TONE[s.tone] : ""}`}>{s.value}</dd>
              {s.note && <dd className="text-xs tabular-nums text-muted-foreground">{s.note}</dd>}
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

/**
 * A titled card. `hint` is its explanation, behind a mark; `actions` are the view's own controls, at the top right.
 * The title and the controls share one row and wrap onto a second when the card is too narrow for both: the
 * header's own title-and-action columns can't wrap, and cut the controls off at the card's edge instead.
 */
export function Section({ title, hint, actions, children }: { title: ReactNode; hint?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <CardTitle><span className="flex items-center gap-1.5">{title}{hint && <Hint text={hint} />}</span></CardTitle>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

type Item<T extends string> = { value: T; label: string };

/** A picker that says what it does in its own words ("By analyst"), so it needs no label beside it. `label` is for a screen reader. */
export function Pick<T extends string>({ label, items, value, onChange }: { label: string; items: ReadonlyArray<Item<T>>; value: T; onChange: (v: T) => void }) {
  return (
    <Select items={items} value={value} onValueChange={(v) => v && onChange(v as T)}>
      <SelectTrigger size="sm" aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>{items.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}</SelectContent>
    </Select>
  );
}

/** A view setting with a few choices, side by side: what a chart shows, a date range, day or week. */
export function Segments<T extends string>({ label, items, value, onChange }: { label: string; items: ReadonlyArray<Item<T>>; value: T; onChange: (v: T) => void }) {
  return (
    <Tabs value={value} onValueChange={(v) => onChange(v as T)}>
      <TabsList size="sm" aria-label={label}>{items.map((i) => <TabsTrigger key={i.value} value={i.value}>{i.label}</TabsTrigger>)}</TabsList>
    </Tabs>
  );
}

/**
 * A chart's filters: one icon in its header, a menu whose sub menus are the filters, each a list to tick.
 * Nothing ticked in a filter means all of it. The icon fills in while any filter is on.
 */
export function ChartFilter({ menus, picks, onChange }: { menus: FilterMenu[]; picks: Picks; onChange: (picks: Picks) => void }) {
  const on = menus.filter((m) => picks[m.id]?.length).length;
  const tick = (id: string, option: string, ticked: boolean) => {
    const now = picks[id] ?? [];
    onChange({ ...picks, [id]: ticked ? [...now, option] : now.filter((x) => x !== option) });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant={on ? "default" : "ghost"} size="icon" aria-label={on ? `Filter this chart, ${on} on` : "Filter this chart"} />}>
        <SlidersHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {menus.map((m) => (
          <DropdownMenuSub key={m.id}>
            <DropdownMenuSubTrigger disabled={!m.options.length}>{m.label}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {m.options.map((o) => (
                <DropdownMenuCheckboxItem key={o} checked={picks[m.id]?.includes(o) ?? false} onCheckedChange={(c) => tick(m.id, o, c)}>{o}</DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ))}
        {on > 0 && <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => onChange({})}>Clear filters</DropdownMenuItem>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const Dot = ({ color }: { color: string }) => <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color }} />;

/** A chart's groups: a dot, the name, and its figure. */
export function Legend({ items }: { items: Array<{ label: string; color: string; value?: string }> }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <Dot color={i.color} />
          <span className="text-muted-foreground">{i.label}</span>
          {i.value && <span className="tabular-nums">{i.value}</span>}
        </li>
      ))}
    </ul>
  );
}

/** What a chart adds up to, above it: the total and what it counts, with the groups beside it. */
export function Headline({ value, of, legend }: { value: string; of: string; legend?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">{value}</span>
        <span className="text-sm text-muted-foreground">{of}</span>
      </div>
      {legend}
    </div>
  );
}

/** A group's colour beside its name, so a table row reads against the chart above it. */
export function Swatch({ color, children }: { color?: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      {color && <Dot color={color} />}
      <span>{children}</span>
    </span>
  );
}

/** A day as a person reads it ("Dec 4"), from its date. */
export const dayLabel = (ymd: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

/**
 * Groups over time as stacked bars: one bar per day or week, one segment per
 * group, in the colours given; the groups are named by the Legend above it.
 * `format` writes a figure in the tooltip and on the axis (a count by default).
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
      <BarChart data={data} margin={{ left: 0, right: 0, top: 8 }} barCategoryGap="24%">
        <CartesianGrid vertical={false} strokeDasharray="2 4" />
        <XAxis dataKey="bucket" axisLine={false} tickLine={false} tickMargin={8} minTickGap={24} tickFormatter={(d: string) => dayLabel(d, { month: "short", day: "numeric" })} />
        <YAxis axisLine={false} tickLine={false} allowDecimals={false} tickCount={4} width={format ? 48 : 32} tickFormatter={format ? (n: number) => format(n) : undefined} />
        <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent indicator="dot"
          labelFormatter={(d) => (by === "week" ? `Week of ${dayLabel(String(d), { month: "short", day: "numeric" })}` : dayLabel(String(d), { weekday: "short", month: "short", day: "numeric" }))}
          formatter={format ? (value, _name, item) => (
            <div className="flex w-full items-center gap-2">
              <Dot color={String(item.color)} />
              <span className="flex-1 text-muted-foreground">{config[String(item.dataKey)]?.label}</span>
              <span className="font-medium tabular-nums text-foreground">{format(Number(value))}</span>
            </div>
          ) : undefined}
          />} />
        {ids.map((id) => <Bar key={id} dataKey={id} stackId="s" fill={`var(--color-${id})`} stroke="var(--card)" strokeWidth={1} radius={2} maxBarSize={24} isAnimationActive={false} />)}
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
