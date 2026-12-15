"use client";

/**
 * Theses: the research. Every thesis written is one row from
 * lib/performance/theses (one research answer: Watch or Pass, who asked for
 * it, where its stock stands now, and the stock 5, 20 and 60 trading days
 * later against the S&P), loaded once; the date range, the filters, the
 * group-by and the list's slice are lib/performance/slice over those rows, so
 * none of them fetches. The page's toolbar holds the filters (analyst,
 * discovery agent, first answer, date range).
 */
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ChipTabs } from "@/components/ui/chip-tabs";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";
import { ANSWER_COLORS, QUIET, RAMP, THESIS_STATUS_COLORS, colorsFor } from "@/components/performance/colors";
import { ChartFilter, Headline, Legend, Loading, Pick, Section, SimpleTable, StackedBars, Stats, Swatch, dayLabel, useShort, type Stat } from "@/components/performance/parts";
import type { TradingRange } from "@/components/performance/TradingTab";
import { GRADE_HORIZONS, summarize, type Horizon, type HorizonSummary, type PickGrade } from "@/lib/discovery/pick-grades";
import { OTHER, daysBefore, filterMenus, filterRows, groupBy, legendOf, overTime, topKeys, type Bucket, type KeyOf, type Picks } from "@/lib/performance/slice";
import type { ThesisFact, Theses } from "@/lib/performance/theses";
import { ALL_AGENTS, NO_AGENT, STATUS_SLICES, type AnswerFilter, type StatusSlice } from "@/lib/performance/theses-terms";

const NONE = "None";
/** A way to group the rows; `by` finishes the picker's "By …". */
interface Dim { id: string; by: string; label: string; of: KeyOf<ThesisFact>; fixed?: Record<string, string>; quiet?: string }
const DIMS: Dim[] = [
  { id: "status", by: "status now", label: "Status now", of: (r) => r.statusNow, fixed: THESIS_STATUS_COLORS },
  { id: "answer", by: "first answer", label: "First answer", of: (r) => r.firstAnswer, fixed: ANSWER_COLORS },
  { id: "source", by: "source", label: "Source", of: (r) => r.source },
  { id: "analyst", by: "analyst", label: "Analyst", of: (r) => r.analyst },
  { id: "discovery", by: "discovery agent", label: "Discovery agent", of: (r) => r.discoveryAgent ?? NONE, quiet: NONE },
];

const share = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : "—");
const tenth = (x: number) => Math.round(x * 10) / 10 || 0;
const toneOf = (x: number | null) => (x == null || tenth(x) === 0 ? undefined : x > 0 ? "positive" as const : "negative" as const);
/** A fraction (0.05) as a signed percent ("+5.0%"). */
const pctOf = (x: number) => `${tenth(100 * x) > 0 ? "+" : ""}${tenth(100 * x).toFixed(1)}%`;
const signed = (x: number | null) => {
  if (x == null) return "—";
  const tone = toneOf(100 * x);
  return <span className={`tabular-nums ${tone === "positive" ? "text-positive" : tone === "negative" ? "text-negative" : ""}`}>{pctOf(x)}</span>;
};
const excessAt = (g: PickGrade, h: Horizon) => { const x = g.horizons[h]; return x?.status === "graded" ? x.excess : null; };

export interface ThesesLoad { data: Theses | null; error: string | null; retry: () => void }

export function ThesesTab({ analyst, discovery, answer, range, status, setStatus, load }: {
  analyst: string | null; discovery: string; answer: AnswerFilter; range: TradingRange;
  status: StatusSlice; setStatus: (s: StatusSlice) => void; load: ThesesLoad;
}) {
  const [sheet, setSheet] = useState<{ id: string; ticker: string } | null>(null);
  const { data, error, retry } = load;
  return (
    <div className="space-y-6">
      {!data ? (
        <Loading error={error} what="research numbers" onRetry={retry} />
      ) : (
        <Body d={data} analyst={analyst} discovery={discovery} answer={answer} range={range} status={status} setStatus={setStatus} open={(id, ticker) => setSheet({ id, ticker })} />
      )}
      {sheet && <ThesisSheet open onOpenChange={(o) => !o && setSheet(null)} thesis_id={sheet.id} ticker={sheet.ticker} direction={null} />}
    </div>
  );
}

