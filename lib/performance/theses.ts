/**
 * The Performance page's Theses tab: the research, one row per thesis written
 * (one research answer). Each row says what the research answered first (Watch
 * or Pass), who asked for it, where its stock stands now (the newest thesis one
 * analyst has on that ticker, in the environment the app is set to), and how
 * the stock did 5, 20 and 60 trading days after against the S&P, graded the
 * way a discovery pick is (`gradePick`, lib/discovery/pick-grades.ts). Loaded
 * once; the date range, the filters and the group-by are ./slice in the
 * browser. Read-only; nothing here reaches an agent.
 *
 * Who asked is read from the run the thesis was written under, never the
 * thesis's own `source` / `sourceKind` (every recent one reads AGENT /
 * WEB_SEARCH, whatever started it). A discovery agent's pick joins its
 * research through the Writer run it was sent to (`DiscoveryPick.writerRunId`).
 *
 * Prices are the evening's stored bars (`DailyPrice`, SPY for the S&P), never
 * a live quote: the quote budget is the trigger check's.
 */
import { prisma } from "@/lib/prisma";
import { thesisOfPositions } from "@/lib/trading/position-thesis";
import { AGENTS } from "@/lib/agent/engine/agents";
import { DISCOVERY_AGENTS } from "@/lib/agent/discovery/agents";
import { gradePick, type DayBar, type PickGrade } from "@/lib/discovery/pick-grades";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { getThesisStatusDisplay } from "@/lib/thesis-status";

// ── What the queries return ──────────────────────────────────────────────

/** The run a thesis was written under. */
export interface RunOf {
  id: string; mode: string; source: string;
  /** The mode of the run that sent it, for a Writer run; null when nothing did. */
  parentMode: string | null;
}
export interface ThesisRow {
  id: string; ticker: string; status: string; retiredReason: string | null; createdAt: Date;
  /** The run's analyst. */
  analystId: string | null;
  run: RunOf;
  /** The status its CREATED Activity line says it was written with (PASSED, WATCHING), when the line carries one. */
  createdAs: string | null;
}
/** A bought position, on the analyst and stock of the thesis its orders name (the one link, lib/trading/position-thesis.ts). */
export interface PositionRow { analystId: string | null; ticker: string; openedAt: Date }
export interface PickRow { agent: string; writerRunId: string | null; createdAt: Date }
export interface ThesesRaw {
  analysts: Array<{ id: string; name: string }>;
  theses: ThesisRow[];
  /** The analysts' positions (open or closed: a buy that filled), in the environment. */
  positions: PositionRow[];
  picks: PickRow[];
}
/** The stored bars: each ticker's, ascending, and the S&P's (SPY). */
export interface Bars { byTicker: ReadonlyMap<string, readonly DayBar[]>; spy: readonly DayBar[] }

// ── The row ──────────────────────────────────────────────────────────────

/** Where a stock stands, for the list's slices and the link's `status`: one word each, whatever the label says. */
export type ThesisState = "watching" | "holding" | "passed" | "stopped" | "sold" | "replaced" | "other";
export const THESIS_STATES: readonly ThesisState[] = ["watching", "holding", "passed", "stopped", "sold", "replaced", "other"];

export function stateOf(status: string, retiredReason: string | null): ThesisState {
  if (status === "WATCHING") return "watching";
  if (status === "HOLDING") return "holding";
  if (status === "PASSED") return "passed";
  if (status !== "RETIRED") return "other";
  if (retiredReason === "SOLD") return "sold";
  if (retiredReason === "DROPPED") return "stopped";
  return retiredReason === "REPLACED" ? "replaced" : "other";
}

export type FirstAnswer = "Watch" | "Pass";

/**
 * What the research answered: the status its CREATED line was written with,
 * else (an older line that carries none) the thesis's own status, a pass or
 * not. `stored` says which.
 */
export function firstAnswerOf(t: Pick<ThesisRow, "createdAs" | "status">): { answer: FirstAnswer; stored: boolean } {
  if (t.createdAs) return { answer: t.createdAs === "PASSED" ? "Pass" : "Watch", stored: true };
  return { answer: t.status === "PASSED" ? "Pass" : "Watch", stored: false };
}

/** A discovery run with no pick behind it: the draft Discovery agent's (its record deleted in #1361; it stored no picks), whose runs wrote theses themselves or sent them to the Writer. */
const DISCOVERY = "Discovery";
const agentName = (id: string) => AGENTS.find((a) => a.id === id)?.name ?? id;

/** Who asked, by the kind of run that wrote the thesis or sent it to the Writer. */
export const ASKED_BY: Readonly<Record<string, string>> = {
  PRINCIPAL_CHAT: "Your chat", MORNING_PLAN: "Morning run", INTRADAY_TACTICAL: "Trigger run", PORTFOLIO_MANAGER: "Portfolio Manager",
  LOOK_BACK: "Look back", DISCOVERY, MANUAL: "You (added)", BUILDER_SEED: "You (added)",
};
export const OTHER_SOURCE = "Other";

