/**
 * Thesis lifecycle flips at proposal-approval time.
 *
 * When the user clicks Approve on a buy proposal, the thesis should flip
 * WATCHING / PROMOTED → ACTIVE (mirroring place_trade's inline flips at
 * place-trade.ts:802-874). When the user clicks Approve on a close
 * proposal, the thesis should flip ACTIVE → CLOSED (mirroring
 * close-position.ts).
 *
 * Without these, an approved buy leaves the thesis stuck in WATCHING and
 * an approved close leaves it stuck in ACTIVE — confusing the next
 * agent run, which sees an open position with no matching thesis state.
 *
 * Both helpers mirror the existing inline logic from the non-proposal
 * path so the resulting Thesis + ThesisUpdate rows look identical
 * regardless of whether the trade ran through approval or fired direct.
 *
 * See docs/plans/TRADE_AS_PROPOSAL.md.
 */

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { typedPriceOf } from "@/lib/agent/triggers/price-levels";
import { parseTriggersResilient } from "@/lib/agent/triggers/schema";
import {
  acceptedOps,
  addedTriggerRationale,
  applyTriggerOps,
  type TriggerOp,
} from "@/lib/agent/triggers/ops";
import type { Trigger } from "@/lib/agent/triggers/types";
import { autoStopOps, loadAutoStop } from "@/lib/trading/auto-stop";

/**
 * Promote the WATCHING / PROMOTED thesis on (analystId, ticker) to HOLDING.
 * The stock keeps its triggers; the buy comes off (armHeldLadderOnFill).
 *
 * Mirrors place_trade.ts:802-874. Idempotent — if no WATCHING / PROMOTED
 * thesis is found (e.g. the agent already flipped it manually), no-op.
 * Failures are logged but never re-thrown — a thesis-flip miss should not
 * block the approval itself.
 */
export async function promoteThesisOnApproval(opts: {
  analystId: string;
  ticker: string;
  positionId: string;
  entryPrice: number;
  /** Null: the order named none (a buy placed by hand) — the thesis keeps its own. */
  targetPrice: number | null;
  stopLoss: number | null;
  /** The stop was typed on the Trade ticket: the floor it writes is the owner's. */
  stopIsOwners?: boolean;
  /** The analyst's reason for the proposal's sell price, when you approved that price. */
  stopReason?: string | null;
  runId?: string | null;
}): Promise<void> {
  // WATCHING or PROMOTED → HOLDING. One shared implementation with place_trade; see armHeldLadderOnFill below.
  await armHeldLadderOnFill({
    analystId: opts.analystId,
    ticker: opts.ticker,
    fillPrice: opts.entryPrice,
    targetPrice: opts.targetPrice,
    stopLoss: opts.stopLoss,
    stopIsOwners: opts.stopIsOwners,
    stopReason: opts.stopReason,
    positionId: opts.positionId,
    runId: opts.runId ?? null,
    via: "approved proposal",
  });
}

/**
 * Arm the held-side ladder when a buy fills.
 *
 * ONE implementation, two callers: `place_trade` (paper, immediate fill) and
 * `promoteThesisOnApproval` (live, on the principal's approval). They used to
 * be two ~50-line copies, and the copies drifted (DAV-220, collapsed
 * 2026-08-27).
 *
 * What it does — as trigger ops, never a rewrite (DAV-242; DAV-234 is
 * what a rewrite cost: ASML's $2,800 target and four reviews, gone on the
 * fill):
 *   - finds the analyst's newest WATCHING thesis on the ticker
 *   - the watch triggers come off: the buy trigger(s) — you can't buy what
 *     you already hold (GAPS A2 found 35/36 ENTER tactical runs were on
 *     already-held tickers) — the Stop watching triggers, and every trigger
 *     written from the playbook's watch triggers (`playbook: "WATCH"`). A
 *     trigger written by hand stays
 *   - writes "Sell if below $X" at the approved sell price (the order's
 *     stopLoss): the analyst's, with its reason, from the proposal; yours
 *     from the Trade ticket. A watch trigger never becomes the sale. The
 *     Trade ticket's upside price (targetPrice) goes on as a price trigger
 *   - with "stop when buying" on, puts the sale floor that % under the buy
 *     price; a tighter analyst floor stays as a review line (lib/trading/auto-stop.ts)
 *   - flips WATCHING → HOLDING and writes the STATUS_CHANGED audit row,
 *     one line per op
 *
 * The playbook's other holding triggers are not stamped here: the run after
 * the fill puts them on, tailored to the stock (lib/proposals/after-buy.ts).
 *
 * Fail-soft: a throw is logged, never rethrown — a ladder problem must not
 * roll back a filled trade.
 */
