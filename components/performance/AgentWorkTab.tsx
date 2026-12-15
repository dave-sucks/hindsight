"use client";

/**
 * Agent work: what the agents looked at and what came of it. Three things are
 * counted (a trigger fire, a run looking at a stock, a proposal), each one row
 * from lib/performance/facts; every view here is lib/performance/slice over
 * those rows, so a filter or a group-by click fetches nothing. The page's
 * toolbar holds the filters (analyst, stock, days).
 */
import { useState, type ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ChipTabs } from "@/components/ui/chip-tabs";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";
import { ACTION_COLORS, LOOKED_BY_COLORS, ON_FIRE_COLORS, OUTCOME_COLORS, PROPOSAL_COLORS, RAMP, colorsFor } from "@/components/performance/colors";
import { ChartFilter, Headline, Legend, Loading, Pick, Section, Segments, SimpleTable, StackedBars, Stats, Swatch, useRange, useShort, type Ranges, type Stat } from "@/components/performance/parts";
import { OUTCOMES, OUTCOME_LABEL, type RangeDays } from "@/lib/performance/agent-work-terms";
import type { Facts, FireFact, LookFact, ProposalFact } from "@/lib/performance/facts";
import { OTHER, byStock, byTrigger, filterMenus, filterRows, funnelOf, groupBy, legendOf, overTime, tally, topKeys, type Bucket, type Funnel, type KeyOf, type Picks } from "@/lib/performance/slice";

type Counted = "fires" | "looks" | "proposals";
/** A way to group what is counted; `by` finishes the picker's "By …". */
interface Dim<T> { id: string; by: string; label: string; of: KeyOf<T>; fixed?: Record<string, string> }

const FIRE_DIMS: Dim<FireFact>[] = [
  { id: "action", by: "action", label: "Action", of: (f) => f.action, fixed: ACTION_COLORS },
  { id: "onFire", by: "On fire setting", label: "On fire", of: (f) => f.onFire, fixed: ON_FIRE_COLORS },
  { id: "measure", by: "what it measures", label: "What it measures", of: (f) => f.measure },
  { id: "level", by: "level", label: "Level", of: (f) => f.level },
  { id: "outcome", by: "what came of it", label: "What came of it", of: (f) => OUTCOME_LABEL[f.outcome], fixed: OUTCOME_COLORS },
  { id: "analyst", by: "analyst", label: "Analyst", of: (f) => f.analyst },
];
const LOOK_DIMS: Dim<LookFact>[] = [
  { id: "action", by: "action", label: "Action", of: (l) => l.kind, fixed: ACTION_COLORS },
  { id: "situation", by: "situation", label: "Situation", of: (l) => (l.situations.length ? l.situations : ["a situation since deleted"]) },
  { id: "by", by: "kind of run", label: "Run", of: (l) => l.by, fixed: LOOKED_BY_COLORS },
  { id: "outcome", by: "what came of it", label: "What came of it", of: (l) => OUTCOME_LABEL[l.outcome], fixed: OUTCOME_COLORS },
  { id: "analyst", by: "analyst", label: "Analyst", of: (l) => l.analyst },
];
const PROPOSAL_DIMS: Dim<ProposalFact>[] = [
  { id: "action", by: "action", label: "Action", of: (p) => p.kind, fixed: ACTION_COLORS },
  { id: "end", by: "how it ended", label: "How it ended", of: (p) => p.end, fixed: PROPOSAL_COLORS },
  { id: "from", by: "where it came from", label: "Where it came from", of: (p) => p.from },
  { id: "analyst", by: "analyst", label: "Analyst", of: (p) => p.analyst },
];
const COUNTED: Array<{ value: Counted; label: string }> = [
  { value: "fires", label: "Trigger fires" }, { value: "looks", label: "Stocks looked at" }, { value: "proposals", label: "Proposals" },
];
const BUCKETS: Array<{ value: Bucket; label: string }> = [{ value: "day", label: "Day" }, { value: "week", label: "Week" }];

const share = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : "—");

