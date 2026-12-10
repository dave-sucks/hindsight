/**
 * Add / edit / delete standing triggers at the ACCOUNT and ANALYST levels
 * of the cascade — the write side of lib/agent/triggers/levels — and the
 * account's own triggers on the market (MARKET: Account.marketTriggers,
 * lib/agent/triggers/market.ts), which no stock inherits.
 *
 * The thesis-level equivalents live in ./thesis-edit and do considerably
 * more work (canonical stop/target mirroring onto Thesis + Position, a
 * ThesisUpdate audit row, held-only gating). None of that applies here:
 * a standing rule isn't attached to a position, has no price to mirror,
 * and belongs to no thesis's activity log.
 *
 * ## Constant rungs only
 *
 * A level above the thesis can only express rules that mean the same
 * thing on every name it covers. "Trail 6%" does. "Exit below $64.00"
 * does not — there is no account-wide $64.00, and a thesis-parameterized
 * rung stored up here would fire nonsense on every other ticker. So a typed
 * price is the one thing refused (condition/check.ts `addProblem`), here
 * rather than only in the UI so a hand-rolled request can't bypass it.
 */

import { prisma } from "@/lib/prisma";
import { triggersArraySchema } from "@/lib/agent/triggers/schema";
import { addProblem, conditionSentence, samePredicate } from "@/lib/agent/triggers/condition";
import { defaultNote } from "@/lib/agent/triggers/note";
import type { FireMode } from "@/lib/agent/triggers/fire-mode";
import { triggerSlot } from "@/lib/agent/triggers/condition/slot";
import type { Trigger, TriggerAction } from "@/lib/agent/triggers/types";
import type { TriggerOp } from "@/lib/agent/triggers/ops";
import { ThesisEditError, buildPrincipalTrigger } from "@/lib/actions/thesis-edit";
import type { When } from "@/lib/agent/triggers/condition";
import { triggerSchema } from "@/lib/agent/triggers/schema";
import { marketTriggerProblem } from "@/lib/agent/triggers/market-defaults";

/** The levels this module writes: an analyst's rules, the account's rules, the account's market triggers. THESIS goes through ./thesis-edit. */
export type WritableLevel = "ACCOUNT" | "ANALYST" | "MARKET";


export interface LevelTriggerContext {
  accountId: string;
  actorUserId: string;
}

/** Where a standing rule is stored, and how to describe it in an error. */
interface LevelTarget {
  read: () => Promise<Trigger[]>;
  write: (next: Trigger[]) => Promise<void>;
  label: string;
}

async function resolveTarget(
  level: WritableLevel,
  ownerId: string,
  ctx: LevelTriggerContext,
): Promise<LevelTarget> {
  if (level === "ACCOUNT" || level === "MARKET") {
    // ownerId is the accountId; it must match the caller's own account —
    // the session's accountId is the authority, never the request body.
    if (ownerId !== ctx.accountId) {
      throw new ThesisEditError("FORBIDDEN", "That is not your account.");
    }
    const column = level === "MARKET" ? "marketTriggers" : "triggers";
    const label = level === "MARKET" ? "account's market" : "account";
    return {
      label,
      read: async () => {
        const row = await prisma.account.findUnique({
          where: { id: ctx.accountId },
          select: { [column]: true },
        });
        if (!row) throw new ThesisEditError("NOT_FOUND", "Account not found.");
        return parseOrRefuse((row as Record<string, unknown>)[column], label);
      },
      write: async (next) => {
        await prisma.account.update({
          where: { id: ctx.accountId },
          data: { [column]: next as unknown as object },
        });
      },
    };
  }

  const analyst = await prisma.agentConfig.findUnique({
    where: { id: ownerId },
    select: { id: true, name: true, accountId: true, triggers: true },
  });
  if (!analyst) throw new ThesisEditError("NOT_FOUND", `Analyst ${ownerId} not found.`);
  if (analyst.accountId !== ctx.accountId) {
    throw new ThesisEditError("FORBIDDEN", "That analyst is not on this account.");
  }
  return {
    label: analyst.name,
    read: async () => parseOrRefuse(analyst.triggers, `analyst ${analyst.name}`),
    write: async (next) => {
      await prisma.agentConfig.update({
        where: { id: analyst.id },
        data: { triggers: next as unknown as object },
      });
    },
  };
}

