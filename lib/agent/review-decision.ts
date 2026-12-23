/**
 * What a review decided, saved when its run completes (`endRun`,
 * lib/agent/run-end.ts), from what the run did. The agent is asked for
 * nothing. It sits on the line the review ended with (`ThesisUpdate.decision`):
 * its verdict's, or, when the review ended the watch or passed, that change's
 * own line, since those take a reason and no verdict. Activity titles the
 * review with it; no agent reads it.
 */
import { prisma } from "@/lib/prisma";
import { ordersWithdrawnByRun, runOrders } from "@/lib/proposals/run-orders";
import { refusalReason, TRADE_TOOLS, tradeOfTool } from "@/lib/portfolio/attempt-outcomes";

export type ReviewDecision = "BUY" | "ADD" | "TRIM" | "SELL" | "STOP_WATCHING" | "PASS" | "HOLD" | "KEEP_WATCHING";

export const DECISION_OF_INTENT: Readonly<Record<string, ReviewDecision>> = { OPEN: "BUY", ADD: "ADD", PARTIAL_CLOSE: "TRIM", CLOSE: "SELL" };

/** What a run did on one stock. */
export interface ReviewFacts {
  /** The stock's status as the run left it. */
  status: string;
  /** The run ended the watch, or passed on the stock. */
  ended: "STOP_WATCHING" | "PASS" | null;
  /** The intent of the newest trade the run made and did not take back. */
  traded: string | null;
  /** The newest trade the tool refused and the run never landed. */
  refused: { decision: ReviewDecision; reason: string } | null;
  /** A trade another run made still waits. */
  waiting: boolean;
}

/** The decision, or null when the review made none: a trade it left waiting is the decision of the run that made it. */
export function decisionOf(f: ReviewFacts): { decision: ReviewDecision; refused: string | null } | null {
  const made = f.ended ?? (f.traded ? DECISION_OF_INTENT[f.traded] : null);
  if (made) return { decision: made, refused: null };
  if (f.refused) return { decision: f.refused.decision, refused: f.refused.reason };
  if (f.waiting) return null;
  if (f.status === "HOLDING") return { decision: "HOLD", refused: null };
  if (f.status === "WATCHING" || f.status === "PROMOTED") return { decision: "KEEP_WATCHING", refused: null };
  return null;
}

/** Whether a line ended the watch or passed on the stock, from the status it saved. */
export function endedBy(fieldChanges: unknown): "STOP_WATCHING" | "PASS" | null {
  const fc = fieldChanges as { status?: { to?: unknown }; retiredReason?: { to?: unknown } } | null;
  if (fc?.status?.to === "PASSED") return "PASS";
  return fc?.status?.to === "RETIRED" && fc.retiredReason?.to === "DROPPED" ? "STOP_WATCHING" : null;
}

/** Saves the decision of every review the run ended. Never throws: a lost decision is logged and the run's ending stands. Safe to run twice. */
export async function saveReviewDecisions(runId: string): Promise<void> {
  try {
    const lines = await prisma.thesisUpdate.findMany({
      where: { runId },
      orderBy: { timestamp: "desc" },
      select: { id: true, thesisId: true, verdict: true, fieldChanges: true },
    });
    const reviews = new Map<string, { lineId: string; ended: ReviewFacts["ended"] }>();
    for (const thesisId of new Set(lines.map((l) => l.thesisId))) {
      const mine = lines.filter((l) => l.thesisId === thesisId);
      // The run's last change of status is the one that stands.
      const change = mine.find((l) => (l.fieldChanges as { status?: unknown } | null)?.status);
      const ended = change ? endedBy(change.fieldChanges) : null;
      const line = mine.find((l) => l.verdict != null) ?? (ended ? change : undefined);
      if (line) reviews.set(thesisId, { lineId: line.id, ended });
    }
    if (reviews.size === 0) return;

    const ids = [...reviews.keys()];
    const [theses, made, withdrawn, refusals, waiting] = await Promise.all([
      prisma.thesis.findMany({ where: { id: { in: ids } }, select: { id: true, ticker: true, status: true } }),
      runOrders(runId),
      ordersWithdrawnByRun(runId),
      prisma.gateRejection.findMany({
        where: { runId, resolvedAt: null, tool: { in: TRADE_TOOLS } },
        orderBy: { createdAt: "desc" },
        select: { tool: true, ticker: true, summary: true, detail: true },
      }),
      prisma.order.findMany({
        where: { thesisId: { in: ids }, status: { in: ["AWAITING_APPROVAL", "PENDING"] }, intent: { in: Object.keys(DECISION_OF_INTENT) } },
        select: { thesisId: true },
      }),
    ]);

    for (const t of theses) {
      const review = reviews.get(t.id)!;
      const trade = made.find((o) => o.thesisId === t.id && o.intent != null && o.intent in DECISION_OF_INTENT && !withdrawn.has(o.id));
      const refusal = refusals.find((r) => r.ticker?.toUpperCase() === t.ticker.toUpperCase());
      const refused = refusal ? (tradeOfTool(refusal.tool) as ReviewDecision | null) : null;
      const out = decisionOf({
        status: t.status,
        ended: review.ended,
        traded: trade?.intent ?? null,
        refused: refusal && refused ? { decision: refused, reason: refusalReason(refusal) } : null,
        waiting: waiting.some((o) => o.thesisId === t.id),
      });
      if (out) await prisma.thesisUpdate.update({ where: { id: review.lineId }, data: { decision: out.decision, decisionRefused: out.refused } });
    }
  } catch (err) {
    console.error(`[review-decision] run ${runId}'s decisions couldn't be saved:`, err instanceof Error ? err.message : err);
  }
}
