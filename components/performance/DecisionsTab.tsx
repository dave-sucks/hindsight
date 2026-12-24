"use client";

/**
 * Decisions: how each kind of decision did. Every decision is one row from
 * lib/performance/decisions (Buy, Add, Trim, Sell, Hold, Keep watching, Pass,
 * Stop watching; who made it; the stock 21 and 42 trading days later against
 * the S&P), loaded once; the date range, the filters and the list's slice are
 * counted in the browser. The page's toolbar holds the analyst and the range.
 */
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ChipTabs } from "@/components/ui/chip-tabs";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";
import { ChartFilter, Loading, Section, SimpleTable, Stats, dayLabel, signed, useShort, type Stat } from "@/components/performance/parts";
import type { TradingRange } from "@/components/performance/TradingTab";
import { DECISION_DAYS, DECISION_WORDS, resultsOf, type DecisionDays, type DecisionResult } from "@/lib/performance/decision-terms";
import type { DecisionFact, Decisions } from "@/lib/performance/decisions";
import { daysBefore, filterMenus, filterRows, groupBy, type FilterDef, type Picks } from "@/lib/performance/slice";

const WORDS = Object.values(DECISION_WORDS);
const ALL = "All";
const FILTERS: Array<FilterDef<DecisionFact>> = [
  { id: "by", label: "Who decided", of: (r) => r.by },
  { id: "analyst", label: "Analyst", of: (r) => r.analyst },
];

export interface DecisionsLoad { data: Decisions | null; error: string | null; retry: () => void }

export function DecisionsTab({ analyst, range, load }: { analyst: string | null; range: TradingRange; load: DecisionsLoad }) {
  const [sheet, setSheet] = useState<{ id: string; ticker: string } | null>(null);
  const { data, error, retry } = load;
  return (
    <div className="space-y-6">
      {!data ? <Loading error={error} what="decisions" onRetry={retry} /> : <Body d={data} analyst={analyst} range={range} open={(id, ticker) => setSheet({ id, ticker })} />}
      {sheet && <ThesisSheet open onOpenChange={(o) => !o && setSheet(null)} thesis_id={sheet.id} ticker={sheet.ticker} direction={null} />}
    </div>
  );
}

const scored = (rows: readonly DecisionFact[], d: DecisionDays) => rows.filter((r) => r.grade.horizons[d].status === "graded").length;

function Body({ d, analyst, range, open }: { d: Decisions; analyst: string | null; range: TradingRange; open: (thesisId: string, ticker: string) => void }) {
  const since = range === "all" ? null : daysBefore(d.asOf, Number(range));
  const rows = d.decisions.filter((r) => (!analyst || r.analystId === analyst) && (!since || r.date >= since));
  const stats: Stat[] = [
    { label: "Decisions", value: String(rows.length), note: `${new Set(rows.map((r) => r.ticker)).size} stocks`, hint: "A stock counts once a day for each analyst. The same decision repeated on later days counts once, from its first day." },
    { label: "Changed something", value: String(rows.filter((r) => r.decision !== DECISION_WORDS.HOLD && r.decision !== DECISION_WORDS.KEEP_WATCHING).length), note: "not Hold or Keep watching" },
    ...DECISION_DAYS.map((n) => ({ label: `Old enough for ${n} days`, value: String(scored(rows, n)), note: "trading days" })),
  ];
  return (
    <div className="space-y-6">
      <Stats stats={stats} />
      <ByDecision rows={rows} />
      <DecisionList rows={rows} open={open} />
    </div>
  );
}

/** "Your chat, 69": who made the most of a group of decisions; the filter splits the rest. */
function mostBy(rows: readonly DecisionFact[]) {
  const [top] = groupBy(rows, (r) => r.by).sort((a, b) => b.rows.length - a.rows.length);
  return `${top.key}, ${top.rows.length}`;
}

/** One length's three cells: the average, the middle, and how many beat the S&P, or why there is no figure yet. */
function resultCells(r: DecisionResult): ReactNode[] {
  if (!r.graded) return ["—", "—", "none yet"];
  if (!r.enough) return ["—", "—", `${r.graded}, too few`];
  return [signed(r.avgExcess), signed(r.middle), `${r.beat} of ${r.graded}`];
}

function ByDecision({ rows }: { rows: DecisionFact[] }) {
  const [picks, setPicks] = useState<Picks>({});
  const shown = filterRows(rows, FILTERS, picks);
  const groups = groupBy(shown, (r) => r.decision).sort((a, b) => WORDS.indexOf(a.key) - WORDS.indexOf(b.key));
  return (
    <Section title="How each decision did" hint="The stock from the next open after the decision, less the S&P the same days, 21 and 42 trading days later. After a Buy, Add, Hold or Keep watching, a plus is the good result; after a Trim, Sell, Pass or Stop watching, a minus is. Middle: half did better and half did worse, so a few big winners don't move it. Beat it: how many did better than the S&P. A trade counts when it was proposed, whether or not you approved it. Mostly by: who made the most of them; the filter shows one at a time."
      actions={<ChartFilter menus={filterMenus(rows, FILTERS, picks)} picks={picks} onChange={setPicks} />}>
      <SimpleTable empty={shown.length < rows.length ? "No decisions match the filter." : "No decisions in this range."}
        head={["Decision", "Mostly by", ["Count", "num"], ["Stocks", "num"], ...DECISION_DAYS.flatMap((n): Array<[string, "num"]> => [[`${n}d average`, "num"], [`${n}d middle`, "num"], [`${n}d beat it`, "num"]])]}
        rows={groups.map((g) => {
          const r = resultsOf(g.rows);
          return [g.key, mostBy(g.rows), g.rows.length, new Set(g.rows.map((x) => x.ticker)).size, ...DECISION_DAYS.flatMap((n) => resultCells(r[n]))];
        })} />
    </Section>
  );
}

/** Every decision, newest first. */
function DecisionList({ rows, open }: { rows: DecisionFact[]; open: (thesisId: string, ticker: string) => void }) {
  const [slice, setSlice] = useState(ALL);
  const count = (w: string) => rows.filter((r) => r.decision === w).length;
  const list = useShort(rows.filter((r) => slice === ALL || r.decision === slice), 15);
  const result = (r: DecisionFact, d: DecisionDays) => { const g = r.grade.horizons[d]; return signed(g.status === "graded" ? g.excess : null); };
  return (
    <Section title="Decisions" hint="Newest first, by the day each was first made. Days: how many days in a row it was looked at and decided the same. 21 and 42 days: the stock against the S&P that many trading days later."
      actions={<ChipTabs options={[{ value: ALL, label: `${ALL} ${rows.length}` }, ...WORDS.map((w) => ({ value: w, label: `${w} ${count(w)}` }))]} value={slice} onChange={(v) => v && setSlice(v)} clearable={false} size="sm" />}>
      <div className="space-y-3">
        <SimpleTable empty="No decisions here in this range."
          head={["Stock", "Decision", "Who decided", "Analyst", "Date", ["Days", "num"], ...DECISION_DAYS.map((n): [string, "num"] => [`${n} days`, "num"])]}
          rows={list.rows.map((r) => [
            r.thesisId ? <Button key="s" variant="link" size="sm" onClick={() => open(r.thesisId as string, r.ticker)}>{r.ticker}</Button> : r.ticker,
            r.decision, r.by, r.analyst, <span key="d" className="tabular-nums">{dayLabel(r.date)}</span>, r.days, ...DECISION_DAYS.map((n) => result(r, n)),
          ])} />
        {list.more}
      </div>
    </Section>
  );
}
