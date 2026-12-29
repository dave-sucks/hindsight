/**
 * wait_for_thesis_refresh — block on a previously-dispatched thesis-writer
 * refresh until the worker completes (or times out).
 *
 * Pattern: dispatch_thesis_research returns a childRunId immediately and
 * fires `app/thesis.write.requested`. The actual research typically takes ~3-4 minutes (V2 pipeline).
 * If the caller's next action depends on fresh research being on the
 * Thesis row (e.g. place_trade on a thesis whose research is out of date
 * for the decision), it must wait for the worker to land first. This tool is the
 * wait primitive — it polls ResearchRun.status until the row leaves the
 * PENDING (waiting to start) and RUNNING states.
 *
 * Used by:
 *   - Daily run: out-of-date research on a stock about to be traded → dispatch refresh →
 *     wait → place_trade.
 *   - Tactical run: trigger fires on out-of-date research → dispatch → wait →
 *     execute the declared action.
 *   - Discovery run: immediate-buy path on a hot catalyst → dispatch
 *     mint → wait → place_trade (the worker writes WATCHING, the auto-
 *     promote in place_trade flips it to ACTIVE).
 *
 * Implementation: simple poll loop on `ResearchRun.findUnique`. 2s
 * interval, configurable timeout. We could use Inngest's
 * `step.waitForEvent("app/thesis.written")` for a push-based wait, but
 * the agent loop calls tools through the AI SDK which has no Inngest
 * step semantics. Polling is the simplest path; cost is one cheap
 * indexed SELECT every 2s, ~30-60 queries per call.
 *
 * See docs/plans/THESIS_LIFECYCLE_FIX.md Phase 2.
 */

import { z } from "zod";
import { SHOWN_EVENT } from "@/lib/agent/book-card";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import { researchAgeOf } from "@/lib/agent/thesis-research/research-age";
import { sentenceOf } from "@/lib/agent/triggers/condition/describe";
import type { Trigger } from "@/lib/agent/triggers/types";
import { parseTriggersResilient } from "@/lib/agent/triggers/schema";
import { stripCitationTags } from "@/lib/thesis/clean-text";
import { failedEnding, isWaiting } from "@/lib/runs/ending";
import {
  writerHandoff,
  writerHandoffLine,
  type WriterHandoff,
} from "@/lib/agent/thesis-research/writer-handoff";
import { itemsText, withReplyLines } from "@/lib/agent/reply-lines";

const POLL_INTERVAL_MS = 2_000;

/**
 * How a Writer run ended, in the run's own words: the ending and the reason
 * the app saved with it (endRun, lib/agent/run-end.ts), the same words the run
 * page shows (failedEnding, lib/runs/ending.ts). A run from before reasons
 * were kept says so (expert review 4.5-7).
 */
export function endingLine(run: { status: string; startedAt?: Date | null; endReason?: string | null; endNote?: string | null }, now: number = Date.now()): string | null {
  const ending = failedEnding(run, now);
  if (ending) return ending.note ? `${ending.title}: ${ending.note}` : ending.title;
  if (run.status !== "FAILED") return null;
  return run.endNote ? `Failed: ${run.endNote}` : "Failed, with no reason saved";
}

/** How long a wait lasts when it names no time: the Writer usually takes 3 to 4 minutes. */
const USUAL_WAIT_SEC = 300;

const schema = z.object({
  child_run_id: z
    .string()
    .describe(
      "The Writer's run id, as dispatch_thesis_research's reply gave it.",
    ),
  timeout_seconds: z
    .number()
    .int()
    .min(0)
    // 0 = a status check, no waiting (the chat asks "did they land?").
    // The V1 cap was 180s against a worker that averaged 523s — waiters
    // timed out on healthy runs by construction. V2's pipeline typically
    // lands in ~200-250s (worst case ~440s, see THESIS_WRITER_V2.md);
    // 480 covers the worst case while the parent's own 770s abort still
    // bounds total wall time.
    .max(480)
    .optional()
    .describe(
      "How long to wait, in seconds. 0 checks now and returns. Default 300: the Writer usually takes 3 to 4 minutes.",
    ),
});

