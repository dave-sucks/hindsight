/**
 * daily-run-digest — one email per owner at 11 AM ET, summarising what
 * their analysts did this morning during the 10 AM MORNING_PLAN cron.
 *
 * Includes ONLY actions taken inside MORNING_PLAN runs that started in
 * the morning window today (Mon-Fri 7-11 AM ET):
 *
 *   - Bought / Shorted  — TradeDecision.decision = INITIATE
 *   - Sold   / Covered  — TradeDecision.decision = EXIT
 *   - Added              — TradeDecision.decision = ADD
 *   - Reduced            — TradeDecision.decision = PARTIAL_EXIT
 *   - Watch              — a WATCHING thesis this morning's run made
 *
 * Off-cycle activity (tactical runs, discovery runs, manual user runs,
 * automatic trigger sales) fires immediate emails
 * via place-trade / closeOpenPosition with the matching suppression rule
 * — so the digest and the per-trade emails partition the action space
 * cleanly with no double-notify. Hold and Pass decisions are skipped:
 * the user explicitly asked for "action ones" only.
 *
 * Analysts that ran but took no actions collapse to "No actions taken
 * this morning." Accounts with zero actions across all analysts get
 * skipped entirely.
 *
 * Gated on AgentConfig.emailAlerts. Recipients are every account member
 * subscribed to DAILY_DIGEST (all members by default; per-member opt-out
 * on /settings/team) — see lib/emails/recipients.ts.
 */
import { loadHoldingFloors } from "@/lib/trading/holding-floor";
import { positionCosts, soldPct } from "@/lib/trading/sale-result";
import { inngest } from "@/lib/inngest/client";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import { getEmailRecipients } from "@/lib/emails/recipients";
import { opinionSummary } from "@/lib/agent/thesis-narrative";
import {
  dailyRunDigestHtml,
  type DigestAnalyst,
  type DigestActionRow,
  type DigestActionKind,
} from "@/lib/emails/daily-run-digest";

function formatEtDate(now: Date = new Date()): string {
  return now.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "America/New_York",
  });
}

function formatNotional(qty: number, price: number): string {
  const n = qty * price;
  if (n >= 1000) {
    return `$${Math.round(n).toLocaleString()}`;
  }
  return `$${n.toFixed(2)}`;
}

