"use client";

/**
 * Health: is the machinery working. Whether runs finish and how near their
 * limits they run, what the tools refused, the listed work no run answered,
 * the triggers that keep firing, and the book against the broker. The rows are
 * lib/performance/facts', the same load as Agent work; every view here is
 * lib/performance/slice over them, so a filter or a group-by click fetches nothing.
 * The page's toolbar holds the filters (analyst, days).
 */
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ChipTabs } from "@/components/ui/chip-tabs";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";
import { SyncHealthPanel } from "@/components/intelligence/sync-health-panel";
import { END_COLORS, RAMP, colorsFor } from "@/components/performance/colors";
import { ChartFilter, Headline, Legend, Loading, Pick, Section, Segments, SimpleTable, StackedBars, Stats, Swatch, dayLabel, useRange, useShort, type Ranges, type Stat } from "@/components/performance/parts";
import { COMPLETED, type RangeDays } from "@/lib/performance/agent-work-terms";
import type { Facts, FireFact, LookFact, ProposalFact, RefusalFact, RunFact } from "@/lib/performance/facts";
import { OTHER, byTrigger, filterMenus, filterRows, groupBy, legendOf, overTime, runStats, sameDayPairs, topKeys, unanswered, type Bucket, type FilterDef, type KeyOf, type Picks } from "@/lib/performance/slice";

const BUCKETS: Array<{ value: Bucket; label: string }> = [{ value: "day", label: "Day" }, { value: "week", label: "Week" }];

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

/** What the runs chart shows: a count, or a day's total of time, steps or tokens. `of` finishes the total above the chart. */
type Shown = "runs" | "time" | "steps" | "tokens";
/** The steps picked in the filter ([] is every step), as numbers: "Step 3" is 3. */
const stepNo = (pick: string) => Number(pick.replace("Step ", ""));
const stepsOf = (picks: Picks) => (picks.step ?? []).map(stepNo);
const SHOWN: Array<{ value: Shown; label: string; of: string; measure?: (rows: RunFact[], steps: number[]) => number; format?: (n: number) => string }> = [
  { value: "runs", label: "Runs", of: "runs" },
  // In minutes, so the chart's scale lands on whole ones.
  { value: "time", label: "Run time", of: "of run time", measure: (rows) => sum(rows.map((r) => r.seconds)) / 60, format: (minutes) => seconds(minutes * 60) },
  { value: "steps", label: "Steps", of: "steps", measure: (rows, steps) => sum(rows.map((r) => (steps.length ? steps.filter((n) => n <= (r.steps ?? 0)).length : r.steps))), format: short },
  { value: "tokens", label: "Tokens", of: "tokens", measure: (rows, steps) => sum(rows.map((r) => (steps.length ? sum(steps.map((n) => r.stepTokens[n - 1] ?? null)) : r.tokens))), format: short },
];
/** A way to group the rows; `by` finishes the picker's "By …". */
interface Dim<T> { id: string; by: string; label: string; of: KeyOf<T>; fixed?: Record<string, string> }
const RUN_DIMS: Dim<RunFact>[] = [
  { id: "end", by: "how it ended", label: "How it ended", of: (r) => r.end, fixed: END_COLORS },
  { id: "type", by: "run type", label: "Run type", of: (r) => r.type },
  { id: "analyst", by: "analyst", label: "Analyst", of: (r) => r.analyst },
];
/** A run's status as the filter reads it: finished well, failed, or not over yet. */
const statusOf = (r: RunFact) => (r.end === COMPLETED ? "Completed" : r.failed ? "Failed" : "Still open");
/** What narrows the runs: every measure counts the same runs, so every measure has these. */
const RUN_FILTERS: FilterDef<RunFact>[] = [
  { id: "type", label: "Run type", of: (r) => r.type },
  { id: "analyst", label: "Analyst", of: (r) => r.analyst },
  { id: "status", label: "Status", of: statusOf, order: ["Completed", "Failed", "Still open"] },
  { id: "action", label: "Action", of: (r) => r.action ?? [], order: ["Buy", "Add", "Trim", "Sell", "Review"] },
];
/** Steps and tokens are also counted by step: which model request, first to last. It narrows the figure, not the runs. */
const STEP_FILTER: FilterDef<RunFact> = { id: "step", label: "Step", of: (r) => Array.from({ length: Math.max(r.steps ?? 0, r.stepTokens.length) }, (_, i) => `Step ${i + 1}`) };
type View = { shown: Shown; dimId: string; bucket: Bucket | null; picks: Picks };

