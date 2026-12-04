"use client";

/**
 * Health: is the machinery working. Whether runs finish and how near their
 * limits they run, what the tools refused, the listed work no run answered,
 * the triggers that keep firing, and the book against the broker. The rows are
 * lib/performance/facts', the same load as Agent work; every view here is
 * lib/performance/slice over them, so a filter or a group-by click fetches nothing.
 */
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ChipTabs } from "@/components/ui/chip-tabs";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";
import { SyncHealthPanel } from "@/components/intelligence/sync-health-panel";
import { END_COLORS, colorsFor } from "@/components/performance/colors";
import { Choose, Loading, Section, SimpleTable, StackedBars, Swatch, Tiles, dayLabel, useRange, type Ranges, type Tile } from "@/components/performance/parts";
import { RANGES, type RangeDays } from "@/lib/performance/agent-work-terms";
import type { Facts, FireFact, LookFact, ProposalFact, RefusalFact, RunFact } from "@/lib/performance/facts";
import { byTrigger, groupBy, overTime, runStats, sameDayPairs, topKeys, unanswered, type Bucket, type KeyOf } from "@/lib/performance/slice";

const SHORT_LIST = 10;
const BUCKETS: Array<[Bucket, string]> = [["day", "Day"], ["week", "Week"]];

const tenths = (x: number) => String(Math.round(x * 10) / 10);
/** A length of time as a person reads it: 34s, 15m, 2m 50s, 1.4h. */
function seconds(s: number | null): string {
  if (s == null) return "—";
  const whole = Math.round(s);
  if (whole < 60) return `${whole}s`;
  if (whole >= 3600) return `${tenths(whole / 3600)}h`;
  return `${Math.floor(whole / 60)}m${whole % 60 ? ` ${String(whole % 60).padStart(2, "0")}s` : ""}`;
}
/** A big count in short: 187K, 1.2M. */
function short(n: number | null): string {
  if (n == null) return "—";
  if (n >= 1_000_000) return `${tenths(n / 1_000_000)}M`;
  return n >= 1_000 ? `${Math.round(n / 1_000)}K` : String(n);
}
const sum = (xs: Array<number | null>) => xs.reduce<number>((a, b) => a + (b ?? 0), 0);

/** What the runs chart shows: a count, or a day's total of time, steps or tokens. */
type Shown = "runs" | "time" | "steps" | "tokens";
const SHOWN: Array<{ value: Shown; label: string; measure?: (rows: RunFact[]) => number; format?: (n: number) => string }> = [
  { value: "runs", label: "Runs" },
  // In minutes, so the chart's scale lands on whole ones.
  { value: "time", label: "Run time", measure: (rows) => sum(rows.map((r) => r.seconds)) / 60, format: (minutes) => seconds(minutes * 60) },
  { value: "steps", label: "Steps", measure: (rows) => sum(rows.map((r) => r.steps)) },
  { value: "tokens", label: "Tokens", measure: (rows) => sum(rows.map((r) => r.tokens)), format: short },
];
interface Dim<T> { id: string; label: string; of: KeyOf<T>; fixed?: Record<string, string> }
const RUN_DIMS: Dim<RunFact>[] = [
  { id: "end", label: "How it ended", of: (r) => r.end, fixed: END_COLORS },
  { id: "type", label: "Run type", of: (r) => r.type },
  { id: "analyst", label: "Analyst", of: (r) => r.analyst },
];
type View = { shown: Shown; dimId: string; bucket: Bucket | null };

export function HealthTab({ analyst, ranges }: { analyst: string | null; ranges: Ranges<Facts> }) {
  const [days, setDays] = useState<RangeDays>(30);
  const [sheet, setSheet] = useState<{ id: string; ticker: string } | null>(null);
  // The chart's settings live here, so a new date range keeps them.
  const [view, setView] = useState<View>({ shown: "runs", dimId: "end", bucket: null });
  const { data, error, retry } = useRange(ranges, days);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Whether the runs finish, what the tools refused, the work no run answered, and the book against Alpaca.</p>
        <Tabs value={String(days)} onValueChange={(v) => setDays(Number(v) as RangeDays)}>
          <TabsList size="sm">{RANGES.map((d) => <TabsTrigger key={d} value={String(d)}>{d}D</TabsTrigger>)}</TabsList>
        </Tabs>
      </div>

      {!data ? (
        <Loading error={error} what="health numbers" onRetry={retry} />
      ) : (
        <Body f={data} analyst={analyst} view={view} setView={setView} open={(id, ticker) => setSheet({ id, ticker })} />
      )}

      {/* Whether the book matches Alpaca: its own check and its own load. */}
      <SyncHealthPanel />

      {sheet && <ThesisSheet open onOpenChange={(o) => !o && setSheet(null)} thesis_id={sheet.id} ticker={sheet.ticker} direction={null} />}
    </div>
  );
}

