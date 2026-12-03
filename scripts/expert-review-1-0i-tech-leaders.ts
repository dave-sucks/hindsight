/**
 * expert-review-1-0i-tech-leaders.ts
 *
 * Expert review 1.0i (the MU test), changes 1–7, the owner's yes on Dec 3,
 * 2026: Quality Leaders becomes Tech Leaders, the analyst that owns the
 * leaders of a new technology cycle. Written through the app's own paths:
 *
 *   - its settings through `normalizeAnalystPatch` (lib/analyst-settings.ts),
 *     as the analyst page saves them: the name, the strategy, the playbooks,
 *     the $2B minimum;
 *   - its two sale rules through `addLevelTrigger` (lib/actions/level-triggers.ts),
 *     the Triggers tab's own write, which refuses a second rule in a taken slot;
 *   - Stop when buying through `autoStopPctProblem` (lib/trading/auto-stop.ts),
 *     then the same two fields `saveAutoStop` writes.
 *
 * Why each is what it is: docs/guide/playbooks/momentum-flag.md.
 *
 * Prints the analyst before and after. Writes nothing unless --apply.
 * Run again after --apply and it finds nothing left to do.
 *
 *   npx tsx --env-file=.env.local scripts/expert-review-1-0i-tech-leaders.ts
 *   npx tsx --env-file=.env.local scripts/expert-review-1-0i-tech-leaders.ts --apply
 *   ... --id <agentConfigId>   (another analyst, e.g. on a local database)
 */

import { prisma } from "@/lib/prisma";
import { normalizeAnalystPatch } from "@/lib/analyst-settings";
import { addLevelTrigger, type LevelTriggerAddInput } from "@/lib/actions/level-triggers";
import { autoStopPctProblem } from "@/lib/trading/auto-stop";
import { triggerSlot } from "@/lib/agent/triggers/condition/slot";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import type { Trigger } from "@/lib/agent/triggers/types";

/** Quality Leaders on the owner's account. */
const DEFAULT_ID = "cmwmilkk6000008l70nuo6iq8";
const OLD_NAME = "Quality Leaders";
const NEW_NAME = "Tech Leaders";

const STRATEGY = [
  "**The edge.** The leaders of a new technology cycle make most of its gains, and they show themselves early: sales speed up, their group beats the market, and the stock makes new highs before the story is obvious. I buy them as they set up and hold them for the run, not the first pop.",
  "**What counts.** A company whose sales growth is speeding up on a new product or a new kind of demand, the leader of its group by sales and by stock strength, in a group that is beating the market. Today that is AI hardware: chips, memory, networking, servers, power and cooling. I trust reported numbers and guidance, estimates going up, customers' spending plans, and the stock's strength against the S&P.",
  "**What it skips.** The laggards of a hot group, stories with no sales yet, and any stock under a falling 200-day average.",
  "**When it buys.** The base breakout when a leader clears a tight base; the momentum flag when one is already running; the episodic pivot when news reprices a neglected one; the pullback to a rising average for a leader I missed.",
  "**When it's done.** When the reason it led is gone: growth slows two quarters in a row, the product or customer that carried it fades, or its group stops leading.",
  "**How it sizes, in words.** Fuller for the clear leader of the leading group with its numbers speeding up; smaller for an early or very volatile one. Two stocks in one group are one bet.",
  "**What it never does.** Add below what I paid, or buy a group's laggard because it looks cheaper than the leader.",
].join("\n");

const PLAYBOOKS = ["BASE_BREAKOUT", "MOMENTUM_FLAG", "EPISODIC_PIVOT", "MA_PULLBACK"];
const MARKET_CAP_MIN = 2_000_000_000;
const STOP_PCT = 8;

const SALE_RULES: LevelTriggerAddInput[] = [
  {
    action: "EXIT",
    fireMode: "ASK_NOW",
    predicate: {
      match: "all",
      conditions: [
        { watch: "move", is: "below", value: 20, variable: "peak" },
        { watch: "move", is: "above", value: 1, variable: "entry" },
      ],
    } as LevelTriggerAddInput["predicate"],
    rationale: "A leader's give-back: 20% off the high since we bought, while we are still up on the buy.",
  },
  {
    action: "EXIT",
    fireMode: "ASK_NOW",
    predicate: {
      match: "all",
      conditions: [
        { watch: "price", is: "below", variable: "sma50", settings: { close: true } },
        { watch: "volume", value: 1.5 },
      ],
    } as LevelTriggerAddInput["predicate"],
    rationale: "Big funds leaving a leader show as a heavy close under its 50-day average.",
  },
];

