/**
 * expert-review-1-15-mu.ts
 *
 * Expert review 1.15-5, the owner's yes on Dec 5, 2026: MU, held by Tech Leaders
 * on no playbook, goes on the leader after a sector sell-off. Written the way the
 * Writer's save switches a holding's playbook (lib/agent/tools/update-thesis.ts,
 * "A holding whose playbook changes"): the old playbook's holding lines come off
 * (`holdingLinesOff`; MU has none), the new one's go on priced from today's chart,
 * our cost and the floor (`holdingLineOps`, then `applyTriggerOps` as the system,
 * against the analyst's inherited rules), and one Activity line says the switch
 * (`playbookSwitchLine`). The floor is never touched: the owner's stop stays as it
 * is, and so does every other line on the stock. NVDA is not touched.
 *
 * Guarded: it writes only while MU is HOLDING on no playbook, its floor is the
 * owner's, and its triggers are the ones it read. Run from main after the playbook's
 * PR, once the lead has read the dry run.
 *
 * Prints MU's triggers before and after. Writes nothing unless --apply.
 * Run again after --apply and it finds nothing left to do.
 *
 *   npx tsx --env-file=.env.local scripts/expert-review-1-15-mu.ts
 *   npx tsx --env-file=.env.local scripts/expert-review-1-15-mu.ts --apply
 */

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { loadPlaybook } from "@/lib/agent/knowledge/load-playbook";
import { holdingLineOps, holdingLinesNeedTheChart, holdingLinesOff, playbookSwitchLine } from "@/lib/agent/knowledge/playbooks";
import { loadFillChart } from "@/lib/proposals/fill-chart";
import { acceptedOps, applyTriggerOps } from "@/lib/agent/triggers/ops";
import { parseTriggersResilient } from "@/lib/agent/triggers/schema";
import { loadLevelSources, resolveThesisLadder } from "@/lib/agent/triggers/load-levels";
import { levelSlotOf, typedPriceOf } from "@/lib/agent/triggers/price-levels";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import { writeThesisUpdate } from "@/lib/agent/thesis-updates";
import type { Trigger } from "@/lib/agent/triggers/types";

const TICKER = "MU";
const ANALYST = "Tech Leaders";
const PLAYBOOK = "SECTOR_SELLOFF_LEADER";

const line = (t: Trigger) => `${sentenceOf(t)} · ${t.action} · ${t.fireMode ?? "default"} · ${t.source ?? "no source"}${t.playbook ? ` · playbook ${t.playbook}` : ""}`;
const show = (label: string, ts: Trigger[]) => console.log(`\n${label} (${ts.length}):\n${ts.map((t) => `  - ${line(t)}`).join("\n")}`);