function Body({ f, analyst, view, setView, open }: {
  f: Facts; analyst: string | null; view: View; setView: (v: View) => void; open: (thesisId: string, ticker: string) => void;
}) {
  const mine = <T extends { analystId: string | null }>(rows: T[]) => (analyst ? rows.filter((r) => r.analystId === analyst) : rows);
  const runs = mine(f.runs), refusals = mine(f.refusals), looks = mine(f.looks), fires = mine(f.fires);
  const proposal = new Map(f.proposals.map((p) => [p.id, p]));
  const link = (thesisId: string, ticker: string) => <Button variant="link" size="sm" onClick={() => open(thesisId, ticker)}>{ticker}</Button>;

  const st = runStats(runs);
  const missed = unanswered(looks);
  const fired = byTrigger(fires, proposal);
  const again = fired.filter((t) => t.days > 1);
  const never = refusals.filter((r) => !r.answered).length;
  const thrown = refusals.filter((r) => r.thrown).length;

  const tiles: Tile[] = [
    { label: "Runs", value: String(st.runs), sub: `${runs.filter((r) => r.date === f.range.until).length} today` },
    { label: "Completed", value: st.completedPct == null ? "—" : `${st.completedPct}%`, sub: `${st.failed} failed${st.open ? ` · ${st.open} still open` : ""}` },
    { label: "Run time", value: seconds(st.typicalSeconds), sub: `95 in 100 under ${seconds(st.slowSeconds)}` },
    { label: "Refusals", value: String(refusals.length), sub: `${never} never went through${thrown ? ` · ${thrown} tool errors` : ""}` },
    { label: "Listed, not answered", value: String(sum(missed.map((m) => m.mornings))), sub: `on ${missed.length} stocks` },
    { label: "Firing again", value: String(again.length), sub: `of ${fired.length} triggers that fired` },
  ];

  return (
    <div className="space-y-6">
      <Tiles tiles={tiles} />
      <Runs f={f} all={f.runs} runs={runs} view={view} setView={setView} />
      <FailedRuns runs={runs} />
      <Refusals refusals={refusals} />
      <NotHandled f={f} looks={looks} fires={fires} proposal={proposal} link={link} />
    </div>
  );
}

/** One chart of the runs, counted or totalled, grouped by what you pick, with the same groups as a table under it. */
function Runs({ f, all, runs, view, setView }: { f: Facts; all: RunFact[]; runs: RunFact[]; view: View; setView: (v: View) => void }) {
  const bucket: Bucket = view.bucket ?? (f.range.days === 90 ? "week" : "day");
  const shown = SHOWN.find((s) => s.value === view.shown) ?? SHOWN[0];
  const dim = RUN_DIMS.find((d) => d.id === view.dimId) ?? RUN_DIMS[0];
  // The named groups and their colours come from every analyst's runs, so the filter never renames or repaints them.
  const keep = dim.fixed ? Object.keys(dim.fixed) : topKeys(all, dim.of);
  const colors = colorsFor(keep, dim.fixed);
  const series = overTime(runs, dim.of, { by: bucket, since: f.range.since, until: f.range.until, keep, measure: shown.measure });

  return (
    <Section title="Runs"
      description="Run time, steps and tokens are each bar's total. In the table, typical is what half the runs came in under, and slow is what 95 in 100 did."
      actions={<>
        <Choose label="Show" items={SHOWN.map((s) => ({ value: s.value, label: s.label }))} value={shown.value} onChange={(v) => setView({ ...view, shown: v })} />
        <Choose label="Group by" items={RUN_DIMS.map((d) => ({ value: d.id, label: d.label }))} value={dim.id} onChange={(v) => setView({ ...view, dimId: v })} />
        <Tabs value={bucket} onValueChange={(v) => setView({ ...view, bucket: v as Bucket })}>
          <TabsList size="sm">{BUCKETS.map(([v, label]) => <TabsTrigger key={v} value={v}>{label}</TabsTrigger>)}</TabsList>
        </Tabs>
      </>}>
      <div className="space-y-4">
        <StackedBars series={runs.length ? series : { keys: [], data: [] }} colors={colors} by={bucket} format={shown.format} empty="No runs in this range." />
        {runs.length > 0 && (
          <SimpleTable empty="No runs in this range."
            head={[dim.label, ["Runs", "num"], ["Completed", "num"], ["Failed", "num"], ["Typical time", "num"], ["Slow", "num"], ["Steps a run", "num"], ["Used every step", "num"], ["Tokens a run", "num"]]}
            rows={groupBy(runs, dim.of).map((g) => {
              const s = runStats(g.rows);
              const limits = [...new Set(g.rows.map((r) => r.stepLimit).filter((x) => x != null))];
              return [
                <Swatch key="k" color={colors[g.key] ?? colors.Other}>{g.key}</Swatch>,
                s.runs, s.completedPct == null ? "—" : `${s.completedPct}%`, s.failed, seconds(s.typicalSeconds), seconds(s.slowSeconds),
                s.avgSteps == null ? "—" : limits.length === 1 ? `${s.avgSteps} of ${limits[0]}` : s.avgSteps, s.atStepLimit, short(s.avgTokens),
              ];
            })} />
        )}
      </div>
    </Section>
  );
}

