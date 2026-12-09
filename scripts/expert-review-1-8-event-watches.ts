/**
 * expert-review-1-8-event-watches.ts
 *
 * Expert review 1.8 (the Before an event playbook): bring the three watches
 * set up on the old playbook (APMD, PRAX, SRRK) onto the new one, the lead's
 * call under the owner's standing word on trigger changes (Dec 3, 2026). The
 * hub's gap g-old-event-watch-lines. On each:
 *
 *   - the buy gets its near end: "within 70 to 21 days before the event
 *     date". Its price stays as it is.
 *   - "Stop watching 21 days before the event date" comes off: the watch
 *     stays through the decision.
 *   - the repeating look comes off, and the playbook's two looks go on: the
 *     day the buying window opens (only when that is still ahead) and the day
 *     after the decision. Their words come from the playbook itself.
 *
 * Every change goes through the owner's own trigger edit
 * (lib/actions/thesis-edit.ts, which runs `applyTriggerOps`), with its
 * reason on the stock's Activity line. Why: docs/guide/playbooks/before-an-event.md.
 *
 * Prints what it would change. Writes nothing unless --apply. Run again after
 * --apply and it finds nothing left to do.
 *
 *   npx tsx --env-file=.env.local scripts/expert-review-1-8-event-watches.ts
 *   npx tsx --env-file=.env.local scripts/expert-review-1-8-event-watches.ts --apply
 *   ... --id <agentConfigId>   (another analyst, e.g. on a local database)
 */

import { prisma } from "@/lib/prisma";
import { applyTriggerAdd, applyTriggerDelete, applyTriggerReplace, type ThesisEditContext } from "@/lib/actions/thesis-edit";
import { conditionsOf, isGroup, sentenceOf, shapeOf, type Condition, type When } from "@/lib/agent/triggers/condition";
import { triggerSlot } from "@/lib/agent/triggers/condition/slot";
import { PLAYBOOK_TEMPLATES } from "@/lib/agent/knowledge/playbook-templates";
import { eventWindowOf } from "@/lib/agent/knowledge/setups";
import type { Trigger } from "@/lib/agent/triggers/types";

/** Catalyst Event PM on the owner's account. */
const DEFAULT_ID = "cmmmh0wxu000004js7yoyzvlf";
const NAME = "Catalyst Event PM";
const TICKERS = ["APMD", "PRAX", "SRRK"];
const DAY = 86_400_000;
const [NEAR_END, FAR_END] = eventWindowOf(PLAYBOOK_TEMPLATES.PRE_CATALYST)!;

const WHY = {
  buy: `Expert review 1.8: the buy stops ${NEAR_END} days before the decision. By then the run-up is mostly priced, and what is left doesn't pay for the risk of a no.`,
  stopWatching: "Expert review 1.8: the watch stays through the decision and gets a look the day after it. Only the buy stops before it.",
  clock: "Expert review 1.8: the playbook looks when the buying window opens and the day after the decision, not on a clock.",
  opens: "Expert review 1.8: the playbook's look the day the buying window opens.",
  after: "Expert review 1.8: the playbook's look the day after the decision.",
};

/** The playbook's two looks, as it writes them on a new watch. */
const looks = PLAYBOOK_TEMPLATES.PRE_CATALYST.filter((t) => t.action === "REVIEW");
const WINDOW_OPENS = looks.find((t) => !isGroup(t.predicate as When) && (t.predicate as Condition).is === "before")!;
const DAY_AFTER = looks.find((t) => !isGroup(t.predicate as When) && (t.predicate as Condition).is === "after")!;
if (!WINDOW_OPENS || !DAY_AFTER) throw new Error("The playbook's looks aren't where this script expects them: nothing written.");

const beforeTheEvent = (c: Condition) => c.watch === "from_date" && c.is === "before" && c.variable === "event";

/** The buy in the window with no near end yet. */
function buyWithNoNearEnd(t: Trigger): boolean {
  if (t.action !== "ENTER") return false;
  const w = shapeOf(t.predicate);
  return w != null && isGroup(w) && w.conditions.some((c) => beforeTheEvent(c) && c.settings?.until == null);
}

function withNearEnd(w: When): When {
  if (!isGroup(w)) return w;
  return { ...w, conditions: w.conditions.map((c) => (beforeTheEvent(c) ? { ...c, settings: { ...c.settings, until: NEAR_END } } : c)) };
}

const stopWatchingBeforeTheEvent = (t: Trigger) => {
  const w = shapeOf(t.predicate);
  return t.action === "STOP_WATCHING" && w != null && !isGroup(w) && beforeTheEvent(w);
};
const repeatingLook = (t: Trigger) => {
  const w = shapeOf(t.predicate);
  return t.action === "REVIEW" && w != null && conditionsOf(w).some((c) => c.watch === "repeat");
};

type Step =
  | { kind: "replace"; trigger: Trigger; predicate: When; why: string }
  | { kind: "remove"; trigger: Trigger; why: string }
  | { kind: "add"; template: (typeof looks)[number]; why: string };

