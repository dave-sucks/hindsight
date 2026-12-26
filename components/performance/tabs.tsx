"use client";

/**
 * The /performance tabs: the single figures at the top, then one chart for
 * each thing worth following. A new question about rows already here is a way
 * to group or a filter on its chart, never another chart.
 */
import Link from "next/link";
import { SyncHealthPanel } from "@/components/intelligence/sync-health-panel";
import { ChartCard, NO_GROUPING, StockLink, cutTo, type ChartOf, type List, type PageCut } from "@/components/performance/ChartCard";
import { Gauge, type Fact, type Measure } from "@/components/performance/charts";
import { ACTION_COLORS, BAND_COLORS, DECISION_COLORS, END_COLORS, PROPOSAL_COLORS, THESIS_STATUS_COLORS } from "@/components/performance/colors";
import { Hint, dayLabel, pctOf, signed, toneOf } from "@/components/performance/parts";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatSignedCurrency } from "@/lib/format";
import type { Health, Trades, Work } from "@/lib/performance/facts";
import { AFTER_DAYS, RESULT_BANDS, averageAfter, bandOf, nums, runStats, sum, tradeStats, type FilterDef } from "@/lib/performance/slice";

type Trade = Trades["trades"][number];
type Decision = Work["decisions"][number];
type Proposal = Work["proposals"][number];
type Fire = Work["fires"][number];
type Thesis = Work["research"][number];
type Run = Health["runs"][number];
type Refusal = Health["refusals"][number];

// ── Figures ──────────────────────────────────────────────────────────────

const plain = (n: number) => n.toLocaleString("en-US");
const dollars = (n: number) => (n === 0 ? "$0" : formatSignedCurrency(n).replace(/\.\d\d$/, ""));
const short = (n: number | null) => (n == null ? "—" : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(Math.round(n)));
/** A length of time as a person reads it: 34s, 2.8m, 1.4h. */
const seconds = (s: number | null) => (s == null ? "—" : s < 60 ? `${Math.round(s)}s` : s < 3600 ? `${(s / 60).toFixed(1).replace(".0", "")}m` : `${(s / 3600).toFixed(1)}h`);
const day = (row: Fact) => <span key="d" className="tabular-nums">{dayLabel(row.date)}</span>;
const stock = (row: { ticker: string | null; thesisId: string | null }) => <StockLink key="s" ticker={row.ticker} thesisId={row.thesisId} />;
const wide = (text: string, note?: string | null) => (
  <div key="w" className="min-w-40 whitespace-normal">
    <div>{text}</div>
    {note && <div className="text-xs text-muted-foreground">{note}</div>}
  </div>
);

/** A single figure; one that is a share of something is drawn as a gauge too. */
interface Metric { label: string; value: string; note?: string; tone?: "positive" | "negative"; hint?: string; gauge?: number | null }
const TONE = { positive: "text-positive", negative: "text-negative" } as const;

