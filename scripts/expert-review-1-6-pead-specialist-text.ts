/**
 * expert-review-1-6-pead-specialist-text.ts
 *
 * Expert reviews 1.6-7, 1.6-8 and 1.7-11 on PEAD Specialist, in one script so
 * two sessions never write the same live record.
 *
 * 1.6-7 (the owner's yes, Dec 3, 2026: "Yes, 20%"): its Triggers tab gets a
 * give-back of its own, 20% off the high since we bought while still up on
 * the buy, Send to Agent, the same as Tech Leaders'. It sits in the same place
 * as the account's 6% give-back, so on PEAD Specialist's stocks it replaces
 * it. A sale it leads to still goes through the approval switch. Written
 * through `addLevelTrigger` (lib/actions/level-triggers.ts), the Triggers
 * tab's own save. A rule already in that place is the owner's and is left.
 *
 * 1.6-8 and 1.7-11 (the lead's yes under the owner's standing word, Dec 3,
 * 2026), as one edit of its strategy text: the lines its playbooks own or
 * contradict come out, and nothing else changes.
 *
 *   - 1.6-8, drift after earnings: the repeated test (beat, revenue, guidance,
 *     volume, buy 1–3 days after), "estimate revisions up within 72 hours"
 *     (no agent can see revisions), "exit on a reversal candle", "you don't
 *     hold into the next print" and "exit before the next cycle". The drift
 *     playbook's test, floor and next-report rule stand alone.
 *   - 1.7-11 and 1.6-8, the gap playbooks: "stocks that already gapped 10%+
 *     on the print" and "you don't chase day-of gap ups".
 *
 * Its sizing paragraph and the rest of its text wait for its own review (1.0c).
 * Why: docs/guide/playbooks/drift.md.
 *
 * The text is written through `normalizeAnalystPatch` (lib/analyst-settings.ts),
 * as the analyst page saves it. Prints the text and the rule before and after.
 * Writes nothing unless --apply. Run again after --apply and it finds nothing
 * left to do.
 *
 *   npx tsx --env-file=.env.local scripts/expert-review-1-6-pead-specialist-text.ts
 *   npx tsx --env-file=.env.local scripts/expert-review-1-6-pead-specialist-text.ts --apply
 *   ... --id <agentConfigId>   (another analyst, e.g. on a local database)
 */

import { prisma } from "@/lib/prisma";
import { normalizeAnalystPatch } from "@/lib/analyst-settings";
import { addLevelTrigger, type LevelTriggerAddInput } from "@/lib/actions/level-triggers";
import { parseLevelTriggers } from "@/lib/agent/triggers/load-levels";
import { triggerSlot } from "@/lib/agent/triggers/condition/slot";
import { sentenceOf } from "@/lib/agent/triggers/condition/describe";
import type { Trigger } from "@/lib/agent/triggers/types";

/** PEAD Specialist on the owner's account. */
const DEFAULT_ID = "cmnhxpjio000004jvox6kl6c7";
const NAME = "PEAD Specialist";

/** Each cut: the exact words as they stand today, and what takes their place. */
const CUTS: Array<{ change: string; from: string; to: string }> = [
  {
    change: "1.6-8: the drift test repeated, and revisions no agent can see",
    from: "What counts as a clean signal:\n- EPS beat ≥ 5% AND revenue beat AND guidance raised\n- Heavy volume on the gap day against its 20-day average\n- Analyst estimate revisions UP within 72 hours\n\n",
    to: "",
  },
  {
    change: "1.6-8 and 1.7-11: a bigger report day drifts more, and the episodic pivot buys big gaps",
    from: "\n- Stocks that already gapped 10%+ on the print — most of the edge is gone",
    to: "",
  },
  {
    change: "1.6-8: the buy window, the hold and the sale are the playbook's",
    from: "Entry: 1-3 days after the print, not on it. You're buying the drift, not the reaction. Target a 60-day drift window. Exit on a reversal candle with volume.\n\n",
    to: "",
  },
  {
    change: "1.6-8 and 1.7-11: the next report and the gap day are the playbooks'",
    from: "You do not trade earnings lotteries. You don't hold into the next print. You don't chase day-of gap ups. You wait for confirmation, take the drift, and exit before the next cycle.",
    to: "You do not trade earnings lotteries. You wait for confirmation and take the drift.",
  },
];