function Body({ d, analyst, discovery, answer, range, status, setStatus, open }: {
  d: Theses; analyst: string | null; discovery: string; answer: AnswerFilter; range: TradingRange;
  status: StatusSlice; setStatus: (s: StatusSlice) => void; open: (thesisId: string, ticker: string) => void;
}) {
  const since = range === "all" ? null : daysBefore(d.asOf, Number(range));
  const rows = d.theses.filter((r) =>
    (!analyst || r.analystId === analyst)
    && (discovery === ALL_AGENTS || (discovery === NO_AGENT ? !r.discoveryAgent : r.discoveryAgent === discovery))
    && (answer === "all" || r.firstAnswer === answer)
    && (!since || r.date >= since));
  const watch = rows.filter((r) => r.firstAnswer === "Watch");
  const pass = rows.filter((r) => r.firstAnswer === "Pass");
  const bought = watch.filter((r) => r.bought).length;
  const stopped = watch.filter((r) => r.stopped).length;
  const still = watch.filter((r) => r.state === "watching").length;

  const stats: Stat[] = [
    { label: "Researched", value: String(rows.length), note: `${new Set(rows.map((r) => r.ticker)).size} stocks`, hint: "Each thesis written: one research answer, Watch or Pass." },
    { label: "Watch", value: String(watch.length), note: `${share(watch.length, rows.length)} of answers` },
    { label: "Pass", value: String(pass.length), note: `${share(pass.length, rows.length)} of answers` },
    { label: "Bought", value: String(bought), note: `${share(bought, watch.length)} of watches`, hint: "Watch answers the analyst bought since." },
    { label: "Stopped watching", value: String(stopped), note: `${share(stopped, watch.length)} of watches`, hint: "Watch answers whose watch was stopped since." },
    { label: "Still watching", value: String(still), note: `${share(still, watch.length)} of watches`, hint: "Watch answers whose stock is on the watchlist now." },
  ];
  const w = summarize(watch.map((r) => r.grade)), p = summarize(pass.map((r) => r.grade));
  const graded = (s: HorizonSummary) => (s.graded ? `${s.beat} of ${s.graded} beat it` : "none old enough");
  const vsMarket: Stat[] = ([20, 60] as const).flatMap((h) => [
    { label: `Watch, ${h} days`, value: avgOf(w[h].avgExcess), tone: toneOf(w[h].avgExcess == null ? null : 100 * w[h].avgExcess), note: graded(w[h]),
      hint: `The stocks it said watch, ${h} trading days after, against the S&P held the same days: bought at the next open after the research, on the average.` },
    { label: `Pass, ${h} days`, value: avgOf(p[h].avgExcess), tone: toneOf(p[h].avgExcess == null ? null : 100 * p[h].avgExcess), note: graded(p[h]),
      hint: `The stocks it passed on, ${h} trading days after, against the S&P. A pass that did worse than the watches was a good pass.` },
  ]);

  return (
    <div className="space-y-6">
      <Stats stats={stats} />
      <Stats stats={vsMarket} />
      <Research d={d} rows={rows} since={since ?? rows.reduce((m, r) => (r.date < m ? r.date : m), d.asOf)} range={range} />
      <ThesesList rows={rows} status={status} setStatus={setStatus} open={open} />
    </div>
  );
}

/** An average against the S&P, or "—". */
function avgOf(x: number | null): string {
  return x == null ? "—" : pctOf(x);
}

