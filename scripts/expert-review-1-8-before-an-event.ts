/**
 * expert-review-1-8-before-an-event.ts
 *
 * Expert review 1.8 (the Before an event playbook), the two production edits,
 * approved Dec 3, 2026 (the lead's call under the owner's standing word):
 *
 *   - 1.8-10: Catalyst Event PM's strategy stops repeating or contradicting
 *     the playbook. Out: "Entry inside the pre-catalyst setup's buying
 *     window…", "Exit at event resolution, on thesis invalidation, or 30 days
 *     past the catalyst date", and the small-cap paragraph's repeat of the
 *     playbook's under-$1B and cash-runway rules. Kept: its edge, the sources
 *     it trusts, and how it leans inside its size band. Saved through
 *     `normalizeAnalystPatch` (lib/analyst-settings.ts), as the analyst page
 *     saves it.
 *   - 1.8-11: the old "buy near the 50-day" lines come off APMD, PRAX and SRRK
 *     through the owner's own trigger delete (`applyTriggerDelete`,
 *     lib/actions/thesis-edit.ts, which runs `applyTriggerOps`), each with its
 *     reason on the stock's Activity line. Their new-high buys stay.
 *
 * Why: docs/guide/playbooks/before-an-event.md.
 *
 * Prints what it would change. Writes nothing unless --apply. Run again after
 * --apply and it finds nothing left to do.
 *
 *   npx tsx --env-file=.env.local scripts/expert-review-1-8-before-an-event.ts
 *   npx tsx --env-file=.env.local scripts/expert-review-1-8-before-an-event.ts --apply
 *   ... --id <agentConfigId>   (another analyst, e.g. on a local database)
 */

import { prisma } from "@/lib/prisma";
import { normalizeAnalystPatch } from "@/lib/analyst-settings";
import { applyTriggerDelete } from "@/lib/actions/thesis-edit";
import { conditionsOf, sentenceOf, shapeOf } from "@/lib/agent/triggers/condition";
import type { Trigger } from "@/lib/agent/triggers/types";

/** Catalyst Event PM on the owner's account. */
const DEFAULT_ID = "cmmmh0wxu000004js7yoyzvlf";
const NAME = "Catalyst Event PM";
const TICKERS = ["APMD", "PRAX", "SRRK"];

/** Each piece of the strategy that comes out or changes: [as it reads today, as it will read]. */
const STRATEGY_EDITS: ReadonlyArray<readonly [string, string]> = [
  ["   - Entry inside the pre-catalyst setup's buying window — the trigger run is told where each event date sits in it\n", ""],
  ["   - Exit at event resolution, on thesis invalidation, or 30 days past the catalyst date\n", ""],
  [
    "SMALL-CAP DISCIPLINE: My cap floor reaches down to $500M, but that headroom is conditional, not general. Below $1B I take only supplemental approvals, label expansions, and setups where positive data is already in hand and a dated regulatory step is all that remains. I never take a first-approval binary on a single-asset company down there — that is the exact shape behind every double-digit loss I have taken, because an overnight gap runs straight through any stop I could set. Sub-$1B names size at the bottom of my band, and I check cash runway before entry: an approval that forces a dilutive raise at distressed prices is not a win.",
    "SMALL-CAP DISCIPLINE: Sub-$1B names size at the bottom of my band: an overnight gap on a binary runs straight through any stop I could set.",
  ],
];

const REMOVAL_REASON =
  "Expert review 1.8: this playbook buys only at a new 20-day high, never near the 50-day. A stock sinking back to its average weeks before a decision is the market pricing a no (decided in review 0.3).";

/** The old buy near the 50-day: an ENTER with a "within N% of the 50-day average" condition. */
function nearThe50(t: Trigger): boolean {
  if (t.action !== "ENTER") return false;
  const w = shapeOf(t.predicate);
  return w != null && conditionsOf(w).some((c) => c.watch === "move" && c.is === "near" && c.variable === "sma50");
}

async function main() {
  const apply = process.argv.includes("--apply");
  const idAt = process.argv.indexOf("--id");
  const id = idAt > 0 ? process.argv[idAt + 1] : DEFAULT_ID;

  // ── 1.8-10: the strategy ──
  const analyst = await prisma.agentConfig.findUnique({
    where: { id },
    select: { id: true, name: true, userId: true, accountId: true, analystPrompt: true, setupIds: true, marketCapMin: true, marketCapMax: true, minPositionSize: true, maxPositionSize: true, maxPositionTotal: true },
  });
  if (!analyst) throw new Error(`No analyst ${id}.`);
  if (analyst.name !== NAME) throw new Error(`Analyst ${id} is "${analyst.name}", not ${NAME}: nothing written.`);
  const was = analyst.analystPrompt ?? "";
  let next = was;
  const missing: string[] = [];
  for (const [from, to] of STRATEGY_EDITS) {
    if (next.includes(from)) next = next.split(from).join(to);
    // A line that only comes out is done once it is gone; one that is rewritten is done once its new words are in.
    else if (to && !next.includes(to)) missing.push(from.trim().slice(0, 80));
  }
  if (missing.length) throw new Error(`${NAME}'s strategy changed since the review; these pieces aren't in it: ${missing.join(" | ")}. Nothing written.`);
  const strategyChanges = next !== was;
  console.log(`\n${NAME} (${id}): strategy ${strategyChanges ? `${was.length} → ${next.length} characters` : "already as reviewed"}`);
  if (strategyChanges) console.log(`\nAfter:\n    ${next.split("\n").join("\n    ")}`);

  // ── 1.8-11: the old buys near the 50-day ──
  const theses = await prisma.thesis.findMany({
    where: { accountId: analyst.accountId, ticker: { in: TICKERS }, status: { in: ["WATCHING", "HOLDING"] } },
    select: { id: true, ticker: true, status: true, triggers: true },
    orderBy: { ticker: "asc" },
  });
  const removals = theses.flatMap((t) => (Array.isArray(t.triggers) ? (t.triggers as unknown as Trigger[]) : []).filter(nearThe50).map((x) => ({ thesis: t, trigger: x })));
  console.log(`\nBuys near the 50-day to take off: ${removals.length ? "" : "none"}`);
  for (const r of removals) console.log(`  - ${r.thesis.ticker} (${r.thesis.status}, ${r.thesis.id}): ${sentenceOf(r.trigger)} [${r.trigger.id}]`);
  for (const t of theses) {
    const kept = (Array.isArray(t.triggers) ? (t.triggers as unknown as Trigger[]) : []).filter((x) => x.action === "ENTER" && !nearThe50(x));
    console.log(`  ${t.ticker} keeps: ${kept.length ? kept.map((x) => sentenceOf(x)).join("; ") : "no buy"}`);
  }

  if (!apply) {
    console.log("\nDry run: nothing written. Run with --apply to write it.");
    return;
  }

  if (strategyChanges) {
    const settings = normalizeAnalystPatch(analyst, { analystPrompt: next });
    await prisma.agentConfig.update({ where: { id }, data: settings });
    console.log(`\nSaved ${NAME}'s strategy.`);
  }
  const ctx = { accountId: analyst.accountId, actorUserId: analyst.userId };
  for (const r of removals) {
    await applyTriggerDelete(r.thesis.id, r.trigger.id, ctx, undefined, REMOVAL_REASON);
    console.log(`Removed from ${r.thesis.ticker}: ${sentenceOf(r.trigger)}`);
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