/**
 * 1.6-7: the drift's give-back. The account's is 6%; the drift pays through a
 * few big winners, and on the whole market a 6% give-back took a drift buy
 * from +0.27 to +0.01 times its risk, a 20% one to +0.23
 * (docs/guide/playbooks/drift.md). Send to Agent: the analyst looks, and any
 * sale goes through the approval switch.
 */
export const GIVE_BACK: LevelTriggerAddInput = {
  action: "EXIT",
  predicate: {
    match: "all",
    conditions: [
      { watch: "move", is: "below", value: 20, variable: "peak" },
      { watch: "move", is: "above", value: 1, variable: "entry" },
    ],
  },
  fireMode: "ASK_NOW",
  rationale: "The drift's give-back: 20% off the high since we bought, while we are still up on the buy. The drift pays through a few big winners, so it gets more room than the account's 6%.",
};

/** The rule already in the give-back's place on these rules, if any. */
export function giveBackHeld(rules: Trigger[]): Trigger | null {
  const slot = triggerSlot(GIVE_BACK);
  return rules.find((t) => triggerSlot(t) === slot) ?? null;
}

/** The text with every cut that still applies made; and which were. */
export function cutText(text: string): { text: string; made: string[]; gone: string[] } {
  let out = text;
  const made: string[] = [];
  const gone: string[] = [];
  for (const c of CUTS) {
    if (out.includes(c.from)) {
      out = out.replace(c.from, c.to);
      made.push(c.change);
    } else gone.push(c.change);
  }
  return { text: out, made, gone };
}

async function read(id: string) {
  return prisma.agentConfig.findUnique({
    where: { id },
    select: { id: true, name: true, accountId: true, analystPrompt: true, triggers: true },
  });
}

function show(label: string, a: { name: string; id: string; analystPrompt: string | null }) {
  console.log(`\n${label}: ${a.name} (${a.id}), ${a.analystPrompt?.length ?? 0} chars\n    ${(a.analystPrompt ?? "").split("\n").join("\n    ")}`);
}

async function main() {
  const apply = process.argv.includes("--apply");
  const idAt = process.argv.indexOf("--id");
  const id = idAt > 0 ? process.argv[idAt + 1] : DEFAULT_ID;

  const before = await read(id);
  if (!before) throw new Error(`No analyst ${id}.`);
  if (before.name !== NAME) throw new Error(`Analyst ${id} is "${before.name}", not ${NAME}: nothing written.`);
  show("Before", before);

  const rules = parseLevelTriggers(before.triggers, `analyst=${id}`);
  const held = giveBackHeld(rules);
  console.log(`\nIts Triggers tab: ${rules.length ? rules.map((t) => `\n  - ${sentenceOf(t)} (${t.fireMode})`).join("") : "empty"}`);
  console.log(
    held
      ? `Give-back (1.6-7): already there, left as it is: ${sentenceOf(held)} (${held.fireMode}).`
      : `Give-back (1.6-7) to add: ${sentenceOf({ ...GIVE_BACK, id: "new" } as Trigger)} (${GIVE_BACK.fireMode}).`,
  );

  const { text, made, gone } = cutText(before.analystPrompt ?? "");
  console.log(`\nCuts to make: ${made.length ? made.map((m) => `\n  - ${m}`).join("") : "none"}`);
  if (gone.length) console.log(`Already made (or the words changed, so left alone): ${gone.map((m) => `\n  - ${m}`).join("")}`);
  if (!made.length && held) {
    console.log("\nNothing left to do.");
    return;
  }
  if (!apply) {
    if (made.length) show("Would be", { ...before, analystPrompt: text });
    console.log("\nDry run: nothing written. Run with --apply to write it.");
    return;
  }

  if (!held) {
    const added = await addLevelTrigger("ANALYST", id, GIVE_BACK, { accountId: before.accountId, actorUserId: "expert-review-1-6" });
    console.log(`\nAdded: ${sentenceOf(added)} (${added.fireMode}), id ${added.id}.`);
  }
  if (made.length) {
    await prisma.agentConfig.update({ where: { id }, data: normalizeAnalystPatch(before, { analystPrompt: text }) });
  }
  const after = await read(id);
  if (after) {
    show("After", after);
    console.log(`\nIts Triggers tab: ${parseLevelTriggers(after.triggers, `analyst=${id}`).map((t) => `\n  - ${sentenceOf(t)} (${t.fireMode})`).join("")}`);
  }
}

if (require.main === module) {
  main()
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
