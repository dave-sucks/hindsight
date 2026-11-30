import { inngest } from "@/lib/inngest/client";
import { prisma } from "@/lib/prisma";
import { generateText } from "ai";
import { openai } from "@ai-sdk/openai";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function daysBetween(from: string | Date, to: string | Date | null): number {
  const start = new Date(from).getTime();
  const end = to ? new Date(to).getTime() : Date.now();
  return Math.round((end - start) / (1000 * 60 * 60 * 24));
}

// ─── Inngest function ─────────────────────────────────────────────────────────

export const evaluateTrade = inngest.createFunction(
  {
    id: "evaluate-trade",
    name: "Post-Trade Agent Evaluation",
    // Don't retry — evaluation is best-effort and trade is already closed
    retries: 1,
  },
  { event: "trade/closed" },
  async ({ event, step }) => {
    const { positionId } = event.data as { positionId: string };

    // Step 1: Fetch position + thesis from DB. Selects the structured
    // belief fields (coreBelief / kpis / the opinion) so
    // the GPT-4o post-mortem can grade against the falsifiable claim,
    // not just the trade rationale. Pre-this-PR the eval saw only the
    // narrative, so it couldn't tell when a KPI broke under it.
    const position = await step.run("fetch-position", async () => {
      return prisma.position.findUnique({
        where: { id: positionId },
        include: {
          decisions: {
            take: 1,
            include: {
              thesis: {
                select: {
                  sourceSignalIds: true,
                  coreBelief: true,
                  kpis: true,
                  outlookReason: true,
                  horizon: true,
                  direction: true,
                },
              },
            },
          },
        },
      });
    });

    if (!position) {
      return { skipped: true, reason: "position-not-found" };
    }

    if (!position.closePrice || !position.outcome) {
      return { skipped: true, reason: "position-not-closed" };
    }

    // Write it once. Two senders now ask for the write-up — the fill itself
    // (closeTrade.actions, reconcile-orders) and the 5pm sweep as a backstop
    // — so the "only once" rule lives here, at the one consumer, instead of
    // each sender having to know what the others already sent (DAV-304).
    if (position.agentEvaluation != null) {
      return { skipped: true, reason: "already-evaluated" };
    }

    const thesis = position.decisions[0]?.thesis;

    // Step 2: GPT-4o evaluation (direct call, no Railway dependency)
    const evaluation = await step.run("run-evaluation", async () => {
      const holdDays = daysBetween(position.openedAt as unknown as string, position.closedAt as unknown as string | null);
      const pnlPct = ((Number(position.closePrice) - Number(position.avgCost)) / Number(position.avgCost) * 100).toFixed(2);

      // Belief block — the structured claim the agent committed to at
      // mint time. Lets the evaluator distinguish "thesis correct, exit
      // timing was off" from "thesis broken, lucky we got out." Falls
      // through gracefully on legacy theses with empty fields.
      const beliefBlock = (() => {
        if (!thesis) return "";
        const lines: string[] = [];
        if (thesis.horizon) lines.push(`Horizon: ${thesis.horizon}`);
        if (thesis.coreBelief) lines.push(`\nCore belief: ${thesis.coreBelief}`);
        if (thesis.kpis?.length) {
          lines.push(`\nKPIs (each with the reading that says on track and the reading that says wrong):`);
          for (const k of thesis.kpis) lines.push(`- ${k}`);
        }
        if (thesis.outlookReason) lines.push(`\nThe analyst's last opinion at the price then:\n${thesis.outlookReason}`);
        return lines.length > 0 ? `\n\n${lines.join("\n")}` : "";
      })();

      const { text } = await generateText({
        // 2026-06-15 — gpt-4o → gpt-4o-mini cost swap. Post-trade post-mortem
        // is a summary, not a decision. docs/plans/OPENAI_COST_REDUCTION.md #3.
        model: openai("gpt-4o-mini"),
        system:
          "You are a trading coach evaluating closed trades. Be honest and constructive: what the analyst got right, what they missed, and what they should learn. " +
          "When the thesis has a belief and KPIs, grade the trade against them, not only its result: did each KPI stay on track while we held the stock, or did one break? " +
          "A profit on a belief that had already broken is still a lesson: the right result for the wrong reasons. " +
          "Keep it to 3-4 paragraphs.",
        prompt: `Evaluate this closed trade:

Ticker: ${position.symbol}
Direction: ${position.direction}
Entry: $${position.avgCost}
Exit: $${position.closePrice}
P&L: ${pnlPct}%
Outcome: ${position.outcome}
Close reason: ${position.closeReason ?? "MANUAL"}
Hold duration: ${holdDays} days${beliefBlock}

Write an honest post-trade evaluation. Was the belief right: did each KPI stay on track while we held it, or did one break? Was the size right? What should the analyst learn from this trade?`,
        maxOutputTokens: 500,
      });

      return text;
    });

    // Step 3: Store evaluation + write EVALUATED PositionEvent
    await step.run("store-evaluation", async () => {
      await prisma.position.update({
        where: { id: positionId },
        data: { agentEvaluation: evaluation },
      });

      await prisma.positionEvent.create({
        data: {
          positionId,
          eventType: "EVALUATED",
          description: evaluation,
          priceAt: null,
          pnlAt: null,
        },
      });
    });

    // Step 4: Walk Thesis → Signal → Monitor and update per-monitor ROI counters.
    // Credits/debits every Monitor whose signal informed this thesis with a
    // win/loss and recomputes successScore. Historical theses with empty
    // sourceSignalIds or signals with null monitorId skip silently.
    const monitorUpdate = await step.run("update-monitor-outcomes", async () => {
      const signalIds = thesis?.sourceSignalIds ?? [];
      if (signalIds.length === 0) {
        return { skipped: true, reason: "no-source-signals" };
      }

      const signals = await prisma.signal.findMany({
        where: { id: { in: signalIds } },
        select: { monitorId: true },
      });

      const monitorIds = Array.from(
        new Set(signals.map((s) => s.monitorId).filter((id): id is string => !!id))
      );

      if (monitorIds.length === 0) {
        return { skipped: true, reason: "no-monitor-linked-signals" };
      }

      const outcome = position.outcome;
      const isWin = outcome === "WIN";
      const isLoss = outcome === "LOSS";
      const now = new Date();

      const updated: Array<{ monitorId: string; successScore: number; tradesSourced: number }> = [];

      // Per-monitor update — recompute successScore from the new totals inside
      // a transaction so concurrent closes don't stomp each other.
      for (const monitorId of monitorIds) {
        const result = await prisma.$transaction(async (tx) => {
          const bumped = await tx.monitor.update({
            where: { id: monitorId },
            data: {
              tradesSourced: { increment: 1 },
              winsSourced: { increment: isWin ? 1 : 0 },
              lossesSourced: { increment: isLoss ? 1 : 0 },
              lastOutcomeAt: now,
            },
            select: {
              tradesSourced: true,
              winsSourced: true,
              lossesSourced: true,
            },
          });
          const successScore = bumped.tradesSourced > 0
            ? (bumped.winsSourced - bumped.lossesSourced) / bumped.tradesSourced
            : null;
          await tx.monitor.update({
            where: { id: monitorId },
            data: { successScore },
          });
          return { successScore: successScore ?? 0, tradesSourced: bumped.tradesSourced };
        });
        updated.push({ monitorId, ...result });
      }

      return { monitorsUpdated: updated.length, details: updated };
    });

    return { positionId, evaluated: true, monitorUpdate };
  }
);
