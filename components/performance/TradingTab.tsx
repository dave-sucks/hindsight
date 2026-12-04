"use client";

/**
 * Trading: whether the trading makes money, and where it comes from. Every
 * closed trade on the book is one row from lib/performance/facts, loaded once;
 * the date range, the analyst filter, the group-by and the list's slice are
 * lib/performance/slice over those rows, so none of them fetches. It is the
 * closed trades, realized; the account's own result is the first figure.
 */
import { useState, type ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Button } from "@/components/ui/button";
import { ChipTabs } from "@/components/ui/chip-tabs";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";
import { Choose, Empty, Loading, Section, SimpleTable, Tiles, chartSize, dayLabel, useShort, type Tile } from "@/components/performance/parts";
import { formatCurrency, formatSignedCurrency } from "@/lib/format";
import type { AccountLoad } from "@/lib/performance/account";
import type { TradeFact, Trades } from "@/lib/performance/facts";
import { daysBefore, groupBy, pnlCurve, resultBands, tradeStats } from "@/lib/performance/slice";

type Range = "30" | "90" | "all";
const RANGES: Array<[Range, string]> = [["30", "30D"], ["90", "90D"], ["all", "All"]];
const BAND_CHART = { n: { label: "Trades", color: "var(--muted-foreground)" } } satisfies ChartConfig;

/** To one decimal, as it is shown; a figure that rounds to nothing is 0, not −0.0. */
const tenth = (x: number) => Math.round(x * 10) / 10 || 0;
const one = (x: number) => `${tenth(x) > 0 ? "+" : ""}${tenth(x).toFixed(1)}`;
const tone = (x: number | null) => (x == null || x === 0 ? undefined : x > 0 ? "positive" as const : "negative" as const);
const toneClass = (x: number | null) => ({ positive: "text-positive", negative: "text-negative", none: "" })[tone(x) ?? "none"];
const pct = (x: number | null) => (x == null ? "—" : `${one(x)}%`);
const signed = (x: number | null) => <span className={`tabular-nums ${toneClass(x == null ? null : tenth(x))}`}>{pct(x)}</span>;
const money = (x: number | null) => (x == null ? "—" : <span className={`tabular-nums ${toneClass(x)}`}>{formatSignedCurrency(x)}</span>);
const inR = (x: number | null) => (x == null ? "—" : `${one(x)}R`);
const monthLabel = (month: string) => dayLabel(`${month}-15`, { month: "short", year: "numeric" });

/** The Trading tab's two loads, held by the page so coming back to the tab fetches nothing: the trades, and the account's figure, which waits on the broker. */
export interface TradingLoad { data: Trades | null; error: string | null; retry: () => void }
export interface AccountState { data: AccountLoad | null; error: string | null }

export function TradingTab({ analyst, load, account }: { analyst: string | null; load: TradingLoad; account: AccountState }) {
  const [range, setRange] = useState<Range>("90");
  const [sheet, setSheet] = useState<{ id: string; ticker: string } | null>(null);
  const { data, error, retry } = load;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Closed trades on your {data ? (data.environment === "LIVE" ? "live " : "paper ") : ""}book, realized, beside what the account itself has made.</p>
        <Tabs value={range} onValueChange={(v) => setRange(v as Range)}>
          <TabsList size="sm">{RANGES.map(([v, label]) => <TabsTrigger key={v} value={v}>{label}</TabsTrigger>)}</TabsList>
        </Tabs>
      </div>
      {!data ? <Loading error={error} what="trading numbers" onRetry={retry} /> : <Body d={data} account={account} analyst={analyst} range={range} open={(id, ticker) => setSheet({ id, ticker })} />}
      {sheet && <ThesisSheet open onOpenChange={(o) => !o && setSheet(null)} thesis_id={sheet.id} ticker={sheet.ticker} direction={null} />}
    </div>
  );
}

