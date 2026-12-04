/**
 * Stop when buying — a broker's "stop on buy" as a setting, and the analyst's
 * widest stop: no stop an agent sets on a stock we hold sits further under
 * the buy than this % (lib/agent/triggers/stop-cap.ts). The owner picks the
 * percent; code holds no ceiling on it.
 *
 * On: when a buy makes a new long holding, its stop is the one the buy came
 * with (the playbook's chart line, or the analyst's), set to Auto-sell; with
 * none, or one wider than this % under the buy, it is "Sell if below $X" this %
 * under the buy, marked as the owner's (expert review 1.12-1). No review line
 * sits above it. A floor the owner set stays as it is. The account holds the setting;
 * an analyst may hold its own (null = the account's). Written by
 * armHeldLadderOnFill (lib/proposals/thesis-flips.ts) at the price when the
 * buy is approved, and moved to the line under what was paid when the fill
 * lands (reconcile-orders.ts); a buy is sized off the wider line (sizingStop,
 * lib/agent/position-sizing.ts).
 */

import { prisma } from "@/lib/prisma";
import { addedTriggerRationale, type TriggerOp } from "@/lib/agent/triggers/ops";
import { levelSlotOf } from "@/lib/agent/triggers/price-levels";
import { levelOf, shapeOf, type Condition } from "@/lib/agent/triggers/condition";
import { fireModeOf } from "@/lib/agent/triggers/fire-mode";
import { autoStopPrice } from "@/lib/agent/position-sizing";
import type { StopCap } from "@/lib/agent/triggers/stop-cap";
import type { Trigger } from "@/lib/agent/triggers/types";

export const AUTO_STOP_PCT_MIN = 0.5;
/** Under 100%: a stop at or past zero is no stop. The owner's choice inside it. */
export const AUTO_STOP_PCT_MAX = 99;
/** The percent when neither the analyst nor the account has one saved (an account row always has one: its column defaults to 8). */
export const FALLBACK_STOP_PCT = 8;

export interface AutoStop {
  on: boolean;
  pct: number;
}

/** Why a percent can't be saved, or null. */
export function autoStopPctProblem(pct: unknown): string | null {
  return typeof pct === "number" && Number.isFinite(pct) && pct >= AUTO_STOP_PCT_MIN && pct <= AUTO_STOP_PCT_MAX
    ? null
    : `The stop must be between ${AUTO_STOP_PCT_MIN}% and ${AUTO_STOP_PCT_MAX}% under the buy price.`;
}

/** The analyst's own value where it has one, else the account's. */
export function effectiveAutoStop(
  account: { autoStopOnBuy: boolean; autoStopPct: number } | null,
  analyst: { autoStopOnBuy: boolean | null; autoStopPct: number | null } | null,
): AutoStop {
  return {
    on: analyst?.autoStopOnBuy ?? account?.autoStopOnBuy ?? false,
    pct: analyst?.autoStopPct ?? account?.autoStopPct ?? FALLBACK_STOP_PCT,
  };
}

/** The setting in force for one analyst's buys. */
export async function loadAutoStop(analystId: string): Promise<AutoStop> {
  const analyst = await prisma.agentConfig.findUnique({
    where: { id: analystId },
    select: { accountId: true, autoStopOnBuy: true, autoStopPct: true },
  });
  const account = analyst
    ? await prisma.account.findUnique({ where: { id: analyst.accountId }, select: { autoStopOnBuy: true, autoStopPct: true } })
    : null;
  return effectiveAutoStop(account, analyst);
}

/**
 * The setting in force for a buy: its analyst's, else the account's. A buy no
 * analyst owns (the owner's chat on a stock no analyst researched) uses the
 * account's "Stop when buying", never a number of code's own (g-audit-no-analyst-stop).
 */
export async function loadAutoStopFor(p: { analystId: string | null | undefined; accountId: string }): Promise<AutoStop> {
  if (p.analystId) return loadAutoStop(p.analystId);
  const account = await prisma.account.findUnique({ where: { id: p.accountId }, select: { autoStopOnBuy: true, autoStopPct: true } });
  return effectiveAutoStop(account, null);
}

