/**
 * expert-review-f3-2-tech-leaders-run-days.ts
 *
 * Expert review F3, change 2, the owner's yes on Dec 7, 2026: Tech Leaders'
 * morning runs go to Monday, Wednesday and Friday, the same as the other two
 * analysts. Its triggers still check every 5 minutes on every trading day;
 * only the scheduled 10:00 look at the whole book moves.
 *
 * Written through the app's own path: `normalizeAnalystPatch`
 * (lib/analyst-settings.ts), as the analyst page saves its run days
 * (`updateAnalystField`, lib/actions/analyst.actions.ts).
 *
 * Prints the run days before and after. Writes nothing unless --apply. Run
 * again after --apply and it finds nothing left to do.
 *
 *   npx tsx --env-file=.env.local scripts/expert-review-f3-2-tech-leaders-run-days.ts
 *   npx tsx --env-file=.env.local scripts/expert-review-f3-2-tech-leaders-run-days.ts --apply
 */

import { prisma } from "@/lib/prisma";
import { normalizeAnalystPatch } from "@/lib/analyst-settings";

const ANALYST = { id: "cmwmilkk6000008l70nuo6iq8", name: "Tech Leaders" };
const RUN_DAYS = [1, 3, 5];
const DAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri"];
const days = (d: number[]) => d.map((n) => DAY[n] ?? String(n)).join(", ") || "none";

async function main() {
  const apply = process.argv.includes("--apply");
  const { id, name } = ANALYST;

  const before = await prisma.agentConfig.findUnique({
    where: { id },
    select: { id: true, name: true, analystPrompt: true, tradeSize: true, maxPositionTotal: true, runDaysOfWeek: true },
  });
  if (!before) throw new Error(`No analyst ${id} (${name}): nothing written.`);
  if (before.name !== name) throw new Error(`Analyst ${id} is "${before.name}", not ${name}: nothing written.`);

  console.log(`${before.name} (${id})`);
  console.log(`  run days now: ${days(before.runDaysOfWeek)}`);
  if (JSON.stringify(before.runDaysOfWeek) === JSON.stringify(RUN_DAYS)) {
    console.log("  already Monday, Wednesday and Friday: nothing to do.");
    return;
  }

  const settings = normalizeAnalystPatch(before, { runDaysOfWeek: RUN_DAYS });
  if (JSON.stringify(settings.runDaysOfWeek) !== JSON.stringify(RUN_DAYS)) throw new Error("The save didn't take the run days as given: nothing written.");
  console.log(`  run days after: ${days(RUN_DAYS)}`);

  if (!apply) {
    console.log("\nDry run: nothing written. Run with --apply to write it.");
    return;
  }
  await prisma.agentConfig.update({ where: { id }, data: settings });
  const after = await prisma.agentConfig.findUnique({ where: { id }, select: { runDaysOfWeek: true } });
  console.log(`  written: ${days(after?.runDaysOfWeek ?? [])}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
