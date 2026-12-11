/**
 * place_trade — migrated to defineTool().
 *
 * Places a paper trade on Alpaca and creates Position + Order + PositionEvent
 * + TradeDecision + RunEvent in a single DB transaction.
 */


import { slotCount } from "@/lib/agent/slots";
import { z } from "zod";
import { eventWindowLine, floorOf, getSetup, NO_PLAYBOOK } from "@/lib/agent/knowledge/setups";
import { loadSetupOverrides } from "@/lib/agent/knowledge/load-setup-overrides";
import { loadIndicatorSnapshots } from "@/lib/market-data/load-indicators";
import { loadFillChart } from "@/lib/proposals/fill-chart";
import { priceExpectation } from "@/lib/agent/expectation";
import { PLAYBOOK_UNREAD, buyAverageOf, normalDayLine, playbookFloor, widestStopProblem } from "@/lib/agent/knowledge/playbooks";
import { loadPlaybook } from "@/lib/agent/knowledge/load-playbook";
import { buyTriggersLine } from "@/lib/agent/triggers/true-now";
import { recordBuyBlockedByFull } from "@/lib/agent/record-buy-blocked";
import { randomUUID } from "node:crypto";
import { defineTool } from "@/lib/agent/define-tool";
import { accountWide, analystOf, forTheStock } from "@/lib/agent/analyst-scope";
import { prisma } from "@/lib/prisma";
import { placeMarketOrder, getOrder, getLatestPrice, getAccount } from "@/lib/alpaca";
import { isExcluded } from "@/lib/agent/universe";
import { sendEmail } from "@/lib/email";
import { getEmailRecipients } from "@/lib/emails/recipients";
import { tradeOpenedHtml } from "@/lib/emails/trade-opened";
import { fillInFor } from "@/lib/trading/fill-in";
import {
  maybeAwaitApproval,
  awaitingApprovalEnvelope,
} from "@/lib/proposals/maybe-await-approval";
import { termsColumns, termsWords } from "@/lib/trading/order-terms";
import { answeredLine, answers } from "@/lib/proposals/staged";
import { isInsideMorningBatch } from "@/lib/email-suppression";
import { armHeldLadderOnFill } from "@/lib/proposals/thesis-flips";
import {
  BUY_SIZES,
  autoStopPrice,
  sizeBuy,
  sizedByOwnerLine,
} from "@/lib/agent/position-sizing";
import { loadAutoStopFor } from "@/lib/trading/auto-stop";
import { loadAccountRisk } from "@/lib/agent/load-account-risk";
import type { ToolContext } from "@/lib/agent/tool-context";
import { industryShareLine, heatLine } from "@/lib/agent/portfolio-risk";
import { getStockGics } from "@/lib/universe/stock-gics";
import { opinionSummary } from "@/lib/agent/thesis-narrative";
import { SHORT_CASH_LINE, cashProblem } from "@/lib/trading/margin";
import { sendBuyFilled } from "@/lib/proposals/after-buy";
import { alreadyWaits } from "@/lib/proposals/one-card";
import { watchEndedForBuy } from "@/lib/proposals/watch-ends";
import { actingText, withReplyLines } from "@/lib/agent/reply-lines";
import { buySizeWords } from "@/lib/agent/position-line";

type TransactionClient = Omit<typeof prisma, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">;

/**
 * Classify an Alpaca submit error.
 *
 *   "rejected" — Alpaca returned a 4xx with a definitive "no" (validation,
 *                buying-power, market closed, symbol unknown). Safe to mark
 *                Order REJECTED and Position CANCELLED — Alpaca holds nothing.
 *   "uncertain" — Network failure, timeout, 5xx. The order may or may not
 *                 have landed. We must NOT mark anything as failed; leave
 *                 Order PENDING and let reconcile-orders look it up by
 *                 client_order_id.
 */
function classifyAlpacaError(err: unknown): "rejected" | "uncertain" {
  const e = err as { statusCode?: number; status?: number; message?: string };
  const code = e?.statusCode ?? e?.status;
  if (typeof code === "number" && code >= 400 && code < 500) return "rejected";
  return "uncertain";
}

/** The principal's chat is the one caller that may name a dollar amount. */
const isPrincipalChat = (ctx: ToolContext) => ctx.runMode === "PRINCIPAL_CHAT";

/**
 * The position and its floor in the account's terms (expert review 4.1): "The position: 24 shares, $6,934, 6.8% of
 * the account. Floor $257.93, 10.7% under the buy, set by the agent, not the playbook. It loses $742 at the floor
 * ($257.93)." The dollars are worked out here, so a trade's reason never does the sum (the lead, LUXE Dec 4).
 * Facts; nothing is refused on them.
 */
export function positionLine(p: {
  shares: number;
  notional: number;
  entry: number;
  equity: number | null;
  stop: number | null;
  direction: "LONG" | "SHORT";
  floorBy: "playbook" | "agent" | "chat";
  hasPlaybook: boolean;
}): string {
  const $ = (n: number) => `$${Math.round(n).toLocaleString()}`;
  // The size in the position writer's words (lib/agent/position-line.ts), its share of the account's value.
  const head = `The position: ${buySizeWords({ shares: p.shares, dollars: p.notional, equity: p.equity })}.`;
  if (p.stop == null || !(p.entry > 0)) return head;
  const pct = (Math.abs(p.entry - p.stop) / p.entry) * 100;
  const side = p.direction === "SHORT" ? "above" : "under";
  const by =
    p.floorBy === "playbook"
      ? "priced by code from today's chart"
      : `set ${p.floorBy === "chat" ? "in the chat" : "by the agent"}${p.hasPlaybook ? ", not the playbook" : ""}`;
  const loss = Math.abs(p.entry - p.stop) * p.shares;
  return `${head} Floor $${p.stop.toFixed(2)}, ${pct.toFixed(1)}% ${side} the buy, ${by}. It loses ${$(loss)} at the floor ($${p.stop.toFixed(2)}).`;
}

/** A buy on a stock with no playbook: what the holding won't get (expert review 4.1). */
export function noPlaybookLine(ticker: string): string {
  return `${ticker}'s playbook is none: once bought it gets only this floor and the account's rules, with no trim, add or time check. The Writer can pick one first.`;
}

/** A refused buy: nothing is written, and the message names the fix. */
function blocked(ticker: string, direction: "LONG" | "SHORT", why: string, message: string) {
  return {
    summary: `Trade blocked: $${ticker} — ${why}`,
    data: { success: false, ticker, status: "FAILED" as const, direction, message, tickers: [{ ticker, tag: "Failed", summary: message, actionIcon: "failed" }] },
    sources: [],
  };
}

/** Full or half of the analyst's trade size, as the model reads it. */
const sizeField = z
  .enum(BUY_SIZES)
  .describe(
    "full buys this analyst's trade size; half buys half of it. Your strategy's way of sizing and the stock's playbook say which fits this buy. When it is half, your note on the stock says why.",
  );

