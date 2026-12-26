"use client";

/** The ways a /performance chart is drawn: bars over time, a running total, a line by days later, a pie, a bar for each group, and a gauge. Each takes the chart's rows as ./ChartCard cut them. */
import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Label, LabelList, Line, LineChart, Pie, PieChart, PolarAngleAxis, RadialBar, RadialBarChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { QUIET } from "@/components/performance/colors";
import { Empty, Swatch, dayLabel } from "@/components/performance/parts";
import { AFTER_DAYS, OTHER, averageAfter, groupBy, overTime, type AfterDays, type Bucket, type FilterDef } from "@/lib/performance/slice";

/** What every row a chart draws has. */
export interface Fact { id: string; date: string; analystId: string | null; ticker?: string | null }
/** A row that is scored against the S&P. */
type Scored = { after: ReadonlyArray<number | null> };
export interface Frame { since: string; until: string; by: Bucket }
/** What a chart measures: one thing. `signed` can fall below zero; `after` is the average against the S&P, which follows its rows by days later. */
export interface Measure<T> { label: string; of: (rows: T[]) => number | null; format: (n: number) => string; signed?: boolean; after?: boolean }
/** What a drawing needs: its rows, what they're grouped by, the groups it names in order, and their colours. */
export interface Drawn<T extends Fact> { rows: T[]; dim: FilterDef<T>; m: Measure<T>; keys: string[]; colors: Record<string, string>; frame: Frame }

const HEIGHT = 240;
/** ShadCN's chart container is sized by the page, not restyled. */
const chartSize = (height: number) => ({ aspectRatio: "auto", height, width: "100%" });
/** The one key of a grouping where a row has one. */
const keyOf = <T,>(dim: FilterDef<T>, row: T) => String(dim.of(row));

// A group's name can hold spaces, so each gets a plain id for the chart's own variables.
const configOf = (keys: string[], colors: Record<string, string>): ChartConfig => Object.fromEntries(keys.map((k, i) => [`g${i}`, { label: k, color: colors[k] ?? QUIET }]));
const byGroup = <V,>(keys: string[], value: (key: string, i: number) => V) => Object.fromEntries(keys.map((k, i) => [`g${i}`, value(k, i)]));

type TipItem = { dataKey?: unknown; name?: unknown; color?: string; payload?: { fill?: string } };
/** A tooltip's line: the group's colour, its name and its figure. */
const tip = (config: ChartConfig, format: (n: number) => string) => function TipLine(value: unknown, _name: unknown, item: TipItem) {
  return (
    <div className="flex w-full items-center gap-4">
      <Swatch color={item.color ?? item.payload?.fill}>{config[String(item.dataKey)]?.label ?? String(item.name)}</Swatch>
      <span className="ml-auto font-medium tabular-nums">{format(Number(value))}</span>
    </div>
  );
};
const Zero = <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.5} />;
const grid = <CartesianGrid vertical={false} strokeDasharray="2 4" />;

/** One bar per day or week, one segment per group; a loss hangs below zero. */
export function TimeBars<T extends Fact>({ rows, dim, m, keys, colors, frame }: Drawn<T>) {
  const s = overTime(rows, dim.of, { ...frame, keep: keys, measure: m.of });
  const config = configOf(s.keys, colors);
  // A group with nothing that day is left out of the bar and its tooltip.
  const data = s.data.map((x) => ({ bucket: x.bucket, ...byGroup(s.keys, (k) => x[k] || null) }));
  return (
    <ChartContainer config={config} style={chartSize(HEIGHT)}>
      <BarChart data={data} stackOffset="sign" margin={{ left: 0, right: 0, top: 8 }} barCategoryGap="24%">
        {grid}
        <XAxis dataKey="bucket" axisLine={false} tickLine={false} tickMargin={8} minTickGap={24} tickFormatter={(d: string) => dayLabel(d)} />
        <YAxis axisLine={false} tickLine={false} allowDecimals={false} tickCount={4} width={m.signed ? 60 : 44} tickFormatter={m.format} />
        {m.signed && Zero}
        <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent formatter={tip(config, m.format)}
          labelFormatter={(d) => (frame.by === "week" ? `Week of ${dayLabel(String(d))}` : dayLabel(String(d), { weekday: "short", month: "short", day: "numeric" }))} />} />
        {s.keys.map((k, i) => <Bar key={k} dataKey={`g${i}`} stackId="s" fill={colors[k] ?? QUIET} stroke="var(--card)" strokeWidth={1} radius={2} maxBarSize={24} isAnimationActive={false} />)}
      </BarChart>
    </ChartContainer>
  );
}

