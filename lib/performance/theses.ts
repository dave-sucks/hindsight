/**
 * The Performance page's research: one row per thesis written (one research
 * answer). Each says what the research answered first (Watch or Pass), who
 * asked for it, and where its stock stands now (the newest thesis one analyst
 * has on that ticker, in the environment the app is set to). Read-only;
 * nothing here reaches an agent.
 *
 * Who asked is read from the run the thesis was written under, never the
 * thesis's own `source` / `sourceKind` (every recent one reads AGENT /
 * WEB_SEARCH, whatever started it). A discovery agent's pick joins its
 * research through the Writer run it was sent to (`DiscoveryPick.writerRunId`).
 */
import { prisma } from "@/lib/prisma";
import { AGENTS } from "@/lib/agent/engine/agents";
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
export interface PickRow { agent: string; writerRunId: string | null; createdAt: Date }
export interface ThesesRaw {
  analysts: Array<{ id: string; name: string }>;
  theses: ThesisRow[];
  picks: PickRow[];
}

// ── The row ──────────────────────────────────────────────────────────────

export type FirstAnswer = "Watch" | "Pass";

/** What the research answered: the status its CREATED line was written with, else (an older line that carries none) the thesis's own, a pass or not. */
export const firstAnswerOf = (t: Pick<ThesisRow, "createdAs" | "status">): FirstAnswer => ((t.createdAs ?? t.status) === "PASSED" ? "Pass" : "Watch");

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
  id: string; thesisId: string; ticker: string; analystId: string | null; analyst: string;
  /** The day (ET) it was written. */
  date: string;
  firstAnswer: FirstAnswer;
  /** Who asked for it (Your chat, Morning run, a discovery agent's name…). */
  source: string;
  /** Where the stock stands now with its analyst, in the app's words. */
  statusNow: string;
}

const NO_ANALYST = "No analyst";
const keyOf = (analystId: string | null, ticker: string) => `${analystId ?? ""}|${ticker.toUpperCase()}`;

/** The rows from what the queries return. */
export function buildTheses(raw: ThesesRaw): ThesisFact[] {
  const name = new Map(raw.analysts.map((a) => [a.id, a.name]));
  const newest = new Map<string, ThesisRow>();
  for (const t of [...raw.theses].sort((a, b) => +a.createdAt - +b.createdAt)) newest.set(keyOf(t.analystId, t.ticker), t);
  // The first pick sent to a Writer run names the agent that asked for its thesis.
  const pickOf = new Map<string, string>();
  for (const p of [...raw.picks].sort((a, b) => +a.createdAt - +b.createdAt)) {
    if (p.writerRunId && !pickOf.has(p.writerRunId)) pickOf.set(p.writerRunId, agentName(p.agent));
  }
  return raw.theses.map((t) => {
    const now = newest.get(keyOf(t.analystId, t.ticker)) as ThesisRow;
    return {
      id: t.id, thesisId: t.id, ticker: t.ticker.toUpperCase(), analystId: t.analystId, analyst: name.get(t.analystId ?? "") ?? NO_ANALYST,
      date: etDateOf(t.createdAt), firstAnswer: firstAnswerOf(t), source: sourceOf(t.run, pickOf.get(t.run.id) ?? null),
      statusNow: getThesisStatusDisplay(now.status, now.retiredReason).label,
    };
  });
}

// ── The load ─────────────────────────────────────────────────────────────

/** The status a CREATED line's field changes say the thesis was written with. */
function createdStatus(fieldChanges: unknown): string | null {
  const status = (fieldChanges as { status?: { to?: unknown } } | null)?.status;
  return typeof status?.to === "string" ? status.to : null;
}

/** Every thesis on the book the app is set to. */
export async function loadTheses({ accountId, environment }: { accountId: string; environment: string }): Promise<ThesisFact[]> {
  const [analysts, theses, picks] = await Promise.all([
    prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true } }),
    prisma.thesis.findMany({
      where: { accountId, researchRun: { environment } },
      select: {
        id: true, ticker: true, status: true, retiredReason: true, createdAt: true,
        researchRun: { select: { id: true, mode: true, source: true, agentConfigId: true, parentRun: { select: { mode: true } } } },
        updates: { where: { type: "CREATED" }, select: { fieldChanges: true }, take: 1 },
      },
    }),
    prisma.discoveryPick.findMany({ where: { accountId, writerRunId: { not: null } }, select: { agent: true, writerRunId: true, createdAt: true } }),
  ]);
  return buildTheses({
    analysts, picks,
    theses: theses.map((t) => ({
      id: t.id, ticker: t.ticker, status: String(t.status), retiredReason: t.retiredReason, createdAt: t.createdAt, analystId: t.researchRun.agentConfigId ?? null,
      run: { id: t.researchRun.id, mode: t.researchRun.mode, source: t.researchRun.source, parentMode: t.researchRun.parentRun?.mode ?? null },
      createdAs: createdStatus(t.updates[0]?.fieldChanges),
    })),
  });
}
