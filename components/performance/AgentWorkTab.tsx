"use client";

/**
 * Agent work: what the agents looked at and what came of it. Three things are
 * counted (a trigger fire, a run looking at a stock, a proposal), each one row
 * from lib/performance/facts; every view here is lib/performance/slice over
 * those rows, so a filter or a group-by click fetches nothing.
 */
import { useState, type ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ChipTabs } from "@/components/ui/chip-tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";
import { ACTION_COLORS, LOOKED_BY_COLORS, ON_FIRE_COLORS, OUTCOME_COLORS, PROPOSAL_COLORS, colorsFor } from "@/components/performance/colors";
import { Choose, Loading, Section, SimpleTable, StackedBars, Swatch, Tiles, useRange, type Ranges, type Tile } from "@/components/performance/parts";
import { OUTCOMES, OUTCOME_LABEL, RANGES, type RangeDays } from "@/lib/performance/agent-work-terms";
import type { Facts, FireFact, LookFact, ProposalFact } from "@/lib/performance/facts";
import { byStock, byTrigger, funnelOf, groupBy, overTime, tally, topKeys, type Bucket, type Funnel, type KeyOf } from "@/lib/performance/slice";

type Counted = "fires" | "looks" | "proposals";
interface Dim<T> { id: string; label: string; of: KeyOf<T>; fixed?: Record<string, string> }

const FIRE_DIMS: Dim<FireFact>[] = [
  { id: "action", label: "Action", of: (f) => f.action, fixed: ACTION_COLORS },
  { id: "onFire", label: "On fire", of: (f) => f.onFire, fixed: ON_FIRE_COLORS },
  { id: "measure", label: "What it measures", of: (f) => f.measure },
  { id: "level", label: "Level", of: (f) => f.level },
  { id: "outcome", label: "What came of it", of: (f) => OUTCOME_LABEL[f.outcome], fixed: OUTCOME_COLORS },
  { id: "analyst", label: "Analyst", of: (f) => f.analyst },
];
const LOOK_DIMS: Dim<LookFact>[] = [
  { id: "action", label: "Action", of: (l) => l.kind, fixed: ACTION_COLORS },
  { id: "situation", label: "Situation", of: (l) => (l.situations.length ? l.situations : ["a situation since deleted"]) },
  { id: "by", label: "Run", of: (l) => l.by, fixed: LOOKED_BY_COLORS },
  { id: "outcome", label: "What came of it", of: (l) => OUTCOME_LABEL[l.outcome], fixed: OUTCOME_COLORS },
  { id: "analyst", label: "Analyst", of: (l) => l.analyst },
];
const PROPOSAL_DIMS: Dim<ProposalFact>[] = [
  { id: "action", label: "Action", of: (p) => p.kind, fixed: ACTION_COLORS },
  { id: "end", label: "How it ended", of: (p) => p.end, fixed: PROPOSAL_COLORS },
  { id: "from", label: "Where it came from", of: (p) => p.from },
  { id: "analyst", label: "Analyst", of: (p) => p.analyst },
];
const COUNTED: Array<{ value: Counted; label: string }> = [
  { value: "fires", label: "Trigger fires" }, { value: "looks", label: "Stocks looked at" }, { value: "proposals", label: "Proposals" },
];
const BUCKETS: Array<[Bucket, string]> = [["day", "Day"], ["week", "Week"]];
const ALL_STOCKS = "all";
const SHORT_LIST = 10;

const share = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : "—");