function Body({ d, account, analyst, range, open }: { d: Trades; account: AccountState; analyst: string | null; range: Range; open: (thesisId: string, ticker: string) => void }) {
  const since = range === "all" ? null : daysBefore(d.asOf, Number(range));
  const trades = d.trades.filter((t) => (!analyst || t.analystId === analyst) && (!since || t.closedOn >= since));
  const s = tradeStats(trades);
  const a = account.data?.account ?? null;
  const reading = !account.data && !account.error;

  const tiles: Tile[] = [
    { label: "Account, all time", value: a ? formatSignedCurrency(a.gain) : reading ? "…" : "—", tone: tone(a?.gain ?? null),
      sub: a ? `${pct(a.pct)} on ${formatCurrency(a.contributed).replace(/\.00$/, "")} put in, the whole account` : reading ? "Reading the broker." : "The broker couldn't be read just now." },
    { label: "Realized P&L", value: s.trades ? formatSignedCurrency(s.realizedPnl) : "—", tone: tone(s.realizedPnl),
      sub: `${s.pricedTrades} closed trades${s.trimmedTrades ? `, ${s.trimmedTrades} trimmed first (closing leg only)` : ""}` },
    { label: "Win rate", value: s.trades ? `${s.winRatePct}%` : "—", sub: `${s.wins} won, ${s.losses} lost` },
    { label: "Win vs loss size", value: s.avgWinPct != null && s.avgLossPct ? `${(s.avgWinPct / -s.avgLossPct).toFixed(1)}×` : "—", sub: `average win ${pct(s.avgWinPct)}, average loss ${pct(s.avgLossPct)}` },
    { label: "Average trade", value: s.expectancy == null ? "—" : formatSignedCurrency(s.expectancy), tone: tone(s.expectancy),
      sub: `per closed trade${s.avgR == null ? "" : `, or ${inR(s.avgR)}`}` },
    { label: "Profit factor", value: s.profitFactor == null ? "—" : s.profitFactor.toFixed(2), sub: "dollars won per dollar lost" },
  ];

  return (
    <div className="space-y-6">
      <Tiles tiles={tiles} />
      {!trades.length ? (
        <Empty>No trades closed in this range.</Empty>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2"><PnlOverTime trades={trades} /></div>
            <ResultBands trades={trades} />
          </div>
          <ResultsBy trades={trades} />
          <ClosedTrades trades={trades} open={open} />
        </>
      )}
    </div>
  );
}

function PnlOverTime({ trades }: { trades: TradeFact[] }) {
  const curve = pnlCurve(trades);
  const color = (curve.at(-1)?.cumulative ?? 0) < 0 ? "var(--negative)" : "var(--positive)";
  const config = { cumulative: { label: "Realized, running total", color } } satisfies ChartConfig;
  return (
    <Section title="Realized P&L over time" description="The running total of what closed trades made, by the day they closed. Only the closing leg of a trimmed trade is counted.">
      <ChartContainer config={config} style={chartSize(260)}>
        <AreaChart data={curve} margin={{ left: 8, right: 8, top: 8 }}>
          <defs>
            <linearGradient id="fill-pnl" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--color-cumulative)" stopOpacity={0.6} />
              <stop offset="95%" stopColor="var(--color-cumulative)" stopOpacity={0.05} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="date" axisLine={false} tickLine={false} tickMargin={8} minTickGap={32} tickFormatter={(x: string) => dayLabel(x)} />
          <YAxis axisLine={false} tickLine={false} width={64} tickFormatter={(v: number) => formatSignedCurrency(v).replace(/\.\d\d$/, "")} />
          <ReferenceLine y={0} stroke="var(--border)" />
          <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="line" labelFormatter={(x) => dayLabel(String(x))}
            formatter={(v, _n, item) => `${formatSignedCurrency(Number(v))} (that day ${formatSignedCurrency(item.payload.realized)})`} />} />
          <Area dataKey="cumulative" type="stepAfter" fill="url(#fill-pnl)" stroke="var(--color-cumulative)" strokeWidth={2} isAnimationActive={false} />
        </AreaChart>
      </ChartContainer>
    </Section>
  );
}

function ResultBands({ trades }: { trades: TradeFact[] }) {
  // The best band on top, the worst at the bottom.
  const bands = resultBands(trades).reverse();
  return (
    <Section title="Each trade's result" description="How many trades closed in each band, by the gain or loss on what we paid.">
      <ChartContainer config={BAND_CHART} style={chartSize(260)}>
        <BarChart data={bands} layout="vertical" margin={{ left: 0, right: 8, top: 8 }} barCategoryGap="20%">
          <CartesianGrid horizontal={false} />
          <XAxis type="number" axisLine={false} tickLine={false} allowDecimals={false} />
          <YAxis type="category" dataKey="label" axisLine={false} tickLine={false} width={104} interval={0} />
          <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent hideIndicator />} />
          <Bar dataKey="n" radius={4} isAnimationActive={false}>
            {bands.map((b) => <Cell key={b.label} fill={b.winning ? "var(--positive)" : "var(--negative)"} />)}
          </Bar>
        </BarChart>
      </ChartContainer>
    </Section>
  );
}

