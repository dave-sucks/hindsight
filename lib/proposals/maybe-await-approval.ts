/**
 * maybeAwaitApproval — the single chokepoint for Trade-as-Proposal.
 *
 * Inserted by each trade tool at the natural seam between "DB rows
 * created" and "submit to Alpaca." When the Account toggle for this
 * side (buys vs sells) is off, returns null and the tool continues
 * its normal flow (Alpaca submit → poll → finalize). When the toggle
 * is on, flips the just-created rows to PENDING_APPROVAL / AWAITING_
 * APPROVAL, sends the proposal-pending email, and returns an
 * awaiting-approval envelope the tool returns verbatim.
 *
 * The agent code path is identical in both modes — the only thing that
 * varies is whether the tool short-circuits before reaching Alpaca.
 *
 * See docs/plans/TRADE_AS_PROPOSAL.md.
 */

import { prisma } from "@/lib/prisma";
import { sendProposalPendingEmail } from "@/lib/emails/proposal-pending";
import { sendProposalPendingPush } from "@/lib/notify/proposal-push";
import { emitProposalPending } from "@/lib/proposals/proposal-events";
import { staged } from "@/lib/proposals/staged";
import { makeRoomFor, tradeWords } from "@/lib/proposals/one-card";
import { lockPositionRow } from "@/lib/proposals/position-lock";

export type ProposalIntent = "OPEN" | "ADD" | "CLOSE" | "PARTIAL_CLOSE";

export interface MaybeAwaitApprovalArgs {
  /** This caller's trades always wait for the owner, whatever the account's switches say (the Portfolio Manager). */
  always?: boolean;
  accountId: string;
  positionId: string;
  orderId: string;
  intent: ProposalIntent;
  /**
   * Which Alpaca account this trade lands in. The gate reads the toggle
   * column matching this environment — PAPER and LIVE are independent so
   * paper can auto-execute while live requires review.
   */
  environment: "PAPER" | "LIVE";
  /**
   * Agent's reasoning at proposal time — shown in the approval UI + email.
   * For buys this is typically the thesis snapshot; for closes/adds/trims
   * it's the manage_position / close_position `reason` arg.
   */
  rationale: string | null;
  /** The triggers whose fire this buy or add answers: its proposal stays open while they hold (trigger-proposals.ts). */
  triggerIds?: string[];
  /** The live price the tool read, shown with the proposal. */
  proposedPrice?: number | null;
}

export interface AwaitingApprovalResult {
  state: "awaiting_approval";
  orderId: string;
  positionId: string;
  /** Null on a trigger's proposal: open while its trigger holds (lib/proposals/trigger-proposals.ts). */
  expiresAt: Date | null;
  rationale: string | null;
  /** The same kind of trade already waited, so it stays and this one was not made (one-card.ts): its shares. */
  alreadyWaiting?: { quantity: number; intent: string | null; analyst?: string | null };
}

/**
 * Rejection messages the system wrote on older rows (the retired duplicate-
 * close fold and exit cooldown), NOT by a user. Excluded from "did the user
 * decline this exit" reads so a systemic tombstone never counts as a decline.
 */
// Lives in `lib/agent/declined-sale.ts` with the rest of the
// what-counts-as-a-decline rule, and is re-exported here so the historic
// import path keeps working. It moved because this module imports prisma,
// the mailer and the push client: anything pure that reached for the
// tombstone test dragged all three along, which broke five jest suites the
// first time `triggers/ops.ts` needed it.
export { isSystemicRejection } from "@/lib/agent/declined-sale";

