/**
 * activity-filter.ts — the Activity filter: all activity, or one kind of line.
 * Reviews show only under their own filter (the owner, 2026-12-28).
 * Its own module, importing only a type, so the homepage's client bundle can filter
 * without the line builders (account-activity.ts) behind it.
 */
import type { AccountActivityKind } from "@/lib/thesis/account-activity";

export type ActivityFilter = "all" | "trades" | "proposals" | "watch" | "attempts" | "reviews";
export const ACTIVITY_FILTERS: readonly ActivityFilter[] = ["all", "trades", "proposals", "watch", "attempts", "reviews"];

/** The one filter each kind falls under. */
const FILTER_OF: Record<AccountActivityKind, Exclude<ActivityFilter, "all">> = {
  proposed: "proposals", declined: "proposals", expired: "proposals", withdrawn: "proposals",
  approved: "trades", bought: "trades", added: "trades", sold: "trades", trimmed: "trades",
  watching: "watch", "stopped-watching": "watch", holding: "watch", closed: "watch", passed: "watch",
  held: "attempts", blocked: "attempts", failed: "attempts",
  reviewed: "reviews",
};

export function inActivityFilter(kind: AccountActivityKind, filter: ActivityFilter): boolean {
  return filter === "all" ? FILTER_OF[kind] !== "reviews" : FILTER_OF[kind] === filter;
}

/** How the list is drawn: one row per proposal or order at where it stands now (its newest line), or every step it took. */
export type ActivityView = "latest" | "steps";

/** The newest line of each order, the rest as they are; `lines` newest first. */
export function newestPerOrder<T extends { orderId: string | null }>(lines: T[]): T[] {
  const seen = new Set<string>();
  return lines.filter((l) => {
    if (l.orderId == null) return true;
    if (seen.has(l.orderId)) return false;
    seen.add(l.orderId);
    return true;
  });
}