interface Dim { id: string; label: string; of: (t: TradeFact) => string; show?: (key: string) => string; newestFirst?: boolean }
const DIMS: Dim[] = [
  { id: "analyst", label: "Analyst", of: (t) => t.analyst },
  { id: "playbook", label: "Playbook", of: (t) => t.playbook },
  { id: "endedBy", label: "How it ended", of: (t) => t.endedBy },
  { id: "month", label: "Month", of: (t) => t.closedOn.slice(0, 7), show: monthLabel, newestFirst: true },
];

/** The trader's figures for the whole list, then for each group of what you pick. */
function ResultsBy({ trades }: { trades: TradeFact[] }) {
  const [dimId, setDimId] = useState("analyst");
  const dim = DIMS.find((x) => x.id === dimId) ?? DIMS[0];
  const groups = groupBy(trades, dim.of);
  if (dim.newestFirst) groups.sort((x, y) => y.key.localeCompare(x.key));
  const row = (name: ReactNode, rows: readonly TradeFact[]): ReactNode[] => {
    const s = tradeStats(rows);
    return [
      name, s.trades, `${s.winRatePct}%`, signed(s.avgWinPct), signed(s.avgLossPct), money(s.expectancy), inR(s.avgR), money(s.pricedTrades ? s.realizedPnl : null),
      s.avgHoldDays, s.avgGiveBackPts == null ? "—" : `${s.avgGiveBackPts} pts`,
    ];
  };
  return (
    <Section title="Results by"
      description="R is the result against what the buy risked down to its floor: +1R made as much as it risked. A trade with no floor at the buy counts everywhere else. Gave back: the best gain while held, less the result, in points."
      actions={<Choose label="Group by" items={DIMS.map((x) => ({ value: x.id, label: x.label }))} value={dim.id} onChange={setDimId} />}>
      <SimpleTable empty="No trades in this range."
        head={[dim.label, ["Trades", "num"], ["Win rate", "num"], ["Average win", "num"], ["Average loss", "num"], ["Average trade", "num"], ["Average R", "num"], ["Realized", "num"], ["Days held", "num"], ["Gave back", "num"]]}
        rows={[row(<span key="all" className="font-medium">All trades</span>, trades), ...groups.map((g) => row(dim.show?.(g.key) ?? g.key, g.rows))]} />
    </Section>
  );
}

type Slice = "all" | "won" | "lost";

/** The closed trades themselves, newest first. */
function ClosedTrades({ trades, open }: { trades: TradeFact[]; open: (thesisId: string, ticker: string) => void }) {
  const [slice, setSlice] = useState<Slice>("all");
  const won = trades.filter((t) => t.gainPct > 0);
  const slices: Array<{ value: Slice; label: string }> = [
    { value: "all", label: `All ${trades.length}` }, { value: "won", label: `Won ${won.length}` }, { value: "lost", label: `Lost ${trades.length - won.length}` },
  ];
  const shown = [...trades].reverse().filter((t) => slice === "all" || (slice === "won") === t.gainPct > 0);
  const list = useShort(shown, 15);
  return (
    <Section title="Closed trades" description="Newest first. Best: the most the trade was up while we held it."
      actions={<ChipTabs options={slices} value={slice} onChange={(v) => v && setSlice(v)} clearable={false} size="sm" />}>
      <div className="space-y-3">
        <SimpleTable head={["Stock", "Analyst", "Playbook", "Closed", ["Result", "num"], ["Best", "num"], ["R", "num"], ["Days", "num"], "Ended by", ["Realized", "num"]]} empty="No trades here in this range."
          rows={list.rows.map((t) => [
            t.thesisId ? <Button key="s" variant="link" size="sm" onClick={() => open(t.thesisId as string, t.symbol)}>{t.symbol}</Button> : t.symbol,
            t.analyst, t.playbook, <span key="d" className="tabular-nums">{dayLabel(t.closedOn)}</span>,
            signed(t.gainPct), pct(t.bestPct), inR(t.r), t.days, t.endedBy, money(t.realizedPnl),
          ])} />
        {list.more}
      </div>
    </Section>
  );
}
