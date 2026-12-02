/**
 * Proposal expiry — terminal-state cleanup for Trade-as-Proposal.
 *
 * Since 2026-12-01 no proposal is staged with a deadline (staged.ts): this
 * sweeps the rows staged before then, and a manual order whose send never
 * finished (PROPOSAL_TTL_MS).
 *
 * Every 30 min, around the clock, find every
 * Order(AWAITING_APPROVAL, expiresAt < now) and:
 *   - flip Order.status → EXPIRED
 *   - for OPEN intent: flip Position(PENDING_APPROVAL → CANCELLED) so the
 *     portfolio stops carrying the phantom (no real Alpaca holding ever
 *     existed for it)
 *   - write ThesisUpdate(type='PROPOSAL_EXPIRED') with the stock's price
 *     then, so the agent reads the expiry on its next run and can re-propose
 *
 * 30 min is the right granularity: 24h default expiry × 48 cron ticks per
 * day means we never leave an expired proposal more than 30 min past its
 * deadline. It used to keep reconcile-orders' weekday 4 AM–8 PM hours; a
 * proposal lapses by the clock, so a Friday-afternoon ask lapsed Saturday
 * and stayed "waiting" in the record (and on the Proposals list) until
 * Monday 4 AM, while the card had already dropped its Review button
 * (2026-10-31: seven sales). Nights and weekends count.
 *
 * See docs/plans/TRADE_AS_PROPOSAL.md §5.8 + §8.4.
 */

import { inngest } from "@/lib/inngest/client";
import { prisma } from "@/lib/prisma";
import { writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { findRelatedThesisId } from "@/lib/proposals/execute";
import { getLiveQuotes } from "@/lib/market-data/live-quote";
import { readPrice } from "@/lib/market-data/quote-age";

// Every 30 min, every day — a proposal lapses 24 h after it is made, by the
// clock, so nights and weekends count.
const THIRTY_MIN_CRON = "TZ=America/New_York */30 * * * *";

export const proposalExpiry = inngest.createFunction(
  {
    id: "proposal-expiry",
    name: "Proposal Expiry Cron",
    retries: 0,
  },
  { cron: THIRTY_MIN_CRON },
  async ({ step }) => {
    const now = new Date();

    // 1. Find expired proposals.
    const expired = await step.run("fetch-expired", async () => {
      return prisma.order.findMany({
        where: {
          status: "AWAITING_APPROVAL",
          expiresAt: { lt: now },
        },
        select: {
          id: true,
          positionId: true,
          symbol: true,
          intent: true,
          expiresAt: true,
          quantity: true,
          rationale: true,
          position: {
            select: {
              id: true,
              status: true,
              analystId: true,
              accountId: true,
            },
          },
        },
      });
    });

    if (expired.length === 0) {
      return { checked: 0, expired: 0 };
    }

    // Each stock's price as its proposals lapse, in one quote call; none without a quote.
    const prices = await step.run("price-expired", async () => {
      const quotes = await getLiveQuotes(expired.map((o) => o.symbol), { caller: "other", now });
      return Object.fromEntries(expired.map((o) => [o.symbol, readPrice({ ticker: o.symbol, quote: quotes[o.symbol.toUpperCase()]?.quote, now }).price]));
    });

    let flippedOrders = 0;
    let cancelledPositions = 0;
    let auditFailures = 0;

    // 2. For each expired proposal: flip the Order to EXPIRED, cancel the
    //    Position for OPEN intent, write the ThesisUpdate audit row.
    //    One step per order so a single failure doesn't block the rest.
    for (const order of expired) {
      await step.run(`expire-${order.id}`, async () => {
        const intent = (order.intent ?? "OPEN") as
          | "OPEN"
          | "ADD"
          | "CLOSE"
          | "PARTIAL_CLOSE";

        await prisma.$transaction(async (tx) => {
          await tx.order.update({
            where: { id: order.id, status: "AWAITING_APPROVAL" },
            data: { status: "EXPIRED" },
          });
          flippedOrders++;

          // Buy proposals leave a Position(PENDING_APPROVAL) row. Cancel
          // it so the portfolio queries stop seeing it. For close/add/trim
          // the Position is already OPEN and stays OPEN — only the order
          // expires.
          if (
            intent === "OPEN" &&
            order.position.status === "PENDING_APPROVAL"
          ) {
            await tx.position.update({
              where: { id: order.positionId },
              data: {
                status: "CANCELLED",
                closedAt: now,
                closeReason: "MANUAL",
              },
            });
            cancelledPositions++;
          }

          await tx.positionEvent.create({
            data: {
              positionId: order.positionId,
              eventType: intent === "OPEN" ? "CLOSED" : "PRICE_CHECK",
              description: `Proposal expired without user decision (orderId=${order.id.slice(0, 8)}, intent=${intent}).`,
              priceAt: null,
            },
          });
        });

        // Write the ThesisUpdate audit OUTSIDE the position-update tx —
        // failures here shouldn't block the expiry flip. A line with a title
        // and no paragraph: the agents read the lapse off the order itself
        // (work-inputs.ts), and the reason stays on the order.
        try {
          // Shared lookup with approve/reject — live statuses first, then
          // most-recent of any status. The old inline live-only query
          // silently skipped the write whenever the thesis had already
          // retired (same family as the ~78% PROPOSAL_* drop).
          const thesisId = await findRelatedThesisId(
            order.position.analystId,
            order.symbol,
          );
          await writeThesisUpdate({
            thesisId,
            type: "PROPOSAL_EXPIRED",
            summary: `${intent} proposal on ${order.symbol} expired without user decision`,
            priceAtTime: prices[order.symbol] ?? null,
            fieldChanges: {
              proposal: {
                from: { orderId: order.id, status: "AWAITING_APPROVAL" },
                to: {
                  orderId: order.id,
                  status: "EXPIRED",
                  intent,
                  quantity: order.quantity,
                  expiredAt: now.toISOString(),
                },
              },
            },
          });
        } catch (err) {
          auditFailures++;
          console.warn(
            `[proposal-expiry] ThesisUpdate(PROPOSAL_EXPIRED) failed for order ${order.id}:`,
            err instanceof Error ? err.message : err,
          );
        }
      });
    }

    return {
      checked: expired.length,
      expired: flippedOrders,
      cancelledPositions,
      auditFailures,
    };
  },
);