/** The research over time, grouped by what you pick, with the same groups as a table under it. */
function Research({ d, rows, since, range }: { d: Theses; rows: ThesisFact[]; since: string; range: TradingRange }) {
  const [dimId, setDimId] = useState("status");
  const [picks, setPicks] = useState<Picks>({});
  const dim = DIMS.find((x) => x.id === dimId) ?? DIMS[0];
  const bucket: Bucket = range === "30" ? "day" : "week";
  // The filters are the ways to group the research. They narrow the rows once, here: the chart, its total and the table all read `shown`.
  const shown = filterRows(rows, DIMS, picks);
  const menus = filterMenus(rows, DIMS, picks);
  const filtered = menus.some((m) => picks[m.id]?.length);
  // The named groups and their colours come from every row, so a filter never renames or repaints them.
  const keep = dim.fixed ? Object.keys(dim.fixed) : topKeys(d.theses, dim.of, RAMP.length);
  const colors = { ...colorsFor(keep, dim.fixed), ...(dim.quiet ? { [dim.quiet]: QUIET } : {}) };
  const series = overTime(shown, dim.of, { by: bucket, since, until: d.asOf, keep });
  const groups = groupBy(shown, dim.of);
  const cells = (rs: ThesisFact[]): ReactNode[] => {
    const g = summarize(rs.map((r) => r.grade));
    return [
      rs.length, rs.filter((r) => r.firstAnswer === "Watch").length, rs.filter((r) => r.firstAnswer === "Pass").length,
      rs.filter((r) => r.bought).length, rs.filter((r) => r.stopped).length, ...GRADE_HORIZONS.map((h) => signed(g[h].avgExcess)),
    ];
  };
  return (
    <Section title="Research" hint="Each thesis by the day it was written. Against the S&P: the stock bought at the next open after the research and held that many trading days, less the S&P the same days, on the average; — until a thesis is old enough."
      actions={<>
        <Pick label="Group by" items={DIMS.map((x) => ({ value: x.id, label: `By ${x.by}` }))} value={dim.id} onChange={setDimId} />
        <ChartFilter menus={menus} picks={picks} onChange={setPicks} />
      </>}>
      <div className="space-y-5">
        <Headline value={String(shown.length)} of="theses written"
          legend={<Legend items={legendOf(shown, dim.of, series.keys).map((g) => ({ label: g.key, color: colors[g.key] ?? colors[OTHER], value: String(g.total) }))} />} />
        <StackedBars series={shown.length ? series : { keys: [], data: [] }} colors={colors} by={bucket} empty={filtered ? "No research matches the filter." : "No research in this range."} />
        {shown.length > 0 && (
          <SimpleTable empty="No research in this range."
            head={[dim.label, ["Researched", "num"], ["Watch", "num"], ["Pass", "num"], ["Bought", "num"], ["Stopped watching", "num"], ["5 days vs S&P", "num"], ["20 days vs S&P", "num"], ["60 days vs S&P", "num"]]}
            rows={groups.map((g) => [<Swatch key="k" color={colors[g.key] ?? colors[OTHER]}>{g.key}</Swatch>, ...cells(g.rows)])} />
        )}
      </div>
    </Section>
  );
}

/** Every thesis, newest first, by where its stock stands now. */
function ThesesList({ rows, status, setStatus, open }: { rows: ThesisFact[]; status: StatusSlice; setStatus: (s: StatusSlice) => void; open: (thesisId: string, ticker: string) => void }) {
  const count = (v: StatusSlice) => (v === "all" ? rows.length : rows.filter((r) => r.state === v).length);
  const slices = STATUS_SLICES.map((x) => ({ value: x.value, label: `${x.label} ${count(x.value)}` }));
  const shown = rows.filter((r) => status === "all" || r.state === status);
  const list = useShort(shown, 15);
  return (
    <Section title="Theses" hint="Newest first. Status now: where the stock stands with its analyst today. 5, 20 and 60 days: the stock against the S&P that many trading days after it was written."
      actions={<ChipTabs options={slices} value={status} onChange={(v) => v && setStatus(v)} clearable={false} size="sm" />}>
      <div className="space-y-3">
        <SimpleTable empty="No theses here in this range."
          head={["Stock", "Source", "Analyst", "First answer", "Status now", "Created", ["5 days", "num"], ["20 days", "num"], ["60 days", "num"]]}
          rows={list.rows.map((r) => [
            <Button key="s" variant="link" size="sm" onClick={() => open(r.thesisId, r.ticker)}>{r.ticker}</Button>,
            r.source, r.analyst, r.firstAnswer,
            <Swatch key="st" color={THESIS_STATUS_COLORS[r.statusNow]}>{r.statusNow}</Swatch>,
            <span key="d" className="tabular-nums">{dayLabel(r.date)}</span>,
            ...GRADE_HORIZONS.map((h) => signed(excessAt(r.grade, h))),
          ])} />
        {list.more}
      </div>
    </Section>
  );
}
