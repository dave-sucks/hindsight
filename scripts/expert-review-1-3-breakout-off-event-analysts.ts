/**
 * expert-review-1-3-breakout-off-event-analysts.ts
 *
 * Expert review 1.3, change 7, the owner's yes on Dec 3, 2026: the base
 * breakout comes off the playbooks of the Catalyst Event PM and of Mergers
 * and Index Events. Each one's strategy buys only inside an event window, whose
 * buy (before an event) is already a breakout; neither has used the base
 * breakout, and no stock of theirs is on it. Their other playbooks stay.
 *
 * Written through the app's own path: `normalizeAnalystPatch`
 * (lib/analyst-settings.ts), as the analyst page saves its playbooks.
 * Why: docs/guide/playbooks/breakout.md.
 *
 * Prints each analyst's playbooks before and after. Writes nothing unless
 * --apply. Run again after --apply and it finds nothing left to do.
 *
 *   npx tsx --env-file=.env.local scripts/expert-review-1-3-breakout-off-event-analysts.ts
 *   npx tsx --env-file=.env.local scripts/expert-review-1-3-breakout-off-event-analysts.ts --apply
 */

import { prisma } from "@/lib/prisma";
import { normalizeAnalystPatch } from "@/lib/analyst-settings";

const PLAYBOOK = "BASE_BREAKOUT";

/** The two analysts on the owner's account, by id, with the name each must have. */
const ANALYSTS: ReadonlyArray<{ id: string; name: string }> = [
  { id: "cmmmh0wxu000004js7yoyzvlf", name: "Catalyst Event PM" },
  { id: "cmwminrks000408l7nr63zaqj", name: "Mergers and Index Events Analyst" },
];

async function main() {
  const apply = process.argv.includes("--apply");
  let toWrite = 0;

  for (const { id, name } of ANALYSTS) {
    const before = await prisma.agentConfig.findUnique({ where: { id }, select: { id: true, name: true, setupIds: true } });
    if (!before) throw new Error(`No analyst ${id} (${name}): nothing written.`);
    if (before.name !== name) throw new Error(`Analyst ${id} is "${before.name}", not ${name}: nothing written.`);

    console.log(`\n${before.name} (${id})`);
    console.log(`  playbooks now: ${before.setupIds.join(", ") || "none"}`);
    if (!before.setupIds.includes(PLAYBOOK)) {
      console.log("  the base breakout is already off: nothing to do.");
      continue;
    }

    const kept = before.setupIds.filter((s) => s !== PLAYBOOK);
    const settings = normalizeAnalystPatch(before, { setupIds: kept });
    if (JSON.stringify(settings.setupIds) !== JSON.stringify(kept)) throw new Error(`A kept playbook of ${name} isn't in the catalog: nothing written.`);
    console.log(`  playbooks after: ${kept.join(", ") || "none"}`);
    toWrite++;

    if (apply) {
      await prisma.agentConfig.update({ where: { id }, data: settings });
      const after = await prisma.agentConfig.findUnique({ where: { id }, select: { setupIds: true } });
      console.log(`  written: ${after?.setupIds.join(", ") || "none"}`);
    }
  }

  if (!apply) console.log(toWrite ? `\nDry run: ${toWrite} to write, nothing written. Run with --apply to write it.` : "\nNothing to do.");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
