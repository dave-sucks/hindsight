/**
 * podcast-segment-run — Inngest function for server-side segment execution.
 *
 * Triggered by `podcast/segment.run.requested` (fired by `runSegmentViaInngest`
 * server action, which is what "Run all" uses). Mirrors morning-research.ts
 * exactly — generateText server-side, no browser required.
 *
 * The individual per-segment "Run" button still uses the browser AgentThread
 * path (source=MANUAL). "Run all" fires this path (source=AGENT) so all
 * segments execute in parallel without requiring the user to navigate anywhere.
 */

import { inngest } from "@/lib/inngest/client";
import { prisma } from "@/lib/prisma";
import { saveRunThread, type RunStep } from "@/lib/agent/run-thread";
import { generateText, stepCountIs, type ToolSet } from "ai";
import { toolsByName, toolsForModel } from "@/lib/agent/model";
import { COMPLETED, endRun, endingOf, isTimeout } from "@/lib/agent/run-end";
import { openai } from "@ai-sdk/openai";
import { createResearchTools } from "@/lib/agent/tools";
import { buildPodcastSegmentRunPrompt } from "@/lib/podcast/segment-run-prompt";
import { MODES } from "@/lib/agent/modes";
import { finishSegment } from "@/lib/podcast/finish-segment";

const MODE = MODES["podcast-segment-run"];
const ALLOWLIST = new Set(MODE.toolAllowlist ?? []);

export const podcastSegmentRun = inngest.createFunction(
  {
    id: "podcast-segment-run",
    name: "Podcast Segment Run (server-side)",
    retries: 1,
  },
  { event: "podcast/segment.run.requested" },
  async ({ event, step }) => {
    const { segmentId, runId, userId, accountId: eventAccountId } = event.data as {
      segmentId: string;
      runId: string;
      userId: string;
      accountId?: string;
    };

    await step.run("run-segment", async () => {
      const t0 = Date.now();

      // ── Load segment + podcast ─────────────────────────────────────────────
      const segment = await prisma.podcastSegment.findFirst({
        where: { id: segmentId, userId },
        include: { podcast: true },
      });
      if (!segment) throw new Error(`Segment ${segmentId} not found for user ${userId}`);
      const accountId = eventAccountId ?? segment.accountId;

      // ── Continuity context ─────────────────────────────────────────────────
      const lastTranscript = await prisma.segmentTranscript.findFirst({
        where: { segmentId },
        orderBy: { createdAt: "desc" },
        select: { title: true },
      });

      let priorBriefing: {
        narrative: string;
        followUps: unknown;
        generatedAt: Date;
      } | null = null;
      try {
        priorBriefing = await prisma.podcastSegmentBriefing.findFirst({
          where: { segmentId },
          orderBy: { generatedAt: "desc" },
          select: { narrative: true, followUps: true, generatedAt: true },
        });
      } catch {
        // Migration lag — continue without briefing
      }

      // ── System prompt ──────────────────────────────────────────────────────
      const systemPrompt = buildPodcastSegmentRunPrompt({
        podcast: {
          name: segment.podcast.name,
          description: segment.podcast.description,
          hostStyle: segment.podcast.hostStyle,
          cadence: segment.podcast.cadence,
        },
        segment: {
          name: segment.name,
          description: segment.description,
          segmentPrompt: segment.segmentPrompt,
          targetSeconds: segment.targetSeconds,
          topics: segment.topics,
          excludeTopics: segment.excludeTopics,
        },
        lastTranscriptTitle: lastTranscript?.title ?? null,
        priorBriefing: priorBriefing
          ? {
              narrative: priorBriefing.narrative,
              followUps: Array.isArray(priorBriefing.followUps)
                ? (priorBriefing.followUps as Array<{
                    topic: string;
                    why: string;
                    priority: "HIGH" | "NORMAL";
                  }>)
                : [],
              generatedAt: priorBriefing.generatedAt,
            }
          : null,
      });

      // ── Tools ──────────────────────────────────────────────────────────────
      const allTools = createResearchTools({
        runId,
        userId,
        accountId,
        podcastSegmentId: segmentId,
        watchlist: [],
        positionTickers: [],
        exclusionList: [],
        sectors: [],
        marketCapMin: null,
        marketCapMax: null,
      });
      // By name (lib/agent/model.ts): `web_search` is the model's own search.
      const tools = toolsForModel(MODE.model, undefined, toolsByName(MODE.model, [...ALLOWLIST], allTools)) as ToolSet;

      // ── Run agent ──────────────────────────────────────────────────────────
      console.log(
        `[podcast-segment-run] Starting generateText segmentId=${segmentId} runId=${runId} systemPrompt=${systemPrompt.length}chars`,
      );

      let response: Awaited<ReturnType<typeof generateText>>["response"];
      let steps: RunStep[] = [];
      try {
        const result = await generateText({
          model: openai("gpt-4o"),
          system: systemPrompt,
          prompt: "Begin researching and writing this segment now.",
          tools,
          stopWhen: stepCountIs(MODE.maxSteps),
          abortSignal: AbortSignal.timeout(210_000), // 3.5 min — leaves buffer before Inngest step limit
        });
        response = result.response;
        steps = result.steps;

        console.log(
          `[podcast-segment-run] generateText done in ${Date.now() - t0}ms steps=${result.steps.length}`,
        );
      } catch (err) {
        const timedOut = isTimeout(err);
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[podcast-segment-run] Agent ${timedOut ? "TIMED OUT" : "FAILED"}: ${message}`);
        await endRun(runId, endingOf({ timedOut, error: message, missing: "It stopped before it finished the segment." }));
        throw err;
      }

      // ── Persist messages (run-thread.ts) ───────────────────────────────────
      await saveRunThread(
        runId,
        {
          opening: [{ role: "user", content: [{ type: "text", text: "Begin researching and writing this segment now." }] }],
          messages: response?.messages,
          steps,
        },
        "podcast-segment-run",
      );

      // ── Its own save: the briefing and the run's log line (finish-segment.ts) ──
      await finishSegment({ runId, segmentId, userId, accountId });

      // ── How the run ended (lib/agent/run-end.ts): the segment's loop finished ──
      await endRun(runId, COMPLETED);

      return { segmentId, runId, elapsedMs: Date.now() - t0 };
    });

    return { segmentId, runId };
  },
);
