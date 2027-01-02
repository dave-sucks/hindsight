/**
 * The discovery run: one run for every discovery agent (expert review
 * 5.9-12). A discovery agent is a record (lib/agent/engine/agents/), its .md
 * and its schedule line (per "feeds"); this file runs any of them, for one
 * analyst it feeds. The agent runner (runAgentAsRun, lib/agent/engine/run.ts)
 * opens the run, runs it and keeps its books; the scheduler runs it on its
 * line, which writes its kickoff, once for each enabled analyst the owner has
 * it feed, while it is on Trial or On.
 *
 * Its context is its record's up-front calls, read for the analyst: the
 * analyst (with its free slots) and the playbooks it hunts for. Its tools act for the analyst, inside
 * its fence. Its send to research follows the owner's settings
 * (./settings.ts), the same for every discovery agent: on Trial it saves the
 * stock as a pick and sends nothing; On, it sends; either way at most the
 * owner's limit a run, and every pick is saved (DiscoveryPick) to be graded
 * later. When the run ends, the stocks it looked at and didn't send are saved
 * beside them, with its own words on why (./turned-down.ts).
 */
import type { ToolSet } from "ai";
import { prisma } from "@/lib/prisma";
import { inBook } from "@/lib/agent/account-stocks";
import { createResearchTools } from "@/lib/agent/tools";
import { analystScope } from "@/lib/agent/analyst-scope";
import type { AgentRun, AgentToRun, RunAgentArgs, RunFor } from "@/lib/agent/engine/run";
import type { RunnableRecord } from "@/lib/agent/engine/types";
import type { ToolContext } from "@/lib/agent/tool-context";
import { DISCOVERY_AGENTS } from "./agents";
import { discoverySettingFor, type DiscoveryMode } from "./settings";
import { companyNames } from "./company-names";
import { refusedSends, turnedDown } from "./turned-down";

export const DISCOVERY_RUN_MODE = "DISCOVERY";

type Exec = (input: Record<string, unknown>, options: unknown) => Promise<unknown>;

/** One pick, as the run saves it. */
export interface Pick {
  ticker: string;
  brief: string;
  mode: Exclude<DiscoveryMode, "OFF">;
  writerRunId: string | null;
}

/**
 * The run's send to research, under the owner's settings: at most `limit`
 * stocks a run; on Trial each is saved and nothing is sent, On each is sent
 * and saved once the Writer's run is open. A send that is refused is not
 * counted, and is saved as turned down when the run ends. A slot is held before the send starts, so calls
 * made together in one step can't go past the limit; a stock is picked once
 * a run.
 */
export function withDiscoverySends(real: ToolSet, opts: { mode: Exclude<DiscoveryMode, "OFF">; limit: number; save: (pick: Pick) => Promise<void> }): ToolSet {
  const t = real.dispatch_thesis_research as unknown as { execute?: Exec } | undefined;
  if (!t?.execute) return real;
  const send = t.execute;
  const { mode, limit, save } = opts;
  const picked: string[] = [];
  const inFlight = new Set<string>();
  const refuse = (error: string) => ({ ok: false, error, retryable: false, sources: [] });
  const dispatch = {
    ...t,
    execute: async (input: Record<string, unknown>, options: unknown) => {
      const ticker = String(input.ticker ?? "").toUpperCase();
      const brief = String(input.brief ?? "");
      if (picked.includes(ticker) || inFlight.has(ticker)) return refuse(`$${ticker} is already picked this run.`);
      if (picked.length + inFlight.size >= limit)
        return refuse(`You have sent your ${limit} stock${limit === 1 ? "" : "s"} for this run (${[...picked, ...inFlight].join(", ")}). Name the rest in your write-up.`);
      inFlight.add(ticker);
      try {
        if (mode === "TRIAL") {
          await save({ ticker, brief, mode, writerRunId: null });
          picked.push(ticker);
          const text = `Saved $${ticker} as a Trial pick (${picked.length} of ${limit} this run). Nothing was sent to research: this agent is on Trial.`;
          return { ok: true, ui: "tool-ui", summary: text, data: { items: [{ kind: "ticker", ticker, text }] }, sources: [] };
        }
        const out = (await send(input, options)) as { ok?: boolean; summary?: string; data?: { childRunId?: string | null } } | null;
        const writerRunId = out?.ok === true ? (out.data?.childRunId ?? null) : null;
        if (!writerRunId) return out;
        // Sent: it counts, whether or not its record saves.
        picked.push(ticker);
        await save({ ticker, brief, mode, writerRunId }).catch((err) => console.error(`[discovery] pick $${ticker} was sent and couldn't be saved:`, err instanceof Error ? err.message : err));
        return { ...out, summary: `${out!.summary ?? `Sent $${ticker} to the Writer.`} (${picked.length} of ${limit} this run.)` };
      } finally {
        inFlight.delete(ticker);
      }
    },
  };
  return { ...real, dispatch_thesis_research: dispatch } as unknown as ToolSet;
}

