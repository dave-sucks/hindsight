/**
 * GET /api/theses/:id
 *
 * The DURABLE thesis dossier — everything the sheet needs to render its
 * structure, straight from Postgres in ONE fast query with ZERO third-party
 * calls. This is the endpoint that gates the sheet's first paint: header text,
 * core belief, trade block, triggers, the narrative sections, and
 * durable position metadata (qty / avg cost / days held / pending proposal).
 *
 * The LIVE market layer — quote, candles, coverage, and the price-dependent
 * `resolved` actionability envelope — is fetched separately and hydrated in
 * after this paints, so the slowest vendor never blocks the readable dossier:
 *   • /api/theses/:id/quote            → live price + PnL + resolved envelope
 *   • /api/stocks/candles?symbols=…    → price chart
 *   • /api/theses/:id/analyst-coverage → consensus widget
 *
 * Scoped to the requesting user. Replaced the overloaded
 * /api/theses/:id/triggers?full=1 call, which coupled first paint to Alpaca +
 * FMP + Finnhub all resolving.
 */

import { NextResponse } from "next/server";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { asFiredLine } from "@/lib/proposals/staged";
import { expectsWords, getSetup } from "@/lib/agent/knowledge/setups";
import { getAccountId } from "@/lib/auth/account";
import {
  loadLevelSources,
  resolveThesisLadder,
} from "@/lib/agent/triggers/load-levels";
import { priceLines } from "@/lib/agent/triggers/price-levels";
import { derivedNextReviewAt } from "@/lib/agent/triggers/defaults";
import { pickProposalOrder } from "@/lib/trade-status";
import { endedWord } from "@/lib/trade-tag";
import { moveOf } from "@/lib/proposals/move-card";
import type { ThesisDossier, ThesisPendingProposal } from "@/lib/types/thesis-sheet";
import { foldLooks, notedItems, serializeFeedItem } from "@/lib/thesis/activity-feed";
import { fillFacts } from "@/lib/stocks/stock-history";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";

/** Where a waiting move goes, for the card ("Move to Tech Leaders"); null on a trade. */
function moveTo(raw: unknown): ThesisPendingProposal["move"] {
  const m = moveOf(raw);
  return m ? { toAnalyst: m.toAnalyst, fromAnalyst: m.fromAnalyst } : null;
}

/** How far back the sheet reads the feed: enough lines to find the newest 5 with a paragraph. */
const FEED_WINDOW = 60;
import { loadActivityFeed } from "@/lib/thesis/activity-feed.server";
import { expectationDeadline, parseExpectation } from "@/lib/agent/expectation";
import { writeupComing } from "@/lib/proposals/auto-writeup";
import { cardReview } from "@/lib/proposals/card-review";
import { writtenUpPrice } from "@/lib/thesis/written-up";
import { termsOf, termsWords } from "@/lib/trading/order-terms";
import { closeAgainstWords } from "@/lib/proposals/card-close";
import { loadIndicatorSnapshots } from "@/lib/market-data/load-indicators";
import { getSessionUser } from "@/lib/auth/session";
import { positionCosts, soldPct } from "@/lib/trading/sale-result";

/** A playbook's name as the Thesis tab shows it: without the bracketed aliases. */
const shortName = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, "");

/**
 * The stock's playbook as the Thesis tab shows it: its name, what it is, what a buy on it expects, and on a holding
 * this trade's expectation as its buy priced it.
 */
