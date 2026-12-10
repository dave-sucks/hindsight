/**
 * The Portfolio Manager: one run per traded book, Thursday at
 * 10:30 AM ET (its line in lib/agent/engine/schedule.ts). Its record
 * (lib/agent/engine/agents/portfolio-manager.ts) holds its job, the blocks it
 * is given and its tools; the agent engine builds its request from it, and
 * the run keeps which part is which. It asks get_theses for the stocks it
 * weighs. It has no analyst: each
 * write acts for the stock's own analyst (lib/agent/analyst-scope.ts), and
 * every trade goes through the approval switch like any run's. Its last
 * reply is its write-up, kept on the run as a RunEvent, which the account
 * agents' next runs read (lastWriteups).
 */
import type { ToolSet } from "ai";
import type { SubjectKind } from "@/lib/agent/context/bundles";
import { prisma } from "@/lib/prisma";
import { createResearchTools } from "@/lib/agent/tools";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import type { TokenUsage } from "@/lib/agent/token-usage";
import type { RunStep } from "@/lib/agent/run-thread";
import { PORTFOLIO_MANAGER } from "@/lib/agent/engine/agents/portfolio-manager";
import { runAgent, type AgentRun, type AgentToRun, type RunAgentArgs } from "@/lib/agent/engine/run";

export const MANAGER_RUN_MODE = "PORTFOLIO_MANAGER";
/** The RunEvent that keeps a run's write-up. */
export const WRITEUP_EVENT = "portfolio_writeup";

export interface ManagerBook {
  accountId: string;
  environment: "PAPER" | "LIVE";
  userId: string;
}

const day = (d: Date) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/New_York" });

/**
 * The account agents' last write-ups in this book (docs/plans/TOOLS.md §4):
 * the newest write-up each agent that keeps one (the Portfolio Manager, the
 * look back) wrote by `now`, one each, newest first, each under its agent's
 * name with the day it was written. One read for every agent that reads it,
 * so the Portfolio Manager reads the look back's and the look back its own
 * and the Portfolio Manager's. "None written yet" before the first.
 */
export async function lastWriteups(book: Pick<ManagerBook, "accountId" | "environment">, now: Date = new Date()): Promise<string> {
  const where = { type: WRITEUP_EVENT, createdAt: { lte: now }, run: { accountId: book.accountId, environment: book.environment } };
  // Which write-up is each agent's newest: the dates and modes first, then only those texts.
  const all = await prisma.runEvent
    .findMany({ where, orderBy: { createdAt: "desc" }, select: { id: true, run: { select: { mode: true } } } })
    .catch(() => [] as Array<{ id: string; run: { mode: string } }>);
  const newest = new Map<string, string>();
  for (const e of all) if (!newest.has(e.run.mode)) newest.set(e.run.mode, e.id);
  const kept = newest.size
    ? await prisma.runEvent
        .findMany({ where: { id: { in: [...newest.values()] } }, orderBy: { createdAt: "desc" }, select: { message: true, createdAt: true, run: { select: { mode: true } } } })
        .catch(() => [] as Array<{ message: string | null; createdAt: Date; run: { mode: string } }>)
    : [];
  const written = kept.filter((e) => e.message);
  if (!written.length) return "## The account agents' last write-ups\nNone written yet.";
  const { runWriter } = await import("@/lib/thesis/writers");
  return written
    .map((e) => {
      const who = runWriter(e.run.mode) ?? e.run.mode;
      return `## ${who.charAt(0).toUpperCase()}${who.slice(1)}'s last write-up\nWritten ${day(e.createdAt)}:\n\n${e.message}`;
    })
    .join("\n\n");
}

/**
 * The write-up the Portfolio Manager wrote on the run's own day (Eastern), or null: the evening digest reads it
 * only on the day it was written. An older one the owner has read, so it is not sent (expert review F1-33).
 */
export async function todaysWriteup(book: Pick<ManagerBook, "accountId" | "environment">, now: Date = new Date()): Promise<string | null> {
  const last = await prisma.runEvent
    .findFirst({
      where: { type: WRITEUP_EVENT, createdAt: { lte: now }, run: { accountId: book.accountId, environment: book.environment, mode: MANAGER_RUN_MODE } },
      orderBy: { createdAt: "desc" },
      select: { message: true, createdAt: true },
    })
    .catch(() => null);
  // The same calendar day in New York, year included.
  const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  return last?.message && ymd(last.createdAt) === ymd(now) ? last.message : null;
}