/** How many rows a long list shows until it is opened. */
function useShort<T>(rows: T[]): { rows: T[]; more: ReactNode } {
  const [whole, setWhole] = useState(false);
  return {
    rows: whole ? rows : rows.slice(0, SHORT_LIST),
    more: rows.length > SHORT_LIST && (
      <div className="flex justify-center">
        <Button variant="ghost" size="sm" onClick={() => setWhole((w) => !w)}>{whole ? `Show the top ${SHORT_LIST}` : `Show all ${rows.length}`}</Button>
      </div>
    ),
  };
}

/** Each run that failed: why, its one line, and the run itself. */
function FailedRuns({ runs }: { runs: RunFact[] }) {
  const failed = runs.filter((r) => r.failed).sort((a, b) => b.date.localeCompare(a.date));
  const list = useShort(failed);
  return (
    <Section title="Failed runs" description="Newest first. A run still open past its time limit reads as timed out.">
      <div className="space-y-3">
        <SimpleTable head={["When", "Run", "Analyst", "Why", ["Steps", "num"], ["Time", "num"], ""]} empty="No run failed in this range."
          rows={list.rows.map((r) => [
            dayLabel(r.date), r.type, r.analyst,
            <div key="w" className="min-w-56 whitespace-normal">
              <div>{r.end}</div>
              {r.note && <div className="text-xs text-muted-foreground">{r.note}</div>}
            </div>,
            r.steps == null ? "—" : r.stepLimit == null ? r.steps : `${r.steps} of ${r.stepLimit}`, seconds(r.seconds),
            <Button key="o" variant="link" size="sm" nativeButton={false} render={<Link href={`/runs/${r.id}`} prefetch={false} />}>Open</Button>,
          ])} />
        {list.more}
      </div>
    </Section>
  );
}

/** A refusal's other side, beside the group it is counted under: a tool's usual reason, a reason's usual tool. */
interface RefusalDim extends Dim<RefusalFact> { beside: string; other: (r: RefusalFact) => string }
const REFUSAL_DIMS: RefusalDim[] = [
  { id: "tool", label: "Tool", of: (r) => r.tool, beside: "Mostly because", other: (r) => r.reason },
  { id: "reason", label: "Reason", of: (r) => r.reason, beside: "Mostly from", other: (r) => r.tool },
  { id: "runType", label: "Run type", of: (r) => r.runType || "A run since deleted", beside: "Mostly from", other: (r) => r.tool },
  { id: "analyst", label: "Analyst", of: (r) => r.analyst, beside: "Mostly from", other: (r) => r.tool },
];