function playbookOf(setupId: string | null, trade: NonNullable<ThesisDossier["playbook"]>["trade"]): ThesisDossier["playbook"] {
  const setup = setupId ? getSetup(setupId) : undefined;
  if (!setup) return null;
  return {
    id: setup.id,
    name: shortName(setup.words.name),
    about: setup.words.about,
    expects: expectsWords(setup.words.expects),
    trade,
  };
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const accountId = await getAccountId(user.id);
  if (!accountId) return NextResponse.json({ error: "No account" }, { status: 403 });

  const thesis = await prisma.thesis.findFirst({
    where: { id, accountId },
    select: {
      id: true,
      ticker: true,
      direction: true,
      status: true,
      closedAt: true,
      closeReason: true,
      invalidatedAt: true,
      invalidReason: true,
      retiredReason: true,
      setupId: true,
      catalystDate: true,
      lastReviewedAt: true,
      triggers: true,
      // Fire bookkeeping for INHERITED rungs — resolveThesisLadder overlays
      // it so the sheet's "Fired …" line reads the same field at every level.
      triggerState: true,
      // Structural belief fields (load-bearing — the tactical agent reads
      // them on trigger fire). Surfaced to the
      // sheet so the user can see what the agent actually committed to.
      company: true,
      coreBelief: true,
      kpis: true,
      fullResearch: true,
      // The bull and bear cases (PR-9 flat schema).
      bullCase: true,
      bearCase: true,
      researchUpdatedAt: true,
      sourceKind: true,
      sourceRationale: true,
      parentThesisId: true,
      // Conviction Expression v4 — writer-side fields.
      outlook: true,
      outlookReason: true,
      conviction: true,
      convictionRationale: true,
      createdAt: true,
      researchRun: {
        select: {
          agentConfigId: true,
          // Name surfaces in the sheet's Trade Structure row — "who owns
          // this thesis" was previously invisible on the sheet.
          agentConfig: { select: { name: true } },
        },
      },
    },
  });

  if (!thesis) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // The ladder actually in force: this thesis's own rungs plus everything
  // it inherits from its analyst and the account —
  // one rung per bucket, most-specific level wins. Each carries `level` +
  // `inherited` so the sheet can render inherited rungs dotted and
  // read-only. Same resolver the 5-minute evaluator uses, so what the
  // sheet draws is what actually fires. See lib/agent/triggers/levels.
  const levelSources = await loadLevelSources(
    thesis.researchRun?.agentConfigId ? [thesis.researchRun.agentConfigId] : [],
  );
  const triggers = resolveThesisLadder(
    thesis,
    thesis.researchRun?.agentConfigId
      ? levelSources.get(thesis.researchRun.agentConfigId)
      : undefined,
    `thesis=${thesis.id}`,
  );

  // Position lookup — the open/pending or (for a retired thesis) closed
  // Position scoped to this analyst on this ticker. Durable metadata only;
  // live-quote-derived fields (currentPrice, marketValue, unrealizedPnl) are
  // filled in by /api/theses/[id]/quote after this paints.
  type PositionInfo = {
    /** High-water mark (low-water on a short) — places a trailing floor. */
    peakPrice?: number | null;
    id: string;
    quantity: number;
    avgCost: number;
    openedAt: string;
    daysHeld: number;
    closed: boolean;
    /** False when no share of it ever filled: a buy waiting, declined, expired or withdrawn is never a holding. */
    traded: boolean;
    /** How a buy that never filled ended ("withdrawn", "declined", "expired", "cancelled"); null on any other. */
    ended: string | null;
    closedAt: string | null;
    closePrice: number | null;
    realizedPnl: number | null;
    realizedPnlPct: number | null;
    closeReason: string | null;
    outcome: string | null;
    pendingProposal: ThesisPendingProposal | null;
  };

  // The stock's Activity, newest first: `noted` is the newest 5 with a
  // written paragraph, what the Thesis tab shows as Agent insights
  // (lib/thesis/activity-feed.ts), each review with its fire and trigger edits inside it.
  const feed = await loadActivityFeed(
    { id: thesis.id, ticker: thesis.ticker, createdAt: thesis.createdAt, closedAt: thesis.closedAt, invalidatedAt: thesis.invalidatedAt, analystId: thesis.researchRun?.agentConfigId ?? null },
    FEED_WINDOW,
  ).catch(() => []);
  const noted = notedItems(foldLooks(feed));


  // The write-up's own date: the newest row a research-writer run saved, never
  // a later run's edit. Its price is the writer's own pull ("Data pulled").
  const writtenUpRow = await prisma.thesisUpdate
    .findFirst({
      where: { thesisId: thesis.id, run: { mode: "THESIS_WRITER" } },
      orderBy: { timestamp: "desc" },
      select: { timestamp: true, priceAtTime: true, type: true, runId: true },
    })
    .catch(() => null);
  const writerPull = writtenUpRow?.runId
    ? await prisma.runEvent
        .findFirst({ where: { runId: writtenUpRow.runId, type: "writer_phase", title: "Data pulled" }, select: { payload: true } })
        .catch(() => null)
    : null;
  const writtenUp = writtenUpRow
    ? { at: writtenUpRow.timestamp.toISOString(), price: writtenUpPrice(writtenUpRow, writerPull?.payload ?? null) }
    : null;

  // The opinion's own date: the newest line that wrote it (a review, the
  // Writer's refresh, a hand edit), with the price that line read. An opinion
  // no line has changed since is the write-up's.
  const opinionRow = thesis.outlookReason?.trim()
    ? await prisma.thesisUpdate
        .findFirst({
          where: { thesisId: thesis.id, fieldChanges: { path: ["outlookReason", "to"], string_contains: "" } },
          orderBy: { timestamp: "desc" },
          select: { timestamp: true, priceAtTime: true },
        })
        .catch(() => null)
    : null;
  const opinionWritten = !thesis.outlookReason?.trim()
    ? null
    : opinionRow
      ? { at: opinionRow.timestamp.toISOString(), price: opinionRow.priceAtTime ?? null }
      : writtenUp;

  let position: PositionInfo | null = null;
  // On a holding: this trade's expectation, as its buy priced it (the opening Order's, lib/agent/expectation.ts).
  let tradeExpectation: { paid: number; to: number; deadline: string } | null = null;
  // The trade page pins its own row (`?position=`): the one trade it is
  // about, whatever the thesis's status has since become. The sheet takes
  // the thesis's current trade: open or proposed first, else the last one
  // closed, so a thesis that went back to Watching after a sale still shows
  // the trade it had and the way to it.
  const pinnedPositionId = new URL(req.url).searchParams.get("position");
  const lookupAnalystId = thesis.researchRun?.agentConfigId ?? null;
  // Paper and live inventories never mix: the card and the Transactions tab
  // both take the trades in the environment the switcher is on (CRWD,
  // 2026-12-04: on Live, the card showed a July paper trade).
  const environment = await getCurrentEnvironment();
  if (pinnedPositionId || lookupAnalystId) {
    const select = {
        id: true,
        status: true,
        outcome: true,
        quantity: true,
        avgCost: true,
        peakPrice: true,
        openedAt: true,
        closedAt: true,
        closePrice: true,
        realizedPnl: true,
        closeReason: true,
        direction: true,
        // The order the trade block describes — either awaiting your
        // decision (AWAITING_APPROVAL) or already approved and sitting at
        // Alpaca waiting to fill (PENDING). Both keep the block; only the
        // first still offers a Review control. Both statuses can be
        // outstanding at once (a trim proposed while an add is still
        // filling), so take a few and let pickProposalOrder rank them —
        // take: 1 would let the newer submitted order hide the decision
        // you still owe.
        orders: {
          where: { status: { in: ["AWAITING_APPROVAL", "PENDING"] } },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            status: true,
            intent: true,
            quantity: true,
            expiresAt: true,
            rationale: true,
            createdAt: true,
            proposedPrice: true,
            firedLine: true,
            orderType: true,
            limitPrice: true,
            stopPrice: true,
            timeInForce: true,
            floor: true,
            move: true,
          },
        },
        // A position holds shares only from its fills (DOCU, 2026-12-04: a withdrawn buy read as "Holding 27 shares").
        _count: { select: { orders: { where: { status: "FILLED" } } } },
    } satisfies Prisma.PositionSelect;
    const wheres: Prisma.PositionWhereInput[] = pinnedPositionId
      ? [{ id: pinnedPositionId, accountId, symbol: thesis.ticker }]
      : [
          { accountId, analystId: lookupAnalystId!, symbol: thesis.ticker, environment, status: { in: ["OPEN", "PENDING_APPROVAL"] } },
          { accountId, analystId: lookupAnalystId!, symbol: thesis.ticker, environment, status: "CLOSED" },
        ];
    let pos: Prisma.PositionGetPayload<{ select: typeof select }> | null = null;
    for (const where of wheres) {
      pos = await prisma.position.findFirst({ where, orderBy: { openedAt: "desc" }, select });
      if (pos) break;
    }
    if (pos) {
      const closed = pos.status === "CLOSED";
      if (!closed) {
        const opened = await prisma.order.findFirst({
          where: { positionId: pos.id, intent: "OPEN", status: "FILLED" },
          orderBy: { createdAt: "asc" },
          select: { expectation: true, filledAt: true },
        });
        const e = parseExpectation(opened?.expectation);
        // Only the playbook the stock is on now: a buy made on another one expected something else.
        if (e && e.to != null && e.setupId === thesis.setupId && pos.avgCost != null) {
          tradeExpectation = { paid: Number(pos.avgCost), to: e.to, deadline: expectationDeadline(e, opened?.filledAt ?? pos.openedAt) };
        }
      }
      const traded = pos._count.orders > 0;
      // A buy that never filled and waits on nothing: how its order ended, from the order itself.
      const opening = !traded && !(pos.orders ?? []).length
        ? await prisma.order.findFirst({ where: { positionId: pos.id, intent: "OPEN" }, orderBy: { createdAt: "desc" }, select: { status: true } })
        : null;
      // To the sale once closed, to today while held.
      const daysHeld = Math.max(
        0,
        Math.floor(
          ((closed && pos.closedAt ? pos.closedAt.getTime() : Date.now()) - pos.openedAt.getTime()) /
            86_400_000,
        ),
      );
      const picked = pickProposalOrder(pos.orders ?? []);
      const writing = picked ? await writeupComing(picked.order.id) : false;
      const review = picked && !picked.executing ? await cardReview(picked.order, thesis.id, lookupAnalystId) : null;
      // The last close against the card's line, its limit and a buy's floor, the words the stock's row gives its analyst (expert review 1.13-4).
      const snap = picked && !picked.executing && picked.order.intent !== "MOVE"
        ? (await loadIndicatorSnapshots([thesis.ticker]).catch(() => new Map())).get(thesis.ticker)
        : undefined;
      const closeAgainst = picked && snap
        ? closeAgainstWords({
            close: snap.closes.length ? snap.closes[snap.closes.length - 1] : null,
            asOf: snap.asOf,
            line: asFiredLine(picked.order.firedLine),
            limit: termsOf(picked.order).limitPrice,
            floor: picked.order.intent === "OPEN" ? picked.order.floor : null,
          })
        : null;
      const paid = (await positionCosts(prisma, [pos.id]).catch(() => new Map<string, number>())).get(pos.id);
      position = {
        id: pos.id,
        quantity: Number(pos.quantity),
        avgCost: Number(pos.avgCost),
        peakPrice: pos.peakPrice != null ? Number(pos.peakPrice) : null,
        openedAt: pos.openedAt.toISOString(),
        daysHeld,
        closed,
        traded,
        ended: opening ? (endedWord(opening.status) ?? null) : null,
        closedAt: pos.closedAt?.toISOString() ?? null,
        closePrice: pos.closePrice != null ? Number(pos.closePrice) : null,
        realizedPnl: pos.realizedPnl != null ? Number(pos.realizedPnl) : null,
        realizedPnlPct: soldPct(pos, paid),
        closeReason: pos.closeReason,
        outcome: pos.outcome,
        pendingProposal: picked
          ? {
              orderId: picked.order.id,
              intent: (picked.order.intent ?? "OPEN") as ThesisPendingProposal["intent"],
              quantity: Number(picked.order.quantity),
              expiresAt: picked.order.expiresAt?.toISOString() ?? null,
              rationale: picked.order.rationale,
              executing: picked.executing,
              writing,
              proposedAt: picked.order.createdAt.toISOString(),
              proposedPrice: review ? review.proposedPrice : (picked.order.proposedPrice ?? null),
              firedLine: asFiredLine(picked.order.firedLine),
              orderWords: termsWords(termsOf(picked.order)),
              closeAgainst,
              update: review?.update ?? null,
              move: moveTo(picked.order.move),
            }
          : null,
      };
    }
  }

  // The thesis's trades: the pinned one on the trade page, else every
  // position this analyst has had in the stock. Their fills are the
  // Transactions tab; their closed results, summed, are the all-trades number.
  // Paper and live inventories never mix: the thesis's trades are the ones in the environment the switcher is on.
  const txPositions =
    pinnedPositionId || lookupAnalystId
      ? await prisma.position.findMany({
          where: pinnedPositionId
            ? { id: pinnedPositionId, accountId }
            : { accountId, analystId: lookupAnalystId!, symbol: thesis.ticker, environment },
          select: {
            id: true,
            direction: true,
            status: true,
            avgCost: true,
            quantity: true,
            realizedPnl: true,
            closePrice: true,
            closeReason: true,
            openedAt: true,
            closedAt: true,
            analyst: { select: { id: true, name: true } },
            orders: {
              select: { id: true, side: true, intent: true, status: true, quantity: true, filledQty: true, filledPrice: true, filledAt: true, createdAt: true, rationale: true, closeReason: true, proposedPrice: true },
            },
          },
        })
      : [];
  const txPaid = await positionCosts(prisma, txPositions.map((p) => p.id)).catch(() => new Map<string, number>());
  const fills = fillFacts(
    txPositions.map((p) => ({
      id: p.id,
      direction: p.direction,
      status: p.status,
      avgCost: Number(p.avgCost),
      quantity: Number(p.quantity),
      realizedPnl: p.realizedPnl != null ? Number(p.realizedPnl) : null,
      realizedPnlPct: soldPct(p, txPaid.get(p.id)),
      closePrice: p.closePrice != null ? Number(p.closePrice) : null,
      closeReason: p.closeReason,
      openedAt: p.openedAt,
      closedAt: p.closedAt,
      analyst: p.analyst,
      thesisId: thesis.id,
      orders: p.orders.map((o) => ({ ...o, quantity: Number(o.quantity), filledQty: o.filledQty != null ? Number(o.filledQty) : null, filledPrice: o.filledPrice != null ? Number(o.filledPrice) : null })),
    })),
  );
  const trades =
    txPositions.length > 0
      ? { count: txPositions.length, realized: txPositions.reduce((sum, p) => sum + (p.status === "CLOSED" && p.realizedPnl != null ? Number(p.realizedPnl) : 0), 0) }
      : null;

  return NextResponse.json({
    thesisId: thesis.id,
    ticker: thesis.ticker,
    status: thesis.status,
    // LONG | SHORT | null (a pass/seed stores null).
    direction: thesis.direction,
    createdAt: thesis.createdAt,
    closedAt: thesis.closedAt,
    closeReason: thesis.closeReason,
    invalidatedAt: thesis.invalidatedAt,
    invalidReason: thesis.invalidReason,
    retiredReason: thesis.retiredReason,
    playbook: playbookOf(thesis.setupId, tradeExpectation),
    // One chart line per trigger at a typed price, labelled with its own
    // sentence. Nothing stores a level: a stock has triggers and nothing else.
    priceLines: priceLines(triggers),
    catalystDate: thesis.catalystDate,
    // When an analyst last actually looked. Stored (schema:321) and, until
    // DAV-304, never sent to the sheet — so "is this being reviewed?" was
    // only answerable by querying the database.
    lastReviewedAt: thesis.lastReviewedAt,
    noted: noted.map(serializeFeedItem),
    // Derived at read time from the last actual review + the cadence on the
    // resolved ladder (DAV-221). Null = no scheduled review.
    reviewDueAt: derivedNextReviewAt({
      status: thesis.status,
      lastReviewedAt: thesis.lastReviewedAt,
      createdAt: thesis.createdAt,
      triggers,
    }),
    triggers,
    // Owning analyst — the trigger section deep-links an ANALYST-level rung
    // back to the analyst that owns it ("edit it where it lives").
    analystId: thesis.researchRun?.agentConfigId ?? null,
    position,
    fills,
    trades,
    analystName: thesis.researchRun?.agentConfig?.name ?? null,
    company: thesis.company,
    coreBelief: thesis.coreBelief,
    kpis: thesis.kpis ?? [],
    bullCase: thesis.bullCase,
    bearCase: thesis.bearCase,
    researchUpdatedAt: thesis.researchUpdatedAt
      ? thesis.researchUpdatedAt.toISOString()
      : null,
    writtenUp,
    opinionWritten,
    sourceKind: thesis.sourceKind,
    sourceRationale: thesis.sourceRationale,
    parentThesisId: thesis.parentThesisId,
    outlook: thesis.outlook,
    outlookReason: thesis.outlookReason,
    conviction: thesis.conviction,
    convictionRationale: thesis.convictionRationale,
  });
}
