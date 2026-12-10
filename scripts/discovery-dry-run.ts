/**
 * discovery-dry-run.ts — a discovery agent for one analyst, run once by hand
 * on Trial, whatever its setting: nothing is sent to research.
 *
 *   npx tsx --env-file=.env.local scripts/discovery-dry-run.ts "PEAD Specialist" [PAPER|LIVE] [agent id, default discovery_earnings_winners]
 *
 * The run is real: the runner opens a DISCOVERY run (/runs/<id>), runs the
 * agent with its schedule line's kickoff and keeps its books, as the
 * scheduler would. Its reads are real. Each stock it would have sent is
 * saved as a Trial pick (DiscoveryPick), as on any Trial run, under the
 * owner's limit. The book defaults to PAPER.
 */
import { prisma } from "@/lib/prisma";
import { runAgentAsRun } from "@/lib/agent/engine/run";
import { discoveryRun } from "@/lib/agent/discovery/run";
import { DISCOVERY_AGENTS } from "@/lib/agent/discovery/agents";
import { SCHEDULE } from "@/lib/agent/engine/schedule";

async function main() {
  const name = process.argv[2];
  const environment = process.argv[3] === "LIVE" ? "LIVE" : "PAPER";
  const agentId = process.argv[4] ?? "discovery_earnings_winners";
  if (!name) throw new Error('Name the analyst: scripts/discovery-dry-run.ts "PEAD Specialist"');
  const record = DISCOVERY_AGENTS.find((r) => r.id === agentId);
  if (!record) throw new Error(`No discovery agent ${agentId}: ${DISCOVERY_AGENTS.map((r) => r.id).join(", ")}.`);
  const ac = await prisma.agentConfig.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true, userId: true, accountId: true } });
  if (!ac) throw new Error(`No analyst named ${name}.`);

  const run = await runAgentAsRun(
    discoveryRun(record, { mode: "TRIAL" }),
    { userId: ac.userId, accountId: ac.accountId, environment, analystId: ac.id },
    // The kickoff its schedule line writes.
    SCHEDULE.find((s) => s.agent === record.id)?.message,
  );
  console.log(`===== RUN ${run.runId}: ${run.status}${run.error ? ` (${run.error})` : ""} =====`);
  console.log("\n===== FIRST MESSAGE =====\n" + run.request.message);
  console.log("\n===== TOOL CALLS =====");
  for (const c of run.toolCalls) console.log(`- ${c.tool} ${c.tool === "dispatch_thesis_research" ? JSON.stringify(c.input, null, 2) : JSON.stringify(c.input)}`);
  console.log("\n===== WRITE-UP =====\n" + (run.text ?? "(none)"));
  console.log("\n===== TOKENS =====\n" + JSON.stringify(run.usage));
  console.log(`Each request's input: ${run.usage.steps.map((s) => s.input).join(", ")} (largest ${Math.max(0, ...run.usage.steps.map((s) => s.input))})`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