/** What the tools refused or threw on, grouped by what you pick. */
function Refusals({ refusals }: { refusals: RefusalFact[] }) {
  const [dimId, setDimId] = useState("tool");
  const dim = REFUSAL_DIMS.find((d) => d.id === dimId) ?? REFUSAL_DIMS[0];
  const list = useShort(groupBy(refusals, dim.of));
  return (
    <Section title="Refusals and tool errors"
      description="A tool that said no to a call, or threw. Went through later: the same tool then landed on that stock for that analyst."
      actions={<Choose label="Group by" items={REFUSAL_DIMS.map((d) => ({ value: d.id, label: d.label }))} value={dim.id} onChange={setDimId} />}>
      <div className="space-y-3">
        <SimpleTable head={[dim.label, dim.beside, ["Refusals", "num"], ["Went through later", "num"], ["Never did", "num"], ["Tool errors", "num"], ["Runs", "num"]]} empty="No tool refused a call in this range."
          rows={list.rows.map((g) => {
            const later = g.rows.filter((r) => r.answered).length;
            return [
              g.key, <span key="b" className="text-muted-foreground">{topKeys(g.rows, dim.other, 1)[0]}</span>,
              g.rows.length, later, g.rows.length - later, g.rows.filter((r) => r.thrown).length, new Set(g.rows.map((r) => r.runId)).size,
            ];
          })} />
        {list.more}
      </div>
    </Section>
  );
}

type Slice = "listed" | "again" | "pairs";

/** The work that was in front of a run and went unanswered, and the triggers that say the same thing twice. */
function NotHandled({ f, looks, fires, proposal, link }: {
  f: Facts; looks: LookFact[]; fires: FireFact[]; proposal: ReadonlyMap<string, ProposalFact>; link: (thesisId: string, ticker: string) => ReactNode;
}) {
  const [slice, setSlice] = useState<Slice>("listed");
  const missed = unanswered(looks);
  const again = byTrigger(fires, proposal).filter((t) => t.days > 1);
  const pairs = sameDayPairs(fires);
  const slices: Array<{ value: Slice; label: string }> = [
    { value: "listed", label: `Listed, not answered ${missed.length}` },
    { value: "again", label: `Firing again ${again.length}` },
    { value: "pairs", label: `Two rules, same day ${pairs.length}` },
  ];
  const listed = useShort(missed), fired = useShort(again), paired = useShort(pairs);
  const description = {
    listed: `Stocks a morning run listed and wrote nothing on, with how those runs ended.${f.reads.read < f.reads.morningRuns ? ` The lists came back from ${f.reads.read} of ${f.reads.morningRuns} morning runs, so this is short.` : ""}`,
    again: "Triggers that fired on more than one day. In a row: the longest run of trading days, one after the next.",
    pairs: "Two different rules that fired on one stock the same day, by how often the pair did.",
  }[slice];
  return (
    <Section title="Work that wasn't handled" description={description}
      actions={<ChipTabs options={slices} value={slice} onChange={(v) => v && setSlice(v)} clearable={false} size="sm" />}>
      <div className="space-y-3">
        {slice === "listed" && <>
          <SimpleTable head={["Stock", "Analyst", ["Mornings", "num"], "Last", "Listed for", "How those runs ended"]} empty="Every stock a morning run listed got an answer."
            rows={listed.rows.map((m) => [
              link(m.thesisId, m.ticker), m.analyst, m.mornings, dayLabel(m.last),
              <div key="s" className="min-w-40 whitespace-normal">{m.situations.join(", ") || "—"}</div>,
              <div key="e" className="min-w-40 whitespace-normal text-muted-foreground">{Object.entries(m.ends).map(([end, n]) => `${end} ${n}`).join(" · ")}</div>,
            ])} />
          {listed.more}
        </>}
        {slice === "again" && <>
          <SimpleTable head={["Stock", "Trigger", ["Fires", "num"], ["Days", "num"], ["In a row", "num"], ["Proposals", "num"], ["Filled", "num"], ["Expired", "num"]]} empty="No trigger fired on more than one day."
            rows={fired.rows.map((r) => [
              link(r.thesisId, r.ticker),
              <div key="s" className="min-w-56 whitespace-normal">
                <div>{r.sentence}</div>
                <div className="text-xs text-muted-foreground">{r.level} · {r.onFire}</div>
              </div>,
              r.fires, r.days, r.streak, r.proposals, r.filled, r.expired,
            ])} />
          {fired.more}
        </>}
        {slice === "pairs" && <>
          <SimpleTable head={["One rule", "The other", ["Stock-days", "num"], "Stocks"]} empty="No two rules fired on one stock the same day."
            rows={paired.rows.map((p) => [p.a, p.b, p.stockDays, <div key="t" className="min-w-40 whitespace-normal text-muted-foreground">{p.tickers.join(", ")}</div>])} />
          {paired.more}
        </>}
      </div>
    </Section>
  );
}
