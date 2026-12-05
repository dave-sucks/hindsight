"use client";

/**
 * The Market page's Heatmap tab (expert review 1.14-11).
 *
 * Above: the funds board (1.14-10), each sector's and industry's 3 months
 * against the S&P. Below: the S&P 500 as boxes sized by their weight in the
 * index, grouped by GICS sector and industry, colored by the day's move, the
 * stocks we hold outlined solid and the ones we watch dashed. "Ours" is the
 * same map of what we hold, each box its share of the account.
 *
 * The labels are a second Treemap drawn over the first from the same data:
 * Recharts paints a parent before its children, so a sector's name drawn
 * with the sector would sit under its stocks' boxes. Squarify lays the same
 * data out the same way, so the two line up.
 *
 * Read once when the tab is first opened (one batched snapshot), and again
 * only on Refresh.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, Treemap, XAxis, YAxis } from "recharts";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Heatmap, HeatSector, Ours } from "@/lib/market/heatmap";

type View = "index" | "ours";

const MAP_HEIGHT = 560;
/** A move this big or bigger is the full color. */
const FULL_COLOR_AT = 3;

const pct = (n: number, digits = 2) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(digits)}%`;

function heatFill(dp: number | null | undefined): string {
  if (dp == null) return "var(--muted)";
  const strength = Math.round(18 + 82 * Math.min(1, Math.abs(dp) / FULL_COLOR_AT));
  return `color-mix(in oklch, var(${dp >= 0 ? "--positive" : "--negative"}) ${strength}%, var(--muted))`;
}

interface Leaf {
  name: string;
  ticker: string;
  fullName: string;
  sector: string;
  industry: string;
  size: number;
  dp: number | null;
  ours: Ours;
}

/** Recharts' nested data. On ours every box is held, so none is outlined. */
function treeOf(sectors: HeatSector[], view: View) {
  return sectors.map((s) => ({
    name: s.name,
    dp: s.dp,
    children: s.industries.map((i) => ({
      name: i.name,
      children: i.stocks.map<Leaf>((st) => ({
        name: st.ticker,
        ticker: st.ticker,
        fullName: st.name,
        sector: s.name,
        industry: i.name,
        size: st.size,
        dp: st.dp,
        ours: view === "ours" ? null : st.ours,
      })),
    })),
  }));
}

interface NodeProps {
  depth?: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  name?: string;
  dp?: number | null;
  ours?: Ours;
  root?: { x?: number; y?: number };
}

/** A stock's box: filled by its move, outlined when it is ours. Sectors and industries draw only their edges. */
function HeatBox({ depth = 0, x = 0, y = 0, width = 0, height = 0, name, dp, ours }: NodeProps) {
  if (depth === 1) return <rect x={x} y={y} width={width} height={height} fill="none" stroke="var(--background)" strokeWidth={3} />;
  if (depth !== 3) return null;
  const size = Math.max(8, Math.min(18, width / 4, height / 2.6));
  const showTicker = width >= 24 && height >= 14;
  const showMove = showTicker && height >= size * 2.6 && width >= 40;
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} style={{ fill: heatFill(dp), stroke: "var(--background)", strokeWidth: 1 }} />
      {ours && width > 6 && height > 6 ? (
        <rect
          x={x + 1.5}
          y={y + 1.5}
          width={width - 3}
          height={height - 3}
          fill="none"
          stroke="var(--brand-blue)"
          strokeWidth={2.5}
          strokeDasharray={ours === "watched" ? "4 3" : undefined}
        />
      ) : null}
      {showTicker ? (
        <text
          x={x + width / 2}
          y={y + height / 2 + (showMove ? -size * 0.2 : size * 0.35)}
          textAnchor="middle"
          fontSize={size}
          fontWeight={600}
          fill="var(--foreground)"
        >
          {name}
        </text>
      ) : null}
      {showMove && dp != null ? (
        <text x={x + width / 2} y={y + height / 2 + size * 0.95} textAnchor="middle" fontSize={size * 0.7} fill="var(--foreground)" className="tabular-nums">
          {pct(dp)}
        </text>
      ) : null}
    </g>
  );
}

/** A name cut to what fits in `width` pixels at about `charPx` a character. */
function fit(name: string | undefined, width: number, charPx: number): string {
  const max = Math.floor((width - 10) / charPx);
  if (!name || max < 4) return "";
  return name.length <= max ? name : `${name.slice(0, max - 1).trimEnd()}…`;
}

/** The names over the map: each sector, and each industry with room for it. */
function HeatLabel({ depth = 0, x = 0, y = 0, width = 0, height = 0, name, root }: NodeProps) {
  const halo = { stroke: "var(--background)", strokeWidth: 3, paintOrder: "stroke" as const };
  if (depth === 1 && width >= 60 && height >= 20) {
    return (
      <text x={x + 5} y={y + 13} fontSize={11} fontWeight={600} fill="var(--foreground)" style={{ ...halo, textTransform: "uppercase", letterSpacing: "0.04em" }}>
        {fit(name, width, 8)}
      </text>
    );
  }
  if (depth === 2 && width >= 110 && height >= 60) {
    // An industry that starts where its sector does sits under the sector's name.
    const under = root?.x === x && root?.y === y ? 14 : 0;
    return (
      <text x={x + 5} y={y + 12 + under} fontSize={10} fill="var(--muted-foreground)" style={halo}>
        {fit(name, width, 5.6)}
      </text>
    );
  }
  return null;
}

function HeatTip({ active, payload, view }: { active?: boolean; payload?: { payload?: Leaf }[]; view: View }) {
  const p = payload?.[0]?.payload;
  if (!active || !p?.ticker) return null;
  return (
    <div className="grid min-w-40 gap-1 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <div className="font-medium">
        {p.ticker} <span className="font-normal text-muted-foreground">{p.fullName}</span>
      </div>
      <div className="text-muted-foreground">
        {p.sector} › {p.industry}
      </div>
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">Today</span>
        <span className={p.dp == null ? "tabular-nums" : p.dp >= 0 ? "tabular-nums text-positive" : "tabular-nums text-negative"}>
          {p.dp == null ? "no price" : pct(p.dp)}
        </span>
      </div>
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">{view === "ours" ? "Of the account" : "Of the S&P 500"}</span>
        <span className="tabular-nums">{p.size.toFixed(2)}%</span>
      </div>
      {p.ours ? <div className="text-muted-foreground">{p.ours === "held" ? "We hold it" : "We watch it"}</div> : null}
    </div>
  );
}

function HeatTreemap({ sectors, view }: { sectors: HeatSector[]; view: View }) {
  const data = useMemo(() => treeOf(sectors, view), [sectors, view]);
  return (
    <div className="relative w-full" style={{ height: MAP_HEIGHT }}>
      <ResponsiveContainer width="100%" height="100%">
        <Treemap data={data} dataKey="size" aspectRatio={4 / 3} isAnimationActive={false} content={<HeatBox />}>
          <Tooltip content={<HeatTip view={view} />} isAnimationActive={false} />
        </Treemap>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0">
        <ResponsiveContainer width="100%" height="100%">
          <Treemap data={data} dataKey="size" aspectRatio={4 / 3} isAnimationActive={false} content={<HeatLabel />} />
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function Legend({ view }: { view: View }) {
  const steps = [-3, -1.5, 0, 1.5, 3];
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
      <span className="flex items-center gap-1">
        {steps.map((s) => (
          <span key={s} className="inline-block h-3 w-6 rounded-sm" style={{ background: heatFill(s === 0 ? 0 : s) }} />
        ))}
        <span className="ml-1 tabular-nums">−3% to +3% today</span>
      </span>
      {view === "index" ? (
        <>
          <span className="flex items-center gap-1.5">
            <svg width="14" height="14" aria-hidden>
              <rect x="1.5" y="1.5" width="11" height="11" fill="none" stroke="var(--brand-blue)" strokeWidth="2.5" />
            </svg>
            We hold it
          </span>
          <span className="flex items-center gap-1.5">
            <svg width="14" height="14" aria-hidden>
              <rect x="1.5" y="1.5" width="11" height="11" fill="none" stroke="var(--brand-blue)" strokeWidth="2.5" strokeDasharray="4 3" />
            </svg>
            We watch it
          </span>
        </>
      ) : null}
    </div>
  );
}

const boardConfig = { vsSpy: { label: "Against the S&P, 3 months" } } satisfies ChartConfig;

function BoardChart({ title, rows }: { title: string; rows: { fund: string; name: string; vsSpy: number }[] }) {
  if (rows.length === 0) return null;
  const data = rows.map((r) => ({ label: `${r.fund} ${r.name}`, vsSpy: r.vsSpy }));
  return (
    <div className="space-y-2">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</div>
      <ChartContainer config={boardConfig} style={{ aspectRatio: "auto", height: rows.length * 22 + 16, width: "100%" }}>
        <BarChart data={data} layout="vertical" margin={{ left: 0, right: 8, top: 0, bottom: 0 }} barCategoryGap="20%">
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" width={210} axisLine={false} tickLine={false} tick={{ fontSize: 11 }} interval={0} />
          <ChartTooltip
            cursor={{ fill: "var(--muted)" }}
            content={<ChartTooltipContent hideIndicator formatter={(v) => <span className="tabular-nums">{pct(Number(v), 1).replace("%", " pts")} vs the S&P</span>} />}
          />
          <Bar dataKey="vsSpy" radius={2} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.label} fill={d.vsSpy >= 0 ? "var(--positive)" : "var(--negative)"} />
            ))}
          </Bar>
        </BarChart>
      </ChartContainer>
    </div>
  );
}

function FundsBoardCard({ board }: { board: Heatmap["board"] }) {
  const asOf = board ? new Date(`${board.asOf}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Sectors and industries against the S&P</CardTitle>
        <CardDescription>
          {board ? `Each fund's last 3 months minus the S&P's, in points, as of the ${asOf} close.` : "The 6:30 chart numbers haven't been read yet."}
        </CardDescription>
      </CardHeader>
      {board ? (
        <CardContent>
          <div className="grid gap-6 md:grid-cols-2">
            <BoardChart title="Sectors" rows={board.rows.filter((r) => r.level === "sector")} />
            <BoardChart title="Industries" rows={board.rows.filter((r) => r.level !== "sector")} />
          </div>
        </CardContent>
      ) : null}
    </Card>
  );
}