/**
 * Thrown when the approval gate cannot resolve the Account row for a LIVE
 * trade. A money/compliance gate MUST fail CLOSED: an unresolved account
 * means we cannot read the require-approval toggles, so we cannot prove the
 * trade is pre-cleared — the only safe outcome is to refuse the trade before
 * it reaches Alpaca.
 *
 * Every caller `await`s maybeAwaitApproval strictly BEFORE its Alpaca submit,
 * so an unhandled throw here is provably unreachable-to-Alpaca:
 *   - agent tools (place_trade, manage_position, close_position) run inside
 *     defineTool's try/catch → surfaces as a refused `{ ok: false }` trade.
 *   - an Auto-sell (tactical-run's direct-close step → closeOpenPosition)
 *     lets it bubble to the Inngest step → the position simply isn't closed.
 *
 * PAPER is not compliance-bound, so an unresolved PAPER account keeps the
 * legacy fail-open (returns null → auto-execute). See the split at the
 * `if (!account)` branch below.
 */
export class ApprovalGateAccountUnresolvedError extends Error {
  readonly accountId: string;
  readonly intent: ProposalIntent;
  constructor(accountId: string, intent: ProposalIntent) {
    super(
      `Approval gate failed CLOSED: could not resolve Account ${accountId} ` +
        `for a LIVE ${intent} trade. Refusing the trade — a LIVE order can ` +
        `never auto-execute on an unresolved account (GAPS P1-19, compliance ` +
        `incident #390 2026-06-05).`,
    );
    this.name = "ApprovalGateAccountUnresolvedError";
    this.accountId = accountId;
    this.intent = intent;
  }
}

/**
 * Does this trade need the principal's approval? Reads the toggle column
 * matching (intent direction × environment):
 *   OPEN / ADD            → requireApprovalBuys{Live,Paper}
 *   CLOSE / PARTIAL_CLOSE → requireApprovalSells{Live,Paper}
 *
 * So PAPER can auto-execute (toggle off) while LIVE requires review
 * (toggle on) — the split the disclosure requirement needs.
 *
 * THROWS ApprovalGateAccountUnresolvedError when the Account row can't be
 * resolved AND environment==='LIVE' → fail CLOSED, the trade is refused
 * before Alpaca (GAPS P1-19). PAPER keeps the legacy fail-open (false).
 */
export async function approvalRequired(
  args: Pick<MaybeAwaitApprovalArgs, "accountId" | "intent" | "environment" | "always">,
): Promise<boolean> {
  // The Portfolio Manager's trades wait for the owner whatever the switches say.
  if (args.always) return true;
  const account = await prisma.account.findUnique({
    where: { id: args.accountId },
    select: {
      requireApprovalBuysLive: true,
      requireApprovalSellsLive: true,
      requireApprovalBuysPaper: true,
      requireApprovalSellsPaper: true,
    },
  });

  // ── Unresolved-account fork: fail CLOSED on LIVE, fail open on PAPER ──────
  // A syntactically-valid accountId can still fail to resolve to a row:
  // deleted account (cascade race), cross-env mismatch, or a stale ctx value.
  // When that happens we CANNOT read the require-approval toggles, so we
  // cannot prove the trade is pre-cleared.
  //
  // LIVE is money/compliance-bound: the only safe outcome is to refuse the
  // trade BEFORE it reaches Alpaca. Answering "no approval needed" here (the
  // old behavior) meant a LIVE trade would auto-execute with NO approval on a
  // phantom account. That is the fail-OPEN bug GAPS P1-19 / incident #390
  // (2026-06-05) closes. We throw a typed error every caller surfaces as a
  // refused trade.
  //
  // PAPER is not compliance-bound, so we keep the legacy fail-open (the tool
  // auto-executes the paper order as it always has).
  if (!account) {
    if (args.environment === "LIVE") {
      throw new ApprovalGateAccountUnresolvedError(args.accountId, args.intent);
    }
    return false;
  }

  const isRiskIncreasing = args.intent === "OPEN" || args.intent === "ADD";
  const isLive = args.environment === "LIVE";
  return isRiskIncreasing
    ? isLive
      ? account.requireApprovalBuysLive
      : account.requireApprovalBuysPaper
    : isLive
      ? account.requireApprovalSellsLive
      : account.requireApprovalSellsPaper;
}

/**
 * How long a proposal waits for the principal before it expires. Not one a
 * trigger proposed: that stays open while its trigger holds (trigger-proposals.ts).
 */