/**
 * Parse a level's stored array, REFUSING on malformed JSON. The read
 * paths fail open (a bad rung must not take down a live stop); a write
 * path must fail closed, because falling back to [] here would persist
 * only the new rung and silently delete every existing one.
 */
function parseOrRefuse(raw: unknown, label: string): Trigger[] {
  const parsed = triggersArraySchema.safeParse(raw ?? []);
  if (!parsed.success) {
    throw new ThesisEditError(
      "INVALID",
      `The ${label} standing triggers couldn't be parsed — refusing to write (it would overwrite them).`,
    );
  }
  return parsed.data as Trigger[];
}

/** A market trigger reads the S&P and runs the Portfolio Manager; an account or analyst rule means the same on every stock. */
function assertLevelEligible(level: WritableLevel, input: { predicate: When; action: TriggerAction }): void {
  const problem = level === "MARKET" ? marketTriggerProblem(input) : addProblem(input.predicate, "ANALYST");
  if (problem) throw new ThesisEditError("INVALID", problem);
}

/** The trigger a save writes: the owner's, with its note. A market trigger has no fire mode: it starts one run. */
function buildLevelTrigger(level: WritableLevel, input: LevelTriggerAddInput): Trigger {
  if (level !== "MARKET") return buildPrincipalTrigger({ ...input, defaultRationale: defaultNote(input.action, input.predicate), standing: true });
  const parsed = triggerSchema.safeParse({ predicate: input.predicate, action: input.action, rationale: input.rationale?.trim() || defaultNote(input.action, input.predicate) });
  if (!parsed.success) throw new ThesisEditError("INVALID", parsed.error.issues.map((i) => i.message).join("; "));
  return { ...(parsed.data as Trigger), source: "PRINCIPAL" };
}

export interface LevelTriggerAddInput {
  action: TriggerAction;
  predicate: When;
  fireMode?: FireMode;
  trimPct?: number;
  rationale?: string;
}

export async function addLevelTrigger(
  level: WritableLevel,
  ownerId: string,
  input: LevelTriggerAddInput,
  ctx: LevelTriggerContext,
): Promise<Trigger> {
  assertLevelEligible(level, input);
  const target = await resolveTarget(level, ownerId, ctx);
  const existing = await target.read();

  // One rung per bucket at a given level — a second "trail X%" here would
  // be dead weight (resolveLadder keeps the first and silently drops the
  // rest), so refuse it with an explanation instead.
  const candidateBucket = triggerSlot({
    predicate: input.predicate,
    action: input.action,
  });
  if (existing.some((t) => triggerSlot(t) === candidateBucket)) {
    throw new ThesisEditError(
      "INVALID",
      `A "${conditionSentence(input.predicate)}" rule already exists at this level — edit that one instead of adding a second.`,
    );
  }

  const created = buildLevelTrigger(level, input);
  await saveLevelRules(target, existing, { op: "add", trigger: created }, { refused: "That would exceed the 20-trigger cap." }, ctx);
  return created;
}

/**
 * The trigger dialog's Save on a standing rule that exists. Kept in the same
 * slot, the rule keeps its id (and with it each stock's fire history, which
 * is stored per stock under that id); moved to another slot it is a new rule
 * with a new id, so no stock inherits the old rule's fire history. A changed
 * condition or action in the same slot clears each stock's fire time (a
 * market trigger's, on itself), so the rule fires on each when it is true.
 */
