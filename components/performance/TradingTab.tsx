"use client";

/**
 * Trading: whether the trading makes money, and where it comes from. Every
 * closed trade on the book is one row from lib/performance/facts, loaded once;
 * the date range, the analyst filter, the group-by and the list's slice are
 * lib/performance/slice over those rows, so none of them fetches. It is the
 * closed trades, realized; the account's own result is the first figure. The
 * page's toolbar holds the filters (analyst, date range).
 */
import { useState, type ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Button } from "@/components/ui/button";
import { ChipTabs } from "@/components/ui/chip-tabs";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";
import { ChartFilter, Empty, Loading, Pick, Section, SimpleTable, Stats, chartSize, dayLabel, useShort, type Stat } from "@/components/performance/parts";
import { formatCurrency, formatSignedCurrency } from "@/lib/format";
import type { AccountLoad } from "@/lib/performance/account";
import type { TradeFact, Trades } from "@/lib/performance/facts";
import { daysBefore, filterMenus, filterRows, groupBy, pnlCurve, resultBands, tradeStats, type Picks } from "@/lib/performance/slice";

export type TradingRange = "30" | "90" | "all";
export const TRADING_RANGES: Array<{ value: TradingRange; label: string }> = [{ value: "30", label: "30D" }, { value: "90", label: "90D" }, { value: "all", label: "All" }];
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

export function TradingTab({ analyst, range, load, account }: { analyst: string | null; range: TradingRange; load: TradingLoad; account: AccountState }) {
  const [sheet, setSheet] = useState<{ id: string; ticker: string } | null>(null);
  const { data, error, retry } = load;

  return (
    <div className="space-y-6">
      {!data ? <Loading error={error} what="trading numbers" onRetry={retry} /> : <Body d={data} account={account} analyst={analyst} range={range} open={(id, ticker) => setSheet({ id, ticker })} />}
      {sheet && <ThesisSheet open onOpenChange={(o) => !o && setSheet(null)} thesis_id={sheet.id} ticker={sheet.ticker} direction={null} />}
    </div>
  );
}

function Body({ d, account, analyst, range, open }: { d: Trades; account: AccountState; analyst: string | null; range: TradingRange; open: (thesisId: string, ticker: string) => void }) {
  const [picks, setPicks] = useState<Picks>({});
  const since = range === "all" ? null : daysBefore(d.asOf, Number(range));
  const trades = d.trades.filter((t) => (!analyst || t.analystId === analyst) && (!since || t.closedOn >= since));
  // The two charts share one filter, applied once here; the figures above them and the tables below stay on every trade in the range.
  const charted = filterRows(trades, FILTERS, picks);
  const menus = filterMenus(trades, FILTERS, picks);
  const filter = <ChartFilter menus={menus} picks={picks} onChange={setPicks} />;
  const s = tradeStats(trades);
  const a = account.data?.account ?? null;
  const reading = !account.data && !account.error;

  const book = d.environment === "LIVE" ? "live" : "paper";
  const stats: Stat[] = [
    { label: "Account", value: a ? formatSignedCurrency(a.gain) : reading ? "…" : "—", tone: tone(a?.gain ?? null),
      note: a ? `${pct(a.pct)} all time` : reading ? "reading the broker" : "broker not read",
      hint: `The whole ${book} account, open positions included: its value less the money put in${a ? ` (${formatCurrency(a.contributed).replace(/\.00$/, "")})` : ""}. The date range doesn't change it.` },
    { label: "Realized P&L", value: s.trades ? formatSignedCurrency(s.realizedPnl) : "—", tone: tone(s.realizedPnl), note: `${s.pricedTrades} trades`,
      hint: "What the closed trades made, every sale of each counted, trims included." },
    { label: "Win rate", value: s.trades ? `${s.winRatePct}%` : "—", note: `${s.wins} won, ${s.losses} lost` },
    { label: "Win vs loss", value: s.avgWinPct != null && s.avgLossPct ? `${(s.avgWinPct / -s.avgLossPct).toFixed(1)}×` : "—", note: `${pct(s.avgWinPct)} vs ${pct(s.avgLossPct)}`,
      hint: "The average win against the average loss." },
    { label: "Average trade", value: s.expectancy == null ? "—" : formatSignedCurrency(s.expectancy), tone: tone(s.expectancy), note: s.avgR == null ? undefined : inR(s.avgR),
      hint: "Per closed trade. R is the result against what the buy risked down to its floor: +1R made as much as it risked." },
    { label: "Profit factor", value: s.profitFactor == null ? "—" : s.profitFactor.toFixed(2), note: "won per $1 lost", hint: "Dollars won for each dollar lost." },
  ];

  return (
    <div className="space-y-6">
      <Stats stats={stats} />
      {!trades.length ? (
        <Empty>No trades closed in this range.</Empty>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2"><PnlOverTime trades={charted} filter={filter} /></div>
            <ResultBands trades={charted} filter={filter} />
          </div>
          <ResultsBy trades={trades} />
          <ClosedTrades trades={trades} open={open} />
        </>
      )}
    </div>
  );
}