function stepsFor(triggers: Trigger[], event: Date | null, now: Date): Step[] {
  // The new looks go on before the old ones come off, so a stop halfway never leaves a watch with no look.
  const steps: Step[] = [];
  const has = (tpl: (typeof looks)[number]) => triggers.some((t) => triggerSlot(t) === triggerSlot({ predicate: tpl.predicate, action: tpl.action }));
  // The window-opens look only while the window is still ahead: a watch already inside it was looked at when it got there.
  const daysOut = event ? (event.getTime() - now.getTime()) / DAY : null;
  if (daysOut != null && daysOut > FAR_END && !has(WINDOW_OPENS)) steps.push({ kind: "add", template: WINDOW_OPENS, why: WHY.opens });
  if (!has(DAY_AFTER)) steps.push({ kind: "add", template: DAY_AFTER, why: WHY.after });
  for (const t of triggers.filter(buyWithNoNearEnd)) steps.push({ kind: "replace", trigger: t, predicate: withNearEnd(shapeOf(t.predicate)!), why: WHY.buy });
  for (const t of triggers.filter(stopWatchingBeforeTheEvent)) steps.push({ kind: "remove", trigger: t, why: WHY.stopWatching });
  for (const t of triggers.filter(repeatingLook)) steps.push({ kind: "remove", trigger: t, why: WHY.clock });
  return steps;
}

function describe(s: Step): string {
  if (s.kind === "remove") return `remove: ${sentenceOf(s.trigger)} [${s.trigger.id}]`;
  if (s.kind === "replace") return `change: ${sentenceOf(s.trigger)} → ${sentenceOf({ action: s.trigger.action, predicate: s.predicate })} [${s.trigger.id}]`;
  return `add: ${sentenceOf({ action: s.template.action, predicate: s.template.predicate as When })} ("${s.template.rationale}")`;
}

async function run(thesisId: string, s: Step, ctx: ThesisEditContext) {
  if (s.kind === "remove") return applyTriggerDelete(thesisId, s.trigger.id, ctx, undefined, s.why);
  if (s.kind === "replace") {
    return applyTriggerReplace(
      thesisId,
      s.trigger.id,
      { action: s.trigger.action, predicate: s.predicate, rationale: s.trigger.rationale, ...(s.trigger.fireMode ? { fireMode: s.trigger.fireMode } : {}) },
      ctx,
      s.why,
    );
  }
  return applyTriggerAdd(thesisId, { action: s.template.action, predicate: s.template.predicate as When, rationale: s.template.rationale }, ctx, s.why);
}

async function main() {
  const apply = process.argv.includes("--apply");
  const idAt = process.argv.indexOf("--id");
  const id = idAt > 0 ? process.argv[idAt + 1] : DEFAULT_ID;

  const analyst = await prisma.agentConfig.findUnique({ where: { id }, select: { name: true, userId: true, accountId: true } });
  if (!analyst) throw new Error(`No analyst ${id}.`);
  if (analyst.name !== NAME) throw new Error(`Analyst ${id} is "${analyst.name}", not ${NAME}: nothing written.`);

  const theses = await prisma.thesis.findMany({
    where: { accountId: analyst.accountId, ticker: { in: TICKERS }, status: "WATCHING", setupId: "PRE_CATALYST", researchRun: { agentConfigId: id } },
    select: { id: true, ticker: true, catalystDate: true, triggers: true },
    orderBy: { ticker: "asc" },
  });
  const now = new Date();
  const plan = theses.map((t) => ({ thesis: t, steps: stepsFor(Array.isArray(t.triggers) ? (t.triggers as unknown as Trigger[]) : [], t.catalystDate, now) }));

  const missing = TICKERS.filter((x) => !theses.some((t) => t.ticker === x));
  if (missing.length) console.log(`Not a ${NAME} watch on the Before an event playbook any more, left alone: ${missing.join(", ")}`);
  for (const { thesis, steps } of plan) {
    const event = thesis.catalystDate ? thesis.catalystDate.toISOString().slice(0, 10) : "no event date";
    console.log(`\n${thesis.ticker} (${thesis.id}, event ${event}): ${steps.length ? "" : "already on the playbook"}`);
    for (const s of steps) console.log(`  - ${describe(s)}`);
  }

  if (!apply) {
    console.log("\nDry run: nothing written. Run with --apply to write it.");
    return;
  }
  const ctx = { accountId: analyst.accountId, actorUserId: analyst.userId };
  for (const { thesis, steps } of plan) {
    for (const s of steps) {
      await run(thesis.id, s, ctx);
      console.log(`${thesis.ticker}: ${describe(s)}`);
    }
  }
  for (const t of theses) {
    const after = await prisma.thesis.findUnique({ where: { id: t.id }, select: { triggers: true } });
    console.log(`\n${t.ticker} now:`);
    for (const x of (after?.triggers ?? []) as unknown as Trigger[]) console.log(`  ${sentenceOf(x)}`);
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