/** The stocks with anything on them in a range, for the toolbar's stock filter. */
export function stocksIn(f: Facts | undefined, analyst: string | null): string[] {
  if (!f) return [];
  const mine = <T extends { analystId: string | null }>(rows: T[]) => (analyst ? rows.filter((r) => r.analystId === analyst) : rows);
  return [...new Set([...mine(f.fires), ...mine(f.looks), ...mine(f.proposals)].map((r) => r.ticker))].sort();
}

export function AgentWorkTab({ analyst, stock, days, ranges }: { analyst: string | null; stock: string | null; days: RangeDays; ranges: Ranges<Facts> }) {
  const [sheet, setSheet] = useState<{ id: string; ticker: string } | null>(null);
  // The chart's settings live here, so a new date range keeps them.
  const [view, setView] = useState<View>({ counted: "fires", dimId: "action", bucket: null, picks: {} });
  const { data, error, retry } = useRange(ranges, days);

  return (
    <div className="space-y-6">
      {!data ? (
        <Loading error={error} what="agent work numbers" onRetry={retry} />
      ) : (
        <Body f={data} analyst={analyst} stock={stock} view={view} setView={setView} open={(id, ticker) => setSheet({ id, ticker })} />
      )}
      {sheet && <ThesisSheet open onOpenChange={(o) => !o && setSheet(null)} thesis_id={sheet.id} ticker={sheet.ticker} direction={null} />}
    </div>
  );
}

function Body({ f, analyst, stock, view, setView, open }: {
  f: Facts; analyst: string | null; stock: string | null; view: View; setView: (v: View) => void; open: (thesisId: string, ticker: string) => void;
}) {
  const pick = <T extends { analystId: string | null; ticker: string }>(rows: T[]) => rows.filter((r) => (!analyst || r.analystId === analyst) && (!stock || r.ticker === stock));
  // A proposal is a trade put in front of you; an order the broker refused outright never was one.
  const all = { fires: f.fires, looks: f.looks, proposals: f.proposals.filter((p) => p.proposed) };
  const fires = pick(all.fires), looks = pick(all.looks), proposals = pick(all.proposals);
  const proposal = new Map(f.proposals.map((p) => [p.id, p]));
  const today = <T extends { date: string }>(rows: T[]) => `${rows.filter((r) => r.date === f.range.until).length} today`;
  const ended = (end: string) => proposals.filter((p) => p.end === end);
  const link = (thesisId: string, ticker: string) => <Button variant="link" size="sm" onClick={() => open(thesisId, ticker)}>{ticker}</Button>;

  const stats: Stat[] = [
    { label: "Stocks looked at", value: String(looks.length), note: today(looks), hint: `A run considering a stock: one on a morning run's list, or a trigger run's stock. ${new Set(looks.map((l) => l.thesisId)).size} different stocks here.` },
    { label: "Trigger fires", value: String(fires.length), note: today(fires), hint: `A trigger that became true on a stock. On ${new Set(fires.map((x) => x.thesisId)).size} different stocks here.` },
    { label: "Proposals", value: String(proposals.length), note: today(proposals), hint: "Trades put in front of you." },
    { label: "Filled", value: String(ended("Filled").length), note: today(ended("Filled")) },
    { label: "Expired", value: String(ended("Expired").length), note: today(ended("Expired")), hint: "Proposals that ran out of time with no answer." },
  ];

  return (
    <div className="space-y-6">
      {f.reads.read < f.reads.morningRuns && (
        <Alert>
          <AlertTitle>Some morning runs couldn&apos;t be read</AlertTitle>
          <AlertDescription>The stocks a morning run listed came back from {f.reads.read} of {f.reads.morningRuns} morning runs. The saved run may have changed shape; the counts of stocks looked at are short.</AlertDescription>
        </Alert>
      )}
      <Stats stats={stats} />
      <Activity f={f} all={all} rows={{ fires, looks, proposals }} proposal={proposal} view={view} setView={setView} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Section title="From fire to fill" hint="Of the trigger fires here: how many a run took up, how many led to a proposal, and how those ended. A proposal two triggers share counts once.">
          <FunnelBars f={funnelOf(fires, proposal)} />
        </Section>
        <div className="lg:col-span-2">
          <MostActive fires={fires} looks={looks} proposals={proposals} proposal={proposal} link={link} />
        </div>
      </div>
    </div>
  );
}

