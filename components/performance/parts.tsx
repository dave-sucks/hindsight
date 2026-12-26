"use client";

/** The plain pieces /performance is built from: a fetch with its states, a titled card, a table, a picker. The charts are ./charts and ./ChartCard. */
import { useEffect, useState, type ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Info } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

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

const Dot = ({ color }: { color: string }) => <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color }} />;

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
