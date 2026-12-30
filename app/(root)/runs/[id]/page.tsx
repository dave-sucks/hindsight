import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { AgentChat } from "@/components/agent/AgentChat";
import { convertPersistedToUIMessages } from "@/lib/agent/convert-messages";
import type { UIMessage } from "ai";
import type { TranscriptRowData } from "@/components/ui/transcript-row";
import { ACCOUNT_RUN_NAMES } from "@/lib/runs/modes";
import { appRunName, isAppRun, takesNoMessages } from "@/lib/runs/app-run";
import { loadRunRequests } from "@/lib/agent/run-requests";
import { loadThreadPage, THREAD_ROWS, threadOf } from "@/lib/agent/run-thread";
import { shownOn } from "@/lib/agent/book-card";
import { failedEnding, isWaiting, leftOpen } from "@/lib/runs/ending";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getSessionUser } from "@/lib/auth/session";

// ── Page ─────────────────────────────────────────────────────────────────────

export default async function RunPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const user = await getSessionUser();
  const userId = user?.id ?? "";

  const run = await prisma.researchRun.findFirst({
    where: { id, userId },
    include: {
      agentConfig: { select: { id: true, name: true } },
      // Podcast feature — segment runs share the ResearchRun table and
      // route through the same /runs/[id] page. We branch the AgentChat
      // mode below based on which FK is set.
      segment: {
        select: { id: true, name: true, podcast: { select: { name: true } } },
      },
      // The single transcript a segment run produces (mirror of theses
      // for analyst runs) — fed into AgentChat as the Transcript tab.
      segmentTranscript: true,
      // An app's day is read a page at a time, below; any other run's thread is read whole.
      messages: { ...THREAD_ROWS, take: isAppRun(id) ? 0 : undefined },
    },
  });

  if (!run) notFound();

  const isPodcastSegmentRun = run.podcastSegmentId != null;

  const analystName = isPodcastSegmentRun
    ? `${run.segment?.podcast?.name ?? "Podcast"} · ${run.segment?.name ?? "Segment"}`
    : (run.agentConfig?.name ?? appRunName(run) ?? ACCOUNT_RUN_NAMES[run.mode] ??
        (run.source === "MANUAL" ? "Manual Research" : "Agent"));

  // Extract config snapshot from the run parameters
  const config =
    run.parameters && typeof run.parameters === "object"
      ? (run.parameters as Record<string, unknown>)
      : {};

  // A run still open past every run's time limit stopped without ending: the
  // page reads it as timed out and never starts a second agent on it. The
  // 5-minute job writes that ending (end-stale-runs.ts); a page only reads.
  const open = leftOpen(run);

  // An app's day opens on its latest calls; the page asks for the ones before them.
  const day = isAppRun(run.id) ? await loadThreadPage(run.id) : null;

  // Parse persisted messages for completed/failed runs
  let persistedMessages: UIMessage[] | null = null;
  if (run.status === "COMPLETE" || run.status === "FAILED" || open) {
    try {
      const saved = day ? day.messages : threadOf(run.messages);
      if (saved && saved.length > 0) persistedMessages = convertPersistedToUIMessages(saved);
    } catch {
      // A malformed message — will show empty state
    }
  }

  // A waiting run (a Writer in its job's queue) is live too: its page shows it as it starts.
  const isLive = (run.status === "RUNNING" || isWaiting(run)) && !open;
  const hasReplay = persistedMessages !== null;

  // Tactical runs (mode=INTRADAY_TACTICAL) execute server-side via the
  // Inngest tactical-run consumer — NOT via /api/agent/research-run. We
  // must NOT autostart the AgentChat for them, otherwise the page kicks
  // off a parallel full research-run on what is supposed to be a focused
  // tactical run, producing the runaway-morning-research bug seen on
  // 2026-04-29 test-fires. This `isTacticalMode` guard suppresses the
  // autostart for those runs; the events written by the Inngest consumer
  // still render via the existing event/replay path.
  const isTacticalMode = run.mode === "INTRADAY_TACTICAL";
  // Inngest-backed segment runs (source=AGENT) execute server-side — don't
  // auto-start AgentThread or it would launch a second competing agent.
  const isInngestSegmentRun = isPodcastSegmentRun && run.source === "AGENT";
  // Thesis-writer runs (mode=THESIS_WRITER) execute server-side via the
  // Inngest thesis-writer consumer (see lib/inngest/functions/thesis-writer.ts).
  // Same guard shape as tactical — without it, opening the
  // child-run page during RUNNING would auto-start AgentChat against
  // /api/agent/research-run, launching a second competing agent on the
  // same runId. The real worker still writes its thread through the
  // existing message-persistence path; the page renders the replay once
  // status flips COMPLETE.
  const isThesisWriterMode = run.mode === "THESIS_WRITER";
  // PRINCIPAL_CHAT runs live in /chat (now also visible in the Recent
  // Chats sidebar there). The /runs index filters them out, but a
  // direct URL hit (e.g. clicking a child THESIS_WRITER run that
  // links to its parentRunId, or pasting a link) still lands here.
  // Without this guard the page would auto-start AgentChat in
  // research-run mode against /api/agent/research-run, which would
  // (a) wrong route, (b) spawn a competing agent. Replay still works
  // through the existing message-persistence path.
  const isPrincipalChatMode = run.mode === "PRINCIPAL_CHAT";
  // The 10 AM cron runs its morning run on the server (morning-research.ts); its page starting one would be a second agent.
  const isCronRun = config.triggeredBy === "morning-cron";
  // A run written on the server, or a connected app's day: read only.
  const readOnly = takesNoMessages(run);
  // What its model call was sent (lib/agent/run-requests.ts); none for other runs yet.
  const requests = await loadRunRequests(run.id).catch(() => []);
  // What its first message carried (the book, or a trigger run's stock), drawn at the top of the thread.
  const shown = await shownOn(run.id).catch(() => null);

  // Build the Transcript tab payload for podcast segment runs.
  const transcriptForChat: TranscriptRowData | null =
    isPodcastSegmentRun && run.segmentTranscript
      ? {
          id: run.segmentTranscript.id,
          transcriptId: run.segmentTranscript.id,
          title: run.segmentTranscript.title,
          plainText: run.segmentTranscript.plainText,
          durationSec: run.segmentTranscript.durationSec,
          wordCount: run.segmentTranscript.plainText
            .split(/\s+/)
            .filter(Boolean).length,
          citations: Array.isArray(run.segmentTranscript.citations)
            ? (run.segmentTranscript.citations as TranscriptRowData["citations"])
            : [],
          segmentName: run.segment?.name ?? null,
          podcastName: run.segment?.podcast?.name ?? null,
          audioUrl: run.segmentTranscript.audioUrl,
          status: run.segmentTranscript.status as TranscriptRowData["status"],
        }
      : null;

  // How a failed run ended, from its own row (lib/agent/run-end.ts).
  const ending = failedEnding(run);

  return (
    <div className="flex flex-col h-[calc(100dvh-3rem)] overflow-hidden">
      {ending && hasReplay && (
        <div className="px-4 pt-3 shrink-0">
          <Alert variant="destructive">
            <AlertTitle>Run failed · {ending.title}</AlertTitle>
            {ending.note && <AlertDescription>{ending.note}</AlertDescription>}
          </Alert>
        </div>
      )}
      <div className="flex-1 min-h-0">
        {isLive || hasReplay ? (
          <AgentChat
            mode={isPodcastSegmentRun ? "podcast-segment-run" : "research-run"}
            runId={id}
            analystId={isPodcastSegmentRun ? undefined : run.agentConfig?.id}
            analystName={analystName}
            autoStart={isLive && !isTacticalMode && !isInngestSegmentRun && !isThesisWriterMode && !isPrincipalChatMode && !isCronRun && !readOnly}
            readOnly={readOnly}
            requests={requests}
            shown={shown}
            messages={persistedMessages ?? undefined}
            earlier={day?.earlier}
            transcript={transcriptForChat}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground gap-2 px-6">
            <div className="h-2.5 w-2.5 rounded-full bg-negative" />
            <p className="text-sm font-medium text-foreground">
              {run.status === "FAILED" || open ? (ending ? `Run failed · ${ending.title}` : "Run failed") : "No replay data available"}
            </p>
            <p className="text-xs max-w-xs">
              {run.status === "FAILED" || open
                ? (ending?.note ?? "This run stopped before completing. It may have timed out or encountered an error.")
                : "This run completed before message persistence was enabled."}
            </p>
            {run.status === "FAILED" && !ending?.note && typeof config.error === "string" && (
              <p className="text-xs max-w-md font-mono text-negative mt-2 bg-negative/5 rounded-md px-3 py-2 border border-negative/10">
                {config.error}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