type Rows = { fires: FireFact[]; looks: LookFact[]; proposals: ProposalFact[] };
/** What the chart counts, what it groups by, its bars (a day each, or a week: the choice for 90 days until one is made), and what is picked in its filters for each count. */
type View = { counted: Counted; dimId: string; bucket: Bucket | null; picks: Partial<Record<Counted, Picks>> };

/** One chart for the three counts, grouped by what you pick, with the same groups as a table under it. */
function Activity({ f, all, rows, proposal, view, setView }: {
  f: Facts; all: Rows; rows: Rows; proposal: ReadonlyMap<string, ProposalFact>; view: View; setView: (v: View) => void;
}) {
  const { counted, dimId } = view;
  const bucket: Bucket = view.bucket ?? (f.range.days === 90 ? "week" : "day");

  const dimsOf = { fires: FIRE_DIMS, looks: LOOK_DIMS, proposals: PROPOSAL_DIMS }[counted] as Array<Dim<FireFact | LookFact | ProposalFact>>;
  const dim = dimsOf.find((d) => d.id === dimId) ?? dimsOf[0];
  // The filters are the ways to group what is counted. They narrow the rows once, here: the chart, its total and the table all read `shown`.
  const picks = view.picks[counted] ?? {};
  const pool: Array<FireFact | LookFact | ProposalFact> = rows[counted];
  const shown = filterRows(pool, dimsOf, picks);
  const menus = filterMenus(pool, dimsOf, picks);
  const filtered = menus.some((m) => picks[m.id]?.length);
  // The named groups and their colours come from the whole range, so a filter never renames or repaints them.
  const keep = dim.fixed ? Object.keys(dim.fixed) : topKeys(all[counted] as typeof shown, dim.of, RAMP.length);
  const colors = colorsFor(keep, dim.fixed);
  const series = overTime(shown, dim.of, { by: bucket, since: f.range.since, until: f.range.until, keep });
  const groups = groupBy(shown, dim.of);
  const noun = COUNTED.find((c) => c.value === counted)?.label.toLowerCase() ?? "";

  const table = (): { head: Array<string | [string, "num"]>; cells: (g: { key: string; rows: typeof shown }) => ReactNode[] } => {
    if (counted === "fires") {
      return {
        head: [["Fires", "num"], ["Looked at", "num"], ["Proposals", "num"], ["Filled", "num"], ["Expired", "num"]],
        cells: (g) => { const x = funnelOf(g.rows as FireFact[], proposal); return [x.fires, x.looked, x.proposals, x.filled, x.expired]; },
      };
    }
    if (counted === "looks") {
      return {
        head: [["Looks", "num"], ...OUTCOMES.map((o) => [OUTCOME_LABEL[o], "num"] as [string, "num"])],
        cells: (g) => { const out = tally(g.rows as LookFact[], (l) => l.outcome); return [g.rows.length, ...OUTCOMES.map((o) => out[o] ?? 0)]; },
      };
    }
    const ends = Object.keys(PROPOSAL_COLORS);
    return {
      head: [["Proposals", "num"], ...ends.map((e) => [e, "num"] as [string, "num"])],
      cells: (g) => { const out = tally(g.rows as ProposalFact[], (p) => p.end); return [g.rows.length, ...ends.map((e) => out[e] ?? 0)]; },
    };
  };
  const t = table();

  return (
    <Section
      title={<Segments label="What to count" items={COUNTED} value={counted} onChange={(v) => setView({ ...view, counted: v })} />}
      hint={dim.id === "situation" ? "A stock in two situations counts in both." : undefined}
      actions={<>
        <Pick label="Group by" items={dimsOf.map((d) => ({ value: d.id, label: `By ${d.by}` }))} value={dim.id} onChange={(v) => setView({ ...view, dimId: v })} />
        <Segments label="One bar is" items={BUCKETS} value={bucket} onChange={(v) => setView({ ...view, bucket: v })} />
        <ChartFilter menus={menus} picks={picks} onChange={(next) => setView({ ...view, picks: { ...view.picks, [counted]: next } })} />
      </>}>
      <div className="space-y-5">
        <Headline value={String(shown.length)} of={`${noun} in ${f.range.days} days`}
          legend={<Legend items={legendOf(shown, dim.of, series.keys).map((g) => ({ label: g.key, color: colors[g.key] ?? colors[OTHER], value: String(g.total) }))} />} />
        <StackedBars series={shown.length ? series : { keys: [], data: [] }} colors={colors} by={bucket} empty={filtered ? `No ${noun} match the filter.` : `No ${noun} in this range.`} />
        {shown.length > 0 && (
          <SimpleTable head={[dim.label, ...t.head]} empty={`No ${noun} in this range.`}
            rows={groups.map((g) => [<Swatch key="k" color={colors[g.key] ?? colors[OTHER]}>{g.key}</Swatch>, ...t.cells(g)])} />
        )}
      </div>
    </Section>
  );
}