export function AgentWorkTab({ analyst, ranges }: { analyst: string | null; ranges: Ranges<Facts> }) {
  const [days, setDays] = useState<RangeDays>(30);
  const [stock, setStock] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ id: string; ticker: string } | null>(null);
  // The chart's settings live here, so a new date range keeps them.
  const [view, setView] = useState<View>({ counted: "fires", dimId: "action", bucket: null });
  const { data, error, retry } = useRange(ranges, days);

  const mine = <T extends { analystId: string | null }>(rows: T[]) => (analyst ? rows.filter((r) => r.analystId === analyst) : rows);
  const tickers = data ? [...new Set([...mine(data.fires), ...mine(data.looks), ...mine(data.proposals)].map((r) => r.ticker))].sort() : [];
  const chosen = stock && tickers.includes(stock) ? stock : null;
  const stocks = [{ value: ALL_STOCKS, label: "All stocks" }, ...tickers.map((t) => ({ value: t, label: t }))];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">What the agents looked at and what came of it, from saved runs, Activity lines and orders. Nothing here reaches an agent.</p>
        <div className="flex items-center gap-2">
          <Select items={stocks} value={chosen ?? ALL_STOCKS} onValueChange={(v) => setStock(!v || v === ALL_STOCKS ? null : v)}>
            <SelectTrigger size="sm" aria-label="Filter by stock"><SelectValue /></SelectTrigger>
            <SelectContent>{stocks.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
          </Select>
          <Tabs value={String(days)} onValueChange={(v) => setDays(Number(v) as RangeDays)}>
            <TabsList size="sm">{RANGES.map((d) => <TabsTrigger key={d} value={String(d)}>{d}D</TabsTrigger>)}</TabsList>
          </Tabs>
        </div>
      </div>

      {!data ? (
        <Loading error={error} what="agent work numbers" onRetry={retry} />
      ) : (
        <Body f={data} analyst={analyst} stock={chosen} view={view} setView={setView} open={(id, ticker) => setSheet({ id, ticker })} />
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
  const today = <T extends { date: string }>(rows: T[]) => rows.filter((r) => r.date === f.range.until).length;
  const ended = (end: string) => proposals.filter((p) => p.end === end);
  const link = (thesisId: string, ticker: string) => <Button variant="link" size="sm" onClick={() => open(thesisId, ticker)}>{ticker}</Button>;

  const tiles: Tile[] = [
    { label: "Stocks looked at", value: String(looks.length), sub: `${today(looks)} today · ${new Set(looks.map((l) => l.thesisId)).size} stocks` },
    { label: "Trigger fires", value: String(fires.length), sub: `${today(fires)} today · ${new Set(fires.map((x) => x.thesisId)).size} stocks` },
    { label: "Proposals", value: String(proposals.length), sub: `${today(proposals)} today` },
    { label: "Filled", value: String(ended("Filled").length), sub: `${today(ended("Filled"))} today` },
    { label: "Expired unanswered", value: String(ended("Expired").length), sub: `${today(ended("Expired"))} today` },
  ];

  return (
    <div className="space-y-6">
      {f.reads.read < f.reads.morningRuns && (
        <Alert>
          <AlertTitle>Some morning runs couldn&apos;t be read</AlertTitle>
          <AlertDescription>The stocks a morning run listed came back from {f.reads.read} of {f.reads.morningRuns} morning runs. The saved run may have changed shape; the counts of stocks looked at are short.</AlertDescription>
        </Alert>
      )}
      <Tiles tiles={tiles} />
      <Activity f={f} all={all} rows={{ fires, looks, proposals }} proposal={proposal} view={view} setView={setView} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Section title="From fire to fill" description="Of the trigger fires here: how many a run took up, how many led to a proposal, and how those ended. A proposal two triggers share counts once.">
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
/** What the chart counts, what it groups by, and its bars: a day each, or a week (the choice for 90 days until one is made). */
type View = { counted: Counted; dimId: string; bucket: Bucket | null };

/** One chart for the three counts, grouped by what you pick, with the same groups as a table under it. */
function Activity({ f, all, rows, proposal, view, setView }: {
  f: Facts; all: Rows; rows: Rows; proposal: ReadonlyMap<string, ProposalFact>; view: View; setView: (v: View) => void;
}) {
  const { counted, dimId } = view;
  const bucket: Bucket = view.bucket ?? (f.range.days === 90 ? "week" : "day");

  const dimsOf = { fires: FIRE_DIMS, looks: LOOK_DIMS, proposals: PROPOSAL_DIMS }[counted] as Array<Dim<FireFact | LookFact | ProposalFact>>;
  const dim = dimsOf.find((d) => d.id === dimId) ?? dimsOf[0];
  const shown: Array<FireFact | LookFact | ProposalFact> = rows[counted];
  // The named groups and their colours come from the whole range, so a filter never renames or repaints them.
  const keep = dim.fixed ? Object.keys(dim.fixed) : topKeys(all[counted] as typeof shown, dim.of);
  const colors = colorsFor(keep, dim.fixed);
  const series = overTime(shown, dim.of, { by: bucket, since: f.range.since, until: f.range.until, keep });
  const groups = groupBy(shown, dim.of);
  const noun = COUNTED.find((c) => c.value === counted)?.label.toLowerCase() ?? "";

  const table = (): { head: Array<string | [string, "num"]>; cells: (g: { key: string; rows: typeof shown }) => ReactNode[] } => {
    if (counted === "fires") {
      return {
        head: [["Fires", "num"], ["Share", "num"], ["Looked at", "num"], ["Proposals", "num"], ["Filled", "num"], ["Expired", "num"]],
        cells: (g) => { const x = funnelOf(g.rows as FireFact[], proposal); return [x.fires, share(x.fires, shown.length), x.looked, x.proposals, x.filled, x.expired]; },
      };
    }
    if (counted === "looks") {
      return {
        head: [["Looks", "num"], ["Share", "num"], ...OUTCOMES.map((o) => [OUTCOME_LABEL[o], "num"] as [string, "num"])],
        cells: (g) => { const out = tally(g.rows as LookFact[], (l) => l.outcome); return [g.rows.length, share(g.rows.length, shown.length), ...OUTCOMES.map((o) => out[o] ?? 0)]; },
      };
    }
    const ends = Object.keys(PROPOSAL_COLORS);
    return {
      head: [["Proposals", "num"], ["Share", "num"], ...ends.map((e) => [e, "num"] as [string, "num"])],
      cells: (g) => { const out = tally(g.rows as ProposalFact[], (p) => p.end); return [g.rows.length, share(g.rows.length, shown.length), ...ends.map((e) => out[e] ?? 0)]; },
    };
  };
  const t = table();

  return (
    <Section title="Activity over time"
      description={dim.id === "situation" ? "A stock in two situations counts in both." : undefined}
      actions={<>
        <Choose label="Count" items={COUNTED} value={counted} onChange={(v) => setView({ ...view, counted: v })} />
        <Choose label="Group by" items={dimsOf.map((d) => ({ value: d.id, label: d.label }))} value={dim.id} onChange={(v) => setView({ ...view, dimId: v })} />
        <Tabs value={bucket} onValueChange={(v) => setView({ ...view, bucket: v as Bucket })}>
          <TabsList size="sm">{BUCKETS.map(([v, label]) => <TabsTrigger key={v} value={v}>{label}</TabsTrigger>)}</TabsList>
        </Tabs>
      </>}>
      <div className="space-y-4">
        <StackedBars series={shown.length ? series : { keys: [], data: [] }} colors={colors} by={bucket} empty={`No ${noun} in this range.`} />
        {shown.length > 0 && (
          <SimpleTable head={[dim.label, ...t.head]} empty={`No ${noun} in this range.`}
            rows={groups.map((g) => [<Swatch key="k" color={colors[g.key] ?? colors.Other}>{g.key}</Swatch>, ...t.cells(g)])} />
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
    <div className="space-y-4">
      <div className="space-y-3">
        {steps.map(([label, n]) => (
          <div key={label} className="space-y-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span>{label}</span>
              <span className="tabular-nums">{n} <span className="text-xs text-muted-foreground">{share(n, f.fires)}</span></span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(100 * n) / f.fires}%` }} /></div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-1 border-t pt-3 text-sm">
        {rest.map(([label, n]) => (
          <div key={label} className="flex items-baseline justify-between gap-3">
            <span className="text-muted-foreground">{label}</span>
            <span className="tabular-nums">{n}</span>
          </div>
        ))}
      </div>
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
  const [whole, setWhole] = useState(false);
  const stocks = byStock(fires, looks, proposals);
  const triggers = byTrigger(fires, proposal);
  const total = slice === "stocks" ? stocks.length : triggers.length;
  const cut = <T,>(rows: T[]) => (whole ? rows : rows.slice(0, SHORT_LIST));
  return (
    <Section title="Most active"
      description={slice === "stocks" ? "Each stock's fires, the looks it got and its proposals." : "Each trigger that fired. In a row: its longest run of trading days, one after the next."}
      actions={<ChipTabs options={SLICES} value={slice} onChange={(v) => v && setSlice(v)} clearable={false} size="sm" />}>
      <div className="space-y-3">
        {slice === "stocks" ? (
          <SimpleTable head={["Stock", "Analyst", ["Fires", "num"], ["Looks", "num"], ["Proposals", "num"], ["Filled", "num"], ["Expired", "num"], ["Waiting", "num"]]} empty="Nothing on any stock in this range."
            rows={cut(stocks).map((s) => [link(s.thesisId, s.ticker), s.analyst, s.fires, s.looks, s.proposals, s.filled, s.expired, s.waiting])} />
        ) : (
          <SimpleTable head={["Stock", "Trigger", ["Fires", "num"], ["Days", "num"], ["In a row", "num"], ["Proposals", "num"], ["Filled", "num"], ["Expired", "num"]]} empty="No trigger fired in this range."
            rows={cut(triggers).map((r) => [
              link(r.thesisId, r.ticker),
              <div key="s" className="min-w-56 whitespace-normal">
                <div>{r.sentence}</div>
                <div className="text-xs text-muted-foreground">{r.level} · {r.onFire}</div>
              </div>,
              r.fires, r.days, r.streak, r.proposals, r.filled, r.expired,
            ])} />
        )}
        {total > SHORT_LIST && (
          <div className="flex justify-center">
            <Button variant="ghost" size="sm" onClick={() => setWhole((w) => !w)}>{whole ? `Show the top ${SHORT_LIST}` : `Show all ${total}`}</Button>
          </div>
        )}
      </div>
    </Section>
  );
}