/**
 * What a discovery agent's run is given for one analyst: the blocks' reads
 * and its tools, acting for the analyst in the run's book, its send under the
 * owner's settings for this agent. `mode` lets a hand run go on Trial
 * whatever the setting; a past-evening test (./past-evening.ts) also swaps
 * in its stand-in reads and keeps its picks itself.
 */
export async function discoveryArgs(
  record: RunnableRecord,
  target: RunFor,
  runId: string | null,
  opts: { now?: Date; mode?: "TRIAL"; standIns?: (ctx: ToolContext, real: ToolSet) => ToolSet; save?: (pick: Pick) => Promise<void> } = {},
): Promise<Omit<RunAgentArgs, "runId">> {
  if (!target.analystId) throw new Error(`${record.name} works for one analyst, and its run names none.`);
  const ac = await prisma.agentConfig.findFirst({ where: { id: target.analystId, accountId: target.accountId } });
  if (!ac) throw new Error(`Analyst ${target.analystId} is not in this account.`);
  const setting = await discoverySettingFor(target.accountId, record.id);
  const mode = opts.mode ?? setting.mode;
  if (mode === "OFF") throw new Error(`${record.name} is Off (its sheet on the Agents page).`);
  const scope = await analystScope(ac, target.userId, target.environment);
  const ctx = { runId: runId ?? "", userId: target.userId, accountId: target.accountId, runMode: DISCOVERY_RUN_MODE, ...scope };
  // A past-evening test's reads, cut to that evening, in place of the live ones (./past-evening.ts).
  const real = createResearchTools(ctx) as ToolSet;
  const toolset = { ...real, ...(opts.standIns?.({ ...ctx, groupId: (phase: string) => phase } as ToolContext, real) ?? {}) } as ToolSet;
  const save =
    opts.save ??
    (async (p: Pick) => {
      await prisma.discoveryPick.create({ data: { accountId: target.accountId, runId: runId ?? "", agent: record.id, analystId: ac.id, ...p } });
    });
  return {
    input: { now: opts.now ?? new Date(), environment: target.environment },
    subject: { kind: "analyst", userId: target.userId, accountId: target.accountId, environment: target.environment, analystId: ac.id },
    toolset,
    wrapTools: (mine) => withDiscoverySends(mine, { mode, limit: setting.sendsPerRun, save }),
    source: record.id,
  };
}

/**
 * Saves the stocks a finished run looked at and didn't send. A run cut short
 * turned nothing down, and a stock the account already holds or watches was
 * never up for sending. A send that was refused is saved beside them in the
 * refusal's words, however the run ended and whatever we hold. The run's work
 * is done by now: a save that fails is logged, and doesn't fail it.
 */
async function saveTurnedDown(record: RunnableRecord, runId: string, done: AgentRun, target: RunFor, forced?: "TRIAL"): Promise<void> {
  if (!target.analystId) return;
  const analystId = target.analystId;
  try {
    const refused = refusedSends(done);
    const looked = done.error || done.finishReason !== "stop" ? [] : await turnedDown(done, companyNames);
    if (!looked.length && !refused.length) return;
    const ours = await prisma.thesis.findMany({
      where: { accountId: target.accountId, ticker: { in: looked.map((l) => l.ticker) }, status: { in: ["HOLDING", "WATCHING", "PROMOTED"] }, ...inBook(target.environment) },
      select: { ticker: true },
    });
    const covered = new Set(ours.map((t) => t.ticker));
    const mode = forced ?? (await discoverySettingFor(target.accountId, record.id)).mode;
    await prisma.discoveryPick.createMany({
      data: [...looked.filter((l) => !covered.has(l.ticker)), ...refused].map((l) => ({ accountId: target.accountId, runId, agent: record.id, analystId, ticker: l.ticker, mode, brief: l.why, turnedDown: true })),
    });
  } catch (err) {
    console.error(`[discovery] run ${runId}'s turned-down stocks weren't saved:`, err instanceof Error ? err.message : err);
  }
}

/** A discovery agent as the runner runs it on its own: one saved run per analyst it feeds. */
export function discoveryRun(record: RunnableRecord, opts: { mode?: "TRIAL" } = {}): AgentToRun {
  return {
    record,
    mode: DISCOVERY_RUN_MODE,
    args: (target, runId) => discoveryArgs(record, target, runId, opts),
    keep: (runId, done, target) => saveTurnedDown(record, runId, done, target, opts.mode),
  };
}

/** Each discovery agent's run, by its id: what the scheduler registers. */
export const DISCOVERY_RUNS: Record<string, AgentToRun> = Object.fromEntries(DISCOVERY_AGENTS.map((r) => [r.id, discoveryRun(r)]));
