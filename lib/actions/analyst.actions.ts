"use server";

import { prisma } from "@/lib/prisma";
import { moveOf } from "@/lib/proposals/move-card";
import { revalidatePath } from "next/cache";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { getLatestPricesWithMeta } from "@/lib/alpaca";
import type { TradeStatus } from "@/lib/mock-data/trades";
import { pickProposalOrder } from "@/lib/trade-status";
import { reviewCadenceTrigger } from "@/lib/agent/triggers/defaults";
import { writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { agentWatchDays } from "@/lib/agent/triggers/agent-watch";
import { getAccountId } from "@/lib/auth/account";
import { requireEditor } from "@/lib/auth/editor";
import { getHeldOrWatchedSymbols } from "@/lib/agent/watchlist-symbols";
import { NEW_ANALYST_DEFAULTS, normalizeAnalystPatch, watchlistAdds, watchlistReasons } from "@/lib/analyst-settings";
import {
  opinionSummary,
} from "@/lib/agent/thesis-narrative";
import { getSessionUser } from "@/lib/auth/session";
import { positionCosts, soldPct } from "@/lib/trading/sale-result";

// ── Shared types ──────────────────────────────────────────────────────────────

export interface AnalystConfig {
  id: string;
  userId: string;
  name: string;
  enabled: boolean;
  /** PAPER (default) or LIVE — drives which Alpaca account this analyst trades into. */
  tradingEnvironment: "PAPER" | "LIVE";
  /** Most in one stock, adds included. */
  maxPositionTotal: number;
  analystPrompt: string | null;
  description: string | null;
  sectors: string[];
  directionBias: string;
  maxOpenPositions: number;
  /** What a full buy spends (lib/agent/position-sizing.ts). */
  tradeSize: number;
  watchlist: string[];
  exclusionList: string[];
  marketCapMin: number | null;
  marketCapMax: number | null;
  /**
   * Per-analyst daily-run schedule. ISO weekdays (1=Mon..5=Fri) the morning
   * run executes on; [] / all-of-Mon–Fri = every weekday. The 5-min trigger
   * cron is independent — intraday reactivity fires every day regardless.
   */
  runDaysOfWeek: number[];
  /** The setups this analyst runs, catalog ids; the first is its signature setup (DAV-280). */
  setupIds: string[];
  /** Owner email opt-out for this analyst (new trades, fills, approval requests). */
  emailAlerts: boolean;
  /** The paper analyst that is also given this one's new theses; null = none. */
  twinAnalystId: string | null;
  /** The analysts it can pick as its twin: the account's paper ones, less itself. */
  twinChoices: Array<{ id: string; name: string }>;
  createdAt: Date;
  updatedAt: Date;
}

export interface AnalystOpenTrade {
  id: string;
  ticker: string;
  direction: string | null;
  entryPrice: number;
  shares: number;
  currentPrice: number;
  pnl: number;
  pnlPct: number;
  status: TradeStatus;
  openedAt: string;
  priceSource: "alpaca" | "finnhub" | "missing";
  priceUpdatedAt?: string;
}

export interface AnalystListItem {
  id: string;
  name: string;
  enabled: boolean;
  analystPrompt: string | null;
  description: string | null;
  sectors: string[];
  directionBias: string;
  lastRunAt: Date | null;
  lastRunStatus: string | null;
  tradeCount: number;
  winRate: number | null;
  totalPnl: number;
  openTrades: AnalystOpenTrade[];
  /** True count of OPEN positions. openTrades is sliced to 3 for display. */
  openPositionCount: number;
}

export interface PositionWithThesis {
  id: string;
  symbol: string;
  direction: string | null;
  status: string;
  avgCost: number;
  quantity: number;
  closePrice: number | null;
  realizedPnl: number | null;
  /** A sold position's percent, of all it bought (soldPct, lib/trading/sale-result.ts). */
  realizedPnlPct: number | null;
  outcome: string | null;
  openedAt: Date;
  closedAt: Date | null;
  thesis: {
    id: string;
    reasoningSummary: string;
  };
  // Trade-as-Proposal — populated when this Position has an outstanding
  // order. AnalystTradeRow passes it through to TradeRow, which renders the
  // Review control while the decision is yours and "Executing" once it's sent.
  // See docs/plans/TRADE_AS_PROPOSAL.md §6.
  pendingProposal?: {
    orderId: string;
    intent: "OPEN" | "ADD" | "CLOSE" | "PARTIAL_CLOSE" | "MOVE";
    /** Shares this proposal moves — the Order's qty, not the position's. */
    quantity: number;
    /** ISO — when the proposal lapses; drives the Expired state on the Review control. */
    expiresAt?: string;
    /** Approved, at Alpaca, not filled yet (Order.status PENDING). */
    executing?: boolean;
    /** A move's analyst (intent MOVE): the row reads "Move to Tech Leaders", not shares. */
    moveTo?: string | null;
  };
}

export interface AnalystStats {
  totalRuns: number;
  totalTheses: number;
  totalTrades: number;
  winRate: number | null;
  totalPnl: number;
  wins: number;
  losses: number;
  bestWin: number | null;
  worstLoss: number | null;
}

export interface AnalystDetail {
  config: AnalystConfig;
  recentTrades: PositionWithThesis[];
  stats: AnalystStats;
}

// ── Helper ────────────────────────────────────────────────────────────────────

async function getCurrentUserId(): Promise<string | null> {
  const user = await getSessionUser();
  return user?.id ?? null;
}

// ── getAnalystList ────────────────────────────────────────────────────────────

export async function getAnalystList(
  environment: "PAPER" | "LIVE" = "PAPER",
): Promise<AnalystListItem[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];
  const accountId = await getAccountId(userId);
  if (!accountId) return [];

  // The analyst grid shows analysts that operate in the selected env.
  // tradingEnvironment is single-valued per analyst; a paper-env user
  // never sees promoted-to-live analysts mixed into the list and vice
  // versa. Run / position aggregates below also scope by env so
  // cross-env activity doesn't leak into a cohort's stats.
  const configs = await prisma.agentConfig.findMany({
    where: { accountId, tradingEnvironment: environment },
    orderBy: { createdAt: "asc" },
  });

  if (configs.length === 0) return [];

  // Load all runs and positions for this account, group in JS
  const [allRuns, allPositions, alpacaCreds] = await Promise.all([
    prisma.researchRun.findMany({
      where: { accountId, environment },
      orderBy: { startedAt: "desc" },
      select: {
        id: true,
        agentConfigId: true,
        status: true,
        startedAt: true,
      },
    }),
    prisma.position.findMany({
      where: { accountId, environment },
      select: {
        id: true,
        symbol: true,
        direction: true,
        status: true,
        avgCost: true,
        quantity: true,
        outcome: true,
        realizedPnl: true,
        analystId: true,
        openedAt: true,
      },
    }),
    resolveAlpacaCredentials(userId, environment).catch(() => undefined),
  ]);

  // Fetch live prices once for all open positions across analysts.
  const openSymbols = Array.from(
    new Set(allPositions.filter((p) => p.status === "OPEN").map((p) => p.symbol)),
  );
  const priceLookup = openSymbols.length > 0
    ? await getLatestPricesWithMeta(openSymbols, alpacaCreds ?? undefined).catch(() => ({
        prices: {} as Record<string, number>,
        sources: {} as Record<string, "alpaca" | "finnhub" | "missing">,
        fetchedAt: new Date().toISOString(),
      }))
    : { prices: {} as Record<string, number>, sources: {} as Record<string, "alpaca" | "finnhub" | "missing">, fetchedAt: new Date().toISOString() };

  return configs.map((config) => {
    const configRuns = allRuns.filter((r) => r.agentConfigId === config.id);
    const lastRun = configRuns[0] ?? null;

    const configPositions = allPositions.filter(
      (p) => p.analystId === config.id
    );

    const closedPositions = configPositions.filter((p) => p.outcome != null);
    const wins = closedPositions.filter((p) => p.outcome === "WIN").length;
    const winRate = closedPositions.length > 0 ? wins / closedPositions.length : null;
    const totalPnl = closedPositions.reduce(
      (sum, p) => sum + (p.realizedPnl ?? 0),
      0
    );

    const openPositions = configPositions.filter((p) => p.status === "OPEN");

    // openTrades is capped for display — openPositionCount is the real total,
    // so the card badge can't under-report an analyst holding more than 3.
    const openPositionCount = openPositions.length;

    const openTrades: AnalystOpenTrade[] = openPositions
      .slice(0, 3)
      .map((p) => {
        const livePrice = priceLookup.prices[p.symbol];
        const priceSource = priceLookup.sources[p.symbol] ?? "missing";
        const currentPrice = livePrice ?? p.avgCost;
        const dollars =
          p.direction === "LONG"
            ? (currentPrice - p.avgCost) * p.quantity
            : (p.avgCost - currentPrice) * p.quantity;
        const pct =
          p.direction === "LONG"
            ? ((currentPrice - p.avgCost) / p.avgCost) * 100
            : ((p.avgCost - currentPrice) / p.avgCost) * 100;
        return {
          id: p.id,
          ticker: p.symbol,
          direction: p.direction,
          entryPrice: p.avgCost,
          shares: p.quantity,
          currentPrice,
          pnl: livePrice !== undefined ? dollars : 0,
          pnlPct: livePrice !== undefined ? pct : 0,
          status: "OPEN" as TradeStatus,
          openedAt: p.openedAt.toISOString(),
          priceSource,
          priceUpdatedAt: livePrice !== undefined ? priceLookup.fetchedAt : undefined,
        };
      });

    return {
      id: config.id,
      name: config.name,
      enabled: config.enabled,
      analystPrompt: config.analystPrompt,
      description: config.description,
      sectors: config.sectors,
      directionBias: config.directionBias,
      lastRunAt: lastRun?.startedAt ?? null,
      lastRunStatus: lastRun?.status ?? null,
      tradeCount: configPositions.length,
      winRate,
      totalPnl,
      openTrades,
      openPositionCount,
    };
  });
}

