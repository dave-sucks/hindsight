/**
 * The morning run's request: its record (lib/agent/engine/agents/morning-run.ts)
 * with its up-front calls made for the analyst, built by the agent engine
 * (`morningRunRequest`; a replay's from its recorded inputs, `dailyRunRequest`).
 *
 * Three-layer principle (see docs/PRINCIPLES.md):
 *   - Layer 1 (tool gates) enforce invariants. Not the prompt's job.
 *   - Layer 2 (tool result shape) pre-digests state. `get_stocks`
 *     returns `needsAction` so the agent doesn't cross-reference five
 *     priority blocks.
 *   - Layer 3 (this prompt) is judgment + identity + intent. Short.
 */

import type { RunInput } from "./run-input";
import { analystFull, type BriefAnalyst } from "@/lib/agent/analyst-brief";
import { parseTriggersResilient } from "@/lib/agent/triggers/schema";
import { composeAgentRequest } from "@/lib/agent/engine/engine";
import { handCall, makeCalls, recordedReply } from "@/lib/agent/engine/calls";
import { buildAgentRequest } from "@/lib/agent/engine/build";
import { MORNING_RUN, morningKickoff } from "@/lib/agent/engine/agents/morning-run";
import type { BuiltRequest, MadeCall, SubjectOf, UpFrontRun } from "@/lib/agent/engine/types";
import { playbooksText, playbookTemplates } from "@/lib/agent/knowledge/playbooks";
import { setupsForAnalyst } from "@/lib/agent/knowledge/setups";
import { SITUATIONS } from "@/lib/agent/situations";
import { endedRow, type StockTable } from "@/lib/agent/stock-table";

// ─── Daily-Run System Prompt ──────────────────────────────────────────────────
//
// Per docs/MORNING_RUN_V2_DESIGN.md (Fix #1). Goals + identity + standup,
// not procedural stages. Never rebuild a priority-block pre-render here —
// per-thesis trigger fires, matching-now state, and review-due math live
// on each thesis row via get_stocks' `needsAction` field.

/** The watched stocks at their buy price this morning: the kickoff names them. */
const atBuyOf = (runInput: Pick<RunInput, "triggersMatchingNow">) => (runInput.triggersMatchingNow ?? []).filter((t) => t.action === "ENTER").map((t) => t.ticker);

type StocksInput = { situation?: unknown; detail?: unknown };

/** The rows of one of the run's own up-front reads of its stocks; none when it failed. */
function rowsRead(calls: readonly MadeCall[], which: (input: StocksInput) => boolean): StockTable["rows"] {
  const read = calls.find((c) => c.tool === "get_stocks" && which(c.input as StocksInput))?.output as { ok?: boolean; data?: { stocks?: Pick<StockTable, "rows"> | null } } | undefined;
  return read?.ok ? (read.data?.stocks?.rows ?? []) : [];
}

/**
 * The morning run's message: the kickoff, with its work list (its stocks in a situation, BOOK_READ, each with why, in
 * the read's order), the watched stocks at their buy price, and every other stock it watches, from its book's lines.
 */
export function morningMessage(runInput: Pick<RunInput, "triggersMatchingNow">, calls: readonly MadeCall[]): string {
  const work = rowsRead(calls, (i) => !!i.situation);
  const listed = new Set(work.map((r) => r.ticker));
  const watches = rowsRead(calls, (i) => i.detail === "line").filter((r) => r.status !== "held" && !endedRow(r) && !listed.has(r.ticker));
  return morningKickoff(
    work.map((r) => `${r.ticker} (${(r.situationCodes ?? []).map((c) => SITUATIONS[c].name).join(", ")})`),
    atBuyOf(runInput),
    watches.map((r) => r.ticker).sort(),
  );
}

/**
 * The morning run's request: its record (lib/agent/engine/agents/morning-run.ts),
 * its up-front calls made for the analyst through the run's tools (the
 * analyst, its playbooks, the market, the digest, its book, its trades, its
 * work list's headlines, the week's filings and reports), and the schedule's kickoff, written from them.
 * The cron and the Run button send the same request.
 */
export async function morningRunRequest(run: UpFrontRun<SubjectOf<"analyst">>, runInput: Pick<RunInput, "triggersMatchingNow" | "portfolio">): Promise<BuiltRequest> {
  const calls = run.calls ?? (await makeCalls(MORNING_RUN, run));
  return buildAgentRequest(MORNING_RUN, { now: run.now, environment: run.subject.environment, message: morningMessage(runInput, calls) }, { ...run, calls });
}

/** The morning run's up-front reads a recorded run has text for, in its record's order. */
function recordedCalls(runInput: RunInput, book: string | null, given: { analyst: string; playbooks: string }): MadeCall[] {
  const filings = (runInput.filings?.recent ?? []).map((f) => `- ${f.ticker} ${f.date}: ${f.summary} · ${f.tier}`).join("\n") || "No filings.";
  const reports = (runInput.earnings?.justReported ?? []).map((e) => `- ${e.ticker} ${e.date}: ${e.summary}`).join("\n") || "No reports.";
  return (MORNING_RUN.calls ?? []).flatMap((c, i) => {
    const input = c.input as Record<string, unknown>;
    const text =
      c.tool === "get_analysts" ? given.analyst
      : c.tool === "get_playbooks" ? given.playbooks
      : c.tool === "get_market_context" ? recordedReply(runInput.portfolioPieces, "market_numbers")
      : c.tool === "get_writeups" ? recordedReply(runInput.portfolioPieces, "market_digest")
      : c.tool === "get_sec_filings" ? filings : c.tool === "get_stocks" && input.ours === "only" ? reports : c.tool === "get_stocks" && input.detail === "line" ? book : null;
    return text == null ? [] : [handCall(c.tool, input, text, i + 1)];
  });
}

/**
 * The morning run's request from what a replay or a test has in hand: its up-front calls as given, or each reply as
 * its tool writes it: the analyst as get_analysts reads it with its room, its playbooks as get_playbooks says them, the
 * recorded market numbers and digest, its book (the get_stocks read a recorded run made first), the week.
 */
export function dailyRunRequest(analyst: BriefAnalyst & { tradingEnvironment?: string | null }, runInput: RunInput, now: Date = new Date(), book: string | null = null, calls: MadeCall[] = []): BuiltRequest {
  // How full this analyst is, counted the way place_trade counts: the stocks it holds.
  const held = (runInput.portfolio?.positions ?? []).map((p) => p.symbol);
  const capacity = { open: held.length, max: analyst.maxOpenPositions ?? null, held };
  return composeAgentRequest(MORNING_RUN, { now, environment: analyst.tradingEnvironment === "LIVE" ? "LIVE" : "PAPER", message: morningMessage(runInput, calls) }, {
    // Its up-front calls as the replay has them; else the reads a recorded run has text for: the analyst as get_analysts writes it, its book (the get_stocks read at a line's depth), its filings, its reports.
    calls: calls.length
      ? calls
      : recordedCalls(runInput, book, {
          analyst: analystFull(analyst, capacity, parseTriggersResilient(analyst.triggers).triggers),
          // Its playbooks in full, as get_playbooks says them, with the seed's triggers; a replay has no record on them.
          playbooks: playbooksText({ name: analyst.name ?? "", setups: setupsForAnalyst(analyst.setupIds ?? [], analyst.setupOverrides ?? undefined) }, null, (id) => playbookTemplates(null, id)),
        }),
  });
}