export async function armHeldLadderOnFill(opts: {
  analystId: string;
  ticker: string;
  /** The fill, or on an approval the price then (the fill corrects it). Stop when buying measures from it. */
  fillPrice: number;
  /** Null leaves the thesis's own target / floor trigger as it is. */
  targetPrice: number | null;
  stopLoss: number | null;
  /** The stop was typed on the Trade ticket: the floor it writes is the owner's. */
  stopIsOwners?: boolean;
  /** Why the sell price is there: the analyst's words, the note on the "Sell if below" trigger. */
  stopReason?: string | null;
  positionId: string;
  runId?: string | null;
  /** Where the fill came from — used only in the audit row's wording. */
  via: "place_trade" | "approved proposal" | "its fill";
}): Promise<void> {
  try {
    // A promoted row (re-entered on the first live run) is the one bought, else the newest watch. Either way
    // its buy and Stop watching lines come off below: there is no watch left to end.
    const find = (status: "PROMOTED" | "WATCHING") =>
      prisma.thesis.findFirst({
        where: { ticker: opts.ticker, status, researchRun: { agentConfigId: opts.analystId } },
        orderBy: { createdAt: "desc" },
        select: { id: true, status: true, direction: true, triggers: true },
      });
    const watchingThesis = (await find("PROMOTED")) ?? (await find("WATCHING"));
    if (!watchingThesis) return;

    const stored = parseTriggersResilient(watchingThesis.triggers).triggers as Trigger[];
    // At the fill the watch triggers come off and the floor goes on; the holding's other triggers are the after-buy run's (after-buy.ts).
    const watchTriggers = (t: Trigger) => t.action === "ENTER" || t.action === "STOP_WATCHING" || t.playbook === "WATCH";
    // The sale is the price the buy came with: yours from the Trade ticket, or the analyst's with its
    // reason. None named (an Auto-buy) writes none — never the entry, which would arm a sale at the buy price.
    const chooser = opts.stopIsOwners ? "PRINCIPAL" : opts.stopReason?.trim() ? "AGENT" : null;
    const floorOp: TriggerOp[] =
      opts.stopLoss != null
        ? [{ op: "level", slot: "FLOOR", price: opts.stopLoss, rationale: chooser === "PRINCIPAL" ? addedTriggerRationale("EXIT", { watch: "price", is: "below", value: opts.stopLoss }) : opts.stopReason?.trim() }]
        : [];
    // Each trigger is written by whoever chose it, so it reads as theirs.
    const byActor: Array<["SYSTEM" | "AGENT" | "PRINCIPAL", TriggerOp[]]> = [
      [
        "SYSTEM",
        [
          ...stored.filter(watchTriggers).map((t) => ({ op: "remove" as const, id: t.id })),
          ...(chooser ? [] : floorOp),
          ...(opts.targetPrice != null ? [{ op: "level" as const, slot: "TARGET" as const, price: opts.targetPrice }] : []),
        ],
      ],
      ["AGENT", chooser === "AGENT" ? floorOp : []],
      ["PRINCIPAL", chooser === "PRINCIPAL" ? floorOp : []],
    ];
    let applied: { triggers: Trigger[]; results: ReturnType<typeof applyTriggerOps>["results"] } = { triggers: stored, results: [] };
    for (const [actor, ops] of byActor) {
      if (!ops.length) continue;
      const r = applyTriggerOps({ stored: applied.triggers, ops, direction: watchingThesis.direction, status: "HOLDING", actor, mintId: () => randomUUID() });
      applied = { triggers: r.triggers, results: [...applied.results, ...r.results] };
    }
    // Stop when buying: read against the floor the buy just set.
    const stopOps = autoStopOps({
      triggers: applied.triggers,
      direction: watchingThesis.direction,
      buyPrice: opts.fillPrice,
      setting: await loadAutoStop(opts.analystId),
    });
    const stopped = stopOps.length
      ? applyTriggerOps({ stored: applied.triggers, ops: stopOps, direction: watchingThesis.direction, status: "HOLDING", actor: "SYSTEM", mintId: () => randomUUID() })
      : null;
    const nextTriggers = stopped?.triggers ?? applied.triggers;
    const results = [...applied.results, ...(stopped?.results ?? [])];
    for (const r of stopped?.results ?? []) if (!r.ok) console.warn(`[armHeldLadderOnFill] ${opts.ticker}: stop when buying not set — ${r.reason}`);

    await prisma.thesis.update({
      where: { id: watchingThesis.id },
      data: {
        status: "HOLDING",
        promotedAt: null,
        triggers: nextTriggers as unknown as object,
      },
    });
    // A floor the setting moved is mirrored onto the position, as an owner's edit is.
    if (stopped?.results.some((r) => r.ok)) {
      // The sale the setting wrote is its first op; its price is the position's sell price.
      const sale = stopOps[0];
      const floor = sale && (sale.op === "add" || sale.op === "replace") ? typedPriceOf(sale.trigger) : null;
      await prisma.position.updateMany({ where: { id: opts.positionId }, data: { stopLoss: floor } });
    }
    await prisma.thesisUpdate.create({
      data: {
        thesisId: watchingThesis.id,
        type: "STATUS_CHANGED",
        summary: `Promoted ${opts.ticker} ${watchingThesis.direction} ${watchingThesis.status} → HOLDING on ${opts.via}`,
        fieldChanges: {
          status: { from: watchingThesis.status, to: "HOLDING" },
          triggerOps: { from: null, to: acceptedOps(results) },
        },
        runId: opts.runId ?? null,
        tradeId: opts.positionId,
        // The price the buy was made at: stop when buying set its sale under it, and the fill moves it from here.
        priceAtTime: opts.fillPrice,
      },
    });
  } catch (err) {
    console.warn(
      `[armHeldLadderOnFill] ${opts.ticker} → HOLDING flip failed:`,
      err instanceof Error ? err.message : err,
    );
  }
}

