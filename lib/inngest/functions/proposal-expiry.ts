/**
 * Proposal expiry — a card's wait runs out.
 *
 * Every card waits the owner's number of trading days and ends at that day's
 * close (lib/proposals/card-life.ts); a manual order whose send never finished
 * lapses after PROPOSAL_TTL_MS. A card staged before the owner's wait
 * (2026-12-05) with no end gets one on the first sweep: the full wait from then,
 * so no card he was weighing ends the moment the rule arrives.
 *
 * Every 30 min, around the clock, find every
 * Order(AWAITING_APPROVAL, expiresAt < now) and:
 *   - flip Order.status → EXPIRED
 *   - for OPEN intent: flip Position(PENDING_APPROVAL → CANCELLED) so the
 *     portfolio stops carrying the phantom (no real Alpaca holding ever
 *     existed for it)
 *   - write ThesisUpdate(type='PROPOSAL_EXPIRED') with the stock's price
 *     then, so the agent reads the expiry on its next run and can re-propose
 *   - email the owner that the card ran out unanswered
 *
 * Every 30 minutes, around the clock: a card ends by 4:30 PM ET on its last
 * day, and a manual order's lapse can fall at any hour.
 *
 * See docs/plans/TRADE_AS_PROPOSAL.md §5.8 + §8.4.
 */

import { inngest } from "@/lib/inngest/client";
import { prisma } from "@/lib/prisma";
import { writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { findRelatedThesisId } from "@/lib/proposals/execute";
import { getLiveQuotes } from "@/lib/market-data/live-quote";
import { readPrice } from "@/lib/market-data/quote-age";
import { CARD_WAIT_DAYS_DEFAULT, cardEndsAt } from "@/lib/proposals/card-life";
import { sendCardEndedEmail } from "@/lib/emails/card-ended";

// Every 30 min, every day: a card ends at a close, so it lapses by 4:30 PM ET.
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

    // 0. A card staged with no end (before 2026-12-05) gets the owner's full wait from now.
    await step.run("end-unended", async () => {
      const unended = await prisma.order.findMany({ where: { status: "AWAITING_APPROVAL", expiresAt: null }, select: { id: true, positionId: true } });
      if (unended.length === 0) return 0;
      const positions = await prisma.position.findMany({ where: { id: { in: unended.map((o) => o.positionId) } }, select: { id: true, accountId: true } });
      const accountOf = new Map(positions.map((p) => [p.id, p.accountId]));
      const accounts = await prisma.account.findMany({ where: { id: { in: [...new Set(positions.map((p) => p.accountId))] } }, select: { id: true, cardWaitDays: true } });
      const days = new Map(accounts.map((a) => [a.id, a.cardWaitDays]));
      for (const o of unended) {
        const expiresAt = cardEndsAt(now, days.get(accountOf.get(o.positionId) ?? "") ?? CARD_WAIT_DAYS_DEFAULT);
        await prisma.order.updateMany({ where: { id: o.id, status: "AWAITING_APPROVAL", expiresAt: null }, data: { expiresAt } });
      }
      return unended.length;
    });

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
          proposedAt: true,
          userId: true,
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

      // A card the owner saw ran out unanswered: he is told (a manual order's unfinished send was never a card).
      if (order.proposedAt != null) {
        await step.run(`tell-${order.id}`, async () => {
          const held = await prisma.position.findUnique({ where: { id: order.positionId }, select: { accountId: true } });
          if (!held) return false;
          return sendCardEndedEmail({ accountId: held.accountId, userId: order.userId, ticker: order.symbol, intent: order.intent, quantity: Number(order.quantity) }).catch((e) => {
            console.warn(`[proposal-expiry] the email for ${order.symbol}'s ended card didn't send:`, e instanceof Error ? e.message : e);
            return false;
          });
        });
      }
    }

    return {
      checked: expired.length,
      expired: flippedOrders,
      cancelledPositions,
      auditFailures,
    };
  },
);