export const waitForThesisRefresh = withReplyLines(defineTool({
  description:
    "Waits for, or checks on, a stock you sent to the Writer. It answers when the Writer finishes or the wait runs out: COMPLETE, with what the Writer left (the outlook, the conviction, the opinion, the KPIs, the triggers and how old the research is); STILL_WORKING, with the Writer's last step; or FAILED, with how the run ended and why. Use it when your next action depends on the new research, and before you report any batch of sends as done: a send is not a result.",
  schema,
  // A caller that waits only so long for one call is told so, and a longer wait ends there (execute).
  schemaFor: (ctx, all) =>
    ctx.fromApp && ctx.fromApp.answerWithinSec < USUAL_WAIT_SEC
      ? all.extend({
          timeout_seconds: all.shape.timeout_seconds.describe(
            `How long to wait, in seconds. 0 checks now and returns. Default and most in one call: ${ctx.fromApp.answerWithinSec}. The Writer usually takes 3 to 4 minutes, so call it again if it is still working.`,
          ),
        })
      : all,
  ui: "tool-ui" as const,
  // The model reads the Writer's plan and what to do next, the stock's line after the write, and what the thesis
  // now says (its opinion, what it watches); never the raw excerpt (lib/agent/reply-lines.ts).
  forModel: (r) => {
    const text = itemsText(r);
    if (typeof text !== "string" || !r.ok) return text;
    const x = (r.data as { thesisExcerpt?: { opinion?: string | null; kpis?: string[] } | null })?.thesisExcerpt;
    return [text, x?.opinion ? `Opinion: ${x.opinion}` : null, x?.kpis?.length ? `What it watches: ${x.kpis.join("; ")}` : null].filter(Boolean).join("\n");
  },
  groupId: "thesis-dispatch",

  progressLabel: ({ child_run_id }) =>
    `Waiting for thesis-writer ${child_run_id.slice(0, 8)}…`,

  execute: async (args, ctx) => {
    const wanted = args.timeout_seconds ?? USUAL_WAIT_SEC;
    const waitSec = Math.min(wanted, ctx.fromApp?.answerWithinSec ?? wanted);
    const deadline = Date.now() + waitSec * 1000;
    const childRunId = args.child_run_id;

    // Initial existence check — surface a clear error if the agent
    // passed a bogus id (mistyped, copy-pasted from a different run, or
    // dispatched in a previous run that already completed and got
    // garbage-collected from the agent's memory).
    const initial = await prisma.researchRun.findUnique({
      where: { id: childRunId },
      select: {
        id: true,
        mode: true,
        status: true,
        startedAt: true,
        endReason: true,
        endNote: true,
        parentRunId: true,
        parameters: true,
      },
    });
    if (!initial) {
      return {
        summary: `wait_for_thesis_refresh: no such run ${childRunId}.`,
        data: {
          status: "FAILED" as const,
          note:
            `No ResearchRun found with id ${childRunId}. Pass the exact childRunId returned by dispatch_thesis_research.`,
        },
        sources: [],
      };
    }
    if (initial.mode !== "THESIS_WRITER") {
      return {
        summary: `wait_for_thesis_refresh: run ${childRunId} is mode=${initial.mode}, not THESIS_WRITER.`,
        data: {
          status: "FAILED" as const,
          note:
            "wait_for_thesis_refresh only works on child runs spawned by dispatch_thesis_research (mode=THESIS_WRITER).",
        },
        sources: [],
      };
    }
    // Defensive scope check — if this child run was dispatched by a
    // DIFFERENT parent (different runId on ctx), the current agent
    // shouldn't be waiting on it. Surfaces the operator's mistake
    // (waiting on the wrong run) rather than silently blocking for
    // 150s on someone else's work.
    if (
      ctx.runId &&
      initial.parentRunId &&
      initial.parentRunId !== ctx.runId
    ) {
      return {
        summary: `wait_for_thesis_refresh: run ${childRunId} was dispatched by a different parent run.`,
        data: {
          status: "FAILED" as const,
          note:
            `Child ${childRunId} has parentRunId=${initial.parentRunId} but this agent is run ${ctx.runId}. Wait on a childRunId you dispatched.`,
        },
        sources: [],
      };
    }

    // Poll loop. Exits when the run has ended (COMPLETE or FAILED, or left
    // open past its limit, which reads as timed out) or on the timeout.
    let last: { status: string; startedAt: Date | null; endReason: string | null; endNote: string | null } = initial;
    const ended = () => last.status === "COMPLETE" || endingLine(last) != null;
    while (Date.now() < deadline && !ended()) {
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      const probe = await prisma.researchRun.findUnique({
        where: { id: childRunId },
        select: { status: true, startedAt: true, endReason: true, endNote: true },
      });
      if (probe) last = probe;
    }
    const lastStatus = last.status;

    // After the loop: load the (possibly still-running) thesis row so we
    // can return the current research excerpt regardless of terminal
    // status. On a timeout we still want to give the agent SOMETHING to
    // reason about, even if it's the pre-refresh state.
    const params = (initial.parameters ?? {}) as {
      ticker?: string;
      existingThesisId?: string;
      mode?: string;
    };
    const ticker = params.ticker ?? null;
    const thesisId = params.existingThesisId ?? null;
    let thesisExcerpt: {
      thesisId: string;
      ticker: string;
      // The view the Writer left, under the row's names: what a run decides on next.
      outlook: string | null;
      conviction: string | null;
      opinion: string | null;
      kpis: string[];
      researchAge: ReturnType<typeof researchAgeOf>;
      /**
       * The triggers the refresh left, and the levels it moved (DAV-301). Without
       * this the excerpt was prose only, and the run that commissioned the
       * refresh deleted three levels it had never been shown.
       */
      wrote: WriterHandoff;
    } | null = null;
    if (thesisId) {
      const [thesis, writerUpdate] = await Promise.all([
        prisma.thesis.findUnique({
          where: { id: thesisId },
          select: {
            id: true,
            ticker: true,
            outlook: true,
            conviction: true,
            outlookReason: true,
            kpis: true,
            triggers: true,
            researchUpdatedAt: true,
          },
        }),
        // The writer's own audit row — the one-line list of what it changed,
        // in its words, not a diff reconstructed here.
        prisma.thesisUpdate
          .findFirst({
            where: { thesisId, runId: childRunId },
            orderBy: { timestamp: "desc" },
            select: { summary: true },
          })
          .catch(() => null),
      ]);
      if (thesis) {
        thesisExcerpt = {
          thesisId: thesis.id,
          ticker: thesis.ticker,
          outlook: thesis.outlook,
          conviction: thesis.conviction,
          opinion: thesis.outlookReason ? stripCitationTags(thesis.outlookReason) : null,
          kpis: (thesis.kpis ?? []).map(stripCitationTags),
          researchAge: researchAgeOf(thesis.researchUpdatedAt),
          wrote: writerHandoff({
            ticker: thesis.ticker,
            update: writerUpdate,
            triggers: (parseTriggersResilient(thesis.triggers).triggers as Trigger[]).map((t) => sentenceOf(t)),
          }),
        };
      }
    }

    // Outcome branching.
    if (lastStatus === "COMPLETE") {
      return {
        summary:
          ticker && thesisExcerpt
            ? `$${ticker} refresh complete. ${writerHandoffLine(thesisExcerpt.wrote)}`
            : `Refresh complete for child ${childRunId.slice(0, 8)}.`,
        data: {
          status: "COMPLETE" as const,
          childRunId,
          ticker,
          thesisExcerpt,
          items: [
            ...(ticker
              ? [
                  {
                    kind: "ticker" as const,
                    ticker,
                    tag: "research refreshed",
                    // The plan, not a bullet count: the row shows the same
                    // line the model receives (DAV-301).
                    text: thesisExcerpt
                      ? writerHandoffLine(thesisExcerpt.wrote)
                      : `Refresh landed (thesis row not loaded — possibly mid-mint).`,
                  },
                ]
              : []),
            {
              kind: "generic" as const,
              text: thesisExcerpt
                ? thesisExcerpt.wrote.instruction
                : `Child run ${childRunId.slice(0, 8)} status=COMPLETE. Safe to proceed with place_trade / write_note.`,
            },
          ],
        },
        sources: [],
      };
    }

    const reason = endingLine(last);
    if (reason) {
      // How the run ended — what the chat was never told on 2026-09-24
      // ("all five dispatched", three dead, no word why).
      return {
        summary: `Writer FAILED for ${ticker ?? childRunId.slice(0, 8)}: ${reason}`,
        data: {
          status: "FAILED" as const,
          childRunId,
          ticker,
          reason,
          thesisExcerpt,
          note:
            `The thesis-writer did not produce a thesis. ${reason}. ` +
            `If the reason is fixed, dispatch again; on a refresh you may proceed on the existing research and say so in your write_note, or defer with a write_note. Do not silently retry — the run is at /runs/${childRunId}.`,
          items: [
            ...(ticker
              ? [
                  {
                    kind: "ticker" as const,
                    ticker,
                    tag: "refresh failed",
                    text: `Worker failed — the research is as it was${thesisExcerpt?.researchAge.daysOld != null ? `, written ${thesisExcerpt.researchAge.daysOld} days ago` : ""}.`,
                  },
                ]
              : []),
            {
              kind: "generic" as const,
              text: `Investigate at /runs/${childRunId}. Acknowledge the failure explicitly if you proceed on the research as it was.`,
            },
          ],
        },
        sources: [],
      };
    }

    // Still working: running, or waiting in the Writer job's queue (PENDING).
    // Say where the writer is, in its own phase words, so the chat can tell
    // the owner why there is no thesis yet.
    const state = isWaiting(last) ? "waiting to start" : "running";
    const lastStep = await prisma.runEvent
      // A run from before Dec 17, 2026 saved the stock it was given (book_shown) as it started: not a step.
      .findFirst({ where: { runId: childRunId, type: { not: SHOWN_EVENT } }, orderBy: { createdAt: "desc" }, select: { title: true, createdAt: true } })
      .catch(() => null);
    const doing = lastStep ? ` Its last step: "${lastStep.title}", ${Math.round((Date.now() - lastStep.createdAt.getTime()) / 1000)} s ago.` : "";
    return {
      summary: `Writer for ${ticker ?? childRunId.slice(0, 8)} still working (${state}) after ${waitSec}s.${doing}`,
      data: {
        status: "STILL_WORKING" as const,
        childRunId,
        ticker,
        thesisExcerpt,
        note:
          `The thesis-writer is still working (${state}), so there is no new thesis yet.${doing} ${waitSec < wanted ? `One call waits ${waitSec} seconds at most: call wait_for_thesis_refresh again with the same child_run_id to keep waiting. ` : ""}It keeps going and saves on its own; check again with timeout_seconds: 0 before saying it landed or failed. Same options as a failure meanwhile: proceed on existing research with explicit acknowledgement, or defer with a write_note.`,
        items: [
          ...(ticker
            ? [
                {
                  kind: "ticker" as const,
                  ticker,
                  tag: "still working",
                  text: `Writer still working (${state}) after ${waitSec}s.`,
                },
              ]
            : []),
          {
            kind: "generic" as const,
            text: `Watch progress at /runs/${childRunId}. Do not assume fresh research.`,
          },
        ],
      },
      sources: [],
    };
  },
}));