/**
 * Flip the ACTIVE thesis on (analystId, ticker) to CLOSED and write the
 * status-change audit row. The single shared chokepoint for "a position
 * truly closed → reflect it on the paired thesis," used by:
 *
 *   • closeOpenPosition's FILLED-close branch (lib/actions/closeTrade.actions.ts)
 *     — every direct close that actually fills now (agent close_position,
 *     an Auto-sell, and manual UI closes) routes through there, so they all flip identically.
 *   • closeThesisOnApproval (below) — the approval path, when an
 *     AWAITING_APPROVAL close proposal is later approved.
 *   • reconcile-orders' moveStockOffHolding — a sale whose fill came after
 *     the sender stopped waiting (the Close button while the market is shut).
 *
 * Audit row type stays `CLOSED` (not STATUS_CHANGED): the dashboard activity
 * feed + run-summary bucket the close on `type === "CLOSED"`, and the
 * tactical-run close-out gate accepts any non-TRIGGER_FIRED row. The
 * fieldChanges payload carries the ACTIVE→CLOSED status delta.
 *
 * Idempotent — if no matching ACTIVE thesis is found (already flipped, or
 * the close path's tool already handled it), it no-ops. Failures are logged
 * but never re-thrown: a thesis-flip miss must not roll back a fill that
 * already happened. The next agent run recovers via get_theses.
 *
 * Every sale retires the thesis as SOLD, whatever its label: the next morning
 * run's Just sold look decides whether it is watched again (watch_again) or
 * let go (lib/agent/sold-review.ts). Code never puts a sold stock back on
 * watch itself.
 *
 * P1-18: before this was wired into closeOpenPosition, a price-monitor
 * trailing-stop close on an approval-OFF book closed the Position but left
 * the paired thesis ACTIVE forever (an ACTIVE thesis with no position).
 */