const cap = (v: bigint | null) => (v == null ? "none" : `$${(Number(v) / 1e9).toFixed(1)}B`);
const stop = (on: boolean | null, pct: number | null) => (on == null ? "the account's" : on ? `on, ${pct ?? "the account's"}%` : "off");
const rules = (ts: unknown) => {
  const list = Array.isArray(ts) ? (ts as Trigger[]) : [];
  return list.length ? list.map((t) => `\n    - ${sentenceOf(t)} (${t.fireMode ?? "default"})`).join("") : "none";
};

async function read(id: string) {
  return prisma.agentConfig.findUnique({
    where: { id },
    select: {
      id: true, name: true, userId: true, accountId: true, analystPrompt: true, setupIds: true,
      marketCapMin: true, triggers: true, autoStopOnBuy: true, autoStopPct: true,
      minPositionSize: true, maxPositionSize: true, maxPositionTotal: true,
    },
  });
}
type Analyst = NonNullable<Awaited<ReturnType<typeof read>>>;

function show(label: string, a: Analyst) {
  console.log(`\n${label}: ${a.name} (${a.id})`);
  console.log(`  playbooks: ${a.setupIds.join(", ") || "none"}`);
  console.log(`  smallest company: ${cap(a.marketCapMin)}`);
  console.log(`  Stop when buying: ${stop(a.autoStopOnBuy, a.autoStopPct)}`);
  console.log(`  rules on its Triggers tab: ${rules(a.triggers)}`);
  console.log(`  strategy (${a.analystPrompt?.length ?? 0} chars):\n    ${(a.analystPrompt ?? "").split("\n").join("\n    ")}`);
}

async function main() {
  const apply = process.argv.includes("--apply");
  const idAt = process.argv.indexOf("--id");
  const id = idAt > 0 ? process.argv[idAt + 1] : DEFAULT_ID;

  const before = await read(id);
  if (!before) throw new Error(`No analyst ${id}.`);
  if (before.name !== OLD_NAME && before.name !== NEW_NAME) {
    throw new Error(`Analyst ${id} is "${before.name}", not ${OLD_NAME}: nothing written.`);
  }
  show("Before", before);

  const settings = normalizeAnalystPatch(before, {
    name: NEW_NAME,
    analystPrompt: STRATEGY,
    setupIds: PLAYBOOKS,
    marketCapMin: MARKET_CAP_MIN,
  });
  if ((settings.setupIds as string[]).length !== PLAYBOOKS.length) throw new Error("A playbook id isn't in the catalog: nothing written.");
  const stopProblem = autoStopPctProblem(STOP_PCT);
  if (stopProblem) throw new Error(stopProblem);

  const taken = new Set((Array.isArray(before.triggers) ? (before.triggers as unknown as Trigger[]) : []).map((t) => triggerSlot(t)));
  const toAdd = SALE_RULES.filter((r) => !taken.has(triggerSlot({ action: r.action, predicate: r.predicate })));

  console.log("\nTo write:");
  console.log(`  settings: ${Object.keys(settings).join(", ")}`);
  console.log(`  rules to add: ${toAdd.length ? toAdd.map((r) => `\n    - ${sentenceOf({ action: r.action, predicate: r.predicate } as Trigger)} (${r.fireMode})`).join("") : "none (each slot already has a rule)"}`);
  console.log(`  Stop when buying: on, ${STOP_PCT}%`);

  if (!apply) {
    console.log("\nDry run: nothing written. Run with --apply to write it.");
    return;
  }

  await prisma.agentConfig.update({ where: { id }, data: settings });
  const ctx = { accountId: before.accountId, actorUserId: before.userId };
  for (const r of toAdd) await addLevelTrigger("ANALYST", id, r, ctx);
  await prisma.agentConfig.update({ where: { id }, data: { autoStopOnBuy: true, autoStopPct: STOP_PCT } });

  const after = await read(id);
  if (after) show("After", after);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
