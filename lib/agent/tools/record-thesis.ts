/**
 * record_thesis: persists a thesis (LONG/SHORT/PASS) to the DB and returns all args so the UI can render the full
 * thesis card.
 */

import { getStockQuote } from "@/lib/actions/finnhub.actions";
import { freshQuotePrice } from "@/lib/market-data/quote-age";
import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { TRIGGER_EDITS, thesisFields } from "@/lib/agent/tools/thesis-fields";
import { RECENTLY_SOLD_WINDOW_DAYS } from "@/lib/agent/sold-review";
import { prisma } from "@/lib/prisma";
import { etTradingDayDate } from "@/lib/market-hours";
import { triggersInputArraySchema } from "@/lib/agent/triggers/schema";
import { mergeTriggers, applyTriggerDefaults } from "@/lib/agent/triggers/defaults";
import { checkLadder } from "@/lib/agent/triggers/ops";
import { typedPriceOf } from "@/lib/agent/triggers/price-levels";
import { actionProblem, POSITION_ON_A_WATCH, readsThePosition, shapeOf } from "@/lib/agent/triggers/condition";
import { fireModeProblem } from "@/lib/agent/triggers/fire-mode";
import { writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { ANALYST_PASSED, endWatch, whyAnAppWaits } from "@/lib/proposals/watch-ends";
import type { ToolContext } from "@/lib/agent/tool-context";
import type { Trigger } from "@/lib/agent/triggers/types";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/lib/generated/prisma/client";
import { validateThesisBelief } from "@/lib/agent/thesis-belief";

// The fields record_thesis shares with update_thesis and submit_thesis are defined once (thesis-fields.ts).
const F = thesisFields();

const recordFields = z.object({
  ticker: z.string(),
  company_name: z.string().optional().describe("Company name from get_stocks"),
  direction: F.direction,
  // reasoning_summary is the note (the Activity line and the run event's
  // message); no Thesis column stores it. The research sections come as
  // `company` and `bear_case` below.
  reasoning_summary: z
    .string()
    .optional()
    .describe(
      "The note the owner reads at the top of the new stock's page: what the company does, how it is doing and where the stock is and why, then your call. On a PASS, what you found and why it doesn't fit. Write it by How you write.",
    ),
  setup_id: F.setup_id.optional(),
  current_price: F.live_price.optional(),
  parent_thesis_id: z.string().optional()
    .describe("The thesis this one replaces, on a direction flip."),
  // Where the idea came from. The stored column still holds older kinds on old rows.
  source_kind: z
    .enum(["WEB_SEARCH", "OUTSIDE_IDEA"])
    .optional()
    .describe(
      "Where this thesis came from: WEB_SEARCH, or OUTSIDE_IDEA (someone else's thesis: a post, an article; name who in source_rationale)."
    ),
  source_rationale: z
    .string()
    .optional()
    .describe("One line on how you got to this ticker. Required with source_kind."),
  core_belief: F.core_belief.optional(),
  kpis: F.kpis.optional(),
  outlook: F.outlook.optional(),
  opinion: F.opinion.optional(),
  conviction: F.conviction.optional(),
  conviction_rationale: F.conviction_rationale_on_save.optional(),
  triggers: triggersInputArraySchema
    .optional()
    .describe(
      `${TRIGGER_EDITS.ladder} A review schedule ({ watch: 'repeat', value: days }) is a trigger like any other: without one, nothing reviews the stock until another of its triggers fires.`,
    ),
  catalyst_date: F.catalyst_date.optional(),
  // Review timing is a review-clock trigger counted from the last actual review; the mint templates stamp it.
  // The status comes from the direction: a LONG or SHORT lands WATCHING, a PASS lands PASSED.

  // ── Recently-sold acknowledgment ──
  // A mint on a name THIS analyst sold in the last 14 days, priced at or above the exit price, is the blind re-mint
  // shape: a name trailed out of can be re-minted from a blank prompt and re-bought without the writer knowing the sale
  // happened. The guard surfaces the prior exit and requires this explicit engagement with it before minting at/above
  // the exit.
  acknowledge_prior_exit: F.prior_exit.optional(),
  company: F.company.optional(),
  bear_case: F.bear_case.optional(),
});

function refineThesis(val: { source_kind?: string; source_rationale?: string }, ctx: z.RefinementCtx) {
  if (val.source_kind) {
    // A kind needs its rationale.
    if (!val.source_rationale || val.source_rationale.trim().length === 0) {
      ctx.addIssue({
        code: "custom",
        message: `source_rationale is required when source_kind is ${val.source_kind}. Provide a one-line rationale for the thesis origin.`,
        path: ["source_rationale"],
      });
    }
  }
}

export const thesisSchema = recordFields.superRefine(refineThesis);

/**
 * The Writer's save of a new stock, run in code (run-thesis-writer.ts), and
 * pass_on_stock's PASS. No agent has it on its list.
 */
export const recordThesis = defineTool({
  description:
    "Write a new thesis on a stock. Direction is LONG, SHORT, or PASS — a PASS documents a stock you researched and won't trade. Never write a verdict as narration text instead of calling this tool.",
  schema: thesisSchema,
  ui: "thesis-card" as const,
  gateLog: "record_thesis",

  progressLabel: (args) => {
    const t = args.ticker.toUpperCase();
    if (args.direction === "PASS") return `Passing on ${t}`;
    if (args.direction === "LONG") return `Writing a LONG thesis on ${t}`;
    return `Writing a SHORT thesis on ${t}`;
  },

  execute: async (args, ctx) => {
    try {
      // The unresearched-seed sentinel is direction=null, which agents structurally cannot mint: the Zod enum above is
      // ["LONG","SHORT","PASS"], so a seed sentinel fails validation before execute() runs. It is reserved for non-agent
      // server actions (addWatchlistItem, createAnalystFromConfig, editor analyst-update). To promote an existing seed
      // thesis to a real view, the path is update_thesis(thesis_id, direction: "LONG"|"SHORT"|"PASS", ...).

      // Both callers (the Writer's save, pass_on_stock) say where the idea came from.
      const sourceRationale = args.source_rationale?.trim() ?? "";

      // A review can't be Auto, a sale or trim can't wait for the morning, and a buy, add or trim is Auto only on the owner's word (his chat).
      const modeProblem = (args.triggers ?? []).map((t) => fireModeProblem(t.action, t.fireMode, { agent: ctx.runMode !== "PRINCIPAL_CHAT" })).find(Boolean);
      if (modeProblem) {
        return {
          summary: `Thesis rejected for ${args.ticker}: a trigger's fireMode.`,
          data: { thesis_id: null, status: "FAILED" as const, note: `${modeProblem} Resend the trigger with one of those, or with no fireMode.` },
          sources: [],
        };
      }

      // No-PASS-on-held gate. PASS = "researched, decided not to trade", which is incompatible with an open position: a PASS
      // on a held ticker leaves a zombie row that blocks the trigger evaluator. If conviction has dropped on a name it
      // holds, the right tool is update_thesis (lower confidence + tighten stop) or close_position, not record_thesis(direction: "PASS").
      if (args.direction === "PASS" && ctx.analystId) {
        try {
          const heldPosition = await prisma.position.findFirst({
            where: {
              analystId: ctx.analystId,
              symbol: args.ticker,
              status: "OPEN",
            },
            select: { id: true, direction: true, quantity: true },
          });
          // An unfilled buy's position is open too: an app is told of the buy, not that we hold the stock.
          const buyStands = heldPosition && ctx.fromApp ? await whyAnAppWaits(args.ticker, { intent: "OPEN", positionId: heldPosition.id }) : null;
          if (buyStands) return { summary: buyStands, data: { thesis_id: null, status: "FAILED" as const, ticker: args.ticker, note: buyStands }, sources: [] };
          if (heldPosition) {
            console.warn(
              `[record-thesis] Analyst=${ctx.analystId} ticker=${args.ticker} REJECTED — PASS thesis on held position (${heldPosition.direction} ${heldPosition.quantity} sh).`
            );
            return {
              summary: `PASS thesis rejected for ${args.ticker}: position is currently OPEN.`,
              data: {
                thesis_id: null,
                status: "FAILED" as const,
                note:
                  `You currently hold ${heldPosition.direction} ${heldPosition.quantity} shares of ${args.ticker}. PASS is for tickers you researched and decided NOT to trade — it is incompatible with holding the name. ` +
                  `If your conviction on this position has dropped, the correct tools are:\n` +
                  `  • write_note(thesis_id, note, verdict: "WEAKER", conviction: <a lower level>, conviction_rationale: "<why>") and edit_triggers(thesis_id, edit: [<the floor's id, a tighter value>]) — keep the position but reflect lower conviction, OR\n` +
                  `  • sell(ticker) — exit the position; the next morning run looks at it once more and decides whether to watch it again.\n` +
                  `Find the active LONG/SHORT thesis_id via get_stocks(tickers: ["${args.ticker}"]). Do NOT retry record_thesis on ${args.ticker} with direction PASS — it will reject again.`,
              },
              sources: [],
            };
          }
        } catch (posErr) {
          console.warn(
            `[record-thesis] no-PASS-on-held check failed (non-fatal):`,
            posErr instanceof Error ? posErr.message : posErr
          );
        }
      }

      // No "researched first" check: the save needs nothing from an earlier get_stock_data call, since it reads its own
      // quote below. A tool refuses only what is impossible or what an owner's setting forbids.

      const inferredSourceKind = args.source_kind ?? "WEB_SEARCH";
      const provenanceNudge: string | null = null;

      // Structural-belief gate. Directional theses must carry the durable claim, the falsifiable premises and the things
      // that would prove them wrong; without them a thesis is a paragraph of vibes the evaluator can't grade and the
      // tactical agent can't judge a trigger fire against. PASS theses bypass: they're "researched, decided not to trade"
      // and live in reasoning_summary.
      const beliefCheck = validateThesisBelief({
        direction: args.direction,
        coreBelief: args.core_belief ?? null,
        kpis: args.kpis ?? null,
      });
      if (!beliefCheck.ok) {
        console.warn(
          `[record-thesis] Analyst=${ctx.analystId} ticker=${args.ticker} REJECTED — missing structural belief (${beliefCheck.missingFields.join(", ")}).`,
        );
        return {
          summary: `Thesis rejected for ${args.ticker}: missing ${beliefCheck.missingFields.join(", ")}.`,
          data: {
            thesis_id: null,
            status: "FAILED" as const,
            note: beliefCheck.note,
          },
          sources: [],
        };
      }

      const isDirectional = args.direction === "LONG" || args.direction === "SHORT";

      // ── Field-presence gates ──
      // Directional theses (LONG/SHORT) require conviction + rationale + an outlook with its reason. PASS/PENDING bypass.
      if (isDirectional) {
        if (!args.conviction) {
          console.warn(
            `[record-thesis] Analyst=${ctx.analystId} ticker=${args.ticker} REJECTED — conviction tier required on directional thesis.`,
          );
          return {
            summary: `Thesis rejected for ${args.ticker}: conviction tier required.`,
            data: {
              thesis_id: null,
              status: "FAILED" as const,
              note:
                `Every thesis with a view (LONG/SHORT) needs a conviction: HIGH, MEDIUM or LOW, how confident you are in the outlook and its reasons. ` +
                `Send it with conviction_rationale, a sentence or two about the business and the evidence.`,
            },
            sources: [],
          };
        }
        if (!args.conviction_rationale || args.conviction_rationale.trim().length === 0) {
          console.warn(
            `[record-thesis] Analyst=${ctx.analystId} ticker=${args.ticker} REJECTED — conviction_rationale required.`,
          );
          return {
            summary: `Thesis rejected for ${args.ticker}: conviction_rationale required.`,
            data: {
              thesis_id: null,
              status: "FAILED" as const,
              note:
                `Whenever you set conviction, you must also pass conviction_rationale — a sentence or two explaining why this tier. ` +
                `Example HIGH: "The quarter beat on sales and profit, guidance went up, and analysts haven't raised their numbers yet; the reward is 2.6 times the risk." ` +
                `Example LOW: "A good company, but the stock has run 30% in a month on light volume."`,
            },
            sources: [],
          };
        }
      }

      // The review clock has one home: a review-clock trigger, counted from the last actual review (createdAt until the
      // first one). There is no date column to seed. Held templates stamp one; watching templates do not, so a watched name
      // is scheduled only if the caller sent a clock rung.

      // ── Effective status, derived from direction ──
      // Legal pairs a mint can produce: PASS → PASSED (terminal at write); LONG/SHORT → WATCHING (place_trade later flips it
      // to HOLDING). args.direction is LONG | SHORT | PASS; the seed sentinel direction=null is unmintable by agents (not in
      // the input enum).

      // A mint never has an open position, so the only persistable statuses are WATCHING (directional coverage,
      // entry-gated) and PASSED (researched-and-declined). HOLDING is execution-owned, set only by place_trade on a real fill.
      const effectiveStatusForTriggers: "WATCHING" | "PASSED" =
        args.direction === "PASS" ? "PASSED" : "WATCHING";

      // A PASS rejects triggers[] at write: no wake-up needed. A future re-encounter mints a fresh thesis chained via parent_thesis_id.
      if (
        args.direction === "PASS" &&
        Array.isArray(args.triggers) &&
        args.triggers.length > 0
      ) {
        return {
          summary: `Thesis rejected for ${args.ticker}: terminal PASS theses cannot carry triggers.`,
          data: {
            thesis_id: null,
            status: "FAILED" as const,
            note:
              `PASS = "researched, decided not to trade." It's terminal at write (status=PASSED) and lives as institutional memory only — no review cadence, no entry trigger, no wake-up. ` +
              `If you want a priced entry the system can act on, write a LONG/SHORT WATCHING thesis with an ENTER trigger at the level that would change your mind.`,
          },
          sources: [],
        };
      }

      // A thesis with zero triggers, or with any non-REVIEW trigger, is legal: a thesis may carry any triggers or none, and
      // a name pinned with nothing on it stays visible on the watchlist screen.

      // The price the stock is at: the CREATED row carries it. Fresh quote first, the caller's `current_price` second.
      let quoteForEntrySide: number | null = null;
      let freshPrice: number | null = null;
      // A PASS has no buy, so it skips the quote.
      if (args.direction !== "PASS") {
        try {
          const q = await getStockQuote(args.ticker);
          if (q && Number.isFinite(q.c) && q.c > 0) quoteForEntrySide = q.c;
          freshPrice = freshQuotePrice(q, new Date());
        } catch {
          /* handled below — the caller's price */
        }
        if (quoteForEntrySide == null && args.current_price != null && args.current_price > 0) {
          quoteForEntrySide = args.current_price;
          console.warn(
            `[record_thesis] quote unavailable for ${args.ticker}; price read from current_price=${args.current_price}`,
          );
        }
      }

      // ── The triggers ──────────────────────────────────────────────────
      // Built before the row hits the DB so the ladder check below can
      // refuse a list that can't stand (a holding with no sale, or a buy).
      const mergedTriggers: Trigger[] = (() => {
        // Terminal PASS theses carry no triggers.
        if (args.direction === "PASS") {
          return [];
        }
        // source=AGENT on everything the model supplied. Server-owned — any
        // value the model fabricated is overwritten.
        // The model's trigger shape has no id (the definition it reads
        // leaves the server's fields out); the id is minted here.
        const supplied = ((args.triggers ?? []) as Trigger[]).map((t) => ({
          ...t,
          id: t.id || randomUUID(),
          source: "AGENT" as const,
        }));
        // One trigger per kind; nothing is added that wasn't given.
        return applyTriggerDefaults(mergeTriggers([], supplied));
      })();

      // A new thesis is a watch: a sale on it is refused with the fix (STOP_WATCHING), as an added one is.
      const wrongAction = mergedTriggers.map((t) => actionProblem(t.action, { held: false })).find(Boolean);
      if (wrongAction) {
        return { summary: `Thesis rejected for ${args.ticker}: a sale on a stock we only watch.`, data: { thesis_id: null, status: "FAILED" as const, note: wrongAction }, sources: [] };
      }
      // ...and a watch carries watch triggers: one on our position waits for the buy.
      const onPosition = mergedTriggers.find((t) => {
        const w = shapeOf(t.predicate);
        return w != null && readsThePosition(w);
      });
      if (onPosition) {
        return { summary: `Thesis rejected for ${args.ticker}: a trigger on our position on a stock we only watch.`, data: { thesis_id: null, status: "FAILED" as const, note: POSITION_ON_A_WATCH }, sources: [] };
      }

      // ── The ladder check (shared with update_thesis) ─────────────────
      // A held stock carries a sale and no buy (validateEnterTriggerRequired).
      // A level on a thesis is whatever its triggers say; nothing stores it.
      const ladder = checkLadder({
        triggers: mergedTriggers,
        direction: args.direction === "PASS" ? null : args.direction,
        status: effectiveStatusForTriggers,
        actor: "AGENT",
      });
      if (!ladder.ok) {
        console.warn(`[record-thesis] Analyst=${ctx.analystId} ticker=${args.ticker} REJECTED — ${ladder.error}.`);
        return {
          summary: `Thesis rejected for ${args.ticker}: ${ladder.message}`,
          data: { thesis_id: null, status: "FAILED" as const, note: ladder.message },
          sources: [],
        };
      }
      // A buy trigger's own price, when it has one: the re-buy-after-a-sale guard below reads it.
      const buyLevel = mergedTriggers.filter((t) => t.action === "ENTER").map(typedPriceOf).find((p) => p != null) ?? null;
      // What the stock cost when this was written, for the Activity rows below.
      const priceNow = freshPrice ?? quoteForEntrySide ?? null;

      // The research sections, as the Writer sent them.
      const bearCasePayload: object | undefined = args.bear_case;

      // Narrative text for downstream consumers (ThesisUpdate.rationale, RunEvent.message, TradeDecision.reasoning): the
      // note in reasoning_summary, the empty string when none is supplied (a PASS may carry only its KPIs). It is stored on
      // no Thesis column.
      const narrativeText: string =
        args.reasoning_summary ?? "";

      // researchUpdatedAt stamps whenever any section landed: the daily-run staleness gate keys off it.
      const v2SectionSupplied =
        args.company ||
        args.bear_case ||
        args.core_belief ||
        args.kpis?.length;

      // A pass stores `direction=null`; the pass fact lives entirely on status=PASSED (effectiveStatusForTriggers resolves
      // PASS to "PASSED" above). The agent still sends direction:"PASS" as the call signal. LONG/SHORT store as-is; PENDING
      // is unreachable here. Readers identify a pass via status (isPassedThesis).
      const directionToStore: "LONG" | "SHORT" | null =
        args.direction === "PASS"
          ? null
          : (args.direction as "LONG" | "SHORT");

      const coreData = {
        researchRunId: ctx.thesisRunId ?? ctx.runId,
        userId: ctx.userId,
        accountId: ctx.accountId,
        ticker: args.ticker,
        direction: directionToStore,
        sourceKind: inferredSourceKind,
        sourceRationale: sourceRationale.length > 0 ? sourceRationale : null,
        // `fullResearch` is not written. `source` + `modelUsed` are kept only because the columns are NOT NULL; both have no readers.
        source: "AGENT",
        modelUsed: "gpt-4o",
        // ── Durable-state fields ──
        setupId: args.setup_id ?? null,
        coreBelief: args.core_belief ?? null,
        kpis: args.kpis ?? [],
        // ── Conviction Expression ──
        // The layer-1 gates above enforce required-when-directional and variantView on the two consistency gates, so by here
        // the values are either valid for the directional path or null for PASS/PENDING.
        // What we expect of the stock from here, as the Writer judged it; never filled from the direction.
        outlook: isDirectional ? (args.outlook ?? null) : null,
        // The opinion: the full view at today's price (the column is named outlookReason).
        outlookReason: isDirectional ? (args.opinion ?? null) : null,
        conviction: args.conviction ?? null,
        convictionRationale: args.conviction_rationale ?? null,
        // mergedTriggers is built and validated above the coreData literal, so the ENTER-trigger guard can inspect the final
        // array before the row hits the DB.
        triggers: mergedTriggers as object[],
        catalystDate: args.catalyst_date ? new Date(args.catalyst_date) : null,
        // ── The research sections ──
        // Use `undefined` for missing sections (Prisma omits the field; Json? defaults to NULL).
        company: args.company ?? undefined,
        bearCase: bearCasePayload,
        researchUpdatedAt: v2SectionSupplied ? new Date() : undefined,
      };

      // ── Same-direction guard ──
      // The durable model is one Thesis row per (analyst, ticker) evolving via update_thesis. record_thesis is for new
      // coverage, direction flips (LONG → SHORT, PASS → LONG), or replacing a previously terminal thesis with a
      // fundamentally new belief.
      // If a WATCHING same-direction thesis already exists, reject and tell the agent to use update_thesis, or every morning
      // run on a held or watched name would supersede yesterday's row and mint a chain.
      // PASS is included in the search: a fresh PASS on a ticker that already has a PASS thesis redirects to update_thesis
      // (a REVIEWED entry: the analyst looked again and the conclusion is unchanged). PASS on a live LONG / SHORT takes the
      // branch below: the pass acts on that thesis (a watch ends as Stopped watching; a holding gets a line), and no new
      // row lands.
      // Normalize empty-string parent_thesis_id to null: the agent sometimes passes "" instead of omitting the field, which
      // would otherwise FK-violate in prisma.thesis.create().
      const rawParentId = args.parent_thesis_id?.trim() ?? "";
      let resolvedParentId: string | null = rawParentId.length > 0 ? rawParentId : null;
      // PROMOTED counts as already-covered: a fresh thesis on a promoted ticker is the wrong shape. The agent should resolve
      // the PROMOTED row via update_thesis (re-enter or defer to WATCHING).
      const liveThesis = (db: Pick<Prisma.TransactionClient, "thesis">) =>
        db.thesis.findFirst({
          where: {
            ticker: args.ticker,
            status: { in: ["HOLDING", "WATCHING", "PROMOTED"] },
            researchRun: { agentConfigId: ctx.analystId },
          },
          orderBy: { createdAt: "desc" },
          select: { id: true, direction: true, status: true },
        });
      if (!resolvedParentId && ctx.analystId) {
        try {
          const existingThesis = await liveThesis(prisma);
          if (existingThesis) {
            if (existingThesis.direction === args.direction) {
              // Same-direction reject: the agent should be calling update_thesis here. Status is USE_UPDATE_THESIS, not FAILED: the
              // morning-run process gate counts ThesisUpdate touches via runId, so an update_thesis follow-up satisfies it. The
              // renderer pivots to existing_thesis_id when thesis_id is null so the rejected card still opens the real thesis timeline.
              // The note is prescriptive and includes the exact next-tool call shape, because models read the rejection and give up
              // rather than retry. Keep it imperative.
              return {
                summary: `${args.ticker} already has an active ${existingThesis.direction} thesis: edit that one.`,
                data: {
                  thesis_id: null,
                  status: "USE_UPDATE_THESIS" as const,
                  existing_thesis_id: existingThesis.id,
                  ticker: args.ticker,
                  note:
                    `NOT a failure — this is a redirect. An active ${existingThesis.direction} thesis already exists for ${args.ticker} (id ${existingThesis.id}). ` +
                    `Edit that thesis (thesis_id "${existingThesis.id}"): a trigger by its id with edit_triggers, and your note with write_note. ` +
                    `If you reviewed and nothing actually changed, write_note alone writes a REVIEWED entry and counts as the required thesis touch for this run. ` +
                    `record_thesis is reserved for new coverage on a NEW ticker or direction flips (LONG ↔ SHORT). Do NOT retry record_thesis on ${args.ticker} — it will reject again.`,
                },
                sources: [],
              };
            }
            // Direction flip. A PASS acts on this thesis below; LONG and
            // SHORT chain a new one and this one is Replaced.
            resolvedParentId = existingThesis.id;
          }
        } catch { /* non-fatal */ }
      }

      // ── Recently-sold guard ──
      // The live-thesis guard above is blind to terminal rows, so a name this analyst just sold can be re-minted from a
      // blank prompt with no connection to its own history. Four steps, all non-fatal on lookup failure:
      //   1. Auto-chain: the fresh mint gets parentThesisId = the sold row (when the agent didn't chain one), so history
      //      stays walkable.
      //   2. Surface: the prior exit (when, why, at what price) rides into the tool result so the agent underwrites with
      //      the sale in view.
      //   3. Gate: an entry at/above the exit price within 14 days of the sale is the buy-back-the-dip shape; it requires
      //      an explicit `acknowledge_prior_exit` rationale that engages with the exit. Below the exit price, or past the
      //      window: no gate, just chain + context.
      //   4. A belief-intact protective exit recycles to WATCHING and is caught by the live-thesis guard above, so a
      //      RETIRED(SOLD) row landing here means the belief was judged broken (or the close carried no attestation). The
      //      context note says so.
      // PASS mints skip the gate (no trade intent) but still auto-chain.
      let priorExit: {
        thesis_id: string;
        closed_at: string;
        close_reason: string | null;
        exit_price: number | null;
        days_ago: number;
        close_summary: string | null;
      } | null = null;
      if (ctx.analystId) {
        try {
          const soldSibling = await prisma.thesis.findFirst({
            where: {
              ticker: args.ticker,
              status: "RETIRED",
              retiredReason: "SOLD",
              closedAt: {
                gte: new Date(Date.now() - RECENTLY_SOLD_WINDOW_DAYS * 86_400_000),
              },
              researchRun: { agentConfigId: ctx.analystId },
            },
            orderBy: { closedAt: "desc" },
            select: { id: true, closedAt: true, closeReason: true },
          });
          if (soldSibling?.closedAt) {
            const closedRow = await prisma.thesisUpdate.findFirst({
              where: { thesisId: soldSibling.id, type: "CLOSED" },
              orderBy: { timestamp: "desc" },
              select: { priceAtTime: true, summary: true },
            });
            const exitPrice =
              closedRow?.priceAtTime != null && Number.isFinite(Number(closedRow.priceAtTime))
                ? Number(closedRow.priceAtTime)
                : null;
            priorExit = {
              thesis_id: soldSibling.id,
              closed_at: soldSibling.closedAt.toISOString(),
              close_reason: soldSibling.closeReason ?? null,
              exit_price: exitPrice,
              days_ago: Math.floor(
                (Date.now() - soldSibling.closedAt.getTime()) / 86_400_000,
              ),
              close_summary: closedRow?.summary ?? null,
            };
            if (!resolvedParentId) resolvedParentId = soldSibling.id;

            const ackMissing =
              !(args.acknowledge_prior_exit && args.acknowledge_prior_exit.trim().length > 0);
            if (
              args.direction !== "PASS" &&
              exitPrice != null &&
              buyLevel != null &&
              buyLevel >= exitPrice &&
              ackMissing
            ) {
              const exitLine =
                `${args.ticker} was SOLD by this analyst ${priorExit.days_ago}d ago ` +
                `(${soldSibling.closedAt.toISOString().slice(0, 10)}, reason ${soldSibling.closeReason ?? "unknown"}, ` +
                `exit ~$${exitPrice.toFixed(2)})` +
                (closedRow?.summary ? ` — "${closedRow.summary.slice(0, 140)}"` : "");
              return {
                summary: `Acknowledge the recent exit on ${args.ticker} before re-minting at/above the exit price.`,
                data: {
                  thesis_id: null,
                  status: "ACKNOWLEDGE_PRIOR_EXIT" as const,
                  ticker: args.ticker,
                  prior_exit: priorExit,
                  note:
                    `NOT a failure — a guard, not a verdict. ${exitLine}. ` +
                    `Your buy ($${buyLevel.toFixed(2)}) is at or above that exit — the classic "re-buy the dip you just sold" shape (this is how XENE was sold at $66.53 and re-bought at $68.84 twenty hours later). ` +
                    `A RETIRED row here means the exit was NOT judged a belief-intact price stop (those recycle to WATCHING) — the belief was judged broken, or nobody attested. ` +
                    `If this mint is genuinely a NEW setup, retry the same record_thesis call with acknowledge_prior_exit: "<one line engaging with the exit — what is different now, and why this entry level rather than a confirmed reclaim>". ` +
                    `Otherwise set the buy at a reclaim level below/at structure, or skip the mint.`,
                },
                sources: [],
              };
            }
          }
        } catch { /* non-fatal — the mint proceeds without the context */ }
      }

      // ── No double-PASS on the same name in the same run ──
      // A PASS record is institutional memory: every later run reads it as "we looked at this properly and declined." Two
      // rows for one review is a lie about how much thinking happened, and the cross-analyst check below is scoped
      // `direction !== "PASS"`, so PASS writes need their own duplicate guard.
      if (effectiveStatusForTriggers === "PASSED" && ctx.analystId && ctx.runId) {
        try {
          const alreadyPassed = await prisma.thesis.findFirst({
            where: {
              ticker: args.ticker,
              status: "PASSED",
              researchRunId: ctx.runId,
            },
            orderBy: { createdAt: "desc" },
            select: { id: true },
          });
          if (alreadyPassed) {
            console.warn(
              `[record-thesis] Analyst=${ctx.analystId} ticker=${args.ticker} DEDUPED — PASS already recorded this run (${alreadyPassed.id}).`,
            );
            return {
              summary: `${args.ticker} was already PASS-recorded in this run — kept the existing record.`,
              data: {
                thesis_id: alreadyPassed.id,
                status: "PASSED" as const,
                ticker: args.ticker,
                note:
                  `A PASS record for ${args.ticker} already exists on this run (${alreadyPassed.id}); no second row was written. ` +
                  `This is not an error — treat ${args.ticker} as recorded and move on. ` +
                  `If your reasoning has genuinely changed, write a note on ${alreadyPassed.id} with write_note instead of recording again.`,
              },
              sources: [],
            };
          }
        } catch {
          /* non-fatal — dedup is write hygiene, never a reason to lose a record */
        }
      }

      // The status from the direction, hoisted above for the trigger factory so status, triggers and the DB row never disagree.
      const effectiveStatus = effectiveStatusForTriggers;

      // Check-only call (ctx.dryRun): every refusal above has had its chance.
      if (ctx.dryRun) {
        return {
          summary: `Check only: the thesis on $${args.ticker} would save.`,
          data: { thesis_id: null, status: "DRY_RUN_OK" as const, dry_run: true, ticker: args.ticker },
          sources: [],
        };
      }

      // A pass on a stock with a thesis is a decision about that thesis, not a new one (one thesis per premise). On a watch
      // it ends the watch: Stopped watching, the same write a fired Stop watching line makes (endWatch,
      // lib/proposals/watch-ends.ts). On a pass it is the pass looked at again: a line on it. On a holding or a promoted
      // stock it is a line; the analyst decides any sale. Nothing new is written.
      if (args.direction === "PASS" && resolvedParentId) {
        const parentId = resolvedParentId;
        const parent = await prisma.thesis.findUnique({ where: { id: parentId }, select: { status: true } });
        const status = parent?.status ?? null;
        if (status === "WATCHING") {
          const out = await endWatch({
            thesisId: parentId,
            reason: narrativeText || "The research says pass.",
            buysWhy: ANALYST_PASSED,
            fromApp: ctx.fromApp != null,
            line: { type: "STATUS_CHANGED", summary: `Stopped watching ${args.ticker}: the research says pass`, rationale: narrativeText || undefined, runId: ctx.runId, priceAtTime: priceNow },
          });
          if (out.refused) {
            return { summary: out.refused, data: { thesis_id: null, status: "FAILED" as const, ticker: args.ticker, note: out.refused }, sources: [] };
          }
          if (out.ended) {
            await recordPassEvent(ctx, args.ticker, parentId, narrativeText);
            return {
              summary: `${args.ticker}: stopped watching, the research says pass.`,
              data: { thesis_id: parentId, status: "RETIRED" as const, retired_reason: "DROPPED", ticker: args.ticker },
              sources: [],
            };
          }
        } else if (status === "PASSED" || status === "HOLDING" || status === "PROMOTED") {
          // A retry of this run already wrote its line: one line per look. An app's run is its whole day, so each of its looks is one.
          const already = ctx.runId && !ctx.fromApp ? await prisma.thesisUpdate.findFirst({ where: { thesisId: parentId, runId: ctx.runId }, select: { id: true } }) : null;
          if (!already) {
            await writeThesisUpdate({
              thesisId: parentId,
              type: "REVIEWED",
              summary: status === "PASSED" ? `Looked again: still a pass on ${args.ticker}` : `The research says pass on ${args.ticker}; still ${status === "HOLDING" ? "held" : "promoted"}`,
              rationale: narrativeText || undefined,
              runId: ctx.runId,
              priceAtTime: priceNow,
            });
            await recordPassEvent(ctx, args.ticker, parentId, narrativeText);
          }
          return {
            summary: status === "PASSED" ? `${args.ticker}: still a pass, written on its pass.` : `${args.ticker}: the pass is written on the stock; it stays ${status.toLowerCase()} until its analyst decides.`,
            data: { thesis_id: parentId, status, ticker: args.ticker },
            sources: [],
          };
        }
      }

      // Two saves on one stock queue on the lock, so the second finds the thesis the first made after the look above. The
      // lock is the transaction's: the pooler gives a connection for no longer than that.
      const createOnce = (data: () => Prisma.ThesisUncheckedCreateInput) =>
        prisma.$transaction(async (tx) => {
          if (ctx.analystId) {
            await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${`thesis-save:${ctx.analystId}:${args.ticker}`}))`;
            const live = await liveThesis(tx);
            if (live && live.id !== resolvedParentId) {
              if (args.direction === "PASS" || live.direction === args.direction) return { thesis: null, live };
              // Another direction takes it over, as above.
              resolvedParentId = live.id;
            }
          }
          return { thesis: await tx.thesis.create({ data: data() }), live: null };
        });
      let made: Awaited<ReturnType<typeof createOnce>>;
      try {
        made = await createOnce(() => ({ ...coreData, status: effectiveStatus, parentThesisId: resolvedParentId }));
      } catch (v2Err: unknown) {
        const errMsg = v2Err instanceof Error ? v2Err.message : String(v2Err);
        // Narrow fallback: only trigger when the error is specifically about an unknown column/argument from the V2/V3 schema
        // additions. Matching on errMsg.includes("status") would catch almost any Prisma error and silently strip sourceKind /
        // sourceRationale from every thesis regardless of the real cause.
        const isUnknownArgError =
          errMsg.includes("Unknown arg") ||
          errMsg.includes("Unknown argument") ||
          // Prisma validation-error shapes vary across versions; catch the
          // variants that name a specific new column:
          (errMsg.includes("parentThesisId") && errMsg.includes("does not exist")) ||
          (errMsg.includes("sourceKind") && errMsg.includes("does not exist")) ||
          (errMsg.includes("sourceRationale") && errMsg.includes("does not exist")) ||
          (errMsg.includes("researchUpdatedAt") && errMsg.includes("does not exist")) ||
          (errMsg.includes("bearCase") && errMsg.includes("does not exist"));

        if (isUnknownArgError) {
          // LOUD log — we want to see this in Vercel if it ever happens.
          console.error(
            `[tool] record_thesis V2/V3 FALLBACK TRIGGERED for ${args.ticker}. ` +
              `Prisma client appears out of sync with schema. Dropping new columns. ` +
              `Full error: ${errMsg}`
          );
          const {
            sourceKind: _kind,
            sourceRationale: _rationale,
            // Durable-state columns: also strip if the Prisma client is out of sync with the schema.
            coreBelief: _belief,
            kpis: _kpis,
            triggers: _triggers,
            catalystDate: _cdate,
            // V2-era research columns: strip them all if the Prisma client predates them.
            researchUpdatedAt: _rupdated,
            bearCase: _xcase,
            ...fallbackData
          } = coreData;
          void _kind;
          void _rationale;
          void _belief;
          void _kpis;
          void _triggers;
          void _cdate;
          void _rupdated;
          void _xcase;
          made = await createOnce(() => ({ ...fallbackData, status: effectiveStatus }));
          resolvedParentId = null;
        } else {
          // Any other error is a real failure — log with full context and throw.
          console.error(
            `[tool] record_thesis create() FAILED for ${args.ticker}: ${errMsg}`
          );
          throw v2Err;
        }
      }
      if (made.thesis === null) {
        const { live } = made;
        return {
          summary: `${args.ticker} got a thesis from another save a moment ago: edit that one.`,
          data: {
            thesis_id: null,
            status: "USE_UPDATE_THESIS" as const,
            existing_thesis_id: live.id,
            ticker: args.ticker,
            note:
              `Another save put a ${live.direction ? `${live.direction} ` : ""}thesis on ${args.ticker} for this analyst a moment ago (id ${live.id}), so this one was not saved: an analyst has one live thesis on a stock. ` +
              `Read that thesis with get_stocks, then make what you would change a change to it.`,
          },
          sources: [],
        };
      }
      const thesis = made.thesis;

      // ── ThesisUpdate(CREATED): durable activity log ──
      // Single source of truth for thesis history. Non-fatal: if this fails the thesis still landed and we only lose the
      // timeline row. Logs loud so we notice if writes start dropping.
      const createdSummary =
        args.direction === "PASS" ? `Passed on ${args.ticker}` : `${args.direction} thesis on ${args.ticker}`;
      await writeThesisUpdate({
        thesisId: thesis.id,
        type: "CREATED",
        summary: createdSummary,
        fieldChanges: { status: { from: null, to: thesis.status } },
        rationale: narrativeText,
        runId: ctx.runId,
        // What the stock cost when we started watching: the coverage row is
        // measured from it (a buy level is not a price the stock traded at).
        priceAtTime: priceNow,
      });

      // Transition parent thesis lifecycle. A parent already passed or retired keeps its status: the link is the history.
      const parentStatus = resolvedParentId
        ? (await prisma.thesis.findUnique({ where: { id: resolvedParentId }, select: { status: true } }))?.status ?? null
        : null;
      const parentDone = ["PASSED", "RETIRED"].includes(parentStatus ?? "");
      // A live thesis a new one takes over (a LONG and SHORT flip: a new premise) is Replaced. A pass never
      // gets here: it acts on the thesis it meets (above).
      if (resolvedParentId && !parentDone && args.direction !== "PASS") {
        try {
          {
            await prisma.thesis.update({
              where: { id: resolvedParentId },
              // The superseded parent retires with reason REPLACED.
              data: { status: "RETIRED", retiredReason: "REPLACED" },
            });
            await writeThesisUpdate({
              thesisId: resolvedParentId,
              type: "SUPERSEDED",
              summary: `Replaced by newer ${args.direction} thesis on ${args.ticker}`,
              rationale: narrativeText,
              fieldChanges: {
                status: { from: parentStatus, to: "RETIRED" },
                retiredReason: { from: null, to: "REPLACED" },
              },
              runId: ctx.runId,
              priceAtTime: priceNow,
            });
          }
        } catch (parentErr) {
          console.warn(`[tool] record_thesis: parent thesis update skipped:`, parentErr);
        }
      }

      // This thesis is the watchlist row (when status='WATCHING'); no mirror table to sync.

      // Persist RunEvent
      if (ctx.runId) {
        const evType = args.direction === "PASS" ? "skip" : "thesis_complete";
        await prisma.runEvent.create({
          data: {
            runId: ctx.runId,
            type: evType,
            title: evType === "skip" ? `Passing on ${args.ticker}` : `Thesis complete for ${args.ticker}`,
            message: narrativeText,
            payload: {
              ticker: args.ticker,
              thesis: {
                ticker: args.ticker,
                direction: args.direction,
                // The event payload mirrors the flat schema: the section blocks (the note is the event's message).
                bear_case: bearCasePayload,
              },
              ...(evType === "skip" ? { reason: narrativeText } : {}),
            } as object,
          },
        });
      }

      return {
        summary:
          `Thesis recorded: ${args.direction} ${args.ticker} (${effectiveStatus.toLowerCase()}` +
          `)` +
          (provenanceNudge ? ` — ${provenanceNudge}` : ""),
        data: {
          thesis_id: thesis.id,
          status: effectiveStatus,
          ...(provenanceNudge ? { provenance_nudge: provenanceNudge } : {}),
          // When this ticker was sold by this analyst in the last 14 days, the exit context rides along (and the new row was
          // auto-chained to the sold thesis) so the agent's narration and any follow-up sizing happen with the sale in view.
          ...(priorExit ? { prior_exit: priorExit } : {}),
        },
        sources: [],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Thesis save failed";
      console.error(`[tool] record_thesis FAILED for ${args.ticker}: ${msg}`);
      return {
        summary: `Thesis save failed for ${args.ticker}: ${msg}`,
        data: {
          thesis_id: null,
          status: "FAILED" as const,
          note: "Thesis could not be saved to DB. place_trade requires a thesis_id — do NOT attempt to trade this ticker.",
        },
        sources: [],
      };
    }
  },
});

/**
 * A pass the save wrote on a thesis that was already there (a watch it ended, a pass looked at again, a line on a
 * holding): the run's record of it, as a new pass's would be. The run page's "Passing on" line.
 */
async function recordPassEvent(ctx: ToolContext, ticker: string, thesisId: string, reason: string): Promise<void> {
  if (!ctx.runId) return;
  try {
    await prisma.runEvent.create({
      data: { runId: ctx.runId, type: "skip", title: `Passing on ${ticker}`, message: reason, payload: { ticker, thesis_id: thesisId, reason } as object },
    });
  } catch (err) {
    console.error("[tool] record_thesis: the pass's run record failed:", err);
  }
}