async function main() {
  const apply = process.argv.includes("--apply");

  const analyst = await prisma.agentConfig.findFirst({ where: { name: ANALYST }, select: { id: true, accountId: true } });
  if (!analyst) throw new Error(`No analyst ${ANALYST}.`);
  const theses = await prisma.thesis.findMany({
    where: { ticker: TICKER, status: "HOLDING", researchRun: { agentConfigId: analyst.id } },
    select: { id: true, setupId: true, direction: true, triggers: true, status: true },
  });
  if (theses.length !== 1) throw new Error(`${theses.length} HOLDING ${TICKER} theses under ${ANALYST}: nothing written.`);
  const thesis = theses[0];
  console.log(`${TICKER} (${thesis.id}): ${thesis.status}, playbook ${thesis.setupId ?? "none"}`);
  if (thesis.setupId === PLAYBOOK) {
    console.log("Nothing left to do: it is on the playbook.");
    return;
  }
  if (thesis.setupId != null && thesis.setupId !== "NONE") throw new Error(`It is on ${thesis.setupId}, not on no playbook: nothing written.`);

  const parsed = parseTriggersResilient(thesis.triggers);
  if (parsed.dropped) throw new Error(`${parsed.dropped} of its triggers don't parse: nothing written.`);
  const base = parsed.triggers as Trigger[];
  show("Before", base);

  const floor = base.find((t) => t.action === "EXIT" && levelSlotOf(t, thesis.direction) === "FLOOR");
  if (!floor || floor.source !== "PRINCIPAL") throw new Error(`Its floor is ${floor ? `${sentenceOf(floor)}, from ${floor.source}` : "missing"}, not the owner's: nothing written.`);

  const templates = await loadPlaybook(analyst.accountId, PLAYBOOK);
  if (!templates) throw new Error(`${PLAYBOOK} couldn't be read: run this from main after the playbook's PR. Nothing written.`);
  const sources = (await loadLevelSources([analyst.id])).get(analyst.id);
  const inherited = resolveThesisLadder({ triggers: [], triggerState: {}, status: thesis.status }, sources, `thesis=${thesis.id}`);

  const offLines = holdingLinesOff(base, thesis.direction);
  const off = offLines.length
    ? applyTriggerOps({ stored: base, inherited, ops: offLines.map((t) => ({ op: "remove" as const, id: t.id })), direction: thesis.direction, status: "HOLDING", actor: "AGENT", mintId: () => randomUUID() })
    : null;
  const afterOff = off?.triggers ?? base;

  const position = await prisma.position.findFirst({ where: { analystId: analyst.id, symbol: TICKER, status: "OPEN" }, select: { avgCost: true }, orderBy: { openedAt: "desc" } });
  const at = {
    chart: holdingLinesNeedTheChart(templates) ? await loadFillChart(TICKER) : null,
    buy: position?.avgCost != null ? Number(position.avgCost) : null,
    sale: typedPriceOf(floor),
  };
  const { ops, notWritten } = holdingLineOps(templates, afterOff, at);
  const on = ops.length
    ? applyTriggerOps({ stored: afterOff, inherited, ops, direction: thesis.direction, status: "HOLDING", actor: "SYSTEM", mintId: () => randomUUID() })
    : null;
  const refused = [...(off?.results ?? []), ...(on?.results ?? [])].filter((r) => !r.ok);
  if (refused.length) throw new Error(`Refused: ${refused.map((r) => ("reason" in r ? r.reason : JSON.stringify(r))).join("; ")}. Nothing written.`);
  const after = (on?.triggers ?? afterOff) as Trigger[];

  // The floor and every line not the old playbook's stay exactly as they were.
  const kept = base.filter((t) => !offLines.some((o) => o.id === t.id));
  for (const t of kept) {
    const now = after.find((x) => x.id === t.id);
    if (!now || JSON.stringify(now) !== JSON.stringify(t)) throw new Error(`${sentenceOf(t)} would change: nothing written.`);
  }

  const switchLine = playbookSwitchLine({ from: thesis.setupId, to: PLAYBOOK, off: (off?.results ?? []).filter((r) => r.ok).length, on: (on?.results ?? []).filter((r) => r.ok).length, floor: sentenceOf(floor) });
  show("After", after);
  console.log(`\nActivity: ${switchLine}`);
  for (const n of notWritten) console.log(`  not written: ${n.text}`);
  console.log(`  priced from: cost ${at.buy?.toFixed(2) ?? "none"}, floor ${at.sale?.toFixed(2) ?? "none"}, chart ${at.chart ? "read" : "not needed"}`);

  if (!apply) {
    console.log("\nDry run: nothing written. Run with --apply to write it.");
    return;
  }

  const { count } = await prisma.thesis.updateMany({
    where: { id: thesis.id, setupId: thesis.setupId, status: "HOLDING" },
    data: { setupId: PLAYBOOK, triggers: after as unknown as object },
  });
  if (count !== 1) throw new Error("MU changed while this ran: nothing written.");
  await writeThesisUpdate({
    thesisId: thesis.id,
    type: "UPDATED",
    summary: switchLine,
    fieldChanges: { setupId: { from: thesis.setupId, to: PLAYBOOK }, triggerOps: { from: null, to: acceptedOps([...(off?.results ?? []), ...(on?.results ?? [])]) } },
    runId: null,
  });
  console.log("\nWritten.");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