export async function closeThesisForPosition(opts: {
  analystId: string;
  ticker: string;
  positionId: string;
  /** "TARGET" | "STOP" | "TIME" | "MANUAL" or a richer free-text reason. */
  closeReason: string;
  rationale: string | null;
  /** Fill price, surfaced as priceAtTime on the audit row when known. */
  priceAtTime?: number | null;
  runId?: string | null;
  /** Distinguishes "approved proposal" vs "direct fill" in the summary. */
  summaryContext?: string;
}): Promise<void> {
  try {
    const activeThesis = await prisma.thesis.findFirst({
      where: {
        ticker: opts.ticker,
        // P1-24 B2: held theses are HOLDING (new) or ACTIVE (legacy, pre-
        // backfill). Match both so an approved close never strands a held row.
        status: { in: ["HOLDING"] },
        // P1-24 PASS-off-direction: explicit ALLOWLIST (LONG/SHORT) replaces
        // the old `{ not: "PASS" }` denylist. A held thesis is always
        // directional; the allowlist is robust to direction=null and the
        // status filter above already excludes passes (PASS → status=PASSED).
        direction: { in: ["LONG", "SHORT"] },
        researchRun: { agentConfigId: opts.analystId },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true },
    });
    if (!activeThesis) return;

    const ctxSuffix = opts.summaryContext ? ` ${opts.summaryContext}` : "";

    await prisma.thesis.update({
      where: { id: activeThesis.id },
      data: {
        // P1-24 B3: terminal collapse — a sold/closed position retires the
        // thesis with retiredReason=SOLD (was status='CLOSED'). closedAt/
        // closeReason still carry the narrative.
        status: "RETIRED",
        retiredReason: "SOLD",
        closedAt: new Date(),
        closeReason: opts.closeReason,
      },
    });
    await writeThesisUpdate({
      thesisId: activeThesis.id,
      type: "CLOSED",
      summary: `Closed ${opts.ticker} position${ctxSuffix} — ${opts.closeReason}`,
      rationale: opts.rationale ?? undefined,
      fieldChanges: {
        status: { from: activeThesis.status, to: "RETIRED" },
        retiredReason: { from: null, to: "SOLD" },
      },
      runId: opts.runId,
      priceAtTime: opts.priceAtTime ?? null,
    });
  } catch (err) {
    console.warn(
      `[closeThesisForPosition] ACTIVE → CLOSED flip failed for ${opts.ticker}:`,
      err instanceof Error ? err.message : err,
    );
  }
}

/**
 * Flip the ACTIVE thesis on (analystId, ticker) to CLOSED on a successful
 * close proposal. Thin wrapper over {@link closeThesisForPosition} so the
 * approval path and the direct-fill path produce identical Thesis +
 * ThesisUpdate shapes. See docs/plans/TRADE_AS_PROPOSAL.md.
 */
export async function closeThesisOnApproval(opts: {
  analystId: string;
  ticker: string;
  positionId: string;
  closeReason: string;
  rationale: string | null;
  runId?: string | null;
}): Promise<void> {
  await closeThesisForPosition({
    analystId: opts.analystId,
    ticker: opts.ticker,
    positionId: opts.positionId,
    closeReason: opts.closeReason,
    rationale: opts.rationale,
    runId: opts.runId,
    summaryContext: "on approved proposal",
  });
}
