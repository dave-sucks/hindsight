"use client";

/**
 * One chart of one kind of data, measuring one thing. Its own controls are how
 * the rows are grouped, how they're drawn, and what is left out (its filters
 * and its own date range); the analyst and the page's date range are the
 * page's. The table under it is the same groups, and a group opens its rows.
 */
import { useState, type ReactNode } from "react";
import { ChartBar, ChartColumnStacked, ChartLine, ChartPie, SlidersHorizontal } from "lucide-react";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";
import { QUIET, RAMP, colorsFor } from "@/components/performance/colors";
import { AfterLines, Donut, GroupBars, RunningTotal, TimeBars, type Drawn, type Fact, type Frame, type Measure } from "@/components/performance/charts";
import { Empty, Pick, Section, Segments, SimpleTable, Swatch, signed, useShort } from "@/components/performance/parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AFTER_DAYS, averageAfter, daysBefore, filterMenus, filterRows, groupBy, topKeys, type AfterDays, type FilterDef, type FilterMenu, type Picks } from "@/lib/performance/slice";

export type Range = "30" | "90" | "all";
export const RANGES: Array<{ value: Range; label: string }> = [{ value: "30", label: "30D" }, { value: "90", label: "90D" }, { value: "all", label: "All" }];

type Head = Array<string | [string, "num"]>;
type ChartType = "running" | "time" | "after" | "pie" | "groups";
/** A chart's rows one by one: its columns, and a row's cells. */
export interface List<T> { head: Head; cells: (row: T) => ReactNode[] }
/** What makes a chart. The first way to group and the first way to draw are the ones it opens on. */
export interface ChartOf<T extends Fact> {
  title: string; hint: string; measure: Measure<T>; types: ChartType[];
  dims: Array<FilterDef<T>>; filters: Array<FilterDef<T>>; list: List<T>;
}
/** What the page has chosen: whose rows, since when, and the day the rows were loaded. */
export interface PageCut { analyst: string | null; range: Range; asOf: string }

/** One line for all the rows. */
export const NO_GROUPING = "none";

const TYPES: Record<ChartType, { label: string; icon: ReactNode }> = {
  running: { label: "Running total", icon: <ChartLine /> }, time: { label: "Bars over time", icon: <ChartColumnStacked /> },
  after: { label: "Line by days later", icon: <ChartLine /> }, pie: { label: "Pie", icon: <ChartPie /> }, groups: { label: "Bars by group", icon: <ChartBar /> },
};
/** How much later the table reads, and the bars by group can. */
const LATER = [10, 20, 60] as const satisfies readonly AfterDays[];

/** The first day a range holds; "All" starts at the first row. */
const sinceOf = (range: Range, asOf: string, rows: readonly Fact[]) => (range === "all" ? rows.reduce((min, r) => (r.date < min ? r.date : min), asOf) : daysBefore(asOf, Number(range)));
/** The rows the page's analyst and a date range leave. */
export const cutTo = <T extends Fact>(rows: readonly T[], { analyst, range, asOf }: PageCut): T[] => {
  const since = sinceOf(range, asOf, rows);
  return rows.filter((r) => (!analyst || r.analystId === analyst) && r.date >= since);
};