/** A holding's widest stop: what we paid and its analyst's percent. Null with no open long position or analyst. */
export async function loadStopCap(p: { analystId: string | null | undefined; ticker: string; direction: string | null; avgCost?: number | null }): Promise<StopCap | null> {
  if (!p.analystId || p.direction === "SHORT") return null;
  const buy =
    p.avgCost ??
    (await prisma.position.findFirst({ where: { analystId: p.analystId, symbol: p.ticker, status: "OPEN" }, orderBy: { openedAt: "desc" }, select: { avgCost: true } }))?.avgCost;
  if (buy == null || !(Number(buy) > 0)) return null;
  return { buy: Number(buy), pct: (await loadAutoStop(p.analystId)).pct };
}

/**
 * The ops that set a new long holding's stop; [] when the setting is off or
 * the stop already is what the rule says.
 *   - no floor: one is added on the line this % under the buy;
 *   - a floor under that line: moved up to it in place (same id);
 *   - a floor at or above it (the playbook's chart line, or the agent's): it
 *     stays where it is, set to Auto-sell, so a fired stop's sale card goes
 *     straight to the owner; the owner's own floor is left as it is.
 */
export function autoStopOps(input: { triggers: Trigger[]; direction: string | null; buyPrice: number; setting: AutoStop }): TriggerOp[] {
  if (!input.setting.on || input.direction !== "LONG" || !(input.buyPrice > 0)) return [];
  const price = autoStopPrice(input.buyPrice, input.setting.pct);
  const valueOf = (t: Trigger) => levelOf(shapeOf(t.predicate) as Condition)?.value ?? 0;
  const highest = (ts: Trigger[]) => ts.reduce<Trigger | null>((best, t) => (best == null || valueOf(t) > valueOf(best) ? t : best), null);
  const floor = highest(input.triggers.filter((t) => levelSlotOf(t, "LONG") === "FLOOR"));
  if (floor?.source === "PRINCIPAL" && valueOf(floor) >= price) return [];
  const sale = (predicate: Condition): Trigger => ({
    id: floor?.id ?? "",
    predicate,
    action: "EXIT",
    fireMode: "DO_IT",
    rationale: addedTriggerRationale("EXIT", predicate),
    source: "PRINCIPAL",
  });
  if (!floor) return [{ op: "add", trigger: sale({ watch: "price", is: "below", value: price }) }];
  if (valueOf(floor) < price) return [{ op: "replace", id: floor.id, trigger: sale({ ...(shapeOf(floor.predicate) as Condition), value: price }) }];
  if (floor.source === "PRINCIPAL" || fireModeOf(floor) === "DO_IT") return [];
  return [{ op: "replace", id: floor.id, trigger: { ...floor, fireMode: "DO_IT" } }];
}

/**
 * When the buy fills: the sale floor this setting put on the line under the
 * price it was bought at moves to the line under what was paid. [] when no
 * floor sits on that line (an owner's floor above it, or the setting off).
 */
export function autoStopFillOps(input: { triggers: Trigger[]; direction: string | null; boughtAt: number; paid: number; setting: AutoStop }): TriggerOp[] {
  if (!input.setting.on || input.direction !== "LONG" || !(input.boughtAt > 0) || !(input.paid > 0)) return [];
  const was = autoStopPrice(input.boughtAt, input.setting.pct);
  const now = autoStopPrice(input.paid, input.setting.pct);
  const floor = input.triggers.find(
    (t) => t.action === "EXIT" && t.fireMode === "DO_IT" && levelSlotOf(t, "LONG") === "FLOOR" && levelOf(shapeOf(t.predicate) as Condition)?.value === was,
  );
  if (!floor || was === now) return [];
  const predicate: Condition = { ...(shapeOf(floor.predicate) as Condition), value: now };
  return [{ op: "replace", id: floor.id, trigger: { ...floor, predicate, rationale: addedTriggerRationale("EXIT", predicate) } }];
}