/**
 * Who asked for the research, from its run: a discovery pick sent to that run
 * (the agent's name); a Writer run, by the run that sent it, or with none, you
 * (Send to agent) when you started it; any other run by its kind.
 */
export function sourceOf(run: RunOf, pickAgent: string | null): string {
  if (pickAgent) return pickAgent;
  if (run.mode === "THESIS_WRITER") {
    if (run.parentMode) return ASKED_BY[run.parentMode] ?? OTHER_SOURCE;
    return run.source === "USER" ? "You (Send to agent)" : OTHER_SOURCE;
  }
  return ASKED_BY[run.mode] ?? OTHER_SOURCE;
}

/** One research answer. */
export interface ThesisFact {
  thesisId: string; ticker: string; analystId: string | null; analyst: string;
  /** The day (ET) it was written: what the date range and the chart count by. */
  date: string;
  firstAnswer: FirstAnswer;
  /** The answer was read off its CREATED line, not guessed from its status (older lines carry none). */
  answerStored: boolean;
  /** Who asked for it (Your chat, Morning run, a discovery agent's name…). */
  source: string;
  /** The discovery agent that sent it, by name; null when none did. */
  discoveryAgent: string | null;
  /** Where the stock stands now with its analyst: the newest thesis on it, in the app's words, and as one word. */
  statusNow: string; state: ThesisState; newestId: string;
  /** Since it was written, the analyst bought the stock / stopped watching it. */
  bought: boolean; stopped: boolean;
  /** The stock 5, 20 and 60 trading days after, against the S&P. */
  grade: PickGrade;
}

const NO_ANALYST = "No analyst";
const keyOf = (analystId: string | null, ticker: string) => `${analystId ?? ""}|${ticker.toUpperCase()}`;

/** The rows from what the queries return. */
export function buildTheses(raw: ThesesRaw, bars: Bars): ThesisFact[] {
  const name = new Map(raw.analysts.map((a) => [a.id, a.name]));

  const chains = new Map<string, ThesisRow[]>();
  for (const t of [...raw.theses].sort((a, b) => +a.createdAt - +b.createdAt)) {
    const k = keyOf(t.analystId, t.ticker);
    chains.set(k, [...(chains.get(k) ?? []), t]);
  }
  // The first pick sent to a Writer run names the agent that asked for its thesis.
  const pickOf = new Map<string, string>();
  for (const p of [...raw.picks].sort((a, b) => +a.createdAt - +b.createdAt)) {
    if (p.writerRunId && !pickOf.has(p.writerRunId)) pickOf.set(p.writerRunId, agentName(p.agent));
  }
  // Each buy counts on its own thesis's chain.
  const opened = new Map<string, Date[]>();
  for (const p of raw.positions) {
    const k = keyOf(p.analystId, p.ticker);
    opened.set(k, [...(opened.get(k) ?? []), p.openedAt]);
  }

  return raw.theses.map((t) => {
    const k = keyOf(t.analystId, t.ticker);
    const chain = chains.get(k) as ThesisRow[];
    const newest = chain[chain.length - 1];
    const source = sourceOf(t.run, pickOf.get(t.run.id) ?? null);
    const fromDiscovery = pickOf.has(t.run.id) || t.run.mode === "DISCOVERY" || (t.run.mode === "THESIS_WRITER" && t.run.parentMode === "DISCOVERY");
    const { answer, stored } = firstAnswerOf(t);
    const ticker = t.ticker.toUpperCase();
    return {
      thesisId: t.id, ticker, analystId: t.analystId, analyst: name.get(t.analystId ?? "") ?? NO_ANALYST,
      date: etDateOf(t.createdAt), firstAnswer: answer, answerStored: stored,
      source, discoveryAgent: fromDiscovery ? source : null,
      statusNow: getThesisStatusDisplay(newest.status, newest.retiredReason).label, state: stateOf(newest.status, newest.retiredReason), newestId: newest.id,
      bought: (opened.get(k) ?? []).some((at) => at >= t.createdAt),
      stopped: chain.some((x) => x.createdAt >= t.createdAt && x.status === "RETIRED" && x.retiredReason === "DROPPED"),
      grade: gradePick(t.createdAt, bars.byTicker.get(ticker) ?? [], bars.spy),
    };
  });
}

// ── The load ─────────────────────────────────────────────────────────────

const BENCHMARK = "SPY";
/** Calendar days after a thesis's day that hold its 60th session, holidays included. */
const BARS_AFTER_DAYS = 100;

const plusDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The stored bars each thesis's grade reads: its stock's from its day to its 60th session, and SPY's over all of them. */
async function loadBars(theses: ReadonlyArray<{ ticker: string; createdAt: Date }>): Promise<Bars> {
  if (!theses.length) return { byTicker: new Map(), spy: [] };
  const days = theses.map((t) => etDateOf(t.createdAt));
  const oldest = [...days].sort()[0];
  const windows = [...theses.map((t, i) => ({ ticker: t.ticker.toUpperCase(), from: days[i], to: plusDays(days[i], BARS_AFTER_DAYS) })), { ticker: BENCHMARK, from: oldest, to: "9999-12-31" }];
  const rows = await prisma.$queryRawUnsafe<Array<{ ticker: string; date: string; open: number; close: number }>>(
    `SELECT DISTINCT d."ticker", d."date", d."open", d."close"
       FROM unnest($1::text[], $2::text[], $3::text[]) AS w("ticker", "from", "to")
       JOIN "DailyPrice" d ON d."ticker" = w."ticker" AND d."date" >= w."from" AND d."date" <= w."to"
      ORDER BY d."date"`,
    windows.map((w) => w.ticker), windows.map((w) => w.from), windows.map((w) => w.to),
  );
  const byTicker = new Map<string, DayBar[]>();
  for (const r of rows) byTicker.set(r.ticker, [...(byTicker.get(r.ticker) ?? []), { date: r.date, open: Number(r.open), close: Number(r.close) }]);
  return { byTicker, spy: byTicker.get(BENCHMARK) ?? [] };
}

/** The status a CREATED line's field changes say the thesis was written with. */
function createdStatus(fieldChanges: unknown): string | null {
  const status = (fieldChanges as { status?: { to?: unknown } } | null)?.status;
  return typeof status?.to === "string" ? status.to : null;
}

/** Every thesis on the book the app is set to; the date range is counted back from `asOf` in the browser. */
export async function loadTheses(opts: { accountId: string; environment: string; now?: Date }) {
  const { accountId, environment } = opts;
  const [analysts, theses, positions, picks] = await Promise.all([
    prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.thesis.findMany({
      where: { accountId, researchRun: { environment } },
      select: {
        id: true, ticker: true, status: true, retiredReason: true, createdAt: true,
        researchRun: { select: { id: true, mode: true, source: true, agentConfigId: true, parentRun: { select: { mode: true } } } },
        updates: { where: { type: "CREATED" }, select: { fieldChanges: true }, take: 1 },
      },
    }),
    prisma.position.findMany({
      where: { accountId, environment, status: { notIn: ["CANCELLED", "PENDING_APPROVAL"] } },
      select: { id: true, openedAt: true },
    }),
    prisma.discoveryPick.findMany({ where: { accountId, writerRunId: { not: null } }, select: { agent: true, writerRunId: true, createdAt: true } }),
  ]);
  const thesisOf = await thesisOfPositions(positions.map((p) => p.id)).catch(() => new Map<string, string>());
  // Each buy's thesis by id: one a run in the other environment wrote isn't in the list, and its buy still counts.
  const linked = new Map((await prisma.thesis.findMany({ where: { id: { in: [...thesisOf.values()] } }, select: { id: true, ticker: true, researchRun: { select: { agentConfigId: true } } } }).catch(() => [])).map((t) => [t.id, { analystId: t.researchRun.agentConfigId ?? null, ticker: t.ticker }]));
  const rows: ThesisRow[] = theses.map((t) => ({
    id: t.id, ticker: t.ticker, status: String(t.status), retiredReason: t.retiredReason, createdAt: t.createdAt,
    analystId: t.researchRun.agentConfigId ?? null,
    run: { id: t.researchRun.id, mode: t.researchRun.mode, source: t.researchRun.source, parentMode: t.researchRun.parentRun?.mode ?? null },
    createdAs: createdStatus(t.updates[0]?.fieldChanges),
  }));
  // The page is whole without the grades: with no bars, every horizon reads "—".
  const bars = await loadBars(rows).catch((err) => {
    console.error("[performance] stored bars failed:", err);
    return { byTicker: new Map(), spy: [] } as Bars;
  });
  return {
    environment, asOf: etDateOf(opts.now ?? new Date()),
    /** Every discovery agent, for the filter, whether or not it has sent a stock yet. */
    discoveryAgents: DISCOVERY_AGENTS.map((a) => a.name),
    theses: buildTheses({ analysts, theses: rows, positions: positions.flatMap((p) => { const t = linked.get(thesisOf.get(p.id) ?? ""); return t ? [{ ...t, openedAt: p.openedAt }] : []; }), picks }, bars)
      .sort((a, b) => b.date.localeCompare(a.date) || a.ticker.localeCompare(b.ticker)),
  };
}
export type Theses = Awaited<ReturnType<typeof loadTheses>>;