/** How the chart is drawn, its filters and its own date range, behind one button that fills in while any filter is on. Nothing ticked in a filter means all of it. */
function ChartSettings({ title, types, type, setType, menus, picks, setPicks, own, setOwn }: {
  title: string; types: ChartType[]; type: ChartType; setType: (t: ChartType) => void; menus: FilterMenu[]; picks: Picks; setPicks: (p: Picks) => void; own: Range | null; setOwn: (r: Range | null) => void;
}) {
  const on = own != null || menus.some((m) => picks[m.id]?.length);
  const tick = (id: string, option: string, ticked: boolean) => {
    const now = picks[id] ?? [];
    setPicks({ ...picks, [id]: ticked ? [...now, option] : now.filter((x) => x !== option) });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant={on ? "secondary" : "ghost"} size="icon-sm" aria-label={`Settings for ${title}`} />}><SlidersHorizontal /></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {types.length > 1 && <>
          <Tabs value={type} onValueChange={(v) => setType(v as ChartType)}>
            <TabsList width="full" aria-label={`Chart type for ${title}`}>{types.map((t) => <TabsTrigger key={t} value={t} aria-label={TYPES[t].label} title={TYPES[t].label}>{TYPES[t].icon}</TabsTrigger>)}</TabsList>
          </Tabs>
          <DropdownMenuSeparator />
        </>}
        {menus.map((m) => (
          <DropdownMenuSub key={m.id}>
            <DropdownMenuSubTrigger disabled={!m.options.length}>{m.label}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {m.options.map((o) => <DropdownMenuCheckboxItem key={o} checked={picks[m.id]?.includes(o) ?? false} onCheckedChange={(c) => tick(m.id, o, c)}>{o}</DropdownMenuCheckboxItem>)}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Date range</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={own ?? "page"} onValueChange={(v) => setOwn(v === "page" ? null : (v as Range))}>
              <DropdownMenuRadioItem value="page">Same as the page</DropdownMenuRadioItem>
              {RANGES.map((r) => <DropdownMenuRadioItem key={r.value} value={r.value}>{r.label}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {on && <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => { setPicks({}); setOwn(null); }}>Clear filters</DropdownMenuItem>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type Scored = { after: ReadonlyArray<number | null> };
const share = (n: number, of: number) => { const p = of ? (100 * n) / of : 0; return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`; };

export function ChartCard<T extends Fact>({ chart, all, page }: { chart: ChartOf<T>; all: T[]; page: PageCut }) {
  const { title, measure: m, dims, filters, list } = chart;
  const [dimId, setDimId] = useState(dims[0].id);
  const [picked, setPicked] = useState<ChartType>(chart.types[0]);
  const [picks, setPicks] = useState<Picks>({});
  const [own, setOwn] = useState<Range | null>(null);
  const [later, setLater] = useState<AfterDays>(20);
  const [opened, setOpened] = useState<{ key: string; rows: T[] } | null>(null);

  const dim = dims.find((d) => d.id === dimId) ?? dims[0];
  const whole = dim.id === NO_GROUPING;
  // One group has nothing to slice or rank.
  const types = chart.types.filter((t) => !whole || (t !== "pie" && t !== "groups"));
  const type = types.includes(picked) ? picked : types[0];

  const range = own ?? page.range;
  const pool = cutTo(all, { ...page, range });
  const menus = filterMenus(pool, filters, picks);
  const rows = filterRows(pool, filters, picks);
  const frame: Frame = { since: sinceOf(range, page.asOf, all), until: page.asOf, by: range === "30" ? "day" : "week" };

  // The named groups and their colours come from every row, so a filter never renames or repaints them.
  const named = dim.fixed ? Object.keys(dim.fixed) : topKeys(all, dim.of, RAMP.length);
  const colors = whole ? { [named[0]]: RAMP[0] } : colorsFor(named, dim.fixed, type === "running" || type === "after");
  const groups = groupBy(rows, dim.of);
  const keys = named.filter((k) => groups.some((g) => g.key === k));
  const drawn: Drawn<T> = { rows, dim, m, keys, colors, frame };

  const total = m.of(rows) ?? 0;
  const inOrder = groups.sort((a, b) => (dim.order ? dim.order.indexOf(a.key) - dim.order.indexOf(b.key) : (m.of(b.rows) ?? -Infinity) - (m.of(a.rows) ?? -Infinity) || b.rows.length - a.rows.length));
  const table = useShort(inOrder, dim.order ? 8 : 6);
  const newest = useShort([...rows].sort((a, b) => b.date.localeCompare(a.date)), 6);
  // Bars coloured by gain or loss, or all one blue, are not the table's colours.
  const swatched = type !== "groups" || (!m.signed && dim.fixed != null);
  const head: Head = m.after
    ? [dim.label, ["Scored", "num"], ...LATER.map((d) => [`${d} days later`, "num"] as [string, "num"])]
    : m.signed ? [dim.label, [m.label, "num"], ["Trades", "num"]] : [dim.label, [m.label, "num"], ["Share", "num"]];
  const figures = (g: T[]): ReactNode[] => {
    if (m.after) return [g.length, ...LATER.map((d) => signed(averageAfter(g as Array<T & Scored>, d)))];
    const v = m.of(g) ?? 0;
    return [m.format(v), m.signed ? g.length : share(v, total)];
  };

  const on = [...menus.filter((x) => picks[x.id]?.length).map((x) => `${x.label}: ${picks[x.id].join(", ")}`), ...(own ? [`Date range: ${RANGES.find((r) => r.value === own)?.label}`] : [])];
  const pickLater = m.after && type === "groups";

  return (
    <Section title={title} hint={chart.hint} actions={<>
      {dims.length > 1 && <Pick label={`Group ${title}`} items={dims.map((d) => ({ value: d.id, label: d.id === NO_GROUPING ? d.label : `By ${d.label.toLowerCase()}` }))} value={dim.id} onChange={setDimId} />}
      <ChartSettings title={title} types={types} type={type} setType={setPicked} menus={menus} picks={picks} setPicks={setPicks} own={own} setOwn={setOwn} />
    </>}>
      <div className="space-y-6">
        {(on.length > 0 || pickLater) && (
          <div className="flex flex-wrap items-center gap-2">
            {on.map((x) => <Badge key={x} variant="secondary">{x}</Badge>)}
            {pickLater && <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
              <Segments label="Trading days later" items={LATER.map((d) => ({ value: String(d), label: String(d) }))} value={String(later)} onChange={(v) => setLater(AFTER_DAYS.find((d) => String(d) === v) ?? 20)} />
              trading days later
            </div>}
          </div>
        )}
        {!rows.length ? <Empty>{on.length ? "Nothing matches the filter." : "Nothing in this range."}</Empty> : <>
          {type === "time" && <TimeBars {...drawn} />}
          {type === "running" && <RunningTotal {...drawn} />}
          {type === "after" && <AfterLines {...(drawn as unknown as Drawn<T & Scored>)} />}
          {type === "pie" && <Donut {...drawn} />}
          {type === "groups" && <GroupBars {...drawn} days={later} />}
          <div className="space-y-3">
            {whole ? <><SimpleTable empty="" head={list.head} rows={newest.rows.map(list.cells)} />{newest.more}</> : <>
              <SimpleTable empty="" head={head} rows={table.rows.map((g) => [
                <Swatch key="k" color={swatched ? colors[g.key] ?? QUIET : undefined}><Button variant="link" size="xs" onClick={() => setOpened(g)}>{g.key}</Button></Swatch>, ...figures(g.rows),
              ])} />
              {table.more}
            </>}
          </div>
        </>}
      </div>
      {opened && <GroupSheet title={opened.key} rows={opened.rows} list={list} close={() => setOpened(null)} />}
    </Section>
  );
}

/** A group's rows, newest first. */
function GroupSheet<T extends Fact>({ title, rows, list, close }: { title: string; rows: T[]; list: List<T>; close: () => void }) {
  const shown = useShort([...rows].sort((a, b) => b.date.localeCompare(a.date)), 25);
  return (
    <Sheet open onOpenChange={(o) => !o && close()}>
      <SheetContent side="right" size="xl" floating>
        <SheetHeader><SheetTitle>{title} <span className="tabular-nums text-muted-foreground">{rows.length}</span></SheetTitle></SheetHeader>
        <div className="space-y-3 overflow-y-auto px-4 pb-6">
          <SimpleTable empty="Nothing here." head={list.head} rows={shown.rows.map(list.cells)} />
          {shown.more}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** A stock's name, which opens its thesis over whatever it is on. */
export function StockLink({ ticker, thesisId }: { ticker: string | null; thesisId: string | null }) {
  const [open, setOpen] = useState(false);
  if (!ticker || !thesisId) return ticker ?? "—";
  return <>
    <Button variant="link" size="xs" onClick={() => setOpen(true)}>{ticker}</Button>
    {open && <ThesisSheet open onOpenChange={setOpen} thesis_id={thesisId} ticker={ticker} direction={null} />}
  </>;
}