export { PROPOSAL_TTL_MS } from "@/lib/proposals/staged";

/**
 * Tell the principal a proposal is waiting. Fire-and-forget — call it after
 * the transaction that staged the order commits (both helpers read the row).
 */
export function notifyProposalPending(orderId: string): void {
  // Phone/desktop channel, instant — no-ops unless NTFY_TOPIC is set. Email
  // is easy to miss; this is the high-signal nudge that a review is waiting.
  void sendProposalPendingPush(orderId);
  // An Auto trade's email waits for the analyst's write-up
  // (proposal-pending-email); if Inngest can't take the event it goes now.
  emitProposalPending(orderId, () => sendProposalPendingEmail(orderId));
}

/**
 * Decides whether the tool should stop here and wait for human approval, for
 * the buys that create their order first (place_trade, manage_position's
 * add). Sales do not come through here: closeOpenPosition and the trim path
 * ask approvalRequired first and create the order already staged, in the same
 * locked transaction that sizes it (lockPositionSales).
 *
 * Returns null when no approval is needed → tool continues to Alpaca submit
 * as it always has.
 * Returns an AwaitingApprovalResult when approval is needed → tool returns
 * the envelope verbatim and never reaches the Alpaca call.
 * THROWS ApprovalGateAccountUnresolvedError (see approvalRequired).
 */
export async function maybeAwaitApproval(
  args: MaybeAwaitApprovalArgs,
): Promise<AwaitingApprovalResult | null> {
  if (!(await approvalRequired(args))) return null;

  // ── Cross-day exit suppression REMOVED (P1-39 emergency, 2026-08-10) ────────
  // The P1-28 cooldown used to refuse re-staging a discretionary CLOSE within 5
  // days of a prior one the principal rejected or ignored-to-expiry. In practice
  // it went SILENT on positions the agent wanted out of: MU + CYTK (both LIVE)
  // sat with an agent-wanted exit swallowed for days, unmanaged, with no alert.
  // The principal's rule is absolute: the system must NEVER go silent on an exit —
  // an unwanted repeat is acceptable (remind me daily), silence is not.
  //
  // So the cross-day cooldown is gone: every exit the agent decides on now
  // surfaces. The remaining, still-correct suppression layers stay in place:
  //   • one full close at a time per position (closeOpenPosition, under the
  //     position lock) — prevents same-tick twins, not cross-day reminders.
  //   • #381 tactical snooze (tactical-run.ts): skips re-SPAWNING a tactical run
  //     within 4h of a pending/rejected close — saves GPT cost, still ~1 alert/run.
  //
  // Repeat-fatigue is never cured by silence. A sale a trigger proposes stays
  // open while the trigger holds and comes down on a close back past it
  // (2026-11-13, trigger-proposals.ts); only the principal lowers the line.

  // A proposal has no deadline; a trigger's stays open while the trigger holds (staged.ts).
  const proposal = staged(args.triggerIds, new Date());
  const expiresAt = proposal.expiresAt;

  // Flip the just-created rows to the awaiting-approval state. For an ADD the
  // Position is an existing OPEN holding — leave its status alone; only
  // OPEN-intent proposals flip Position to PENDING_APPROVAL because the
  // position isn't a real holding yet. One card per stock (one-card.ts): the
  // same kind of trade already waiting stays, and this one is cancelled
  // unsent; a waiting trade of another kind is replaced by this one.
  const kept = await prisma.$transaction(async (tx) => {
    if (args.intent === "ADD") await lockPositionRow(tx, args.positionId);
    const created = await tx.order.findUnique({ where: { id: args.orderId }, select: { thesisId: true, quantity: true, symbol: true, userId: true, environment: true } });
    const room = await makeRoomFor(tx, {
      thesisId: created?.thesisId ?? null,
      // A buy's position is new: the stock's other cards are found by its thesis.
      positionId: args.intent === "ADD" ? args.positionId : null,
      // Another analyst's card on the same stock counts too.
      stock: created?.symbol ? { symbol: created.symbol, userId: created.userId, environment: created.environment } : null,
      intent: args.intent,
      replacement: tradeWords(args.intent, created?.quantity ?? 0),
      triggerIds: args.triggerIds,
      exceptOrderId: args.orderId,
    });
    if (room.same) {
      await tx.order.update({ where: { id: args.orderId }, data: { status: "CANCELLED", rejectionMessage: `Not proposed: ${tradeWords(room.same.intent, room.same.quantity)} already waits for the owner.` } });
      if (args.intent === "OPEN") {
        await tx.position.updateMany({ where: { id: args.positionId, status: { in: ["PENDING", "PENDING_APPROVAL"] } }, data: { status: "CANCELLED", closedAt: new Date(), closeReason: "MANUAL" } });
      }
      return room.same;
    }
    if (args.intent === "OPEN") {
      await tx.position.update({
        where: { id: args.positionId },
        data: { status: "PENDING_APPROVAL" },
      });
    }
    await tx.order.update({
      where: { id: args.orderId },
      data: {
        status: "AWAITING_APPROVAL",
        ...proposal,
        rationale: args.rationale,
        proposedPrice: args.proposedPrice ?? null,
      },
    });
    return null;
  });

  if (kept) {
    return {
      state: "awaiting_approval" as const,
      orderId: kept.id,
      positionId: kept.positionId,
      expiresAt: kept.expiresAt,
      rationale: kept.rationale,
      alreadyWaiting: { quantity: kept.quantity, intent: kept.intent, analyst: kept.analyst },
    };
  }

  notifyProposalPending(args.orderId);

  return {
    state: "awaiting_approval" as const,
    orderId: args.orderId,
    positionId: args.positionId,
    expiresAt,
    rationale: args.rationale,
  };
}