export function HealthTab({ analyst, days, ranges }: { analyst: string | null; days: RangeDays; ranges: Ranges<Facts> }) {
  const [sheet, setSheet] = useState<{ id: string; ticker: string } | null>(null);
  // The chart's settings live here, so a new date range keeps them.
  const [view, setView] = useState<View>({ shown: "runs", dimId: "end", bucket: null, picks: {} });
  const { data, error, retry } = useRange(ranges, days);

  return (
    <div className="space-y-6">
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

  const stats: Stat[] = [
    { label: "Runs", value: String(st.runs), note: `${runs.filter((r) => r.date === f.range.until).length} today` },
    { label: "Completed", value: st.completedPct == null ? "—" : `${st.completedPct}%`, note: `${st.failed} failed`, hint: st.open ? `${st.open} still open.` : undefined },
    { label: "Run time", value: seconds(st.typicalSeconds), note: "typical", hint: `What half the runs came in under. 95 in 100 came in under ${seconds(st.slowSeconds)}.` },
    { label: "Refusals", value: String(refusals.length), note: `${never} never landed`, hint: `A tool that said no to a call, or threw. ${never} never went through later${thrown ? `; ${thrown} were tool errors` : ""}.` },
    { label: "Not answered", value: String(sum(missed.map((m) => m.mornings))), note: `on ${missed.length} stocks`, hint: "Mornings a run listed a stock and wrote nothing on it." },
    { label: "Firing again", value: String(again.length), note: `of ${fired.length} triggers`, hint: "Triggers that fired on more than one day, of all that fired." },
  ];

  return (
    <div className="space-y-6">
      <Stats stats={stats} />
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
  // The filter narrows the runs once, here: the chart, its total and the table under it all read `rows`.
  const rows = filterRows(runs, RUN_FILTERS, view.picks);
  const byStep = shown.value === "steps" || shown.value === "tokens";
  const steps = byStep ? stepsOf(view.picks) : [];
  const menus = [
    ...filterMenus(runs, RUN_FILTERS, view.picks),
    ...(byStep ? filterMenus(runs, [STEP_FILTER], view.picks).map((m) => ({ ...m, options: [...m.options].sort((a, b) => stepNo(a) - stepNo(b)) })) : []),
  ];
  const measure = shown.measure ? (rs: RunFact[]) => (shown.measure as NonNullable<typeof shown.measure>)(rs, steps) : undefined;
  // The named groups and their colours come from every analyst's runs, so the filter never renames or repaints them.
  const keep = dim.fixed ? Object.keys(dim.fixed) : topKeys(all, dim.of, RAMP.length);
  const colors = colorsFor(keep, dim.fixed);
  const series = overTime(rows, dim.of, { by: bucket, since: f.range.since, until: f.range.until, keep, measure });
  const figure = (n: number) => (shown.format ? shown.format(n) : String(n));
  const filtered = menus.some((m) => view.picks[m.id]?.length);

  return (
    <Section
      title={<Segments label="What to show" items={SHOWN} value={shown.value} onChange={(v) => setView({ ...view, shown: v })} />}
      hint="Run time, steps and tokens are each bar's total. In the table, typical is what half the runs came in under, and slow is what 95 in 100 did."
      actions={<>
        <Pick label="Group by" items={RUN_DIMS.map((d) => ({ value: d.id, label: `By ${d.by}` }))} value={dim.id} onChange={(v) => setView({ ...view, dimId: v })} />
        <Segments label="One bar is" items={BUCKETS} value={bucket} onChange={(v) => setView({ ...view, bucket: v })} />
        <ChartFilter menus={menus} picks={view.picks} onChange={(picks) => setView({ ...view, picks })} />
      </>}>
      <div className="space-y-5">
        <Headline value={figure(measure ? measure(rows) : rows.length)} of={`${shown.of} in ${f.range.days} days`}
          legend={<Legend items={legendOf(rows, dim.of, series.keys, measure).map((g) => ({ label: g.key, color: colors[g.key] ?? colors[OTHER], value: figure(g.total) }))} />} />
        <StackedBars series={rows.length ? series : { keys: [], data: [] }} colors={colors} by={bucket} format={shown.format} empty={filtered ? "No runs match the filter." : "No runs in this range."} />
        {rows.length > 0 && (
          <SimpleTable empty="No runs in this range."
            head={[dim.label, ["Runs", "num"], ["Completed", "num"], ["Failed", "num"], ["Typical time", "num"], ["Slow", "num"], ["Steps a run", "num"], ["Used every step", "num"], ["Tokens a run", "num"]]}
            rows={groupBy(rows, dim.of).map((g) => {
              const s = runStats(g.rows);
              const limits = [...new Set(g.rows.map((r) => r.stepLimit).filter((x) => x != null))];
              return [
                <Swatch key="k" color={colors[g.key] ?? colors[OTHER]}>{g.key}</Swatch>,
                s.runs, s.completedPct == null ? "—" : `${s.completedPct}%`, s.failed, seconds(s.typicalSeconds), seconds(s.slowSeconds),
                s.avgSteps == null ? "—" : limits.length === 1 ? `${s.avgSteps} of ${limits[0]}` : s.avgSteps, s.atStepLimit, short(s.avgTokens),
              ];
            })} />
        )}
      </div>
    </Section>
  );
}

/** Each run that failed: why, its one line, and the run itself. */
function FailedRuns({ runs }: { runs: RunFact[] }) {
  const failed = runs.filter((r) => r.failed).sort((a, b) => b.date.localeCompare(a.date));
  const list = useShort(failed);
  return (
    <Section title="Failed runs" hint="Newest first. A run still open past its time limit reads as timed out.">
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
  { id: "tool", by: "tool", label: "Tool", of: (r) => r.tool, beside: "Mostly because", other: (r) => r.reason },
  { id: "reason", by: "reason", label: "Reason", of: (r) => r.reason, beside: "Mostly from", other: (r) => r.tool },
  { id: "runType", by: "run type", label: "Run type", of: (r) => r.runType || "A run since deleted", beside: "Mostly from", other: (r) => r.tool },
  { id: "analyst", by: "analyst", label: "Analyst", of: (r) => r.analyst, beside: "Mostly from", other: (r) => r.tool },
];

/** What the tools refused or threw on, grouped by what you pick. */
function Refusals({ refusals }: { refusals: RefusalFact[] }) {
  const [dimId, setDimId] = useState("tool");
  const dim = REFUSAL_DIMS.find((d) => d.id === dimId) ?? REFUSAL_DIMS[0];
  const list = useShort(groupBy(refusals, dim.of));
  return (
    <Section title="Refusals and tool errors"
      hint="A tool that said no to a call, or threw. Went through later: the same tool then landed on that stock for that analyst."
      actions={<Pick label="Group by" items={REFUSAL_DIMS.map((d) => ({ value: d.id, label: `By ${d.by}` }))} value={dim.id} onChange={setDimId} />}>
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
  const hint = {
    listed: `Stocks a morning run listed and wrote nothing on, with how those runs ended.${f.reads.read < f.reads.morningRuns ? ` The lists came back from ${f.reads.read} of ${f.reads.morningRuns} morning runs, so this is short.` : ""}`,
    again: "Triggers that fired on more than one day. In a row: the longest run of trading days, one after the next.",
    pairs: "Two different rules that fired on one stock the same day, by how often the pair did.",
  }[slice];
  return (
    <Section title="Work that wasn't handled" hint={hint}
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
