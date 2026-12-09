/**
 * Which of a stock's triggers put it in front of its analyst, read off the
 * stock's work list (`computeNeedsAction`, lib/agent/needs-action.ts). The
 * sheet marks those pills, and the mark clears when the work list does.
 */
import type { NeedsAction } from "@/lib/agent/needs-action";
import { firedSinceFalseClose } from "@/lib/agent/triggers/condition";
import { isReviewClock } from "@/lib/agent/triggers/levels";
import { formatCurrency } from "@/lib/format";

/**
 * Why a trigger is marked:
 * - `fired`: it fired since an agent last wrote on the stock.
 * - `held`: a sale or trim that fired stays on the list until a close finds it false.
 * - `true`: true on the live price, not fired yet.
 * - `due`: the stock's review clock is due.
 */
export type FiredMark =
  | { why: "fired"; at: string }
  | { why: "held" }
  | { why: "true"; price: number | null }
  | { why: "due"; overdueDays: number };

type MarkedTrigger = { id: string; action?: string | null; predicate: unknown; lastFiredAt?: string | null; falseAtCloseAt?: string | null };

/**
 * The marked triggers by id. A fire since the last agent note wins over the
 * same trigger being on the list for another reason. A due review names no
 * trigger: it is the stock's first review clock, as `reviewDue` reads it.
 */
export function firedMarks(needs: readonly NeedsAction[], triggers: readonly MarkedTrigger[] = []): Record<string, FiredMark> {
  const out: Record<string, FiredMark> = {};
  for (const n of needs) {
    if (n.kind !== "TRIGGER_FIRED") continue;
    out[n.triggerId] = { why: "fired", at: n.firedAt };
    for (const x of n.alsoFired ?? []) out[x.triggerId] = { why: "fired", at: x.lastAt };
  }
  for (const n of needs) {
    if (n.kind === "TRIGGER_MATCHING_NOW" && !out[n.triggerId]) {
      const t = triggers.find((x) => x.id === n.triggerId);
      out[n.triggerId] = t && firedSinceFalseClose(t) ? { why: "held" } : { why: "true", price: n.livePrice };
    }
    if (n.kind === "REVIEW_DUE") {
      const clock = triggers.find(isReviewClock);
      if (clock && !out[clock.id]) out[clock.id] = { why: "due", overdueDays: n.daysOverdue };
    }
  }
  return out;
}

/** The popover's line for a marked trigger. Its card already says when it last fired and when it can fire again. */
export function firedMarkWords(m: FiredMark): string {
  switch (m.why) {
    case "fired":
      return "No analyst has looked since it fired";
    case "held":
      return "Still live";
    case "true":
      return m.price != null ? `True now at ${formatCurrency(m.price)}, not fired yet` : "True now, not fired yet";
    case "due":
      return m.overdueDays > 0 ? `Due, ${m.overdueDays} day${m.overdueDays === 1 ? "" : "s"} overdue` : "Due today";
  }
}
