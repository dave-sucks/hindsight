/**
 * The Portfolio Manager: one run per traded book, Thursday at
 * 10:30 AM ET (its line in lib/agent/engine/schedule.ts). Its record
 * (lib/agent/engine/agents/portfolio-manager.ts) holds its job, the blocks it
 * is given and its tools; the agent engine builds its request from it, and
 * the run keeps which part is which. It asks get_stocks for the stocks it
 * weighs. It has no analyst: each
 * write acts for the stock's own analyst (lib/agent/analyst-scope.ts), and
 * every trade goes through the approval switch like any run's. Its last
 * reply is its write-up, kept on the run as a RunEvent, which the account
 * agents' next runs read (get_writeups, lib/agent/writeups.ts).
 */
import type { ToolSet } from "ai";
import type { RunnableRecord, SubjectKind } from "@/lib/agent/engine/types";
import { runModeOf } from "@/lib/runs/agent-runs";
import { createResearchTools } from "@/lib/agent/tools";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import type { TokenUsage } from "@/lib/agent/token-usage";
import type { RunStep } from "@/lib/agent/run-thread";
import { PORTFOLIO_MANAGER } from "@/lib/agent/engine/agents/portfolio-manager";
import { runAgent, type AgentToRun, type RunAgentArgs } from "@/lib/agent/engine/run";

export const MANAGER_RUN_MODE = "PORTFOLIO_MANAGER";
/** The RunEvent that keeps a run's write-up. */

export interface ManagerBook {
  accountId: string;
  environment: "PAPER" | "LIVE";
  userId: string;
}

/** The stocks the account holds and watches in this book (`accountStocks`, the one read of the whole book): the run's coverage, as an analyst's run has its own. */
export async function accountCoverage(book: Pick<ManagerBook, "accountId" | "environment">): Promise<{ positionTickers: string[]; watchlist: string[] }> {
  const { accountStocks } = await import("@/lib/agent/account-stocks");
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
 * subject, the account, whose up-front calls the engine makes (lib/agent/engine/calls.ts),
 * and the tools made for the run, under its limits. `tools` lets a dry run swap the
 * writes for ones that save nothing. Any run across the whole account takes the
 * same (accountAgentRun), under its own `mode`: its tools know the run by its
 * mode and act as an account run by its subject.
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

/**
 * Another agent across the whole account (the look back, the desk review) as the runner runs it on its own, one saved
 * run per book: its tools made as the Portfolio Manager's, under its own run mode, so a note it writes is not an
 * analyst's review and its reads have the account runs' budgets (lib/agent/portfolio-manager/limits.ts).
 */
export function accountAgentRun(record: RunnableRecord): AgentToRun {
  const mode = runModeOf(record.id);
  return { record, mode, args: async (book, runId) => ({ ...(await managerArgs(book, runId, { mode, record })), source: record.id.replace(/_/g, "-") }) };
}

/** The Portfolio Manager as the runner runs it on its own, one saved run per book (runAgentAsRun). */
export const PORTFOLIO_MANAGER_RUN: AgentToRun = {
  record: PORTFOLIO_MANAGER,
  mode: MANAGER_RUN_MODE,
  args: (book, runId) => managerArgs(book, runId),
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