function Lines<T>({ data, keys, colors, m, label, xAxis, bottom = 0 }: {
  data: Array<Record<string, number | string | null>>; keys: string[]; colors: Record<string, string>; m: Measure<T>; label: (point: Record<string, unknown> | undefined) => string; xAxis: ReactNode; bottom?: number;
}) {
  const config = configOf(keys, colors);
  return (
    <ChartContainer config={config} style={chartSize(HEIGHT)}>
      <LineChart data={data} margin={{ left: 0, right: 12, top: 8, bottom }}>
        {grid}
        {xAxis}
        <YAxis axisLine={false} tickLine={false} width={60} tickCount={5} tickFormatter={m.format} />
        {m.signed && Zero}
        <ChartTooltip content={<ChartTooltipContent labelFormatter={(_l, points) => label(points?.[0]?.payload)} formatter={tip(config, m.format)} />} />
        {keys.map((k, i) => <Line key={k} dataKey={`g${i}`} stroke={colors[k] ?? QUIET} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />)}
      </LineChart>
    </ChartContainer>
  );
}

/** What each group has added up to by each day. */
export function RunningTotal<T extends Fact>({ rows, dim, m, keys, colors, frame }: Drawn<T>) {
  const s = overTime(rows, dim.of, { ...frame, by: "day", keep: keys, measure: m.of });
  const total = s.keys.map(() => 0);
  const data = s.data.map((x) => ({ date: x.bucket, ...byGroup(s.keys, (k, i) => (total[i] += Number(x[k]))) }));
  return <Lines data={data} keys={s.keys} colors={colors} m={m} label={(p) => dayLabel(String(p?.date ?? frame.until))}
    xAxis={<XAxis dataKey="date" axisLine={false} tickLine={false} tickMargin={8} minTickGap={32} tickFormatter={(d: string) => dayLabel(d)} />} />;
}

/** Each group's average against the S&P, by how many trading days later. A line stops where too few have got that far. */
export function AfterLines<T extends Fact & Scored>({ rows, dim, m, keys, colors }: Drawn<T>) {
  const groups = keys.map((k) => rows.filter((r) => keyOf(dim, r) === k));
  if (!groups.some((g) => averageAfter(g, AFTER_DAYS[0]) != null)) return <Empty>Too few are old enough yet.</Empty>;
  const data = [
    { days: 0, ...byGroup(keys, (_k, i) => (averageAfter(groups[i], AFTER_DAYS[0]) == null ? null : 0)) },
    ...AFTER_DAYS.map((d) => ({ days: d, ...byGroup(keys, (_k, i) => averageAfter(groups[i], d)) })),
  ];
  return <Lines data={data} keys={keys} colors={colors} m={m} bottom={16} label={(p) => `${p?.days} trading days later`}
    xAxis={<XAxis dataKey="days" type="number" domain={[0, 60]} ticks={[0, 10, 20, 30, 40, 50, 60]} axisLine={false} tickLine={false} tickMargin={8}
      label={{ value: "Trading days later", position: "insideBottom", offset: -12, fill: "var(--muted-foreground)" }} />} />;
}