/** The steps from a fire to a fill as bars against the fires, and where the proposals that didn't fill stand. */
function FunnelBars({ f }: { f: Funnel }) {
  if (!f.fires) return <p className="py-6 text-center text-sm text-muted-foreground">No trigger fires in this range.</p>;
  const steps: Array<[string, number]> = [["Trigger fires", f.fires], ["Looked at by a run", f.looked], ["Proposals", f.proposals], ["Approved", f.approved], ["Filled", f.filled]];
  const rest: Array<[string, number]> = [["Expired", f.expired], ["Declined", f.declined], ["Withdrawn", f.withdrawn], ["Waiting", f.waiting]];
  return (
    <div className="space-y-5">
      <div className="space-y-4">
        {steps.map(([label, n]) => (
          <div key={label} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-muted-foreground">{label}</span>
              <span className="tabular-nums"><span className="font-medium">{n}</span> <span className="text-xs text-muted-foreground">{share(n, f.fires)}</span></span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${(100 * n) / f.fires}%`, background: "var(--brand-blue)" }} /></div>
          </div>
        ))}
      </div>
      <dl className="grid grid-cols-4 gap-3 border-t pt-4">
        {rest.map(([label, n]) => (
          <div key={label} className="space-y-0.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-sm font-medium tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

type Slice = "stocks" | "triggers";
const SLICES: Array<{ value: Slice; label: string }> = [{ value: "stocks", label: "Stocks" }, { value: "triggers", label: "Triggers" }];

/** The busiest stocks, or the triggers that fired most, for the filters in force. */
function MostActive({ fires, looks, proposals, proposal, link }: {
  fires: FireFact[]; looks: LookFact[]; proposals: ProposalFact[]; proposal: ReadonlyMap<string, ProposalFact>; link: (thesisId: string, ticker: string) => ReactNode;
}) {
  const [slice, setSlice] = useState<Slice>("stocks");
  const stocks = useShort(byStock(fires, looks, proposals));
  const triggers = useShort(byTrigger(fires, proposal));
  return (
    <Section title="Most active"
      hint={slice === "stocks" ? "Each stock's fires, the looks it got and its proposals." : "Each trigger that fired. In a row: its longest run of trading days, one after the next."}
      actions={<ChipTabs options={SLICES} value={slice} onChange={(v) => v && setSlice(v)} clearable={false} size="sm" />}>
      <div className="space-y-3">
        {slice === "stocks" ? <>
          <SimpleTable head={["Stock", "Analyst", ["Fires", "num"], ["Looks", "num"], ["Proposals", "num"], ["Filled", "num"], ["Expired", "num"], ["Waiting", "num"]]} empty="Nothing on any stock in this range."
            rows={stocks.rows.map((s) => [link(s.thesisId, s.ticker), s.analyst, s.fires, s.looks, s.proposals, s.filled, s.expired, s.waiting])} />
          {stocks.more}
        </> : <>
          <SimpleTable head={["Stock", "Trigger", ["Fires", "num"], ["Days", "num"], ["In a row", "num"], ["Proposals", "num"], ["Filled", "num"], ["Expired", "num"]]} empty="No trigger fired in this range."
            rows={triggers.rows.map((r) => [
              link(r.thesisId, r.ticker),
              <div key="s" className="min-w-56 whitespace-normal">
                <div>{r.sentence}</div>
                <div className="text-xs text-muted-foreground">{r.level} · {r.onFire}</div>
              </div>,
              r.fires, r.days, r.streak, r.proposals, r.filled, r.expired,
            ])} />
          {triggers.more}
        </>}
      </div>
    </Section>
  );
}