/**
 * Build a tool-result envelope from an AwaitingApprovalResult. Centralizes
 * the {state, items[], tickers[], ...} shape so all four tools return the
 * same payload when a proposal is created. The chat renderer reads
 * `items` for the [Approve][Reject] ticker row; downstream surfaces
 * (TradeRow, ActivityRow, ThesisSheet) read the orderId off the linked
 * Order(AWAITING_APPROVAL) directly.
 */
/**
 * Mark on the run that a trade tool fired and staged a proposal. complete_run's
 * declared-action check credits these (`CREDITED_RUN_EVENT_TYPES` in
 * lib/agent/summary-action-check.ts). Without one, a LIVE sell — always a proposal —
 * read as "said exit, never called the tool," and agents deleted true exits
 * from their run summaries to get past the check (DAV-259). Never fails the
 * trade tool.
 */
export async function recordProposalRunEvent(opts: {
  runId: string | null | undefined;
  type: "position_close_proposed" | "position_modify_proposed";
  ticker: string;
  orderId: string;
  title: string;
  /** What the tool told the agent (sizing, a corrected sale label), kept off the proposal's reason. */
  payload?: Record<string, unknown>;
}): Promise<void> {
  if (!opts.runId) return;
  try {
    await prisma.runEvent.create({
      data: {
        runId: opts.runId,
        type: opts.type,
        title: opts.title,
        payload: { ...opts.payload, ticker: opts.ticker, orderId: opts.orderId } as object,
      },
    });
  } catch (err) {
    console.warn(
      `[proposals] ${opts.type} RunEvent write failed (non-fatal):`,
      err instanceof Error ? err.message : err,
    );
  }
}

/**
 * The proposal in the reply, at today's price (expert review 4.1): "Proposed selling 31 MU at about $700.00,
 * $21,700, up 1.6% from our $689.05: a $339 gain on these shares." The card the owner approves is priced the same
 * way (Order.proposedPrice); our cost is only what the gain is measured from. A sale or trim says the dollars it
 * realizes, so a trade's reason never does the sum (the lead, Dec 4). With no live price it says so and gives no gain.
 */