/** Each group's share of the whole, the whole in the middle. */
export function Donut<T extends Fact>({ rows, dim, m, keys, colors }: Drawn<T>) {
  const data = groupBy(rows, (r) => (keys.includes(keyOf(dim, r)) ? keyOf(dim, r) : OTHER))
    .map((g) => ({ name: g.key, value: m.of(g.rows) ?? 0, fill: colors[g.key] ?? QUIET }))
    .filter((x) => x.value > 0)
    .sort((a, b) => Number(a.name === OTHER) - Number(b.name === OTHER) || b.value - a.value);
  return (
    <ChartContainer config={{}} style={chartSize(HEIGHT)}>
      <PieChart>
        <ChartTooltip content={<ChartTooltipContent hideLabel formatter={tip({}, m.format)} />} />
        <Pie data={data} dataKey="value" nameKey="name" innerRadius="64%" outerRadius="96%" startAngle={90} endAngle={-270} stroke="var(--card)" strokeWidth={2} isAnimationActive={false}>
          <Label content={({ viewBox }) => {
            const { cx, cy } = viewBox as { cx: number; cy: number };
            return (
              <text x={cx} y={cy} textAnchor="middle">
                <tspan x={cx} className="fill-foreground text-2xl font-semibold tabular-nums">{m.format(m.of(rows) ?? 0)}</tspan>
                <tspan x={cx} dy="1.6em" className="fill-muted-foreground text-xs">{m.label.toLowerCase()}</tspan>
              </text>
            );
          }} />
        </Pie>
      </PieChart>
    </ChartContainer>
  );
}

/** A bar for each group with its figure at the end: the biggest first, or in the grouping's own order. `days` is how much later, for a chart against the S&P. */
export function GroupBars<T extends Fact>({ rows, dim, m, colors, days }: Drawn<T> & { days: AfterDays }) {
  const figure = (g: T[]) => (m.after ? averageAfter(g as Array<T & Scored>, days) : m.of(g));
  const data = groupBy(rows, dim.of).flatMap((g) => { const v = figure(g.rows); return v == null ? [] : [{ name: g.key, v }]; })
    .sort((a, b) => (dim.order ? dim.order.indexOf(a.name) - dim.order.indexOf(b.name) : b.v - a.v)).slice(0, 8);
  if (!data.length) return <Empty>Too few are old enough yet.</Empty>;
  const low = Math.min(0, ...data.map((x) => x.v)), high = Math.max(0, ...data.map((x) => x.v)), room = (high - low) * 0.18 || 1;
  return (
    <ChartContainer config={{ v: { label: m.label } }} style={chartSize(HEIGHT)}>
      <BarChart data={data} layout="vertical" margin={{ left: 0, right: 8, top: 0, bottom: 0 }} barCategoryGap="28%">
        <XAxis type="number" hide domain={[low < 0 ? low - room : 0, high > 0 ? high + room : room]} />
        <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} width={132} interval={0} tickFormatter={(s: string) => (s.length > 28 ? `${s.slice(0, 27)}…` : s)} />
        {m.signed && <ReferenceLine x={0} stroke="var(--muted-foreground)" strokeOpacity={0.5} />}
        <Bar dataKey="v" radius={2} maxBarSize={20} isAnimationActive={false}>
          {data.map((x) => <Cell key={x.name} fill={m.signed ? (x.v < 0 ? "var(--negative)" : "var(--positive)") : dim.fixed ? colors[x.name] ?? QUIET : "var(--brand-blue)"} />)}
          <LabelList dataKey="v" content={({ x, y, width, height, value }) => {
            // A bar below zero comes with a negative width: its figure goes past its left end.
            const v = Number(value), from = Number(x), to = from + Number(width), end = v < 0 ? Math.min(from, to) - 6 : Math.max(from, to) + 6;
            return <text x={end} y={Number(y) + Number(height) / 2} dy="0.35em" textAnchor={v < 0 ? "end" : "start"} className="fill-foreground tabular-nums">{m.format(v)}</text>;
          }} />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

/** A share of 100, as a half ring. */
export function Gauge({ share }: { share: number }) {
  return (
    <ChartContainer config={{ v: { label: "" } }} style={{ aspectRatio: "auto", height: 48, width: 88 }}>
      <RadialBarChart data={[{ v: share }]} cx="50%" cy="92%" innerRadius={32} outerRadius={42} startAngle={180} endAngle={0} barSize={8}>
        <PolarAngleAxis type="number" domain={[0, 100]} tick={false} axisLine={false} />
        <RadialBar dataKey="v" background fill="var(--brand-blue)" cornerRadius={4} isAnimationActive={false} />
      </RadialBarChart>
    </ChartContainer>
  );
}