export async function replaceLevelTrigger(
  level: WritableLevel,
  ownerId: string,
  triggerId: string,
  input: LevelTriggerAddInput,
  ctx: LevelTriggerContext,
): Promise<Trigger> {
  assertLevelEligible(level, input);
  const target = await resolveTarget(level, ownerId, ctx);
  const existing = await target.read();
  const found = existing.find((t) => t.id === triggerId);
  if (!found) {
    throw new ThesisEditError("NOT_FOUND", `Trigger ${triggerId} not found at this level.`);
  }
  const bucket = triggerSlot({ predicate: input.predicate, action: input.action });
  if (existing.some((t) => t.id !== triggerId && triggerSlot(t) === bucket)) {
    throw new ThesisEditError(
      "INVALID",
      `A "${conditionSentence(input.predicate)}" rule already exists at this level — edit that one instead.`,
    );
  }
  const built = buildLevelTrigger(level, input);
  const sameSlot = triggerSlot(found) === bucket;
  const changed = !samePredicate(found.predicate, built.predicate) || found.action !== built.action;
  // A market trigger keeps its fire state on itself: a changed condition is a new rule to fire.
  const kept: Trigger = changed ? { ...found, lastFiredAt: undefined, falseAtCloseAt: undefined } : found;
  const updated: Trigger = sameSlot
    ? { ...kept, predicate: built.predicate, action: built.action, fireMode: built.fireMode, trimPct: built.trimPct, source: built.source }
    : built;
  // A changed condition or action is a new rule to fire: on every stock it fires when it is true.
  await saveLevelRules(target, existing, { op: "replace", id: triggerId, trigger: updated }, { refused: "That trigger isn't valid at this level.", clearFires: sameSlot && changed && level !== "MARKET" }, ctx);
  return updated;
}

export async function deleteLevelTrigger(
  level: WritableLevel,
  ownerId: string,
  triggerId: string,
  ctx: LevelTriggerContext,
): Promise<void> {
  const target = await resolveTarget(level, ownerId, ctx);
  const existing = await target.read();
  if (!existing.some((t) => t.id === triggerId)) {
    throw new ThesisEditError(
      "NOT_FOUND",
      `Trigger ${triggerId} not found at this level.`,
    );
  }
  await saveLevelRules(target, existing, { op: "remove", id: triggerId }, {}, ctx);
}

/** An op on an analyst's or the account's rules: the stock's own op type (./ops), the three a Settings save makes. */
type LevelRuleOp = Extract<TriggerOp, { op: "add" | "replace" | "remove" }>;

/**
 * The one write of an analyst's or the account's rules (and the account's market triggers): the op applied to the
 * list the caller read, checked against the list's shape and cap (`refused` says why it can't be saved), and saved.
 * `clearFires` clears the rule's fire time on each of this account's stocks, where it lives in the stock's
 * triggerState (the filings and reports it fired for stay), so a changed rule fires on each when it is true.
 */
async function saveLevelRules(
  target: LevelTarget,
  existing: Trigger[],
  op: LevelRuleOp,
  opts: { refused?: string; clearFires?: boolean },
  ctx: LevelTriggerContext,
): Promise<void> {
  const next =
    op.op === "add" ? [...existing, op.trigger] : op.op === "replace" ? existing.map((t) => (t.id === op.id ? op.trigger : t)) : existing.filter((t) => t.id !== op.id);
  if (opts.refused && !triggersArraySchema.safeParse(next).success) throw new ThesisEditError("INVALID", opts.refused);
  await target.write(next);
  if (op.op === "replace" && opts.clearFires) {
    await prisma.$executeRaw`UPDATE "Thesis" SET "triggerState" = CASE WHEN jsonb_typeof("triggerState" -> ${op.id}) = 'object' THEN jsonb_set("triggerState", ARRAY[${op.id}]::text[], ("triggerState" -> ${op.id}) - 'firedAt' - 'falseAtCloseAt') ELSE "triggerState" - ${op.id} END WHERE "accountId" = ${ctx.accountId} AND "triggerState" ? ${op.id}`;
  }
}