/** The stocks the account holds and watches in this book (`accountStocks`, the one read of the whole book): the run's coverage, as an analyst's run has its own. */
export async function accountCoverage(book: Pick<ManagerBook, "accountId" | "environment">): Promise<{ positionTickers: string[]; watchlist: string[] }> {
  const { accountStocks } = await import("@/lib/agent/context/rows");
  const b = await accountStocks(book).catch(() => null);
  return { positionTickers: b?.held ?? [], watchlist: b?.theses ?? [] };
}

export interface ManagerResult {
  /** Its last reply, or null when the run ended with none. */
  writeup: string | null;
  firstMessage: string;
  messages: unknown[];
  steps: RunStep[];
  toolCalls: Array<{ tool: string; input: unknown }>;
  /** Its tokens, summed and request by request (`usage.steps`). */
  usage: TokenUsage;
  error?: string;
}

/**
 * What its run is given, for the agent runner (lib/agent/engine/run.ts): its
 * subject, the account, whose facts the engine reads (lib/agent/context/),
 * and the tools made for the run, under its limits. `tools` lets a dry run swap the
 * writes for ones that save nothing. Any run across the whole account takes the
 * same (the look back, lib/agent/look-back/run.ts), under its own `mode`: its
 * tools know the run by its mode and act as an account run by its subject.
 */
export async function managerArgs(
  book: ManagerBook,
  runId: string | null,
  opts: { now?: Date; tools?: (real: ToolSet) => ToolSet; mode?: string; record?: { subject: SubjectKind } } = {},
): Promise<Omit<RunAgentArgs, "runId">> {
  const now = opts.now ?? new Date();
  const [alpacaCreds, coverage] = await Promise.all([resolveAlpacaCredentials(book.userId, book.environment), accountCoverage(book)]);
  const toolset = createResearchTools({
    runId: runId ?? "",
    userId: book.userId,
    accountId: book.accountId,
    runMode: opts.mode ?? MANAGER_RUN_MODE,
    // The record's subject: the tools act as an account run by it (limits.ts `isAccountRun`).
    subject: (opts.record ?? PORTFOLIO_MANAGER).subject,
    runEnvironment: book.environment,
    alpacaCreds: alpacaCreds ?? undefined,
    // Its coverage is the whole account's: the filings and earnings reads search every stock we hold and watch (expert review 5.7-8).
    ...coverage,
  }) as ToolSet;
  return {
    input: { now, environment: book.environment },
    subject: { kind: "account", userId: book.userId, accountId: book.accountId, environment: book.environment },
    toolset,
    // A dry run swaps the writes for ones that save nothing.
    ...(opts.tools ? { wrapTools: opts.tools } : {}),
    source: "portfolio-manager",
  };
}

/** An account agent's write-up, its last reply, kept on its run for the account agents' next runs to read (lastWriteups). */
export function keepWriteup(name: string): (runId: string, done: AgentRun) => Promise<void> {
  return async (runId, done) => {
    if (done.text) await prisma.runEvent.create({ data: { runId, type: WRITEUP_EVENT, title: `${name} write-up`, message: done.text } });
  };
}

/** The Portfolio Manager as the runner runs it on its own, one saved run per book (runAgentAsRun). */
export const PORTFOLIO_MANAGER_RUN: AgentToRun = {
  record: PORTFOLIO_MANAGER,
  mode: MANAGER_RUN_MODE,
  args: (book, runId) => managerArgs(book, runId),
  keep: keepWriteup(PORTFOLIO_MANAGER.name),
};

/**
 * The run with no run row of its own (a dry run, the wire test): its record
 * through the agent runner. Saves nothing itself beyond what its tools save.
 * Never throws.
 */
export async function runPortfolioManager(
  book: ManagerBook,
  runId: string | null,
  opts: { now?: Date; tools?: (real: ToolSet) => ToolSet } = {},
): Promise<ManagerResult> {
  const run = await runAgent(PORTFOLIO_MANAGER, { ...(await managerArgs(book, runId, opts)), runId });
  const { request, text, ...rest } = run;
  return {
    ...rest,
    writeup: text,
    firstMessage: request.message,
    ...(run.error || text ? {} : { error: "The run ended without its write-up." }),
  };
}