// ── getAnalystDetail ──────────────────────────────────────────────────────────

/** Who can be an analyst's twin: a paper analyst, never itself. */
const canBeTwinOf = (analystId: string) => ({ tradingEnvironment: "PAPER", id: { not: analystId } });

export async function getAnalystDetail(
  analystId: string
): Promise<AnalystDetail | null> {
  const userId = await getCurrentUserId();
  if (!userId) return null;
  const accountId = await getAccountId(userId);
  if (!accountId) return null;

  const config = await prisma.agentConfig.findFirst({
    where: { id: analystId, accountId },
  });
  if (!config) return null;
  // Trades are the analyst's own book's, as on its card in the grid: a promoted analyst's paper trades are not its live record.
  const book = (config.tradingEnvironment as "PAPER" | "LIVE") ?? "PAPER";

  const [recentPositions, totalRuns, totalTheses, watchlistTheses, twinChoices] = await Promise.all([
    // Last 20 trades attributed to this analyst: held or sold. A buy awaiting
    // approval, or one that never filled (CANCELLED), owned no shares.
    prisma.position.findMany({
      where: { accountId, analystId, environment: book, status: { in: ["OPEN", "CLOSED"] } },
      orderBy: { openedAt: "desc" },
      take: 20,
      select: {
        id: true,
        symbol: true,
        direction: true,
        status: true,
        avgCost: true,
        quantity: true,
        closePrice: true,
        realizedPnl: true,
        outcome: true,
        openedAt: true,
        closedAt: true,
        // Trade-as-Proposal — the order this row describes: awaiting your
        // decision (AWAITING_APPROVAL) or already approved and waiting on the
        // fill (PENDING). Both keep the row; only the first offers a Review
        // control. Take a few and let pickProposalOrder rank them — take: 1
        // would let a newly-sent order hide a decision you still owe.
        orders: {
          where: { status: { in: ["AWAITING_APPROVAL", "PENDING"] } },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            status: true,
            intent: true,
            move: true,
            expiresAt: true,
            quantity: true,
          },
        },
        decisions: {
          take: 1,
          select: {
            thesis: {
              select: {
                id: true,
                outlookReason: true,
                coreBelief: true,
              },
            },
          },
        },
      },
    }),
    prisma.researchRun.count({ where: { agentConfigId: analystId, accountId } }),
    prisma.thesis.count({
      where: { researchRun: { agentConfigId: analystId }, accountId },
    }),
    // Watchlist = active WATCHING theses for this analyst (post-collapse).
    prisma.thesis.findMany({
      where: {
        accountId,
        status: "WATCHING",
        researchRun: { agentConfigId: analystId },
      },
      select: { ticker: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.agentConfig.findMany({
      where: { ...canBeTwinOf(analystId), accountId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  // Compute stats from all of this analyst's trades (held or sold; the same
  // rule as above, so the "Trades" count leaves out proposals).
  const allPositions = await prisma.position.findMany({
    where: { accountId, analystId, environment: book, status: { in: ["OPEN", "CLOSED"] } },
    select: { outcome: true, realizedPnl: true },
  });

  const closedPositions = allPositions.filter((p) => p.outcome != null);
  const wins = closedPositions.filter((p) => p.outcome === "WIN").length;
  const losses = closedPositions.filter((p) => p.outcome === "LOSS").length;
  const winRate = closedPositions.length > 0 ? wins / closedPositions.length : null;
  const totalPnl = closedPositions.reduce(
    (sum, p) => sum + (p.realizedPnl ?? 0),
    0
  );
  const winPositions = closedPositions.filter(
    (p) => p.outcome === "WIN" && p.realizedPnl != null
  );
  const lossPositions = closedPositions.filter(
    (p) => p.outcome === "LOSS" && p.realizedPnl != null
  );
  const bestWin =
    winPositions.length > 0
      ? Math.max(...winPositions.map((p) => p.realizedPnl!))
      : null;
  const worstLoss =
    lossPositions.length > 0
      ? Math.min(...lossPositions.map((p) => p.realizedPnl!))
      : null;
  // Map Prisma config (Json fields) → typed AnalystConfig
  const mappedConfig: AnalystConfig = {
    id: config.id,
    userId: config.userId,
    name: config.name,
    enabled: config.enabled,
    tradingEnvironment: (config.tradingEnvironment as "PAPER" | "LIVE") ?? "PAPER",
    maxPositionTotal: config.maxPositionTotal,
    analystPrompt: config.analystPrompt,
    description: config.description,
    sectors: config.sectors as string[],
    directionBias: config.directionBias,
    maxOpenPositions: config.maxOpenPositions,
    tradeSize: config.tradeSize,
    watchlist: watchlistTheses.map((t) => t.ticker),
    exclusionList: (config.exclusionList as string[]) ?? [],
    marketCapMin: config.marketCapMin != null ? Number(config.marketCapMin) : null,
    marketCapMax: config.marketCapMax != null ? Number(config.marketCapMax) : null,
    runDaysOfWeek: (config.runDaysOfWeek as number[] | undefined) ?? [1, 2, 3, 4, 5],
    setupIds: (config.setupIds as string[] | undefined) ?? [],
    emailAlerts: config.emailAlerts,
    twinAnalystId: config.twinAnalystId ?? null,
    twinChoices,
    createdAt: config.createdAt,
    updatedAt: config.updatedAt,
  };

  const paid = await positionCosts(prisma, recentPositions.map((p) => p.id)).catch(() => new Map<string, number>());
  const mappedTrades: PositionWithThesis[] = recentPositions.map((p) => {
    const th = p.decisions[0]?.thesis;
    const proposal = pickProposalOrder(p.orders ?? []);
    return {
      id: p.id,
      symbol: p.symbol,
      direction: p.direction,
      status: p.status,
      avgCost: p.avgCost,
      quantity: p.quantity,
      closePrice: p.closePrice,
      realizedPnl: p.realizedPnl,
      realizedPnlPct: soldPct(p, paid.get(p.id)),
      outcome: p.outcome,
      openedAt: p.openedAt,
      closedAt: p.closedAt,
      // PR-9: API contract still exposes `confidenceScore` (0-100) and
      // `reasoningSummary` (string) — populate from the new flat columns
      // via the helpers so downstream UI keeps working.
      thesis: th
        ? {
            id: th.id,
            reasoningSummary: opinionSummary(th),
          }
        : { id: "", reasoningSummary: "" },
      pendingProposal: proposal
        ? {
            orderId: proposal.order.id,
            intent: (proposal.order.intent ?? "OPEN") as
              | "OPEN"
              | "ADD"
              | "CLOSE"
              | "PARTIAL_CLOSE"
              | "MOVE",
            quantity: proposal.order.quantity ?? p.quantity,
            expiresAt: proposal.order.expiresAt?.toISOString(),
            executing: proposal.executing,
            moveTo: moveOf(proposal.order.move)?.toAnalyst ?? null,
          }
        : undefined,
    };
  });

  return {
    config: mappedConfig,
    recentTrades: mappedTrades,
    stats: {
      totalRuns,
      totalTheses,
      totalTrades: allPositions.length,
      winRate,
      totalPnl,
      wins,
      losses,
      bestWin,
      worstLoss,
    },
  };
}

// ── createAnalystFromBuilder (AI chat builder — richer config) ──────────────

export interface BuilderConfig {
  name: string;
  analystPrompt: string;
  description?: string;
  directionBias: "LONG" | "SHORT" | "BOTH";
  /** The setups this analyst runs (DAV-280); the first is its signature setup. */
  setupIds?: string[];
  sectors: string[];
  /** What a full buy spends. */
  tradeSize: number;
  /** Most in one stock, adds included; omit for the new analyst's default. */
  maxPositionTotal?: number;
  maxOpenPositions: number;
  watchlist?: string[];
  exclusionList?: string[];
  // The rest of the fence; sectors is above.
  marketCapMin?: number | null;
  marketCapMax?: number | null;
}

/** A new analyst before the proposal: what Create checks the proposal against. */
const NEW_ANALYST_ROW = {
  ...NEW_ANALYST_DEFAULTS,
  name: "Untitled Analyst",
  analystPrompt: "General market research analyst",
  description: "",
  setupIds: [] as string[],
  sectors: [] as string[],
  marketCapMin: null as bigint | null,
  marketCapMax: null as bigint | null,
  exclusionList: [] as string[],
};

export async function createAnalystFromBuilder(
  data: BuilderConfig
): Promise<{ id: string }> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Not authenticated");
  const accountId = await getAccountId(userId);
  if (!accountId) throw new Error("No account");

  // One normalizer for Create, Apply and Settings (lib/analyst-settings.ts):
  // the proposal on top of a new analyst's defaults.
  const fields = { ...NEW_ANALYST_ROW, ...normalizeAnalystPatch(NEW_ANALYST_ROW, data as unknown as Record<string, unknown>) };

  console.log(`[analyst] Creating analyst: name="${fields.name}" sectors=${fields.sectors.join(",") || "all"} bias=${fields.directionBias} posSize=${fields.tradeSize}`);

  // The watchlist seeds: each name cleaned and once (watchlistAdds), with its reason.
  const reasons = watchlistReasons(data.watchlist);
  const seedItems = watchlistAdds(data.watchlist, []).map((symbol) => ({
    symbol,
    reason: reasons.get(symbol),
  }));

  // ── Transactional creation: analyst + watchlist ──
  const analyst = await prisma.$transaction(async (tx) => {
    // 1. Create the analyst config (core record)
    const newAnalyst = await tx.agentConfig.create({
      data: {
        userId,
        accountId,
        ...fields,
        enabled: true,
        // Watchlist removed from AgentConfig — Thesis(status=WATCHING) is
        // the single store now. Seed theses are minted below.
        graduationWinRate: 0.65,
        graduationMinTrades: 50,
      },
    });

    // 2. Watchlist-collapse: builder seeds as Thesis(direction=null/WATCHING,
    //    source_kind='BUILDER_SEED') under a fresh BUILDER_SEED ResearchRun.
    //    Thesis is the single store; AnalystWatchlistItem is gone.
    if (seedItems.length > 0) {
      const builderRun = await tx.researchRun.create({
        data: {
          userId,
          accountId,
          agentConfigId: newAnalyst.id,
          source: "BUILDER",
          status: "COMPLETE",
          mode: "BUILDER_SEED",
          environment: "PAPER",
          parameters: {
            note: "Analyst-creation watchlist seed; one null-direction WATCHING thesis per ticker.",
            seedCount: seedItems.length,
          },
          completedAt: new Date(),
        },
        select: { id: true },
      });

      const createdTheses = await Promise.all(
        seedItems.map((w) =>
          tx.thesis.create({
            data: {
              researchRunId: builderRun.id,
              userId,
              accountId,
              ticker: w.symbol,
              source: "BUILDER",
              // P1-24 B4: unresearched watchlist seed → direction=null, status
              // stays WATCHING. Agent promotes null → LONG/SHORT on first review.
              direction: null,
              status: "WATCHING",
              modelUsed: "builder",
              // Seed clock — see the W1 note in watchlist.actions.ts:
              // WATCHING doesn't inherit cadence, so a triggerless seed
              // is invisible forever. 7d = the old account-floor pace.
              triggers: [
                { ...reviewCadenceTrigger(7), source: "DEFAULT" },
              ] as object[],
              sourceKind: "BUILDER_SEED",
              sourceRationale: w.reason || "Builder-seeded during analyst creation",
            },
            select: { id: true, ticker: true },
          }),
        ),
      );

      for (const t of createdTheses) {
        await writeThesisUpdate(
          {
            thesisId: t.id,
            type: "CREATED",
            summary: `Builder-seeded ${t.ticker} on analyst creation (awaiting first research)`,
            fieldChanges: { status: { from: null, to: "WATCHING" } },
            runId: builderRun.id,
            positionAtTime: null,
          },
          tx,
        );
      }

      console.log(
        `[analyst] Created ${createdTheses.length} null-direction watchlist theses for analyst ${newAnalyst.id}`,
      );
    }


    return newAnalyst;
  });
  // A new analyst's Triggers tab starts empty: its stocks run on the account's rules and their own triggers.

  console.log(`[analyst] Created analyst id=${analyst.id} name="${fields.name}"`);
  revalidatePath("/analysts");
  return { id: analyst.id };
}

// ── updateAnalystField (direct inline edit of a single config field) ──────────

type UpdatableField =
  | "name"
  | "description"
  | "directionBias"
  // Trade size, what a full buy spends, and most in one stock, adds
  // included (lib/agent/position-sizing.ts).
  | "tradeSize"
  | "maxPositionTotal"
  | "maxOpenPositions"
  | "watchlist"
  | "exclusionList"
  | "analystPrompt"
  // ── Universe (B1) ─────────────────────────────────────────
  | "sectors"
  | "marketCapMin"
  | "marketCapMax"
  // ── Schedule ─────────────────────────────────────────────
  // Per-analyst daily-run days (ISO weekdays 1=Mon..5=Fri). Read by the
  // morning-research cron gate (lib/inngest/functions/morning-research.ts).
  | "runDaysOfWeek"
  // ── The setups this analyst runs (DAV-280) — catalog ids, first = signature.
  | "setupIds"
  // ── Notifications ────────────────────────────────────────
  // Read at runtime by every email path (daily-run-digest, proposal-pending,
  // place-trade open-email, closeTrade close-email, maybe-await-approval).
  | "emailAlerts"
  // ── The paper analyst also given this one's new theses, or null ──
  | "twinAnalystId";

/** The stored values a Settings or editor change is checked against. */
const STORED_FOR_PATCH = { name: true, analystPrompt: true, tradeSize: true, maxPositionTotal: true } as const;

export async function updateAnalystField(
  id: string,
  field: UpdatableField,
  value: unknown,
): Promise<void> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Not authenticated");
  const accountId = await getAccountId(userId);
  if (!accountId) throw new Error("No account");
  const stored = await prisma.agentConfig.findFirst({
    where: { id, accountId },
    select: { id: true, ...STORED_FOR_PATCH },
  });
  if (!stored) throw new Error("Analyst not found");

  // The same normalizer as Create and Apply (lib/analyst-settings.ts). A money
  // setting under $100 is refused with its reason; the form checks it first.
  const data = normalizeAnalystPatch(stored, { [field]: value });
  if (typeof data.twinAnalystId === "string") {
    const twin = await prisma.agentConfig.findFirst({ where: { AND: [{ id: data.twinAnalystId }, canBeTwinOf(id)], accountId }, select: { id: true } });
    if (!twin) throw new Error("A twin is another analyst on this account that trades on Paper. Pick one of those.");
  }
  if (Object.keys(data).length > 0) {
    await prisma.agentConfig.update({ where: { id }, data });
  }

  revalidatePath(`/analysts/${id}`);
  revalidatePath("/analysts");
}

// ── setAnalystPaused ─────────────────────────────────────────────────────────

/** Pause or resume an analyst: `AgentConfig.enabled`, the switch every scheduled and trigger run reads. */
export async function setAnalystPaused(id: string, paused: boolean): Promise<void> {
  // Resuming starts its runs and its trading again: an owner's or an editor's, like the other switches that do.
  const { accountId } = await requireEditor();
  if (typeof paused !== "boolean") throw new Error("Paused is true or false");
  const { count } = await prisma.agentConfig.updateMany({ where: { id, accountId }, data: { enabled: !paused } });
  if (count === 0) throw new Error("Analyst not found");

  revalidatePath(`/analysts/${id}`);
  revalidatePath("/analysts");
}

// ── retireAnalyst (switch it off, end its watches, keep its history) ─────────

/**
 * Retire an analyst (ER-134): it is switched off (`enabled`, the switch every scheduled, trigger and event run
 * reads), its watches end through the one write that ends a watch (`endWatch`, as stopped watching, with "The
 * analyst was retired" as the reason), and its own Paper shares are sold as your click. Nothing is deleted: its
 * runs, theses, trades, decisions and Activity stay. Refused while it holds Live shares: those are sold from
 * their trades. A watch or a sale that can't be finished now is named in words; it is already switched off, and
 * retiring it again finishes the rest.
 */
export async function retireAnalyst(analystId: string): Promise<{ refused: string } | void> {
  const { accountId } = await requireEditor();

  const config = await prisma.agentConfig.findFirst({
    where: { id: analystId, accountId },
    select: { id: true, name: true, userId: true },
  });
  if (!config) throw new Error("Analyst not found");

  const open = await prisma.position.findMany({
    where: { analystId, status: "OPEN" },
    select: { id: true, symbol: true, environment: true },
  });

  // A Live holding is sold from its trade, never by retiring its analyst (2026-11-19: Paper keys on Live shares).
  const live = open.filter((p) => p.environment !== "PAPER");
  if (live.length > 0) {
    return { refused: `${config.name} holds ${live.length} Live position${live.length === 1 ? "" : "s"} (${live.map((p) => p.symbol).join(", ")}). Close ${live.length === 1 ? "it" : "them"} before retiring this analyst.` };
  }
  const creds = open.length > 0 ? await resolveAlpacaCredentials(config.userId, "PAPER") : null;
  if (open.length > 0 && !creds) {
    return { refused: `${config.name} holds Paper positions and this account's Paper Alpaca keys could not be read. Save them again in Settings, then retire it.` };
  }

  // Off first: nothing of its starts while its shares sell and its watches end.
  await prisma.agentConfig.update({ where: { id: analystId }, data: { enabled: false } });

  const left: string[] = [];
  // Its own Paper shares, each sold through the one sale path as your click: the trade, its thesis and its Activity are kept.
  const { closeOpenPosition } = await import("@/lib/actions/closeTrade.actions");
  for (const p of open) {
    try {
      await closeOpenPosition(p.id, "MANUAL", creds, "user");
    } catch (err) {
      left.push(`${p.symbol}'s Paper shares were not sold (${err instanceof Error ? err.message : String(err)}).`);
    }
  }

  // Its watches end the way your Stop watching ends one; their buys go with them.
  const { THE_ANALYST_WAS_RETIRED, endWatch } = await import("@/lib/proposals/watch-ends");
  const watches = await prisma.thesis.findMany({
    where: { status: "WATCHING", researchRun: { agentConfigId: analystId } },
    select: { id: true, ticker: true },
  });
  for (const w of watches) {
    const out = await endWatch({
      thesisId: w.id,
      reason: "The analyst was retired",
      buysWhy: THE_ANALYST_WAS_RETIRED,
      fromApp: false,
      line: {
        type: "STATUS_CHANGED",
        summary: `You retired ${config.name}, so it stopped watching ${w.ticker}`,
        // Yours, as your own Stop watching is (isYourEdit).
        fieldChanges: { source: { from: null, to: "USER" } },
      },
    });
    if (out.refused) left.push(out.refused);
  }

  revalidatePath(`/analysts/${analystId}`);
  revalidatePath("/analysts");
  revalidatePath("/trades");
  revalidatePath("/");
  if (left.length > 0) {
    return { refused: `${config.name} is switched off and runs nothing, but not all of it is done: ${left.join(" ")} Retire it again to finish.` };
  }
}

// ── updateAnalystFromBuilder (apply AI-suggested config to existing analyst) ──

export async function updateAnalystFromBuilder(
  id: string,
  data: Partial<BuilderConfig>
): Promise<void> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Not authenticated");
  const accountId = await getAccountId(userId);
  if (!accountId) throw new Error("No account");
  const stored = await prisma.agentConfig.findFirst({
    where: { id, accountId },
    select: { id: true, ...STORED_FOR_PATCH },
  });
  if (!stored) throw new Error("Analyst not found");

  // One normalizer for Create, Apply and Settings (lib/analyst-settings.ts).
  const updateData: Record<string, unknown> = normalizeAnalystPatch(stored, data as unknown as Record<string, unknown>);

  // Adds → null-direction WATCHING under a fresh EDITOR_SEED ResearchRun, the
  // names the change list showed (watchlistAdds). A name left out is kept: a
  // watch is dropped from its own page or by a run.
  if (data.watchlist !== undefined) {
    const reasons = watchlistReasons(data.watchlist);
    const toCreate = watchlistAdds(data.watchlist, await getHeldOrWatchedSymbols(id)).map((symbol) => ({
      symbol,
      reason: reasons.get(symbol),
    }));

    // Create newly-added names.
    if (toCreate.length > 0) {
      try {
        const editorRun = await prisma.researchRun.create({
          data: {
            userId,
            accountId,
            agentConfigId: id,
            source: "EDITOR",
            status: "COMPLETE",
            mode: "EDITOR_SEED",
            environment: "PAPER",
            parameters: {
              note: "Editor analyst-update watchlist additions; one null-direction WATCHING thesis per ticker.",
              addCount: toCreate.length,
            },
            completedAt: new Date(),
          },
          select: { id: true },
        });

        for (const w of toCreate) {
          const thesis = await prisma.thesis.create({
            data: {
              researchRunId: editorRun.id,
              userId,
              accountId,
              ticker: w.symbol,
              source: "EDITOR",
              // P1-24 B4: unresearched watchlist seed → direction=null, status
              // stays WATCHING. Agent promotes null → LONG/SHORT on first review.
              direction: null,
              status: "WATCHING",
              modelUsed: "editor",
              // Seed clock — same W1 rule as the builder seed above.
              triggers: [
                { ...reviewCadenceTrigger(7), source: "DEFAULT" },
              ] as object[],
              sourceKind: "EDITOR_SEED",
              sourceRationale: w.reason || "Editor-seeded via analyst-edit chat",
            },
            select: { id: true },
          });

          await writeThesisUpdate(
            {
              thesisId: thesis.id,
              type: "CREATED",
              // A title, never a paragraph: the reason is the seed's sourceRationale.
              summary: `Editor added ${w.symbol} to watchlist (awaiting first research)`,
              fieldChanges: { status: { from: null, to: "WATCHING" } },
              runId: editorRun.id,
              positionAtTime: null,
            },
            prisma,
          );
        }
      } catch (err) {
        console.error(
          `[analyst:editor-update] watchlist-seed create FAILED for analyst ${id}:`,
          err,
        );
      }
    }
  }

  await prisma.agentConfig.update({
    where: { id },
    data: updateData,
  });


  revalidatePath(`/analysts/${id}`);
  revalidatePath("/analysts");
}

/**
 * getAnalystTheses — returns ThesisCardData[] shaped for ThesisMiniCard.
 *
 * Used by the analyst detail page's Theses tab. Pulls the analyst's recent
 * theses (any status, any direction) ordered by updatedAt-desc so the most
 * recently touched bubble to the top — matches the dashboard sort post the
 * createdAt → updatedAt switch.
 */
export async function getAnalystTheses(analystId: string) {
  const user = await getSessionUser();
  const userId = user?.id;
  if (!userId) return [];
  const accountId = await getAccountId(userId);
  if (!accountId) return [];

  const rows = await prisma.thesis.findMany({
    where: {
      accountId,
      researchRun: { agentConfigId: analystId },
    },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: {
      id: true,
      ticker: true,
      direction: true,
      status: true,
      outlookReason: true,
      coreBelief: true,
      createdAt: true,
      triggers: true,
    },
  });

  return rows.map((t) => {
    // P1-24: a pass/seed stores direction=null; the card keys its isPass on
    // status=PASSED, so pass null through honestly instead of coercing to PASS.
    const dir =
      t.direction === "LONG" || t.direction === "SHORT"
        ? (t.direction as "LONG" | "SHORT")
        : null;
    const status =
      t.status === "HOLDING" || t.status === "WATCHING" ||
      t.status === "PROMOTED" || t.status === "RETIRED" ||
      t.status === "PASSED"
        ? t.status
        : undefined;
    return {
      thesis_id: t.id,
      ticker: t.ticker,
      direction: dir,
      reasoning_summary: opinionSummary(t),
      status,
      created_at: t.createdAt.toISOString(),
      agent_watch_days: agentWatchDays(t.triggers),
    };
  });
}
