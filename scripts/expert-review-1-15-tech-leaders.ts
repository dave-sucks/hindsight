/**
 * expert-review-1-15-tech-leaders.ts
 *
 * Expert review 1.15-4, the owner's yes on Dec 5, 2026: Tech Leaders trades the
 * leader after a sector sell-off (SECTOR_SELLOFF_LEADER) as its fifth playbook,
 * and its "When it buys" says when. Written through the app's own path, as the
 * analyst page saves it: `normalizeAnalystPatch` (lib/analyst-settings.ts), then
 * the one update the page makes. Run it from merged main, after the playbook's PR:
 * before that, the catalog doesn't have the id and the patch drops it.
 *
 * Guarded on today's values: it writes only when the playbooks and the "When it
 * buys" line are exactly the ones read on Dec 5, or already the new ones.
 * Why: docs/guide/playbooks/sector-selloff.md.
 *
 * Prints the analyst before and after. Writes nothing unless --apply.
 * Run again after --apply and it finds nothing left to do.
 *
 *   npx tsx --env-file=.env.local scripts/expert-review-1-15-tech-leaders.ts
 *   npx tsx --env-file=.env.local scripts/expert-review-1-15-tech-leaders.ts --apply
 *   ... --id <agentConfigId>   (another analyst, e.g. on a local database)
 */

import { prisma } from "@/lib/prisma";
import { normalizeAnalystPatch } from "@/lib/analyst-settings";

/** Tech Leaders on the owner's account. */
const DEFAULT_ID = "cmwmilkk6000008l70nuo6iq8";
const NAME = "Tech Leaders";

const OLD_PLAYBOOKS = ["BASE_BREAKOUT", "MOMENTUM_FLAG", "EPISODIC_PIVOT", "MA_PULLBACK"];
const NEW_PLAYBOOKS = [...OLD_PLAYBOOKS, "SECTOR_SELLOFF_LEADER"];

const OLD_WHEN =
  "**When it buys.** The base breakout when a leader clears a tight base; the momentum flag when one is already running; the episodic pivot when news reprices a neglected one; the pullback to a rising average for a leader I missed.";
const NEW_WHEN =
  "**When it buys.** The base breakout when a leader clears a tight base; the momentum flag when one is already running; the episodic pivot when news reprices a neglected one; the pullback to a rising average for a leader I missed; the leader after a sector sell-off when a leader I'd own fell with its whole group, on no news of its own.";

async function read(id: string) {
  return prisma.agentConfig.findUnique({
    where: { id },
    select: { id: true, name: true, analystPrompt: true, setupIds: true, tradeSize: true, maxPositionTotal: true },
  });
}
type Analyst = NonNullable<Awaited<ReturnType<typeof read>>>;

function show(label: string, a: Analyst) {
  console.log(`\n${label}: ${a.name} (${a.id})`);
  console.log(`  playbooks: ${a.setupIds.join(", ") || "none"}`);
  console.log(`  strategy (${a.analystPrompt?.length ?? 0} chars):\n    ${(a.analystPrompt ?? "").split("\n").join("\n    ")}`);
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

async function main() {
  const apply = process.argv.includes("--apply");
  const idAt = process.argv.indexOf("--id");
  const id = idAt > 0 ? process.argv[idAt + 1] : DEFAULT_ID;

  const before = await read(id);
  if (!before) throw new Error(`No analyst ${id}.`);
  if (before.name !== NAME) throw new Error(`Analyst ${id} is "${before.name}", not ${NAME}: nothing written.`);
  show("Before", before);

  const prompt = before.analystPrompt ?? "";
  const playbooksDone = same(before.setupIds, NEW_PLAYBOOKS);
  const textDone = prompt.includes(NEW_WHEN);
  if (playbooksDone && textDone) {
    console.log("\nNothing left to do: the playbook and the line are already on.");
    return;
  }
  if (!playbooksDone && !same(before.setupIds, OLD_PLAYBOOKS)) throw new Error(`Its playbooks changed since Dec 5 (${before.setupIds.join(", ")}): nothing written.`);
  if (!textDone && prompt.split(OLD_WHEN).length !== 2) throw new Error(`Its "When it buys" line changed since Dec 5: nothing written.`);

  const settings = normalizeAnalystPatch(before, {
    setupIds: NEW_PLAYBOOKS,
    analystPrompt: textDone ? prompt : prompt.replace(OLD_WHEN, NEW_WHEN),
  });
  if (!same(settings.setupIds as string[], NEW_PLAYBOOKS)) throw new Error("SECTOR_SELLOFF_LEADER isn't in the catalog: run this from main after the playbook's PR. Nothing written.");

  console.log("\nTo write:");
  console.log(`  playbooks: ${(settings.setupIds as string[]).join(", ")}`);
  console.log(`  "When it buys":\n    ${NEW_WHEN}`);

  if (!apply) {
    console.log("\nDry run: nothing written. Run with --apply to write it.");
    return;
  }

  await prisma.agentConfig.update({ where: { id }, data: settings });
  const after = await read(id);
  if (after) show("After", after);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