export const dailyRunDigest = inngest.createFunction(
  {
    id: "daily-run-digest",
    name: "Daily Run Digest Email",
    concurrency: { limit: 1 },
    retries: 1,
  },
  // 11:00 AM ET Mon–Fri. Cron auto-adjusts for EDT/EST.
  { cron: "TZ=America/New_York 0 11 * * 1-5" },
  async ({ step }) => {
    // Look back 6h from the 11 AM ET fire time — comfortably covers the
    // 10 AM morning cron, no DST math required.
    const morningStart = new Date(Date.now() - 6 * 60 * 60 * 1000);
    const dateLabel = formatEtDate();

    type AnalystRow = { id: string; name: string; accountId: string };
    const analysts = (await step.run("load-analysts", async () => {
      return prisma.agentConfig.findMany({
        where: { emailAlerts: true, enabled: true },
        select: { id: true, name: true, accountId: true },
      });
    })) as AnalystRow[];

    if (analysts.length === 0) {
      return { skipped: true, reason: "no-analysts-opted-in" };
    }

    // Group analysts by Account — one email per account, regardless of analyst count.
    const byAccount = new Map<string, AnalystRow[]>();
    for (const a of analysts) {
      const existing = byAccount.get(a.accountId) ?? [];
      existing.push(a);
      byAccount.set(a.accountId, existing);
    }

    type GatheredDecision = {
      analystId: string;
      symbol: string;
      decision: string;
      position: {
        direction: string;
        quantity: number;
        avgCost: number;
        /** The buy's floor: the holding's own trigger, or the order's while the buy waits. */
        floor: number | null;
        closePrice: number | null;
        outcome: string | null;
        /** A sale's result over what the position bought (soldPct). */
        pct: number | null;
      } | null;
    };
    type GatheredWatchAdd = {
      analystId: string;
      symbol: string;
      reason: string;
    };

    const sent: string[] = [];
    const skipped: { accountId: string; reason: string }[] = [];

    for (const [accountId, ownerAnalysts] of byAccount) {
      const analystIds = ownerAnalysts.map((a) => a.id);

      const gatheredRaw = await step.run(`gather-${accountId}`, async () => {
        // 1. This morning's MORNING_PLAN runs for this account.
        const morningRuns = await prisma.researchRun.findMany({
          where: {
            accountId,
            agentConfigId: { in: analystIds },
            mode: "MORNING_PLAN",
            startedAt: { gte: morningStart },
          },
          select: { id: true },
        });
        const morningRunIds = (morningRuns as Array<{ id: string }>).map((r) => r.id);

        if (morningRunIds.length === 0) {
          return {
            decisions: [] as GatheredDecision[],
            watchAdds: [] as GatheredWatchAdd[],
          };
        }

        // 2. All decisions in those runs that map to an action chip.
        const decisionRows = await prisma.tradeDecision.findMany({
          where: {
            runId: { in: morningRunIds },
            decision: { in: ["INITIATE", "EXIT", "ADD", "PARTIAL_EXIT"] },
          },
          select: {
            analystId: true,
            symbol: true,
            decision: true,
            position: {
              select: {
                id: true,
                analystId: true,
                symbol: true,
                direction: true,
                quantity: true,
                avgCost: true,
                peakPrice: true,
                closePrice: true,
                outcome: true,
                realizedPnl: true,
                status: true,
                orders: { where: { intent: "OPEN" }, orderBy: { createdAt: "desc" }, take: 1, select: { floor: true, thesisId: true } },
              },
            },
          },
        });
        // A buy's floor is the holding's own trigger, on the thesis its order names (g-floor-copy); while the buy waits, the one its order names.
        const bought = decisionRows
          .filter((d) => d.decision === "INITIATE" && d.position)
          .map((d) => ({ ...d.position!, thesisId: d.position!.orders?.[0]?.thesisId ?? null }));
        const floors = bought.length ? await loadHoldingFloors(accountId, bought) : new Map<string, number | null>();
        const sold = decisionRows.flatMap((d) => (d.decision === "EXIT" && d.position ? [d.position.id] : []));
        const costs = sold.length ? await positionCosts(prisma, sold) : new Map<string, number>();
        const decisions: GatheredDecision[] = decisionRows.map((d) => ({
          analystId: d.analystId,
          symbol: d.symbol,
          decision: d.decision,
          position: d.position
            ? {
                direction: d.position.direction,
                quantity: d.position.quantity,
                avgCost: d.position.avgCost,
                floor: floors.get(d.position.id) ?? d.position.orders?.[0]?.floor ?? null,
                closePrice: d.position.closePrice,
                outcome: d.position.outcome,
                pct: d.position.status === "CLOSED" ? soldPct({ realizedPnl: d.position.realizedPnl, avgCost: d.position.avgCost, quantity: d.position.quantity }, costs.get(d.position.id)) : null,
              }
            : null,
        }));

        // 3. Watchlist items added by this morning's runs.
        //    Post-collapse: a "watchlist add" is a WATCHING Thesis CREATED
        //    in one of this morning's runs. Includes LONG/SHORT/PENDING
        //    WATCHING. PASS theses are ARCHIVED at write, not on the watchlist.
        const watchAddTheses = await prisma.thesis.findMany({
          where: {
            researchRunId: { in: morningRunIds },
            status: "WATCHING",
            researchRun: { agentConfigId: { in: analystIds } },
          },
          select: {
            ticker: true,
            outlookReason: true,
            coreBelief: true,
            researchRun: { select: { agentConfigId: true } },
          },
        });
        const watchAdds: GatheredWatchAdd[] = watchAddTheses
          .filter((t) => t.researchRun.agentConfigId !== null)
          .map((t) => ({
            analystId: t.researchRun.agentConfigId as string,
            symbol: t.ticker,
            reason: opinionSummary(t),
          }));

        return { decisions, watchAdds };
      });

      const gathered = gatheredRaw as {
        decisions: GatheredDecision[];
        watchAdds: GatheredWatchAdd[];
      };

      // Build per-analyst sections.
      const perAnalyst: DigestAnalyst[] = ownerAnalysts.map((a) => {
        const rows: DigestActionRow[] = [];

        for (const dec of gathered.decisions.filter((d) => d.analystId === a.id)) {
          const p = dec.position;
          if (!p) continue;
          const isLong = p.direction === "LONG";

          if (dec.decision === "INITIATE") {
            const kind: DigestActionKind = isLong ? "BOUGHT" : "SHORTED";
            const desc = [
              `${p.quantity.toLocaleString()} @ $${p.avgCost.toFixed(2)}`,
              formatNotional(p.quantity, p.avgCost),
              p.floor != null ? `floor $${p.floor.toFixed(2)}` : null,
            ]
              .filter(Boolean)
              .join(" · ");
            rows.push({ ticker: dec.symbol, kind, description: desc });
            continue;
          }

          if (dec.decision === "EXIT") {
            const kind: DigestActionKind = isLong ? "SOLD" : "COVERED";
            const close = p.closePrice ?? p.avgCost;
            const pct = p.pct == null ? "—" : `${p.pct >= 0 ? "+" : ""}${p.pct.toFixed(1)}%`;
            const outcome = p.outcome ?? "BREAKEVEN";
            const desc = `${outcome} · ${pct} · ${p.quantity.toLocaleString()} @ $${close.toFixed(2)}`;
            rows.push({ ticker: dec.symbol, kind, description: desc });
            continue;
          }

          if (dec.decision === "ADD") {
            rows.push({
              ticker: dec.symbol,
              kind: "ADDED",
              description: `Scaled in · ${p.quantity.toLocaleString()} shares now @ avg $${p.avgCost.toFixed(2)}`,
            });
            continue;
          }

          if (dec.decision === "PARTIAL_EXIT") {
            rows.push({
              ticker: dec.symbol,
              kind: "REDUCED",
              description: `Partial close · ${p.quantity.toLocaleString()} shares remaining @ avg $${p.avgCost.toFixed(2)}`,
            });
            continue;
          }
        }

        for (const w of gathered.watchAdds.filter((x) => x.analystId === a.id)) {
          const reasonPart =
            w.reason && w.reason.length > 0
              ? ` · ${w.reason.length > 80 ? w.reason.slice(0, 77) + "…" : w.reason}`
              : "";
          rows.push({
            ticker: w.symbol,
            kind: "WATCH",
            description: `Added to watchlist${reasonPart}`,
          });
        }

        return { analystName: a.name, actions: rows };
      });

      const totalActions = perAnalyst.reduce((s, x) => s + x.actions.length, 0);
      if (totalActions === 0) {
        skipped.push({ accountId, reason: "no-activity" });
        continue;
      }

      type EmailResult = { sent: boolean; reason?: string; to?: string };
      const resultRaw = await step.run(`email-${accountId}`, async () => {
        // Every member subscribed to DAILY_DIGEST (all members by default).
        const recipients = await getEmailRecipients(accountId, "DAILY_DIGEST");
        if (recipients.length === 0) {
          const r: EmailResult = { sent: false, reason: "no-recipients" };
          return r;
        }
        const subject = `Morning Run Digest — ${dateLabel}`;
        const html = dailyRunDigestHtml({
          date: dateLabel,
          analysts: perAnalyst,
        });
        const results = await Promise.all(
          recipients.map((to) => sendEmail({ to, subject, html })),
        );
        const ok = results.some(Boolean);
        const r: EmailResult = ok
          ? { sent: true, to: recipients.join(", ") }
          : { sent: false, reason: "send-rejected", to: recipients.join(", ") };
        return r;
      });

      const result = resultRaw as EmailResult;
      if (result.sent) sent.push(accountId);
      else skipped.push({ accountId, reason: result.reason ?? "send-failed" });
    }

    return { sent: sent.length, skipped };
  },
);