const placeTradeSchema = z.object({
    ticker: z.string(),
    // Long or short is the stock's research (Thesis.direction), read by the tool; no model types it (expert review 4.1).
    direction: z.enum(["LONG", "SHORT"]).optional(),
    // The price it is placed at: the live quote, read by the tool (no model writes it); an Auto buy passes the fire's.
    entry_price: z.number(),
    // Every model call names the sale (schemaFor); an Auto-buy, which no model writes, comes without one.
    sell_if_below: z.number().optional(),
    sell_reason: z.string().optional(),
    // Full or half of the analyst's trade size: the one size a run's model picks (the owner's decision, Dec 3, 2026).
    // Code callers with no model (an Auto buy) leave it out: a full buy. Required in a run's schema (schemaFor).
    size: sizeField.optional(),
    // Principal chat only. Inside a run these two fields are not in the
    // schema at all — the analyst's trade size sizes every buy, and a size the
    // model typed ($11,222 on PLTR, 2026-09-25) is what killed a fired buy.
    notional: z.number().optional().describe("The dollar amount you want. Omit it and the buy is the analyst's trade size, full or half (size)."),
    shares: z.number().optional().describe("A share count, if you want a specific one; prefer notional."),
    thesis_id: z.string().describe("The thesis this trade is for. Every trade links to one."),
    entry_rationale: z
      .string()
      .optional()
      .describe(
        "Why you're buying, by How you write: what happened to the company and the stock, then the buy and its sell price; the owner reads it on the proposal and in the approval email.",
      ),
});

/**
 * The holding's sale comes with the buy: "Sell if below $X" is written at the fill from this price (or the
 * one the owner approves), never from a line the stock carried as a watch. Left out, the playbook's floor
 * is priced from the chart (playbookFloor), or the buy is refused. The model's call also names its size, full or half.
 */
const withSale = <T extends z.ZodObject>(schema: T) =>
  schema.extend({
    sell_if_below: z
      .number()
      .positive()
      .optional()
      .describe("The holding's sell price: once bought, it sells below this price (a SHORT covers above it). It decides when we sell; it does not size the buy. Leave it out for the playbook's chart line, which code prices from today's chart, or name a better one. It is never further under the buy than this analyst's widest stop (the owner's setting). The owner sees it on the proposal and can change it."),
    sell_reason: z.string().min(1).optional().describe("Why the sell price sits there, in one sentence: the structure it is under. Required with sell_if_below; it becomes the note on the holding's \"Sell if below\" trigger."),
  });

/** A run's model always names the size: full or half (the owner's decision, Dec 3, 2026). */
const withSize = <T extends z.ZodObject>(schema: T) => schema.extend({ size: sizeField });

/**
 * A buy's default stop (expert review 1.12-1): its playbook's chart line on today's chart, never wider than the
 * analyst's widest stop (playbookFloor); with no playbook, the widest. A short's cover has no line.
 */
async function priceTheFloor(a: { thesisId: string; ticker: string; entry: number; direction: string; accountId: string; widestPct: number }): Promise<{ price: number; note: string } | { refused: string }> {
  if (a.direction !== "LONG") return { refused: "A short's cover price has no playbook key." };
  const thesis = await prisma.thesis.findUnique({ where: { id: a.thesisId }, select: { setupId: true } });
  const setup = thesis?.setupId ? getSetup(thesis.setupId, await loadSetupOverrides(a.accountId)) : undefined;
  if (!setup) {
    const price = autoStopPrice(a.entry, a.widestPct);
    return { price, note: `The stop is this analyst's widest, ${a.widestPct}% under the buy at $${price.toFixed(2)}: $${a.ticker}'s playbook is none, so no chart line names it.` };
  }
  const [chart, snapshots, templates] = await Promise.all([loadFillChart(a.ticker), loadIndicatorSnapshots([a.ticker]).catch(() => null), loadPlaybook(a.accountId, setup.id)]);
  const atr = snapshots?.get(a.ticker)?.atr14 ?? null;
  const floorLine = floorOf(setup)?.line;
  if (floorLine && "atrUnderBuyAverage" in floorLine && templates == null) return { refused: `${PLAYBOOK_UNREAD}, so its buy trigger's average can't be read.` };
  return playbookFloor({ setup, entry: a.entry, chart, atr: atr != null ? Math.round(atr * 100) / 100 : null, buyAverage: buyAverageOf(templates), widestPct: a.widestPct });
}

