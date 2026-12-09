/**
 * The principal's trigger edits — add, change, remove — from the thesis
 * trigger popover and dialog.
 *
 * Every one of these is ONE trigger op through `applyTriggerOps`
 * (lib/agent/triggers/ops.ts), the same function the agent's
 * `update_thesis` runs its ops through. One write path, two callers — the
 * same principle as `positionBand()` for sizing (DAV-242). What differs is
 * the actor: the principal is exempt from the ratchet (only a person lowers
 * a safety line). The Activity line is the change itself, in its title; no
 * paragraph is written for it.
 *
 * Each call loads the thesis, applies the op, persists the resulting
 * triggers with the plan columns derived from them, mirrors a moved stop /
 * target onto the open Position, and writes one user-sourced ThesisUpdate
 * whose `fieldChanges.triggerOps` IS the change. No Alpaca, no approval.
 */

import { loadStopCap } from "@/lib/trading/auto-stop";
import type { StopCap } from "@/lib/agent/triggers/stop-cap";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { triggerSchema, triggersArraySchema } from "@/lib/agent/triggers/schema";
import { applyTriggerDefaults } from "@/lib/agent/triggers/defaults";
import { fireModeProblem, type FireMode } from "@/lib/agent/triggers/fire-mode";
import { actionProblem, addProblem, sentenceOf } from "@/lib/agent/triggers/condition";
import {
  loadLevelSources,
  resolveThesisLadder,
} from "@/lib/agent/triggers/load-levels";
import {
  acceptedOps,
  addedTriggerRationale,
  applyTriggerOps,
  checkLadder,
  type TriggerOp,
} from "@/lib/agent/triggers/ops";
import type { Trigger, TriggerAction } from "@/lib/agent/triggers/types";
import { writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { COPIED_RULE_CLEANUP } from "@/lib/agent/stock-context";
import type { When } from "@/lib/agent/triggers/condition";
import { levelSlotOf, typedPriceOf } from "@/lib/agent/triggers/price-levels";

export interface ThesisEditContext {
  accountId: string;
  actorUserId: string;
}

export type ThesisEditCode = "NOT_FOUND" | "FORBIDDEN" | "NOT_EDITABLE" | "INVALID";

export class ThesisEditError extends Error {
  code: ThesisEditCode;
  constructor(code: ThesisEditCode, message: string) {
    super(message);
    this.name = "ThesisEditError";
    this.code = code;
  }
}

/**
 * Build ONE validated, principal-authored trigger from UI input.
 *
 * Shared by the thesis write path (below) and the account/analyst write
 * path (./level-triggers): both run the same Zod gate, the same fire-mode
 * rule, the same fire-mode default and the same `source` stamp.
 */
export function buildPrincipalTrigger(input: {
  action: TriggerAction;
  predicate: When;
  /** Omit ⇒ the action's default (./fire-mode). */
  fireMode?: FireMode;
  trimPct?: number;
  rationale?: string;
  /** Fallback prose when the caller supplies no rationale. */
  defaultRationale: string;
  /** An account or analyst rule: Auto only on a sale. */
  standing?: boolean;
}): Trigger {
  // A stock's own action is checked against the stock by the op (ops.ts); a standing rule here.
  const modeProblem = (input.standing ? actionProblem(input.action, { held: false, standing: true }) : null) ?? fireModeProblem(input.action, input.fireMode, { standing: input.standing });
  if (modeProblem) throw new ThesisEditError("INVALID", modeProblem);
  const parsed = triggerSchema.safeParse({
    predicate: input.predicate,
    action: input.action,
    rationale: input.rationale?.trim() || input.defaultRationale,
    ...(input.fireMode ? { fireMode: input.fireMode } : {}),
    ...(input.action === "TRIM" && input.trimPct != null ? { trimPct: input.trimPct } : {}),
  });
  if (!parsed.success) {
    throw new ThesisEditError(
      "INVALID",
      `Invalid trigger: ${parsed.error.issues.map((i) => i.message).join("; ")}`,
    );
  }
  // The fire mode written down, then source=PRINCIPAL — server-owned, never from the body.
  return {
    ...applyTriggerDefaults([parsed.data as Trigger])[0],
    source: "PRINCIPAL",
  };
}

/** Map a ThesisEditError code → HTTP status. Shared by every trigger route. */
export function statusForEditError(code: ThesisEditCode): number {
  return code === "NOT_FOUND"
    ? 404
    : code === "FORBIDDEN"
      ? 403
      : code === "NOT_EDITABLE"
        ? 409
        : 400;
}

const EDITABLE_STATUSES = new Set(["HOLDING", "WATCHING"]);

interface EditableThesis {
  id: string;
  ticker: string;
  direction: string | null;
  status: string;
  triggers: Trigger[];
  inherited: ReturnType<typeof resolveThesisLadder>;
  position: { id: string; avgCost: number | null } | null;
  /** The analyst's widest stop on this holding (lib/agent/triggers/stop-cap.ts); it binds agents, not the owner. */
  stopCap: StopCap | null;
}

async function loadEditableThesis(
  thesisId: string,
  ctx: ThesisEditContext,
): Promise<EditableThesis> {
  const thesis = await prisma.thesis.findUnique({
    where: { id: thesisId },
    select: {
      id: true,
      ticker: true,
      direction: true,
      status: true,
      accountId: true,
      triggers: true,
      triggerState: true,
      researchRun: { select: { agentConfigId: true } },
    },
  });
  if (!thesis) throw new ThesisEditError("NOT_FOUND", `Thesis ${thesisId} not found.`);
  if (thesis.accountId !== ctx.accountId) {
    throw new ThesisEditError("FORBIDDEN", `Thesis ${thesisId} is not on this account.`);
  }
  if (!EDITABLE_STATUSES.has(thesis.status)) {
    throw new ThesisEditError(
      "NOT_EDITABLE",
      `Thesis ${thesisId} is ${thesis.status} — only HOLDING/WATCHING are editable.`,
    );
  }
  // Refuse rather than fall back to [] — a write that "fixed" an
  // unparseable list by dropping it would silently destroy every stop and
  // target on the thesis. (The read-only evaluator can fall back; a write
  // path must not.)
  const parsed = triggersArraySchema.safeParse(thesis.triggers ?? []);
  if (!parsed.success) {
    throw new ThesisEditError(
      "INVALID",
      "This thesis's existing triggers couldn't be parsed — refusing to edit (it would overwrite them). Fix the thesis triggers first.",
    );
  }

  const analystId = thesis.researchRun?.agentConfigId ?? null;
  const levelSources = analystId
    ? (await loadLevelSources([analystId])).get(analystId)
    : undefined;
  const inherited = resolveThesisLadder(
    { triggers: [], triggerState: {}, status: thesis.status },
    levelSources,
    `thesis=${thesisId}`,
  );

  // Scoped to the thesis's own account + analyst so we never sync a level
  // onto another account's or another analyst's open position on the same
  // ticker (paper vs live, or two analysts both holding it).
  const position =
    thesis.status === "HOLDING"
      ? await prisma.position.findFirst({
          where: {
            accountId: thesis.accountId,
            symbol: thesis.ticker,
            status: "OPEN",
            ...(analystId ? { analystId } : {}),
          },
          orderBy: { openedAt: "desc" },
          select: { id: true, avgCost: true },
        })
      : null;

  return {
    id: thesis.id,
    ticker: thesis.ticker,
    direction: thesis.direction,
    status: thesis.status,
    triggers: parsed.data as Trigger[],
    inherited,
    position: position
      ? { id: position.id, avgCost: position.avgCost != null ? Number(position.avgCost) : null }
      : null,
    stopCap: position?.avgCost != null ? await loadStopCap({ analystId, ticker: thesis.ticker, direction: thesis.direction, avgCost: Number(position.avgCost) }).catch(() => null) : null,
  };
}

interface OpOutcome {
  thesis: EditableThesis;
  /** The id the op landed on — an add into an occupied bucket lands on the existing trigger. */
  id: string;
  triggers: Trigger[];
  /** The floor's new price, when the op moved the holding's floor. */
  floorMovedTo?: number;
}

/**
 * Apply one principal op and persist it. The op is built after the load so
 * it can read the trigger it targets (a value edit needs the predicate kind).
 */
async function runPrincipalOp(
  thesisId: string,
  ctx: ThesisEditContext,
  buildOp: (thesis: EditableThesis) => TriggerOp,
  audit: (thesis: EditableThesis, id: string) => { summary: string },
): Promise<OpOutcome> {
  const thesis = await loadEditableThesis(thesisId, ctx);
  const op = buildOp(thesis);
  const applied = applyTriggerOps({
    stored: thesis.triggers,
    inherited: thesis.inherited,
    ops: [op],
    direction: thesis.direction,
    status: thesis.status,
    actor: "PRINCIPAL",
    stopCap: thesis.stopCap,
    mintId: () => randomUUID(),
  });
  const result = applied.results[0];
  if (!result?.ok) {
    const reason = result?.reason ?? "Nothing to change.";
    throw new ThesisEditError(
      /is not on this thesis|is set at the/.test(reason) ? "NOT_FOUND" : "INVALID",
      reason,
    );
  }
  // The owner's "A holding must carry a sale" binds his own edits as it does an agent's.
  const account = await prisma.account.findUnique({ where: { id: ctx.accountId }, select: { holdingMustCarrySale: true } });
  const check = checkLadder({
    triggers: applied.triggers,
    inherited: thesis.inherited,
    direction: thesis.direction,
    status: thesis.status,
    actor: "PRINCIPAL",
    holdingMustCarrySale: account?.holdingMustCarrySale ?? true,
  });
  if (!check.ok) throw new ThesisEditError("INVALID", check.message);

  // The trigger you edited, when it is the sale at a price, is the holding's floor: the position's event says it moved.
  const edited = applied.triggers.find((t) => t.id === result.id);
  const was = thesis.triggers.find((t) => t.id === result.id);
  const price = edited ? typedPriceOf(edited) : null;
  const slot = edited ? levelSlotOf(edited, thesis.direction) : null;
  const floorMovedTo = price != null && (!was || typedPriceOf(was) !== price) && slot === "FLOOR" ? price : undefined;

  const { summary } = audit(thesis, result.id);
  await prisma.$transaction(async (tx) => {
    await tx.thesis.update({
      where: { id: thesis.id },
      data: { triggers: applied.triggers as unknown as object },
    });
    if (thesis.position) {
      await tx.positionEvent.create({
        data: {
          positionId: thesis.position.id,
          eventType: floorMovedTo != null ? "STOP_MOVED" : "MODIFIED",
          description: `Your edit: ${result.text}.`,
          priceAt: null,
        },
      });
    }
  });

  await writeThesisUpdate({
    thesisId: thesis.id,
    type: "UPDATED",
    summary,
    fieldChanges: {
      source: { from: null, to: "USER" },
      triggerOps: { from: null, to: acceptedOps(applied.results) },
    },
    runId: null,
    tradeId: thesis.position?.id,
  });

  return { thesis, id: result.id, triggers: applied.triggers, floorMovedTo };
}

// ── Add / replace / delete ────────────────────────────────────────────

export interface TriggerAddInput {
  action: TriggerAction;
  predicate: When;
  /** Omit ⇒ the action's default: a review NEXT_MORNING, the rest ASK_NOW. */
  fireMode?: FireMode;
  /** An Auto-trim: the % it sells. Omit ⇒ 50. */
  trimPct?: number;
  /** Omit ⇒ a generated default sentence. */
  rationale?: string;
}

export interface TriggerAddResult {
  ok: true;
  thesisId: string;
  /** The trigger as stored — an add into an occupied bucket edits the existing one. */
  trigger: Trigger;
  /** Set when the new trigger is the holding's floor and moved it. */
  floorMovedTo?: number;
}

export async function applyTriggerAdd(
  thesisId: string,
  input: TriggerAddInput,
  ctx: ThesisEditContext,
  /** The owner's reason, said after the line (a reviewed change, as on a removal). */
  reason?: string,
): Promise<TriggerAddResult> {
  const problem = addProblem(input.predicate, "THESIS");
  if (problem) throw new ThesisEditError("INVALID", problem);
  const built = buildPrincipalTrigger({ ...input, defaultRationale: addedTriggerRationale(input.action, input.predicate) });
  const outcome = await runPrincipalOp(
    thesisId,
    ctx,
    () => ({ op: "add", trigger: built }),
    (thesis) => ({
      summary: `You added a trigger on ${thesis.ticker}: ${sentenceOf(input)}${reason ? `. ${reason.trim()}` : ""}`,
    }),
  );
  const trigger = outcome.triggers.find((t) => t.id === outcome.id)!;
  return { ok: true, thesisId: outcome.thesis.id, trigger, floorMovedTo: outcome.floorMovedTo };
}

/**
 * applyTriggerReplace — the trigger dialog's Save on a trigger that exists.
 * Swaps its condition, action and fire mode in one write. Kept in the same
 * slot it keeps its id and history; moved to another slot it becomes a new
 * trigger (ops.ts `replace`). Validated exactly like an add.
 */
export async function applyTriggerReplace(
  thesisId: string,
  triggerId: string,
  input: TriggerAddInput,
  ctx: ThesisEditContext,
  /** The owner's reason, said after the line (a reviewed change, as on a removal). */
  reason?: string,
): Promise<TriggerAddResult> {
  const problem = addProblem(input.predicate, "THESIS");
  if (problem) throw new ThesisEditError("INVALID", problem);
  const built = buildPrincipalTrigger({ ...input, defaultRationale: addedTriggerRationale(input.action, input.predicate) });
  const outcome = await runPrincipalOp(
    thesisId,
    ctx,
    () => ({ op: "replace", id: triggerId, trigger: built }),
    (thesis) => ({
      summary: `You changed a trigger on ${thesis.ticker}: ${sentenceOf(input)}${reason ? `. ${reason.trim()}` : ""}`,
    }),
  );
  const trigger = outcome.triggers.find((t) => t.id === outcome.id)!;
  return { ok: true, thesisId: outcome.thesis.id, trigger, floorMovedTo: outcome.floorMovedTo };
}

/**
 * applyTriggerPutBack — the owner's trigger, put back under his name at its own price: its words become the
 * trigger in words ("Sell if below $710. You set this.") and it is his again (source PRINCIPAL), with its id and
 * fire history kept. For a trigger an agent took over before an agent could only raise his stop (MU, Dec 4: a
 * refresh reworded his $710). `line` is the Activity line, said in full. `words`, when given, are the trigger's words
 * instead: a stop an agent had raised from his number keeps the raise said as the agent's ("Sell if below $172.23.
 * You set this. An agent raised it from $170.", `raisedNote`), the words an agent's raise writes today.
 */
export async function applyTriggerPutBack(
  thesisId: string,
  triggerId: string,
  ctx: ThesisEditContext,
  line: string,
  words?: string,
): Promise<TriggerAddResult> {
  const outcome = await runPrincipalOp(
    thesisId,
    ctx,
    (thesis) => {
      const target = thesis.triggers.find((t) => t.id === triggerId);
      if (!target) throw new ThesisEditError("NOT_FOUND", `Trigger ${triggerId} is not on this thesis.`);
      return { op: "edit", id: triggerId, rationale: words?.trim() || addedTriggerRationale(target.action, target.predicate) };
    },
    () => ({ summary: line }),
  );
  const trigger = outcome.triggers.find((t) => t.id === outcome.id)!;
  return { ok: true, thesisId: outcome.thesis.id, trigger };
}

export interface TriggerDeleteResult {
  ok: true;
  thesisId: string;
  triggerId: string;
}

/**
 * applyTriggerDelete — the principal removes a trigger from the popover.
 * The plan columns follow the trigger: removing the floor clears the stop.
 */
export async function applyTriggerDelete(
  thesisId: string,
  triggerId: string,
  ctx: ThesisEditContext,
  /**
   * Why, when it is not a click in the popover. The cleanup of copied
   * rules (scripts/sweep-frozen-copies.ts) removes a holding's "sell 25%
   * off the high" because the analyst's own 25% governs instead; logged
   * bare, that line reads as the principal taking a sale off a stock.
   */
  why?: string,
  /** The owner's reason, said after the line (a reviewed removal: scripts/expert-review-1-8-before-an-event.ts). */
  reason?: string,
): Promise<TriggerDeleteResult> {
  const outcome = await runPrincipalOp(
    thesisId,
    ctx,
    () => ({ op: "remove", id: triggerId }),
    (thesis) => {
      const target = thesis.triggers.find((t) => t.id === triggerId)!;
      const what = sentenceOf(target);
      if (why) {
        return {
          summary: `${COPIED_RULE_CLEANUP}${thesis.ticker} — ${what}`,
        };
      }
      return {
        summary: `You removed a trigger on ${thesis.ticker}: ${what}${reason ? `. ${reason.trim()}` : ""}`,
      };
    },
  );
  return { ok: true, thesisId: outcome.thesis.id, triggerId };
}
