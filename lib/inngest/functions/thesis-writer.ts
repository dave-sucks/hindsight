/**
 * thesis-writer Inngest function — consumes `app/thesis.write.requested`
 * (emitted by dispatch_thesis_research / promote-analyst) and drives the
 * V2 single-agent thesis-writer pipeline for one ticker.
 *
 * THESIS_WRITER_V2: the pipeline runs as REAL Inngest steps — pull /
 * research / persist — instead of V1's single 333-760s step. That single
 * step was long enough for Inngest to abandon the HTTP request and
 * re-invoke the function, silently re-running the entire agent (double
 * Anthropic spend, spurious "timed out" errors stamped onto COMPLETE
 * runs — see the idempotency-guard note in run-thesis-writer.ts). With
 * step boundaries, a retry replays completed phases from memo and re-runs
 * only the phase that was in flight. Phases never throw — failures are
 * contained in the phase output so the persist step always runs and every
 * run leaves a replayable thread + events.
 *
 * Emits `app/thesis.written` on completion so waiters can
 * step.waitForEvent. See docs/plans/THESIS_WRITER_V2.md.
 */

import { inngest } from "@/lib/inngest/client";
import { startWaitingRun } from "@/lib/agent/run-end";
import {
  writerIdempotencyCheck,
  writerPullPhase,
  writerResearchPhase,
  writerPersistPhase,
  type RunThesisWriterArgs,
  type RunThesisWriterResult,
  type WriterPullPhaseOutput,
  type WriterResearchPhaseOutput,
  type IdeaSource,
} from "@/lib/agent/run-thesis-writer";

interface ThesisWriteRequestedPayload {
  childRunId: string;
  ticker: string;
  analystId: string;
  mode: "mint" | "refresh";
  existingThesisId?: string | null;
  reason: string;
  /** What the dispatcher found before sending the stock. */
  researchNotes?: string | null;
  /** The chat's own results on the stock (chat-findings.ts). */
  chatFound?: string | null;
  /** Whose thesis the stock came from, when it came from one. */
  ideaSource?: IdeaSource | null;
  parentRunId?: string | null;
  /** The stock's last thesis, passed or retired, when a refresh was sent as new research on it. */
  parentThesisId?: string | null;
  /** The Portfolio Manager's brief on a stock nobody covered: the new watch's first Activity line. */
  sentBrief?: string | null;
  /**
   * PAPER→LIVE promotion framing. Auto-populated by
   * dispatch_thesis_research when refreshing a PROMOTED thesis. Frames
   * the research prompt's decision block around RE-ENTER / DEFER / KILL.
   */
  promotionContext?: {
    paperTenureDays: number | null;
    paperRealizedPnl: number | null;
    paperReviewCount: number | null;
    promotedAt: string | null;
  } | null;
  /** Review clock to put on the result, in days. Absent/null = no clock. */
  reviewCadenceDays?: number | null;
  /** Keep the thesis's levels; fill only the empty ones. */
  keepLevels?: boolean;
}

export const thesisWriter = inngest.createFunction(
  {
    id: "thesis-writer",
    name: "Thesis Writer (sub-agent)",
    // Cap fan-out. Discovery spawns ~5 per analyst; concurrency:5 keeps
    // FMP/Finnhub/SEC rate limits sane and the Anthropic per-org budget
    // bounded.
    concurrency: { limit: 5 },
    retries: 1,
  },
  { event: "app/thesis.write.requested" },
  async ({ event, step }) => {
    const payload = event.data as Partial<ThesisWriteRequestedPayload>;
    if (
      !payload.childRunId ||
      !payload.ticker ||
      !payload.analystId ||
      !payload.mode ||
      !payload.reason
    ) {
      return { skipped: "missing-payload", payload };
    }
    if (payload.mode === "refresh" && !payload.existingThesisId) {
      return { skipped: "refresh-without-thesis-id", payload };
    }

    // A Writer waits in this job's queue (five at a time) as PENDING; its
    // clock starts now that it starts. One that waited past its limit was
    // ended and doesn't run late (lib/agent/run-end.ts).
    const started = await step.run("start", () => startWaitingRun(payload.childRunId as string));
    if (!started) return { skipped: "timed-out-waiting", childRunId: payload.childRunId };

    const t0 = Date.now();
    const args: RunThesisWriterArgs = {
      childRunId: payload.childRunId,
      analystId: payload.analystId,
      ticker: payload.ticker,
      mode: payload.mode,
      existingThesisId: payload.existingThesisId ?? null,
      reason: payload.reason,
      researchNotes: payload.researchNotes ?? null,
      chatFound: payload.chatFound ?? null,
      ideaSource: payload.ideaSource ?? null,
      parentRunId: payload.parentRunId ?? null,
      parentThesisId: payload.parentThesisId ?? null,
      promotionContext: payload.promotionContext ?? null,
      sentBrief: payload.sentBrief ?? null,
      reviewCadenceDays: payload.reviewCadenceDays ?? null,
      keepLevels: payload.keepLevels === true,
    };

    // Cheap COMPLETE short-circuit for full-function retries (PR #383).
    const idempotent = await step.run("idempotency-check", () =>
      writerIdempotencyCheck(args),
    );

    const result: RunThesisWriterResult = idempotent
      ? (idempotent as RunThesisWriterResult)
      : await (async () => {
          const pullOutput = (await step.run("pull-data", () =>
            writerPullPhase(args),
          )) as WriterPullPhaseOutput;

          const research = (await step.run("research", () =>
            writerResearchPhase(args, pullOutput),
          )) as WriterResearchPhaseOutput;

          return (await step.run("persist-finalize", () =>
            writerPersistPhase(args, pullOutput, research, t0),
          )) as RunThesisWriterResult;
        })();

    // Emit completion event so waiters can step.waitForEvent on
    // (childRunId, parentRunId). Best-effort — result already lives
    // durably on the ResearchRun row + Thesis.
    await step.run("emit-thesis-written", async () => {
      await inngest.send({
        name: "app/thesis.written",
        data: {
          childRunId: args.childRunId,
          parentRunId: args.parentRunId ?? null,
          ticker: args.ticker,
          analystId: args.analystId,
          mode: args.mode,
          status: result.status,
          thesisId: result.thesisId,
          steps: result.steps,
          toolCalls: result.toolCalls,
          elapsedMs: result.elapsedMs,
          error: result.error ?? null,
        },
      });
    });

    return result;
  },
);
