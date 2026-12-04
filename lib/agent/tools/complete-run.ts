/**
 * complete_run — the morning run's close-out: its check list. It checks that
 * every stock the run's read listed as work got a note or a trade (its own
 * order, `ordersOfRun`), and names any that didn't; once they all did it writes "Run complete" (run_complete),
 * which the runner reads when it ends the run (endRun, lib/agent/run-end.ts).
 * It never writes the status (expert review 4.5-1). A podcast segment's run
 * writes its segment briefing here.
 *
 * The run summary and its action-word check are gone (expert review 4.5-5):
 * a run's record is its notes, trades and trigger changes.
 */

import { isNotelessEdit } from "@/lib/agent/no-note";
import { z } from "zod";
import { loadStockFacts, type FactsContext } from "@/lib/agent/stock-facts";
import { listsTheStock, situationsFor, SITUATIONS } from "@/lib/agent/situations";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import { ordersOfRun } from "@/lib/proposals/run-orders";
import { updateSegmentBriefing } from "@/lib/podcast/update-segment-briefing";

export const completeRun = defineTool({
  description:
    "Your last call: it checks that every stock on your work list got its note or its trade. If one didn't, it names it: answer it and call again.",
  schema: z.object({}),
  ui: "tool-ui" as const,
  gateLog: "complete_run",

  progressLabel: () => "Wrapping up the run",

  execute: async (_args, ctx) => {
    // DAV-332. The catch below used to mark the run COMPLETE whatever went
    // wrong — including a throw inside the preflight, which meant every
    // obligation it was about to check (unaddressed work) was skipped in
    // silence and the
    // run was recorded as clean. The gate with the largest blast radius in
    // the system failed OPEN. This flag is how the catch tells "the checks
    // ran and passed" from "the checks did not run".
    let preflightFinished = false;
    try {
      // ── The check (GAPS P0-7) ────────────────────────────────────────
      // Every stock the run's read listed as work got an answer. It runs
      // before the close-out so the agent sees a refusal in-conversation and
      // can answer the stock. Skip for podcast segments and unscoped runs.
      if (ctx.runId && ctx.analystId && !ctx.podcastSegmentId) {
        const preflightFailure = await runCompleteRunPreflight(ctx.runId, ctx.analystId, {
          userId: ctx.userId,
          runEnvironment: ctx.runEnvironment,
          alpacaCreds: ctx.alpacaCreds,
          accountId: ctx.accountId,
          maxOpenPositions: ctx.maxOpenPositions,
        });
        preflightFinished = true;
        if (preflightFailure) {
          return {
            summary: `complete_run refused: ${preflightFailure.shortReason}`,
            data: {
              ok: false,
              error: preflightFailure.message,
              preflight: preflightFailure.kind,
              items: [{ kind: "generic" as const, text: preflightFailure.message }],
            },
            sources: [],
          };
        }
      } else {
        // A podcast segment or an unscoped run owes no checks, so none were
        // skipped: a later throw here completes the run as it always did.
        preflightFinished = true;
      }

      // The checks passed: "Run complete" in the run's log is the close-out.
      // The status is the runner's to write when the run stops (endRun,
      // lib/agent/run-end.ts), which reads this line, so a dropped
      // connection gets a second try (DAV-332).
      if (ctx.runId) {
        const closeOut = {
          data: { runId: ctx.runId, type: "run_complete", title: "Run complete", message: null, payload: {} as object },
        };
        try {
          await prisma.runEvent.create(closeOut);
        } catch {
          try {
            await prisma.runEvent.create(closeOut);
          } catch (evtErr) {
            console.error(`[tool] complete_run run_complete event failed:`, evtErr instanceof Error ? evtErr.message : evtErr);
          }
        }
      }

      // ── Podcast-segment-run branch ───────────────────────────────────────
      // Skip the analyst-briefing block (analystId is undefined). Instead
      // call updateSegmentBriefing to write a PodcastSegmentBriefing row —
      // same role as AnalystBriefing for analyst runs, simpler shape
      // (no portfolio state). The next run loads the most recent briefing
      // for cross-episode continuity.
      if (ctx.podcastSegmentId) {
        const transcript = await prisma.segmentTranscript.findUnique({
          where: { runId: ctx.runId },
          select: {
            id: true,
            title: true,
            durationSec: true,
            citations: true,
          },
        });

        // Write segment briefing (non-fatal). Mirror of updateAnalystBriefing.
        let briefingStatus: "success" | "failed" | "skipped" = "skipped";
        let briefingError: string | null = null;
        try {
          await updateSegmentBriefing({
            segmentId: ctx.podcastSegmentId,
            runId: ctx.runId,
            userId: ctx.userId,
            accountId: ctx.accountId,
          });
          const written = await prisma.podcastSegmentBriefing.findUnique({
            where: { runId: ctx.runId },
            select: { id: true },
          });
          briefingStatus = written ? "success" : "failed";
          if (!written) {
            briefingError =
              "updateSegmentBriefing returned without throwing but no row was persisted.";
          }
        } catch (briefErr) {
          briefingStatus = "failed";
          briefingError =
            briefErr instanceof Error ? briefErr.message : String(briefErr);
          console.error(
            `[tool] complete_run: segment briefing THREW for run=${ctx.runId}:`,
            briefingError,
          );
        }

        try {
          await prisma.runEvent.create({
            data: {
              runId: ctx.runId,
              type: "segment_run_complete",
              title: transcript
                ? `Segment ready: ${transcript.title}`
                : "Segment run complete (no transcript)",
              message: transcript
                ? `~${transcript.durationSec ?? "?"}s · ${
                    Array.isArray(transcript.citations)
                      ? (transcript.citations as unknown[]).length
                      : 0
                  } citations · briefing ${briefingStatus}`
                : "Run finished without writing a transcript.",
              payload: {
                transcriptId: transcript?.id ?? null,
                briefingStatus,
                ...(briefingError ? { briefingError } : {}),
              } as object,
            },
          });
        } catch (evtErr) {
          console.error(
            `[tool] complete_run podcast-event failed:`,
            evtErr instanceof Error ? evtErr.message : evtErr,
          );
        }
        return {
          summary: transcript
            ? `Segment complete: ${transcript.title}. Briefing ${briefingStatus}.`
            : "Segment run complete (no transcript saved).",
          data: {
            ok: true,
            podcastSegmentId: ctx.podcastSegmentId,
            transcriptId: transcript?.id ?? null,
            briefing: briefingStatus,
            briefingError,
            items: [
              {
                kind: "generic" as const,
                text: transcript
                  ? `Transcript ready · ~${transcript.durationSec ?? "?"}s · briefing ${briefingStatus}`
                  : "No transcript was written for this run.",
              },
            ],
          },
          sources: [],
        };
      }

      return {
        summary: "Run complete: every stock on the work list has its answer.",
        data: { ok: true, items: [{ kind: "generic" as const, text: "Every stock on the work list has its answer." }] },
        sources: [],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "unknown error";
      console.error(`[tool] complete_run FAILED:`, msg);
      // A throw after the checks passed leaves the close-out standing: its
      // "Run complete" line is written, and the runner ends the run COMPLETE.
      // A throw before that leaves the obligations owed, so the agent can try
      // again in-conversation, the same shape as a preflight refusal.
      if (!preflightFinished) {
        // Say it on the run, not just in a log line nobody reads.
        try {
          await prisma.runEvent.create({
            data: {
              runId: ctx.runId,
              type: "complete_run_preflight_failed",
              title: "End-of-run checks did not run",
              message: `complete_run threw before its preflight finished, so nothing was checked: ${msg}`,
              payload: { error: msg } as object,
            },
          });
        } catch { /* best effort */ }
      }
      return {
        summary: preflightFinished
          ? `complete_run failed: ${msg}`
          : `complete_run refused: the end-of-run checks could not run (${msg}). The run is still open — try again.`,
        data: {
          ok: false,
          error: msg,
          preflightRan: preflightFinished,
        },
        sources: [],
      };
    }
  },
});

// ─── The check (GAPS P0-7) ───────────────────────────────────────────────────
// Every stock the run's read listed as work got an answer before the run
// closes out.

type PreflightFailure = {
  kind: "unaddressed_theses";
  shortReason: string;
  message: string;
};

async function runCompleteRunPreflight(
  runId: string,
  analystId: string,
  /** The run's own scope, the same get_theses reads the book with (stock-facts.ts). */
  work?: Pick<FactsContext, "userId" | "runEnvironment" | "alpacaCreds" | "accountId" | "maxOpenPositions">,
): Promise<PreflightFailure | null> {
  // A run owes an answer on exactly the stocks its read listed as work:
  // get_theses' facts (loadStockFacts) and rule (listsTheStock), nothing of its own.
  // Only the morning run calls this (a trigger run ends with its note, expert review 4.5-2).
  // Status is the truth: a stock sold and put back on watch keeps its old closedAt.
  const theses = await prisma.thesis.findMany({
    where: {
      researchRun: { agentConfigId: analystId },
      status: { in: ["HOLDING", "WATCHING", "PROMOTED"] },
    },
    select: {
      id: true,
      ticker: true,
      status: true,
      direction: true,
      triggers: true,
      catalystDate: true,
      createdAt: true,
      researchRun: { select: { agentConfigId: true } },
    },
  });
  if (theses.length === 0) return null;

  // Any audit row this run except TRIGGER_FIRED answers a stock, a note-only
  // REVIEW included: the analyst's call stands, a declined sale's too. A
  // change saved with no note answers nothing (isNotelessEdit).
  const runUpdates = await prisma.thesisUpdate.findMany({
    where: {
      runId,
      thesisId: { in: theses.map((t) => t.id) },
      NOT: { type: "TRIGGER_FIRED" },
    },
    select: { thesisId: true, fieldChanges: true },
  });
  const answered = new Set<string>(runUpdates.filter((u: { fieldChanges: unknown }) => !isNotelessEdit(u.fieldChanges)).map((u: { thesisId: string }) => u.thesisId));
  // A trade this run made answers its stock too (its note or its trade, expert review 4.5-1): the run's own
  // orders (ordersOfRun), made since it started, never one it found already waiting (a run event from before
  // the "kept" mark names yesterday's waiting sale).
  const runOrders = [...(await ordersOfRun(runId))];
  if (runOrders.length > 0) {
    const run = await prisma.researchRun.findUnique({ where: { id: runId }, select: { startedAt: true } });
    const traded = await prisma.order.findMany({
      where: { id: { in: runOrders }, thesisId: { in: theses.map((t) => t.id) }, ...(run?.startedAt ? { createdAt: { gte: run.startedAt } } : {}) },
      select: { thesisId: true },
    });
    for (const o of traded) if (o.thesisId) answered.add(o.thesisId);
  }

  const facts = await loadStockFacts(theses, { ...work, analystId, slots: "rows" });
  // A read that could not see the activity is a failed check, not "nothing fired".
  if (facts.load.activityFailed) throw new Error("complete_run preflight: the activity read failed, so the open fires could not be checked");

  const owed = theses.flatMap((t) => {
    const sources = facts.sources.get(t.id);
    if (!sources || !listsTheStock(sources) || answered.has(t.id)) return [];
    const names = situationsFor(sources).map((c) => SITUATIONS[c].name);
    return [{ id: t.id, ticker: t.ticker, status: t.status, names: names.length > 0 ? names.join(", ") : "on your work list" }];
  });
  if (owed.length === 0) return null;

  const n = owed.length;
  const promoted = owed.some((o) => o.status === "PROMOTED");
  return {
    kind: "unaddressed_theses",
    shortReason: `${n} listed stock${n > 1 ? "s" : ""} unanswered`,
    message:
      `complete_run refused: your read listed ${n === 1 ? "this stock" : `these ${n} stocks`} as work and this run has not answered ${n === 1 ? "it" : "them"}. ` +
      owed.map((o) => `${o.ticker} (${o.id}): ${o.names}`).join("; ") +
      `. Answer each with write_note` +
      (promoted ? `; a promoted stock is re-entered with place_trade or deferred with watch_again` : "") +
      `, then call complete_run again.`,
  };
}
