// ── Tactical Run ──────────────────────────────────────────────────────────
// Consumes `app/thesis.trigger.fired` events emitted by trigger-evaluator.
// One event = one (thesis, trigger) pair = one focused agent run.
//
// Scope is deliberately narrow:
//   • Single ticker (thesis.ticker)
//   • Single decision (validate trigger, then act / update / pass)
//   • A trigger set to Auto makes its trade first, with no agent deciding;
//     the same run then writes it up with no trade tools, and its note
//     becomes the trade's reason (lib/proposals/auto-writeup.ts)
//   • 15 step budget (vs 65 for the daily run)
//   • write_note is the REQUIRED close-out — every tactical run
//     writes one ThesisUpdate row whether or not it traded.
//
// Tool surface comes from MODES["tactical"] in lib/agent/modes.ts.
// record_thesis is intentionally absent — tactical never mints new
// theses; a sale retires the thesis, and the next morning run's Just sold
// look decides whether it is watched again.

import { NonRetriableError } from "inngest";
import { isNotelessEdit } from "@/lib/agent/no-note";
import { fireLeft, tellFire, type FailedFire } from "@/lib/agent/triggers/lost-fire";
import { retryThenTell } from "@/lib/inngest/retry-then-tell";
import { inngest } from "@/lib/inngest/client";
import { prisma } from "@/lib/prisma";
import { ruleOnTheLine, writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { generateText, stepCountIs, type ModelMessage, type ToolSet } from "ai";
import { repeatRefusalGuard, repeatRefusalStop } from "@/lib/agent/repeat-refusal";
import { noteReminder } from "@/lib/agent/work-list-check";
import { COMPLETED, endRun, endingOf, hitStepLimit, isTimeout } from "@/lib/agent/run-end";
import { saveRunThread } from "@/lib/agent/run-thread";
import { modelFor, toolsByName, toolsForModel } from "@/lib/agent/model";
import { createResearchTools } from "@/lib/agent/tools";
import { pullThesisData } from "@/lib/agent/thesis-research/pull-data";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { fireMessage, recordFor, stockDepth } from "@/lib/agent/system-prompts/intraday-tactical";
import { buildAgentRequest } from "@/lib/agent/engine/build";
import type { ContextRun } from "@/lib/agent/context";
import type { SubjectOf } from "@/lib/agent/context/bundles";
import { readStock, stockOnScreen } from "@/lib/agent/context/the-stock";
import { saveShown } from "@/lib/agent/book-card";
import { openingOf } from "@/lib/agent/engine/engine";
import { conditionSentence, sentenceOf } from "@/lib/agent/triggers/condition";
import { MODES } from "@/lib/agent/modes";
import { addTokenUsage, emptyTokenUsage, recordTokenUsage } from "@/lib/agent/token-usage";
import { openaiCache } from "@/lib/agent/prompt-cache";
import { listOpenRefusalsForRun, recordOpenRefusalsEvent } from "@/lib/agent/gate-rejections";
import { getWatchlistSymbols } from "@/lib/agent/watchlist-symbols";
import { autoSellCloseReason, protectiveExitCloseReason } from "@/lib/agent/triggers/types";
import type { Trigger } from "@/lib/agent/triggers/types";
import { doItTrade, trimPctOf } from "@/lib/agent/triggers/fire-mode";
import { autoTradeLine, doItCall } from "@/lib/agent/triggers/do-it";
import { putNotesOnRunProposals, sendNoteWritten } from "@/lib/proposals/auto-writeup";
import { PAUSED_SALE_NOTE } from "@/lib/agent/triggers/paused";
import { sendNoViewWatch } from "@/lib/agent/thesis-writer-dispatch";
import { answeredLine, answers, firedTrigger, type FiredLine } from "@/lib/proposals/staged";
import { recordGateRejection } from "@/lib/agent/gate-rejections";
import { getLiveQuote } from "@/lib/market-data/live-quote";
import { freshQuotePrice } from "@/lib/market-data/quote-age";
import {
  loadLevelSources,
  resolveThesisLadder,
} from "@/lib/agent/triggers/load-levels";
import { eventDateLine } from "@/lib/agent/knowledge/setups";

// ── Types ───────────────────────────────────────────────────────────────

interface FiredPayload {
  thesisId: string;
  triggerId: string;
  analystId: string;
  ticker: string;
  action: Trigger["action"];
  /** Quote that fired the predicate (see evaluator). */
  firedPrice?: number | null;
  /** The fired trigger's line, priced from the chart when it fired (see evaluator). */
  firedLine?: FiredLine | null;
  /**
   * The facts behind the fire, when the predicate had any beyond price —
   * today, the reported earnings figures ("Reported 2026-08-26 (after
   * close): EPS $2.22 vs $2.14 est — beat by 3.8%…"). Set by the evaluator.
   * Goes into the kickoff message so the agent starts with the numbers
   * instead of spending a step fetching what fired it.
   */
  firedContext?: string | null;
  /** The other fires on the stock in the same pass, folded into this run (triggers/co-fire.ts). */
  coFired?: Array<{ triggerId: string; sentence: string; action?: string }>;
  /** A failed fire tried again (lib/inngest/retry-then-tell.ts). */
  recoveryTry?: number;
  firstTriedAt?: string;
}

// ── Helpers ─────────────────────────────────────────────────────────────

/**
 * Find the fired rung in an already-resolved ladder. Takes the resolved
 * array rather than the raw JSONB column so inherited rungs are findable
 * — see the call site.
 */
function findTriggerById(ladder: Trigger[], id: string): Trigger | null {
  const found = ladder.find((t) => t.id === id);
  if (!found || typeof found.id !== "string") return null;
  return found;
}

/**
 * Close reason for an Auto-sell. Always STOP or TARGET (never MANUAL/TIME):
 * a declined STOP counts as a declined sale, a TARGET sale sends the stock
 * back to watching.
 */
function directExitReason(
  trigger: Trigger,
  direction: string | null,
): "STOP" | "TARGET" {
  return autoSellCloseReason(trigger.predicate, direction);
}

// ── Inngest function ───────────────────────────────────────────────────

/** Whether the run answered its fire: a note on the stock (a change saved with no note answers nothing, isNotelessEdit). */
async function answeredFire(runId: string, thesisId: string): Promise<boolean> {
  const rows = await prisma.thesisUpdate.findMany({ where: { runId, thesisId, type: { not: "TRIGGER_FIRED" } }, select: { fieldChanges: true } });
  return rows.some((u) => !isNotelessEdit(u.fieldChanges));
}

export const tacticalRun = inngest.createFunction(
  {
    id: "tactical-run",
    name: "Tactical Run (event-driven)",
    // One run per stock at a time: a second fire waits for the first run, then
    // reads what it did (a stock it stopped watching is skipped at load-context).
    concurrency: { limit: 1, key: "event.data.thesisId" },
    retries: 1,
    // The trigger is already marked fired, so a failed run would lose the fire: it is tried again, then the owner is told.
    onFailure: async ({ event, step }) =>
      retryThenTell(event.data.event as unknown as { name: string; data: FailedFire; ts?: number }, step as unknown as Parameters<typeof retryThenTell>[1], { left: fireLeft, tell: tellFire }),
  },
  { event: "app/thesis.trigger.fired" },
  async ({ event, step }) => {
    const payload = event.data as Partial<FiredPayload>;
    if (
      !payload.thesisId ||
      !payload.triggerId ||
      !payload.analystId ||
      !payload.ticker
    ) {
      return { skipped: "missing-payload" };
    }
    // A fire tried again reads the price now: the one it fired at is minutes old.
    const fired = (payload.recoveryTry ? { ...payload, firedPrice: null } : payload) as FiredPayload;

    // ── Load thesis + trigger + position ──────────────────────────────
    // Note on step.run: Inngest JSON-serializes the return value, so Dates
    // come out as ISO strings on the other side. We pre-compute everything
    // we need in numeric / string form here.
    const ctx = await step.run("load-context", async () => {
      const thesis = await prisma.thesis.findUnique({
        where: { id: fired.thesisId },
        include: {
          researchRun: { select: { agentConfigId: true } },
        },
      });
      if (!thesis) return null;
      if (
        thesis.status !== "HOLDING" &&
        thesis.status !== "WATCHING"
      ) {
        return null;
      }
      const analystId = thesis.researchRun.agentConfigId;
      if (!analystId) return null;

      // Look the fired rung up in the RESOLVED ladder, not the stored
      // column. An inherited rung (analyst / account) is
      // not in `thesis.triggers` at all, so a raw-column lookup returns
      // null and this run bails — the fire event would be consumed and
      // silently do nothing. That is precisely the decorative-rung
      // failure the cascade exists to prevent, and it would disable an
      // inherited trail stop without a single error in the logs.
      const ladder = resolveThesisLadder(
        thesis,
        (await loadLevelSources([analystId])).get(analystId),
        `thesis=${thesis.id}`,
      );
      const trigger = findTriggerById(ladder, fired.triggerId);
      if (!trigger) return null;

      const [agentConfig, position] = await Promise.all([
        prisma.agentConfig.findUnique({
          where: { id: analystId },
          select: {
            id: true,
            userId: true,
            accountId: true,
            name: true,
            analystPrompt: true,
            directionBias: true,
            setupIds: true,
            sectors: true,
            marketCapMin: true,
            marketCapMax: true,
            tradeSize: true,
            maxOpenPositions: true,
            exclusionList: true,
            tradingEnvironment: true,
            maxPositionTotal: true,
            enabled: true,
          },
        }),
        prisma.position.findFirst({
          where: {
            analystId: fired.analystId,
            symbol: thesis.ticker,
            status: "OPEN",
          },
          select: {
            id: true,
            quantity: true,
            avgCost: true,
            // The five-minute pass's watermark (high for LONG, low for
            // SHORT). Handed to the tactical prompt as the AUTHORITATIVE
            // reference for trail validation — DAV-186: the HPE
            // agent re-derived a "peak" from a short chart window and
            // declined a genuine trail fire.
            peakPrice: true,
          },
        }),
      ]);
      if (!agentConfig) return null;

      return {
        // What this run's own lines use; the stock itself is read below
        // through get_theses, the same row every door reads.
        thesis: {
          id: thesis.id,
          ticker: thesis.ticker,
          direction: thesis.direction,
          setupId: thesis.setupId ?? null,
          // The event date, for the buying-window line (DAV-338). ISO here:
          // the step boundary would turn a Date into a string anyway.
          catalystDate: thesis.catalystDate ? thesis.catalystDate.toISOString() : null,
        },
        // Each trigger that fired with this one on the same pass (its own audit row says both fired).
        coFired: fired.coFired ?? [],
        trigger,
        // The resolved list, for the shape each co-fired rule keeps on its own line.
        ladder,
        // The market-cap band as numbers: a BigInt doesn't cross the step boundary.
        agentConfig: { ...agentConfig, marketCapMin: agentConfig.marketCapMin == null ? null : Number(agentConfig.marketCapMin), marketCapMax: agentConfig.marketCapMax == null ? null : Number(agentConfig.marketCapMax) },
        position: position
          ? {
              id: position.id,
              quantity: Number(position.quantity),
              avgCost: Number(position.avgCost),
              peakPrice:
                position.peakPrice != null ? Number(position.peakPrice) : null,
            }
          : null,
      };
    });

    if (!ctx) {
      return { skipped: "context-not-loadable", thesisId: fired.thesisId };
    }
    const { thesis, trigger, agentConfig, position, coFired, ladder } = ctx;

    // A paused analyst runs nothing. A stock it still holds keeps its sales
    // (the five-minute check reads nothing else for it); each goes to the
    // owner below, never to the agent. Anything else is dropped here.
    const paused = agentConfig.enabled === false;
    if (paused && !(trigger.action === "EXIT" && position)) {
      return { skipped: "analyst-paused", thesisId: fired.thesisId, triggerId: trigger.id };
    }

    // A watch with no view has no case for a run to judge: its fire sends it
    // to the Writer, and no agent is asked to.
    if (thesis.direction == null && !position) {
      const sent = await step.run("send-no-view-watch", async () =>
        sendNoViewWatch({
          thesisId: thesis.id,
          ticker: thesis.ticker,
          analyst: agentConfig,
          reason: `Sent to research when its trigger fired: ${thesis.ticker} is on the watchlist with no view yet.`,
          dispatchedBy: "no-view-watch-fire",
        }),
      );
      return { skipped: "no-view-watch", thesisId: fired.thesisId, triggerId: trigger.id, ...sent };
    }

    // A sale already sent to the broker leaves nothing to sell: a sale or trim
    // fire has nothing to decide until it fills. A trade still waiting for
    // the owner holds nothing back: the run sees its card on the row and
    // leaves it, withdraws it or replaces it (one card per stock, 2026-12-01).
    if ((trigger.action === "EXIT" || trigger.action === "TRIM") && position) {
      const sentClose = await step.run("check-sent-close", async () =>
        prisma.order.findFirst({
          where: { positionId: position.id, intent: "CLOSE", status: "PENDING" },
          select: { id: true },
        }),
      );
      if (sentClose) {
        return { skipped: "close-already-sent", thesisId: fired.thesisId, positionId: position.id, orderId: sentClose.id };
      }
    }

    // ── On fire "Auto": decided before the run row, so the row can say a
    // write-up is coming (the card and the approval email wait for it).
    // Nothing to sell, or a stock already held for a buy, falls through to
    // the agent. A paused analyst's sale takes the Auto path whatever On fire
    // says; a paused analyst writes nothing.
    const doIt = doItTrade(trigger as Trigger, position != null);
    const ownerSale = paused && trigger.action === "EXIT";
    const sells = (doIt === "SELL" || ownerSale) && position != null;
    const autoTrade = !paused && (sells || doIt === "TRIM" || doIt === "BUY" || doIt === "ADD");

    // Snapshot the analyst's env onto the run.
    const runEnvironment =
      (agentConfig.tradingEnvironment as "PAPER" | "LIVE") ?? "PAPER";

    // ── Create ResearchRun row ────────────────────────────────────────
    const run = await step.run("create-run", async () => {
      return prisma.researchRun.create({
        data: {
          userId: agentConfig.userId,
          accountId: agentConfig.accountId,
          agentConfigId: agentConfig.id,
          source: "AGENT",
          status: "RUNNING",
          mode: "INTRADAY_TACTICAL",
          environment: runEnvironment,
          parameters: {
            triggeredBy: "trigger-fired",
            thesisId: thesis.id,
            triggerId: trigger.id,
            ticker: thesis.ticker,
            action: trigger.action,
            agentMode: true,
            analystName: agentConfig.name,
            ...(autoTrade ? { autoTrade: true } : {}),
          } as object,
        },
        select: { id: true, createdAt: true },
      });
    });

    // ── Write TRIGGER_FIRED audit row ─────────────────────────────────
    // Marks the moment the predicate matched, regardless of what the
    // agent decides next. The agent's write_note at the end writes
    // a separate UPDATED/REVIEWED row for the response. Two rows per
    // tactical fire — one for "predicate matched," one for "agent
    // responded." Without this, RunInput.triggersFiredSinceLastRun
    // returns empty even when triggers genuinely fired.
    await step.run("write-trigger-fired", async () => {
      // A fire tried again keeps its one line, now on this run.
      if (fired.recoveryTry && fired.firstTriedAt) {
        const moved = await prisma.thesisUpdate.updateMany({
          where: { thesisId: thesis.id, type: "TRIGGER_FIRED", triggerId: trigger.id, timestamp: { gte: new Date(fired.firstTriedAt) } },
          data: { runId: run.id },
        });
        if (moved.count > 0) return;
      }
      // Persist a human-readable sentence — same format the sheet's
      // banner renders. Old SCREAMING_SNAKE_CASE summaries were
      // unreadable ("REVIEW trigger matched: price-below (price/time)").
      const summary = sentenceOf(trigger as Trigger);
      // A co-fired trigger gets its own audit row — the record
      // says both fired — but shares this one run.
      // The rows carry what fired and the price; the analyst's note answers them.
      for (const co of coFired) {
        // The rule as it fired, kept on the line so its title holds after the rule changes.
        const rule = findTriggerById(ladder as Trigger[], co.triggerId);
        await writeThesisUpdate(
          {
            thesisId: thesis.id,
            type: "TRIGGER_FIRED",
            summary: co.sentence,
            triggerId: co.triggerId,
            ...ruleOnTheLine(rule),
            runId: run.id,
            priceAtTime: fired.firedPrice ?? null,
            positionAtTime: null,
          },
          prisma,
        );
      }
      await writeThesisUpdate(
        {
          thesisId: thesis.id,
          type: "TRIGGER_FIRED",
          summary,
          // An earnings fire carries its figures so the record says what
          // happened, not just that something did.
          rationale: fired.firedContext ?? undefined,
          triggerId: trigger.id,
          ...ruleOnTheLine(trigger),
          runId: run.id,
          // The quote that fired the predicate — rides in on the event so
          // the Activity tab's price stamps aren't cron-fires-only.
          priceAtTime: fired.firedPrice ?? null,
          positionAtTime: null,
        },
        prisma,
      );
    });

    // The trade this fire leads to answers it and its co-fires, and keeps the line priced when it fired (staged.ts).
    const triggerTrade = firedTrigger(thesis.ticker, trigger as Trigger, coFired, fired.firedLine);

    // The analyst's limits and keys, as every tool reads them: the same for the agent's run and an Auto trade.
    const toolContext = async (extra: { protectiveExitReason?: "STOP" | "TARGET"; protectiveExitTriggerLabel?: string; firedTrim?: { ticker: string; pct: number }; afterAutoTrade?: boolean } = {}) =>
      ({
        firedTrigger: triggerTrade,
        runStock: { ticker: thesis.ticker, thesisId: thesis.id, triggerId: fired.triggerId },
        runId: run.id,
        userId: agentConfig.userId,
        accountId: agentConfig.accountId,
        analystId: agentConfig.id,
        runMode: "INTRADAY_TACTICAL",
        ...extra,
        watchlist: await getWatchlistSymbols(agentConfig.id),
        exclusionList: agentConfig.exclusionList ?? [],
        sectors: agentConfig.sectors ?? [],
        tradeSize: Number(agentConfig.tradeSize),
        maxPositionTotal: Number(agentConfig.maxPositionTotal),
        maxOpenPositions: agentConfig.maxOpenPositions,
        alpacaCreds: (await resolveAlpacaCredentials(agentConfig.userId, runEnvironment)) ?? undefined,
        runEnvironment,
      });
    const toolsFor = async (extra: Parameters<typeof toolContext>[0] = {}) => createResearchTools(await toolContext(extra));

    // ── On fire "Auto": the trade, then the analyst's write-up ─────────
    // Still through maybeAwaitApproval: with the account's approval switch on
    // it PROPOSES the trade; off, it executes. The trade carries one plain
    // line (autoTradeLine) until the run below writes the note that replaces it.
    const line = autoTradeLine(trigger as Trigger);
    let auto: { line: string; orderId: string | null } | null = null;
    if (sells && position) {
      const direct = await step.run("direct-close", async () => {
        const { closeOpenPosition } = await import(
          "@/lib/actions/closeTrade.actions"
        );
        const reason = directExitReason(trigger as Trigger, thesis.direction);
        try {
          const outcome = await closeOpenPosition(
            position.id,
            reason,
            undefined, // creds resolved inside from the position's environment
            "price_monitor", // the stored name for an automatic trigger sale; approval-gated
            // A paused analyst's sale says so, and calls itself Auto only when it is.
            paused ? (doIt === "SELL" ? `${line} ${PAUSED_SALE_NOTE}` : `Your "${sentenceOf(trigger as Trigger)}" came true. ${PAUSED_SALE_NOTE}`) : line,
            run.id,
            { propose: ownerSale && doIt !== "SELL", triggerIds: answers(triggerTrade, thesis.ticker, "SELL"), firedLine: answeredLine(triggerTrade, thesis.ticker, "SELL"), proposedPrice: fired.firedPrice ?? null },
          );
          return outcome.kind === "proposed"
            ? { kind: outcome.kind, reason, orderId: outcome.proposal.orderId }
            : { kind: outcome.kind, reason, orderId: outcome.orderId };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.error(
            `[tactical-run] direct close failed thesis=${thesis.id} trigger=${trigger.id}: ${msg}`,
          );
          return { error: msg };
        }
      });

      const failed = "error" in direct;
      // A failed sale, or a paused analyst's: no write-up. The run ends here.
      if (failed || paused) {
        await step.run("finalize-direct", () =>
          endRun(run.id, failed ? endingOf({ error: `The Auto-sell of ${thesis.ticker} failed: ${(direct as { error: string }).error}`, missing: `The Auto-sell of ${thesis.ticker} didn't go through.` }) : COMPLETED),
        );
        if (failed) throw new NonRetriableError(`trigger run ${run.id}: the Auto-sell failed`);
        return {
          runId: run.id,
          thesisId: thesis.id,
          triggerId: trigger.id,
          ticker: thesis.ticker,
          action: trigger.action,
          fireMode: "DO_IT" as const,
          direct,
        };
      }
      const qty = position.quantity;
      auto = {
        line:
          direct.kind === "proposed"
            ? `The sale of all ${qty} shares is proposed and waits for the owner's approval.`
            : `The sale of all ${qty} shares was sent.`,
        orderId: direct.orderId,
      };
    }

    // An Auto-trim of its %, an Auto-buy or an Auto-add: the tool the agent would have called, with the
    // trigger's own arguments. The tool sizes and gates it; with Use margin off a buy is paid from cash, as every buy is.
    // A one-time order: once tried (proposed, sent or refused) the trigger comes off the stock.
    if (doIt === "TRIM" || doIt === "BUY" || doIt === "ADD") {
      const done = await step.run("do-it", async () => {
        try {
          const tools = await toolsFor();
          // The buy fired on a live price (a buy never fires on a stale one); without one, read it now.
          const price =
            doIt === "BUY"
              ? (fired.firedPrice ?? freshQuotePrice((await getLiveQuote(thesis.ticker, { caller: "other" })).quote, new Date()))
              : 0;
          let tried: { tool: string; summary: string | null };
          if (price == null) {
            const args = { ticker: thesis.ticker, thesis_id: thesis.id };
            const summary = `Trade blocked: $${thesis.ticker} — no live price`;
            const detail = `There's no live price for ${thesis.ticker}, so the buy wasn't placed.`;
            await recordGateRejection({ tool: "place_trade", gateCode: "no_price", summary, detail, args, ctx: { runId: run.id, userId: agentConfig.userId, accountId: agentConfig.accountId, analystId: agentConfig.id, runMode: "INTRADAY_TACTICAL", groupId: (p: string) => p } });
            tried = { tool: "place_trade", summary };
          } else {
            const call = doItCall({ trade: doIt, trigger: trigger as Trigger, thesis, price });
            const tool = tools[call.tool] as unknown as { execute: (a: unknown, o: unknown) => Promise<{ ok: boolean; summary?: string; error?: string }> };
            const out = await tool.execute(call.args, { toolCallId: `do-it-${trigger.id}`, messages: [] });
            // The tool crashed: nothing was tried, so the trigger stays for its next fire.
            if (!out.ok) return { tool: call.tool, error: out.error ?? "the trade tool failed" };
            tried = { tool: call.tool, summary: out.summary ?? null };
          }
          // The order the tool made on this stock since the run began; none when it was refused. (add and sell
          // writes its decision row only on a fill, so an approval-held trim or add has none to look up by.)
          const made = await prisma.order.findFirst({
            where: { intent: doIt === "BUY" ? "OPEN" : doIt === "ADD" ? "ADD" : "PARTIAL_CLOSE", createdAt: { gte: new Date(run.createdAt) }, position: { analystId: agentConfig.id, symbol: thesis.ticker } },
            orderBy: { createdAt: "desc" },
            select: { id: true },
          });
          return { ...tried, orderId: made?.id ?? null };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.error(`[tactical-run] do-it ${doIt} failed thesis=${thesis.id} trigger=${trigger.id}: ${msg}`);
          return { error: msg };
        }
      });

      if ("error" in done) {
        await step.run("finalize-do-it", async () => {
          const fresh = await prisma.researchRun.findUnique({ where: { id: run.id }, select: { parameters: true } });
          await prisma.researchRun.update({ where: { id: run.id }, data: { parameters: { ...((fresh?.parameters as object) ?? {}), error: done.error } as object } });
          await endRun(run.id, endingOf({ error: `The Auto trade on ${thesis.ticker} failed: ${done.error}`, missing: `The Auto trade on ${thesis.ticker} didn't go through.` }));
        });
        throw new NonRetriableError(`trigger run ${run.id}: the Auto trade failed: ${done.error}`);
      }
      // A buy or an add that was sent, not proposed, is written up by the run after its fill (lib/proposals/after-buy.ts).
      const sentOrder = done.orderId && doIt !== "TRIM" ? await step.run("sent-or-proposed", () => prisma.order.findUnique({ where: { id: done.orderId! }, select: { status: true } })) : null;
      if (sentOrder && sentOrder.status !== "AWAITING_APPROVAL") {
        await step.run("finalize-sent", async () => {
          const fresh = await prisma.researchRun.findUnique({ where: { id: run.id }, select: { parameters: true } });
          await prisma.researchRun.update({ where: { id: run.id }, data: { parameters: { ...((fresh?.parameters as object) ?? {}), writtenUpAfterFill: true } as object } });
          // The order was sent: that is what this run owed. After the buy writes it up at its fill.
          await endRun(run.id, COMPLETED);
        });
        return { runId: run.id, thesisId: thesis.id, triggerId: trigger.id, ticker: thesis.ticker, action: trigger.action, fireMode: "DO_IT" as const, doIt, done, writtenUpAfterFill: true };
      }
      auto = done.orderId
        ? { line: `${done.summary ?? "The trade was made"}.`, orderId: done.orderId }
        : { line: `The trade was not made: ${done.summary ?? "it was refused"}.`, orderId: null };
    }

    // ── Run the agent ─────────────────────────────────────────────────
    const outcome = await step.run("agent-run", async () => {
      const t0 = Date.now();
      // ── The sale label of a protective exit ───────────────────────────
      // This tactical run was woken BY a specific trigger. When that trigger
      // is a protective/price EXIT (trail-from-high, gain-from-entry, stop /
      // target price level, daily-% move), the close is labelled STOP or
      // TARGET from the fired predicate, not by the model: a declined STOP is a declined sale the next run must answer, and a TARGET sale sends the stock back to watching.
      // sell stores it as the sale's label. Non-protective EXIT triggers
      // (earnings, filings, etc.) leave this undefined: the label is MANUAL.
      const protectiveExitReason =
        (trigger as Trigger).action === "EXIT"
          ? protectiveExitCloseReason(
              (trigger as Trigger).predicate,
              thesis.direction,
            ) ?? undefined
          : undefined;
      // Human phrase for the fired trigger ("Trailing 8% from high"),
      // threaded alongside the tag so the close tools can name WHY the label
      // was corrected in the audit note they write (DAV-192).
      const protectiveExitTriggerLabel = protectiveExitReason
        ? conditionSentence((trigger as Trigger).predicate)
        : undefined;
      // A trim that woke the run sells its own size unless the run names another.
      const firedTrim = trigger.action === "TRIM" ? { ticker: thesis.ticker, pct: trimPctOf(trigger as Trigger) } : undefined;
      const allTools = await toolsFor({ protectiveExitReason, protectiveExitTriggerLabel, firedTrim, afterAutoTrade: !!auto });

      // The agent's own tools: the post-trade write-up has no trade tools, the Auto trade is made.
      // By name (lib/agent/model.ts): `web_search` is the model's own search.
      const tools = toolsByName(MODES["tactical"].model, recordFor({ autoTrade: auto }).tools, allTools) as ToolSet;

      // What the run is about: the thesis. Its context (the analyst, the
      // stock's playbook, its row and situations, the market numbers) is read
      // for it by the engine (lib/agent/context/). The row is read the way
      // every door reads it, get_theses on this ticker, after the fire's own
      // line is written, so the fire and anything else true on the stock are
      // its situations. Fail-soft: a run that cannot read the row decides on
      // the fire.
      const record = recordFor({ autoTrade: auto });
      const environment = agentConfig.tradingEnvironment === "LIVE" ? "LIVE" : "PAPER";
      // The stock's data and chart (stock_data), pulled the way After the buy pulls it, for a record that reads it:
      // the base, flag, swing, gap and report-day lines every playbook's buy is priced from. Fail-soft: none, and the run reads get_stocks.
      const pull = record.context.includes("stock_data") ? await pullThesisData(thesis.ticker, (await toolContext()) as never).catch(() => null) : null;
      const contextRun: ContextRun = {
        subject: { kind: "thesis", userId: agentConfig.userId, accountId: agentConfig.accountId, environment, analystId: agentConfig.id, ticker: thesis.ticker, thesisId: thesis.id },
        now: new Date(),
        toolset: allTools as ToolSet,
        given: pull ? { stockData: pull.rawDataBlock } : undefined,
      };
      // The stock read at the depth its record reads it (the trigger run's at a row's, the post-trade write-up's in
      // full), once: its context reads the same. The fire's message names the trigger's note when the row doesn't.
      const read = await readStock(contextRun as ContextRun<SubjectOf<"thesis">>, stockDepth(record));
      // The stock as its row was read, saved for the top of the run's page.
      await saveShown(run.id, await stockOnScreen(contextRun));

      // The message from the trigger check, so the run (and its page) starts
      // with WHY it fired: the trigger's sentence, its price, then these.
      // Casts mirror the existing pattern in this file — ctx is loaded
      // via step.run which Inngest types as unknown.
      const triggerTyped = trigger as Trigger;
      // The numbers behind an earnings fire, when the evaluator sent them.
      const contextSuffix = fired.firedContext ? ` ${fired.firedContext}` : "";
      const coFiredSuffix = fired.coFired?.length
        ? ` Also fired on the same pass: ${fired.coFired.map((c) => c.sentence).join("; ")} — one decision covers both.`
        : "";
      // A pre-catalyst buy is told the days to the event (DAV-338). The
      // window is the playbook's rule, sent with the instructions; the
      // proposal carries the full window line (unit 5.4).
      const windowLine = triggerTyped.action === "ENTER" ? eventDateLine(thesis) : null;
      const windowSuffix = windowLine ? ` ${windowLine}` : "";
      // What the check knows beyond the trigger and its price: the message says the trigger once, then these.
      const more = auto ? `${contextSuffix}${coFiredSuffix}` : `${contextSuffix}${windowSuffix}${coFiredSuffix}`;
      const message = fireMessage(
        {
          stock: { ticker: thesis.ticker, direction: thesis.direction, row: read?.row ?? null },
          trigger,
          position,
          fired: { price: fired.firedPrice ?? null },
          autoTrade: auto ? { line: auto.line } : null,
        },
        { more },
      );
      const request = await buildAgentRequest(record, { now: contextRun.now, environment, message }, contextRun);
      const systemPrompt = request.instructions;
      const userPrompt = request.message;

      // What this run read and wrote, every request counted, recorded on
      // the run row at the end (also on the failure path below).
      const tokenUsage = emptyTokenUsage();
      // Pins the run's requests to its agent's and analyst's cache route
      // (openaiCache): the same analyst's last trigger run left the prefix
      // there. The tool definitions are byte-identical from step to step
      // since 2026-10-02 (triggers/schema.ts, triggerInputSchema), so the
      // growing conversation is read from the cache rather than re-billed.
      const openaiOptions = openaiCache(request.agent, agentConfig.id);
      try {
        // The loop's time budget, shared by its turns.
        const abortSignal = AbortSignal.timeout((MODES["tactical"].maxDuration - 30) * 1000);
        // One turn of the loop: the first from the fire, a second from the note reminder.
        const turn = (said: { prompt: string } | { messages: ModelMessage[] }, call: string, maxSteps: number) =>
          generateText({
            model: modelFor(MODES["tactical"].model, { runId: run.id, call, source: "tactical-run", parts: request.parts, agent: request.agent }),
            system: systemPrompt,
            ...said,
            tools: toolsForModel(MODES["tactical"].model, undefined, tools),
            providerOptions: { openai: openaiOptions },
            // The same refused call three times ends the loop (repeat-refusal.ts).
            stopWhen: [stepCountIs(maxSteps), repeatRefusalGuard.stopWhen],
            abortSignal,
            onStepFinish({ usage }) {
              addTokenUsage(tokenUsage, usage);
            },
          });
        // AI SDK v6 sometimes returns response.messages empty on a text-only
        // tail (the shape the morning run saw on 2026-05-07): the steps' own
        // messages stand in, so the saved thread is usable.
        const messagesOf = (r: Awaited<ReturnType<typeof turn>>): ModelMessage[] =>
          r.response?.messages?.length
            ? r.response.messages
            : (r.steps.flatMap((s) => (s as unknown as { response?: { messages?: unknown[] } }).response?.messages ?? []) as ModelMessage[]);

        const first = await turn({ prompt: userPrompt }, "Main", MODES["tactical"].maxSteps);
        let steps = first.steps;
        let responseMessages = messagesOf(first);
        // When the model stops on its own without its note, the runner asks for it once
        // (work-list-check.ts), and the loop goes on with the steps it has left.
        const reminder = noteReminder({ answered: await answeredFire(run.id, thesis.id), ticker: thesis.ticker, steps, maxSteps: MODES["tactical"].maxSteps });
        if (reminder) {
          const asked: ModelMessage = { role: "user", content: [{ type: "text", text: reminder }] };
          const second = await turn({ messages: [{ role: "user", content: userPrompt }, ...responseMessages, asked] }, "Note", MODES["tactical"].maxSteps - steps.length);
          steps = [...steps, ...second.steps];
          responseMessages = [...responseMessages, asked, ...messagesOf(second)];
        }

        const toolCalls = steps.reduce(
          (sum, s) => sum + (s.toolCalls?.length ?? 0),
          0,
        );
        const elapsed = Date.now() - t0;
        console.log(
          `[tactical-run] thesis=${thesis.id} trigger=${trigger.id} ${steps.length} steps, ${toolCalls} tool calls, ${elapsed}ms${reminder ? " (asked once for its note)" : ""}`,
        );

        // Stopped for sending a refused call a third time: the run closes
        // with what it has, FAILED with that reason.
        const stopped = repeatRefusalStop(steps);

        // ── Close-out ──────────────────────────────────────────────────────
        // A trigger run answers its fire with a note. One that ends without a
        // note is FAILED, and the failure handler tries the fire again, then
        // tells the owner. A change saved with no note does not close the run out (isNotelessEdit).
        const closedOut = await answeredFire(run.id, thesis.id);

        // A refusal reached the model as the tool's result; what is still open is recorded on the run.
        await recordOpenRefusalsEvent(run.id, await listOpenRefusalsForRun(run.id));

        // ── Persist conversation messages ──────────────────────────────────
        // /runs/[id] replays from this row (run-thread.ts). It opens with the
        // fire's facts and the ask; the blocks the model read are on the
        // Context panel.
        await saveRunThread(
          run.id,
          { opening: [{ role: "user", content: [{ type: "text", text: openingOf(request) }] }], messages: responseMessages, steps },
          "tactical-run",
        );

        await recordTokenUsage(run.id, tokenUsage, MODES["tactical"].model);
        // The run's note is its proposal's reason (an Auto trade's, or one it
        // decided itself). It goes on the order before the run reads finished,
        // so the card and the email never see the run done with the order
        // still carrying its plain line or nothing.
        let noted: string[] = [];
        try {
          // The run row's start (a string after the step), else a minute before the model started.
          const started = new Date(run.createdAt as unknown as string);
          // The Auto trade the runner made before the agent started is the run's too.
          noted = await putNotesOnRunProposals({ runId: run.id, analystId: agentConfig.id, since: Number.isFinite(started.getTime()) ? started : new Date(t0 - 60_000), alsoOrderIds: auto?.orderId ? [auto.orderId] : [] });
        } catch (err) {
          console.error(`[tactical-run] could not put the note on the run's proposals:`, err instanceof Error ? err.message : err);
        }
        // How the run ended (lib/agent/run-end.ts): a trigger run owes its
        // note on the stock. One that ends without it failed, and the
        // failure handler tries the fire again, then tells the owner.
        await endRun(
          run.id,
          endingOf({
            repeatRefusal: stopped,
            hitStepLimit: hitStepLimit(steps, MODES["tactical"].maxSteps),
            missing: closedOut ? null : `No note on ${thesis.ticker}: a trigger run answers its fire with a note (write_note).`,
          }),
        );

        return {
          steps: steps.length,
          toolCalls,
          elapsed,
          closedOut,
          noted,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "unknown";
        console.error(
          `[tactical-run] thesis=${thesis.id} trigger=${trigger.id} agent error: ${msg}`,
        );
        // Persist the error text into ResearchRun.parameters so SQL queries
        // can surface it without needing the Inngest dashboard. Mirrors the
        // pattern in morning-research.ts. Best-effort — wrapped in try so a
        // parameters-merge failure doesn't mask the original error.
        try {
          await recordTokenUsage(run.id, tokenUsage, MODES["tactical"].model);
          const fresh = await prisma.researchRun.findUnique({
            where: { id: run.id },
            select: { parameters: true },
          });
          await prisma.researchRun.update({
            where: { id: run.id },
            data: {
              parameters: {
                ...((fresh?.parameters as object) ?? {}),
                error: msg,
                failedAt: new Date().toISOString(),
              } as object,
            },
          });
        } catch {
          /* the ending below still says why */
        }
        // A run that wrote its note before it threw answered its fire.
        const noted = await answeredFire(run.id, thesis.id).catch(() => false);
        await endRun(run.id, endingOf({ timedOut: isTimeout(err), error: msg, missing: noted ? null : `No note on ${thesis.ticker}.` }));
        return { error: msg, closedOut: noted };
      }
    });

    // ── The approval email stops waiting ──────────────────────────────
    // The note went on each proposal inside the run (or the run ended without one).
    for (const orderId of (outcome as { noted?: string[] }).noted ?? (auto?.orderId ? [auto.orderId] : [])) {
      await step.run(`note-written-${orderId}`, () => sendNoteWritten(orderId));
    }

    // A run that ended failed hasn't answered the fire: the failure handler tries it again, then tells the owner.
    const ended = await step.run("run-ended", () => prisma.researchRun.findUnique({ where: { id: run.id }, select: { status: true } }));
    if (ended?.status === "FAILED") throw new NonRetriableError(`trigger run ${run.id} failed`);

    return {
      runId: run.id,
      thesisId: thesis.id,
      triggerId: trigger.id,
      ticker: thesis.ticker,
      action: trigger.action,
      ...(auto ? { fireMode: "DO_IT" as const, auto } : {}),
      ...outcome,
    };
  },
);
