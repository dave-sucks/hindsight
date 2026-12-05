/**
 * A podcast segment run's own save when its loop finishes: the segment's
 * briefing for its next episode (updateSegmentBriefing), and one line in the
 * run's log saying the segment is ready. Its runners call it (the Inngest job
 * and the Run button's route), the way every other agent's runner does its
 * own save; the model calls no finish tool (expert review 5.3-5).
 * Non-fatal: a failure is written on the line, never thrown.
 */
import { prisma } from "@/lib/prisma";
import { updateSegmentBriefing } from "@/lib/podcast/update-segment-briefing";

export async function finishSegment(args: { runId: string; segmentId: string; userId: string; accountId: string }): Promise<void> {
  const { runId, segmentId, userId, accountId } = args;
  let transcript: { id: string; title: string; durationSec: number | null; citations: unknown } | null = null;
  try {
    transcript = await prisma.segmentTranscript.findUnique({
      where: { runId },
      select: { id: true, title: true, durationSec: true, citations: true },
    });
  } catch (err) {
    console.error(`[podcast] run ${runId}: couldn't read its transcript:`, err instanceof Error ? err.message : err);
  }

  let briefingStatus: "success" | "failed" = "failed";
  let briefingError: string | null = null;
  try {
    await updateSegmentBriefing({ segmentId, runId, userId, accountId });
    const written = await prisma.podcastSegmentBriefing.findUnique({ where: { runId }, select: { id: true } });
    if (written) briefingStatus = "success";
    else briefingError = "updateSegmentBriefing returned without throwing but no row was persisted.";
  } catch (err) {
    briefingError = err instanceof Error ? err.message : String(err);
    console.error(`[podcast] run ${runId}: segment briefing failed:`, briefingError);
  }

  try {
    const citations = Array.isArray(transcript?.citations) ? (transcript.citations as unknown[]).length : 0;
    await prisma.runEvent.create({
      data: {
        runId,
        type: "segment_run_complete",
        title: transcript ? `Segment ready: ${transcript.title}` : "Segment run complete (no transcript)",
        message: transcript
          ? `~${transcript.durationSec ?? "?"}s · ${citations} citations · briefing ${briefingStatus}`
          : "Run finished without writing a transcript.",
        payload: { transcriptId: transcript?.id ?? null, briefingStatus, ...(briefingError ? { briefingError } : {}) } as object,
      },
    });
  } catch (err) {
    console.error(`[podcast] run ${runId}: its log line failed:`, err instanceof Error ? err.message : err);
  }
}