export function MarketHeatmap() {
  const [map, setMap] = useState<Heatmap | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("index");

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    fetch("/api/market/heatmap", { cache: "no-store" })
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        if (!r.ok) throw new Error(body?.error ?? `HTTP ${r.status}`);
        setMap(body as Heatmap);
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => load(), [load]);

  if (loading && !map) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-[560px] w-full" />
      </div>
    );
  }
  if (error && !map) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <p className="text-sm text-muted-foreground">The map couldn&apos;t be read: {error}</p>
        <Button variant="outline" size="sm" onClick={load}>
          <RefreshCw className="h-4 w-4" />
          Try again
        </Button>
      </div>
    );
  }
  if (!map) return null;

  const sectors = view === "index" ? map.index : map.ours;
  const pricedAt = map.pricedAt
    ? new Date(map.pricedAt * 1000).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" })
    : null;
  const unclassified = (sectors ?? []).find((s) => s.name === "Not classified yet")?.industries.flatMap((i) => i.stocks).length ?? 0;

  return (
    <div className="space-y-4">
      <FundsBoardCard board={map.board} />

      <div className="flex items-center justify-between gap-2">
        <Tabs value={view} onValueChange={(v) => setView(v as View)}>
          <TabsList size="sm">
            <TabsTrigger value="index">S&amp;P 500</TabsTrigger>
            <TabsTrigger value="ours">Ours</TabsTrigger>
          </TabsList>
        </Tabs>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          <span className="hidden sm:inline">Refresh</span>
        </Button>
      </div>

      {sectors && sectors.length > 0 ? (
        <HeatTreemap sectors={sectors} view={view} />
      ) : (
        <p className="py-16 text-center text-sm text-muted-foreground">
          {view === "ours" ? "Nothing is held in this account." : "SPY's holdings file couldn't be read, so there is no S&P 500 map right now."}
        </p>
      )}

      <Legend view={view} />
      <div className="space-y-1 text-xs text-muted-foreground">
        <p>
          {view === "ours" ? "Each box is its share of the account." : "Each box is its weight in the S&P 500."}
          {pricedAt ? ` Prices as of ${pricedAt} ET.` : " No prices yet."}
          {map.unpriced.length ? ` ${map.unpriced.length} without a price (gray).` : ""}
        </p>
        {unclassified ? <p className="tabular-nums">{unclassified} not classified yet: their sector and industry come with the GICS backfill.</p> : null}
        {view === "index" && map.watchedOffMap.length ? <p>Watched, not in the S&amp;P 500: {map.watchedOffMap.join(", ")}.</p> : null}
      </div>
    </div>
  );
}