function PnlOverTime({ trades, filter }: { trades: TradeFact[]; filter: ReactNode }) {
  const curve = pnlCurve(trades);
  const color = (curve.at(-1)?.cumulative ?? 0) < 0 ? "var(--negative)" : "var(--positive)";
  const config = { cumulative: { label: "Realized, running total", color } } satisfies ChartConfig;
  return (
    <Section title="Realized P&L" hint="The running total of what closed trades made, by the day they closed." actions={filter}>
      {!trades.length ? <Empty>No trades match the filter.</Empty> : <ChartContainer config={config} style={chartSize(260)}>
        <AreaChart data={curve} margin={{ left: 8, right: 8, top: 8 }}>
          <defs>
            <linearGradient id="fill-pnl" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-cumulative)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--color-cumulative)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="2 4" />
          <XAxis dataKey="date" axisLine={false} tickLine={false} tickMargin={8} minTickGap={32} tickFormatter={(x: string) => dayLabel(x)} />
          <YAxis axisLine={false} tickLine={false} width={64} tickCount={4} tickFormatter={(v: number) => formatSignedCurrency(v).replace(/\.\d\d$/, "")} />
          <ReferenceLine y={0} stroke="var(--border)" />
          <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="line" labelFormatter={(x) => dayLabel(String(x))}
            formatter={(v, _n, item) => `${formatSignedCurrency(Number(v))} (that day ${formatSignedCurrency(item.payload.realized)})`} />} />
          <Area dataKey="cumulative" type="linear" fill="url(#fill-pnl)" stroke="var(--color-cumulative)" strokeWidth={1.5} isAnimationActive={false} />
        </AreaChart>
      </ChartContainer>}
    </Section>
  );
}

function ResultBands({ trades, filter }: { trades: TradeFact[]; filter: ReactNode }) {
  // The best band on top, the worst at the bottom.
  const bands = resultBands(trades).reverse();
  return (
    <Section title="Each trade's result" hint="How many trades closed in each band, by the gain or loss on what we paid." actions={filter}>
      {!trades.length ? <Empty>No trades match the filter.</Empty> : <ChartContainer config={BAND_CHART} style={chartSize(260)}>
        <BarChart data={bands} layout="vertical" margin={{ left: 0, right: 8, top: 8 }}>
          <CartesianGrid horizontal={false} strokeDasharray="2 4" />
          <XAxis type="number" axisLine={false} tickLine={false} allowDecimals={false} tickCount={4} />
          <YAxis type="category" dataKey="label" axisLine={false} tickLine={false} width={104} interval={0} />
          <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent hideIndicator />} />
          <Bar dataKey="n" radius={3} maxBarSize={14} isAnimationActive={false}>
            {bands.map((b) => <Cell key={b.label} fill={b.winning ? "var(--positive)" : "var(--negative)"} />)}
          </Bar>
        </BarChart>
      </ChartContainer>}
    </Section>
  );
}

/** A way to group the trades; `by` finishes the picker's "By …". */
interface Dim { id: string; by: string; label: string; of: (t: TradeFact) => string; show?: (key: string) => string; newestFirst?: boolean }
const DIMS: Dim[] = [
  { id: "analyst", by: "analyst", label: "Analyst", of: (t) => t.analyst },
  { id: "playbook", by: "playbook", label: "Playbook", of: (t) => t.playbook },
  { id: "endedBy", by: "how it ended", label: "How it ended", of: (t) => t.endedBy },
  { id: "sector", by: "sector", label: "Sector", of: (t) => t.sector },
  { id: "industry", by: "industry", label: "Industry", of: (t) => t.industry },
  { id: "month", by: "month", label: "Month", of: (t) => t.closedOn.slice(0, 7), show: monthLabel, newestFirst: true },
];

/** What narrows the trades on the two charts: the ways to group them, but the month, which the date range already is. */
const FILTERS = DIMS.filter((x) => x.id !== "month");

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
    <Section title="Results"
      hint="R is the result against what the buy risked down to its floor: +1R made as much as it risked. A trade with no floor at the buy counts everywhere else. Gave back: the best gain while held, less the result, in points."
      actions={<Pick label="Group by" items={DIMS.map((x) => ({ value: x.id, label: `By ${x.by}` }))} value={dim.id} onChange={setDimId} />}>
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
  const won = trades.filter((t) => t.outcome === "WIN").length;
  const lost = trades.filter((t) => t.outcome === "LOSS").length;
  const slices: Array<{ value: Slice; label: string }> = [
    { value: "all", label: `All ${trades.length}` }, { value: "won", label: `Won ${won}` }, { value: "lost", label: `Lost ${lost}` },
  ];
  const shown = [...trades].reverse().filter((t) => slice === "all" || t.outcome === (slice === "won" ? "WIN" : "LOSS"));
  const list = useShort(shown, 15);
  return (
    <Section title="Closed trades" hint="Newest first. Best: the most the trade was up while we held it."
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