function Metrics({ items }: { items: Metric[] }) {
  return (
    <div className={`grid grid-cols-2 gap-4 ${items.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-5"}`}>
      {items.map((s) => (
        <Card key={s.label}>
          <CardContent>
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">{s.label}{s.hint && <Hint text={s.hint} />}</p>
              <div className="flex flex-wrap items-end justify-between gap-x-2">
                <p className={`text-2xl font-semibold tabular-nums ${s.tone ? TONE[s.tone] : ""}`}>{s.value}</p>
                {s.gauge != null && <div className="-my-2"><Gauge share={s.gauge} /></div>}
              </div>
              {s.note && <p className="text-xs tabular-nums text-muted-foreground">{s.note}</p>}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
const today = (rows: readonly Fact[], asOf: string) => `${rows.filter((r) => r.date === asOf).length} today`;

// ── What charts measure and group by ─────────────────────────────────────

const count = <T,>(label: string): Measure<T> => ({ label, of: (rows) => rows.length, format: plain });
const VS_SP: Measure<Decision | Proposal> = { label: "Vs the S&P", of: (rows) => averageAfter(rows, 20), format: pctOf, signed: true, after: true };
const VS_HINT = "The average stock's gain or loss since that day, less the S&P's over the same days. Scored counts those at least 5 trading days old. A line stops where fewer than 10 have got that far.";

const analyst: FilterDef<{ analyst: string }> = { id: "analyst", label: "Analyst", of: (r) => r.analyst };
const playbook: FilterDef<{ playbook: string }> = { id: "playbook", label: "Playbook", of: (r) => (r.playbook === "none" ? "None" : r.playbook) };
const sector: FilterDef<{ sector: string }> = { id: "sector", label: "Sector", of: (r) => r.sector };
const action: FilterDef<{ action: string }> = { id: "action", label: "Action", of: (r) => r.action, fixed: ACTION_COLORS };
const decision: FilterDef<Decision> = { id: "decision", label: "Decision", of: (r) => r.decision, fixed: DECISION_COLORS };
const decidedBy: FilterDef<Decision> = { id: "by", label: "Who decided", of: (r) => r.by };
const proposalEnd: FilterDef<Proposal> = { id: "end", label: "How it ended", of: (r) => r.end, fixed: PROPOSAL_COLORS };
const tradeEnd: FilterDef<Trade> = { id: "endedBy", label: "How it ended", of: (r) => r.endedBy };
const runType: FilterDef<Run> = { id: "type", label: "Run type", of: (r) => r.type };
const runEnd: FilterDef<Run> = { id: "end", label: "How it ended", of: (r) => r.end, fixed: END_COLORS };

// ── Trading ──────────────────────────────────────────────────────────────

const TRADE_LIST: List<Trade> = {
  head: ["Stock", "Closed", "How it ended", ["Result", "num"], ["Realized", "num"]],
  cells: (t) => [stock(t), day(t), t.endedBy, signed(t.gainPct == null ? null : t.gainPct / 100), t.realizedPnl == null ? "—" : formatSignedCurrency(t.realizedPnl)],
};
const PNL: ChartOf<Trade> = {
  title: "Realized P&L", hint: "What closed trades made, trims included, on the day each trade closed.",
  measure: { label: "Realized P&L", of: (rows) => sum(nums(rows.map((t) => t.realizedPnl))), format: dollars, signed: true }, types: ["running", "time", "groups"],
  dims: [{ id: NO_GROUPING, label: "No grouping", of: () => "All trades" }, tradeEnd, analyst, playbook, sector], filters: [tradeEnd, playbook, sector], list: TRADE_LIST,
};
const RESULTS: ChartOf<Trade> = {
  title: "Trades by result", hint: "How many trades closed in each band, by the gain or loss on what we paid.",
  measure: count("Trades"), types: ["groups"],
  dims: [{ id: "band", label: "Result", of: (t) => bandOf(t.gainPct) ?? [], fixed: BAND_COLORS, order: RESULT_BANDS.map((b) => b.label) }], filters: [tradeEnd, playbook, sector], list: TRADE_LIST,
};

export function TradingTab({ data, page }: { data: Trades; page: PageCut }) {
  const s = tradeStats(cutTo(data.trades, page));
  return (
    <div className="space-y-6">
      <Metrics items={[
        { label: "Realized P&L", value: s.trades ? formatSignedCurrency(s.realizedPnl) : "—", tone: toneOf(s.realizedPnl), note: `${s.trades} trades`, hint: "What the closed trades made. Open positions are not in it." },
        { label: "Win rate", value: s.trades ? `${s.winRatePct}%` : "—", gauge: s.trades ? s.winRatePct : null, note: `${s.wins} won, ${s.losses} lost` },
        { label: "Average win", value: s.avgWinPct == null ? "—" : pctOf(s.avgWinPct / 100), note: `${s.wins} trades` },
        { label: "Average loss", value: s.avgLossPct == null ? "—" : pctOf(s.avgLossPct / 100), note: `${s.losses} trades` },
      ]} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ChartCard chart={PNL} all={data.trades} page={page} />
        <ChartCard chart={RESULTS} all={data.trades} page={page} />
      </div>
    </div>
  );
}

// ── Agent work ───────────────────────────────────────────────────────────

const later = (r: Decision | Proposal) => signed(r.after[AFTER_DAYS.indexOf(20)]);
const DECISIONS: ChartOf<Decision> = {
  title: "Decisions", hint: "What was decided on a stock. The same decision on the next days counts once, on its first day.",
  measure: count("Decisions"), types: ["time", "pie", "groups"], dims: [decision, decidedBy, analyst], filters: [decision, decidedBy, playbook],
  list: { head: ["Stock", "Decision", "Who decided", "Analyst", "Date"], cells: (r) => [stock(r), r.decision, r.by, r.analyst, day(r)] },
};
const DECISIONS_AFTER: ChartOf<Decision> = {
  title: "Decisions vs the S&P", hint: `${VS_HINT} After a buy or a hold, up is good; after a sell or a pass, down is.`,
  measure: VS_SP, types: ["after", "groups"], dims: [decision, decidedBy, analyst, playbook, sector], filters: [decision, decidedBy, playbook, sector],
  list: { head: ["Stock", "Decision", "Who decided", "Date", ["20 days later", "num"]], cells: (r) => [stock(r), r.decision, r.by, day(r), later(r)] },
};
const PROPOSALS: ChartOf<Proposal> = {
  title: "Proposals", hint: "Trades put in front of you.",
  measure: count("Proposals"), types: ["pie", "time", "groups"], dims: [proposalEnd, action, analyst], filters: [action, proposalEnd, playbook],
  list: { head: ["Stock", "Action", "How it ended", "Analyst", "Date"], cells: (r) => [stock(r), r.action, r.end, r.analyst, day(r)] },
};
const PROPOSALS_AFTER: ChartOf<Proposal> = {
  title: "Proposals vs the S&P", hint: `${VS_HINT} The same proposal made again is scored once. After a buy, up is good; after a sell, down is.`,
  measure: VS_SP, types: ["after", "groups"], dims: [action, proposalEnd, analyst, playbook, sector], filters: [action, proposalEnd, playbook, sector],
  list: { head: ["Stock", "Action", "How it ended", "Date", ["20 days later", "num"]], cells: (r) => [stock(r), r.action, r.end, day(r), later(r)] },
};
const FIRES: ChartOf<Fire> = {
  title: "Trigger fires", hint: "Each time a trigger became true on a stock.",
  measure: count("Fires"), types: ["time", "pie", "groups"], dims: [action, { id: "measure", label: "What it measures", of: (f) => f.measure }, analyst], filters: [action, playbook],
  list: { head: ["Stock", "Trigger", "Date"], cells: (f) => [stock(f), wide(f.sentence), day(f)] },
};
const status: FilterDef<Thesis> = { id: "status", label: "Status now", of: (t) => t.statusNow, fixed: THESIS_STATUS_COLORS };
const source: FilterDef<Thesis> = { id: "source", label: "Source", of: (t) => t.source };
const RESEARCH: ChartOf<Thesis> = {
  title: "Research", hint: "Each thesis written, by where its stock stands with its analyst today.",
  measure: count("Theses"), types: ["groups", "pie", "time"], dims: [status, source, analyst, sector], filters: [status, source, sector],
  list: { head: ["Stock", "First answer", "Status now", "Source", "Date"], cells: (t) => [stock(t), t.firstAnswer, t.statusNow, t.source, day(t)] },
};

export function AgentWorkTab({ data, page }: { data: Work; page: PageCut }) {
  const decisions = cutTo(data.decisions, page), proposals = cutTo(data.proposals, page), fires = cutTo(data.fires, page);
  const filled = proposals.filter((p) => p.end === "Filled").length;
  const rate = proposals.length ? Math.round((100 * filled) / proposals.length) : null;
  const buys = averageAfter(decisions.filter((r) => r.decision === "Buy"), 20);
  // Only what is old enough to have a result is on a chart against the S&P.
  const scored = <T extends Decision | Proposal>(rows: T[]) => rows.filter((r) => r.after[0] != null);
  return (
    <div className="space-y-6">
      <Metrics items={[
        { label: "Decisions", value: plain(decisions.length), note: today(decisions, data.asOf) },
        { label: "Trigger fires", value: plain(fires.length), note: today(fires, data.asOf) },
        { label: "Proposals", value: plain(proposals.length), note: today(proposals, data.asOf) },
        { label: "Proposals filled", value: rate == null ? "—" : `${rate}%`, gauge: rate, note: `${filled} of ${proposals.length}` },
        { label: "Buys vs the S&P", value: buys == null ? "—" : pctOf(buys), tone: toneOf(buys == null ? null : 100 * buys), note: "20 trading days later", hint: "The average stock 20 trading days after a buy was decided, less the S&P over the same days." },
      ]} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ChartCard chart={DECISIONS} all={data.decisions} page={page} />
        <ChartCard chart={DECISIONS_AFTER} all={scored(data.decisions)} page={page} />
        <ChartCard chart={PROPOSALS} all={data.proposals} page={page} />
        <ChartCard chart={PROPOSALS_AFTER} all={scored(data.proposals)} page={page} />
        <ChartCard chart={FIRES} all={data.fires} page={page} />
        <ChartCard chart={RESEARCH} all={data.research} page={page} />
      </div>
    </div>
  );
}

// ── Health ───────────────────────────────────────────────────────────────

const RUN_LIST: List<Run> = {
  head: ["Run", "Analyst", "How it ended", "Date", ["Time", "num"], ["Tokens", "num"]],
  cells: (r) => [<Button key="r" variant="link" size="xs" nativeButton={false} render={<Link href={`/runs/${r.id}`} prefetch={false} />}>{r.type}</Button>, r.analyst, wide(r.end, r.note), day(r), seconds(r.seconds), short(r.tokens)],
};
const RUNS: ChartOf<Run> = {
  title: "Runs", hint: "Every agent run but a chat.", measure: count("Runs"), types: ["time", "pie", "groups"],
  dims: [runType, runEnd, analyst], filters: [runType, runEnd], list: RUN_LIST,
};
const TOKENS: ChartOf<Run> = {
  title: "Tokens", hint: "What the runs read and wrote.", measure: { label: "Tokens", of: (rows) => sum(nums(rows.map((r) => r.tokens))), format: short }, types: ["time", "pie", "groups"],
  dims: [runType, analyst], filters: [runType], list: RUN_LIST,
};
const REFUSALS: ChartOf<Refusal> = {
  title: "Refusals", hint: "Calls a tool said no to, or failed on.", measure: count("Refusals"), types: ["groups", "time", "pie"],
  dims: [{ id: "tool", label: "Tool", of: (r) => r.tool }, { id: "reason", label: "Reason", of: (r) => r.reason }, { id: "runType", label: "Run type", of: (r) => r.runType }],
  filters: [{ id: "tool", label: "Tool", of: (r) => r.tool }, { id: "runType", label: "Run type", of: (r) => r.runType }],
  list: { head: ["Tool", "Reason", "Stock", "Run", "Date"], cells: (r) => [r.tool, wide(r.reason), r.ticker ?? "—", <Button key="r" variant="link" size="xs" nativeButton={false} render={<Link href={`/runs/${r.runId}`} prefetch={false} />}>{r.runType}</Button>, day(r)] },
};

export function HealthTab({ data, page }: { data: Health; page: PageCut }) {
  const runs = cutTo(data.runs, page), refusals = cutTo(data.refusals, page), s = runStats(runs);
  return (
    <div className="space-y-6">
      <Metrics items={[
        { label: "Runs", value: plain(s.runs), note: today(runs, data.asOf) },
        { label: "Completed", value: s.completedPct == null ? "—" : `${s.completedPct}%`, gauge: s.completedPct, note: `${s.failed} failed` },
        { label: "Run time", value: seconds(s.typicalSeconds), note: "typical", hint: "Half the runs took this long or less." },
        { label: "Tokens", value: s.avgTokens == null ? "—" : short(s.tokens), note: s.avgTokens == null ? undefined : `${short(s.avgTokens)} a run` },
        { label: "Refusals", value: plain(refusals.length), note: today(refusals, data.asOf) },
      ]} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ChartCard chart={RUNS} all={data.runs} page={page} />
        <ChartCard chart={TOKENS} all={data.runs.filter((r) => r.tokens != null)} page={page} />
        <div className="lg:col-span-2"><ChartCard chart={REFUSALS} all={data.refusals} page={page} /></div>
      </div>
      {/* Whether the book matches Alpaca: its own check and its own load. */}
      <SyncHealthPanel />
    </div>
  );
}