export function proposedLine(p: {
  intent: ProposalIntent;
  direction: "LONG" | "SHORT";
  ticker: string;
  shares: number;
  /** Today's price; null when no quote came back. */
  price: number | null;
  /** Our average cost, for a holding; the gain is measured from it. */
  avgCost?: number | null;
  /** The dollars, when they are not shares × price (an add sized in dollars). */
  dollars?: number;
}): string {
  const short = p.direction === "SHORT";
  const verb =
    p.intent === "OPEN"
      ? short ? "shorting" : "buying"
      : p.intent === "ADD"
        ? "adding"
        : p.intent === "CLOSE"
          ? short ? "buying back" : "selling"
          : "trimming";
  const usd = (n: number) => `$${Math.round(n).toLocaleString()}`;
  const cost = p.avgCost != null && p.avgCost > 0 ? p.avgCost : null;
  if (p.price == null || !(p.price > 0)) {
    return `Proposed ${verb} ${p.shares} ${p.ticker}${cost != null ? `; no live price came back, so it is priced at our $${cost.toFixed(2)} cost` : ""}.`;
  }
  const dollars = p.dollars ?? p.shares * p.price;
  let gain = "";
  if (cost != null && p.intent !== "OPEN") {
    const pct = ((short ? cost - p.price : p.price - cost) / cost) * 100;
    const words = `${Math.abs(pct) < 0.05 ? "flat" : `${pct > 0 ? "up" : "down"} ${Math.abs(pct).toFixed(1)}%`} from our $${cost.toFixed(2)}`;
    gain = p.intent === "ADD" ? `; the holding is ${words}` : `, ${words}`;
    if (p.intent === "CLOSE" || p.intent === "PARTIAL_CLOSE") {
      const realized = (short ? cost - p.price : p.price - cost) * p.shares;
      if (Math.round(realized) !== 0) gain += `: a ${usd(Math.abs(realized))} ${realized > 0 ? "gain" : "loss"} on these shares`;
    }
  }
  return `Proposed ${verb} ${p.shares} ${p.ticker} at about $${p.price.toFixed(2)}, ${usd(dollars)}${gain}.`;
}

/** What follows every proposal line: how long the card waits. */
export const AWAITING_WORDS = "Awaiting your approval: it waits until you answer it, its analyst withdraws or replaces it, or a close finds the trigger behind it false.";

export function awaitingApprovalEnvelope(opts: {
  awaiting: AwaitingApprovalResult;
  ticker: string;
  direction: "LONG" | "SHORT";
  intent: ProposalIntent;
  shares: number;
  estimatedPrice: number;
  /** Optional notional override — used by ADD where notional is the user-facing number, not shares × price */
  estimatedCost?: number;
  /** Our average cost, for a holding: the reply gives the gain from it (expert review 4.1). */
  avgCost?: number | null;
}) {
  const verb: "BUY" | "SELL" | "CLOSE" | "MODIFY" =
    opts.intent === "OPEN" || opts.intent === "ADD"
      ? "BUY"
      : opts.intent === "CLOSE"
        ? "CLOSE"
        : "MODIFY";
  const cost = opts.estimatedCost ?? opts.shares * opts.estimatedPrice;
  const line = proposedLine({
    intent: opts.intent,
    direction: opts.direction,
    ticker: opts.ticker,
    shares: opts.shares,
    price: opts.estimatedPrice,
    avgCost: opts.avgCost,
    dollars: opts.estimatedCost,
  });
  return {
    state: "awaiting_approval" as const,
    orderId: opts.awaiting.orderId,
    positionId: opts.awaiting.positionId,
    expiresAt: opts.awaiting.expiresAt?.toISOString() ?? null,
    rationale: opts.awaiting.rationale,
    message: `${line} ${AWAITING_WORDS}`,
    items: [
      {
        kind: "proposal" as const,
        orderId: opts.awaiting.orderId,
        ticker: opts.ticker,
        direction: opts.direction,
        action: verb,
        shares: opts.shares,
        estimatedPrice: opts.estimatedPrice,
        estimatedCost: cost,
        expiresAt: opts.awaiting.expiresAt?.toISOString() ?? null,
        rationale: opts.awaiting.rationale,
      },
    ],
  };
}
