/**
 * playbook-expects.ts — the line under a stock's playbook on its sheet: what
 * the buy expects and how far along it is (a holding), what it would expect
 * if bought at its buy line (a watch), or, with nothing priced, what its
 * playbook expects. The numbers are the ones the agents read: the buy's kept
 * expectation, a watch's priced as its row prices it
 * (lib/agent/expectation.ts), and `expectationProgress`. This file writes
 * the owner's words. A playbook that expects nothing has no line here: its
 * own sentence says how long it is held (setups.ts `line`).
 */
import { expectationProgress, type Expectation } from "@/lib/agent/expectation";
import { expectedByWords, expectedToWords, getSetup } from "@/lib/agent/knowledge/setups";

const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function playbookExpects(p: {
  status: string;
  setupId: string | null;
  /** The buy's (a holding) or the watch's at its buy line; "no buy" when a watch has no buy line; null when nothing was priced. */
  expectation: Expectation | "no buy" | null;
  position: { avgCost: number; openedAt: Date } | null;
  price: number | null;
  now: Date;
}): string | null {
  const own = p.setupId ? getSetup(p.setupId)?.expectation : undefined;
  if (!own) return null;
  const held = p.status === "HOLDING";
  const e = p.expectation;
  if (e == null || e === "no buy") {
    const playbook = `Its playbook expects ${expectedToWords(own.to)} ${expectedByWords(own.by)}`;
    if (held) return `${playbook}. This buy came before buys kept what they expect.`;
    return e === "no buy" ? `${playbook}. No buy line to price it from yet.` : `${playbook}. Nothing priced yet.`;
  }
  // The words of the playbook the buy was priced on, which a later switch doesn't change.
  const plan = getSetup(e.setupId)?.expectation ?? own;
  const g = expectationProgress(e, { paid: p.position?.avgCost ?? e.from, opened: held ? (p.position?.openedAt ?? null) : null, price: p.price, now: p.now });
  const beforeEvent = "daysBeforeEvent" in plan.by ? plan.by.daysBeforeEvent : null;
  const when =
    e.by && g.deadline && beforeEvent != null
      ? `by ${day(g.deadline)}, ${beforeEvent} days before the event`
      : g.deadline
        ? `by about ${day(g.deadline)}`
        : `in about ${e.tradingDays} trading days`;
  const wrong = e.floor != null ? ` Wrong under ${money(e.floor)}.` : "";
  if (!held) {
    const to = e.to != null ? `${money(e.to)} (+${(((e.to - e.from) / e.from) * 100).toFixed(1)}%)` : expectedToWords(plan.to);
    return `If bought at ${money(e.from)}: expects ${to} ${when}.${wrong}`;
  }
  const along = [
    g.used != null ? `${g.used} of ${e.tradingDays} trading days used` : null,
    g.sharePct != null ? (g.sharePct >= 0 ? `${g.sharePct}% of the way` : "still under the buy") : null,
  ].filter(Boolean);
  return `Expects ${e.to != null ? money(e.to) : expectedToWords(plan.to)} ${when}${along.length ? ` (${along.join(", ")})` : ""}.${wrong}`;
}