export const placeTrade = withReplyLines(defineTool({
  description:
    "Buys a stock we don't own yet, at the live price; long or short comes from its research. " +
    "Spends this analyst's trade size, full or half (size), capped by the most it may hold in one stock; it sells at its sell price (sell_if_below, or the playbook's floor priced from today's chart). To buy more of a stock we own, use add.",
  schema: placeTradeSchema,
  // A run's model never sees a dollar field: it picks full or half of the
  // analyst's trade size; there is one way to size a buy (DAV-317, g-sizing-ways).
  // A run's note on the stock (update_thesis, after the buy) is the proposal's reason; only your chat gives the buy its own words.
  // No model names the price (the tool reads the live quote) or long or short (the research's); a trigger run's stock and thesis are code's (fromRun).
  schemaFor: (ctx) =>
    withSale(
      isPrincipalChat(ctx)
        ? placeTradeSchema.omit({ entry_price: true, direction: true })
        : ctx.runMode === "INTRADAY_TACTICAL"
          ? withSize(placeTradeSchema.omit({ notional: true, shares: true, entry_rationale: true, entry_price: true, ticker: true, thesis_id: true, direction: true }))
          : withSize(placeTradeSchema.omit({ notional: true, shares: true, entry_rationale: true, entry_price: true, direction: true })),
    ),
  fromRun: (ctx) => (ctx.runStock ? { ticker: ctx.runStock.ticker, thesis_id: ctx.runStock.thesisId } : null),
  ui: "tool-ui" as const,
  // The model reads the trade's line and the stock's (lib/agent/reply-lines.ts); the page, the card.
  forModel: actingText,
  gateLog: "place_trade",
  groupId: "Executing",

  progressLabel: (args) => {
    const t = args.ticker.toUpperCase();
    const verb = args.direction === "SHORT" ? "Shorting" : "Buying";
    const size = args.notional
      ? ` $${Math.round(args.notional).toLocaleString()}`
      : args.shares
        ? ` ${args.shares} shares of`
        : "";
    return `${verb}${size} ${t}`;
  },

  execute: async (given, ctx) => {
    // Normalize ticker to uppercase — model sometimes passes lowercase/mixed case,
    // which bypasses the duplicate check and hits Alpaca with a 422.
    const ticker = given.ticker.toUpperCase().trim();
    // Long or short, and the playbook, are the stock's research (expert review 4.1): one read, before anything is refused.
    const research = await prisma.thesis.findUnique({ where: { id: given.thesis_id }, select: { direction: true, setupId: true } });
    const direction: "LONG" | "SHORT" = research?.direction === "SHORT" ? "SHORT" : research?.direction === "LONG" ? "LONG" : given.direction ?? "LONG";
    // A market order: the price it sizes and expects to pay is the live quote now.
    let args = given;
    if (!(args.entry_price > 0)) {
      const quote = await getLatestPrice(ticker, ctx.alpacaCreds).catch(() => null);
      if (quote == null || !Number.isFinite(quote) || quote <= 0) {
        return blocked(ticker, direction, "no live price", `Trade blocked: no live price for $${ticker}. Call place_trade again once a quote comes back.`);
      }
      args = { ...args, entry_price: quote };
    }

    // An account-wide run buys for the thesis's own analyst, under its rules, pinned or not (analyst-scope.ts).
    if (accountWide(ctx)) {
      const owner = await prisma.thesis.findFirst({ where: { id: args.thesis_id, userId: ctx.userId }, select: { researchRun: { select: { agentConfigId: true } } } });
      ctx = await forTheStock(ctx, owner ? analystOf(owner) : null);
    }
    const effectiveAnalystId: string | undefined = ctx.analystId;
    try {
      // 0a. Universe exclusion check — hard reject
      // exclusionList is the hard block dimension of Universe. The analyst's
      // system prompt already narrates Universe but we don't trust the model
      // to always respect it — this is the backstop.
      if (isExcluded(ticker, { exclusionList: ctx.exclusionList })) {
        const blockedMsg = `${ticker} is on this analyst's exclusion list, so this analyst doesn't buy it. Taking it off the list is the owner's change, in the analyst's settings.`;
        return {
          summary: `Trade blocked: $${ticker} — excluded`,
          data: {
            success: false,
            ticker,
            status: "FAILED" as const,
            direction: direction,
            message: blockedMsg,
            tickers: [{ ticker, tag: "Failed", summary: blockedMsg, actionIcon: "failed" }],
          },
          sources: [],
        };
      }

      // 0a.5. Trading-paused gate — `AgentConfig.enabled === false` means
      // NO NEW TRADES from any code path. The morning cron already filters on
      // `enabled: true`, but tactical runs (fired by the trigger evaluator)
      // and principal-chat sessions don't. Without this gate, disabling an
      // analyst stops the morning routine but still allows trigger-fired
      // tactical runs to call place_trade. This guard makes "disabled"
      // mean what it says.
      //
      // Close_position remains UNGATED — existing positions stay manageable
      // (stops auto-fire, manual exits work, trims/adds via manage_position
      // ALSO ungated because they assume an existing position). Only NEW
      // entries via place_trade are blocked.
      //
      // Filed under: real-life compliance need 2026-05-28 — a paused analyst
      // must NOT enter new positions while the user works out disclosure
      // requirements. See the upcoming "trade-as-proposal" workstream for
      // the durable answer.
      if (effectiveAnalystId) {
        const analystEnabledCheck = await prisma.agentConfig.findUnique({
          where: { id: effectiveAnalystId },
          select: { enabled: true, name: true, tradingEnvironment: true, accountId: true },
        });
        // A buy is for an analyst on the run's own account, and lands in that analyst's own book.
        // A run opened before a promote or demote would buy in the old one (2026-11-19).
        if (analystEnabledCheck?.accountId && analystEnabledCheck.accountId !== ctx.accountId) {
          return blocked(ticker, direction, "not this account's analyst", `Trade blocked: that analyst is not on this account.`);
        }
        const runBook = ctx.runEnvironment ?? "PAPER";
        const analystBook = analystEnabledCheck?.tradingEnvironment;
        if ((analystBook === "PAPER" || analystBook === "LIVE") && analystBook !== runBook) {
          const name = (b: string) => (b === "LIVE" ? "Live" : "Paper");
          return blocked(ticker, direction, "wrong book", `Trade blocked: this run was opened on ${name(runBook)} and ${analystEnabledCheck?.name} now trades on ${name(analystBook)}. Start a new run to buy it.`);
        }
        if (analystEnabledCheck && !analystEnabledCheck.enabled) {
          const blockedMsg =
            `Trade blocked: analyst "${analystEnabledCheck.name}" is disabled — ` +
            `new trades are paused. Existing positions remain manageable ` +
            `(stops fire, exits work). Re-enable the analyst in settings to ` +
            `resume entries.`;
          return {
            summary: `Trade blocked: $${ticker} — analyst paused`,
            data: {
              success: false,
              ticker,
              status: "FAILED" as const,
              direction: direction,
              message: blockedMsg,
              tickers: [{ ticker, tag: "Paused", summary: blockedMsg, actionIcon: "failed" }],
            },
            sources: [],
          };
        }
      }

      // 0. Check for existing open position (scoped to this analyst only).
      // Trade-as-Proposal: include PENDING_APPROVAL so the agent can't
      // propose a duplicate while one is awaiting the user's decision. A
      // pending proposal counts as committed exposure for dedup purposes.
      const existingPosition = await prisma.position.findFirst({
        where: {
          userId: ctx.userId,
          analystId: effectiveAnalystId ?? undefined,
          symbol: ticker,
          status: { in: ["OPEN", "PENDING_APPROVAL"] },
        },
        select: { id: true, symbol: true, status: true },
      });

      // One card per stock (lib/proposals/one-card.ts): a buy already waiting stays as it is.
      if (existingPosition?.status === "PENDING_APPROVAL") {
        const waiting = await prisma.order.findFirst({
          where: { positionId: existingPosition.id, status: "AWAITING_APPROVAL" },
          select: { id: true, quantity: true },
        });
        const waits = alreadyWaits("OPEN", waiting?.quantity ?? 0, ticker);
        return {
          summary: waits.summary,
          data: { success: true, ticker, status: "PROPOSED" as const, direction: direction, orderId: waiting?.id ?? null, message: waits.message, tickers: waits.tickers },
          sources: [],
        };
      }
      if (existingPosition) {
        const blockedMsg = `We already own ${ticker}: to buy more, add to it.`;
        return {
          summary: `Trade blocked: $${ticker} — we already own it`,
          data: {
            success: false,
            ticker,
            status: "FAILED" as const,
            direction: direction,
            message: blockedMsg,
            tickers: [{ ticker, tag: "Failed", summary: blockedMsg, actionIcon: "failed" }],
          },
          sources: [],
        };
      }

      // 0b. Analyst config guardrails — maxOpenPositions,
      // tradeSize. Previously these were advisory (passed to the
      // prompt) and the model could ignore them. Now they're hard gates:
      // a violation returns a FAILED trade result. This protects the
      // paper book from the model overriding its own stated rules.

      // ── Guardrail 0: thesis direction is committed (LONG or SHORT) ──
      // An UNRESEARCHED seed is a user/builder/editor watchlist entry
      // awaiting first research. It has no triggers and no belief.
      // place_trade on such a row would create an open position with no
      // exit plan AND violate the legal (direction, status) pairs. The
      // agent must promote the seed → LONG/SHORT via update_thesis first.
      //
      // An unresearched seed is direction=null. This gate is an ALLOWLIST —
      // it rejects ANYTHING that is not exactly 'LONG' or 'SHORT'. A
      // null-direction seed must NEVER become trade-eligible. Regression:
      // place-trade.test.ts "rejects a null-direction (unresearched) seed".
      // Note: there is NO staleness gate here. Research-age decisions
      // belong to the REVIEW flow, not the TRADE flow — the agent's
      // research's date is on its row, it judges whether it is out of date
      // for the decision, and the playbook's look trigger drives that work.
      // See docs/plans/REVIEW_REFRESH_CADENCE.md (P1-1).
      if (research && research.direction !== "LONG" && research.direction !== "SHORT") {
        const msg = `${ticker} has no research yet: send it to the Writer to write it first, then buy it on the same thesis.`;
        return {
          summary: `Trade blocked: $${ticker} — no research yet (send it to the Writer first)`,
          data: {
            success: false,
            ticker,
            status: "FAILED" as const,
            direction,
            message: msg,
            tickers: [{ ticker, tag: "Failed", summary: msg, actionIcon: "failed" }],
          },
          sources: [],
        };
      }

      // ── Buys need a playbook: the owner's switch (expert review 4.1) ──
      // On (the default), a stock whose research names no playbook isn't
      // bought, whoever places it: an agent, an Auto trigger, the owner's chat.
      // Off, the buy goes ahead and the reply says what the holding won't get.
      const playbook = research?.setupId ? getSetup(research.setupId) : undefined;
      if (research && !playbook) {
        const account = await Promise.resolve()
          .then(() => prisma.account.findUnique({ where: { id: ctx.accountId }, select: { buysNeedPlaybook: true } }))
          .catch(() => null);
        if (account?.buysNeedPlaybook === true) {
          return blocked(
            ticker,
            direction,
            `playbook ${NO_PLAYBOOK}`,
            `Trade blocked: ${ticker}'s playbook is none, and the owner's setting Buys need a playbook is on. Send it to the Writer to pick one, then buy it.`,
          );
        }
      }

      // ── Guardrail 2: open position count < maxOpenPositions ────────
      // Trade-as-Proposal: count PENDING_APPROVAL too. A pending proposal
      // commits a slot — the user shouldn't see the agent propose a 6th
      // trade while 5 unapproved buys are already queued against the cap.
      if (ctx.maxOpenPositions != null && effectiveAnalystId) {
        // In the run's book only (lib/agent/slots.ts): a live analyst's paper positions take no live slot.
        const openCount = await slotCount(effectiveAnalystId, ctx.runEnvironment ?? "PAPER");
        if (openCount >= ctx.maxOpenPositions) {
          const blockedMsg = `Trade blocked: this analyst already has ${openCount} open position${openCount !== 1 ? "s" : ""}, which is its limit of ${ctx.maxOpenPositions}. Replacing a holding is the owner's decision: in your note on $${ticker}, name the holding it would replace and why this is the better use of the money, or say it waits for room.`;
          // The same block as always — plus one line where a person looks
          // (DAV-286: ISRG was blocked here twice with nothing on screen).
          if (!ctx.dryRun) {
            await recordBuyBlockedByFull({ ticker, analystId: effectiveAnalystId, environment: ctx.runEnvironment ?? "PAPER", open: openCount, max: ctx.maxOpenPositions, runId: ctx.runId });
          }
          return {
            summary: `Trade blocked: $${ticker} — at max open positions`,
            data: {
              success: false,
              ticker,
              status: "FAILED" as const,
              direction: direction,
              message: blockedMsg,
              tickers: [{ ticker, tag: "Failed", summary: blockedMsg, actionIcon: "failed" }],
            },
            sources: [],
          };
        }
      }

      // ── Guardrail 3: the sale against entry_price and the live price ──
      // The holding's sale is the price this call names (sell_if_below), or the
      // playbook's floor priced from the chart, never a line on the thesis: a
      // watch's lines end the watch and never sell. For a LONG it sits BELOW the
      // price and for a SHORT above it; one already crossed would sell on the
      // first trigger check after the fill. Quote failure skips the live check
      // (the entry check is the static fallback).
      let stop: number | null = args.sell_if_below != null && args.sell_if_below > 0 ? args.sell_if_below : null;
      // Whose floor it is, for the reply: named with the buy, or the playbook's priced by code.
      let floorBy: "named" | "playbook" = "named";
      // Where the stop sits against the playbook's line and the analyst's widest stop, said in the reply.
      let floorNote: string | null = null;
      // The analyst's widest stop: no stop with the buy sits further under it (expert review 1.12-1).
      const widestPct = (await loadAutoStopFor({ analystId: effectiveAnalystId, accountId: ctx.accountId })).pct;
      if (stop != null && !args.sell_reason?.trim()) {
        return blocked(ticker, direction, "the sell price has no reason", `Trade blocked: sell_if_below $${stop.toFixed(2)} needs its sell_reason, the structure it sits under, in one sentence. Send both, or leave sell_if_below out for the playbook's line or the widest stop.`);
      }
      // None named: the playbook's chart line on today's chart, or the analyst's widest stop (priceTheFloor).
      if (stop == null) {
        const floor = await priceTheFloor({ thesisId: args.thesis_id, ticker, entry: args.entry_price, direction: direction, accountId: ctx.accountId, widestPct });
        if ("refused" in floor) return blocked(ticker, direction, "no floor", `Trade blocked: ${floor.refused} Name the floor (sell_if_below) under structure on the chart, with its reason.`);
        stop = floor.price;
        floorNote = floor.note;
        floorBy = "playbook";
      }
      if (stop != null) {
        let livePrice: number | null = null;
        try {
          const p = await getLatestPrice(ticker, ctx.alpacaCreds);
          livePrice = Number.isFinite(p) && p > 0 ? p : null;
        } catch (quoteErr) {
          console.warn(`[place_trade] live-price check skipped for ${ticker}: ${quoteErr instanceof Error ? quoteErr.message : quoteErr}`);
        }
        const long = direction === "LONG";
        const crossed = (price: number) => (long ? stop >= price : stop <= price);
        const at = crossed(args.entry_price) ? { what: "the buy price", price: args.entry_price } : livePrice != null && crossed(livePrice) ? { what: "the current price", price: livePrice } : null;
        if (at) {
          return blocked(ticker, direction, "the sale is past the price", `Trade blocked: the sale $${stop.toFixed(2)} is at or ${long ? "above" : "below"} ${at.what} $${at.price.toFixed(2)}. A ${long ? "long" : "short"}'s sale sits ${long ? "below" : "above"} the price: name one under structure ${long ? "below" : "above"} it, then call place_trade again.`);
        }
      }

      // The size: the analyst's trade size, full or half (the model's pick; an
      // Auto buy, which no model writes, is full), never over most in one stock
      // (sizeBuy, lib/agent/position-sizing.ts). Only the owner's chat names
      // dollars, honored as given with a line. The stop decides when we sell;
      // it sizes nothing (the owner's decision, Dec 3, 2026). Whatever sized
      // it, the reply and the run's event carry the open-risk, industry and
      // market lines: lines the agent reads, never refusals, never on the proposal.
      const [sizingThesis, accountRisk, stockGics] = await Promise.all([
        prisma.thesis.findUnique({
          where: { id: args.thesis_id },
          select: { setupId: true, catalystDate: true },
        }),
        loadAccountRisk({
          accountId: ctx.accountId,
          environment: ctx.runEnvironment ?? "PAPER",
          creds: ctx.alpacaCreds,
        }).catch(() => null),
        getStockGics([ticker]).then((m) => m.get(ticker.toUpperCase()) ?? null).catch(() => null),
      ]);
      // The setup's sale rules, on the sale: the 06:30 snapshot's ATR, the account's overrides. The widest stop (the
      // owner's setting) refuses; a named stop inside a normal day's move is a line in numbers, never a refusal: the
      // agent decides (g-audit-too-volatile). The playbook's own stop says it in its note (playbookFloor).
      const setup = stop != null && sizingThesis?.setupId ? getSetup(sizingThesis.setupId, await loadSetupOverrides(ctx.accountId)) : undefined;
      let normalDay: string | null = null;
      if (setup && stop != null) {
        const bad = widestStopProblem({ entry: args.entry_price, stop, widestPct });
        if (bad) return blocked(ticker, direction, "the sale is wider than the analyst's widest stop", `Trade blocked: ${bad}. Then call place_trade again.`);
        if (floorBy === "named") {
          const atr = (await loadIndicatorSnapshots([ticker]).catch(() => null))?.get(ticker)?.atr14 ?? null;
          normalDay = normalDayLine({ setup, entry: args.entry_price, stop, atr: atr != null ? Math.round(atr * 100) / 100 : null });
        }
      } else if (stop != null && direction === "LONG" && stop < autoStopPrice(args.entry_price, widestPct)) {
        // No playbook: the analyst's widest stop still caps the sale.
        const lowest = autoStopPrice(args.entry_price, widestPct);
        return blocked(ticker, direction, "the sale is wider than the analyst's widest stop", `Trade blocked: the sale $${stop.toFixed(2)} is ${(((args.entry_price - stop) / args.entry_price) * 100).toFixed(1)}% under the buy, and this analyst's widest stop is ${widestPct}% (the owner's setting): no lower than $${lowest.toFixed(2)}. Name one at or above it, or leave sell_if_below out for the widest, then call place_trade again.`);
      }
      // What the buy expects (expert review 2.4): its playbook's price, in its trading days, wrong under the floor, priced from today's chart and kept on the order.
      const expectation = setup?.words.expects && direction === "LONG" ? priceExpectation({ setup, from: args.entry_price, floor: stop, chart: await loadFillChart(ticker), event: sizingThesis?.catalystDate ?? null }) : null;

      let resolvedShares: number | undefined;
      let resolvedNotional: number | undefined;
      const sizingNotes: string[] = [];
      const sizeSettings = { tradeSize: ctx.tradeSize, maxPositionTotal: ctx.maxPositionTotal };
      // Only the principal's chat may name dollars. One a run's model passed
      // anyway (an older prompt, a direct call) is ignored, not refused: the
      // trade size sizes the buy and the reply says so.
      const principalNotional =
        isPrincipalChat(ctx) && args.notional != null && args.notional > 0
          ? args.notional
          : isPrincipalChat(ctx) && args.shares != null && args.shares > 0
            ? args.shares * args.entry_price
            : null;
      if (principalNotional != null) {
        resolvedNotional = args.notional != null && args.notional > 0 ? args.notional : undefined;
        resolvedShares =
          args.shares != null && args.shares > 0 && resolvedNotional == null
            ? args.shares
            : Math.max(1, Math.floor(principalNotional / args.entry_price));
        sizingNotes.push(sizedByOwnerLine(principalNotional, sizeSettings));
      } else {
        const sized = sizeBuy({ ...sizeSettings, size: args.size ?? "full", price: args.entry_price });
        if ("refused" in sized) return blocked(ticker, direction, "no trade size", sized.refused);
        resolvedShares = sized.shares;
        resolvedNotional = sized.notional;
        sizingNotes.push(sized.line);
      }
      // The position and its floor in the account's terms, as an order ticket shows them (expert review 4.1).
      sizingNotes.unshift(
        positionLine({
          shares: resolvedShares ?? 1,
          notional: resolvedNotional ?? (resolvedShares ?? 1) * args.entry_price,
          entry: args.entry_price,
          equity: accountRisk?.equity ?? null,
          stop,
          direction,
          floorBy: floorBy === "playbook" ? "playbook" : isPrincipalChat(ctx) ? "chat" : "agent",
          hasPlaybook: playbook != null,
        }),
      );
      // A buy on a stock with no playbook says what the holding won't get (expert review 4.1); the agent, or the owner, decides.
      if (floorNote) sizingNotes.push(floorNote);
      if (normalDay) sizingNotes.push(normalDay);
      if (research && !playbook) sizingNotes.push(noPlaybookLine(ticker));
      if (accountRisk?.open && accountRisk.equity) {
        // What this buy adds to the account's loss if every floor hit: its shares over the distance to its own floor.
        const perShare = stop == null ? 0 : direction === "SHORT" ? stop - args.entry_price : args.entry_price - stop;
        const addedRisk = Math.max(0, perShare) * (resolvedShares ?? 0);
        sizingNotes.push(heatLine(accountRisk.open, accountRisk.equity, addedRisk));
        // The stock's industry and sector, and their share of the account after this buy (expert review 1.14-4).
        const shares = industryShareLine(accountRisk.open, stockGics?.place.subIndustry.code, ticker, {
          equity: accountRisk.equity,
          tradeNotional: resolvedNotional ?? (resolvedShares ?? 1) * args.entry_price,
        });
        if (shares) sizingNotes.push(shares);
      }
      // Use margin off (the owner's setting): the buy is paid from cash, whoever places it (lib/trading/margin.ts).
      const short = await cashProblem({
        accountId: ctx.accountId,
        userId: ctx.userId,
        environment: ctx.runEnvironment ?? "PAPER",
        creds: ctx.alpacaCreds,
        symbol: ticker,
        side: direction === "LONG" ? "BUY" : "SELL",
        cost: resolvedNotional ?? (resolvedShares ?? 1) * args.entry_price,
        // A run's full buy may be proposed at half; the owner's chat named its own amount.
        canHalve: principalNotional == null && (args.size ?? "full") === "full",
      });
      if (short) {
        return {
          summary: `Trade blocked: $${ticker} — not enough cash`,
          data: { success: false, ticker, status: "FAILED" as const, direction: direction, message: `Trade blocked: ${short}`, tickers: [{ ticker, tag: "Failed", summary: short, actionIcon: "failed" }] },
          sources: [],
        };
      }
      if (direction === "SHORT") sizingNotes.push(SHORT_CASH_LINE);
      if (accountRisk?.regime) sizingNotes.push(accountRisk.regime.line);
      // Where the event date sits against its playbook's buying window
      // (DAV-338): a line the agent reads, never a refusal.
      const windowLine = sizingThesis ? eventWindowLine(sizingThesis) : null;
      if (windowLine) sizingNotes.push(windowLine);
      // How far the stock is from its own buy triggers: a line the agent reads, never a refusal.
      const buyLine = await buyTriggersLine(args.thesis_id, { userId: ctx.userId, analystId: effectiveAnalystId, alpacaCreds: ctx.alpacaCreds });
      if (buyLine) sizingNotes.push(buyLine);

      // ── Workstream B: DB-first write path ────────────────────────────────
      // Old flow: Alpaca first, then DB. A crash between the two left an
      // invisible Alpaca position with no DB attribution. New flow: DB first
      // with a server-generated idempotencyKey, then Alpaca with that key as
      // client_order_id. If the Alpaca call doesn't return cleanly, the
      // PENDING Order row is recoverable by reconcile-orders looking it up
      // by client_order_id.

      const analystId = effectiveAnalystId;
      if (!analystId) {
        throw new Error(`Cannot place trade: thesis ${args.thesis_id} names no analyst on this account.`);
      }

      const finalShares = resolvedShares ?? 1;
      const idempotencyKey = randomUUID();
      const placedAt = new Date();

      // 2. DB tx: create the row of record. avgCost starts at the entry guess
      // and is corrected to the real fill price in step 4.
      const positionEnvironment = ctx.runEnvironment ?? "PAPER";
      // The order's terms, the owner's fill-in (expert review 1.13-5): a buy is a Day limit at the price it fired at,
      // or the live price read above, plus his chase; a short goes at the market. Sent as is, or kept on the card.
      const terms = await fillInFor(ctx.accountId, {
        side: direction === "LONG" ? "BUY" : "SELL",
        intent: "OPEN",
        price: answeredLine(ctx.firedTrigger, ticker, "BUY")?.price ?? args.entry_price,
      });

      // A buy is written under its watch's lock, the lock the write that ends a watch takes (lib/proposals/watch-ends.ts):
      // a watch that ended since this run read it has nothing left to buy on, so nothing is written or sent.
      const written = await prisma.$transaction(async (tx: TransactionClient) => {
        if (args.thesis_id && (await watchEndedForBuy(tx, args.thesis_id))) return null;
        const pos = await tx.position.create({
          data: {
            analystId,
            userId: ctx.userId,
            accountId: ctx.accountId,
            environment: positionEnvironment,
            symbol: ticker,
            direction: direction,
            status: "OPEN",
            quantity: finalShares,
            avgCost: args.entry_price,
            // The risk taken — never moves; the scorecard's R (DAV-248).
            initialStop: stop,
            // Per-thesis triggers (lib/agent/triggers/*) own ALL exit logic now.
            // The floor (the EXIT trigger written at the fill) and
            // any added Target-Price / Movement-Amount EXIT fire via the trigger
            // evaluator's 5-min cron — there's no parallel auto-close path. The
            // legacy exitStrategy="TRAILING" side-channel was removed; this
            // column stays "MANUAL" for legacy-row tolerance only.
            exitStrategy: "MANUAL",
            initialQty: finalShares,
          },
        });

        const ord = await tx.order.create({
          data: {
            positionId: pos.id,
            userId: ctx.userId,
            environment: positionEnvironment,
            symbol: ticker,
            side: direction === "LONG" ? "BUY" : "SELL",
            ...termsColumns(terms),
            quantity: finalShares,
            status: "PENDING",
            alpacaOrderId: null,
            idempotencyKey,
            intent: "OPEN",
            // First-class thesis link (P1-33 Activity tab) — the proposal
            // audit trail reads from Order, keyed by this.
            thesisId: args.thesis_id,
            ...(expectation ? { expectation: expectation as unknown as object } : {}),
            // The buy's floor and the analyst's reason: the fill writes them as the holding's floor trigger.
            floor: stop,
            floorReason: args.sell_reason?.trim() || null,
            createdAt: placedAt,
          },
        });

        await tx.positionEvent.create({
          data: {
            positionId: pos.id,
            eventType: "OPENED",
            description: `${direction} ${finalShares} shares of ${ticker} submitted at ~$${args.entry_price.toFixed(2)} (idem=${idempotencyKey.slice(0, 8)})`,
            priceAt: args.entry_price,
          },
        });

        await tx.tradeDecision.create({
          data: {
            runId: ctx.runId,
            analystId,
            userId: ctx.userId,
            accountId: ctx.accountId,
            symbol: ticker,
            decision: "INITIATE",
            reasoning: `${direction} ${finalShares} shares — submitting market order (${stop != null ? `the sale at $${stop.toFixed(2)}` : "no sell price"})`,
            thesisId: args.thesis_id,
            positionId: pos.id,
            orderId: ord.id,
          },
        });

        if (ctx.runId) {
          await tx.runEvent.create({
            data: {
              runId: ctx.runId,
              type: "trade_placed",
              title: `Trade submitted: ${direction} ${ticker}`,
              message: `${direction} ${finalShares} shares of ${ticker}`,
              payload: {
                ticker,
                direction: direction,
                entry: args.entry_price,
                stop_loss: stop,
                shares: finalShares,
                position_id: pos.id,
                order_id: ord.id,
                idempotency_key: idempotencyKey,
                sizing: sizingNotes,
              } as object,
            },
          });
        }

        return { position: pos, order: ord };
      });
      if (!written) return blocked(ticker, direction, "the watch ended", `${ticker} is no longer watched: its watch ended before the buy was written, so nothing was bought.`);
      const { position, order } = written;

      // ── Trade-as-Proposal seam ────────────────────────────────────────────
      // The DB rows exist. If the Account requires approval for buys,
      // maybeAwaitApproval flips Position→PENDING_APPROVAL + Order→
      // AWAITING_APPROVAL, sends the proposal email, and returns the
      // awaiting envelope. Tool returns early; nothing below this point
      // executes (no Alpaca submit, no polling, no thesis flip). When the
      // user clicks Approve, /api/proposals/[orderId]/approve picks up
      // from here — calls the same placeMarketOrder, relies on the
      // reconcile-orders cron for fill. When approval is OFF, this returns
      // null and the rest of the tool runs exactly as today.
      // See docs/plans/TRADE_AS_PROPOSAL.md.
      {
        // The proposal's reason: your chat's words when it gave them; a run's
        // note on the stock lands here at the end of the run
        // (lib/proposals/auto-writeup.ts). Never the thesis snapshot: that is
        // the writer's overview, not why we are buying now (NVTS, 2026-06-04).
        // The sizing lines go to the agent's reply and the run's event, never
        // on the proposal.
        const proposalRationale: string | null = args.entry_rationale?.trim() || null;
        const awaiting = await maybeAwaitApproval({
          accountId: ctx.accountId,
          positionId: position.id,
          orderId: order.id,
          intent: "OPEN",
          environment: positionEnvironment,
          rationale: proposalRationale,
          triggerIds: answers(ctx.firedTrigger, ticker, "BUY"),
          firedLine: answeredLine(ctx.firedTrigger, ticker, "BUY"),
          proposedPrice: args.entry_price,
        });
        if (awaiting?.alreadyWaiting) {
          const waits = alreadyWaits(awaiting.alreadyWaiting.intent ?? "OPEN", awaiting.alreadyWaiting.quantity, ticker, awaiting.alreadyWaiting.analyst);
          return {
            summary: waits.summary,
            data: { success: true, ticker, status: "PROPOSED" as const, direction: direction, orderId: awaiting.orderId, message: waits.message, tickers: waits.tickers },
            sources: [],
          };
        }
        if (awaiting?.state === "awaiting_approval") {
          return {
            summary: `Proposed: ${direction} ${finalShares} $${ticker}`,
            data: {
              success: true,
              ticker,
              status: "PROPOSED" as const,
              direction: direction,
              ...awaitingApprovalEnvelope({
                awaiting,
                ticker,
                direction: direction,
                intent: "OPEN",
                shares: finalShares,
                estimatedPrice: args.entry_price,
              }),
              sizing: sizingNotes,
            },
            sources: [{ provider: "Hindsight", title: `Proposal ${ticker}` }],
          };
        }
      }

      // 3. Submit to Alpaca with client_order_id = idempotencyKey.
      let alpacaOrderId: string | null = null;
      let submitOutcome: "ok" | "rejected" | "uncertain" = "ok";
      try {
        const alpacaOrder = await placeMarketOrder({
          symbol: ticker,
          ...(resolvedNotional != null ? { notional: resolvedNotional } : { qty: resolvedShares }),
          side: direction === "LONG" ? "buy" : "sell",
          clientOrderId: idempotencyKey,
          terms,
        }, ctx.alpacaCreds, positionEnvironment);
        alpacaOrderId = alpacaOrder.id;
        await prisma.order.update({
          where: { id: order.id },
          data: {
            alpacaOrderId,
            alpacaSubmittedAt: placedAt,
            alpacaConfirmedAt: new Date(),
          },
        });
      } catch (submitErr) {
        submitOutcome = classifyAlpacaError(submitErr);
        const msg = submitErr instanceof Error ? submitErr.message : String(submitErr);
        if (submitOutcome === "rejected") {
          // Definitive no from Alpaca. Mark Order REJECTED and Position
          // CANCELLED so the book doesn't carry a phantom OPEN row.
          console.warn(
            `[place_trade] Alpaca rejected order for ${ticker} (idem=${idempotencyKey.slice(0, 8)}): ${msg}`,
          );
          await prisma.$transaction([
            prisma.order.update({
              where: { id: order.id },
              data: { status: "REJECTED", alpacaSubmittedAt: placedAt, alpacaConfirmedAt: new Date() },
            }),
            prisma.position.update({
              where: { id: position.id },
              data: { status: "CANCELLED", closedAt: new Date(), closeReason: "MANUAL" },
            }),
            prisma.positionEvent.create({
              data: {
                positionId: position.id,
                eventType: "CLOSED",
                description: `Alpaca rejected: ${msg}`,
                priceAt: args.entry_price,
              },
            }),
          ]);
          return {
            summary: `Trade rejected: $${ticker}`,
            data: {
              success: false,
              ticker,
              status: "FAILED" as const,
              direction: direction,
              message: `Alpaca rejected: ${msg}`,
              tickers: [{ ticker, tag: "Rejected", summary: msg, actionIcon: "failed" }],
            },
            sources: [],
          };
        }
        // Uncertain — network/5xx/timeout. Order may or may not have landed.
        // Leave Order PENDING; reconcile-orders looks it up by client_order_id.
        console.error(
          `CRITICAL-SYNC-UNCERTAIN [place_trade] Alpaca submit uncertain for ${ticker} (idem=${idempotencyKey.slice(0, 8)}): ${msg}. Reconcile will recover by client_order_id.`,
        );
        await prisma.order.update({
          where: { id: order.id },
          data: { alpacaSubmittedAt: placedAt },
        });
        return {
          summary: `Trade submitted (status uncertain): $${ticker}`,
          data: {
            success: true,
            ticker,
            status: "PENDING" as const,
            fillStatus: "PENDING" as const,
            direction: direction,
            shares: finalShares,
            entryPrice: args.entry_price,
            stopLoss: stop,
            positionId: position.id,
            orderId: order.id,
            alpacaOrderId: null,
            placedAt: placedAt.toISOString(),
            filledAt: null,
            message: `Submission status uncertain (${msg}). Reconcile cron will resolve via client_order_id.`,
            tickers: [{ ticker, tag: "Pending", summary: "Awaiting reconcile", actionIcon: "buy" }],
          },
          sources: [{ provider: "Alpaca", title: `Trade ${ticker} (pending)` }],
        };
      }

      // 4. Poll up to 5s for fill, then promote to FILLED + correct avgCost.
      let fillPrice = args.entry_price;
      let fillQty: number | null = null;
      let didFill = false;
      let filledAt: Date | null = null;
      const deadline = Date.now() + 5_000;
      while (Date.now() < deadline && alpacaOrderId) {
        const probed = await getOrder(alpacaOrderId, ctx.alpacaCreds);
        if (probed.status === "filled" && probed.filled_avg_price) {
          fillPrice = parseFloat(probed.filled_avg_price);
          // Alpaca's filled_qty is ground truth — notional orders fill
          // fractionally, and Math.floor(notional/fillPrice) under-reports
          // the actual qty, leaking the fraction as an Alpaca-only orphan
          // when we later close at the DB's truncated qty (AGL-2026-05-12).
          fillQty = probed.filled_qty ? parseFloat(probed.filled_qty) : null;
          didFill = true;
          filledAt = probed.filled_at ? new Date(probed.filled_at) : new Date();
          break;
        }
        if (["cancelled", "expired", "rejected"].includes(probed.status)) {
          // Cancelled-with-partial-fill: Alpaca took some shares before killing
          // the rest. Adopt the partial fill via the didFill path below.
          // Without this the DB marks CANCELLED while Alpaca keeps the shares
          // (the NVDA-2026-05-11 orphan).
          const partialQty = parseFloat(probed.filled_qty ?? "0");
          const partialPrice = probed.filled_avg_price ? parseFloat(probed.filled_avg_price) : 0;
          if (partialQty > 0 && partialPrice > 0) {
            fillPrice = partialPrice;
            fillQty = partialQty;
            didFill = true;
            filledAt = probed.filled_at ? new Date(probed.filled_at) : new Date();
            break;
          }
          await prisma.$transaction([
            prisma.order.update({
              where: { id: order.id },
              data: { status: "CANCELLED", alpacaConfirmedAt: new Date() },
            }),
            prisma.position.update({
              where: { id: position.id },
              data: { status: "CANCELLED", closedAt: new Date(), closeReason: "MANUAL" },
            }),
          ]);
          return {
            summary: `Trade ${probed.status}: $${ticker}`,
            data: {
              success: false,
              ticker,
              status: "FAILED" as const,
              direction: direction,
              message: `Alpaca order ${probed.status}`,
              tickers: [{ ticker, tag: probed.status, summary: `Alpaca ${probed.status}`, actionIcon: "failed" }],
            },
            sources: [],
          };
        }
        await new Promise((r) => setTimeout(r, 1_000));
      }

      if (didFill) {
        // Trust Alpaca's filled_qty (fractional for notional orders). Fall
        // back to the local share count only if Alpaca didn't return it.
        const finalSharesAfterFill =
          fillQty != null && fillQty > 0
            ? fillQty
            : (resolvedShares ?? finalShares);
        await prisma.$transaction([
          prisma.order.update({
            where: { id: order.id },
            data: {
              status: "FILLED",
              filledPrice: fillPrice,
              filledQty: finalSharesAfterFill,
              filledAt: filledAt ?? new Date(),
            },
          }),
          prisma.position.update({
            where: { id: position.id },
            data: {
              avgCost: fillPrice,
              quantity: finalSharesAfterFill,
              initialQty: finalSharesAfterFill,
            },
          }),
          prisma.positionEvent.create({
            data: {
              positionId: position.id,
              eventType: "OPENED",
              description: `Filled: ${direction} ${finalSharesAfterFill} shares at $${fillPrice.toFixed(2)}`,
              priceAt: fillPrice,
            },
          }),
        ]);
      } else {
        // Order accepted but not filled within poll window — leave PENDING.
        // reconcile-orders will pick it up via alpacaOrderId.
        try {
          fillPrice = await getLatestPrice(args.ticker, ctx.alpacaCreds);
        } catch {
          /* keep entry_price */
        }
      }

      // A PROMOTED row (the first live run's re-entry) flips to HOLDING in armHeldLadderOnFill below, as a watch does.

      // suppress unused warning if a path doesn't read submitOutcome
      void submitOutcome;

      // Watchlist-collapse: WATCHING → ACTIVE promotion is the new "graduation."
      // The thesis row's status flip is what takes it off the watchlist view
      // (which is just `Thesis WHERE status='WATCHING'`). Write a PROMOTED
      // audit row so the run summary's "Promoted (now active)" bucket can
      // derive from ThesisUpdate.
      //
      // Also regenerate triggers for the HELD-side template. Pre-A2 the
      // WATCHING-side triggers (which include an ENTER predicate on the
      // breakout level) stayed in place after promotion — so every day
      // price ticked above the (now-stale) ENTER level the trigger
      // evaluator fired another ENTER tactical run on a position the
      // analyst already held. 2026-05-19 audit: 35 of 36 ENTER tactical
      // runs over 14 days fired on already-held tickers (AVGO 8×, GOOGL
      // 7×, etc.). HELD templates have stops, target-hit REVIEW, and
      // review clocks — no ENTER, because you can't enter what
      // you already hold.
      // ONE implementation, shared with the approval path
      // (promoteThesisOnApproval). Fail-soft inside. Only at the fill (expert review 1.13-5): a limit that
      // works on is no holding yet, and reconcile-orders moves the stock onto Holding when it fills
      // (moveStockOntoHolding); one that never fills leaves the watch as it was.
      if (didFill) await armHeldLadderOnFill({
        analystId,
        ticker,
        fillPrice,
        stopLoss: stop,
        stopReason: args.sell_reason,
        positionId: position.id,
        runId: ctx.runId,
        via: "place_trade",
      });
      // Filled now: the run after the fill puts on the holding's triggers. A fill that lands later is the reconciler's.
      if (didFill) await sendBuyFilled(order.id);

      // Fetch post-trade portfolio context (non-fatal)
      let portfolioUpdate: { remainingSlots: number; remainingBuyingPower: number; openPositionCount: number } | null = null;
      try {
        // Trade-as-Proposal: count PENDING_APPROVAL positions toward the
        // slot total so the agent's view of remainingSlots is accurate.
        const currentOpenCount = await slotCount(analystId, ctx.runEnvironment ?? "PAPER");
        const postAccount = await getAccount(ctx.alpacaCreds);
        portfolioUpdate = {
          remainingSlots: (ctx.maxOpenPositions ?? 5) - currentOpenCount,
          remainingBuyingPower: parseFloat(postAccount.buying_power),
          openPositionCount: currentOpenCount,
        };
      } catch (portfolioErr) {
        console.warn("[tool] place_trade portfolio update fetch failed:", portfolioErr);
      }

      // Trade-opened alert — fire-and-forget. Only emails when the order
      // actually filled (avgCost is meaningful then). Two gates:
      //   1. AgentConfig.emailAlerts — owner opt-out per analyst.
      //   2. isInsideMorningBatch — suppress for trades inside the 10 AM
      //      morning cron's MORNING_PLAN runs; the 11 AM daily digest
      //      will consolidate them. Off-cycle trades (tactical, discovery,
      //      manual user clicks outside the morning window) still fire
      //      immediate emails per call.
      // Never blocks or fails the trade path.
      if (didFill) {
        const emailedShares = resolvedShares ?? finalShares;
        const emailedAvgCost = fillPrice;
        void (async () => {
          try {
            // Fetch the run mode to decide morning-batch suppression.
            const run = ctx.runId
              ? await prisma.researchRun.findUnique({
                  where: { id: ctx.runId },
                  select: { mode: true },
                })
              : null;
            if (isInsideMorningBatch(run?.mode)) {
              return; // digest will cover it
            }
            const config = await prisma.agentConfig.findUnique({
              where: { id: analystId },
              select: { emailAlerts: true, name: true },
            });
            if (!config?.emailAlerts) return;
            // Every account member subscribed to TRADE_ACTIVITY gets the
            // alert (default: all members; per-member opt-out on
            // /settings/team). Falls back to the placing user only when
            // the account has no membership rows.
            const recipients = await getEmailRecipients(
              ctx.accountId,
              "TRADE_ACTIVITY",
              { fallbackUserId: ctx.userId },
            );
            if (recipients.length === 0) return;
            const thesis = await prisma.thesis.findUnique({
              where: { id: args.thesis_id },
              select: { outlookReason: true, coreBelief: true },
            });
            const verb = direction === "LONG" ? "📈 Bought" : "📉 Shorted";
            const livePrefix = positionEnvironment === "LIVE" ? "[LIVE] " : "";
            const subject = `${livePrefix}${verb} ${ticker} — ${config.name}`;
            const html = tradeOpenedHtml({
              ticker,
              direction: direction,
              qty: emailedShares,
              avgCost: emailedAvgCost,
              currentPrice: fillPrice,
              stopLoss: stop,
              analystName: config.name,
              thesisSummary: thesis ? (opinionSummary(thesis) || null) : null,
              environment: positionEnvironment,
              positionId: position.id,
              openedAt: position.openedAt ?? new Date(),
            });
            await Promise.all(
              recipients.map((to) => sendEmail({ to, subject, html })),
            );
          } catch (err) {
            console.warn(
              "[place_trade] trade-opened email failed:",
              err instanceof Error ? err.message : err,
            );
          }
        })();
      }

      const message = didFill
        ? `${direction} ${finalShares} shares of ${ticker} filled at $${fillPrice.toFixed(2)}`
        : `${direction} ${finalShares} shares of ${ticker} sent (${termsWords(terms)}) and not filled yet (current price $${fillPrice.toFixed(2)}). It stays on Watching until it fills; the floor goes on at the fill. An order for the day that hasn't filled by the close is cancelled and nothing is bought.`;

      const tickerTag = direction === "LONG" ? "Long" : "Short";
      const tickerSummary = didFill
        ? `Placed ${direction} ${finalShares} shares @ $${fillPrice.toFixed(2)} — ${stop != null ? `the sale at $${stop.toFixed(2)}` : "no sell price"}`
        : `Order submitted (pending): ${direction} ${finalShares} shares @ $${fillPrice.toFixed(2)}`;

      return {
        summary: didFill
          ? `Placed order: ${direction} ${finalShares} $${ticker} @ $${fillPrice.toFixed(2)}`
          : `Order submitted (pending): ${direction} ${finalShares} $${ticker}`,
        data: {
          success: true,
          ticker,
          status: didFill ? ("FILLED" as const) : ("PENDING" as const),
          fillStatus: didFill ? ("FILLED" as const) : ("PENDING" as const),
          direction: direction,
          shares: finalShares,
          entryPrice: fillPrice,
          stopLoss: stop,
          positionId: position.id,
          orderId: order.id,
          alpacaOrderId,
          placedAt: placedAt.toISOString(),
          filledAt: filledAt ? filledAt.toISOString() : null,
          message,
          sizing: sizingNotes,
          ...(portfolioUpdate ? { portfolioUpdate } : {}),
          tickers: [{ ticker, tag: tickerTag, summary: tickerSummary, actionIcon: "buy" }],
        },
        sources: [{ provider: "Alpaca", title: `Trade ${ticker}` }],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Trade placement failed";
      console.error(`[tool] place_trade FAILED for ${ticker}: ${msg}`);
      return {
        summary: `Trade failed: $${ticker}`,
        data: {
          success: false,
          ticker,
          status: "FAILED" as const,
          direction: direction,
          message: msg,
          tickers: [{ ticker, tag: "Failed", summary: msg, actionIcon: "failed" }],
        },
        sources: [],
      };
    }
  },
}));
